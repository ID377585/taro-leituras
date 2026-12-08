CREATE OR REPLACE FUNCTION public.security_guest_rate_consume_internal(p_key_hash text, p_limit integer, p_window_seconds integer, p_block_seconds integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  row public.guest_access_rate_limits%rowtype;
  new_attempts integer;
  now_ts timestamptz:=now();
begin
  if p_key_hash is null or char_length(p_key_hash)>128 or p_limit is null or p_window_seconds is null or p_block_seconds is null or p_limit<1 or p_limit>500 or p_window_seconds<10 or p_window_seconds>86400
     or p_block_seconds<10 or p_block_seconds>86400 then
    raise exception 'invalid rate-limit parameters';
  end if;

  -- Serialize first insert as well as subsequent calls for this key.
  insert into public.guest_access_rate_limits(key_hash,window_started_at,attempts,updated_at)
    values(p_key_hash,now_ts,0,now_ts) on conflict(key_hash) do nothing;
  select * into row
  from public.guest_access_rate_limits
  where key_hash=p_key_hash
  for update;

  if not found then raise exception 'rate-limit row unavailable'; end if;

  if row.blocked_until is not null and row.blocked_until>now_ts then
    return jsonb_build_object(
      'allowed',false,'attempts',row.attempts,'remaining',0,
      'retry_after',greatest(1,ceil(extract(epoch from (row.blocked_until-now_ts)))::int)
    );
  end if;

  if row.window_started_at < now_ts-make_interval(secs=>p_window_seconds) then
    update public.guest_access_rate_limits
    set window_started_at=now_ts,attempts=1,blocked_until=null,updated_at=now_ts
    where key_hash=p_key_hash;
    return jsonb_build_object('allowed',true,'attempts',1,'remaining',greatest(0,p_limit-1),'retry_after',0);
  end if;

  new_attempts:=row.attempts+1;
  if new_attempts>p_limit then
    update public.guest_access_rate_limits
    set attempts=new_attempts,blocked_until=now_ts+make_interval(secs=>p_block_seconds),updated_at=now_ts
    where key_hash=p_key_hash;
    return jsonb_build_object('allowed',false,'attempts',new_attempts,'remaining',0,'retry_after',p_block_seconds);
  end if;

  update public.guest_access_rate_limits
  set attempts=new_attempts,updated_at=now_ts
  where key_hash=p_key_hash;

  return jsonb_build_object('allowed',true,'attempts',new_attempts,'remaining',greatest(0,p_limit-new_attempts),'retry_after',0);
end;
$function$
;
revoke execute on function public.security_guest_rate_consume_internal(text,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.security_guest_rate_consume_internal(text,integer,integer,integer) to service_role;
