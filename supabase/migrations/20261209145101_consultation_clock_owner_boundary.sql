create policy session_owner_boundary on public.sessions as restrictive for all to authenticated
using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and (p.role='admin' or (p.role='tarologist' and sessions.created_by=p.id))))
with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and (p.role='admin' or (p.role='tarologist' and sessions.created_by=p.id))));
create function professional_visibility.guard_consultation_clock() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
   if current_user in ('anon','authenticated') then new.consultation_started_at=null;end if;
   return new;
 end if;
 if current_user in ('anon','authenticated') and new.consultation_started_at is distinct from old.consultation_started_at then raise exception 'Server clock cannot be changed by browser';end if;
 if old.consultation_started_at is not null then
   if old.status not in ('done','canceled') and new.status in ('done','canceled') then new.ended_at=clock_timestamp();
   elsif old.status in ('done','canceled') and current_user in ('anon','authenticated') then new.ended_at=old.ended_at;end if;
 end if;
 return new;
end $$;
create trigger consultation_clock_guard before insert or update on public.sessions for each row execute function professional_visibility.guard_consultation_clock();
