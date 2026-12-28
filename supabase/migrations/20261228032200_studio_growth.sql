begin;
-- No client identity is collected. A public link is not proof of a sale.
create table public.studio_links(
  token uuid primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check(channel in ('instagram','facebook','tiktok'))
);
create index studio_links_owner on public.studio_links(owner_id);
create table public.studio_visits(
  token uuid references public.studio_links(token) on delete cascade,
  visited date not null,
  total integer not null default 1,
  primary key(token,visited)
);
alter table public.studio_links enable row level security;
alter table public.studio_visits enable row level security;
revoke all on public.studio_links,public.studio_visits from public,anon,authenticated;

create function public.studio_index_links() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.studio_links(token,owner_id,channel)
  select (d->>'id')::uuid,new.owner_id,d->>'network'
  from jsonb_array_elements(new.payload->'campaigns') c
  cross join lateral jsonb_array_elements(case when jsonb_typeof(c->'items')='array' then c->'items' else '[]'::jsonb end) d
  where d->>'id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and d->>'network' in ('instagram','facebook','tiktok')
  on conflict do nothing;
  return new;
end $$;
revoke all on function public.studio_index_links() from public,anon,authenticated;
create trigger studio_index after insert or update of payload on public.studio_workspaces
for each row execute function public.studio_index_links();

create function public.studio_visit(link_id uuid,source text) returns void language sql security definer set search_path='' as $$
  insert into public.studio_visits as v(token,visited)
  select l.token,(now() at time zone 'America/Sao_Paulo')::date
  from public.studio_links l join public.profiles p on p.id=l.owner_id and p.active
  where l.token=link_id and l.channel=source
  on conflict(token,visited) do update set total=v.total+1 where v.total<100000;
$$;
revoke all on function public.studio_visit(uuid,text) from public;
grant execute on function public.studio_visit(uuid,text) to anon,authenticated;

create function public.studio_growth(period_days integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  who uuid:=auth.uid();
  today date:=(now() at time zone 'America/Sao_Paulo')::date;
  since_day date;
  prior_day date;
  result jsonb;
begin
  if who is null or not exists(select 1 from public.profiles p where p.id=who and p.active and p.role in ('admin','tarologist')) then raise insufficient_privilege; end if;
  if period_days is null or period_days not in (0,7,30,90) then raise invalid_parameter_value; end if;
  since_day:=case when period_days=0 then date_trunc('month',today::timestamp)::date else today-period_days+1 end;
  prior_day:=since_day-(today-since_day+1);
  with reservations as (
    select (b.created_at at time zone 'America/Sao_Paulo')::date as dt,
      coalesce(b.marketing_source,'direto') as channel,
      coalesce(substring(b.marketing_content from '^p-([0-9a-f-]{36})-[0-9]{4}-[0-9]{2}-[0-9]{2}$'),b.marketing_content,'') as piece,
      b.payment_status,b.status,b.amount_cents,upper(s.currency)='BRL' as reais
    from public.consultation_bookings b join public.consultation_slots s on s.id=b.slot_id
    where s.practitioner_id=who and b.created_at>=(prior_day::timestamp at time zone 'America/Sao_Paulo')
      and b.created_at<=now()
  ), orders as (
    select channel,piece,count(*) as requests,count(*) filter(where payment_status='paid') as paid,
      count(*) filter(where payment_status='refunded') as refunds,
      count(*) filter(where status='canceled') as canceled,
      sum(case when payment_status='paid' and reais then amount_cents else 0 end) as gross
    from reservations where dt>=since_day group by 1,2
  ), visits as (
    select l.channel,l.token::text piece,sum(v.total) as hits from public.studio_links l
    join public.studio_visits v on v.token=l.token where l.owner_id=who and v.visited between since_day and today group by 1,2
  ), combined as (
    select channel,piece,coalesce(hits,0) hits,coalesce(requests,0) requests,coalesce(paid,0) paid,
      coalesce(refunds,0) refunds,coalesce(canceled,0) canceled,coalesce(gross,0) gross
    from orders full join visits using(channel,piece)
  )
  select jsonb_build_object('since',since_day,'until',today,'rows',coalesce((select jsonb_agg(combined order by gross desc,requests desc) from combined),'[]'::jsonb),
    'previous',coalesce((select sum(amount_cents) from reservations where dt<since_day and payment_status='paid' and reais),0),
    'slots',(select count(*) from public.consultation_slots s where s.practitioner_id=who and s.is_active and s.is_bookable
      and s.starts_at>=((today+1)::timestamp at time zone 'America/Sao_Paulo') and s.starts_at<((today+8)::timestamp at time zone 'America/Sao_Paulo')
      and not exists(select 1 from public.consultation_bookings b where b.slot_id=s.id and b.status in ('requested','confirmed','completed'))))
    into result;
  return result;
end $$;
revoke all on function public.studio_growth(integer) from public,anon;
grant execute on function public.studio_growth(integer) to authenticated;
-- Background planning is opt-in twice: active weekly routine + automatic drafts.
-- Never writes scheduled_posts, never submits a delivery or calls a paid API.
create function public.studio_plan_week() returns integer language plpgsql security definer set search_path='' as $$
declare
  h record; target date; card record; batch jsonb; used text[]; work jsonb;
  headline text; intro text; exercise text; channel text; i int; n int:=0; body text; approach text;
begin
  for h in
    select w.owner_id,w.revision,w.payload,p.timezone,p.theme,p.channel,p.local_hour
    from public.studio_workspaces w join public.helena_plans p using(owner_id)
    join public.profiles u on u.id=w.owner_id and u.active and u.role in ('admin','tarologist')
    where p.enabled and w.payload#>>'{brand,autoDrafts}'='true'
    for update of w skip locked
  loop
    begin
      work:=h.payload;
      batch:='[]'::jsonb;
      select coalesce(array_agg(d->>'slug'),'{}'::text[]) into used
      from jsonb_array_elements(work->'campaigns') c cross join lateral jsonb_array_elements(c->'items') d
      where (d->>'when')::date between (now() at time zone h.timezone)::date -
        least(30,greatest(1,coalesce((work#>>'{brand,cooldown}')::int,7))) and (now() at time zone h.timezone)::date+7;
      intro:=case work#>>'{brand,tone}' when 'Direto' then 'Escolha um passo para hoje.'
        when 'Educativo' then 'Vamos praticar uma leitura simbólica.'
        when 'Contemplativo' then 'Olhe a carta em silêncio por alguns instantes.'
        else 'Reserve este momento para você.' end;
      for i in 1..7 loop
        target:=(now() at time zone h.timezone)::date+i;
        channel:=coalesce(nullif(h.channel,''),(array['instagram','facebook','tiktok'])[1+(target-date '2000-01-01')%3]);
        if exists(select 1 from public.scheduled_posts s where s.created_by=h.owner_id and s.status in ('scheduled','publishing','published','partial')
          and (s.scheduled_at at time zone h.timezone)::date=target)
          or exists(select 1 from jsonb_array_elements(work->'campaigns') c cross join lateral jsonb_array_elements(c->'items') d
            where left(d->>'when',10)=target::text)
          or exists(select 1 from public.helena_external_calendar m cross join lateral jsonb_array_elements(m.snapshot->'events') e
            where m.owner_id=h.owner_id and (cast(e->>'when' as timestamptz) at time zone h.timezone)::date=target)
          then continue; end if;
        select t.name,t.slug,coalesce(nullif(to_jsonb(t)->>h.theme,''),t.light_short) reading into card
        from public.cards t where not(t.slug=any(used))
        order by md5(t.slug||target::text||h.owner_id::text) limit 1;
        if not found then continue; end if;
        used:=array_append(used,card.slug);
        approach:=case h.theme when 'area_love' then 'seus relacionamentos' when 'area_career' then 'seu trabalho' else 'sua rotina' end;
        headline:=case i%3 when 1 then 'O que '||card.name||' sugere sobre '||approach||'?'
          when 2 then card.name||' • Uma pausa para pensar em '||approach
          else 'Uma pergunta sobre '||approach||' com '||card.name end;
        exercise:=case i%3 when 1 then 'Que atitude você gostaria de repetir?'
          when 2 then 'Anote o que aconteceu e separe os fatos das expectativas.'
          else 'Pense em uma pequena escolha que depende de você.' end;
        body:=concat_ws(E'\n\n',headline,intro,left(card.reading,620),exercise,'Salve para reler.',left(work#>>'{brand,name}',65));
        batch:=batch||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'when',target::text||'T'||to_char(h.local_hour,'HH24:MI'),
          'theme',h.theme,'network',channel,'slug',card.slug,'goal','Ensinar','title',headline,
          'script',concat_ws(E'\n\n',headline,intro,exercise,'Salve para reler.'),'caption',body,'approved',false));
      end loop;
      if jsonb_array_length(batch)>0 then
        update public.studio_workspaces set revision=h.revision+1,payload=jsonb_set(work,'{campaigns}',
          jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'theme',h.theme,'name','Helena · '||to_char(now() at time zone h.timezone,'DD/MM/YYYY'),'items',batch))||(work->'campaigns'))
          where owner_id=h.owner_id and revision=h.revision;
        n:=n+jsonb_array_length(batch);
      end if;
    exception when others then
      raise warning 'studio_plan_week skipped a workspace (%)',SQLSTATE;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.studio_plan_week() from public,anon,authenticated;
select cron.schedule('studio-weekly-drafts','27 * * * *','select public.studio_plan_week()');
commit;
