-- SYNTHETIC BASELINE ONLY. Never deploy to a hosted project.
create table public.profiles(id uuid primary key references auth.users(id), role text not null, active boolean not null default true, full_name text);
create table public.cards(id integer primary key);
create table public.sessions(id uuid primary key default gen_random_uuid(),created_by uuid references public.profiles(id),status text);
create table public.session_cards(id uuid primary key default gen_random_uuid(),session_id uuid references public.sessions(id),card_id integer references public.cards(id),position int,is_reversed bool,source text,confidence numeric,revealed_at timestamptz default now());
create table public.guest_access_rate_limits(key_hash text primary key,window_started_at timestamptz,attempts int,blocked_until timestamptz,updated_at timestamptz);
alter table public.profiles enable row level security;
alter table public.cards enable row level security;
alter table public.sessions enable row level security;
alter table public.session_cards enable row level security;
alter table public.guest_access_rate_limits enable row level security;
grant all on all tables in schema public to service_role;
grant select on public.profiles to authenticated;
create policy fixture_profile_self on public.profiles for select to authenticated using(id=auth.uid());
