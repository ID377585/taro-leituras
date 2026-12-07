-- Harden client room access and recording consent without privileged client RPCs.
alter table public.consultation_bookings
  add column if not exists room_access_token text;

-- Client may update its recording consent while a booking is pending/confirmed.
drop policy if exists consultation_bookings_client_recording on public.consultation_bookings;
create policy consultation_bookings_client_recording
on public.consultation_bookings for update to authenticated
using (
  client_user_id=(select auth.uid())
  and status in ('requested','confirmed')
)
with check (
  client_user_id=(select auth.uid())
  and status in ('requested','confirmed')
);

-- Guard the newly exposed client-owned room token as immutable.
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
       or new.room_access_token is distinct from old.room_access_token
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

-- Store a copy of the guest token on the owner-protected booking row.
create or replace function private.consultation_prepare_confirmed_booking()
returns trigger
language plpgsql security definer
set search_path=''
as $$
declare
  slot_row public.consultation_slots%rowtype;
  client_ref uuid;
  room_ref uuid;
  room_token text;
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
  ) returning id,guest_token into room_ref,room_token;

  update public.consultation_bookings
    set client_id=client_ref,session_id=room_ref,room_access_token=room_token
    where id=new.id and session_id is null;

  return new;
end;
$$;
revoke all on function private.consultation_prepare_confirmed_booking() from public,anon,authenticated;

update public.consultation_bookings b
set room_access_token=s.guest_token
from public.sessions s
where b.session_id=s.id and b.room_access_token is null;

-- Same public API, but now SECURITY INVOKER: RLS authorizes the booking owner.
create or replace function public.get_client_booking_room(p_booking_id uuid)
returns jsonb
language plpgsql stable security invoker
set search_path=''
as $$
declare
  b public.consultation_bookings%rowtype;
  sl public.consultation_slots%rowtype;
begin
  if auth.uid() is null then raise exception 'Autenticacao obrigatoria' using errcode='42501'; end if;
  select * into b from public.consultation_bookings
  where id=p_booking_id and client_user_id=auth.uid();
  if not found then raise exception 'Reserva nao encontrada' using errcode='42501'; end if;
  if b.status<>'confirmed' or b.session_id is null or b.room_access_token is null then
    return jsonb_build_object('ok',false,'reason','not_ready');
  end if;
  select * into sl from public.consultation_slots where id=b.slot_id;
  if not found then return jsonb_build_object('ok',false,'reason','not_ready'); end if;
  if now()<sl.starts_at-interval '30 minutes' then
    return jsonb_build_object('ok',false,'reason','early','scheduled_at',sl.starts_at);
  end if;
  return jsonb_build_object('ok',true,'session_id',b.session_id,'token',b.room_access_token,'scheduled_at',sl.starts_at);
end;
$$;
revoke all on function public.get_client_booking_room(uuid) from public,anon,authenticated;
grant execute on function public.get_client_booking_room(uuid) to authenticated;

-- Consent update also uses caller privileges + RLS/guard now.
create or replace function public.set_recording_consent(p_booking_id uuid,p_consent boolean)
returns boolean
language plpgsql security invoker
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
