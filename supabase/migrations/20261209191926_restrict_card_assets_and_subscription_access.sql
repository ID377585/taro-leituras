alter policy cards_staff_write on storage.objects with check (bucket_id='cards' and (select public.is_admin()));
alter policy cards_staff_update on storage.objects using(bucket_id='cards' and (select public.is_admin())) with check(bucket_id='cards' and (select public.is_admin()));
drop policy security_active_account on public.subscriptions;
alter policy subs_select_own_or_admin on public.subscriptions using ((profile_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role='tarologist')) or (select public.is_admin()));
alter policy subs_insert_own on public.subscriptions with check(profile_id=(select auth.uid()) and status='pending' and started_at is null and current_period_end is null and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active and p.role='tarologist') and exists(select 1 from public.plans p where p.id=plan_id and p.active));
revoke all on public.subscriptions from anon;
revoke truncate,delete,trigger,references on public.subscriptions from authenticated;
