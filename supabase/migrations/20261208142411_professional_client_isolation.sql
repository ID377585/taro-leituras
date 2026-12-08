create unique index clients_owner_user_unique on public.clients(created_by,user_id) where user_id is not null;
drop index public.clients_user_id_key;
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
$function$
;
create or replace function private.guard_session_client_owner() returns trigger language plpgsql set search_path='' as $$
begin
 if new.client_id is not null and not exists(select 1 from public.clients c where c.id=new.client_id and c.created_by=new.created_by) then raise exception 'Cliente pertence a outro profissional' using errcode='23514'; end if;
 return new;
end $$;
create trigger guard_session_client_owner before insert or update of client_id,created_by on public.sessions for each row execute function private.guard_session_client_owner();
create or replace function private.guard_client_owner_change() returns trigger language plpgsql set search_path='' as $$
begin
 if new.created_by is distinct from old.created_by then raise exception 'Transferencia de carteira exige procedimento separado' using errcode='23514'; end if;
 return new;
end $$;
create trigger guard_client_owner_change before update of created_by on public.clients for each row execute function private.guard_client_owner_change();
