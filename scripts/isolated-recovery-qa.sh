#!/usr/bin/env bash
set -euo pipefail
umask 077
name="taro-recovery-qa-$(date +%s)-$$"
work="$(mktemp -d /tmp/taro-recovery-qa.XXXXXX)"
cleanup(){ docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT
docker run --rm -d --network none --name "$name" -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine >/dev/null
for i in $(seq 1 40); do
 if docker exec "$name" pg_isready -U postgres >/dev/null 2>&1; then break; fi
 sleep 1
done
docker exec "$name" pg_isready -U postgres >/dev/null
docker exec "$name" createdb -U postgres source_qa
docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U postgres -d source_qa <<'SQL'
create table profiles(id uuid primary key,role text not null);
create table clients(id uuid primary key,created_by uuid references profiles(id),full_name text not null);
create table sessions(id uuid primary key,client_id uuid references clients(id) on delete set null,created_by uuid references profiles(id),guest_link_active boolean not null default true);
create table session_chat_entries(id uuid primary key,session_id uuid references sessions(id) on delete cascade,file_path text);
create table session_guest_location(session_id uuid primary key references sessions(id) on delete cascade,latitude numeric);
create table financial_records(id uuid primary key,amount_cents integer not null);
insert into profiles values('10000000-0000-4000-8000-000000000001','tarologist');
insert into clients values('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','Synthetic QA');
insert into sessions values('10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001',false);
insert into session_chat_entries values('10000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000003','qa/attachment.bin');
insert into session_guest_location values('10000000-0000-4000-8000-000000000003',0);
insert into financial_records values('10000000-0000-4000-8000-000000000005',12000);
SQL
docker exec "$name" pg_dump -U postgres --format=custom source_qa > "$work/db.dump"
docker exec "$name" createdb -U postgres restore_qa
docker exec -i "$name" pg_restore -U postgres --exit-on-error -d restore_qa < "$work/db.dump"
for db in source_qa restore_qa; do
 docker exec "$name" psql -XAt -v ON_ERROR_STOP=1 -U postgres -d "$db" -c "select jsonb_build_array((select jsonb_agg(to_jsonb(t)) from profiles t),(select jsonb_agg(to_jsonb(t)) from clients t),(select jsonb_agg(to_jsonb(t)) from sessions t),(select jsonb_agg(to_jsonb(t)) from session_chat_entries t),(select jsonb_agg(to_jsonb(t)) from session_guest_location t),(select jsonb_agg(to_jsonb(t)) from financial_records t))" > "$work/$db.json"
done
cmp "$work/source_qa.json" "$work/restore_qa.json"
docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U postgres -d restore_qa <<'SQL'
begin;
delete from sessions where id='10000000-0000-4000-8000-000000000003';
delete from clients where id='10000000-0000-4000-8000-000000000002';
do $$begin
 if exists(select 1 from sessions) or exists(select 1 from clients) or exists(select 1 from session_chat_entries) or exists(select 1 from session_guest_location) then raise exception 'Personal data remained';end if;
 if (select amount_cents from financial_records)<>12000 then raise exception 'Financial history modified';end if;
end$$;
commit;
SQL
printf '%s\n' 'PASS: isolated PostgreSQL dump/restore, synthetic reading and personal-data deletion, financial record preserved; no production snapshot or live Stripe'
