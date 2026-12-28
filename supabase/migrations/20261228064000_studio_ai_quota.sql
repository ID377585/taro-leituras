begin;
-- Access granted per professional by an operator. No prompts, tokens or responses are stored.
create table public.studio_ai_quota (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  daily_limit smallint not null default 0 check (daily_limit between 0 and 30),
  used_on date,
  used smallint not null default 0 check (used>=0)
);
alter table public.studio_ai_quota enable row level security;
revoke all on public.studio_ai_quota from public,anon,authenticated;

create function public.studio_ai_budget(consume boolean default false) returns integer
language plpgsql security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  today date:=(now() at time zone 'America/Sao_Paulo')::date;
  left_today int;
begin
  if who is null or not exists(select 1 from public.profiles where id=who and active and role in ('admin','tarologist')) then
    return -1;
  end if;
  if consume then
    update public.studio_ai_quota set used_on=today, used=case when used_on=today then used+1 else 1 end
      where owner_id=who and daily_limit>0 and (used_on is distinct from today or used<daily_limit)
      returning daily_limit-used into left_today;
    if found then return left_today; end if;
    return -1;
  end if;
  select greatest(0,daily_limit-case when used_on=today then used else 0 end) into left_today
    from public.studio_ai_quota where owner_id=who and daily_limit>0;
  return coalesce(left_today,-1);
end $$;
revoke all on function public.studio_ai_budget(boolean) from public,anon;
grant execute on function public.studio_ai_budget(boolean) to authenticated;
commit;
