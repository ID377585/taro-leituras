select table_name from information_schema.tables
where table_schema = 'public' and table_name in ('nfc_readers','nfc_reader_secrets','nfc_tag_bindings','nfc_scan_events')
order by table_name;

select relname as table_name, relrowsecurity as rls_enabled
from pg_class where relname in ('nfc_readers','nfc_reader_secrets','nfc_tag_bindings','nfc_scan_events');

select tablename from pg_publication_tables
where pubname = 'supabase_realtime' and tablename in ('nfc_scan_events','session_cards')
order by tablename;
