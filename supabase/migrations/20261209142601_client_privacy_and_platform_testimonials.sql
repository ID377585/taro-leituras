-- Restrict the older permissive policies to the intended active professional and owner scope.
create policy client_owner_boundary on public.clients as restrictive for all to authenticated
using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and (p.role='admin' or (p.role='tarologist' and clients.created_by=p.id))))
with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and (p.role='admin' or (p.role='tarologist' and clients.created_by=p.id))));
create policy client_photo_owner_boundary on public.client_photos as restrictive for all to authenticated
using (exists(select 1 from public.clients c where c.id=client_photos.client_id))
with check (exists(select 1 from public.clients c where c.id=client_photos.client_id));
-- Only actual signed-in professionals can submit their own platform review.
create table public.platform_testimonials (
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 display_name text not null check(char_length(trim(display_name)) between 1 and 80),
 rating smallint not null check(rating between 1 and 5),
 comment text not null check(char_length(trim(comment)) between 20 and 1200),
 approved boolean not null default false,
 updated_at timestamptz not null default now()
);
alter table public.platform_testimonials enable row level security;
revoke all on public.platform_testimonials from anon,authenticated;
grant select on public.platform_testimonials to anon,authenticated;
grant insert,update,delete on public.platform_testimonials to authenticated;
create policy testimonial_public_read on public.platform_testimonials for select to anon,authenticated using(approved and professional_visibility.active_professional(owner_id));
create policy testimonial_owner_read on public.platform_testimonials for select to authenticated using(owner_id=(select auth.uid()) and professional_visibility.active_professional(owner_id));
create policy testimonial_admin_read on public.platform_testimonials for select to authenticated using((select public.is_admin()) and professional_visibility.active_professional((select auth.uid())));
create policy testimonial_owner_insert on public.platform_testimonials for insert to authenticated with check(owner_id=(select auth.uid()) and professional_visibility.active_professional(owner_id) and not approved);
create policy testimonial_owner_update on public.platform_testimonials for update to authenticated using(owner_id=(select auth.uid()) and professional_visibility.active_professional(owner_id)) with check(owner_id=(select auth.uid()) and professional_visibility.active_professional(owner_id) and not approved);
create policy testimonial_admin_update on public.platform_testimonials for update to authenticated using((select public.is_admin()) and professional_visibility.active_professional((select auth.uid()))) with check((select public.is_admin()) and professional_visibility.active_professional((select auth.uid())));
create policy testimonial_owner_delete on public.platform_testimonials for delete to authenticated using(owner_id=(select auth.uid()) and professional_visibility.active_professional(owner_id));
-- Prevent moderation from rewriting the author's review or transferring it to another account.
create function professional_visibility.guard_testimonial_update() returns trigger language plpgsql set search_path='' as $$
begin
 if new.owner_id<>old.owner_id then raise exception 'Owner immutable'; end if;
 if new.approved and (new.display_name is distinct from old.display_name or new.rating is distinct from old.rating or new.comment is distinct from old.comment) then raise exception 'Edited reviews require fresh approval'; end if;
 return new;
end $$;
create trigger guard_testimonial_update before update on public.platform_testimonials for each row execute function professional_visibility.guard_testimonial_update();
