create schema if not exists professional_visibility;
revoke all on schema professional_visibility from public;
grant usage on schema professional_visibility to anon, authenticated;
create or replace function professional_visibility.active_professional(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles p where p.id=p_id and p.active and p.role in ('admin','tarologist'));
$$;
revoke all on function professional_visibility.active_professional(uuid) from public;
grant execute on function professional_visibility.active_professional(uuid) to anon, authenticated;
create table if not exists public.professional_public_profiles (
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 display_name text not null default '' check (char_length(display_name)<=120),
 phone1 text not null default '' check (char_length(phone1)<=40),
 phone2 text not null default '' check (char_length(phone2)<=40),
 phone3 text not null default '' check (char_length(phone3)<=40),
 public_email text not null default '' check (char_length(public_email)<=254),
 bio text not null default '' check (char_length(bio)<=1200),
 photo_data text not null default '' check (char_length(photo_data)<=160000 and (photo_data='' or photo_data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$')),
 published boolean not null default false,
 updated_at timestamptz not null default now()
);
alter table public.professional_public_profiles enable row level security;
revoke all on public.professional_public_profiles from anon, authenticated;
grant select on public.professional_public_profiles to anon, authenticated;
grant insert, update, delete on public.professional_public_profiles to authenticated;
create policy professional_card_public_read on public.professional_public_profiles for select to anon,authenticated
using (published and professional_visibility.active_professional(owner_id));
create policy professional_card_owner_read on public.professional_public_profiles for select to authenticated
using ((owner_id=(select auth.uid()) and professional_visibility.active_professional(owner_id)) or (select public.is_admin()));
create policy professional_card_owner_insert on public.professional_public_profiles for insert to authenticated
with check (owner_id=(select auth.uid()) and professional_visibility.active_professional(owner_id));
create policy professional_card_owner_update on public.professional_public_profiles for update to authenticated
using (owner_id=(select auth.uid()) and professional_visibility.active_professional(owner_id))
with check (owner_id=(select auth.uid()) and professional_visibility.active_professional(owner_id));
create policy professional_card_owner_delete on public.professional_public_profiles for delete to authenticated
using (owner_id=(select auth.uid()) and professional_visibility.active_professional(owner_id));
