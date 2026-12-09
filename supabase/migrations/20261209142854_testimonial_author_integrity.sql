create or replace function professional_visibility.guard_testimonial_update() returns trigger language plpgsql set search_path='' as $$
begin
 if new.owner_id<>old.owner_id then raise exception 'Owner immutable'; end if;
 if (new.display_name is distinct from old.display_name or new.rating is distinct from old.rating or new.comment is distinct from old.comment) and ((select auth.uid()) is distinct from old.owner_id or new.approved) then raise exception 'Only author can edit and edited reviews require fresh approval'; end if;
 return new;
end $$;