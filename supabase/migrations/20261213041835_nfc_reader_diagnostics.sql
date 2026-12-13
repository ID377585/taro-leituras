-- Only authenticated device ingest writes diagnostics via service role.
-- Existing reader RLS and grants remain unchanged.
alter table public.nfc_readers add column if not exists diagnostics jsonb;
alter table public.nfc_readers add constraint nfc_readers_diagnostics_shape
 check (diagnostics is null or (jsonb_typeof(diagnostics)='object' and octet_length(diagnostics::text)<=1024));
