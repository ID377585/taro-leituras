-- Only the authenticated Edge handler can submit verified identities.
create function public.helena_link_verified(actor uuid, provider text, account jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  page text := account->>'fb';
  handle text := lower(account->>'ig');
  prior jsonb;
begin
  if not exists(select from public.profiles where id=actor and active and role in ('admin','tarologist'))
    or coalesce(page,'') !~ '^[0-9]{1,30}$' or coalesce(handle,'') !~ '^[a-z0-9_.]{1,30}$'
    or nullif(account->>'secret','') is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('helena-enroll',0));
  select value into prior from public.integration_settings where key='meta:'||actor::text;
  if (nullif(prior->>'page_id','') is not null and prior->>'page_id'<>page)
    or (nullif(prior->>'ig_username','') is not null and lower(prior->>'ig_username')<>handle)
    or exists(select from public.helena_channels where owner_id=actor and (fb<>page or lower(ig)<>handle))
    or exists(select from public.helena_channels where owner_id<>actor and
      (fb=page or lower(ig)=handle or (provider='metricool' and lower(tt)=lower(account->>'tt'))))
    or exists(select from public.integration_settings where key like 'meta:%' and key<>'meta:'||actor::text
      and (value->>'page_id'=page or lower(value->>'ig_username')=handle or value->>'ig_user_id'=account->>'ig_id'))
  then return false; end if;
  if provider='meta' then
    if coalesce(account->>'ig_id','') !~ '^[0-9]{1,30}$'
      or (nullif(prior->>'ig_user_id','') is not null and prior->>'ig_user_id'<>account->>'ig_id')
    then return false; end if;
    insert into public.integration_settings(key,value,updated_at)
      values('meta:'||actor::text,jsonb_build_object('page_id',page,'ig_user_id',account->>'ig_id',
        'ig_username',handle,'page_token',account->>'secret'),now())
      on conflict(key) do update set value=excluded.value,updated_at=excluded.updated_at;
  elsif provider='metricool' then
    if coalesce(account->>'brand','') !~ '^[0-9]{1,20}$' or coalesce(account->>'mc_user','') !~ '^[0-9]{1,20}$'
      or coalesce(account->>'tt','') !~ '^[A-Za-z0-9_.]{1,30}$' then return false; end if;
    insert into public.helena_channels(owner_id,brand,mc_user,fb,ig,tt,endpoint,metricool_token,syncing)
      values(actor,account->>'brand',account->>'mc_user',page,handle,account->>'tt',account->>'endpoint',account->>'secret',false)
      on conflict do nothing;
    if not found then return false; end if;
  else return false; end if;
  return true;
end $$;
revoke all on function public.helena_link_verified(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.helena_link_verified(uuid,text,jsonb) to service_role;
