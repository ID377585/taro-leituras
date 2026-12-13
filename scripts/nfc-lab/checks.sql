-- Run exclusively against a disposable local database with synthetic fixtures.
-- The surrounding transaction is rolled back; no production use.
begin;
create policy fixture_allow_all on storage.objects for all to anon,authenticated using(true) with check(true);
insert into storage.objects(bucket_id,name) values('nfc-firmware-private','fixture/checks-only.bin');
set local role authenticated;
do $$ begin
 if exists(select 1 from storage.objects where bucket_id='nfc-firmware-private') then raise exception 'private read exposed'; end if;
 begin
  insert into storage.objects(bucket_id,name) values('nfc-firmware-private','fixture/unauthorized.bin');
  raise exception 'private write exposed';
 exception when insufficient_privilege then null;
 end;
 update storage.objects set name='fixture/changed.bin' where bucket_id='nfc-firmware-private';
 if found then raise exception 'private update exposed'; end if;
 raise notice 'PASS authenticated: SELECT INSERT UPDATE denied';
end $$;
reset role;
set local role anon;
do $$ begin
 if exists(select 1 from storage.objects where bucket_id='nfc-firmware-private') then raise exception 'private read exposed'; end if;
 begin
  insert into storage.objects(bucket_id,name) values('nfc-firmware-private','fixture/unauthorized.bin');
  raise exception 'private write exposed';
 exception when insufficient_privilege then null;
 end;
 update storage.objects set name='fixture/changed.bin' where bucket_id='nfc-firmware-private';
 if found then raise exception 'private update exposed'; end if;
 raise notice 'PASS anon: SELECT INSERT UPDATE denied';
end $$;
reset role;
do $$ begin
 if (select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname like 'nfc_firmware_no_client_%' and permissive='RESTRICTIVE')<>4 then raise exception 'missing restrictive policies'; end if;
 if not exists(select 1 from storage.buckets where id='nfc-firmware-private' and public=false and file_size_limit=1310720) then raise exception 'bucket not private'; end if;
 raise notice 'PASS private bucket and all four restrictive policies';
end $$;
rollback;
