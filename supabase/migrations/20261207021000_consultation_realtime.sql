-- Atualizacoes de status do portal do consulente, protegidas por RLS.
do $$
begin
 if not exists(
  select 1 from pg_publication_tables
  where pubname='supabase_realtime' and schemaname='public' and tablename='consultation_bookings'
 ) then
  alter publication supabase_realtime add table public.consultation_bookings;
 end if;
end $$;
