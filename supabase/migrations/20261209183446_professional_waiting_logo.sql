create table public.professional_waiting_logos (
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 logo_data text not null check(octet_length(logo_data)<=240000 and logo_data ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$'),
 updated_at timestamptz not null default now()
);
alter table public.professional_waiting_logos enable row level security;
revoke all on public.professional_waiting_logos from public,anon,authenticated;
grant select,insert,update,delete on public.professional_waiting_logos to authenticated;
grant select on public.professional_waiting_logos to service_role;
create policy waiting_logo_owner on public.professional_waiting_logos for all to authenticated
using(owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role in ('admin','tarologist')))
with check(owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role in ('admin','tarologist')));
create function public.guest_waiting_logo(p_session_id uuid,p_token text) returns text
language sql stable security invoker set search_path='' as $$
 select l.logo_data from public.sessions s join public.profiles p on p.id=s.created_by join public.professional_waiting_logos l on l.owner_id=s.created_by
 where s.id=p_session_id and s.guest_token=p_token and s.guest_link_active and p.active and p.role in ('admin','tarologist')
 and s.status in ('scheduled','live') and (s.status<>'scheduled' or s.scheduled_at is null or now()>=s.scheduled_at-interval '30 minutes')
$$;
revoke all on function public.guest_waiting_logo(uuid,text) from public,anon,authenticated;
grant execute on function public.guest_waiting_logo(uuid,text) to service_role;
