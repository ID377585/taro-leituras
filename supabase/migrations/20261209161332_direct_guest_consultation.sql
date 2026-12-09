create function public.schedule_direct_consultation(p_reading_type_id uuid,p_starts_at timestamptz,p_client_name text,p_phone text default '',p_client_id uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare owner uuid:=auth.uid(); t public.reading_types%rowtype; c public.clients%rowtype; s public.sessions%rowtype; finish_at timestamptz; n text:=btrim(coalesce(p_client_name,'')); phone text:=btrim(coalesce(p_phone,''));
begin
 if owner is null or not exists(select 1 from public.profiles p where p.id=owner and p.active and p.role in ('admin','tarologist')) or not (public.is_admin() or public.has_active_subscription()) then raise exception 'Acesso profissional necessario' using errcode='42501';end if;
 if p_starts_at is null or p_starts_at<=now() or p_starts_at>now()+interval '2 years' or char_length(n)>120 or char_length(phone)>25 then raise exception 'Dados de agendamento invalidos';end if;
 select * into t from public.reading_types where id=p_reading_type_id and practitioner_id=owner and active;
 if not found then raise exception 'Modalidade indisponivel';end if;
 finish_at:=p_starts_at+pg_catalog.make_interval(mins=>t.duration_minutes);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner::text,0));
 if exists(select 1 from public.sessions x where x.created_by=owner and x.status<>'canceled' and x.scheduled_at<finish_at+interval '45 minutes' and x.scheduled_at+pg_catalog.make_interval(mins=>coalesce(x.spread_duration_minutes,60))+interval '45 minutes'>p_starts_at)
 or exists(select 1 from public.consultation_slots x where x.practitioner_id=owner and (x.is_active or not x.is_bookable) and x.starts_at<finish_at+interval '45 minutes' and x.ends_at+interval '45 minutes'>p_starts_at)
 or exists(select 1 from public.consultation_date_requests x where x.practitioner_id=owner and x.status='requested' and x.starts_at<finish_at+interval '45 minutes' and x.starts_at+pg_catalog.make_interval(mins=>x.duration_minutes)+interval '45 minutes'>p_starts_at)
 then raise exception 'Horarios sobrepostos: intervalo minimo de 45 minutos';end if;
 if p_client_id is not null then
   select * into c from public.clients where id=p_client_id and created_by=owner;
   if not found then raise exception 'Cliente indisponivel' using errcode='42501';end if;
 else
   if char_length(n)<2 then raise exception 'Informe o nome do cliente';end if;
   insert into public.clients(created_by,full_name,phone) values(owner,n,phone) returning * into c;
 end if;
 insert into public.sessions(created_by,client_id,reading_type_id,reading_type_name,status,scheduled_at,client_name,client_phone,client_birth_date,client_birth_details,client_address,client_sex,interest_names)
 values(owner,c.id,t.id,t.name,'scheduled',p_starts_at,c.full_name,coalesce(nullif(phone,''),c.phone),c.birth_date,c.birth_details,c.address,c.sex,c.interest_names) returning * into s;
 return jsonb_build_object('id',s.id,'guest_token',s.guest_token,'room_code',s.room_code,'client_name',s.client_name,'reading_type_name',t.name,'duration_minutes',t.duration_minutes,'price_cents',t.price_cents);
end $$;
revoke all on function public.schedule_direct_consultation(uuid,timestamptz,text,text,uuid) from public,anon;
grant execute on function public.schedule_direct_consultation(uuid,timestamptz,text,text,uuid) to authenticated;
