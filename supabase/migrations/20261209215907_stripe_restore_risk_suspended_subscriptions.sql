-- Distinguish a risk hold from a voluntary/administrative cancellation.
alter table public.subscriptions drop constraint subscriptions_status_check;
alter table public.subscriptions add constraint subscriptions_status_check check (status in ('pending','active','canceled','expired','risk_suspended'));

CREATE OR REPLACE FUNCTION public.apply_stripe_plan_risk(p_order uuid, p_session text, p_amount integer, p_event text, p_object text, p_kind text, p_status text, p_risk_amount integer, p_created bigint)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare o public.stripe_plan_orders; refunded bigint; held boolean; inserted integer;
begin
 select * into o from public.stripe_plan_orders where id=p_order for update;
 if not found or p_session is null or p_session !~ '^cs_live_' or p_amount is distinct from o.amount_cents or (o.stripe_session_id is not null and o.stripe_session_id<>p_session) then raise exception 'risk checkout mismatch';end if;
 if p_risk_amount is null or p_risk_amount<0 or p_risk_amount>o.amount_cents or p_created is null or p_created<=0 or p_event is null or p_event !~ '^evt_' or p_object is null or p_status is null or p_kind is null or not ((p_kind='refund' and p_object ~ '^re_' and p_status in ('pending','requires_action','succeeded','failed','canceled')) or (p_kind='dispute' and p_object ~ '^(du|dp)_[A-Za-z0-9]+$' and p_status in ('warning_needs_response','warning_under_review','warning_closed','needs_response','under_review','won','lost','prevented'))) then raise exception 'invalid risk event';end if;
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

end $function$;

create or replace function public.stripe_order_hold_after_activation() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.subscription_id is null then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.profile_id::text,2194));
 if new.risk_hold then
  update public.subscriptions set status='risk_suspended'
  where id=new.subscription_id and profile_id=new.profile_id and status='active';
 elsif old.risk_hold and not new.risk_hold then
  update public.subscriptions s set status='active'
  where s.id=new.subscription_id and s.profile_id=new.profile_id
    and s.status='risk_suspended' and s.current_period_end>now()
    and exists(select 1 from public.profiles p where p.id=s.profile_id and p.active and p.role='tarologist')
    and not exists(select 1 from public.subscriptions other where other.profile_id=s.profile_id and other.id<>s.id
       and (other.status='pending' or (other.status='active' and (other.current_period_end is null or other.current_period_end>now())) or other.created_at>s.created_at));
 end if;
 return new;
end $$;
revoke all on function public.stripe_order_hold_after_activation() from public,anon,authenticated;
drop trigger stripe_order_hold_after_activation on public.stripe_plan_orders;
create trigger stripe_order_hold_after_activation after update of subscription_id,risk_hold on public.stripe_plan_orders
for each row execute function public.stripe_order_hold_after_activation();
;

