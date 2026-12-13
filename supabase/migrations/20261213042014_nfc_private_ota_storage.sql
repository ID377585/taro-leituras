-- Private per-reader firmware artifacts; no anon/authenticated policies.
insert into storage.buckets(id,name,public,file_size_limit)
values('nfc-firmware-private','nfc-firmware-private',false,1310720)
on conflict(id) do update set public=false, file_size_limit=excluded.file_size_limit;
-- Explicit restrictive policies prevent access even if a generic permissive storage policy exists.
create policy nfc_firmware_no_client_read on storage.objects as restrictive for select to anon,authenticated
using (bucket_id <> 'nfc-firmware-private');
create policy nfc_firmware_no_client_insert on storage.objects as restrictive for insert to anon,authenticated
with check (bucket_id <> 'nfc-firmware-private');
create policy nfc_firmware_no_client_update on storage.objects as restrictive for update to anon,authenticated
using (bucket_id <> 'nfc-firmware-private') with check (bucket_id <> 'nfc-firmware-private');
create policy nfc_firmware_no_client_delete on storage.objects as restrictive for delete to anon,authenticated
using (bucket_id <> 'nfc-firmware-private');
