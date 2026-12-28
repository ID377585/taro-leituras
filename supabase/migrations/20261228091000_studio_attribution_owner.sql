begin;
-- Only a matching professional and channel may receive credit for a studio link.
-- A changed, expired or invalid attribution must never block a reservation.
create function public.studio_attribution_owner() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  token_text text;
begin
  if new.marketing_content like 'p-%' then
    token_text:=substring(new.marketing_content from '^p-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-[0-9]{4}-[0-9]{2}-[0-9]{2}$');
    if token_text is null or not exists(
      select 1 from public.studio_links l join public.consultation_slots s on s.practitioner_id=l.owner_id
      where s.id=new.slot_id and l.token=token_text::uuid and l.channel=new.marketing_source
    ) then
      new.marketing_content:=null;
      new.marketing_source:=null;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.studio_attribution_owner() from public,anon,authenticated;
create trigger studio_attribution_owner before insert or update of slot_id,marketing_content,marketing_source
on public.consultation_bookings for each row execute function public.studio_attribution_owner();
commit;
