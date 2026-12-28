-- Validate an attributed reservation using synthetic data. Always roll back.
begin;
do $$
declare a uuid; b uuid; t uuid:=gen_random_uuid(); s uuid; booking uuid; j jsonb; state text; amount integer; n int;
begin
  select id into strict a from public.profiles where role='admin' and active limit 1;
  select id into strict b from public.profiles where role='tarologist' and active and id<>a limit 1;
  insert into public.studio_links(token,owner_id,channel) values (t,a,'instagram');
  set local role anon;
  perform public.studio_visit(t,'facebook');
  perform public.studio_visit(t,'instagram');
  reset role;
  insert into public.consultation_slots(practitioner_id,starts_at,ends_at,price_cents,currency)
    values (a,date_trunc('day',now())+interval '75 days 15 hours',date_trunc('day',now())+interval '75 days 15 hours 45 minutes',12345,'brl') returning id into s;
  insert into public.consultation_bookings(slot_id,client_user_id,client_name,client_email,marketing_source,marketing_content)
    values (s,b,'Ensaio reversível','qa@example.invalid','instagram','p-'||t::text||'-2026-12-28') returning id,amount_cents into booking,amount;
  if not exists(select 1 from public.consultation_bookings where id=booking and marketing_source='instagram' and marketing_content='p-'||t::text||'-2026-12-28') then raise exception 'valid campaign missing';end if;
  if amount<=0 then raise exception 'booking price missing';end if;
  update public.consultation_bookings set marketing_source='facebook' where id=booking;
  if exists(select 1 from public.consultation_bookings where id=booking and (marketing_source is not null or marketing_content is not null)) then raise exception 'wrong channel';end if;
  update public.studio_links set owner_id=b where token=t;
  update public.consultation_bookings set marketing_source='instagram',marketing_content='p-'||t::text||'-2026-12-28' where id=booking;
  if exists(select 1 from public.consultation_bookings where id=booking and (marketing_source is not null or marketing_content is not null)) then raise exception 'wrong practitioner';end if;
  update public.studio_links set owner_id=a where token=t;
  update public.consultation_bookings set marketing_source='instagram',marketing_content='p-'||t::text||'-2026-12-28' where id=booking;
  foreach state in array array['unpaid','pending','paid','refunded'] loop
    if state<>'unpaid' then update public.consultation_bookings set payment_status=state,status=case when state='refunded' then 'canceled' else status end where id=booking;end if;
    perform set_config('request.jwt.claim.sub',a::text,true);
    set local role authenticated;
    foreach n in array array[0,7,30,90] loop
      select x into strict j from jsonb_array_elements(public.studio_growth(n)->'rows') x where x->>'piece'=t::text;
      if j->>'hits'<>'1' or j->>'requests'<>'1' or j->>'channel'<>'instagram' or (j->>'gross')::int<>(case when state='paid' then amount else 0 end)
        or (j->>'paid')::int<>(state='paid')::int or (j->>'refunds')::int<>(state='refunded')::int or (j->>'canceled')::int<>(state='refunded')::int then raise exception 'mismatch % %',state,n;end if;
    end loop;
    perform set_config('request.jwt.claim.sub',b::text,true);
    if public.studio_growth(90)::text like '%'||t::text||'%' then raise exception 'wrong profile';end if;
    reset role;
    perform set_config('request.jwt.claim.sub','',true);
  end loop;
end $$;
select 'PASS' as funnel;
rollback;
