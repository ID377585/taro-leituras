-- Calendar requests: clients can suggest a date/time even without published slots.
-- A request is NOT a confirmed reservation; active staff must approve it.
-- Safe with existing bookings, RLS, Stripe flags and notifications.

alter table public.consultation_slots
  add column if not exists is_bookable boolean not null default true;

update public.consultation_slots s
set is_bookable = false
where exists (
  select 1 from public.consultation_bookings b
  where b.slot_id = s.id and b.status in ('requested','confirmed')
);
create index if not exists consultation_slots_bookable_date_idx
on public.consultation_slots(starts_at)
where is_active = true and is_bookable = true;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- When a slot is booked, do not continue advertising it as available.
-- Run as a trusted trigger because a client must not update the staff's slot.
create or replace function private.consultation_sync_slot_bookability()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare slot_ref uuid;
begin
  slot_ref := case when tg_op = 'DELETE' then old.slot_id else new.slot_id end;
  update public.consultation_slots s
  set is_bookable = not exists (
    select 1 from public.consultation_bookings b
    where b.slot_id = slot_ref and b.status in ('requested','confirmed')
  )
  where s.id = slot_ref;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.consultation_sync_slot_bookability()
  from public, anon, authenticated;
drop trigger if exists consultation_sync_slot_bookability on public.consultation_bookings;
create trigger consultation_sync_slot_bookability
after insert or update of status or delete on public.consultation_bookings
for each row execute function private.consultation_sync_slot_bookability();

-- Distinct workflow for requests proposed by clients.
create table if not exists public.consultation_date_requests (
  id uuid primary key default gen_random_uuid(),
  client_user_id uuid not null references auth.users(id) on delete cascade,
  client_name text not null check (char_length(btrim(client_name)) between 2 and 120),
  client_email text not null,
  client_phone text not null default '' check (char_length(client_phone) <= 24),
  starts_at timestamptz not null,
  duration_minutes integer not null default 60
    check (duration_minutes in (30, 60, 90)),
  status text not null default 'requested'
    check (status in ('requested', 'confirmed', 'declined', 'canceled')),
  booking_id uuid unique references public.consultation_bookings(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists consultation_date_requests_status_date_idx
on public.consultation_date_requests(status, starts_at);
create index if not exists consultation_date_requests_owner_idx
on public.consultation_date_requests(client_user_id, created_at desc);
create unique index if not exists consultation_date_requests_no_duplicate_pending
on public.consultation_date_requests(client_user_id, starts_at)
where status = 'requested';

alter table public.consultation_date_requests enable row level security;
revoke all on public.consultation_date_requests from public, anon, authenticated;
grant select, insert, update on public.consultation_date_requests to authenticated;
grant all on public.consultation_date_requests to service_role;

create policy consultation_date_requests_read on public.consultation_date_requests
for select to authenticated
using (
  client_user_id = (select auth.uid())
  or public.is_admin()
  or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.active and p.role = 'tarologist'
  )
);

create policy consultation_date_requests_insert on public.consultation_date_requests
for insert to authenticated
with check (
  client_user_id = (select auth.uid())
  and lower(client_email) = lower(auth.jwt()->>'email')
  and status = 'requested'
  and booking_id is null
);

create policy consultation_date_requests_client_cancel on public.consultation_date_requests
for update to authenticated
using (
  client_user_id = (select auth.uid()) and status = 'requested'
)
with check (
  client_user_id = (select auth.uid())
  and status = 'canceled'
  and booking_id is null
);

create policy consultation_date_requests_staff_update on public.consultation_date_requests
for update to authenticated
using (
  public.is_admin()
  or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.active and p.role = 'tarologist'
  )
)
with check (
  public.is_admin()
  or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.active and p.role = 'tarologist'
  )
);

-- A client can only insert their own request and cancel it.
-- All other changes are reserved for active professional accounts.
create or replace function public.consultation_date_request_guard()
returns trigger language plpgsql set search_path = ''
as $$
declare staff boolean;
begin
  if auth.uid() is null then
    raise exception 'Acesso autenticado obrigatorio' using errcode = '42501';
  end if;

  select exists(
    select 1 from public.profiles p
    where p.id=auth.uid() and p.active and p.role in ('admin','tarologist')
  ) into staff;

  if tg_op = 'INSERT' then
    if not exists(
      select 1 from public.profiles p
      where p.id=auth.uid() and p.active
    ) then
      raise exception 'Perfil inativo ou nao localizado' using errcode = '42501';
    end if;

    new.client_user_id := auth.uid();
    new.client_email := lower(btrim(coalesce(auth.jwt()->>'email','')));
    new.client_name := btrim(new.client_name);
    new.client_phone := btrim(coalesce(new.client_phone,''));
    new.status := 'requested';
    new.booking_id := null;
    new.created_at := now();
    new.updated_at := now();

    if char_length(new.client_name) not between 2 and 120
       or new.client_email = ''
       or char_length(new.client_phone) > 24
       or new.duration_minutes not in (30,60,90)
       or new.starts_at < now()+interval '2 hours'
       or new.starts_at > now()+interval '180 days'
       or extract(minute from new.starts_at at time zone 'America/Sao_Paulo') not in (0,30)
       or extract(second from new.starts_at) <> 0
    then
      raise exception 'Data, horario ou dados invalidos';
    end if;

    perform pg_advisory_xact_lock(hashtextextended(new.client_user_id::text, 7392));
    if (
      select count(*) from public.consultation_date_requests r
      where r.client_user_id = new.client_user_id and r.status = 'requested'
    ) >= 3 then
      raise exception 'Limite de 3 solicitacoes pendentes por pessoa';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.client_user_id is distinct from old.client_user_id
     or new.client_name is distinct from old.client_name
     or new.client_email is distinct from old.client_email
     or new.client_phone is distinct from old.client_phone
     or new.starts_at is distinct from old.starts_at
     or new.duration_minutes is distinct from old.duration_minutes
     or new.created_at is distinct from old.created_at
  then
    raise exception 'Dados da solicitacao sao imutaveis';
  end if;

  if old.status <> 'requested' then
    raise exception 'Apenas solicitacoes pendentes podem ser alteradas';
  end if;

  if staff then
    if new.status not in ('confirmed','declined','canceled') then
      raise exception 'Transicao de status invalida';
    end if;
    if new.status = 'confirmed' and (
      new.booking_id is null
      or not exists (
        select 1 from public.consultation_bookings b
        where b.id = new.booking_id
          and b.client_user_id = old.client_user_id
          and b.status = 'confirmed'
      )
    ) then
      raise exception 'Reserva confirmada nao localizada';
    end if;
    if new.status <> 'confirmed' and new.booking_id is not null then
      raise exception 'Vinculo de reserva inesperado';
    end if;
  else
    if old.client_user_id <> auth.uid()
       or new.status <> 'canceled'
       or new.booking_id is distinct from old.booking_id
    then
      raise exception 'Somente cancelamento da propria solicitacao e permitido'
        using errcode = '42501';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists consultation_date_request_guard on public.consultation_date_requests;
create trigger consultation_date_request_guard
before insert or update on public.consultation_date_requests
for each row execute function public.consultation_date_request_guard();

-- Only an active staff account may insert the corresponding booking
-- while approving a verified calendar request.
create policy consultation_bookings_insert_calendar_staff
on public.consultation_bookings for insert to authenticated
with check (
  (
    public.is_admin()
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.active and p.role = 'tarologist'
    )
  )
  and status = 'requested'
  and payment_status = 'unpaid'
  and stripe_checkout_session_id is null
  and exists (
    select 1
    from public.consultation_date_requests r
    join public.consultation_slots s on s.id = public.consultation_bookings.slot_id
    where r.status = 'requested'
      and r.client_user_id = public.consultation_bookings.client_user_id
      and r.client_email = public.consultation_bookings.client_email
      and r.client_name = public.consultation_bookings.client_name
      and r.starts_at = s.starts_at
      and r.duration_minutes = extract(epoch from (s.ends_at - s.starts_at)) / 60
      and s.practitioner_id = (select auth.uid())
      and s.is_active
  )
);

-- Staff may also be the client (e.g. supervised testing). Staff roles have
-- permission to confirm; other clients still may only cancel their own bookings.
create or replace function public.consultation_guard_updates()
returns trigger language plpgsql set search_path = ''
as $$
declare staff boolean;
begin
  if new.id <> old.id or new.client_user_id <> old.client_user_id or new.slot_id <> old.slot_id
     or new.created_at <> old.created_at then
    raise exception 'Campos imutaveis da reserva';
  end if;
  select exists(
    select 1 from public.profiles p
    where p.id=auth.uid() and p.active and p.role in ('admin','tarologist')
  ) into staff;

  if auth.uid() = old.client_user_id and not staff then
    if new.status <> 'canceled'
       or new.client_name <> old.client_name
       or lower(new.client_email) <> lower(old.client_email)
       or new.client_phone <> old.client_phone
       or new.consent_at <> old.consent_at
    then raise exception 'Consulente pode apenas cancelar a propria reserva'; end if;
  end if;

  if current_user not in ('postgres','service_role')
     and (new.payment_status <> old.payment_status
          or new.amount_cents <> old.amount_cents
          or new.stripe_checkout_session_id is distinct from old.stripe_checkout_session_id)
  then raise exception 'Pagamento deve ser atualizado pelo servidor'; end if;

  new.updated_at := now();
  return new;
end;
$$;

-- Transactional approval; runs AS caller. No service-role keys in the browser
-- and no bypass of booking/slot RLS.
create or replace function public.confirm_calendar_request(
  p_request_id uuid,
  p_price_cents integer default 0
)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  req public.consultation_date_requests%rowtype;
  slot_ref uuid;
  booking_ref uuid;
begin
  if auth.uid() is null or not exists(
    select 1 from public.profiles p
    where p.id=auth.uid() and p.active and p.role in ('admin','tarologist')
  ) then
    raise exception 'Somente profissionais podem confirmar'
      using errcode = '42501';
  end if;
  if p_price_cents is null or p_price_cents < 0 or p_price_cents > 5000000 then
    raise exception 'Valor invalido';
  end if;

  select * into req from public.consultation_date_requests
  where id = p_request_id for update;
  if not found or req.status <> 'requested' then
    raise exception 'Solicitacao indisponivel';
  end if;
  if req.starts_at <= now() + interval '2 hours' then
    raise exception 'Data muito proxima; solicite outro horario';
  end if;

  -- Existing consultation_slot_guard prevents overlaps under a per-staff lock.
  insert into public.consultation_slots (
    practitioner_id, starts_at, ends_at, price_cents, is_active, is_bookable
  ) values (
    auth.uid(), req.starts_at,
    req.starts_at + make_interval(mins => req.duration_minutes),
    p_price_cents, true, true
  ) returning id into slot_ref;

  insert into public.consultation_bookings (
    slot_id, client_user_id, client_name, client_email, client_phone
  ) values (
    slot_ref, req.client_user_id, req.client_name,
    req.client_email, req.client_phone
  ) returning id into booking_ref;

  update public.consultation_bookings
    set status='confirmed' where id=booking_ref;

  update public.consultation_date_requests
    set status='confirmed', booking_id=booking_ref where id=req.id;

  return booking_ref;
end;
$$;
revoke all on function public.confirm_calendar_request(uuid, integer)
from public, anon, authenticated;
grant execute on function public.confirm_calendar_request(uuid, integer)
to authenticated;

do $$
begin
  if not exists(
    select 1 from pg_publication_tables
    where pubname='supabase_realtime'
      and schemaname='public' and tablename='consultation_date_requests'
  ) then
    alter publication supabase_realtime add table public.consultation_date_requests;
  end if;
end $$;
