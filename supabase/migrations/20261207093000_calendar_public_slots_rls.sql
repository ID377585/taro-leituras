-- Fix consultation calendar public reads without exposing an admin SECURITY DEFINER RPC
-- to signed-out visitors. Anon only sees upcoming active *unbooked* slots.
-- Signed-in users keep existing visibility for booked active slots (client portal)
-- and professional/administrator slots.
drop policy if exists consultation_slots_read on public.consultation_slots;
drop policy if exists consultation_slots_read_anon on public.consultation_slots;
drop policy if exists consultation_slots_read_authenticated on public.consultation_slots;

create policy consultation_slots_read_anon
on public.consultation_slots for select to anon
using (is_active and is_bookable and starts_at >= now());

create policy consultation_slots_read_authenticated
on public.consultation_slots for select to authenticated
using (
  (is_active and starts_at >= now())
  or practitioner_id = (select auth.uid())
  or public.is_admin()
);
