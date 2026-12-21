begin;
create table public.helena_plans (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  enabled boolean not null default false,
  theme text not null check(theme in ('area_love','area_spiritual','area_career')),
  channel text not null check(channel in ('','facebook','instagram','tiktok')),
  local_hour time not null default '12:00',
  timezone text not null default 'America/Sao_Paulo' check(timezone in ('America/Sao_Paulo','America/Manaus','America/Rio_Branco','America/Noronha','UTC')),
  next_week date[] not null default '{}'
);
alter table public.helena_plans enable row level security;
revoke all on public.helena_plans from public,anon,authenticated;
grant select,insert(owner_id,enabled,theme,channel,local_hour,timezone),update(owner_id,enabled,theme,channel,local_hour,timezone) on public.helena_plans to authenticated;
create policy helena_plan_owner on public.helena_plans for all to authenticated
using (owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role in ('admin','tarologist')))
with check (owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role in ('admin','tarologist')));

-- No content or credentials enter the delivery queue during planning.
create function public.refresh_helena_week() returns void language sql security definer set search_path='' as $$
  update public.helena_plans h set next_week=array(
    select (now() at time zone h.timezone)::date+i from generate_series(1,7) i
    where not exists(select 1 from public.scheduled_posts s where s.created_by=h.owner_id
      and (s.scheduled_at at time zone h.timezone)::date=(now() at time zone h.timezone)::date+i
      and s.status in ('scheduled','publishing','published','partial')
      and (h.channel='' or h.channel=any(s.networks))) order by i
  ) where h.enabled and exists(select 1 from public.profiles p where p.id=h.owner_id and p.active and p.role in ('admin','tarologist'));
$$;
revoke all on function public.refresh_helena_week() from public,anon,authenticated;
select cron.schedule('helena-week','17 * * * *','select public.refresh_helena_week()');

-- Attribution follows the booking's actual slot and never a practitioner in a URL.
alter table public.consultation_bookings add column marketing_source text
  check(marketing_source in ('facebook','instagram','tiktok')),
  add column marketing_content text check(marketing_content ~ '^[a-z0-9-]{1,100}$');
create function public.my_helena_results() returns table(source text,content text,requests bigint,paid bigint,gross_cents bigint)
language sql stable security definer set search_path='' as $$
  select b.marketing_source,b.marketing_content,count(*),
    count(*) filter(where b.payment_status='paid'),
    coalesce(sum(b.amount_cents) filter(where b.payment_status='paid' and upper(s.currency)='BRL'),0)::bigint
  from public.consultation_bookings b join public.consultation_slots s on s.id=b.slot_id
    join public.profiles p on p.id=s.practitioner_id
  where p.id=auth.uid() and p.active and p.role in ('tarologist','admin')
    and b.created_at>=now()-interval '30 days'
  group by 1,2 order by 3 desc
$$;
revoke all on function public.my_helena_results() from public,anon;
grant execute on function public.my_helena_results() to authenticated;

-- Shared per-professional quota across tabs. Only the server may consume it.
create table public.helena_usage(
  owner_id uuid not null references public.profiles(id) on delete cascade,
  usage_day date not null default current_date,
  purpose text not null check(purpose in ('copy','schedule')),
  calls int not null default 1,
  primary key(owner_id,usage_day,purpose)
);
alter table public.helena_usage enable row level security;
revoke all on public.helena_usage from public,anon,authenticated;
create function public.helena_allow(practitioner uuid,operation text) returns boolean
language sql security definer set search_path='' as $$
  with allowed as (
    insert into public.helena_usage as u(owner_id,purpose) values(practitioner,operation)
    on conflict(owner_id,usage_day,purpose) do update set calls=u.calls+1
      where u.calls<case when operation='copy' then 10 else 60 end
    returning 1
  ) select exists(select from allowed)
$$;
revoke all on function public.helena_allow(uuid,text) from public,anon,authenticated;
grant execute on function public.helena_allow(uuid,text) to service_role;
commit;
