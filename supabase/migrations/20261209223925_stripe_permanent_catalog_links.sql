create table public.stripe_catalog_prices (
 environment text not null check(environment in ('live','sandbox')),
 plan_id uuid not null references public.plans(id),
 amount_cents integer not null check(amount_cents between 100 and 99999999),
 product_id text not null check(product_id ~ '^prod_taro_leituras_(mensal|trimestral|anual)$'),
 price_id text not null check(price_id ~ '^price_[A-Za-z0-9]+$'),
 created_at timestamptz not null default now(),
 primary key(environment,plan_id,amount_cents),
 unique(environment,price_id)
);
alter table public.stripe_catalog_prices enable row level security;
revoke all on public.stripe_catalog_prices from public,anon,authenticated;
grant select,insert on public.stripe_catalog_prices to service_role;

insert into public.stripe_catalog_prices(environment,plan_id,amount_cents,product_id,price_id)
select v.env,p.id,v.cents,v.product,v.price from (values
 ('live',1,12000,'prod_taro_leituras_mensal','price_1UktUkFU4BSKWwYf1UaFiYKB'),
 ('live',3,27400,'prod_taro_leituras_trimestral','price_1UktUrFU4BSKWwYfptltdPYl'),
 ('live',12,120000,'prod_taro_leituras_anual','price_1UktUtFU4BSKWwYfhBJ5ESG7'),
 ('sandbox',1,12000,'prod_taro_leituras_mensal','price_1UktV1FM73GbDqM6unmRm3hV'),
 ('sandbox',3,27400,'prod_taro_leituras_trimestral','price_1UktV3FM73GbDqM6duwYAu7c'),
 ('sandbox',12,120000,'prod_taro_leituras_anual','price_1UktV5FM73GbDqM60GtjOGt4')
) v(env,months,cents,product,price) join public.plans p on p.period_months=v.months and p.price_cents=v.cents;
do $$ begin if (select count(*) from public.stripe_catalog_prices)<>6 then raise exception 'Catalog mismatch';end if;end $$;

create table public.stripe_catalog_sync_locks (
 plan_id uuid primary key references public.plans(id),
 token uuid not null,
 locked_at timestamptz not null default now()
);
alter table public.stripe_catalog_sync_locks enable row level security;
revoke all on public.stripe_catalog_sync_locks from public,anon,authenticated;
grant select,insert,update,delete on public.stripe_catalog_sync_locks to service_role;

create function public.stripe_catalog_claim(p_plan uuid,p_expected_amount integer,p_token uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare found_id uuid;
begin
 perform 1 from public.plans where id=p_plan and price_cents=p_expected_amount for update;
 if not found then return false;end if;
 insert into public.stripe_catalog_sync_locks(plan_id,token) values(p_plan,p_token)
 on conflict(plan_id) do update set token=excluded.token,locked_at=now()
 where stripe_catalog_sync_locks.locked_at<now()-interval '10 minutes'
 returning plan_id into found_id;
 return found_id is not null;
end $$;

create function public.stripe_catalog_commit(p_plan uuid,p_expected_amount integer,p_token uuid,p_amount integer,p_description text,p_active boolean,p_live_price text,p_sandbox_price text)
returns void language plpgsql security invoker set search_path='' as $$
declare p public.plans; l text; s text;
begin
 select * into p from public.plans where id=p_plan for update;
 if not found or p.price_cents<>p_expected_amount or not exists(select 1 from public.stripe_catalog_sync_locks where plan_id=p_plan and token=p_token) then raise exception 'catalog edit conflict';end if;
 select product_id into l from public.stripe_catalog_prices where environment='live' and plan_id=p_plan and amount_cents=p.price_cents;
 select product_id into s from public.stripe_catalog_prices where environment='sandbox' and plan_id=p_plan and amount_cents=p.price_cents;
 if l is null or s is null then raise exception 'catalog not mapped';end if;
 insert into public.stripe_catalog_prices(environment,plan_id,amount_cents,product_id,price_id)
 values('live',p_plan,p_amount,l,p_live_price),('sandbox',p_plan,p_amount,s,p_sandbox_price)
 on conflict(environment,plan_id,amount_cents) do nothing;
 if not exists(select 1 from public.stripe_catalog_prices where environment='live' and plan_id=p_plan and amount_cents=p_amount and price_id=p_live_price) or not exists(select 1 from public.stripe_catalog_prices where environment='sandbox' and plan_id=p_plan and amount_cents=p_amount and price_id=p_sandbox_price) then raise exception 'catalog price conflict';end if;
 update public.plans set price_cents=p_amount,description=p_description,active=p_active where id=p_plan;
 delete from public.stripe_catalog_sync_locks where plan_id=p_plan and token=p_token;
end $$;
revoke all on function public.stripe_catalog_claim(uuid,integer,uuid),public.stripe_catalog_commit(uuid,integer,uuid,integer,text,boolean,text,text) from public,anon,authenticated;
grant execute on function public.stripe_catalog_claim(uuid,integer,uuid),public.stripe_catalog_commit(uuid,integer,uuid,integer,text,boolean,text,text) to service_role;
revoke insert,update,delete on public.plans from anon,authenticated;
;
