begin;
-- A read-only snapshot must never be picked up by the delivery worker.
create table public.helena_external_calendar (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and snapshot->>'origin' = 'Metricool'),
  captured_at timestamptz not null default now()
);
alter table public.helena_external_calendar enable row level security;
revoke all on public.helena_external_calendar from public,anon,authenticated;
grant select on public.helena_external_calendar to authenticated;
create policy helena_calendar_read on public.helena_external_calendar for select to authenticated
  using (owner_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role in ('admin','tarologist')
  ));
commit;
