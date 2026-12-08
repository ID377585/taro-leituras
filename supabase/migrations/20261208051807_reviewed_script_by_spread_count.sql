alter table public.reading_script_versions add column card_count integer check (card_count between 1 and 15);
create index reading_script_versions_count_latest_idx on public.reading_script_versions(card_count,id desc);
CREATE OR REPLACE FUNCTION private.freeze_reading_spread()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare t public.reading_types%rowtype; v public.reading_script_versions%rowtype;
begin
  if tg_op='UPDATE' then
    if old.spread_card_count is not null then
      if new.spread_card_count is distinct from old.spread_card_count or new.spread_positions is distinct from old.spread_positions or new.spread_duration_minutes is distinct from old.spread_duration_minutes or new.spread_script_config is distinct from old.spread_script_config or new.reading_type_id is distinct from old.reading_type_id then
        raise exception 'A modalidade da sessão já está definida' using errcode='22023';
      end if;
      if new.status='done' and old.status is distinct from 'done' and exists(select 1 from generate_series(1,old.spread_card_count) g(pos) where not exists(select 1 from public.session_cards c where c.session_id=old.id and c.position=g.pos)) then
        raise exception 'Ainda existem cartas pendentes' using errcode='22023';
      end if;
      return new;
    end if;
    if old.status not in ('live','scheduled') then return new; end if;
  end if;
  select * into t from public.reading_types where id=new.reading_type_id;
  if not found then return new; end if;
  new.spread_card_count:=t.card_count;
  new.spread_positions:=t.positions;
  new.spread_duration_minutes:=t.duration_minutes;
  select * into v from public.reading_script_versions where card_count is null or card_count=t.card_count order by (card_count is not null) desc,id desc limit 1;
  new.spread_script_config:=jsonb_build_object('opening_style',coalesce(v.opening_style,'standard'),'card_style',coalesce(v.card_style,'standard'),'closing_style',coalesce(v.closing_style,'standard'),'theme_order',coalesce(v.theme_order,'standard'),'zodiac_enabled',coalesce(v.zodiac_enabled,true));
  return new;
end $function$
;
