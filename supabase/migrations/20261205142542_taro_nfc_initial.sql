-- NFC do Tarô Leituras. Aplicar somente após revisão e backup do projeto-alvo.
begin;

alter table public.session_cards drop constraint if exists session_cards_source_check;
alter table public.session_cards add constraint session_cards_source_check
  check (source in ('camera', 'manual', 'template', 'nfc'));

create table if not exists public.nfc_readers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  label text not null check (length(label) between 1 and 80),
  enabled boolean not null default true,
  active_session_id uuid references public.sessions(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists nfc_readers_owner_idx on public.nfc_readers(owner_id);

create table if not exists public.nfc_reader_secrets (
  reader_id uuid primary key references public.nfc_readers(id) on delete cascade,
  sha256_hex text not null check (sha256_hex ~ '^[a-f0-9]{64}$'),
  rotated_at timestamptz not null default now()
);

create table if not exists public.nfc_tag_bindings (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  uid_hex text not null check (uid_hex ~ '^([0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$'),
  card_id integer not null references public.cards(id),
  created_at timestamptz not null default now(),
  primary key (owner_id, uid_hex),
  unique (owner_id, card_id)
);

create table if not exists public.nfc_scan_events (
  id uuid primary key default gen_random_uuid(),
  event_key text not null check (event_key ~ '^[0-9A-Fa-f]{32}$'),
  reader_id uuid not null references public.nfc_readers(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid references public.sessions(id) on delete set null,
  uid_hex text not null check (uid_hex ~ '^([0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$'),
  card_id integer references public.cards(id),
  outcome text not null check (outcome in ('mapped', 'unmapped', 'no_session', 'repeat')),
  session_card_id uuid references public.session_cards(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (reader_id, event_key)
);
create index if not exists nfc_scan_events_session_idx on public.nfc_scan_events(session_id, created_at desc);
create index if not exists nfc_scan_events_owner_idx on public.nfc_scan_events(owner_id, created_at desc);

alter table public.nfc_readers enable row level security;
alter table public.nfc_reader_secrets enable row level security;
alter table public.nfc_tag_bindings enable row level security;
alter table public.nfc_scan_events enable row level security;

revoke all on public.nfc_readers, public.nfc_reader_secrets,
  public.nfc_tag_bindings, public.nfc_scan_events from anon;
grant all on public.nfc_readers, public.nfc_reader_secrets,
  public.nfc_tag_bindings, public.nfc_scan_events to service_role;

revoke all on public.nfc_reader_secrets from authenticated;
revoke all on public.nfc_readers, public.nfc_tag_bindings, public.nfc_scan_events from authenticated;
grant select, update on public.nfc_readers to authenticated;
grant select, insert, update, delete on public.nfc_tag_bindings to authenticated;
grant select on public.nfc_scan_events to authenticated;

drop policy if exists nfc_readers_read_own on public.nfc_readers;
create policy nfc_readers_read_own on public.nfc_readers for select to authenticated
  using (owner_id = (select auth.uid()));
drop policy if exists nfc_readers_update_own on public.nfc_readers;
create policy nfc_readers_update_own on public.nfc_readers for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
drop policy if exists nfc_tags_owner_select on public.nfc_tag_bindings;
create policy nfc_tags_owner_select on public.nfc_tag_bindings for select to authenticated
  using (owner_id = (select auth.uid()));
drop policy if exists nfc_tags_owner_insert on public.nfc_tag_bindings;
create policy nfc_tags_owner_insert on public.nfc_tag_bindings for insert to authenticated
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.active));
drop policy if exists nfc_tags_owner_update on public.nfc_tag_bindings;
create policy nfc_tags_owner_update on public.nfc_tag_bindings for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
drop policy if exists nfc_tags_owner_delete on public.nfc_tag_bindings;
create policy nfc_tags_owner_delete on public.nfc_tag_bindings for delete to authenticated
  using (owner_id = (select auth.uid()));
drop policy if exists nfc_events_owner_select on public.nfc_scan_events;
create policy nfc_events_owner_select on public.nfc_scan_events for select to authenticated
  using (owner_id = (select auth.uid()));

create schema if not exists private;
revoke all on schema private from public;
create or replace function private.nfc_apply_scan() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_reader public.nfc_readers%rowtype;
  v_card integer;
  v_next_pos integer;
begin
  select * into v_reader from public.nfc_readers where id = new.reader_id;
  if not found or not v_reader.enabled or v_reader.owner_id <> new.owner_id then
    raise exception 'Invalid NFC reader owner' using errcode = '22023';
  end if;
  if new.session_id is distinct from v_reader.active_session_id then
    raise exception 'NFC active session mismatch' using errcode = '22023';
  end if;
  if new.outcome <> 'mapped' then
    if new.card_id is not null then raise exception 'Invalid unmapped card' using errcode = '22023'; end if;
    return new;
  end if;
  if new.session_id is null or new.card_id is null then
    raise exception 'Mapped scan requires session and card' using errcode = '22023';
  end if;
  select b.card_id into v_card from public.nfc_tag_bindings b
    where b.owner_id = new.owner_id and b.uid_hex = new.uid_hex;
  if v_card is distinct from new.card_id then raise exception 'NFC tag mapping mismatch' using errcode = '22023'; end if;
  perform 1 from public.sessions s where s.id = new.session_id
    and s.created_by = new.owner_id and s.status = 'live' for update;
  if not found then raise exception 'No authorized live session' using errcode = '22023'; end if;
  select sc.id into new.session_card_id from public.session_cards sc
    where sc.session_id = new.session_id and sc.card_id = new.card_id order by sc.revealed_at limit 1;
  if found then new.outcome := 'repeat'; return new; end if;
  select coalesce(max(sc.position), 0) + 1 into v_next_pos
    from public.session_cards sc where sc.session_id = new.session_id;
  insert into public.session_cards(session_id, position, card_id, is_reversed, source, confidence)
    values (new.session_id, v_next_pos, new.card_id, false, 'nfc', 1.0)
    returning id into new.session_card_id;
  return new;
end;
$$;
revoke all on function private.nfc_apply_scan() from public;
drop trigger if exists trg_nfc_apply_scan on public.nfc_scan_events;
create trigger trg_nfc_apply_scan before insert on public.nfc_scan_events
  for each row execute function private.nfc_apply_scan();

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'nfc_scan_events') then
      alter publication supabase_realtime add table public.nfc_scan_events;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'session_cards') then
      alter publication supabase_realtime add table public.session_cards;
    end if;
  end if;
end $$;
commit;
