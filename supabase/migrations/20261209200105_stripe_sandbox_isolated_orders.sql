create table public.stripe_sandbox_orders (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id),
 plan_id uuid not null references public.plans(id),
 plan_name text not null,
 amount_cents integer not null check(amount_cents>0),
 period_months integer not null check(period_months between 1 and 120),
 state text not null default 'pending' check(state in ('pending','paid','expired','failed')),
 stripe_session_id text unique check(stripe_session_id is null or stripe_session_id ~ '^cs_test_'),
 created_at timestamptz not null default now(),
 paid_at timestamptz,
 simulated_period_end timestamptz
);
alter table public.stripe_sandbox_orders enable row level security;
revoke all on public.stripe_sandbox_orders from public,anon,authenticated;
grant select,insert,update on public.stripe_sandbox_orders to service_role;
create unique index stripe_sandbox_one_pending on public.stripe_sandbox_orders(owner_id,plan_id) where state='pending';
create function public.reserve_stripe_sandbox_order(p_owner uuid,p_plan uuid) returns public.stripe_sandbox_orders
language plpgsql security invoker set search_path='' as $$
declare o public.stripe_sandbox_orders; p public.plans;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,2195));
 if not exists(select 1 from public.profiles where id=p_owner and active and role='admin') then raise exception 'admin required';end if;
 select * into o from public.stripe_sandbox_orders where owner_id=p_owner and plan_id=p_plan and state='pending';
 if found then return o;end if;
 if (select count(*) from public.stripe_sandbox_orders where owner_id=p_owner and created_at>now()-interval '1 day')>=30 then raise exception 'sandbox daily limit';end if;
 select * into p from public.plans where id=p_plan and active and price_cents>0 and period_months between 1 and 120;
 if not found then raise exception 'invalid plan';end if;
 insert into public.stripe_sandbox_orders(owner_id,plan_id,plan_name,amount_cents,period_months) values(p_owner,p.id,p.name,p.price_cents,p.period_months) returning * into o;
 return o;
end $$;
create function public.apply_stripe_sandbox_result(p_order uuid,p_session text,p_amount integer,p_currency text,p_state text) returns void
language plpgsql security invoker set search_path='' as $$
declare o public.stripe_sandbox_orders;
begin
 select * into o from public.stripe_sandbox_orders where id=p_order for update;
 if not found or p_session is null or p_session !~ '^cs_test_' or p_amount is distinct from o.amount_cents or p_currency is distinct from 'brl' or (o.stripe_session_id is not null and o.stripe_session_id<>p_session) then raise exception 'checkout mismatch';end if;
 if p_state not in ('pending','paid','expired','failed') then raise exception 'invalid state';end if;
 if o.state='paid' then return;end if;
 if p_state='paid' then
  update public.stripe_sandbox_orders set state='paid',stripe_session_id=p_session,paid_at=now(),simulated_period_end=now()+make_interval(months=>o.period_months) where id=o.id;
 else
  update public.stripe_sandbox_orders set stripe_session_id=p_session,state=case when state='pending' then p_state else state end where id=o.id;
 end if;
end $$;
revoke all on function public.reserve_stripe_sandbox_order(uuid,uuid),public.apply_stripe_sandbox_result(uuid,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.reserve_stripe_sandbox_order(uuid,uuid),public.apply_stripe_sandbox_result(uuid,text,integer,text,text) to service_role;
