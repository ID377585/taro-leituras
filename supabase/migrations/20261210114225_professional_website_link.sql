alter table public.professional_public_profiles
 drop constraint professional_social_links_shape,
 add constraint professional_social_links_shape check (
  jsonb_typeof(social_links)='object'
  and length(social_links::text)<=7550
  and (social_links - array['instagram','facebook','tiktok','pinterest','youtube','whatsapp','website'])='{}'::jsonb
  and (not (social_links ? 'website') or (
   jsonb_typeof(social_links->'website')='string'
   and length(social_links->>'website')<=1000
   and (social_links->>'website') ~ '^https://[A-Za-z0-9.-]+[.][A-Za-z][A-Za-z0-9-]*([/?#][^[:space:][:cntrl:]]*)?$'
  ))
 );
