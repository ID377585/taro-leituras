create table public.professional_pix_settings (
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 key_type text not null check(key_type in ('random','phone','cpf')),
 pix_key text not null check(char_length(pix_key)<=36 and ((key_type='random' and pix_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') or (key_type='phone' and pix_key ~ '^\+55[0-9]{10,11}$') or (key_type='cpf' and pix_key ~ '^[0-9]{11}$'))),
 recipient_name text not null check(recipient_name ~ '^[A-Z0-9 .-]{1,25}$'),
 recipient_city text not null check(recipient_city ~ '^[A-Z0-9 .-]{1,15}$'),
 updated_at timestamptz not null default now()
);
alter table public.professional_pix_settings enable row level security;
revoke all on public.professional_pix_settings from public,anon,authenticated;
grant select,insert,update,delete on public.professional_pix_settings to authenticated;
create policy pix_owner_only on public.professional_pix_settings for all to authenticated
using(owner_id=(select auth.uid()) and professional_visibility.active_professional(owner_id))
with check(owner_id=(select auth.uid()) and professional_visibility.active_professional(owner_id));
create function professional_visibility.guard_slot_interval() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if not new.is_active then return new;end if;
 if tg_op='UPDATE' then
  if old.is_active and old.starts_at=new.starts_at and old.ends_at=new.ends_at and old.practitioner_id=new.practitioner_id then return new;end if;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.practitioner_id::text,0));
 if exists(select 1 from public.consultation_slots s where s.practitioner_id=new.practitioner_id and s.id is distinct from new.id and (s.is_active or not s.is_bookable) and s.starts_at<new.ends_at+interval '45 minutes' and s.ends_at+interval '45 minutes'>new.starts_at)
 or exists(select 1 from public.sessions s where s.created_by=new.practitioner_id and s.scheduled_at is not null and s.status<>'canceled' and s.scheduled_at<new.ends_at+interval '45 minutes' and s.scheduled_at+pg_catalog.make_interval(mins=>coalesce(s.spread_duration_minutes,60))+interval '45 minutes'>new.starts_at and not exists(select 1 from public.consultation_bookings b where b.id=s.booking_id and b.slot_id=new.id))
 then raise exception 'Horarios sobrepostos: intervalo minimo de 45 minutos entre consultas';end if;
 return new;
end $$;
create trigger consultation_slot_buffer before insert or update on public.consultation_slots for each row execute function professional_visibility.guard_slot_interval();
