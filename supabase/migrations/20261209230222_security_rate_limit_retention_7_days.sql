create index if not exists guest_access_rate_limits_updated_idx on public.guest_access_rate_limits(updated_at);
select cron.schedule('taro-expire-rate-limit-keys','17 6 * * *',$job$delete from public.guest_access_rate_limits where updated_at<now()-interval '7 days' and (blocked_until is null or blocked_until<now());$job$);;
