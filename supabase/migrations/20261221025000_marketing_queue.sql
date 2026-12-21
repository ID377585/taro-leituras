begin;
-- Expose only the presence of the current professional's configuration.
create or replace function public.my_publishing_channels()
returns text[] language sql stable security definer set search_path=''
as $$
  select coalesce(array_agg(n.name),array[]::text[])
  from public.integration_settings s
  join public.profiles p on p.id=auth.uid() and p.active and p.role in ('admin','tarologist')
  cross join (values ('facebook','page_id'),('instagram','ig_user_id')) n(name,field)
  where s.key='meta:'||p.id::text and nullif(trim(s.value->>'page_token'),'') is not null
  and nullif(trim(s.value->>n.field),'') is not null
$$;
revoke all on function public.my_publishing_channels() from public, anon;
grant execute on function public.my_publishing_channels() to authenticated;

-- Separate indexes cover overlapping multi-channel posts too.
create unique index scheduled_posts_facebook_slot on public.scheduled_posts
(created_by,date_trunc('minute',scheduled_at at time zone 'UTC'))
where status in ('scheduled','publishing') and 'facebook'=any(networks);
create unique index scheduled_posts_instagram_slot on public.scheduled_posts
(created_by,date_trunc('minute',scheduled_at at time zone 'UTC'))
where status in ('scheduled','publishing') and 'instagram'=any(networks);
commit;
