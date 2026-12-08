alter table public.sessions add column spread_card_count integer check (spread_card_count between 1 and 78), add column spread_positions jsonb, add column spread_duration_minutes integer, add column spread_script_config jsonb;
create or replace function private.freeze_reading_spread() returns trigger language plpgsql security invoker set search_path='' as $$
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
  select * into v from public.reading_script_versions order by id desc limit 1;
  new.spread_script_config:=jsonb_build_object('opening_style',coalesce(v.opening_style,'standard'),'card_style',coalesce(v.card_style,'standard'),'closing_style',coalesce(v.closing_style,'standard'),'theme_order',coalesce(v.theme_order,'standard'),'zodiac_enabled',coalesce(v.zodiac_enabled,true));
  return new;
end $$;
revoke execute on function private.freeze_reading_spread() from public, anon, authenticated;
create trigger freeze_reading_spread before insert or update on public.sessions for each row execute function private.freeze_reading_spread();
update public.sessions set spread_card_count=null where status in ('live','scheduled') and reading_type_id is not null;
create or replace function private.guard_reading_position() returns trigger language plpgsql security invoker set search_path='' as $$
declare v_total integer; v_status text;
begin
  select coalesce(s.spread_card_count,t.card_count),s.status into v_total,v_status from public.sessions s left join public.reading_types t on t.id=s.reading_type_id where s.id=new.session_id for update of s;
  if not found or v_status<>'live' or v_total is null or new.position<1 or new.position>v_total then raise exception 'Posição fora da tiragem ativa' using errcode='22023'; end if;
  if exists(select 1 from public.session_cards c where c.session_id=new.session_id and c.card_id=new.card_id and c.id is distinct from new.id) then raise exception 'Carta já registrada' using errcode='22023'; end if;
  return new;
end $$;
revoke execute on function private.guard_reading_position() from public, anon, authenticated;
create trigger guard_reading_position before insert or update on public.session_cards for each row execute function private.guard_reading_position();
CREATE OR REPLACE FUNCTION private.nfc_apply_scan()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_reader public.nfc_readers%rowtype; v_kit public.nfc_kits%rowtype; v_card integer; v_next_pos integer; v_total integer;
begin
  select * into v_reader from public.nfc_readers where id=new.reader_id;
  if not found or not v_reader.enabled or v_reader.owner_id<>new.owner_id then raise exception 'Invalid NFC reader owner' using errcode='22023'; end if;
  if v_reader.kit_id is not null then
    select * into v_kit from public.nfc_kits where id=v_reader.kit_id;
    if not found then raise exception 'Invalid NFC kit' using errcode='22023'; end if;
    if v_kit.status='active' and v_kit.owner_id is distinct from new.owner_id then raise exception 'NFC kit owner mismatch' using errcode='22023'; end if;
  end if;
  if new.session_id is distinct from v_reader.active_session_id then raise exception 'NFC active session mismatch' using errcode='22023'; end if;
  if new.outcome<>'mapped' then
    if new.card_id is not null then raise exception 'Invalid unmapped card' using errcode='22023'; end if;
    return new;
  end if;
  if new.session_id is null or new.card_id is null then raise exception 'Mapped scan requires session and card' using errcode='22023'; end if;
  if v_reader.kit_id is not null then
    select kc.card_id into v_card from public.nfc_kit_cards kc where kc.kit_id=v_reader.kit_id and kc.uid_hex=new.uid_hex and kc.verified;
  else
    select b.card_id into v_card from public.nfc_tag_bindings b where b.owner_id=new.owner_id and b.uid_hex=new.uid_hex;
  end if;
  if v_card is distinct from new.card_id then raise exception 'NFC tag mapping mismatch' using errcode='22023'; end if;
  perform 1 from public.sessions s where s.id=new.session_id and s.created_by=new.owner_id and s.status='live' for update;
  if not found then raise exception 'No authorized live session' using errcode='22023'; end if;
  select sc.id into new.session_card_id from public.session_cards sc where sc.session_id=new.session_id and sc.card_id=new.card_id order by sc.revealed_at limit 1;
  if found then new.outcome:='repeat'; return new; end if;
  select coalesce(s.spread_card_count,t.card_count) into v_total from public.sessions s left join public.reading_types t on t.id=s.reading_type_id where s.id=new.session_id;
  select g.pos into v_next_pos from generate_series(1,v_total) g(pos)
    where not exists(select 1 from public.session_cards sc where sc.session_id=new.session_id and sc.position=g.pos) order by g.pos limit 1;
  if v_next_pos is null then raise exception 'Tiragem completa: nenhuma posição pendente' using errcode='22023'; end if;
  insert into public.session_cards(session_id,position,card_id,is_reversed,source,confidence)
  values(new.session_id,v_next_pos,new.card_id,false,'nfc',1.0) returning id into new.session_card_id;
  return new;
end;
$function$
;
