begin;
-- Optional allowances. NULL preserves existing access, zero disables that resource.
create table public.studio_plan_limits (
  plan_id uuid primary key references public.plans(id) on delete cascade,
  ai integer check(ai between 0 and 930),
  voice integer check(voice between 0 and 10000),
  storage_mb integer check(storage_mb between 0 and 102400),
  changed_at timestamptz default now() not null,
  changed_by uuid references public.profiles(id) on delete set null
);
create table public.studio_usage (
  owner_id uuid references public.profiles(id) on delete cascade,
  period date not null,
  ai integer not null default 0 check(ai>=0),
  voice integer not null default 0 check(voice>=0),
  primary key(owner_id,period)
);
alter table public.studio_plan_limits enable row level security;
alter table public.studio_usage enable row level security;
revoke all on public.studio_plan_limits,public.studio_usage from public,anon,authenticated;
insert into public.studio_usage(owner_id,period,ai)
select owner_id,date_trunc('month',used_on)::date,used from public.studio_ai_quota
where used_on is not null and used>0;

create function public.studio_current_plan() returns uuid language sql stable security definer set search_path='' as $$
 select plan_id from public.subscriptions where profile_id=auth.uid() and status='active'
 and (current_period_end is null or current_period_end>now()) and (started_at is null or started_at<=now())
 order by started_at desc nulls last,created_at desc,id limit 1
$$;
revoke all on function public.studio_current_plan() from public,anon,authenticated;

create function public.studio_space() returns bigint language sql stable security definer set search_path='' as $$
 select coalesce(sum((metadata->>'size')::bigint),0)::bigint from storage.objects
 where bucket_id='studio-assets' and split_part(name,'/',1)=auth.uid()::text
$$;
revoke all on function public.studio_space() from public,anon,authenticated;
create function public.studio_upload_fits(bytes bigint) returns boolean language plpgsql security definer set search_path='' as $$
declare mb int;
begin
 if auth.uid() is null then return false;end if;
 select storage_mb into mb from public.studio_plan_limits where plan_id=public.studio_current_plan();
 if mb is null then return true; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,45));
 return mb>0 and public.studio_space()+greatest(1,coalesce(bytes,0))<=mb::bigint*1048576;
end $$;
revoke all on function public.studio_upload_fits(bigint) from public,anon;
grant execute on function public.studio_upload_fits(bigint) to authenticated;
create policy studio_plan_storage on storage.objects as restrictive for insert to authenticated
with check(case when bucket_id='studio-assets' then public.studio_upload_fits((metadata->>'size')::bigint) else true end);

create table public.studio_daily_usage(
 owner_id uuid primary key references public.profiles(id) on delete cascade, used_on date not null, attempts int not null check(attempts>0)
);
alter table public.studio_daily_usage enable row level security;
revoke all on public.studio_daily_usage from public,anon,authenticated;
create function public.studio_meter(resource text default 'summary') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 who uuid:=auth.uid(); today date:=(now() at time zone 'America/Sao_Paulo')::date;
 m date:=date_trunc('month',today)::date;
 plan uuid; lim public.studio_plan_limits; used_ai int; used_voice int; daily int; day_used int; remaining int; ok boolean:=true; is_admin boolean;
begin
 select role='admin' into is_admin from public.profiles where id=who and active and role in ('tarologist','admin');
 if is_admin is null or resource is null or resource not in ('summary','voice','ai') then raise insufficient_privilege;end if;
 if resource<>'summary' then perform pg_advisory_xact_lock(hashtextextended(who::text,44));end if;
 plan:=public.studio_current_plan();
 select * into lim from public.studio_plan_limits where plan_id=plan;
 select daily_limit,case when used_on=today then used else 0 end into daily,day_used from public.studio_ai_quota where owner_id=who;
 -- An explicit individual suspension (zero) takes precedence over a plan.
 daily:=coalesce(daily,case when lim.ai>0 then 10 else 0 end);
 day_used:=greatest(coalesce(day_used,0),(select attempts from public.studio_daily_usage where owner_id=who and used_on=today));
 select ai,voice into used_ai,used_voice from public.studio_usage where period=m and owner_id=who;
 used_ai:=coalesce(used_ai,0);used_voice:=coalesce(used_voice,0);
 remaining:=case
   when daily=0 then -1
   when lim.ai is null then greatest(0,daily-day_used)
   else greatest(0,least(daily-day_used,lim.ai-used_ai))
 end;
 if resource='ai' then
   ok:=remaining>0;
   if ok then
    -- Keep daily state distinct from operator grants for subscribers.
    insert into public.studio_daily_usage(owner_id,used_on,attempts) values(who,today,day_used+1)
      on conflict(owner_id) do update set used_on=today,attempts=excluded.attempts;
    update public.studio_ai_quota set used_on=today,used=day_used+1 where owner_id=who;
    used_ai:=used_ai+1; remaining:=remaining-1;
   else remaining:=-1;end if;
 elsif resource='voice' then
   ok:=lim.voice is null or used_voice<lim.voice;
   if ok then used_voice:=used_voice+1;end if;
 end if;
 if resource<>'summary' and ok then
   insert into public.studio_usage(owner_id,period,ai,voice) values(who,m,used_ai,used_voice)
     on conflict(owner_id,period) do update set ai=excluded.ai,voice=excluded.voice;
 end if;
 if resource<>'summary' then return jsonb_build_object('allowed',ok,'remaining',remaining);end if;
 return jsonb_build_object('allowed',ok,'remaining',remaining,'admin',is_admin,'period',m,
 'name',(select name from public.plans where id=plan),'ai',used_ai,'voice',used_voice,
 'ai_limit',lim.ai,'voice_limit',lim.voice,'storage_mb',lim.storage_mb,'bytes',public.studio_space());
end $$;
revoke all on function public.studio_meter(text) from public,anon;
grant execute on function public.studio_meter(text) to authenticated;

create or replace function public.studio_ai_budget(consume boolean default false) returns integer
language sql security definer set search_path='' as $$
 select (public.studio_meter(case when consume then 'ai' else 'summary' end)->>'remaining')::int
$$;
revoke all on function public.studio_ai_budget(boolean) from public,anon;
grant execute on function public.studio_ai_budget(boolean) to authenticated;

create function public.studio_manage_limits(target uuid default null, ai_cap int default null, voice_cap int default null, space_cap int default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and active and role='admin') then raise insufficient_privilege;end if;
 if target is not null then
   insert into public.studio_plan_limits(plan_id,ai,voice,storage_mb,changed_by)
     values(target,ai_cap,voice_cap,space_cap,auth.uid()) on conflict(plan_id)
     do update set ai=ai_cap,voice=voice_cap,storage_mb=space_cap,changed_by=auth.uid(),changed_at=now();
 end if;
 select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'ai',l.ai,'voice',l.voice,'storage_mb',l.storage_mb) order by p.sort,p.name)
 into result from public.plans p left join public.studio_plan_limits l on l.plan_id=p.id;
 return coalesce(result,'[]'::jsonb);
end $$;
revoke all on function public.studio_manage_limits(uuid,int,int,int) from public,anon;
grant execute on function public.studio_manage_limits(uuid,int,int,int) to authenticated;
commit;
