alter table public.stripe_plan_orders add column refunded_cents integer not null default 0 check(refunded_cents>=0), add column risk_hold boolean not null default false, add column risk_review boolean not null default false;
alter table public.stripe_sandbox_orders add column refunded_cents integer not null default 0 check(refunded_cents>=0), add column risk_hold boolean not null default false, add column risk_review boolean not null default false;
create table public.stripe_risk_events (
 environment text not null check(environment in ('live','sandbox')),
 event_id text not null check(event_id ~ '^evt_'),
 order_id uuid not null,
 object_id text not null,
 kind text not null check(kind in ('refund','dispute')),
 status text not null,
 amount_cents integer not null check(amount_cents>=0),
 event_created bigint not null check(event_created>0),
 received_at timestamptz not null default now(),
 primary key(environment,event_id)
);
alter table public.stripe_risk_events enable row level security;
revoke all on public.stripe_risk_events from public,anon,authenticated;
grant select,insert on public.stripe_risk_events to service_role;
create index stripe_risk_events_order on public.stripe_risk_events(environment,order_id,kind,object_id,event_created desc);
create function public.apply_stripe_plan_risk(p_order uuid,p_session text,p_amount integer,p_event text,p_object text,p_kind text,p_status text,p_risk_amount integer,p_created bigint) returns void
language plpgsql security invoker set search_path='' as $$
declare o public.stripe_plan_orders; refunded bigint; held boolean; inserted integer;
begin
 select * into o from public.stripe_plan_orders where id=p_order for update;
 if not found or p_session is null or p_session !~ '^cs_live_' or p_amount is distinct from o.amount_cents or (o.stripe_session_id is not null and o.stripe_session_id<>p_session) then raise exception 'risk checkout mismatch';end if;
 if p_risk_amount is null or p_risk_amount<0 or p_risk_amount>o.amount_cents or p_created is null or p_created<=0 or p_event is null or p_event !~ '^evt_' or p_object is null or p_status is null or p_kind is null or not ((p_kind='refund' and p_object ~ '^re_' and p_status in ('pending','requires_action','succeeded','failed','canceled')) or (p_kind='dispute' and p_object ~ '^dp_' and p_status in ('warning_needs_response','warning_under_review','warning_closed','needs_response','under_review','won','lost','prevented'))) then raise exception 'invalid risk event';end if;
 insert into public.stripe_risk_events(environment,event_id,order_id,object_id,kind,status,amount_cents,event_created)
 values('live',p_event,p_order,p_object,p_kind,p_status,p_risk_amount,p_created) on conflict(environment,event_id) do nothing;
 get diagnostics inserted=row_count;
 if inserted=0 then return;end if;
 with latest as (
 select distinct on(kind,object_id) kind,status,amount_cents from public.stripe_risk_events
 where environment='live' and order_id=p_order
 order by kind,object_id,event_created desc,case when status in ('succeeded','failed','canceled','won','lost','warning_closed','prevented') then 1 else 0 end desc,event_id desc
 )
 select coalesce(sum(amount_cents) filter(where kind='refund' and status='succeeded'),0),
 coalesce(bool_or(kind='dispute' and status in ('needs_response','under_review','lost','warning_needs_response','warning_under_review')),false)
 into refunded,held from latest;
 update public.stripe_plan_orders set stripe_session_id=p_session,refunded_cents=least(refunded,o.amount_cents)::integer,risk_hold=held or refunded>=o.amount_cents,risk_review=true where id=p_order;
 if (held or refunded>=o.amount_cents) and o.subscription_id is not null then update public.subscriptions set status='canceled' where id=o.subscription_id and profile_id=o.profile_id and status='active';end if;
end $$;
revoke all on function public.apply_stripe_plan_risk(uuid,text,integer,text,text,text,text,integer,bigint) from public,anon,authenticated;
grant execute on function public.apply_stripe_plan_risk(uuid,text,integer,text,text,text,text,integer,bigint) to service_role;
create function public.apply_stripe_sandbox_risk(p_order uuid,p_session text,p_amount integer,p_event text,p_object text,p_kind text,p_status text,p_risk_amount integer,p_created bigint) returns void
language plpgsql security invoker set search_path='' as $$
declare o public.stripe_sandbox_orders; refunded bigint; held boolean; inserted integer;
begin
 select * into o from public.stripe_sandbox_orders where id=p_order for update;
 if not found or p_session is null or p_session !~ '^cs_test_' or p_amount is distinct from o.amount_cents or (o.stripe_session_id is not null and o.stripe_session_id<>p_session) then raise exception 'risk checkout mismatch';end if;
 if p_risk_amount is null or p_risk_amount<0 or p_risk_amount>o.amount_cents or p_created is null or p_created<=0 or p_event is null or p_event !~ '^evt_' or p_object is null or p_status is null or p_kind is null or not ((p_kind='refund' and p_object ~ '^re_' and p_status in ('pending','requires_action','succeeded','failed','canceled')) or (p_kind='dispute' and p_object ~ '^dp_' and p_status in ('warning_needs_response','warning_under_review','warning_closed','needs_response','under_review','won','lost','prevented'))) then raise exception 'invalid risk event';end if;
 insert into public.stripe_risk_events(environment,event_id,order_id,object_id,kind,status,amount_cents,event_created)
 values('sandbox',p_event,p_order,p_object,p_kind,p_status,p_risk_amount,p_created) on conflict(environment,event_id) do nothing;
 get diagnostics inserted=row_count;
 if inserted=0 then return;end if;
 with latest as (
 select distinct on(kind,object_id) kind,status,amount_cents from public.stripe_risk_events
 where environment='sandbox' and order_id=p_order
 order by kind,object_id,event_created desc,case when status in ('succeeded','failed','canceled','won','lost','warning_closed','prevented') then 1 else 0 end desc,event_id desc
 )
 select coalesce(sum(amount_cents) filter(where kind='refund' and status='succeeded'),0),
 coalesce(bool_or(kind='dispute' and status in ('needs_response','under_review','lost','warning_needs_response','warning_under_review')),false)
 into refunded,held from latest;
 update public.stripe_sandbox_orders set stripe_session_id=p_session,refunded_cents=least(refunded,o.amount_cents)::integer,risk_hold=held or refunded>=o.amount_cents,risk_review=true where id=p_order;
 
end $$;
revoke all on function public.apply_stripe_sandbox_risk(uuid,text,integer,text,text,text,text,integer,bigint) from public,anon,authenticated;
grant execute on function public.apply_stripe_sandbox_risk(uuid,text,integer,text,text,text,text,integer,bigint) to service_role;
create function public.stripe_order_hold_after_activation() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.risk_hold and new.subscription_id is not null then
 update public.subscriptions set status='canceled' where id=new.subscription_id and profile_id=new.profile_id and status='active';
 end if;
 return new;
end $$;
revoke all on function public.stripe_order_hold_after_activation() from public,anon,authenticated;
create trigger stripe_order_hold_after_activation after update of subscription_id on public.stripe_plan_orders for each row execute function public.stripe_order_hold_after_activation();
