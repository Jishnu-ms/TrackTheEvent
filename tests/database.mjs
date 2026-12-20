import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import {randomUUID} from 'node:crypto'
if(process.env.PGHOST!=='127.0.0.1'||!process.env.PGPORT)throw Error('Use bash tests/local.sh npm run test:db')
const pool=new pg.Pool()
const run=(s,v=[])=>pool.query(s,v).then(r=>r.rows)
const owner=randomUUID(),other=randomUUID(),staff=randomUUID(),guest=null
const id=()=>randomUUID()
const time=minutes=>new Date(Date.now()+minutes*60000).toISOString()
const input=(org,extra={})=>({org,title:'Sound Lab',slug:'sound-lab-'+id().slice(0,6),visibility:'public',starts:time(-1),ends:time(10),cap:2,settings:{
 threshold:100,grace:0,meals:1,certify:true,signer:'School',review:false,dynamic:false,approval:false,duplicates:false,waitlist:true,cancel:true,breaks:[],layout:[],fields:[],types:[{key:'ga',title:'General',price:200,cap:2,lim:2}],sessions:[{title:'Lab',key:'lab',starts:time(-0.5),ends:time(5),mandatory:true,minutes:0}], ...extra}})
const api=async(uid,op,p={})=>{
 const c=await pool.connect()
 try{await c.query('begin');await c.query("select set_config('test.uid',$1,true)",[uid||'']);await c.query('set local role '+(uid?'authenticated':'anon'))
 let r=await c.query('select public.track($1,$2) as data',[op,p]);await c.query('commit');return r.rows[0].data
 }catch(e){await c.query('rollback');throw e}finally{c.release()}
}
const org=async u=>(await api(u,'org',{name:'Collective'})).id
const create=async params=>{const e=await api(owner,'save',params);await api(owner,'state',{event:e.id,state:'published'});return e}
const reserve=(event,email=id()+'@example.org',extra={})=>api(guest,'reserve',{event,type:'ga',guests:[{email,name:'Joy',consent:true}],...extra})
const pay=(access,outcome='success')=>api(guest,'pay',{access,method:'UPI',outcome})
const read=async event=>api(owner,'dashboard',{event})
const scan=(event,token,action,user=owner)=>api(user,'scan',{event,token,action,session:'lab',gate:'Gate 1'}).then(x=>x.result)
let workspace
test.before(async()=>{for(const [uid,email] of [[owner,'owner'],[other,'other'],[staff,'staff']]){
 await run("insert into auth.users(id,email) values($1,$2)",[uid,email+'@example.org']);await api(uid,'home')
}workspace=await org(owner)})
test.after(()=>pool.end())
test('tenant boundaries and private links',async()=>{
 const e=await create({...input(workspace),visibility:'private'})
 await assert.rejects(api(other,'workspace',{org:workspace}))
 await assert.rejects(api(other,'dashboard',{event:e.id}))
 await assert.rejects(api(guest,'event',{slug:e.slug}))
 await assert.rejects(reserve(e.id))
 const page=await api(guest,'event',{slug:e.slug,code:e.secret})
 assert.equal(page.secret,undefined);assert.equal(page.promo,undefined)
 assert.equal((await reserve(e.id,undefined,{code:e.secret})).state,'held')
 const c=await pool.connect()
 try{await c.query('begin;set local role authenticated');await assert.rejects(c.query('select * from tte.tickets'),/permission denied/)}finally{await c.query('rollback');c.release()}
})
test('concurrent capacity and failed simulation promote FIFO waitlist',async()=>{
 const e=await create({...input(workspace),cap:1})
 const r=await Promise.allSettled([reserve(e.id),reserve(e.id),reserve(e.id)])
 assert.equal(r.filter(x=>x.status==='fulfilled').length,1)
 const next=await reserve(e.id,undefined,{wait:true});assert.equal(next.state,'waiting')
 const first=r.find(x=>x.status==='fulfilled').value
 const failed=await pay(first.access,'failure')
 assert.equal(failed.order.state,'failed');assert.equal(failed.tickets[0].qr,null)
 assert.equal((await api(guest,'pass',next)).order.state,'held')
})
test('category capacity, expiring holds and concurrent seat selection',async()=>{
 const e=await create(input(workspace,{layout:[{kind:'seat',key:'A1',blocked:false,extra:50}]}))
 const attempt=()=>reserve(e.id,undefined,{guests:[{name:'Joy',email:id()+'@a.co',seat:'A1'}]})
 const r=await Promise.allSettled([attempt(),attempt()]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1)
 await run("update tte.orders set until_at=now()-interval '1 second' where event=$1",[e.id])
 const fresh=await attempt();assert.equal(fresh.amount,250)
 assert.equal((await read(e.id)).tickets.filter(t=>t.active).length,1)
 const e2=await create(input(workspace,{types:[{key:'ga',title:'General',price:0,cap:1,lim:1}]}))
 await reserve(e2.id);await assert.rejects(reserve(e2.id))
})
test('review, duplicate email, order privacy and idempotent simulation',async()=>{
 const e=await create(input(workspace,{approval:true}))
 const held=await reserve(e.id,'joy@example.org')
 await assert.rejects(reserve(e.id,'JOY@example.org'))
 await assert.rejects(pay(held.access))
 const order=(await read(e.id)).tickets[0].order.id
 await assert.rejects(api(other,'pass',{order}))
 await api(owner,'approve',{order})
 const [a,b]=await Promise.all([pay(held.access),pay(held.access)])
 assert.equal(a.tickets[0].qr,b.tickets[0].qr);assert.equal(b.payments.length,1)
})
test('assigned staff, duplicate entry, checkpoint, food, exit, re-entry, cancellation',async()=>{
 const e=await create(input(workspace));const event=e.id
 const held=await reserve(event);const pass=await pay(held.access);const token=pass.tickets[0].qr
 await assert.rejects(scan(event,token,'entry',staff))
 await api(owner,'invite',{event,email:'staff@example.org',permissions:['entry','session','food','exit']})
 await api(staff,'home')
 const pair=await Promise.all([scan(event,token,'entry',staff),scan(event,token,'entry')])
 assert.deepEqual(pair.sort(),['Already checked in','Valid'])
 assert.equal(await scan(event,token,'checkpoint'),'Valid')
 assert.equal(await scan(event,token,'checkpoint'),'Already recorded')
 assert.equal(await scan(event,token,'food'),'Valid')
 assert.equal(await scan(event,token,'food'),'Coupon limit reached')
 assert.equal(await scan(event,token,'exit'),'Valid')
 assert.equal(await scan(event,token,'entry'),'Valid')
 assert.equal(await scan(event,token,'exit'),'Valid')
 const event2=(await create(input(workspace))).id
 assert.equal(await scan(event2,token,'entry'),'Wrong event')
 await api(owner,'cancel',{order:pass.order.id});assert.equal(await scan(event,token,'entry'),'Cancelled ticket')
})
test('closed intervals, breaks, overlap, sessions, eligibility, revocation',async()=>{
 const e=await create(input(workspace));const event=e.id
 const good=await reserve(event);const bad=await reserve(event)
 const [a,b]=await Promise.all([pay(good.access),pay(bad.access)])
 const ticket=a.tickets[0].id
 for(const p of [a,b])await scan(event,p.tickets[0].qr,'entry')
 await scan(event,a.tickets[0].qr,'checkpoint')
 assert.equal((await api(guest,'pass',good)).tickets[0].certificate,null)
 await run("update tte.events set starts=now()-interval '1 hour',ends=now()-interval '1 second', settings=jsonb_set(settings,'{breaks}',jsonb_build_array(jsonb_build_object('starts',now()-interval '40 min','ends',now()-interval '30 min'))) where id=$1",[event])
 await run("update tte.intervals set entered=now()-interval '70 min',exited=now() where ticket=$1",[ticket])
 await run("insert into tte.intervals(ticket,entered,exited) values($1,now()-interval '15 min',now())",[ticket])
 await run("select tte.jobs()");await run("select tte.jobs()")
 const pass=(await api(guest,'pass',good)).tickets[0]
 assert.equal(pass.progress.percent,100);assert.equal(pass.progress.required,2999);assert.ok(pass.certificate)
 assert.equal((await api(guest,'pass',bad)).tickets[0].certificate,null)
 const id=pass.certificate.id;assert.equal((await api(guest,'verify',{id})).name,'Joy')
 await api(owner,'revoke',{event,ticket});await run('select tte.jobs()')
 assert.ok((await api(guest,'verify',{id})).revoked)
 await api(owner,'reissue',{event,ticket});assert.notEqual((await api(guest,'pass',good)).tickets[0].certificate.id,id)
 await api(owner,'correct',{event,ticket,entered:time(-15),exited:time(-5),reason:'Gate error',replace:true})
 assert.ok((await api(guest,'pass',good)).tickets[0].certificate.revoked)
 await api(owner,'correct',{event,ticket:b.tickets[0].id,entered:time(-80),exited:time(-0.001),reason:'Checked log',replace:true})
 const noSession=(await api(guest,'pass',bad)).tickets[0]
 assert.equal(noSession.progress.percent,100);assert.equal(noSession.progress.eligible,false)
})
