-- Preserve the independent credentials on orders and tickets. Existing invitation
-- URLs keep working. A slug alone no longer grants access, even for previews.
update tte.events set visibility = 'private' where visibility <> 'private';
alter table tte.events add constraint invitation_only check (visibility = 'private');
drop index if exists tte.discovery;

create or replace function tte.permitted(e tte.events, code text)
returns boolean language sql stable set search_path = pg_catalog, tte, pg_temp as $$
  select coalesce(e.secret::text = code, false) and (
    owner_of(e.org) or (
      e.state in ('published', 'ongoing', 'completed')
      and exists (select from orgs where id = e.org and not frozen)
    )
  )
$$;

-- Keep the existing RPC contract for cached clients. The underlying dispatcher
-- can only be invoked by the function owner.
alter function tte.track(text,jsonb) rename to track_core;
revoke all on function tte.track_core(text,jsonb) from public, anon, authenticated;

create function tte.track(op text, p jsonb default '{}')
returns jsonb language plpgsql security definer
set search_path = pg_catalog, tte, pg_temp as $$
declare
  eid uuid;
  u uuid := auth.uid();
begin
  if op = 'discover' then
    return '[]'::jsonb;
  elsif op = 'save' then
    p := jsonb_set(p, '{visibility}', '"private"');
  elsif op = 'renew_invite' then
    perform require(exists (select from auth.users where id = u and email_confirmed_at is not null)
        and not exists (select from people where id = u and suspended));
    perform throttle(u::text || op, 10);
    update events set secret = gen_random_uuid()
      where id = (p->>'event')::uuid and owner_of(org) and secret::text = p->>'code'
      returning id into eid;
    perform require(found, 'Unable to replace this link. Refresh the event and try again.');
    insert into audit(actor,event,action) values(u,eid,op);
    perform touch(eid);
    return '{}'::jsonb;
  end if;
  return track_core(op,p);
end
$$;
revoke all on function tte.track(text,jsonb) from public;
grant execute on function tte.track(text,jsonb) to anon, authenticated;
create or replace function public.track(op text, p jsonb default '{}')
returns jsonb language sql security invoker set search_path = '' as $$ select tte.track(op,p) $$;
