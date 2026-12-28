begin;
create table public.studio_workspaces (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  revision integer not null default 1 check (revision > 0),
  payload jsonb not null check (jsonb_typeof(payload)='object'
    and payload ?& array['brand','campaigns','assets']
    and jsonb_typeof(payload->'brand')='object'
    and jsonb_typeof(payload->'campaigns')='array'
    and jsonb_typeof(payload->'assets')='array'
    and octet_length(payload::text)<=2097152),
  updated_at timestamptz not null default now()
);
create table public.studio_versions (
  owner_id uuid references public.studio_workspaces(owner_id) on delete cascade,
  revision integer not null,
  payload jsonb not null,
  saved_at timestamptz not null,
  primary key(owner_id, revision)
);
alter table public.studio_workspaces enable row level security;
alter table public.studio_versions enable row level security;
revoke all on public.studio_workspaces, public.studio_versions from public, anon, authenticated;
grant select on public.studio_workspaces, public.studio_versions to authenticated;
grant insert(owner_id,payload), update(revision,payload) on public.studio_workspaces to authenticated;
create policy studio_owner on public.studio_workspaces for all to authenticated
using (owner_id=(select auth.uid()) and exists (select 1 from public.profiles where id=(select auth.uid()) and active and role in ('admin','tarologist')))
with check (owner_id=(select auth.uid()) and exists (select 1 from public.profiles where id=(select auth.uid()) and active and role in ('admin','tarologist')));
create policy studio_history on public.studio_versions for select to authenticated
using (owner_id=(select auth.uid()) and exists (select 1 from public.studio_workspaces w where w.owner_id=studio_versions.owner_id));

create function public.studio_keep_revision() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.owner_id<>old.owner_id or new.revision<>old.revision+1 then
    raise exception 'Invalid workspace revision' using errcode='40001';
  end if;
  insert into public.studio_versions values(old.owner_id,old.revision,old.payload,old.updated_at);
  delete from public.studio_versions where owner_id=old.owner_id and revision<=old.revision-30;
  new.updated_at=clock_timestamp();
  return new;
end $$;
revoke all on function public.studio_keep_revision() from public,anon,authenticated;
create trigger studio_snapshot before update on public.studio_workspaces
  for each row execute function public.studio_keep_revision();

-- The publishing worker uses service_role. Interactive access stays personal even for admins.
create policy studio_personal_queue on public.scheduled_posts as restrictive for all to authenticated
  using (created_by=(select auth.uid())) with check (created_by=(select auth.uid()));
create policy studio_post_media_owner on storage.objects as restrictive for update to authenticated
  using (bucket_id<>'post-media' or owner_id=(select auth.uid())::text)
  with check (bucket_id<>'post-media' or owner_id=(select auth.uid())::text);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('studio-assets','studio-assets',false,52428800,
array['image/jpeg','image/png','image/webp','video/mp4','video/webm','audio/mpeg','audio/wav','audio/mp4','audio/webm','audio/x-wav']);
create policy studio_asset_read on storage.objects for select to authenticated
  using(bucket_id='studio-assets' and (storage.foldername(name))[1]=(select auth.uid())::text
    and exists(select 1 from public.profiles where id=(select auth.uid()) and active and role in ('admin','tarologist')));
create policy studio_asset_add on storage.objects for insert to authenticated
  with check(bucket_id='studio-assets' and (storage.foldername(name))[1]=(select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'
    and exists(select 1 from public.profiles where id=(select auth.uid()) and active and role in ('admin','tarologist')));
commit;
