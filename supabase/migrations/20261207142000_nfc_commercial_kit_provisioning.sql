-- Commercial NFC kit provisioning and ownership flow.
create table if not exists public.nfc_kits (
  id uuid primary key default gen_random_uuid(),
  kit_code text not null unique check (kit_code ~ '^KIT-[A-Z0-9]{6,12}$'),
  label text not null check (char_length(label) between 1 and 100),
  deck_name text not null check (char_length(deck_name) between 1 and 120),
  card_total integer not null default 78 check (card_total between 1 and 200),
  status text not null default 'draft' check (status in ('draft','ready','shipped','active','suspended','retired')),
  intended_email text,
  owner_id uuid references public.profiles(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  wifi_ap_ssid text not null unique,
  verified_at timestamptz, shipped_at timestamptz, activated_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.nfc_kit_secrets (
  kit_id uuid primary key references public.nfc_kits(id) on delete cascade,
  activation_sha256 text not null unique check (activation_sha256 ~ '^[a-f0-9]{64}$'),
  setup_pin text not null check (setup_pin ~ '^[0-9]{8}$'),
  activation_expires_at timestamptz, activation_used_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.nfc_kit_cards (
  kit_id uuid not null references public.nfc_kits(id) on delete cascade,
  uid_hex text not null check (uid_hex ~ '^([0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$'),
  card_id integer not null references public.cards(id),
  verified boolean not null default false, verified_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (kit_id,uid_hex), unique(kit_id,card_id)
);
create table if not exists public.nfc_kit_events (
  id uuid primary key default gen_random_uuid(),
  kit_id uuid not null references public.nfc_kits(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (event_type in ('created','card_bound','verified','shipped','activated','suspended','reactivated','transfer_reset','retired')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.nfc_readers
  add column if not exists kit_id uuid references public.nfc_kits(id) on delete set null,
  add column if not exists device_serial text,
  add column if not exists firmware_version text not null default '',
  add column if not exists wifi_ssid text not null default '',
  add column if not exists wifi_rssi integer,
  add column if not exists last_seen_at timestamptz,
  add column if not exists setup_mode boolean not null default false;
create unique index if not exists nfc_readers_kit_unique on public.nfc_readers(kit_id) where kit_id is not null;
create unique index if not exists nfc_readers_device_serial_unique on public.nfc_readers(device_serial) where device_serial is not null;
create index if not exists nfc_kits_owner_idx on public.nfc_kits(owner_id);
create index if not exists nfc_kits_status_idx on public.nfc_kits(status);
create index if not exists nfc_kit_cards_kit_idx on public.nfc_kit_cards(kit_id,card_id);
create index if not exists nfc_kit_events_kit_idx on public.nfc_kit_events(kit_id,created_at desc);
alter table public.nfc_kits enable row level security;
alter table public.nfc_kit_secrets enable row level security;
alter table public.nfc_kit_cards enable row level security;
alter table public.nfc_kit_events enable row level security;
revoke all on public.nfc_kits,public.nfc_kit_secrets,public.nfc_kit_cards,public.nfc_kit_events from public,anon,authenticated;
grant all on public.nfc_kits,public.nfc_kit_secrets,public.nfc_kit_cards,public.nfc_kit_events to service_role;
grant select on public.nfc_kits,public.nfc_kit_cards,public.nfc_kit_events to authenticated;
drop policy if exists nfc_kits_read on public.nfc_kits;
create policy nfc_kits_read on public.nfc_kits for select to authenticated using (
  owner_id=(select auth.uid()) or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role='admin')
);
drop policy if exists nfc_kit_cards_read on public.nfc_kit_cards;
create policy nfc_kit_cards_read on public.nfc_kit_cards for select to authenticated using (
  exists(select 1 from public.nfc_kits k where k.id=kit_id and (k.owner_id=(select auth.uid()) or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role='admin')))
);
drop policy if exists nfc_kit_events_read on public.nfc_kit_events;
create policy nfc_kit_events_read on public.nfc_kit_events for select to authenticated using (
  exists(select 1 from public.nfc_kits k where k.id=kit_id and (k.owner_id=(select auth.uid()) or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role='admin')))
);
revoke update on public.nfc_readers from authenticated;
grant select on public.nfc_readers to authenticated;

create or replace function public.nfc_activate_kit_internal(p_user_id uuid,p_email text,p_activation_hash text)
returns table(kit_id uuid,kit_code text,reader_id uuid,wifi_ap_ssid text,setup_pin text,deck_name text,card_total integer)
language plpgsql security definer set search_path='' as $$
declare v_secret public.nfc_kit_secrets%rowtype; v_kit public.nfc_kits%rowtype; v_reader public.nfc_readers%rowtype;
begin
  if current_user<>'service_role' then raise exception 'service_role required' using errcode='42501'; end if;
  if not exists(select 1 from public.profiles p where p.id=p_user_id and p.active and p.role in ('admin','tarologist')) then
    raise exception 'professional account required' using errcode='42501';
  end if;
  select s.* into v_secret from public.nfc_kit_secrets s where s.activation_sha256=p_activation_hash for update;
  if not found or v_secret.activation_used_at is not null then raise exception 'invalid or used activation code' using errcode='22023'; end if;
  if v_secret.activation_expires_at is not null and v_secret.activation_expires_at<now() then raise exception 'activation code expired' using errcode='22023'; end if;
  select k.* into v_kit from public.nfc_kits k where k.id=v_secret.kit_id for update;
  if not found or v_kit.status not in ('ready','shipped') or v_kit.owner_id is not null then raise exception 'kit not available for activation' using errcode='22023'; end if;
  if nullif(btrim(v_kit.intended_email),'') is not null and lower(btrim(v_kit.intended_email))<>lower(btrim(coalesce(p_email,''))) then
    raise exception 'activation code belongs to another account' using errcode='42501';
  end if;
  select r.* into v_reader from public.nfc_readers r where r.kit_id=v_kit.id for update;
  if not found then raise exception 'kit reader not provisioned' using errcode='22023'; end if;
  update public.nfc_kits set owner_id=p_user_id,status='active',activated_at=now(),updated_at=now() where id=v_kit.id;
  update public.nfc_readers set owner_id=p_user_id,enabled=true,active_session_id=null,updated_at=now() where id=v_reader.id;
  update public.nfc_kit_secrets set activation_used_at=now(),updated_at=now() where kit_id=v_kit.id;
  insert into public.nfc_kit_events(kit_id,actor_id,event_type,details) values(v_kit.id,p_user_id,'activated',jsonb_build_object('email',lower(btrim(coalesce(p_email,'')))));
  return query select v_kit.id,v_kit.kit_code,v_reader.id,v_kit.wifi_ap_ssid,v_secret.setup_pin,v_kit.deck_name,v_kit.card_total;
end;
$$;
revoke all on function public.nfc_activate_kit_internal(uuid,text,text) from public,anon,authenticated;
grant execute on function public.nfc_activate_kit_internal(uuid,text,text) to service_role;

create or replace function private.nfc_apply_scan() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_reader public.nfc_readers%rowtype; v_kit public.nfc_kits%rowtype; v_card integer; v_next_pos integer;
begin
  select * into v_reader from public.nfc_readers where id=new.reader_id;
  if not found or not v_reader.enabled or v_reader.owner_id<>new.owner_id then raise exception 'Invalid NFC reader owner' using errcode='22023'; end if;
  if v_reader.kit_id is not null then
    select * into v_kit from public.nfc_kits where id=v_reader.kit_id;
    if not found then raise exception 'Invalid NFC kit' using errcode='22023'; end if;
    if v_kit.status='active' and v_kit.owner_id is distinct from new.owner_id then raise exception 'NFC kit owner mismatch' using errcode='22023'; end if;
  end if;
  if new.session_id is distinct from v_reader.active_session_id then raise exception 'NFC active session mismatch' using errcode='22023'; end if;
  if new.outcome<>'mapped' then
    if new.card_id is not null then raise exception 'Invalid unmapped card' using errcode='22023'; end if;
    return new;
  end if;
  if new.session_id is null or new.card_id is null then raise exception 'Mapped scan requires session and card' using errcode='22023'; end if;
  if v_reader.kit_id is not null then
    select kc.card_id into v_card from public.nfc_kit_cards kc where kc.kit_id=v_reader.kit_id and kc.uid_hex=new.uid_hex and kc.verified;
  else
    select b.card_id into v_card from public.nfc_tag_bindings b where b.owner_id=new.owner_id and b.uid_hex=new.uid_hex;
  end if;
  if v_card is distinct from new.card_id then raise exception 'NFC tag mapping mismatch' using errcode='22023'; end if;
  perform 1 from public.sessions s where s.id=new.session_id and s.created_by=new.owner_id and s.status='live' for update;
  if not found then raise exception 'No authorized live session' using errcode='22023'; end if;
  select sc.id into new.session_card_id from public.session_cards sc where sc.session_id=new.session_id and sc.card_id=new.card_id order by sc.revealed_at limit 1;
  if found then new.outcome:='repeat'; return new; end if;
  select coalesce(max(sc.position),0)+1 into v_next_pos from public.session_cards sc where sc.session_id=new.session_id;
  insert into public.session_cards(session_id,position,card_id,is_reversed,source,confidence)
  values(new.session_id,v_next_pos,new.card_id,false,'nfc',1.0) returning id into new.session_card_id;
  return new;
end;
$$;
revoke all on function private.nfc_apply_scan() from public,anon,authenticated;

do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(
    select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='nfc_readers'
  ) then alter publication supabase_realtime add table public.nfc_readers; end if;
end $$;
