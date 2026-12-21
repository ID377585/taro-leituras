begin;
create table public.helena_channels(
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 brand text unique not null, mc_user text not null, fb text not null, ig text not null, tt text not null,
 metricool_token text, syncing boolean not null default false, last_sync timestamptz, sync_error boolean not null default false,
 endpoint text not null check(endpoint ~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/helena-channels$'), sync_key uuid not null default gen_random_uuid()
);
create table public.helena_dispatch(
 owner_id uuid references public.helena_channels on delete cascade, slot date not null,
 state text not null default 'checking', remote_id text, primary key(owner_id,slot)
);
alter table public.helena_channels enable row level security;
alter table public.helena_dispatch enable row level security;
revoke all on public.helena_channels,public.helena_dispatch from public,anon,authenticated;
grant all on public.helena_channels,public.helena_dispatch to service_role;
create function public.helena_refresh_channels() returns void language plpgsql security definer set search_path='' as $$
begin
 perform net.http_post(url:=c.endpoint,
  headers:=jsonb_build_object('Content-Type','application/json','x-helena-sync',c.sync_key),
  body:=jsonb_build_object('action','cron','owner',c.owner_id),timeout_milliseconds:=45000)
 from public.helena_channels c join public.profiles p on p.id=c.owner_id
 where c.syncing and c.metricool_token is not null and p.active and p.role in ('admin','tarologist');
end $$;
revoke all on function public.helena_refresh_channels() from public,anon,authenticated;
select cron.schedule('helena-channels-sync','7 * * * *','select public.helena_refresh_channels()');
-- Serialize date reservations in both queues. Existing publications stay unchanged.
create function public.helena_claim_day() returns trigger language plpgsql security definer set search_path='' as $$
declare who uuid; target date; editing uuid;
begin
 if tg_table_name='scheduled_posts' then
   if new.status <> 'scheduled' then return new; end if;
   who:=new.created_by; target:=(new.scheduled_at at time zone 'America/Sao_Paulo')::date;
   editing:=new.id;
 else
   who:=new.owner_id; target:=new.slot;
 end if;
 if not exists(select from public.helena_channels where owner_id=who) then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended(who::text||target::text,0));
 if exists(select from public.helena_dispatch where owner_id=who and slot=target)
 or exists(select from public.scheduled_posts where created_by=who and id is distinct from editing
    and (scheduled_at at time zone 'America/Sao_Paulo')::date=target and status in ('scheduled','publishing','published','partial'))
 or exists(select from public.helena_external_calendar c cross join lateral jsonb_array_elements(c.snapshot->'events') e
    where c.owner_id=who and ((e->>'when')::timestamptz at time zone 'America/Sao_Paulo')::date=target)
 then raise exception 'Dia já reservado'; end if;
 return new;
end $$;
revoke all on function public.helena_claim_day() from public,anon,authenticated;
create trigger helena_internal_day before insert or update of scheduled_at on public.scheduled_posts
for each row execute function public.helena_claim_day();
create trigger helena_external_day before insert on public.helena_dispatch
for each row execute function public.helena_claim_day();
commit;
