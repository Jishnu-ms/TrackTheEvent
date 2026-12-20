-- Private tables, deny by default. Only the dispatch RPC below is exposed.
create schema tte;
revoke all on schema tte from public, anon, authenticated;
set search_path=tte,pg_catalog;
create table people(id uuid primary key references auth.users on delete cascade, display_name text, suspended boolean default false, administrator boolean default false);
create table orgs(id uuid primary key default gen_random_uuid(),owner_id uuid references auth.users on delete restrict,name text not null check(length(trim(name)) between 2 and 100), frozen boolean default false, created timestamptz default now());
create table events(
 id uuid primary key default gen_random_uuid(), org uuid not null references orgs on delete cascade,
 slug text unique not null check(slug ~ '^[a-z0-9-]{3,80}$'), title text not null check(length(trim(title)) between 3 and 140),
 starts timestamptz not null, ends timestamptz not null check(ends>starts and ends-starts<=interval '31 days'),
 cap int not null check(cap between 1 and 10000),
 visibility text check(visibility in ('public','unlisted','private')) not null,
 state text not null default 'draft' check(state in ('draft','published','ongoing','completed','cancelled','archived')),
 settings jsonb not null, secret uuid not null default gen_random_uuid(), promo text, discount int check(discount between 0 and 100),
 created timestamptz default now()
);
create index by_org on events(org);
create index discovery on events(state,visibility,starts);
create table staff(event uuid references events on delete cascade, email text, member uuid references auth.users on delete set null, permissions text[] default '{entry,exit,session,food}', primary key(event,email));
create table sessions(event uuid references events on delete cascade, key text, title text not null, starts timestamptz not null, ends timestamptz not null check(ends>starts), mandatory boolean not null, minutes int not null check(minutes>=0 and minutes<=extract(epoch from ends-starts)/60), primary key(event,key));
create table types(event uuid references events on delete cascade,key text,title text not null,price int not null check(price between 0 and 1000000),cap int not null check(cap>0),lim int not null check(lim between 1 and 20), options jsonb,primary key(event,key));
create table seats(event uuid references events on delete cascade,key text,extra int not null check(extra between 0 and 1000000),blocked boolean not null, primary key(event,key));
create table venues(id uuid primary key default gen_random_uuid(), org uuid references orgs on delete cascade,title text,layout jsonb);
create table orders(
 id uuid primary key default gen_random_uuid(),event uuid not null references events,type text not null,
 buyer uuid references auth.users on delete set null, access_key uuid unique not null default gen_random_uuid(),
 amount int not null check(amount>=0),state text not null check(state in ('waiting','review','held','confirmed','failed','cancelled','refunded','expired','rejected')),
 until_at timestamptz, created timestamptz default now(), details jsonb not null, team text, source text, coupon_count int default 0,
 foreign key(event,type) references types,unique(event,id)
);
create index inventory on orders(event,state,until_at);
create index passport on orders(buyer,created);
create table tickets(
 id uuid primary key default gen_random_uuid(), event uuid not null, booking uuid not null,
 name text not null check(length(trim(name)) between 1 and 100), email text not null check(email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and length(email)<255),
 seat text, active boolean not null, unique_email boolean not null, consent boolean default false, token uuid unique,
 rotating uuid unique, valid_until timestamptz, reviewed boolean default false, created timestamptz default now(),
 foreign key(event,booking) references orders(event,id) on delete cascade, foreign key(event,seat) references seats
);
create unique index seat_occupied on tickets(event,seat) where active;
create unique index one_booking on tickets(event,email) where unique_email;
create index by_order on tickets(booking);
create table payments(id uuid primary key default gen_random_uuid(),booking uuid references orders, amount int, method text,result text, created timestamptz default now(),unique(booking,result));
create table scans(id uuid primary key default gen_random_uuid(),event uuid references events, ticket uuid references tickets,actor uuid, action text, session_key text, gate text,result text, created timestamptz default clock_timestamp());
create index history on scans(event,created desc);
create index checkpoints on scans(ticket,session_key,action);
create table intervals(id uuid primary key default gen_random_uuid(), ticket uuid not null references tickets, scope text not null default '', entered timestamptz not null, exited timestamptz check(exited>=entered), recorded timestamptz default clock_timestamp());
create unique index single_open on intervals(ticket,scope) where exited is null;
create index duration on intervals(ticket,scope);
create table certificates(id uuid primary key default gen_random_uuid(),ticket uuid not null unique references tickets, issued timestamptz default clock_timestamp(),revoked timestamptz, snapshot jsonb not null);
create table feedback(ticket uuid primary key references tickets,rating int check(rating between 1 and 5),message text,created timestamptz default now());
create table notices(id uuid primary key default gen_random_uuid(),event uuid references events,body text,created timestamptz default now());
create table audit(id bigint generated always as identity primary key, actor uuid, event uuid, action text, detail jsonb, created timestamptz default clock_timestamp());
create table limits(bucket text,period timestamptz,n int,primary key(bucket,period));
create table platform(singleton boolean primary key default true check(singleton), registrations boolean default true);
insert into platform default values;
create table public.tte_updates(event uuid primary key references events on delete cascade, changed timestamptz default clock_timestamp());
alter table public.tte_updates enable row level security;
revoke all on public.tte_updates from anon,authenticated;
grant select on public.tte_updates to anon,authenticated;
create policy updates on public.tte_updates for select to anon,authenticated using(true);
do $$declare t text; begin
 for t in select tablename from pg_tables where schemaname='tte' loop execute format('alter table tte.%I enable row level security',t); end loop;
 if exists(select from pg_publication where pubname='supabase_realtime') then alter publication supabase_realtime add table public.tte_updates; end if;
end$$;

create function touch(e uuid) returns void language sql as $$
 insert into public.tte_updates values(e,clock_timestamp()) on conflict(event) do update set changed=excluded.changed;
$$;
create function throttle(k text, max_n int) returns void language plpgsql as $$
declare hits int; begin
 insert into limits values(k,date_trunc('minute',now()),1) on conflict(bucket,period) do update set n=limits.n+1 returning n into hits;
 if hits>max_n then raise exception 'Limit reached. Please wait a minute.'; end if;
end$$;
create function require(ok boolean, reason text default 'Access denied') returns void language plpgsql as $$
begin if ok is not true then raise exception '%',reason; end if;end$$;
create function owner_of(oid uuid) returns boolean language sql stable as $$
 select exists(select from orgs where id=oid and owner_id=auth.uid() and not frozen)
$$;
create function permitted(e events,code text) returns boolean language sql stable as $$
 select owner_of(e.org) or (e.state in ('published','ongoing','completed') and (e.visibility<>'private' or e.secret::text=code)
 and exists(select from orgs where id=e.org and not frozen))
$$;
create function card(e events) returns jsonb language sql stable as $$
 select (to_jsonb(e)-'secret'-'promo'-'discount') || jsonb_build_object('organization',(select name from orgs where id=e.org))
$$;
create function validate_event(e events) returns void language plpgsql as $$
declare j jsonb; item jsonb; s jsonb:=e.settings;
begin
 perform require((s->>'zone') is null or exists(select from pg_timezone_names where name=s->>'zone'),'Unsupported time zone');
 perform require(jsonb_array_length(s->'types') between 1 and 30,'Add a ticket category');
 perform require((s->>'threshold')::numeric between 1 and 100 and (s->>'grace')::int between 0 and 120 and (s->>'meals')::int between 0 and 20,'Invalid attendance or meal policy');
 perform require(nullif(s->>'opens','')::timestamptz is null or coalesce(nullif(s->>'closes','')::timestamptz,e.ends)>(s->>'opens')::timestamptz,'Check registration dates');
 perform require(not (s->>'certify')::boolean or length(trim(s->>'signer'))>0,'Provide a certificate signatory');
 delete from types where event=e.id;
 delete from seats where event=e.id;
 delete from sessions where event=e.id;
 for j in select value from jsonb_array_elements(s->'types') loop
  insert into types values(e.id,j->>'key',j->>'title',(j->>'price')::int,(j->>'cap')::int,(j->>'lim')::int,j);
 end loop;
 for j in select value from jsonb_array_elements(s->'sessions') loop
  perform require((j->>'starts')::timestamptz>=e.starts and (j->>'ends')::timestamptz<=e.ends and length(j->>'key')>0,'Sessions must fall within the event');
  insert into sessions values(e.id,j->>'key',j->>'title',(j->>'starts')::timestamptz,(j->>'ends')::timestamptz,(j->>'mandatory')::boolean,(j->>'minutes')::int);
 end loop;
 for j in select value from jsonb_array_elements(s->'breaks') loop
  perform require((j->>'starts')::timestamptz >=e.starts and (j->>'ends')::timestamptz<=e.ends and (j->>'starts')::timestamptz<(j->>'ends')::timestamptz,'Invalid break');
 end loop;
 for j in select value from jsonb_array_elements(s->'layout') where value->>'kind'='seat' loop
  insert into seats values(e.id,j->>'key',(j->>'extra')::int,(j->>'blocked')::boolean);
 end loop;
end$$;

-- Multiranges merge overlapping corrections, split re-entry gaps and subtract breaks.
create function seconds_in(m tstzmultirange) returns numeric language sql immutable as $$
 select coalesce(sum(extract(epoch from upper(r)-lower(r))),0) from unnest(m) r
$$;
create function presence(t uuid, k text) returns tstzmultirange language sql stable as $$
 select coalesce(range_agg(tstzrange(entered,exited)),'{}') from intervals where ticket=t and scope=k and exited is not null
$$;
create function progress(t tickets,e events) returns jsonb language plpgsql stable as $$
declare
 required tstzmultirange:=tstzmultirange(tstzrange(e.starts,e.ends));
 seen tstzmultirange:=presence(t.id,''); s sessions; j jsonb;
 eligible boolean; done boolean:=true; closed boolean; den numeric; actual numeric; pct numeric; duration numeric; ok boolean;
 details jsonb:='[]'; checked boolean;
begin
 for j in select value from jsonb_array_elements(e.settings->'breaks') loop
  required:=required-tstzmultirange(tstzrange((j->>'starts')::timestamptz,(j->>'ends')::timestamptz));
 end loop;
 den:=seconds_in(required);
 actual:=seconds_in(required*seen);
 pct:=case when den>0 then least(100,actual/den*100) else 0 end;
 closed:=seen<>'{}' and not exists(select from intervals where ticket=t.id and exited is null);
 for s in select * from sessions where event=e.id order by starts loop
  duration:=seconds_in(seen*required*presence(t.id,s.key)*tstzmultirange(tstzrange(s.starts,s.ends)));
  checked:=exists(select from scans where ticket=t.id and session_key=s.key and action='checkpoint' and result='Valid' and created between s.starts and s.ends);
  ok:=case when s.minutes=0 then checked or duration>0 else duration>=60*s.minutes end;
  details:=details||jsonb_build_object('title',s.title,'seconds',duration,'passed',ok,'mandatory',s.mandatory);
  done:=done and (not s.mandatory or ok);
 end loop;
 eligible:=t.active and t.token is not null and e.state in ('published','ongoing','completed','archived') and now()>=e.ends
  and (e.settings->>'certify')::boolean and closed and done and actual>0 and den>0
  and (actual+60*(e.settings->>'grace')::int)*100>=den*(e.settings->>'threshold')::numeric
  and (not (e.settings->>'review')::boolean or t.reviewed);
 return jsonb_build_object('percent',trunc(pct,2),'seconds',actual,'required',den,'sessions',details,'eligible',eligible,'closed',closed,
 'inside',exists(select from intervals where ticket=t.id and scope='' and exited is null));
end$$;
create function issue(t tickets,e events) returns void language plpgsql as $$
begin
 if (progress(t,e)->>'eligible')::boolean then
  insert into certificates(ticket,snapshot) values(t.id,jsonb_build_object('title',e.title,'name',t.name,'org',(select name from orgs where id=e.org),'date',e.starts,'zone',e.settings->>'zone','signer',e.settings->>'signer','wording',e.settings->>'wording','heading',e.settings->>'heading','accent',e.settings->>'accent','logo',e.settings->>'logo','signature',e.settings->>'signature')) on conflict(ticket) do nothing;
 else
  update certificates set revoked=clock_timestamp() where ticket=t.id and revoked is null;
 end if;
end$$;
create function close_order(o orders, new_state text) returns void language plpgsql as $$
begin
 update orders set state=new_state,until_at=null where id=o.id;
 update tickets set active=false, unique_email=false where booking=o.id;
 update certificates set revoked=now() where ticket in(select id from tickets where booking=o.id) and revoked is null;
 if new_state in ('failed','refunded') then
  insert into payments(booking,amount,method,result) values(o.id,o.amount,'Simulation',new_state) on conflict do nothing;
 end if;
 perform touch(o.event);
end$$;
create function maintain(e events) returns void language plpgsql as $$
declare o orders; n integer; typ types;
begin
 for o in select * from orders where event=e.id and state='held' and until_at<=clock_timestamp() loop perform close_order(o,'expired'); end loop;
 if e.state not in ('published','ongoing') or coalesce(nullif(e.settings->>'closes','')::timestamptz,e.ends)<=now() or now()>=e.ends then return; end if;
 for o in select * from orders where event=e.id and state='waiting' order by created loop
  select * into typ from types where event=e.id and key=o.type;
  if nullif(typ.options->>'closes','')::timestamptz<=now() then continue; end if;
  select count(*) into n from tickets where booking=o.id;
  if n+(select count(*) from tickets where event=e.id and active)<=e.cap
  and n+(select count(*) from tickets t join orders b on b.id=t.booking where t.event=e.id and t.active and b.type=o.type)<=typ.cap
  and not exists(select from tickets w join tickets a on w.event=a.event and w.seat=a.seat where w.booking=o.id and a.active) then
   update tickets set active=true where booking=o.id;
   update orders set state=case when (e.settings->>'approval')::boolean then 'review' else 'held' end,
    until_at=case when not (e.settings->>'approval')::boolean then least(now()+interval '15 minutes',e.ends) end where id=o.id;
   perform touch(e.id);
  end if;
 end loop;
end$$;
create function reserve(e events,p jsonb) returns jsonb language plpgsql as $$
declare
 typ types; o orders; n int:=jsonb_array_length(p->'guests'); j jsonb; x jsonb; answer jsonb;
 cost int; addon int; available boolean; st text; discount_rate int:=0; selected text; field_type text;
begin
 perform require((select registrations from platform) and e.state in ('published','ongoing') and permitted(e,p->>'code'),'Registration unavailable');
 select * into typ from types where event=e.id and key=p->>'type';
 perform require(n between 1 and typ.lim,'Check the category and group size');
 perform require(now()>=greatest(coalesce(nullif(e.settings->>'opens','')::timestamptz,'-infinity'),nullif(typ.options->>'opens','')::timestamptz)
 and now()<least(e.ends,nullif(e.settings->>'closes','')::timestamptz,nullif(typ.options->>'closes','')::timestamptz),'Registration closed');
 for x in select value from jsonb_array_elements(e.settings->'fields') loop
  if coalesce(x->>'depends','')<>'' and coalesce(p->'answers'->>(x->>'depends'),'')<>x->>'equals' then continue; end if;
  answer:=p->'answers'->(x->>'key'); field_type:=x->>'kind';
  if (x->>'required')::boolean then perform require(coalesce(length(trim(answer#>>'{}')),0)>0 and answer<>'false'::jsonb,'Complete required questions'); end if;
  if coalesce(answer#>>'{}','')<>'' then
   if field_type in ('select','radio') then perform require(x->'choices' ? (answer#>>'{}'),'Invalid option');
   elsif field_type='number' then perform (answer#>>'{}')::numeric;
   elsif field_type='date' then perform (answer#>>'{}')::date;
   elsif field_type='file' then perform require((answer#>>'{}') like (auth.uid()::text||'/'||e.id::text||'/%'),'Invalid upload'); end if;
  end if;
 end loop;
 if coalesce(p->>'promo','')<>'' then
  perform require(upper(p->>'promo')=e.promo,'Invalid discount code'); discount_rate:=e.discount;
 end if;
 cost:=n*typ.price;
 if (typ.options->>'donation')::boolean then cost:=cost+greatest(0,least(1000000,coalesce((p->>'donation')::int,0))); end if;
 available:=n+(select count(*) from tickets where event=e.id and active)<=e.cap and
  n+(select count(*) from tickets t join orders b on b.id=t.booking where t.event=e.id and t.active and b.type=typ.key)<=typ.cap;
 if exists(select from seats where event=e.id) then
  perform require((select count(distinct value->>'seat') from jsonb_array_elements(p->'guests'))=n,'Select a different seat per attendee');
  for j in select value from jsonb_array_elements(p->'guests') loop
   selected:=j->>'seat';
   select extra into addon from seats where event=e.id and key=selected and not blocked;
   perform require(found,'Seat unavailable');
   cost:=cost+addon;
   if exists(select from tickets where event=e.id and seat=selected and active) then available:=false; end if;
  end loop;
 else perform require(not exists(select from jsonb_array_elements(p->'guests') where nullif(value->>'seat','') is not null),'No assigned seats');
 end if;
 perform require(available or ((e.settings->>'waitlist')::boolean and (p->>'wait')::boolean),'Sold out or seat taken. Choose again or join the waiting list.');
 st:=case when not available then 'waiting' when (e.settings->>'approval')::boolean then 'review' else 'held' end;
 insert into orders(event,type,buyer,amount,state,until_at,details,team,source) values(e.id,typ.key,auth.uid(),round(cost*(100-discount_rate)/100.0),st,
  case when st='held' then least(clock_timestamp()+interval '10 minutes',e.ends) end,coalesce(p->'answers','{}'),left(p->>'team',80),left(p->>'source',64)) returning * into o;
 for j in select value from jsonb_array_elements(p->'guests') loop
  insert into tickets(booking,event,name,email,seat,active,unique_email,consent)
  values(o.id,e.id,trim(j->>'name'),lower(trim(j->>'email')),nullif(j->>'seat',''),available,not (e.settings->>'duplicates')::boolean,coalesce((j->>'consent')::boolean,false));
 end loop;
 perform touch(e.id);
 return jsonb_build_object('access',o.access_key,'state',o.state,'amount',o.amount);
exception when unique_violation then raise exception 'Email already registered or seat unavailable';
end$$;

create function scan(e events,p jsonb) returns jsonb language plpgsql as $$
declare t tickets; o orders; s sessions; a text:=p->>'action'; k text:=coalesce(p->>'session',''); result text:='Valid'; ts timestamptz; open_gate boolean; access_session text;
begin
 perform require(a=any(array['entry','exit','checkpoint','session-in','session-out','food','verify']),'Unknown action');
 perform require(owner_of(e.org) or exists(select from staff where event=e.id and member=auth.uid() and (a='verify' or (case when a in ('session-in','session-out','checkpoint') then 'session' else a end)=any(permissions))));
 select * into t from tickets where token=nullif(p->>'token','')::uuid or (rotating=nullif(p->>'token','')::uuid and valid_until>clock_timestamp()) for update;
 ts:=clock_timestamp();
 if t.id is null then result:='Invalid ticket';
 elsif t.event<>e.id then result:='Wrong event';
 elsif e.state not in ('published','ongoing') or not t.active then result:='Cancelled ticket';
 elsif (e.settings->>'dynamic')::boolean and t.token::text=p->>'token' then result:='Use rotating QR';
 else
  select * into o from orders where id=t.booking;
  select options->>'session' into access_session from types where event=e.id and key=o.type;
  open_gate:=exists(select from intervals where ticket=t.id and scope='' and exited is null);
  if o.state<>'confirmed' then result:='Payment pending';
  elsif a='verify' then null;
  elsif ts<e.starts-interval '2 hours' or ts>e.ends+interval '2 hours' then result:='Outside scan window';
  elsif a='entry' then
   if open_gate then result:='Already checked in';
   else insert into intervals(ticket,entered) values(t.id,ts); end if;
  elsif not open_gate then result:='Check in first';
  elsif a='exit' then
   if exists(select from intervals where ticket=t.id and scope<>'' and exited is null) then result:='Check out of session first';
   else update intervals set exited=ts where ticket=t.id and scope='' and exited is null; end if;
  elsif a='food' then
   if (select count(*) from scans where ticket=t.id and action='food' and scans.result='Valid')>=(e.settings->>'meals')::int then result:='Coupon limit reached'; end if;
  else
   select * into s from sessions where event=e.id and key=k;
   if not found or (coalesce(access_session,'')<>'' and access_session<>k) then result:='Wrong session';
   elsif a='checkpoint' then
    if ts not between s.starts and s.ends then result:='Outside session';
    elsif exists(select from scans where ticket=t.id and action=a and session_key=k and scans.result='Valid') then result:='Already recorded'; end if;
   elsif a='session-in' then
    if ts<s.starts-interval '30 minutes' or ts>=s.ends then result:='Outside session';
    elsif exists(select from intervals where ticket=t.id and scope<>'' and exited is null) then result:='Already in session';
    else insert into intervals(ticket,scope,entered) values(t.id,k,ts); end if;
   else
    update intervals set exited=ts where ticket=t.id and scope=k and exited is null;
    if not found then result:='No session entry';end if;
   end if;
  end if;
 end if;
 insert into scans(event,ticket,actor,action,session_key,gate,result,created) values(e.id,case when t.event=e.id then t.id end,auth.uid(),a,k,left(p->>'gate',60),result,ts);
 if result='Valid' then perform touch(e.id); if ts>=e.ends then perform issue(t,e); end if; end if;
 return jsonb_build_object('result',result)||case when t.event=e.id then jsonb_build_object('name',t.name,'seat',t.seat,'type',(select title from types where event=e.id and key=o.type),'state',o.state) else '{}'::jsonb end;
exception when invalid_text_representation then
 insert into scans(event,actor,action,gate,result) values(e.id,auth.uid(),a,left(p->>'gate',60),'Invalid ticket');
 return '{"result":"Invalid ticket"}'::jsonb;
end$$;

create function ticket_view(t tickets,e events,show_qr boolean) returns jsonb language sql stable as $$
 select (to_jsonb(t)-'token'-'rotating'-'valid_until') || jsonb_build_object(
 'qr',case when show_qr and t.active then case when (e.settings->>'dynamic')::boolean then t.rotating else t.token end end,
 'progress',progress(t,e),'certificate',(select to_jsonb(c) from certificates c where c.ticket=t.id),
 'meals',(select count(*) from scans where ticket=t.id and action='food' and result='Valid'))
$$;
create function checkout(e events,o orders,op text,p jsonb) returns jsonb language plpgsql as $$
declare t tickets; new_key uuid; admin boolean:=owner_of(e.org);
begin
 perform require(o.id is not null and (o.buyer=auth.uid() or o.access_key::text=p->>'access' or (admin and op in ('approve','reject','cancel','transfer'))) is true);
 if op='approve' then
  perform require(admin and o.state='review');
  update orders set state='held',until_at=least(e.ends,now()+interval '24 hours') where id=o.id;
 elsif op='reject' then
  perform require(admin and o.state='review');
  perform close_order(o,'rejected');
 elsif op='cancel' then
  perform require(o.state in ('waiting','held','review','confirmed') and (admin or o.state<>'confirmed' or ((e.settings->>'cancel')::boolean and now()<e.starts)),'Cannot cancel this booking');
  perform close_order(o,case when o.state='confirmed' and o.amount>0 then 'refunded' else 'cancelled' end);
 elsif op='transfer' then
  perform require(admin and (e.settings->>'transfer')::boolean and now()<e.starts and o.state='confirmed' and (select count(*) from tickets where booking=o.id)=1);
  update tickets set email=lower(trim(p->>'email')),name=p->>'name',consent=false,token=gen_random_uuid(),rotating=null where booking=o.id;
  update orders set buyer=null,access_key=gen_random_uuid(),details='{}' where id=o.id returning access_key into new_key;
  return jsonb_build_object('access',new_key);
 elsif op='pay' and o.state<>'confirmed' then
  perform require(o.state='held' and o.until_at>clock_timestamp() and e.state in ('published','ongoing'),'Checkout unavailable or expired');
  perform require(p->>'method'=any(array['UPI','Card','Net banking','Wallet','Free']) and (o.amount=0 or p->>'method'<>'Free'),'Select a simulation method');
  if p->>'outcome'='failure' then perform close_order(o,'failed');
  else
   insert into payments(booking,amount,method,result) values(o.id,o.amount,p->>'method','simulated');
   update orders set state='confirmed',until_at=null where id=o.id;
   update tickets set token=gen_random_uuid() where booking=o.id;
  end if;
 elsif op='feedback' then
  perform require(o.state='confirmed' and now()>=e.ends);
  insert into feedback(ticket,rating,message) select id,(p->>'rating')::int,left(p->>'message',1000) from tickets where id=(p->>'ticket')::uuid and booking=o.id
    on conflict(ticket) do update set rating=excluded.rating,message=excluded.message;
 end if;
 if op<>'pass' then
  insert into audit(actor,event,action,detail) values(auth.uid(),e.id,op,jsonb_build_object('order',o.id));
  perform maintain(e); perform touch(e.id);
 end if;
 select * into o from orders where id=o.id;
 if o.state='confirmed' then
  if (e.settings->>'dynamic')::boolean then
   update tickets set rotating=gen_random_uuid(),valid_until=clock_timestamp()+interval '45 seconds' where booking=o.id and (valid_until is null or valid_until<=clock_timestamp()+interval '10 seconds');
  end if;
  if e.ends<=now() then for t in select * from tickets where booking=o.id loop perform issue(t,e);end loop; end if;
 end if;
 if admin and op in ('approve','reject','cancel') then return '{}'::jsonb; end if;
 return jsonb_build_object('order',to_jsonb(o)-'access_key','event',card(e),'tickets',(select jsonb_agg(ticket_view(a,e,true) order by a.id) from tickets a where booking=o.id),
 'payments',coalesce((select jsonb_agg(to_jsonb(m)) from payments m where booking=o.id),'[]'),
 'notices',coalesce((select jsonb_agg(to_jsonb(m) order by created desc) from notices m where event=e.id),'[]'));
end$$;

create function tte.track(op text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path=pg_catalog,tte,pg_temp as $$
declare
 u uuid:=auth.uid(); e events; t tickets; o orders; oid uuid; eid uuid; v jsonb; j jsonb; is_admin boolean;
 email_addr text; n int; a text; q text; target uuid;
begin
 perform require(octet_length(p::text)<500000,'Payload too large');
 if u is not null then
  select lower(email) into email_addr from auth.users where id=u and email_confirmed_at is not null;
  perform require(email_addr is not null,'Confirm your email first');
  perform require(not exists(select from people where id=u and suspended),'Account suspended');
  is_admin:=exists(select from people where id=u and administrator);
 end if;
 if op not in ('discover','event','verify','pass','dashboard','home','passport','admin') then
  perform throttle(coalesce(u::text,coalesce(current_setting('request.headers',true),'{}')::jsonb->>'cf-connecting-ip','public')||op,case when op='scan' then 120 when op='reserve' then 40 else 60 end);
 end if;
 if op='discover' then
  return coalesce((select jsonb_agg(card(x) order by x.starts) from (select * from events b where b.visibility='public' and b.state in ('published','ongoing') and b.ends>now() and permitted(b,'') and b.title ilike '%'||coalesce(p->>'search','')||'%' order by b.starts limit 24 offset greatest(0,coalesce((p->>'offset')::int,0))) x),'[]');
 elsif op='verify' then
  select jsonb_build_object('id',c.id,'issued',c.issued,'revoked',c.revoked,'title',c.snapshot->>'title','organization',c.snapshot->>'org','name',case when b.consent then c.snapshot->>'name' end) into v
   from certificates c join tickets b on b.id=c.ticket where c.id::text=p->>'id';
  return coalesce(v,'{}');
 elsif op='home' then
  perform require(u is not null);
  insert into people(id) values(u) on conflict do nothing;
  update staff set member=u where email=email_addr and member is null;
  return jsonb_build_object('profile',(select to_jsonb(b) from people b where b.id=u),'orgs',coalesce((select jsonb_agg(to_jsonb(b) order by b.created) from orgs b where b.owner_id=u),'[]'),
   'assigned',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'title',b.title,'permissions',s.permissions,'sessions',b.settings->'sessions')) from events b join staff s on s.event=b.id join orgs w on w.id=b.org where s.member=u and not w.frozen),'[]'));
 elsif op='delete_account' then
  perform require(u is not null and not is_admin);
  perform require(not exists(select from events e1 join orgs w on w.id=e1.org where w.owner_id=u),'Transfer or remove organized events before closing this account. Contact support for an ownership review.');
  delete from staff where member=u;
  delete from orgs where owner_id=u;
  delete from auth.users where id=u;
  return '{}';
 elsif op='profile' then
  perform require(u is not null);
  update people set display_name=left(p->>'name',100) where id=u; return '{}';
 elsif op='org' then
  perform require(u is not null);
  insert into orgs(owner_id,name) values(u,p->>'name') returning id into oid;
  return jsonb_build_object('id',oid);
 elsif op='passport' then
  perform require(u is not null);
  return coalesce((select jsonb_agg(jsonb_build_object('event',card(b),'order',m,'tickets',(select jsonb_agg(ticket_view(c,b,false)) from tickets c where c.booking=m.id)) order by b.starts desc) from orders m join events b on b.id=m.event where m.buyer=u),'[]');
 elsif op='admin' then
  perform require(is_admin);
  if p?'user' then update people set suspended=(p->>'suspend')::boolean where id=(p->>'user')::uuid and not administrator;
  elsif p?'org' then update orgs set frozen=(p->>'freeze')::boolean where id=(p->>'org')::uuid;
  elsif p?'registrations' then update platform set registrations=(p->>'registrations')::boolean;end if;
  if p<>'{}'::jsonb then insert into audit(actor,action,detail) values(u,'admin',p); end if;
  return jsonb_build_object('users',(select jsonb_agg(to_jsonb(b)) from people b),'orgs',(select jsonb_agg(to_jsonb(b)) from orgs b),'events',(select count(*) from events),'registrations',(select count(*) from tickets),'open',(select registrations from platform),'activity',(select jsonb_agg(to_jsonb(b)) from (select * from audit order by created desc limit 100) b),'requests',(select sum(l.n) from limits l));
 elsif op='workspace' then
  oid:=(p->>'org')::uuid; perform require(owner_of(oid));
  return jsonb_build_object('venues',coalesce((select jsonb_agg(to_jsonb(b)) from venues b where org=oid),'[]'),
   'events',coalesce((select jsonb_agg(to_jsonb(b)||jsonb_build_object('stats',(select jsonb_build_object('registrations',count(*),'confirmed',count(*) filter(where active and token is not null),'inside',count(*) filter(where active and exists(select from intervals where ticket=m.id and scope='' and exited is null))) from tickets m where m.event=b.id),
    'revenue',coalesce((select sum(amount) from orders where event=b.id and state='confirmed'),0)) order by b.created desc) from events b where b.org=oid),'[]'));
 elsif op='venue' then
  oid:=(p->>'org')::uuid; perform require(owner_of(oid));
  insert into venues(org,title,layout) values(oid,left(p->>'title',100),p->'layout');return '{}';
 elsif op='save' then
  oid:=(p->>'org')::uuid; perform require(owner_of(oid));
  if p->>'id' is null then
   insert into events(org,slug,title,starts,ends,cap,visibility,settings,promo,discount)
   values(oid,p->>'slug',p->>'title',(p->>'starts')::timestamptz,(p->>'ends')::timestamptz,(p->>'cap')::int,p->>'visibility',p->'settings',upper(p->>'promo'),coalesce((p->>'discount')::int,0)) returning * into e;
  else
   select * into e from events where id=(p->>'id')::uuid and org=oid for update; perform require(found);
   perform require(not exists(select from orders where event=e.id),'Booking has started. Duplicate this event to change its ticket or attendance rules.');
   update events set slug=p->>'slug', title=p->>'title',starts=(p->>'starts')::timestamptz,ends=(p->>'ends')::timestamptz,cap=(p->>'cap')::int,visibility=p->>'visibility',settings=p->'settings',promo=upper(p->>'promo'),discount=coalesce((p->>'discount')::int,0) where id=e.id returning * into e;
  end if;
  perform validate_event(e);insert into audit(actor,event,action) values(u,e.id,op);
  return to_jsonb(e);
 elsif op='event' then
  select * into e from events where slug=p->>'slug';
  perform require(e.id is not null and permitted(e,p->>'code'),'Event unavailable. Check the link or enter an invitation code.');
  return card(e)||jsonb_build_object('taken',coalesce((select jsonb_object_agg(b.seat,m.state) from tickets b join orders m on m.id=b.booking where b.event=e.id and b.active and b.seat is not null and (m.until_at is null or m.until_at>now())),'{}'),
   'used',(select count(*) from tickets b join orders m on m.id=b.booking where b.event=e.id and b.active and (m.until_at is null or m.until_at>now())),
   'conflict',exists(select from orders m join events x on x.id=m.event where m.buyer=u and m.state='confirmed' and x.id<>e.id and tstzrange(x.starts,x.ends)&&tstzrange(e.starts,e.ends)));
 end if;
 if op in ('pass','pay','cancel','approve','reject','feedback','transfer') then
  select event into eid from orders where access_key=nullif(p->>'access','')::uuid or (p->>'access' is null and id=(p->>'order')::uuid);
 else eid:=(p->>'event')::uuid;end if;
 select * into e from events where id=eid for update;
 perform require(found and exists(select from orgs where id=e.org and not frozen));
 if op in ('pass','pay','cancel','approve','reject','feedback','transfer') then
  select * into o from orders where event=eid and (access_key=nullif(p->>'access','')::uuid or (p->>'access' is null and id=(p->>'order')::uuid));
  perform require(o.id is not null and (o.buyer=u or o.access_key::text=p->>'access' or owner_of(e.org)));
  if o.state='held' and o.until_at<=clock_timestamp() then perform maintain(e);select * into o from orders where id=o.id;end if;
  return checkout(e,o,op,p);
 elsif op='scan' then return scan(e,p);
 elsif op='reserve' then perform maintain(e);return reserve(e,p);
 elsif op='report' then
  perform require(u is not null and permitted(e,p->>'code'));
  insert into audit(actor,event,action,detail) values(u,e.id,op,jsonb_build_object('reason',left(p->>'reason',500)));return '{}';
 end if;
 perform require(owner_of(e.org));
 if op='dashboard' then
  perform maintain(e);
  return jsonb_build_object('event',e,
    'tickets',coalesce((select jsonb_agg(ticket_view(b,e,false)||jsonb_build_object('order',to_jsonb(m)-'access_key','feedback',f) order by b.created desc) from tickets b join orders m on m.id=b.booking left join feedback f on f.ticket=b.id where b.event=e.id),'[]'),
    'staff',coalesce((select jsonb_agg(to_jsonb(b)) from staff b where b.event=e.id),'[]'),
    'scans',coalesce((select jsonb_agg(to_jsonb(x)) from (select * from scans where event=e.id order by created desc limit 100) x),'[]'),
    'notices',coalesce((select jsonb_agg(to_jsonb(x)) from notices x where event=e.id),'[]'));
 elsif op='state' then
  a:=p->>'state';
  perform require(e.state<>'cancelled' and (a<>'completed' or now()>=e.ends) and (a<>'archived' or e.ends<=now()),'Invalid event transition');
  if a='cancelled' then
   for o in select * from orders where event=e.id and state in ('confirmed','held','waiting','review') loop
    perform close_order(o,case when o.state='confirmed' and o.amount>0 then 'refunded' else 'cancelled' end);
   end loop;
  end if;
  update events set state=a where id=e.id;
 elsif op='invite' then
  insert into staff(event,email,permissions) values(e.id,lower(trim(p->>'email')),array(select jsonb_array_elements_text(p->'permissions')))
   on conflict(event,email) do update set permissions=excluded.permissions;
 elsif op='remove' then delete from staff where event=e.id and email=p->>'email';
 elsif op='notice' then insert into notices(event,body) values(e.id,left(p->>'body',1200));
 elsif op in ('correct','review','revoke','reissue') then
  select * into t from tickets where id=(p->>'ticket')::uuid and event=e.id and active and token is not null;
  perform require(found);
  if op='correct' then
   perform require(length(trim(p->>'reason'))>=4 and (p->>'entered')::timestamptz<(p->>'exited')::timestamptz and (p->>'exited')::timestamptz<=clock_timestamp(),'Enter valid past times and a reason');
   q:=coalesce(p->>'session','');
   if (p->>'replace')::boolean then
    insert into audit(actor,event,action,detail) select u,e.id,'previous intervals',to_jsonb(i) from intervals i where ticket=t.id and scope=q;
    delete from intervals where ticket=t.id and scope=q;
   end if;
   insert into intervals(ticket,scope,entered,exited) values(t.id,q,(p->>'entered')::timestamptz,(p->>'exited')::timestamptz);
   update tickets set reviewed=false where id=t.id returning * into t;
  elsif op='review' then update tickets set reviewed=true where id=t.id returning * into t;
  elsif op='revoke' then update certificates set revoked=clock_timestamp() where ticket=t.id;
  elsif op='reissue' then
   perform require((progress(t,e)->>'eligible')::boolean,'Attendance requirements not met');
   update certificates set revoked=null,id=gen_random_uuid(),issued=clock_timestamp() where ticket=t.id;
  end if;
  if op<>'revoke' then perform issue(t,e);end if;
 else raise exception 'Unknown operation';
 end if;
 insert into audit(actor,event,action,detail) values(u,e.id,op,p-'code'-'access');
 perform touch(e.id);return '{}';
end$$;
revoke all on function tte.track(text,jsonb) from public;


create function tte.jobs() returns void language plpgsql security definer set search_path=pg_catalog,tte,pg_temp as $$
declare e events; t tickets;
begin
 delete from limits where period<now()-interval '1 day';
 for e in select * from events b where exists(select from orders m where m.event=b.id and (m.state='waiting' and b.ends>now() or m.state='held' and m.until_at<=now()))
 or (b.state in ('published','ongoing','completed','archived') and b.ends between now()-interval '2 days' and now() and (settings->>'certify')::boolean and exists(select from tickets x where x.event=b.id and x.active and x.token is not null and not exists(select from certificates c where c.ticket=x.id)))
 for update skip locked loop
  perform maintain(e);
  if e.ends<=now() then
   for t in select * from tickets where event=e.id and active and token is not null loop perform issue(t,e);end loop;
  end if;
 end loop;
end$$;
revoke execute on all functions in schema tte from public,anon,authenticated;
reset search_path;
