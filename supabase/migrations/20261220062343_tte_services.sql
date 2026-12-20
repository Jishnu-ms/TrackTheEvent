-- Keep the privileged entry point in the unexposed schema.
grant execute on function tte.track(text,jsonb) to anon,authenticated;
alter function tte.track(text,jsonb) set search_path=pg_catalog,tte,pg_temp;
grant usage on schema tte to anon,authenticated;
revoke all on all tables in schema tte from public,anon,authenticated;
create function public.track(op text,p jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$ select tte.track(op,p) $$;
revoke all on function public.track(text,jsonb) from public;
grant execute on function public.track(text,jsonb) to anon,authenticated;

create extension if not exists vector with schema extensions;
set search_path=tte,extensions,pg_catalog;
create table documents(id uuid primary key default gen_random_uuid(),event uuid not null references events,title text not null,created timestamptz default now());
create table chunks(id uuid primary key default gen_random_uuid(),doc uuid references documents on delete cascade,position int,body text,embedding extensions.vector(384));
create index chunk_document on chunks(doc);
create index event_documents on documents(event);
alter table documents enable row level security;
alter table chunks enable row level security;
-- A small, deterministic bag-of-words embedding keeps event content within Postgres.
create function embed(body text) returns extensions.vector language sql immutable set search_path=pg_catalog,extensions as $$
 with tokens as (select lower(word) word from regexp_split_to_table(body,'[^[:alnum:]]+') word where length(word)>2 and lower(word) not in ('the','that','does','what','are','for','from','and','can','where','when','how','will','with','there','this')),
 features as (select abs(hashtext(word)::bigint)%384 bucket,count(*) weight from tokens group by 1)
 select array_agg(coalesce(weight,0)::real order by i)::extensions.vector from generate_series(0,383) i left join features on bucket=i
$$;
create function knowledge(op text,p jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,tte,extensions,pg_temp as $$
declare e events; d uuid; u uuid:=auth.uid(); body text:=p->>'text'; q text:=p->>'question'; v jsonb;
begin
 perform require(not exists(select from people where id=u and suspended));
 perform require(octet_length(p::text)<=130000,'Maximum document size is 120 KB');
 if op='draft' then
  perform require(owner_of((p->>'org')::uuid));
  perform throttle('draft'||u,3);return '{"ok":true}';
 end if;
 select * into e from events where id=(p->>'event')::uuid;
 perform require(found);
 if op='ask' then
  perform require(permitted(e,p->>'code') and (e.settings->>'chat')::boolean and length(q) between 3 and 400);
  perform throttle('ask'||e.id,60);
  with sources as (
    select m.title,c.body,c.embedding from documents m join chunks c on c.doc=m.id where m.event=e.id
    union all select 'Event details',b,embed(b) from unnest(array[e.title||' · '||(e.settings->>'venue')||' · '||to_char(e.starts at time zone (e.settings->>'zone'),'DD Mon YYYY HH24:MI')||' '||(e.settings->>'zone'),e.settings->>'description',e.settings->>'rules',e.settings->>'faq',e.settings->>'contact']) b where b is not null
    union all select 'Agenda',s.title||' · '||to_char(s.starts at time zone (e.settings->>'zone'),'DD Mon HH24:MI'),embed(s.title) from sessions s where s.event=e.id
    union all select 'Tickets',s.title||' · INR '||s.price,embed('price cost ticket fee '||s.title) from types s where s.event=e.id
  ), ranked as (
    select src.title,src.body,src.embedding <=> embed(q) distance from sources src
    where to_tsvector('simple',src.body) @@ to_tsquery('simple',array_to_string(tsvector_to_array(to_tsvector('simple',q)),' | '))
    order by distance limit 3)
  select coalesce(jsonb_agg(jsonb_build_object('source',title,'text',left(r.body,1100)) order by distance) filter(where distance<0.92),'[]') into v from ranked r;
  return v;
 end if;
 perform require(owner_of(e.org));
 if op='add' then
  perform throttle('docs'||u,5);
  perform require(length(trim(body)) between 3 and 120000 and (select count(*) from documents where event=e.id)<10,'Limit is 10 documents of up to 120,000 characters per event');
  insert into documents(event,title) values(e.id,left(p->>'title',100)) returning id into d;
  insert into chunks(doc,position,body,embedding) select d,i,substr(body,i,1000),embed(substr(body,i,1000)) from generate_series(1,length(body),850) i;
 elsif op='delete' then delete from documents where event=e.id and id=(p->>'id')::uuid;end if;
 return coalesce((select jsonb_agg(to_jsonb(m)) from documents m where event=e.id),'[]');
end$$;
revoke all on function knowledge(text,jsonb),embed(text) from public;
grant execute on function knowledge(text,jsonb) to anon,authenticated;
create function public.knowledge(op text,p jsonb) returns jsonb language sql security invoker set search_path='' as $$select tte.knowledge(op,p)$$;
revoke all on function public.knowledge(text,jsonb) from public;
grant execute on function public.knowledge(text,jsonb) to anon,authenticated;

-- Visitors can read public branding. Private answers have signed, time-limited downloads.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('tte-brand','tte-brand',true,2097152,array['image/jpeg','image/png','image/webp']),
 ('tte-forms','tte-forms',false,2097152,array['application/pdf','image/jpeg','image/png']);
create function can_read(name text) returns boolean language sql security definer set search_path=pg_catalog,tte,pg_temp as $$
 select exists(select from events e where e.id::text=split_part($1,'/',2) and owner_of(e.org)) and not exists(select from people where id=auth.uid() and suspended)
$$;
revoke all on function can_read(text) from public;
grant execute on function can_read(text) to authenticated;
create policy tte_upload on storage.objects for insert to authenticated with check(bucket_id in ('tte-brand','tte-forms') and split_part(name,'/',1)=auth.uid()::text);
create policy tte_read on storage.objects for select to authenticated using(bucket_id in ('tte-brand','tte-forms') and (split_part(name,'/',1)=auth.uid()::text or (bucket_id='tte-forms' and tte.can_read(name))));
create policy tte_delete on storage.objects for delete to authenticated using(bucket_id in ('tte-brand','tte-forms') and split_part(name,'/',1)=auth.uid()::text);
reset search_path;
do $$begin
 if exists(select from pg_available_extensions where name='pg_cron') then
  create extension if not exists pg_cron;
  perform cron.schedule('tte-maintenance','* * * * *','select tte.jobs()');
 end if;
end$$;
