-- Extend client records without rewriting existing personal data.
alter table public.clients add column if not exists phone_secondary text not null default '';
alter table public.clients add column if not exists interest_topics text[] not null default '{}';

-- Preserve independent reading history when the client record is deleted.
alter table public.sessions drop constraint sessions_client_id_fkey;
alter table public.sessions add constraint sessions_client_id_fkey foreign key (client_id) references public.clients(id) on delete set null;

-- Require an active professional for destructive client operations, including cascades.
create policy clients_delete_active_professional on public.clients as restrictive for delete to authenticated using (
  exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and (p.role='admin' or (p.role='tarologist' and clients.created_by=p.id)))
);

-- Private, bounded photo records; no public URL or object cleanup gap.
create table public.client_photos (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  slot integer not null check (slot between 1 and 8),
  image_data text not null check (length(image_data) between 24 and 700000 and image_data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'),
  created_at timestamptz not null default now(),
  authorization_confirmed_by uuid not null default auth.uid(),
  unique(client_id,slot)
);
alter table public.client_photos enable row level security;
revoke all on public.client_photos from public, anon, authenticated;
grant select, insert, delete on public.client_photos to authenticated;
create policy client_photos_select on public.client_photos for select to authenticated using (
  exists (select 1 from public.profiles p join public.clients c on c.id=client_photos.client_id where p.id=(select auth.uid()) and p.active and (p.role='admin' or (p.role='tarologist' and c.created_by=p.id)))
);
create policy client_photos_insert on public.client_photos for insert to authenticated with check (
  authorization_confirmed_by = (select auth.uid()) and exists (select 1 from public.profiles p join public.clients c on c.id=client_photos.client_id where p.id=(select auth.uid()) and p.active and (p.role='admin' or (p.role='tarologist' and c.created_by=p.id)))
);
create policy client_photos_delete on public.client_photos for delete to authenticated using (
  exists (select 1 from public.profiles p join public.clients c on c.id=client_photos.client_id where p.id=(select auth.uid()) and p.active and (p.role='admin' or (p.role='tarologist' and c.created_by=p.id)))
);
create index if not exists sessions_client_status_idx on public.sessions(client_id,status);
