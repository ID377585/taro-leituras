create table public.reading_preview_drafts (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  opening_text text not null check (char_length(opening_text)<=20000),
  card_text text not null check (char_length(card_text)<=30000),
  closing_text text not null check (char_length(closing_text)<=20000),
  card_count integer not null check (card_count in (1,3,5,7,10)),
  created_at timestamptz not null default now()
);
create index reading_preview_drafts_owner_latest_idx on public.reading_preview_drafts(owner_id,id desc);
alter table public.reading_preview_drafts enable row level security;
revoke all on public.reading_preview_drafts from public, anon, authenticated;
grant select, insert on public.reading_preview_drafts to authenticated;
grant usage, select on sequence public.reading_preview_drafts_id_seq to authenticated;
create policy reading_preview_drafts_select on public.reading_preview_drafts for select to authenticated using (owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role='admin'));
create policy reading_preview_drafts_insert on public.reading_preview_drafts for insert to authenticated with check (owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role='admin'));
comment on table public.reading_preview_drafts is 'Rascunhos privados de simulacao ficticia, nunca consumidos pelo motor de leitura.';
