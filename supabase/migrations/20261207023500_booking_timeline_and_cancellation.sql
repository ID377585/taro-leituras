-- Histórico auditável das reservas e cancelamento self-service seguro.
create table if not exists public.consultation_booking_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.consultation_bookings(id) on delete cascade,
  event_type text not null check(event_type in ('requested','confirmed','canceled','completed','payment_pending','paid','refunded')),
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists consultation_booking_events_booking_idx
  on public.consultation_booking_events(booking_id,created_at);
alter table public.consultation_booking_events enable row level security;
grant select on public.consultation_booking_events to authenticated;

create policy consultation_booking_events_select on public.consultation_booking_events
 for select to authenticated using (
   exists (
     select 1 from public.consultation_bookings b
     join public.consultation_slots s on s.id=b.slot_id
     where b.id=booking_id
       and (
         b.client_user_id=(select auth.uid())
         or s.practitioner_id=(select auth.uid())
         or public.is_admin()
       )
   )
 );

create schema if not exists private;
revoke all on schema private from public,anon,authenticated;

create or replace function private.consultation_log_event()
returns trigger
language plpgsql security definer
set search_path=''
as $$
declare actor uuid := auth.uid();
begin
 if tg_op='INSERT' then
   insert into public.consultation_booking_events(booking_id,event_type,actor_user_id)
   values(new.id,'requested',actor);
   return new;
 end if;

 if new.status is distinct from old.status then
   if new.status in ('confirmed','canceled','completed') then
     insert into public.consultation_booking_events(booking_id,event_type,actor_user_id)
     values(new.id,new.status,actor);
   end if;
 end if;
 if new.payment_status is distinct from old.payment_status then
   if new.payment_status in ('pending','paid','refunded') then
     insert into public.consultation_booking_events(booking_id,event_type,actor_user_id)
     values(new.id,case when new.payment_status='pending' then 'payment_pending' else new.payment_status end,actor);
   end if;
 end if;
 return new;
end $$;
revoke all on function private.consultation_log_event() from public,anon,authenticated;
drop trigger if exists consultation_booking_event_log on public.consultation_bookings;
create trigger consultation_booking_event_log
after insert or update on public.consultation_bookings
for each row execute function private.consultation_log_event();

-- Cancelamento pelo próprio consulente apenas antes de 2 horas e sem pagamento concluído.
create policy consultation_bookings_client_cancel on public.consultation_bookings
 for update to authenticated
 using (
   client_user_id=(select auth.uid())
   and status in ('requested','confirmed')
   and payment_status in ('unpaid','pending')
   and exists(
     select 1 from public.consultation_slots s
     where s.id=slot_id and s.starts_at > now()+interval '2 hours'
   )
 )
 with check (
   client_user_id=(select auth.uid())
   and status='canceled'
   and payment_status in ('unpaid','pending')
 );

create or replace function public.consultation_guard_updates()
returns trigger language plpgsql set search_path = '' as $$
begin
 if new.id <> old.id or new.client_user_id <> old.client_user_id or new.slot_id <> old.slot_id
    or new.created_at <> old.created_at then
    raise exception 'Campos imutáveis da reserva';
 end if;

 -- Um consulente só pode cancelar; não pode reescrever identidade/dados da reserva.
 if auth.uid() = old.client_user_id then
   if new.status <> 'canceled'
      or new.client_name <> old.client_name
      or lower(new.client_email) <> lower(old.client_email)
      or new.client_phone <> old.client_phone
      or new.consent_at <> old.consent_at
   then raise exception 'Consulente pode apenas cancelar a própria reserva'; end if;
 end if;

 if current_user not in ('postgres','service_role')
    and (new.payment_status <> old.payment_status or new.amount_cents <> old.amount_cents
         or new.stripe_checkout_session_id is distinct from old.stripe_checkout_session_id)
 then raise exception 'Pagamento deve ser atualizado pelo servidor';
 end if;
 new.updated_at := now();
 return new;
end;
$$;
