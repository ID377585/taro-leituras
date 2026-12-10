set local lock_timeout='3s';
alter table public.consultation_date_requests drop constraint consultation_date_requests_duration_minutes_check;
alter table public.consultation_date_requests add constraint consultation_date_requests_duration_minutes_check check(duration_minutes between 15 and 240);;
