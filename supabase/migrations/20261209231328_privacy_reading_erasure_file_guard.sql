set local lock_timeout='3s';
alter table public.sessions add column privacy_erasure_requested_at timestamptz;
create function private.guard_reading_erasure() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if current_user not in ('postgres','service_role','supabase_admin') then
  if tg_op='INSERT' then
   if new.privacy_erasure_requested_at is not null then raise exception 'Exclusao controlada pelo servidor' using errcode='42501';end if;
  else
   if new.privacy_erasure_requested_at is distinct from old.privacy_erasure_requested_at then raise exception 'Exclusao controlada pelo servidor' using errcode='42501';end if;
   if old.privacy_erasure_requested_at is not null and (new.status in ('live','scheduled') or new.guest_link_active) then raise exception 'Leitura em exclusao' using errcode='42501';end if;
  end if;
 end if;
 return new;
end $$;
revoke all on function private.guard_reading_erasure() from public,anon,authenticated;
create trigger reading_erasure_guard before insert or update on public.sessions for each row execute function private.guard_reading_erasure();
create function private.guard_chat_erasure() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.sessions s where s.id=new.session_id and s.status='live' and s.guest_link_active and s.privacy_erasure_requested_at is null for share;
 if not found then raise exception 'Leitura encerrada ou em exclusao' using errcode='42501';end if;
 return new;
end $$;
revoke all on function private.guard_chat_erasure() from public,anon,authenticated;
create trigger a_guard_chat_erasure before insert on public.session_chat_entries for each row execute function private.guard_chat_erasure();
create function private.guard_reading_delete_files() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.session_chat_entries e where e.session_id=old.id and not e.ready)
 or exists(select 1 from storage.objects o where
 (o.bucket_id='session-chat-private' and split_part(o.name,'/',1)=old.id::text) or
 (o.bucket_id='session-photos' and split_part(o.name,'/',1)=old.created_by::text and split_part(o.name,'/',2)=old.id::text))
 then raise exception 'Remova anexos pelo procedimento seguro antes de excluir' using errcode='23514';end if;
 return old;
end $$;
revoke all on function private.guard_reading_delete_files() from public,anon,authenticated;
create trigger reading_delete_files_guard before delete on public.sessions for each row execute function private.guard_reading_delete_files();
create function public.privacy_prepare_reading_erasure(p_session uuid,p_actor uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.sessions%rowtype; files jsonb;
begin
 select * into s from public.sessions where id=p_session for update;
 if not found or not exists(select 1 from public.profiles p where p.id=p_actor and p.active and (p.role='admin' or (p.role='tarologist' and p.id=s.created_by))) then raise exception 'Leitura indisponivel' using errcode='42501';end if;
 if s.booking_id is not null or exists(select 1 from public.consultation_bookings b where b.session_id=s.id) then raise exception 'Agendamento vinculado: solicite analise LGPD' using errcode='23514';end if;
 if exists(select 1 from public.session_chat_entries e where e.session_id=s.id and not e.ready) then raise exception 'Anexo em processamento: tente novamente' using errcode='55006';end if;
 update public.sessions set privacy_erasure_requested_at=coalesce(privacy_erasure_requested_at,now()),guest_link_active=false,status=case when status in ('live','scheduled') then 'canceled' else status end where id=s.id;
 select coalesce(jsonb_agg(jsonb_build_object('bucket',o.bucket_id,'path',o.name) order by o.bucket_id,o.name),'[]'::jsonb) into files from storage.objects o where
 (o.bucket_id='session-chat-private' and split_part(o.name,'/',1)=s.id::text) or (o.bucket_id='session-photos' and split_part(o.name,'/',1)=s.created_by::text and split_part(o.name,'/',2)=s.id::text);
 return jsonb_build_object('files',files,'owner_id',s.created_by);
end $$;
create function public.privacy_finish_reading_erasure(p_session uuid,p_actor uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare s public.sessions%rowtype;
begin
 select * into s from public.sessions where id=p_session for update;
 if not found or s.privacy_erasure_requested_at is null or not exists(select 1 from public.profiles p where p.id=p_actor and p.active and (p.role='admin' or (p.role='tarologist' and p.id=s.created_by))) then raise exception 'Leitura indisponivel' using errcode='42501';end if;
 if s.booking_id is not null or exists(select 1 from public.consultation_bookings b where b.session_id=s.id) then raise exception 'Agendamento vinculado: solicite analise LGPD' using errcode='23514';end if;
 delete from public.sessions where id=s.id;
 return found;
end $$;
revoke all on function public.privacy_prepare_reading_erasure(uuid,uuid),public.privacy_finish_reading_erasure(uuid,uuid) from public,anon,authenticated;
grant execute on function public.privacy_prepare_reading_erasure(uuid,uuid),public.privacy_finish_reading_erasure(uuid,uuid) to service_role;
create policy session_photos_erasure_insert_guard on storage.objects as restrictive for insert to authenticated with check
 (bucket_id<>'session-photos' or exists(select 1 from public.sessions s where s.id::text=split_part(name,'/',2) and s.created_by::text=split_part(name,'/',1) and s.privacy_erasure_requested_at is null));
create policy session_photos_erasure_update_guard on storage.objects as restrictive for update to authenticated using
 (bucket_id<>'session-photos' or exists(select 1 from public.sessions s where s.id::text=split_part(name,'/',2) and s.created_by::text=split_part(name,'/',1) and s.privacy_erasure_requested_at is null)) with check
 (bucket_id<>'session-photos' or exists(select 1 from public.sessions s where s.id::text=split_part(name,'/',2) and s.created_by::text=split_part(name,'/',1) and s.privacy_erasure_requested_at is null));;
