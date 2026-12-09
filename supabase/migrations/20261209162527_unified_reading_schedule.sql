create function public.create_reading_with_schedule(p_reading_type_id uuid,p_starts_at timestamptz,p_client_id uuid,p_details jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare owner uuid:=auth.uid(); t public.reading_types%rowtype; c public.clients%rowtype; s public.sessions%rowtype; res jsonb;
 n text:=btrim(coalesce(p_details->>'client_name','')); phone_value text:=btrim(coalesce(p_details->>'client_phone',''));
 birth date:=nullif(p_details->>'client_birth_date','')::date; bd jsonb:=coalesce(p_details->'client_birth_details','{}'::jsonb);
 sx text:=coalesce(p_details->>'client_sex','nao_informado'); addr text:=btrim(coalesce(p_details->>'client_address',''));
 interests text[]:=array(select distinct btrim(value) from jsonb_array_elements_text(coalesce(p_details->'interest_names','[]'::jsonb)) where btrim(value)<>'');
begin
 if owner is null or not exists(select 1 from public.profiles p where p.id=owner and p.active and p.role in ('admin','tarologist')) or not (public.is_admin() or public.has_active_subscription()) then raise exception 'Acesso profissional necessario' using errcode='42501';end if;
 if jsonb_typeof(p_details)<>'object' or pg_column_size(p_details)>32768 or jsonb_typeof(bd)<>'object' or char_length(n)<2 or char_length(n)>120 or char_length(phone_value)>25 or char_length(addr)>500 or cardinality(interests)>100 then raise exception 'Dados de consulta invalidos';end if;
 select * into t from public.reading_types where id=p_reading_type_id and practitioner_id=owner and active;
 if not found then raise exception 'Modalidade indisponivel';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner::text,0));
 if p_client_id is not null then
  select * into c from public.clients where id=p_client_id and created_by=owner for update;
  if not found then raise exception 'Cliente indisponivel' using errcode='42501';end if;
  update public.clients set full_name=n,phone=phone_value, birth_date=coalesce(birth,c.birth_date),birth_details=c.birth_details||bd,address=coalesce(nullif(addr,''),c.address),sex=sx,interest_names=array(select distinct v from unnest(c.interest_names||interests) v),updated_at=now() where id=c.id and created_by=owner returning * into c;
 else
  insert into public.clients(created_by,full_name,phone,birth_date,birth_details,address,sex,interest_names) values(owner,n,phone_value,birth,bd,addr,sx,interests) returning * into c;
 end if;
 if p_starts_at is not null then
  res:=public.schedule_direct_consultation(t.id,p_starts_at,n,phone_value,c.id);
  update public.sessions set second_person_name=left(coalesce(p_details->>'second_person_name',''),120),second_person_birth_date=nullif(p_details->>'second_person_birth_date','')::date,second_person_sex=coalesce(p_details->>'second_person_sex','masculino'),interest_names=interests,question=left(coalesce(p_details->>'question',''),1500),internal_notes=left(coalesce(p_details->>'internal_notes',''),10000) where id=(res->>'id')::uuid and created_by=owner returning * into s;
 else
  insert into public.sessions(created_by,client_id,reading_type_id,reading_type_name,status,client_name,client_birth_date,client_birth_details,client_phone,client_address,client_sex,second_person_name,second_person_birth_date,second_person_sex,interest_names,question,internal_notes)
  values(owner,c.id,t.id,t.name,'live',c.full_name,c.birth_date,c.birth_details,c.phone,c.address,c.sex,left(coalesce(p_details->>'second_person_name',''),120),nullif(p_details->>'second_person_birth_date','')::date,coalesce(p_details->>'second_person_sex','masculino'),interests,left(coalesce(p_details->>'question',''),1500),left(coalesce(p_details->>'internal_notes',''),10000)) returning * into s;
 end if;
 return to_jsonb(s)||jsonb_build_object('duration_minutes',t.duration_minutes,'price_cents',t.price_cents);
end $$;
revoke all on function public.create_reading_with_schedule(uuid,timestamptz,uuid,jsonb) from public,anon;
grant execute on function public.create_reading_with_schedule(uuid,timestamptz,uuid,jsonb) to authenticated;
