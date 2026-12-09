create schema security_internal;
revoke all on schema security_internal from public,anon;
grant usage on schema security_internal to authenticated,service_role;
alter function public.is_admin() set schema security_internal;
revoke all on function security_internal.is_admin() from public,anon;
grant execute on function security_internal.is_admin() to authenticated,service_role;
CREATE OR REPLACE FUNCTION public.consultation_guard_updates()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare staff boolean;
begin
  if new.id<>old.id or new.client_user_id<>old.client_user_id or new.slot_id<>old.slot_id
     or new.created_at<>old.created_at then raise exception 'Campos imutaveis da reserva'; end if;

  select exists(select 1 from public.profiles p
    where p.id=auth.uid() and p.active and (p.role='admin' or (p.role='tarologist' and exists(select 1 from public.consultation_slots sl where sl.id=old.slot_id and sl.practitioner_id=p.id)))) into staff;

  if current_user not in ('postgres','service_role') and
     (new.client_id is distinct from old.client_id or new.session_id is distinct from old.session_id or new.room_access_token is distinct from old.room_access_token)
  then raise exception 'Vinculos da reserva devem ser atualizados pelo servidor' using errcode='42501';end if;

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
$function$;
CREATE OR REPLACE FUNCTION private.consultation_prepare_confirmed_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  slot_row public.consultation_slots%rowtype;
  client_ref uuid;
  room_ref uuid;
  room_token text;
  type_name text := 'Leitura de Tarô';
begin
  if new.status='canceled' and old.status is distinct from new.status and new.session_id is not null then
    update public.sessions set status='canceled',guest_link_active=false
    where id=new.session_id and status='scheduled' and booking_id=new.id
      and client_user_id=new.client_user_id
      and created_by=(select practitioner_id from public.consultation_slots where id=new.slot_id);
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
  on conflict(created_by,user_id) where user_id is not null do update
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
$function$;
CREATE OR REPLACE FUNCTION public.consultation_set_booking_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  new.client_id := null;
  new.session_id := null;
  new.room_access_token := null;
  new.shared_summary := '';
  new.shared_at := null;
  new.recording_consent_at := null;
  new.recording_consent_revoked_at := null;
  new.created_at := now();
  new.updated_at := now();
  new.client_question := left(btrim(coalesce(new.client_question,'')),1500);
  new.client_context := left(btrim(coalesce(new.client_context,'')),3000);
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.create_reading_with_schedule(p_reading_type_id uuid, p_starts_at timestamp with time zone, p_client_id uuid, p_details jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare owner uuid:=auth.uid(); t public.reading_types%rowtype; c public.clients%rowtype; s public.sessions%rowtype; res jsonb;
 n text:=btrim(coalesce(p_details->>'client_name','')); phone_value text:=btrim(coalesce(p_details->>'client_phone',''));
 birth date:=nullif(p_details->>'client_birth_date','')::date; bd jsonb:=coalesce(p_details->'client_birth_details','{}'::jsonb);
 sx text:=coalesce(p_details->>'client_sex','nao_informado'); addr text:=btrim(coalesce(p_details->>'client_address',''));
 interests text[]:=array(select distinct btrim(value) from jsonb_array_elements_text(coalesce(p_details->'interest_names','[]'::jsonb)) where btrim(value)<>'');
begin
 if owner is null or not exists(select 1 from public.profiles p where p.id=owner and p.active and p.role in ('admin','tarologist')) or not (security_internal.is_admin() or public.has_active_subscription()) then raise exception 'Acesso profissional necessario' using errcode='42501';end if;
 if jsonb_typeof(p_details)<>'object' or pg_column_size(p_details)>32768 or jsonb_typeof(bd)<>'object' or char_length(n)<2 or char_length(n)>120 or char_length(phone_value)>25 or char_length(addr)>500 or cardinality(interests)>100 then raise exception 'Dados de consulta invalidos';end if;
 select * into t from public.reading_types where id=p_reading_type_id and practitioner_id=owner and active;
 if not found then raise exception 'Modalidade indisponivel';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner::text,0));
 if p_client_id is not null then
  select * into c from public.clients where id=p_client_id and created_by=owner for update;
  if not found then raise exception 'Cliente indisponivel' using errcode='42501';end if;
  update public.clients set full_name=n,phone=phone_value, birth_date=coalesce(birth,c.birth_date),birth_details=c.birth_details||bd,address=coalesce(nullif(addr,''),c.address),sex=sx,interest_names=array(select distinct v from unnest(c.interest_names||interests) v),updated_at=now() where id=c.id and created_by=owner returning * into c;
 else
  insert into public.clients(created_by,full_name,phone,birth_date,birth_details,address,sex,interest_names) values(owner,n,phone_value,birth,bd,addr,sx,interests) returning * into c;
 end if;
 if p_starts_at is not null then
  res:=public.schedule_direct_consultation(t.id,p_starts_at,n,phone_value,c.id);
  update public.sessions set second_person_name=left(coalesce(p_details->>'second_person_name',''),120),second_person_birth_date=nullif(p_details->>'second_person_birth_date','')::date,second_person_sex=coalesce(p_details->>'second_person_sex','masculino'),interest_names=interests,question=left(coalesce(p_details->>'question',''),1500),internal_notes=left(coalesce(p_details->>'internal_notes',''),10000) where id=(res->>'id')::uuid and created_by=owner returning * into s;
 else
  insert into public.sessions(created_by,client_id,reading_type_id,reading_type_name,status,client_name,client_birth_date,client_birth_details,client_phone,client_address,client_sex,second_person_name,second_person_birth_date,second_person_sex,interest_names,question,internal_notes)
  values(owner,c.id,t.id,t.name,'live',c.full_name,c.birth_date,c.birth_details,c.phone,c.address,c.sex,left(coalesce(p_details->>'second_person_name',''),120),nullif(p_details->>'second_person_birth_date','')::date,coalesce(p_details->>'second_person_sex','masculino'),interests,left(coalesce(p_details->>'question',''),1500),left(coalesce(p_details->>'internal_notes',''),10000)) returning * into s;
 end if;
 return to_jsonb(s)||jsonb_build_object('duration_minutes',t.duration_minutes,'price_cents',t.price_cents);
end $function$;
CREATE OR REPLACE FUNCTION public.schedule_direct_consultation(p_reading_type_id uuid, p_starts_at timestamp with time zone, p_client_name text, p_phone text DEFAULT ''::text, p_client_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare owner uuid:=auth.uid(); t public.reading_types%rowtype; c public.clients%rowtype; s public.sessions%rowtype; finish_at timestamptz; n text:=btrim(coalesce(p_client_name,'')); phone text:=btrim(coalesce(p_phone,''));
begin
 if owner is null or not exists(select 1 from public.profiles p where p.id=owner and p.active and p.role in ('admin','tarologist')) or not (security_internal.is_admin() or public.has_active_subscription()) then raise exception 'Acesso profissional necessario' using errcode='42501';end if;
 if p_starts_at is null or p_starts_at<=now() or p_starts_at>now()+interval '2 years' or char_length(n)>120 or char_length(phone)>25 then raise exception 'Dados de agendamento invalidos';end if;
 select * into t from public.reading_types where id=p_reading_type_id and practitioner_id=owner and active;
 if not found then raise exception 'Modalidade indisponivel';end if;
 finish_at:=p_starts_at+pg_catalog.make_interval(mins=>t.duration_minutes);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner::text,0));
 if exists(select 1 from public.sessions x where x.created_by=owner and x.status<>'canceled' and x.scheduled_at<finish_at+interval '45 minutes' and x.scheduled_at+pg_catalog.make_interval(mins=>coalesce(x.spread_duration_minutes,60))+interval '45 minutes'>p_starts_at)
 or exists(select 1 from public.consultation_slots x where x.practitioner_id=owner and (x.is_active or not x.is_bookable) and x.starts_at<finish_at+interval '45 minutes' and x.ends_at+interval '45 minutes'>p_starts_at)
 or exists(select 1 from public.consultation_date_requests x where x.practitioner_id=owner and x.status='requested' and x.starts_at<finish_at+interval '45 minutes' and x.starts_at+pg_catalog.make_interval(mins=>x.duration_minutes)+interval '45 minutes'>p_starts_at)
 then raise exception 'Horarios sobrepostos: intervalo minimo de 45 minutos';end if;
 if p_client_id is not null then
   select * into c from public.clients where id=p_client_id and created_by=owner;
   if not found then raise exception 'Cliente indisponivel' using errcode='42501';end if;
 else
   if char_length(n)<2 then raise exception 'Informe o nome do cliente';end if;
   insert into public.clients(created_by,full_name,phone) values(owner,n,phone) returning * into c;
 end if;
 insert into public.sessions(created_by,client_id,reading_type_id,reading_type_name,status,scheduled_at,client_name,client_phone,client_birth_date,client_birth_details,client_address,client_sex,interest_names)
 values(owner,c.id,t.id,t.name,'scheduled',p_starts_at,c.full_name,coalesce(nullif(phone,''),c.phone),c.birth_date,c.birth_details,c.address,c.sex,c.interest_names) returning * into s;
 return jsonb_build_object('id',s.id,'guest_token',s.guest_token,'room_code',s.room_code,'client_name',s.client_name,'reading_type_name',t.name,'duration_minutes',t.duration_minutes,'price_cents',t.price_cents);
end $function$;
alter policy post_media_staff_update on storage.objects using (
 bucket_id='post-media' and (select security_internal.is_admin() or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role='tarologist' and owner_id=(select auth.uid())::text))
) with check (
 bucket_id='post-media' and (select security_internal.is_admin() or exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role='tarologist' and owner_id=(select auth.uid())::text))
);;
