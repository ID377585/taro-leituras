set local lock_timeout='3s';
drop policy embeddings_read_staff on public.card_embeddings;
drop policy embeddings_write_admin on public.card_embeddings;
create policy card_embeddings_authenticated_select on public.card_embeddings as permissive for SELECT to authenticated using (((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = ANY (ARRAY['admin'::text, 'tarologist'::text])))))) or ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text))))));
create policy card_embeddings_authenticated_insert on public.card_embeddings as permissive for INSERT to authenticated with check (((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text))))));
create policy card_embeddings_authenticated_update on public.card_embeddings as permissive for UPDATE to authenticated using (((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))))) with check (((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text))))));
create policy card_embeddings_authenticated_delete on public.card_embeddings as permissive for DELETE to authenticated using (((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text))))));
drop policy cards_read_staff on public.cards;
drop policy cards_write_admin on public.cards;
create policy cards_authenticated_select on public.cards as permissive for SELECT to authenticated using (((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = ANY (ARRAY['admin'::text, 'tarologist'::text])))))) or ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text))))));
create policy cards_authenticated_insert on public.cards as permissive for INSERT to authenticated with check (((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text))))));
create policy cards_authenticated_update on public.cards as permissive for UPDATE to authenticated using (((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))))) with check (((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text))))));
create policy cards_authenticated_delete on public.cards as permissive for DELETE to authenticated using (((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text))))));
drop policy consultation_bookings_client_cancel on public.consultation_bookings;
drop policy consultation_bookings_client_recording on public.consultation_bookings;
drop policy consultation_bookings_insert on public.consultation_bookings;
drop policy consultation_bookings_insert_calendar_staff on public.consultation_bookings;
drop policy consultation_bookings_select on public.consultation_bookings;
drop policy consultation_bookings_update on public.consultation_bookings;
create policy consultation_bookings_authenticated_select on public.consultation_bookings as permissive for SELECT to authenticated using ((((client_user_id = ( SELECT auth.uid() AS uid)) OR security_internal.is_admin() OR (EXISTS ( SELECT 1
   FROM consultation_slots s
  WHERE ((s.id = consultation_bookings.slot_id) AND (s.practitioner_id = ( SELECT auth.uid() AS uid))))))));
create policy consultation_bookings_authenticated_insert on public.consultation_bookings as permissive for INSERT to authenticated with check ((((client_user_id = ( SELECT auth.uid() AS uid)) AND (lower(client_email) = lower((( SELECT auth.jwt() AS jwt) ->> 'email'::text))) AND (status = 'requested'::text) AND (payment_status = 'unpaid'::text) AND (stripe_checkout_session_id IS NULL) AND (amount_cents = ( SELECT s.price_cents
   FROM consultation_slots s
  WHERE (s.id = consultation_bookings.slot_id))) AND (NOT (reading_type_id IS DISTINCT FROM ( SELECT s.reading_type_id
   FROM consultation_slots s
  WHERE (s.id = consultation_bookings.slot_id)))) AND (EXISTS ( SELECT 1
   FROM consultation_slots s
  WHERE ((s.id = consultation_bookings.slot_id) AND s.is_active AND s.is_bookable AND (s.starts_at > now())))))) or ((((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))) OR (EXISTS ( SELECT 1
   FROM consultation_slots s
  WHERE ((s.id = consultation_bookings.slot_id) AND (s.practitioner_id = ( SELECT auth.uid() AS uid)))))) AND (status = 'requested'::text) AND (payment_status = 'unpaid'::text) AND (stripe_checkout_session_id IS NULL) AND (EXISTS ( SELECT 1
   FROM (consultation_date_requests r
     JOIN consultation_slots s ON ((s.id = consultation_bookings.slot_id)))
  WHERE ((r.status = 'requested'::text) AND (r.practitioner_id = s.practitioner_id) AND (r.client_user_id = consultation_bookings.client_user_id) AND (r.client_email = consultation_bookings.client_email) AND (r.client_name = consultation_bookings.client_name) AND (r.starts_at = s.starts_at) AND ((r.duration_minutes)::numeric = (EXTRACT(epoch FROM (s.ends_at - s.starts_at)) / (60)::numeric)) AND (NOT (r.reading_type_id IS DISTINCT FROM consultation_bookings.reading_type_id)) AND s.is_active AND ((s.practitioner_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
           FROM profiles p
          WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))))))))));
create policy consultation_bookings_authenticated_update on public.consultation_bookings as permissive for UPDATE to authenticated using ((((client_user_id = ( SELECT auth.uid() AS uid)) AND (status = ANY (ARRAY['requested'::text, 'confirmed'::text])) AND (payment_status = ANY (ARRAY['unpaid'::text, 'pending'::text])) AND (EXISTS ( SELECT 1
   FROM consultation_slots s
  WHERE ((s.id = consultation_bookings.slot_id) AND (s.starts_at > (now() + '02:00:00'::interval))))))) or (((client_user_id = ( SELECT auth.uid() AS uid)) AND (status = ANY (ARRAY['requested'::text, 'confirmed'::text])))) or ((security_internal.is_admin() OR (EXISTS ( SELECT 1
   FROM consultation_slots s
  WHERE ((s.id = consultation_bookings.slot_id) AND (s.practitioner_id = ( SELECT auth.uid() AS uid)))))))) with check ((((client_user_id = ( SELECT auth.uid() AS uid)) AND (status = 'canceled'::text) AND (payment_status = ANY (ARRAY['unpaid'::text, 'pending'::text])))) or (((client_user_id = ( SELECT auth.uid() AS uid)) AND (status = ANY (ARRAY['requested'::text, 'confirmed'::text])))) or ((security_internal.is_admin() OR (EXISTS ( SELECT 1
   FROM consultation_slots s
  WHERE ((s.id = consultation_bookings.slot_id) AND (s.practitioner_id = ( SELECT auth.uid() AS uid))))))));
drop policy consultation_date_requests_client_cancel on public.consultation_date_requests;
drop policy consultation_date_requests_insert on public.consultation_date_requests;
drop policy consultation_date_requests_read on public.consultation_date_requests;
drop policy consultation_date_requests_staff_update on public.consultation_date_requests;
create policy consultation_date_requests_authenticated_select on public.consultation_date_requests as permissive for SELECT to authenticated using ((((client_user_id = ( SELECT auth.uid() AS uid)) OR (practitioner_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))))));
create policy consultation_date_requests_authenticated_insert on public.consultation_date_requests as permissive for INSERT to authenticated with check ((((client_user_id = ( SELECT auth.uid() AS uid)) AND (lower(client_email) = lower((( SELECT auth.jwt() AS jwt) ->> 'email'::text))) AND (status = 'requested'::text) AND (booking_id IS NULL) AND (practitioner_id = ( SELECT rt.practitioner_id
   FROM reading_types rt
  WHERE ((rt.id = consultation_date_requests.reading_type_id) AND rt.active))))));
create policy consultation_date_requests_authenticated_update on public.consultation_date_requests as permissive for UPDATE to authenticated using ((((client_user_id = ( SELECT auth.uid() AS uid)) AND (status = 'requested'::text))) or (((practitioner_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text))))))) with check ((((client_user_id = ( SELECT auth.uid() AS uid)) AND (status = 'canceled'::text) AND (booking_id IS NULL))) or (((practitioner_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))))));
drop policy plans_public_active_read on public.plans;
drop policy plans_read_auth on public.plans;
drop policy plans_write_admin on public.plans;
create policy plans_anon_select on public.plans as permissive for SELECT to anon using ((active));
create policy plans_authenticated_select on public.plans as permissive for SELECT to authenticated using ((true) or (security_internal.is_admin()));
create policy plans_authenticated_insert on public.plans as permissive for INSERT to authenticated with check ((security_internal.is_admin()));
create policy plans_authenticated_update on public.plans as permissive for UPDATE to authenticated using ((security_internal.is_admin())) with check ((security_internal.is_admin()));
create policy plans_authenticated_delete on public.plans as permissive for DELETE to authenticated using ((security_internal.is_admin()));
drop policy testimonial_admin_read on public.platform_testimonials;
drop policy testimonial_admin_update on public.platform_testimonials;
drop policy testimonial_owner_delete on public.platform_testimonials;
drop policy testimonial_owner_insert on public.platform_testimonials;
drop policy testimonial_owner_read on public.platform_testimonials;
drop policy testimonial_owner_update on public.platform_testimonials;
drop policy testimonial_public_read on public.platform_testimonials;
create policy platform_testimonials_authenticated_select on public.platform_testimonials as permissive for SELECT to authenticated using (((( SELECT security_internal.is_admin() AS is_admin) AND professional_visibility.active_professional(( SELECT auth.uid() AS uid)))) or (((owner_id = ( SELECT auth.uid() AS uid)) AND professional_visibility.active_professional(owner_id))) or ((approved AND professional_visibility.active_professional(owner_id))));
create policy platform_testimonials_authenticated_insert on public.platform_testimonials as permissive for INSERT to authenticated with check ((((owner_id = ( SELECT auth.uid() AS uid)) AND professional_visibility.active_professional(owner_id) AND (NOT approved))));
create policy platform_testimonials_authenticated_update on public.platform_testimonials as permissive for UPDATE to authenticated using (((( SELECT security_internal.is_admin() AS is_admin) AND professional_visibility.active_professional(( SELECT auth.uid() AS uid)))) or (((owner_id = ( SELECT auth.uid() AS uid)) AND professional_visibility.active_professional(owner_id)))) with check (((( SELECT security_internal.is_admin() AS is_admin) AND professional_visibility.active_professional(( SELECT auth.uid() AS uid)))) or (((owner_id = ( SELECT auth.uid() AS uid)) AND professional_visibility.active_professional(owner_id) AND (NOT approved))));
create policy platform_testimonials_authenticated_delete on public.platform_testimonials as permissive for DELETE to authenticated using ((((owner_id = ( SELECT auth.uid() AS uid)) AND professional_visibility.active_professional(owner_id))));
create policy platform_testimonials_anon_select on public.platform_testimonials as permissive for SELECT to anon using (((approved AND professional_visibility.active_professional(owner_id))));
drop policy professional_card_owner_delete on public.professional_public_profiles;
drop policy professional_card_owner_insert on public.professional_public_profiles;
drop policy professional_card_owner_read on public.professional_public_profiles;
drop policy professional_card_owner_update on public.professional_public_profiles;
drop policy professional_card_public_read on public.professional_public_profiles;
create policy professional_public_profiles_authenticated_select on public.professional_public_profiles as permissive for SELECT to authenticated using (((((owner_id = ( SELECT auth.uid() AS uid)) AND professional_visibility.active_professional(owner_id)) OR ( SELECT security_internal.is_admin() AS is_admin))) or ((published AND professional_visibility.active_tarologist(owner_id))));
create policy professional_public_profiles_authenticated_insert on public.professional_public_profiles as permissive for INSERT to authenticated with check ((((owner_id = ( SELECT auth.uid() AS uid)) AND professional_visibility.active_professional(owner_id))));
create policy professional_public_profiles_authenticated_update on public.professional_public_profiles as permissive for UPDATE to authenticated using ((((owner_id = ( SELECT auth.uid() AS uid)) AND professional_visibility.active_professional(owner_id)))) with check ((((owner_id = ( SELECT auth.uid() AS uid)) AND professional_visibility.active_professional(owner_id))));
create policy professional_public_profiles_authenticated_delete on public.professional_public_profiles as permissive for DELETE to authenticated using ((((owner_id = ( SELECT auth.uid() AS uid)) AND professional_visibility.active_professional(owner_id))));
create policy professional_public_profiles_anon_select on public.professional_public_profiles as permissive for SELECT to anon using (((published AND professional_visibility.active_tarologist(owner_id))));
drop policy reading_types_read_anon on public.reading_types;
drop policy reading_types_read_authenticated on public.reading_types;
drop policy reading_types_write_owner_or_admin on public.reading_types;
create policy reading_types_anon_select on public.reading_types as permissive for SELECT to anon using ((active));
create policy reading_types_authenticated_select on public.reading_types as permissive for SELECT to authenticated using (((active OR (practitioner_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))))) or (((practitioner_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))))));
create policy reading_types_authenticated_insert on public.reading_types as permissive for INSERT to authenticated with check (((((practitioner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = ANY (ARRAY['admin'::text, 'tarologist'::text])))))) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))))));
create policy reading_types_authenticated_update on public.reading_types as permissive for UPDATE to authenticated using ((((practitioner_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text))))))) with check (((((practitioner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = ANY (ARRAY['admin'::text, 'tarologist'::text])))))) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))))));
create policy reading_types_authenticated_delete on public.reading_types as permissive for DELETE to authenticated using ((((practitioner_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = ( SELECT auth.uid() AS uid)) AND p.active AND (p.role = 'admin'::text)))))));;
