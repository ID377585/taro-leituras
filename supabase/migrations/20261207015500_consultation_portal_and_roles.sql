-- Tarô Leituras — consulta pública e hardening de perfis (migrar somente após revisão)
-- Novos usuários do Supabase Auth jamais escolhem a própria role.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','tarologist','client'));
alter table public.profiles alter column role set default 'client';

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role, active)
  values (new.id, left(coalesce(new.raw_user_meta_data->>'full_name',''), 120), 'client', true)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop policy if exists profiles_insert_admin on public.profiles;
create policy profiles_insert_admin on public.profiles
  for insert to authenticated with check (public.is_admin());

-- Agenda publicada pelo profissional. Sem nome ou telefone de clientes.
create table if not exists public.consultation_slots (
  id uuid primary key default gen_random_uuid(),
  practitioner_id uuid not null references public.profiles(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  price_cents integer not null default 0 check(price_cents >= 0 and price_cents <= 2000000),
  currency text not null default 'brl' check(currency = 'brl'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique(practitioner_id,starts_at)
);
-- Nao permitir que o profissional publique dois horarios sobrepostos.
create or replace function public.consultation_slot_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
 if tg_op = 'UPDATE' and exists(
   select 1 from public.consultation_bookings b
   where b.slot_id = old.id and b.status in ('requested','confirmed')
 ) and (new.starts_at <> old.starts_at or new.ends_at <> old.ends_at
        or new.price_cents <> old.price_cents or new.practitioner_id <> old.practitioner_id)
 then raise exception 'Nao modificar horario ou valor apos a reserva'; end if;
 if new.is_active then
   perform pg_advisory_xact_lock(hashtextextended(new.practitioner_id::text, 0));
   if exists(select 1 from public.consultation_slots s
      where s.practitioner_id = new.practitioner_id and s.is_active
      and s.id is distinct from new.id
      and tstzrange(s.starts_at,s.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)'))
   then raise exception 'Horarios sobrepostos para o mesmo profissional'; end if;
 end if;
 return new;
end $$;
drop trigger if exists consultation_slot_guard on public.consultation_slots;
create trigger consultation_slot_guard before insert or update on public.consultation_slots
for each row execute function public.consultation_slot_guard();

create index if not exists consultation_slots_public_index on public.consultation_slots(starts_at)
where is_active;
alter table public.consultation_slots enable row level security;
grant select on public.consultation_slots to anon,authenticated;
grant insert,update,delete on public.consultation_slots to authenticated;

create policy consultation_slots_read on public.consultation_slots
 for select to anon,authenticated
 using (is_active and starts_at >= now() or practitioner_id = (select auth.uid()) or public.is_admin());
create policy consultation_slots_insert on public.consultation_slots
 for insert to authenticated
 with check ((practitioner_id = (select auth.uid()) or public.is_admin())
   and exists(select 1 from public.profiles p where p.id=practitioner_id and p.active and p.role in ('admin','tarologist'))
   and starts_at > now());
create policy consultation_slots_update on public.consultation_slots
 for update to authenticated
 using(practitioner_id=(select auth.uid()) or public.is_admin())
 with check(practitioner_id=(select auth.uid()) or public.is_admin());
create policy consultation_slots_delete on public.consultation_slots
 for delete to authenticated using(practitioner_id=(select auth.uid()) or public.is_admin());

create table if not exists public.consultation_bookings (
 id uuid primary key default gen_random_uuid(),
 slot_id uuid not null references public.consultation_slots(id),
 client_user_id uuid not null references auth.users(id) on delete cascade,
 client_name text not null check(length(btrim(client_name)) between 2 and 120),
 client_email text not null check(length(btrim(client_email)) between 5 and 254),
 client_phone text not null default '',
 consent_at timestamptz not null default now(),
 status text not null default 'requested' check(status in ('requested','confirmed','canceled','completed')),
 payment_status text not null default 'unpaid' check(payment_status in ('unpaid','pending','paid','refunded')),
 amount_cents integer not null default 0 check(amount_cents >= 0),
 stripe_checkout_session_id text unique,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index if not exists consultation_one_active_booking_per_slot
on public.consultation_bookings(slot_id) where status in ('requested','confirmed');
create index if not exists consultation_bookings_owner_idx on public.consultation_bookings(client_user_id,created_at desc);
alter table public.consultation_bookings enable row level security;
grant select,insert on public.consultation_bookings to authenticated;
-- alteracoes somente por funcoes privilegiadas ou administracao explicitamente auditada.
grant update on public.consultation_bookings to authenticated;
create policy consultation_bookings_select on public.consultation_bookings
 for select to authenticated using(
 client_user_id=(select auth.uid()) or public.is_admin() or
 exists(select 1 from public.consultation_slots s where s.id=slot_id and s.practitioner_id=(select auth.uid()))
 );
create policy consultation_bookings_insert on public.consultation_bookings
 for insert to authenticated with check(
 client_user_id=(select auth.uid())
 and lower(client_email) = lower((auth.jwt()->>'email')::text)
 and status='requested' and payment_status='unpaid'
 and stripe_checkout_session_id is null and amount_cents=(select s.price_cents from public.consultation_slots s where s.id=slot_id)
 and exists(select 1 from public.consultation_slots s
 where s.id=slot_id and s.is_active and s.starts_at > now())
 );
create policy consultation_bookings_update on public.consultation_bookings
 for update to authenticated using (
 public.is_admin() or
 exists(select 1 from public.consultation_slots s where s.id=slot_id and s.practitioner_id=(select auth.uid()))
 ) with check(
 public.is_admin() or
 exists(select 1 from public.consultation_slots s where s.id=slot_id and s.practitioner_id=(select auth.uid()))
 );

-- O preco deve vir do banco, nunca de campos manipulaveis no navegador.
create or replace function public.consultation_set_booking_price()
returns trigger language plpgsql set search_path = '' as $$
declare slot_price integer;
begin
 select s.price_cents into slot_price
 from public.consultation_slots s
 where s.id=new.slot_id and s.is_active and s.starts_at>now();
 if slot_price is null then raise exception 'Horario indisponivel'; end if;
 new.amount_cents := slot_price;
 new.status := 'requested';
 new.payment_status := 'unpaid';
 new.stripe_checkout_session_id := null;
 new.consent_at := now();
 return new;
end $$;
drop trigger if exists consultation_set_booking_price on public.consultation_bookings;
create trigger consultation_set_booking_price before insert on public.consultation_bookings
for each row execute function public.consultation_set_booking_price();

-- Dados de reserva não podem trocar de dono/slot nem manipular status de pagamento.
-- Administrador/função de webhook gerenciam pagamento exclusivamente.
create or replace function public.consultation_guard_updates()
returns trigger language plpgsql set search_path = '' as $$
begin
 if new.id <> old.id or new.client_user_id <> old.client_user_id or new.slot_id <> old.slot_id
    or new.created_at <> old.created_at then
    raise exception 'Campos imutáveis da reserva';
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
drop trigger if exists consultation_guard_updates on public.consultation_bookings;
create trigger consultation_guard_updates before update on public.consultation_bookings
for each row execute function public.consultation_guard_updates();

comment on table public.consultation_bookings is
'Portal de consulentes: reserva autenticada sem pagamento habilitado até a homologação do Stripe Kratelis.';
