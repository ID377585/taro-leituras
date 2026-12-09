create function professional_visibility.active_tarologist(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=p_id and p.active and p.role='tarologist')
$$;
revoke all on function professional_visibility.active_tarologist(uuid) from public,anon,authenticated;
grant execute on function professional_visibility.active_tarologist(uuid) to anon,authenticated;
alter policy professional_card_public_read on public.professional_public_profiles using (published and professional_visibility.active_tarologist(owner_id));
create view public.public_tarologist_directory with (security_invoker=true) as
 select owner_id,display_name,phone1,phone2,phone3,public_email,bio,photo_data,published,social_links
 from public.professional_public_profiles
 where published and professional_visibility.active_tarologist(owner_id);
revoke all on public.public_tarologist_directory from public,anon,authenticated;
grant select on public.public_tarologist_directory to anon,authenticated;
revoke all on public.plans from anon;
grant select (id,name,description,price_cents,period_months,active,sort) on public.plans to anon;
create policy plans_public_active_read on public.plans for select to anon using(active);
