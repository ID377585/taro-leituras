set local lock_timeout='3s';
create index if not exists clients_user_id_fk_idx on public.clients (user_id);
create index if not exists consultation_booking_events_actor_user_id_fk_idx on public.consultation_booking_events (actor_user_id);
create index if not exists consultation_bookings_client_id_fk_idx on public.consultation_bookings (client_id);
create index if not exists consultation_bookings_reading_type_id_fk_idx on public.consultation_bookings (reading_type_id);
create index if not exists consultation_date_requests_reading_type_id_fk_idx on public.consultation_date_requests (reading_type_id);
create index if not exists consultation_feedback_client_user_id_fk_idx on public.consultation_feedback (client_user_id);
create index if not exists consultation_slots_reading_type_id_fk_idx on public.consultation_slots (reading_type_id);
create index if not exists nfc_kit_cards_card_id_fk_idx on public.nfc_kit_cards (card_id);
create index if not exists nfc_kit_events_actor_id_fk_idx on public.nfc_kit_events (actor_id);
create index if not exists nfc_kits_created_by_fk_idx on public.nfc_kits (created_by);
create index if not exists nfc_readers_active_session_id_fk_idx on public.nfc_readers (active_session_id);
create index if not exists nfc_scan_events_card_id_fk_idx on public.nfc_scan_events (card_id);
create index if not exists nfc_scan_events_session_card_id_fk_idx on public.nfc_scan_events (session_card_id);
create index if not exists nfc_tag_bindings_card_id_fk_idx on public.nfc_tag_bindings (card_id);
create index if not exists scheduled_posts_created_by_fk_idx on public.scheduled_posts (created_by);
create index if not exists session_cards_card_id_fk_idx on public.session_cards (card_id);
create index if not exists session_photos_session_id_fk_idx on public.session_photos (session_id);
create index if not exists sessions_client_user_id_fk_idx on public.sessions (client_user_id);
create index if not exists sessions_reading_type_id_fk_idx on public.sessions (reading_type_id);
create index if not exists stripe_catalog_prices_plan_id_fk_idx on public.stripe_catalog_prices (plan_id);
create index if not exists stripe_plan_orders_plan_id_fk_idx on public.stripe_plan_orders (plan_id);
create index if not exists stripe_sandbox_orders_plan_id_fk_idx on public.stripe_sandbox_orders (plan_id);
create index if not exists subscriptions_plan_id_fk_idx on public.subscriptions (plan_id);
alter policy clients_rw_owner_or_admin on public.clients using (((created_by = (select auth.uid())) OR (select security_internal.is_admin()))) with check (((created_by = (select auth.uid())) OR (select security_internal.is_admin())));
alter policy consultation_bookings_insert on public.consultation_bookings with check (((client_user_id = ( SELECT auth.uid() AS uid)) AND (lower(client_email) = lower(((select auth.jwt()) ->> 'email'::text))) AND (status = 'requested'::text) AND (payment_status = 'unpaid'::text) AND (stripe_checkout_session_id IS NULL) AND (amount_cents = ( SELECT s.price_cents
   FROM consultation_slots s
  WHERE (s.id = consultation_bookings.slot_id))) AND (NOT (reading_type_id IS DISTINCT FROM ( SELECT s.reading_type_id
   FROM consultation_slots s
  WHERE (s.id = consultation_bookings.slot_id)))) AND (EXISTS ( SELECT 1
   FROM consultation_slots s
  WHERE ((s.id = consultation_bookings.slot_id) AND s.is_active AND s.is_bookable AND (s.starts_at > now()))))));
alter policy consultation_date_requests_insert on public.consultation_date_requests with check (((client_user_id = ( SELECT auth.uid() AS uid)) AND (lower(client_email) = lower(((select auth.jwt()) ->> 'email'::text))) AND (status = 'requested'::text) AND (booking_id IS NULL) AND (practitioner_id = ( SELECT rt.practitioner_id
   FROM reading_types rt
  WHERE ((rt.id = consultation_date_requests.reading_type_id) AND rt.active)))));
alter policy profiles_select_own_or_admin on public.profiles using (((id = (select auth.uid())) OR (select security_internal.is_admin())));
alter policy posts_rw_owner_or_admin on public.scheduled_posts using (((created_by = (select auth.uid())) OR (select security_internal.is_admin()))) with check (((created_by = (select auth.uid())) OR (select security_internal.is_admin())));
alter policy session_cards_rw on public.session_cards using ((EXISTS ( SELECT 1
   FROM sessions s
  WHERE ((s.id = session_cards.session_id) AND ((s.created_by = (select auth.uid())) OR (select security_internal.is_admin())))))) with check ((EXISTS ( SELECT 1
   FROM sessions s
  WHERE ((s.id = session_cards.session_id) AND ((s.created_by = (select auth.uid())) OR (select security_internal.is_admin()))))));
alter policy session_photos_rw on public.session_photos using ((EXISTS ( SELECT 1
   FROM sessions s
  WHERE ((s.id = session_photos.session_id) AND ((s.created_by = (select auth.uid())) OR (select security_internal.is_admin())))))) with check ((EXISTS ( SELECT 1
   FROM sessions s
  WHERE ((s.id = session_photos.session_id) AND ((s.created_by = (select auth.uid())) OR (select security_internal.is_admin()))))));
alter policy sessions_delete on public.sessions using (((created_by = (select auth.uid())) OR (select security_internal.is_admin())));
alter policy sessions_insert on public.sessions with check (((created_by = (select auth.uid())) AND ((select security_internal.is_admin()) OR (select public.has_active_subscription()))));
alter policy sessions_select on public.sessions using (((created_by = (select auth.uid())) OR (select security_internal.is_admin())));
alter policy sessions_update on public.sessions using (((created_by = (select auth.uid())) OR (select security_internal.is_admin()))) with check (((created_by = (select auth.uid())) OR (select security_internal.is_admin())));;
