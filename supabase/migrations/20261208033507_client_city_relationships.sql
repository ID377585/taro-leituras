alter table public.clients add column if not exists city text not null default '' check (char_length(city)<=160);
alter table public.clients add column if not exists interest_people jsonb not null default '[]'::jsonb check (jsonb_typeof(interest_people)='array' and jsonb_array_length(interest_people)<=100 and octet_length(interest_people::text)<=100000);
