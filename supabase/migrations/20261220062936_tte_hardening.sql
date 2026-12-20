-- Pin all remaining internal functions. Private tables intentionally use deny-all RLS.
do $$
declare fn regprocedure;
begin
 for fn in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='tte' and p.proconfig is null
 loop execute format('alter function %s set search_path=pg_catalog,tte,pg_temp',fn);end loop;
end$$;
create index staff_account on tte.staff(member);
create index organizer_account on tte.orgs(owner_id);
create index held_seats on tte.tickets(event,seat);
create index order_type on tte.orders(event,type);
create index event_notices on tte.notices(event,created);
create index venue_templates on tte.venues(org);
create index audit_event on tte.audit(event,created);
create index meter_expiry on tte.limits(period);
-- Require a confirmed account, a matching workspace or open event and bounded object counts.
create function tte.can_upload(bucket text,path text) returns boolean language plpgsql security definer
set search_path=pg_catalog,tte,pg_temp as $$
declare u uuid:=auth.uid();
begin
 if u is null or split_part(path,'/',1)<>u::text or exists(select from people where id=u and suspended)
 or not exists(select from auth.users where id=u and email_confirmed_at is not null) then return false;end if;
 if bucket='tte-brand' then
  if not exists(select from orgs where owner_id=u and not frozen) then return false;end if;
 elsif bucket='tte-forms' then
  if not exists(select from events b join orgs o on o.id=b.org where b.id::text=split_part(path,'/',2) and not o.frozen and b.state in ('published','ongoing') and b.ends>now() and exists(select from jsonb_array_elements(b.settings->'fields') field where field->>'kind'='file')) then return false;end if;
 else return false;
 end if;
 return (select count(*) from storage.objects where bucket_id=bucket and name like u::text||'/%')<50;
end$$;
revoke all on function tte.can_upload(text,text) from public;
grant execute on function tte.can_upload(text,text) to authenticated;
alter policy tte_upload on storage.objects with check(tte.can_upload(bucket_id,name));
