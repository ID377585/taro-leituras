-- Fix activation RPC executor semantics and qualify output-name collisions.
create or replace function public.nfc_activate_kit_internal(p_user_id uuid,p_email text,p_activation_hash text)
returns table(kit_id uuid,kit_code text,reader_id uuid,wifi_ap_ssid text,setup_pin text,deck_name text,card_total integer)
language plpgsql security definer set search_path='' as $$
declare v_secret public.nfc_kit_secrets%rowtype; v_kit public.nfc_kits%rowtype; v_reader public.nfc_readers%rowtype;
begin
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
  update public.nfc_kits k set owner_id=p_user_id,status='active',activated_at=now(),updated_at=now() where k.id=v_kit.id;
  update public.nfc_readers r set owner_id=p_user_id,enabled=true,active_session_id=null,updated_at=now() where r.id=v_reader.id;
  update public.nfc_kit_secrets s set activation_used_at=now(),updated_at=now() where s.kit_id=v_kit.id;
  insert into public.nfc_kit_events(kit_id,actor_id,event_type,details)
  values(v_kit.id,p_user_id,'activated',jsonb_build_object('email',lower(btrim(coalesce(p_email,'')))));
  return query select v_kit.id,v_kit.kit_code,v_reader.id,v_kit.wifi_ap_ssid,v_secret.setup_pin,v_kit.deck_name,v_kit.card_total;
end;
$$;
revoke all on function public.nfc_activate_kit_internal(uuid,text,text) from public,anon,authenticated;
grant execute on function public.nfc_activate_kit_internal(uuid,text,text) to service_role;
