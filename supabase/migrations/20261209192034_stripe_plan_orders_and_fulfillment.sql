create table public.stripe_plan_orders(
 id uuid primary key default gen_random_uuid(),
 profile_id uuid not null references public.profiles(id),
 plan_id uuid not null references public.plans(id),
 amount_cents integer not null check(amount_cents>0),
 period_months integer not null check(period_months between 1 and 120),
 plan_name text not null,
 state text not null default 'pending' check(state in ('pending','paid','expired','failed')),
 stripe_session_id text unique,
 subscription_id uuid unique references public.subscriptions(id),
 created_at timestamptz not null default now(),
 paid_at timestamptz
);
alter table public.stripe_plan_orders enable row level security;
revoke all on public.stripe_plan_orders from public,anon,authenticated;
grant select,insert,update on public.stripe_plan_orders to service_role;
create unique index stripe_plan_one_pending on public.stripe_plan_orders(profile_id) where state='pending';
create function public.reserve_stripe_plan_order(p_profile uuid,p_plan uuid) returns public.stripe_plan_orders
language plpgsql security invoker set search_path='' as $$
declare o public.stripe_plan_orders; p public.plans;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_profile::text,2194));
 if not exists(select 1 from public.profiles where id=p_profile and active and role='tarologist') then raise exception 'professional required';end if;
 select * into o from public.stripe_plan_orders where profile_id=p_profile and state='pending';
 if found then if o.plan_id<>p_plan then raise exception 'existing checkout';end if;return o;end if;
 if exists(select 1 from public.subscriptions where profile_id=p_profile and (status='pending' or (status='active' and (current_period_end is null or current_period_end>now())))) then raise exception 'existing subscription';end if;
 select * into p from public.plans where id=p_plan and active and price_cents>0 and period_months between 1 and 120;
 if not found then raise exception 'invalid plan';end if;
 insert into public.stripe_plan_orders(profile_id,plan_id,amount_cents,period_months,plan_name) values(p_profile,p.id,p.price_cents,p.period_months,p.name) returning * into o;
 return o;
end $$;
create function public.apply_stripe_plan_result(p_order uuid,p_session text,p_amount integer,p_currency text,p_state text) returns uuid
language plpgsql security invoker set search_path='' as $$
declare o public.stripe_plan_orders; sid uuid; start_at timestamptz;
begin
 select * into o from public.stripe_plan_orders where id=p_order for update;
 if not found or p_session is null or p_session !~ '^cs_live_' or p_amount is distinct from o.amount_cents or p_currency is distinct from 'brl' or (o.stripe_session_id is not null and o.stripe_session_id<>p_session) then raise exception 'checkout mismatch';end if;
 if o.state='paid' then return o.subscription_id;end if;
 if p_state not in ('pending','paid','expired','failed') then raise exception 'invalid state';end if;
 if p_state='paid' then
  perform pg_advisory_xact_lock(hashtextextended(o.profile_id::text,2194));
  if not exists(select 1 from public.profiles where id=o.profile_id and active and role='tarologist') then raise exception 'professional inactive';end if;
  select greatest(now(),coalesce(max(current_period_end),now())) into start_at from public.subscriptions where profile_id=o.profile_id and status='active';
  insert into public.subscriptions(profile_id,plan_id,status,started_at,current_period_end) values(o.profile_id,o.plan_id,'active',now(),start_at+make_interval(months=>o.period_months)) returning id into sid;
  update public.stripe_plan_orders set state='paid',stripe_session_id=p_session,subscription_id=sid,paid_at=now() where id=o.id;
  return sid;
 end if;
 update public.stripe_plan_orders set stripe_session_id=p_session,state=case when state='pending' then p_state else state end where id=o.id;
 return null;
end $$;
revoke all on function public.reserve_stripe_plan_order(uuid,uuid), public.apply_stripe_plan_result(uuid,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.reserve_stripe_plan_order(uuid,uuid), public.apply_stripe_plan_result(uuid,text,integer,text,text) to service_role;
