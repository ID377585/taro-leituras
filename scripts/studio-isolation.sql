-- Run as SQL editor owner in a transaction. Always roll back the test fixtures.
begin;
do $$
declare
 a uuid; b uuid; key text; n integer;
 doc jsonb := '{"brand":{},"campaigns":[],"assets":[]}'::jsonb;
begin
 select id into strict a from public.profiles where active and role='tarologist' limit 1;
 select id into strict b from public.profiles where active and id<>a and role in ('admin','tarologist') order by role limit 1;
 key := a::text||'/'||gen_random_uuid()::text;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
 set local role authenticated;
 if exists(select 1 from public.studio_workspaces) then raise exception 'Use empty QA profile'; end if;
 insert into public.studio_workspaces(owner_id,payload) values(a,doc);
 update public.studio_workspaces set revision=2,payload=doc||'{"edit":1}' where owner_id=a and revision=1;
 if not exists(select 1 from public.studio_versions where revision=1 and payload=doc) then raise exception 'history'; end if;
 update public.studio_workspaces set revision=2,payload=doc where owner_id=a and revision=1;
 if found then raise exception 'stale edit'; end if;
 insert into storage.objects(bucket_id,name,owner_id) values('studio-assets',key,a::text);
 if not exists(select 1 from storage.objects where bucket_id='studio-assets' and name=key) then raise exception 'asset missing'; end if;
 insert into public.scheduled_posts(created_by,title,caption,media_path,media_type,networks,scheduled_at,status)
 values(a,key,'QA','','none',array['facebook'],now()+interval '365 day','draft');
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true);
 if auth.uid()<>b then raise exception 'jwt'; end if;
 if exists(select 1 from public.studio_workspaces where owner_id=a)
 or exists(select 1 from public.studio_versions where owner_id=a)
 or exists(select 1 from storage.objects where name=key)
 or exists(select 1 from public.scheduled_posts where title=key) then raise exception 'cross read'; end if;
 update public.studio_workspaces set revision=3,payload=doc where owner_id=a;
 if found then raise exception 'cross write'; end if;
 delete from public.scheduled_posts where title=key;
 if found then raise exception 'cross delete'; end if;
 begin
   insert into storage.objects(bucket_id,name,owner_id) values('studio-assets',a::text||'/'||gen_random_uuid()::text,b::text);
   raise exception 'cross upload';
 exception when insufficient_privilege then null; end;
 begin
   insert into public.studio_workspaces(owner_id,payload) values(a,doc);
   raise exception 'spoof';
 exception when insufficient_privilege then null; end;
 begin
   delete from public.studio_versions where owner_id=a;
   raise exception 'history grants';
 exception when insufficient_privilege then null; end;
 reset role;
 if has_table_privilege('anon','public.studio_workspaces','SELECT') then raise exception 'anonymous'; end if;
end $$;
select 'PASS: workspace, history, stale edit, queue, storage, roles' as result;
rollback;
