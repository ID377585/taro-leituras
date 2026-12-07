-- Professional consultation flow: service -> booking -> client -> session -> follow-up.
-- Designed for current empty consultation production data, while remaining backward compatible.

-- 1. Professional service catalog.
alter table public.reading_types add column if not exists duration_minutes integer not null default 60;
alter table public.reading_types add column if not exists price_cents integer not null default 0;
alter table public.reading_types drop constraint if exists reading_types_duration_minutes_check;
alter table public.reading_types add constraint reading_types_duration_minutes_check check (duration_minutes between 15 and 240);
alter table public.reading_types drop constraint if exists reading_types_price_cents_check;
alter table public.reading_types add constraint reading_types_price_cents_check check (price_cents between 0 and 2000000);

-- 2. Stop inventing a sex value when a public booking creates a client.
alter table public.clients drop constraint if exists clients_sex_check;
alter table public.clients add constraint clients_sex_check
  check (sex in ('masculino','feminino','nao_informado'));
alter table public.clients alter column sex set default 'nao_informado';
alter table public.clients add column if not exists user_id uuid references auth.users(id) on delete set null;
create unique index if not exists clients_user_id_key on public.clients(user_id) where user_id is not null;

alter table public.sessions drop constraint if exists sessions_client_sex_check;
alter table public.sessions add constraint sessions_client_sex_check
  check (client_sex in ('masculino','feminino','nao_informado'));
alter table public.sessions alter column client_sex set default 'nao_informado';

-- 3. Carry the chosen service and pre-consultation context through the whole flow.
alter table public.consultation_slots
  add column if not exists reading_type_id uuid references public.reading_types(id) on delete set null;

alter table public.consultation_date_requests
  add column if not exists reading_type_id uuid references public.reading_types(id) on delete restrict;
alter table public.consultation_date_requests
  add column if not exists client_question text not null default '';
alter table public.consultation_date_requests
  add column if not exists client_context text not null default '';

alter table public.consultation_bookings
  add column if not exists reading_type_id uuid references public.reading_types(id) on delete restrict;
alter table public.consultation_bookings
  add column if not exists client_question text not null default '';
alter table public.consultation_bookings
  add column if not exists client_context text not null default '';
alter table public.consultation_bookings
  add column if not exists client_id uuid references public.clients(id) on delete set null;
alter table public.consultation_bookings
  add column if not exists session_id uuid;
alter table public.consultation_bookings
  add column if not exists shared_summary text not null default '';
alter table public.consultation_bookings
  add column if not exists shared_at timestamptz;
alter table public.consultation_bookings
  add column if not exists recording_consent_at timestamptz;
alter table public.consultation_bookings
  add column if not exists recording_consent_revoked_at timestamptz;

alter table public.sessions add column if not exists booking_id uuid;
alter table public.sessions add column if not exists client_user_id uuid references auth.users(id) on delete set null;
alter table public.sessions add column if not exists scheduled_at timestamptz;

alter table public.sessions drop constraint if exists sessions_status_check;
alter table public.sessions add constraint sessions_status_check
  check (status in ('scheduled','live','done','canceled'));

-- Circular references are added after both columns exist.
do $$
begin
  if not exists (select 1 from pg_constraint where conname='consultation_bookings_session_id_fkey') then
    alter table public.consultation_bookings
      add constraint consultation_bookings_session_id_fkey
      foreign key(session_id) references public.sessions(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname='sessions_booking_id_fkey') then
    alter table public.sessions
      add constraint sessions_booking_id_fkey
      foreign key(booking_id) references public.consultation_bookings(id) on delete set null;
  end if;
end $$;
create unique index if not exists consultation_bookings_session_id_key
  on public.consultation_bookings(session_id) where session_id is not null;
create unique index if not exists sessions_booking_id_key
  on public.sessions(booking_id) where booking_id is not null;

-- Public slots expose service data but only if bookable.
drop policy if exists consultation_slots_read_anon on public.consultation_slots;
create policy consultation_slots_read_anon
on public.consultation_slots for select to anon
using (is_active and is_bookable and starts_at >= now());

-- 4. Before booking, snapshot price + service from the selected slot.
create or replace function public.consultation_set_booking_price()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  slot_row public.consultation_slots%rowtype;
begin
  select * into slot_row
  from public.consultation_slots s
  where s.id=new.slot_id and s.is_active and s.is_bookable and s.starts_at>now();

  if not found then raise exception 'Horario indisponivel'; end if;

  new.amount_cents := slot_row.price_cents;
  new.reading_type_id := slot_row.reading_type_id;
  new.status := 'requested';
  new.payment_status := 'unpaid';
  new.stripe_checkout_session_id := null;
  new.consent_at := now();
  new.client_question := left(btrim(coalesce(new.client_question,'')),1500);
  new.client_context := left(btrim(coalesce(new.client_context,'')),3000);
  return new;
end;
$$;

drop policy if exists consultation_bookings_insert on public.consultation_bookings;
create policy consultation_bookings_insert
on public.consultation_bookings for insert to authenticated
with check (
  client_user_id=(select auth.uid())
  and lower(client_email)=lower(auth.jwt()->>'email')
  and status='requested' and payment_status='unpaid'
  and stripe_checkout_session_id is null
  and amount_cents=(select s.price_cents from public.consultation_slots s where s.id=slot_id)
  and reading_type_id is not distinct from
      (select s.reading_type_id from public.consultation_slots s where s.id=slot_id)
  and exists(
    select 1 from public.consultation_slots s
    where s.id=slot_id and s.is_active and s.is_bookable and s.starts_at>now()
  )
);

-- 5. Harden calendar requests and bind service duration.
create or replace function public.consultation_date_request_guard()
returns trigger language plpgsql set search_path = ''
as $$
declare
  staff boolean;
  service_duration integer;
begin
  if auth.uid() is null then
    raise exception 'Acesso autenticado obrigatorio' using errcode='42501';
  end if;

  select exists(
    select 1 from public.profiles p
    where p.id=auth.uid() and p.active and p.role in ('admin','tarologist')
  ) into staff;

  if tg_op='INSERT' then
    if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.active) then
      raise exception 'Perfil inativo ou nao localizado' using errcode='42501';
    end if;

    if new.reading_type_id is not null then
      select r.duration_minutes into service_duration
      from public.reading_types r
      where r.id=new.reading_type_id and r.active;
      if service_duration is null then raise exception 'Modalidade indisponivel'; end if;
      new.duration_minutes := service_duration;
    end if;

    new.client_user_id := auth.uid();
    new.client_email := lower(btrim(coalesce(auth.jwt()->>'email','')));
    new.client_name := btrim(new.client_name);
    new.client_phone := btrim(coalesce(new.client_phone,''));
    new.client_question := left(btrim(coalesce(new.client_question,'')),1500);
    new.client_context := left(btrim(coalesce(new.client_context,'')),3000);
    new.status := 'requested';
    new.booking_id := null;
    new.created_at := now();
    new.updated_at := now();

    if char_length(new.client_name) not between 2 and 120
       or new.client_email=''
       or char_length(new.client_phone)>24
       or new.duration_minutes not between 15 and 240
       or new.starts_at<now()+interval '2 hours'
       or new.starts_at>now()+interval '180 days'
       or extract(minute from new.starts_at at time zone 'America/Sao_Paulo') not in (0,30)
       or extract(second from new.starts_at)<>0
    then raise exception 'Data, horario ou dados invalidos'; end if;

    perform pg_advisory_xact_lock(hashtextextended(new.client_user_id::text,7392));
    if (select count(*) from public.consultation_date_requests r
        where r.client_user_id=new.client_user_id and r.status='requested') >= 3 then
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
     or new.reading_type_id is distinct from old.reading_type_id
     or new.client_question is distinct from old.client_question
     or new.client_context is distinct from old.client_context
     or new.created_at is distinct from old.created_at
  then raise exception 'Dados da solicitacao sao imutaveis'; end if;

  if old.status<>'requested' then raise exception 'Apenas solicitacoes pendentes podem ser alteradas'; end if;

  if staff then
    if new.status not in ('confirmed','declined','canceled') then raise exception 'Transicao de status invalida'; end if;
    if new.status='confirmed' and (
      new.booking_id is null or not exists(
        select 1 from public.consultation_bookings b
        where b.id=new.booking_id and b.client_user_id=old.client_user_id and b.status='confirmed'
      )
    ) then raise exception 'Reserva confirmada nao localizada'; end if;
    if new.status<>'confirmed' and new.booking_id is not null then raise exception 'Vinculo de reserva inesperado'; end if;
  else
    if old.client_user_id<>auth.uid()
       or new.status<>'canceled'
       or new.booking_id is distinct from old.booking_id
    then raise exception 'Somente cancelamento da propria solicitacao e permitido' using errcode='42501'; end if;
  end if;

  new.updated_at:=now();
  return new;
end;
$$;

-- 6. Calendar approval copies service/question and uses catalog price if no override.
create or replace function public.confirm_calendar_request(
  p_request_id uuid,
  p_price_cents integer default 0
)
returns uuid
language plpgsql security invoker set search_path=''
as $$
declare
  req public.consultation_date_requests%rowtype;
  slot_ref uuid;
  booking_ref uuid;
  effective_price integer := 0;
  service_price integer := 0;
begin
  if auth.uid() is null or not exists(
    select 1 from public.profiles p
    where p.id=auth.uid() and p.active and p.role in ('admin','tarologist')
  ) then raise exception 'Somente profissionais podem confirmar' using errcode='42501'; end if;

  if p_price_cents is null or p_price_cents<0 or p_price_cents>5000000 then raise exception 'Valor invalido'; end if;

  select * into req from public.consultation_date_requests where id=p_request_id for update;
  if not found or req.status<>'requested' then raise exception 'Solicitacao indisponivel'; end if;
  if req.starts_at<=now()+interval '2 hours' then raise exception 'Data muito proxima; solicite outro horario'; end if;

  if req.reading_type_id is not null then
    select price_cents into service_price from public.reading_types where id=req.reading_type_id;
  end if;
  effective_price := case when p_price_cents>0 then p_price_cents else coalesce(service_price,0) end;

  insert into public.consultation_slots(
    practitioner_id,starts_at,ends_at,price_cents,is_active,is_bookable,reading_type_id
  ) values(
    auth.uid(),req.starts_at,req.starts_at+make_interval(mins=>req.duration_minutes),
    effective_price,true,true,req.reading_type_id
  ) returning id into slot_ref;

  insert into public.consultation_bookings(
    slot_id,client_user_id,client_name,client_email,client_phone,
    reading_type_id,client_question,client_context
  ) values(
    slot_ref,req.client_user_id,req.client_name,req.client_email,req.client_phone,
    req.reading_type_id,req.client_question,req.client_context
  ) returning id into booking_ref;

  update public.consultation_bookings set status='confirmed' where id=booking_ref;
  update public.consultation_date_requests set status='confirmed',booking_id=booking_ref where id=req.id;
  return booking_ref;
end;
$$;
revoke all on function public.confirm_calendar_request(uuid,integer) from public,anon,authenticated;
grant execute on function public.confirm_calendar_request(uuid,integer) to authenticated;

-- Calendar staff booking policy now validates modality and context.
drop policy if exists consultation_bookings_insert_calendar_staff on public.consultation_bookings;
create policy consultation_bookings_insert_calendar_staff
on public.consultation_bookings for insert to authenticated
with check (
  (
    public.is_admin()
    or exists(select 1 from public.profiles p
      where p.id=(select auth.uid()) and p.active and p.role='tarologist')
  )
  and status='requested' and payment_status='unpaid'
  and stripe_checkout_session_id is null
  and exists(
    select 1 from public.consultation_date_requests r
    join public.consultation_slots s on s.id=public.consultation_bookings.slot_id
    where r.status='requested'
      and r.client_user_id=public.consultation_bookings.client_user_id
      and r.client_email=public.consultation_bookings.client_email
      and r.client_name=public.consultation_bookings.client_name
      and r.starts_at=s.starts_at
      and r.duration_minutes=extract(epoch from(s.ends_at-s.starts_at))/60
      and r.reading_type_id is not distinct from public.consultation_bookings.reading_type_id
      and s.practitioner_id=(select auth.uid()) and s.is_active
  )
);

-- 7. Keep booking identity/content immutable for clients; staff may edit summary/status.
create or replace function public.consultation_guard_updates()
returns trigger language plpgsql set search_path=''
as $$
declare staff boolean;
begin
  if new.id<>old.id or new.client_user_id<>old.client_user_id or new.slot_id<>old.slot_id
     or new.created_at<>old.created_at then raise exception 'Campos imutaveis da reserva'; end if;

  select exists(select 1 from public.profiles p
    where p.id=auth.uid() and p.active and p.role in ('admin','tarologist')) into staff;

  if auth.uid()=old.client_user_id and not staff then
    if new.client_name<>old.client_name
       or lower(new.client_email)<>lower(old.client_email)
       or new.client_phone<>old.client_phone
       or new.consent_at<>old.consent_at
       or new.reading_type_id is distinct from old.reading_type_id
       or new.client_question<>old.client_question
       or new.client_context<>old.client_context
       or new.client_id is distinct from old.client_id
       or new.session_id is distinct from old.session_id
       or new.shared_summary<>old.shared_summary
       or new.shared_at is distinct from old.shared_at
    then raise exception 'Dados da reserva nao podem ser alterados pelo consulente'; end if;

    if new.status='canceled' then
      if new.recording_consent_at is distinct from old.recording_consent_at
         or new.recording_consent_revoked_at is distinct from old.recording_consent_revoked_at
      then raise exception 'Nao altere consentimento e cancelamento na mesma operacao'; end if;
    elsif new.status=old.status then
      if new.recording_consent_at is not distinct from old.recording_consent_at
         and new.recording_consent_revoked_at is not distinct from old.recording_consent_revoked_at
      then raise exception 'Nenhuma alteracao permitida foi solicitada'; end if;
    else
      raise exception 'Consulente pode apenas cancelar ou atualizar consentimento de gravacao';
    end if;
  end if;

  if current_user not in ('postgres','service_role')
     and (new.payment_status<>old.payment_status
       or new.amount_cents<>old.amount_cents
       or new.stripe_checkout_session_id is distinct from old.stripe_checkout_session_id)
  then raise exception 'Pagamento deve ser atualizado pelo servidor'; end if;

  new.updated_at:=now();
  return new;
end;
$$;

-- 8. Automatic client + scheduled room preparation after professional confirmation.
create or replace function private.consultation_prepare_confirmed_booking()
returns trigger
language plpgsql security definer
set search_path=''
as $$
declare
  slot_row public.consultation_slots%rowtype;
  client_ref uuid;
  room_ref uuid;
  type_name text := 'Leitura de Tarô';
begin
  if new.status='canceled' and old.status is distinct from new.status and new.session_id is not null then
    update public.sessions set status='canceled',guest_link_active=false
    where id=new.session_id and status='scheduled';
    return new;
  end if;

  if new.status<>'confirmed' or new.session_id is not null then return new; end if;

  select * into slot_row from public.consultation_slots where id=new.slot_id;
  if not found then return new; end if;

  if new.reading_type_id is not null then
    select coalesce(nullif(name,''),'Leitura de Tarô') into type_name
    from public.reading_types where id=new.reading_type_id;
  end if;

  insert into public.clients(created_by,user_id,full_name,phone,email,sex)
  values(slot_row.practitioner_id,new.client_user_id,new.client_name,new.client_phone,new.client_email,'nao_informado')
  on conflict(user_id) where user_id is not null do update
    set full_name=excluded.full_name,
        phone=case when excluded.phone<>'' then excluded.phone else public.clients.phone end,
        email=case when excluded.email<>'' then excluded.email else public.clients.email end,
        updated_at=now()
  returning id into client_ref;

  insert into public.sessions(
    created_by,client_id,client_user_id,booking_id,
    reading_type_id,reading_type_name,status,
    client_name,client_phone,client_sex,question,
    scheduled_at,started_at,guest_link_active
  ) values(
    slot_row.practitioner_id,client_ref,new.client_user_id,new.id,
    new.reading_type_id,type_name,'scheduled',
    new.client_name,new.client_phone,'nao_informado',new.client_question,
    slot_row.starts_at,slot_row.starts_at,true
  ) returning id into room_ref;

  update public.consultation_bookings
    set client_id=client_ref,session_id=room_ref
    where id=new.id and session_id is null;

  return new;
end;
$$;
revoke all on function private.consultation_prepare_confirmed_booking() from public,anon,authenticated;
drop trigger if exists consultation_prepare_confirmed_booking on public.consultation_bookings;
create trigger consultation_prepare_confirmed_booking
after insert or update of status on public.consultation_bookings
for each row execute function private.consultation_prepare_confirmed_booking();

-- Backfill any already-confirmed bookings without a prepared room.
update public.consultation_bookings set status='confirmed'
where status='confirmed' and session_id is null;

-- 9. Client-only room lookup. Guest token never appears in a public table query.
create or replace function public.get_client_booking_room(p_booking_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path=''
as $$
declare
  b public.consultation_bookings%rowtype;
  s public.sessions%rowtype;
  sl public.consultation_slots%rowtype;
begin
  if auth.uid() is null then raise exception 'Autenticacao obrigatoria' using errcode='42501'; end if;
  select * into b from public.consultation_bookings
    where id=p_booking_id and client_user_id=auth.uid();
  if not found then raise exception 'Reserva nao encontrada' using errcode='42501'; end if;
  if b.status<>'confirmed' or b.session_id is null then
    return jsonb_build_object('ok',false,'reason','not_ready');
  end if;
  select * into s from public.sessions where id=b.session_id;
  select * into sl from public.consultation_slots where id=b.slot_id;
  if not found or s.status in ('done','canceled') or not s.guest_link_active then
    return jsonb_build_object('ok',false,'reason','closed');
  end if;
  if now()<sl.starts_at-interval '30 minutes' then
    return jsonb_build_object('ok',false,'reason','early','scheduled_at',sl.starts_at);
  end if;
  return jsonb_build_object(
    'ok',true,'session_id',s.id,'token',s.guest_token,
    'scheduled_at',sl.starts_at,'status',s.status
  );
end;
$$;
revoke all on function public.get_client_booking_room(uuid) from public,anon,authenticated;
grant execute on function public.get_client_booking_room(uuid) to authenticated;

-- Guest RPC understands scheduled rooms and early access.
create or replace function public.get_guest_session(p_session_id uuid,p_token text)
returns jsonb
language sql stable security definer
set search_path='public'
as $$
  select case
    when s.id is null then jsonb_build_object('ok',false,'reason','invalid')
    when s.status in ('done','canceled') or not s.guest_link_active then jsonb_build_object(
      'ok',false,'reason','done',
      'client_first_name',split_part(s.client_name,' ',1),
      'reading_type',s.reading_type_name
    )
    when s.status='scheduled' and s.scheduled_at is not null
      and now()<s.scheduled_at-interval '30 minutes' then jsonb_build_object(
      'ok',false,'reason','early','scheduled_at',s.scheduled_at,
      'client_first_name',split_part(s.client_name,' ',1),
      'reading_type',s.reading_type_name
    )
    when s.status in ('scheduled','live') then jsonb_build_object(
      'ok',true,'session_id',s.id,'room_code',s.room_code,
      'reading_type',s.reading_type_name,
      'client_first_name',split_part(s.client_name,' ',1),
      'scheduled_at',s.scheduled_at,
      'waiting',s.status='scheduled'
    )
    else jsonb_build_object('ok',false,'reason','invalid')
  end
  from (select * from public.sessions where id=p_session_id and guest_token=p_token) s
  right join (select 1) x on true;
$$;
revoke all on function public.get_guest_session(uuid,text) from public,authenticated;
grant execute on function public.get_guest_session(uuid,text) to anon,authenticated;

-- 10. Explicit recording consent, controlled by the client.
create or replace function public.set_recording_consent(p_booking_id uuid,p_consent boolean)
returns boolean
language plpgsql security definer
set search_path=''
as $$
begin
  if auth.uid() is null then raise exception 'Autenticacao obrigatoria' using errcode='42501'; end if;
  update public.consultation_bookings
  set recording_consent_at=case when p_consent then now() else recording_consent_at end,
      recording_consent_revoked_at=case when p_consent then null else now() end,
      updated_at=now()
  where id=p_booking_id and client_user_id=auth.uid()
    and status in ('requested','confirmed');
  if not found then raise exception 'Reserva nao encontrada'; end if;
  return true;
end;
$$;
revoke all on function public.set_recording_consent(uuid,boolean) from public,anon,authenticated;
grant execute on function public.set_recording_consent(uuid,boolean) to authenticated;

-- 11. Client feedback after completion.
create table if not exists public.consultation_feedback(
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.consultation_bookings(id) on delete cascade,
  client_user_id uuid not null references auth.users(id) on delete cascade,
  rating integer not null check(rating between 1 and 5),
  comment text not null default '' check(char_length(comment)<=2000),
  testimonial_consent boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.consultation_feedback enable row level security;
revoke all on public.consultation_feedback from public,anon,authenticated;
grant select,insert on public.consultation_feedback to authenticated;
grant all on public.consultation_feedback to service_role;

drop policy if exists consultation_feedback_select on public.consultation_feedback;
create policy consultation_feedback_select on public.consultation_feedback
for select to authenticated
using(
  client_user_id=(select auth.uid())
  or public.is_admin()
  or exists(
    select 1 from public.consultation_bookings b
    join public.consultation_slots sl on sl.id=b.slot_id
    where b.id=booking_id and sl.practitioner_id=(select auth.uid())
  )
);
drop policy if exists consultation_feedback_insert on public.consultation_feedback;
create policy consultation_feedback_insert on public.consultation_feedback
for insert to authenticated
with check(
  client_user_id=(select auth.uid())
  and exists(
    select 1 from public.consultation_bookings b
    where b.id=booking_id and b.client_user_id=(select auth.uid()) and b.status='completed'
  )
);

-- Realtime for feedback is not needed. Booking/date request publications already exist.
