CREATE OR REPLACE FUNCTION public.get_guest_session(p_session_id uuid, p_token text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when s.id is null or p.active is distinct from true or p.role not in ('admin','tarologist') then jsonb_build_object('ok',false,'reason','invalid')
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
