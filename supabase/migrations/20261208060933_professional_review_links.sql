create table public.professional_review_links (
  owner_id uuid primary key references public.profiles(id) on delete cascade default auth.uid(),
  google_maps_url text not null check (char_length(google_maps_url)<=2048 and google_maps_url ~ '^https://(maps[.]app[.]goo[.]gl/[A-Za-z0-9_-]+|g[.]page/r/[A-Za-z0-9_-]+/review|www[.]google[.]com/maps/[^[:space:]<>]+|maps[.]google[.]com/[^[:space:]<>]+)$'),
  updated_at timestamptz not null default now()
);
alter table public.professional_review_links enable row level security;
revoke all on public.professional_review_links from public,anon,authenticated;
grant select,insert,update,delete on public.professional_review_links to authenticated;
grant select on public.professional_review_links to service_role;
create policy review_link_select on public.professional_review_links for select to authenticated using (owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role in ('admin','tarologist')));
create policy review_link_insert on public.professional_review_links for insert to authenticated with check (owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role in ('admin','tarologist')));
create policy review_link_update on public.professional_review_links for update to authenticated using (owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role in ('admin','tarologist'))) with check (owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role in ('admin','tarologist')));
create policy review_link_delete on public.professional_review_links for delete to authenticated using (owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role in ('admin','tarologist')));
insert into public.professional_review_links(owner_id,google_maps_url)
select id,'https://maps.app.goo.gl/Y7rzgyXDunxVz2uk6' from public.profiles where lower(trim(full_name))='patrick fernandez' and active and role in ('admin','tarologist')
on conflict(owner_id) do nothing;
CREATE OR REPLACE FUNCTION public.get_guest_session(p_session_id uuid, p_token text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when s.id is null then jsonb_build_object('ok',false,'reason','invalid')
    when s.status in ('done','canceled') or not s.guest_link_active then jsonb_build_object(
      'ok',false,'reason','done',
      'review_url',case when s.status in ('done','canceled') and s.ended_at is not null then review.google_maps_url else null end,
      'client_first_name',split_part(s.client_name,' ',1),
      'reading_type',s.reading_type_name,
      'practitioner_name',coalesce(nullif(p.full_name,''),'Profissional responsável')
    )
    when s.status='scheduled' and s.scheduled_at is not null
      and now()<s.scheduled_at-interval '30 minutes' then jsonb_build_object(
      'ok',false,'reason','early','scheduled_at',s.scheduled_at,
      'client_first_name',split_part(s.client_name,' ',1),
      'reading_type',s.reading_type_name,
      'practitioner_name',coalesce(nullif(p.full_name,''),'Profissional responsável')
    )
    when s.status in ('scheduled','live') then jsonb_build_object(
      'ok',true,'session_id',s.id,'room_code',s.room_code,
      'reading_type',s.reading_type_name,
      'client_first_name',split_part(s.client_name,' ',1),
      'scheduled_at',s.scheduled_at,
      'practitioner_name',coalesce(nullif(p.full_name,''),'Profissional responsável'),
      'waiting',s.status='scheduled'
    )
    else jsonb_build_object('ok',false,'reason','invalid')
  end
  from (select * from public.sessions where id=p_session_id and guest_token=p_token) s
  left join public.profiles p on p.id=s.created_by
  left join public.professional_review_links review on review.owner_id=s.created_by and p.active
  right join (select 1) x on true;
$function$
;
revoke execute on function public.get_guest_session(uuid,text) from public,anon,authenticated;
grant execute on function public.get_guest_session(uuid,text) to service_role;
