alter table public.sessions add column consultation_started_at timestamptz;
alter table public.sessions add column consultation_duration_seconds integer generated always as (case when consultation_started_at is not null and ended_at is not null then greatest(0,floor(extract(epoch from ended_at-consultation_started_at))::integer) else null end) stored;
create table public.session_chat_entries (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references public.sessions(id) on delete cascade,
 sender text not null check(sender in ('host','guest')),
 text text not null default '' check(char_length(text)<=500),
 file_name text check(char_length(file_name)<=180),
 file_type text,
 file_size integer check(file_size between 1 and 10485760),
 file_path text,
 ready boolean not null default true,
 created_at timestamptz not null default now()
);
create index session_chat_entries_session_time on public.session_chat_entries(session_id,created_at,id);
alter table public.session_chat_entries enable row level security;
revoke all on public.session_chat_entries from anon,authenticated;
create table public.session_guest_location (
 session_id uuid primary key references public.sessions(id) on delete cascade,
 latitude double precision not null check(latitude between -90 and 90),
 longitude double precision not null check(longitude between -180 and 180),
 accuracy_m double precision not null check(accuracy_m between 0 and 100000),
 address text not null default '' check(char_length(address)<=240),
 house_number text not null default '' check(char_length(house_number)<=30),
 postal_code text not null default '' check(char_length(postal_code)<=30),
 captured_at timestamptz not null default now()
);
alter table public.session_guest_location enable row level security;
revoke all on public.session_guest_location from anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit) values('session-chat-private','session-chat-private',false,10485760);
create function professional_visibility.guard_chat_quota() returns trigger language plpgsql set search_path='' as $$
declare n bigint; bytes bigint;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.session_id::text,0));
 select count(*),coalesce(sum(file_size),0) into n,bytes from public.session_chat_entries where session_id=new.session_id;
 if n>=500 or bytes+coalesce(new.file_size,0)>52428800 then raise exception 'Session chat quota exceeded';end if;
 return new;
end $$;
create trigger session_chat_quota before insert on public.session_chat_entries for each row execute function professional_visibility.guard_chat_quota();
