create table public.stripe_payment_control (
 singleton boolean primary key default true check(singleton),
 paused boolean not null default true,
 updated_at timestamptz not null default now()
);
insert into public.stripe_payment_control(singleton,paused) values(true,true);
alter table public.stripe_payment_control enable row level security;
revoke all on public.stripe_payment_control from public,anon,authenticated;
grant select,update on public.stripe_payment_control to service_role;

CREATE OR REPLACE FUNCTION public.reserve_stripe_plan_order(p_profile uuid, p_plan uuid)
 RETURNS stripe_plan_orders
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare o public.stripe_plan_orders; p public.plans;
begin
 if not exists(select 1 from public.stripe_payment_control where singleton and not paused) then raise exception 'online payments paused';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_profile::text,2194));
 if not exists(select 1 from public.profiles where id=p_profile and active and role='tarologist') then raise exception 'professional required';end if;
 select * into o from public.stripe_plan_orders where profile_id=p_profile and state='pending';
 if found then if o.plan_id<>p_plan then raise exception 'existing checkout';end if;return o;end if;
 if exists(select 1 from public.subscriptions where profile_id=p_profile and (status='pending' or (status='active' and (current_period_end is null or current_period_end>now())))) then raise exception 'existing subscription';end if;
 select * into p from public.plans where id=p_plan and active and price_cents>0 and period_months between 1 and 120;
 if not found then raise exception 'invalid plan';end if;
 insert into public.stripe_plan_orders(profile_id,plan_id,amount_cents,period_months,plan_name) values(p_profile,p.id,p.price_cents,p.period_months,p.name) returning * into o;
 return o;
end $function$;

create function public.stripe_finance_health() returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
 'paused',coalesce((select paused from public.stripe_payment_control where singleton),true),
 'updated_at',(select updated_at from public.stripe_payment_control where singleton),
 'pending',count(*) filter(where o.state='pending'),
 'stale_pending',count(*) filter(where o.state='pending' and o.created_at<now()-interval '24 hours'),
 'paid',count(*) filter(where o.state='paid'),
 'risk_hold',count(*) filter(where o.risk_hold),
 'risk_review',count(*) filter(where o.risk_review),
 'inconsistent',count(*) filter(where o.state='paid' and (s.id is null or (o.risk_hold and s.status='active'))),
 'restoration_review',count(*) filter(where not o.risk_hold and s.status='risk_suspended')
 ) from public.stripe_plan_orders o left join public.subscriptions s on s.id=o.subscription_id;
$$;
revoke all on function public.stripe_finance_health() from public,anon,authenticated;
grant execute on function public.stripe_finance_health() to service_role;
;

