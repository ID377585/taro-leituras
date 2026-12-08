create table public.reading_script_versions (
  id bigint generated always as identity primary key,
  opening_style text not null default 'standard' check (opening_style in ('standard','acolhedor')),
  card_style text not null default 'standard' check (card_style in ('standard','dialogo')),
  closing_style text not null default 'standard' check (closing_style in ('standard','pratico')),
  theme_order text not null default 'standard' check (theme_order in ('standard','afetivo','familia','pratico')),
  zodiac_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
alter table public.reading_script_versions enable row level security;
revoke all on public.reading_script_versions from public, anon, authenticated;
grant select, insert on public.reading_script_versions to authenticated;
grant usage, select on sequence public.reading_script_versions_id_seq to authenticated;
create policy reading_script_staff_read on public.reading_script_versions for select to authenticated using (exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role in ('admin','tarologist')));
create policy reading_script_admin_insert on public.reading_script_versions for insert to authenticated with check (created_by=(select auth.uid()) and exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role='admin'));
insert into public.reading_script_versions (created_by) values (null);
