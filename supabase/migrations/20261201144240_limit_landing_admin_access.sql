-- Administrative access is granted only through server-managed app metadata.
-- Assign landing_admin to existing administrators before applying these policies.
alter policy auth_select on public.analytics_events to authenticated
  using ((select auth.jwt()->'app_metadata'->>'landing_admin') = 'true');

alter policy auth_select on public.candidate_searches to authenticated
  using ((select auth.jwt()->'app_metadata'->>'landing_admin') = 'true');
alter policy auth_update on public.candidate_searches to authenticated
  using ((select auth.jwt()->'app_metadata'->>'landing_admin') = 'true')
  with check ((select auth.jwt()->'app_metadata'->>'landing_admin') = 'true');

alter policy auth_select on public.contact_leads to authenticated
  using ((select auth.jwt()->'app_metadata'->>'landing_admin') = 'true');
alter policy auth_update on public.contact_leads to authenticated
  using ((select auth.jwt()->'app_metadata'->>'landing_admin') = 'true')
  with check ((select auth.jwt()->'app_metadata'->>'landing_admin') = 'true');

alter policy auth_full_access on public.blog_posts to authenticated
  using ((select auth.jwt()->'app_metadata'->>'landing_admin') = 'true')
  with check ((select auth.jwt()->'app_metadata'->>'landing_admin') = 'true');

alter policy blog_images_auth_insert on storage.objects to authenticated
  with check (bucket_id = 'blog-images' and (select auth.jwt()->'app_metadata'->>'landing_admin') = 'true');
alter policy blog_images_auth_update on storage.objects to authenticated
  using (bucket_id = 'blog-images' and (select auth.jwt()->'app_metadata'->>'landing_admin') = 'true')
  with check (bucket_id = 'blog-images' and (select auth.jwt()->'app_metadata'->>'landing_admin') = 'true');
alter policy blog_images_auth_delete on storage.objects to authenticated
  using (bucket_id = 'blog-images' and (select auth.jwt()->'app_metadata'->>'landing_admin') = 'true');
