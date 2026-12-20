-- ============================================================================
-- CLIPFORGE AI — Security & Performance Hardening (matches live Supabase DB)
-- ============================================================================

-- Ensure helper trigger uses fixed search_path
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- Revoke direct RPC execution from trigger function
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Move is_admin() into a non-exposed private schema so it isn't a public RPC endpoint
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select is_admin from public.profiles where id = (select auth.uid())),
    false
  );
$$;

revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated, service_role;

-- Explicit table privileges for Data API (RLS enforces row isolation)
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update, delete on public.video_assets to authenticated;
grant select, insert, update, delete on public.transcripts to authenticated;
grant select, insert, update, delete on public.clips to authenticated;
grant select, insert, update on public.animation_jobs to authenticated;
grant select, insert, update on public.export_jobs to authenticated;
grant select on public.credit_transactions to authenticated;
grant select, insert, update, delete on public.app_settings to authenticated;
grant select, insert on public.jobs to authenticated;

-- Update policies to use (select auth.uid()), private.is_admin(), and non-overlapping app_settings policies
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id or private.is_admin());

drop policy if exists "profiles_update_own_safe_fields" on public.profiles;
create policy "profiles_update_own_safe_fields"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check (
    (select auth.uid()) = id
    and is_admin = (select p.is_admin from public.profiles p where p.id = (select auth.uid()))
    and credit_balance = (select p.credit_balance from public.profiles p where p.id = (select auth.uid()))
  );

drop policy if exists "projects_all_own" on public.projects;
create policy "projects_all_own"
  on public.projects for all to authenticated
  using ((select auth.uid()) = user_id or private.is_admin())
  with check ((select auth.uid()) = user_id);

drop policy if exists "video_assets_all_own" on public.video_assets;
create policy "video_assets_all_own"
  on public.video_assets for all to authenticated
  using ((select auth.uid()) = user_id or private.is_admin())
  with check ((select auth.uid()) = user_id);

drop policy if exists "transcripts_select_own" on public.transcripts;
create policy "transcripts_select_own"
  on public.transcripts for select to authenticated
  using ((select auth.uid()) = user_id or private.is_admin());

drop policy if exists "transcripts_insert_own" on public.transcripts;
create policy "transcripts_insert_own"
  on public.transcripts for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "transcripts_update_own" on public.transcripts;
create policy "transcripts_update_own"
  on public.transcripts for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "transcripts_delete_own" on public.transcripts;
create policy "transcripts_delete_own"
  on public.transcripts for delete to authenticated
  using ((select auth.uid()) = user_id or private.is_admin());

drop policy if exists "clips_all_own" on public.clips;
create policy "clips_all_own"
  on public.clips for all to authenticated
  using ((select auth.uid()) = user_id or private.is_admin())
  with check ((select auth.uid()) = user_id);

drop policy if exists "animation_jobs_select_own" on public.animation_jobs;
create policy "animation_jobs_select_own"
  on public.animation_jobs for select to authenticated
  using ((select auth.uid()) = user_id or private.is_admin());

drop policy if exists "animation_jobs_insert_own" on public.animation_jobs;
create policy "animation_jobs_insert_own"
  on public.animation_jobs for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "animation_jobs_update_own_cancel" on public.animation_jobs;
create policy "animation_jobs_update_own_cancel"
  on public.animation_jobs for update to authenticated
  using ((select auth.uid()) = user_id or private.is_admin())
  with check ((select auth.uid()) = user_id or private.is_admin());

drop policy if exists "export_jobs_select_own" on public.export_jobs;
create policy "export_jobs_select_own"
  on public.export_jobs for select to authenticated
  using ((select auth.uid()) = user_id or private.is_admin());

drop policy if exists "export_jobs_insert_own" on public.export_jobs;
create policy "export_jobs_insert_own"
  on public.export_jobs for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "export_jobs_update_own" on public.export_jobs;
create policy "export_jobs_update_own"
  on public.export_jobs for update to authenticated
  using ((select auth.uid()) = user_id or private.is_admin())
  with check ((select auth.uid()) = user_id or private.is_admin());

drop policy if exists "credit_transactions_select_own" on public.credit_transactions;
create policy "credit_transactions_select_own"
  on public.credit_transactions for select to authenticated
  using ((select auth.uid()) = user_id or private.is_admin());

drop policy if exists "app_settings_select_public_or_admin" on public.app_settings;
drop policy if exists "app_settings_admin_all" on public.app_settings;
create policy "app_settings_select_public_or_admin"
  on public.app_settings for select to authenticated
  using (is_public = true or private.is_admin());
create policy "app_settings_admin_insert"
  on public.app_settings for insert to authenticated
  with check (private.is_admin());
create policy "app_settings_admin_update"
  on public.app_settings for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());
create policy "app_settings_admin_delete"
  on public.app_settings for delete to authenticated
  using (private.is_admin());

drop policy if exists "jobs_select_own" on public.jobs;
create policy "jobs_select_own"
  on public.jobs for select to authenticated
  using ((select auth.uid()) = user_id or private.is_admin());

drop policy if exists "jobs_insert_own" on public.jobs;
create policy "jobs_insert_own"
  on public.jobs for insert to authenticated
  with check ((select auth.uid()) = user_id and status = 'queued');

drop policy if exists "storage_update_own_folder" on storage.objects;
create policy "storage_update_own_folder"
  on storage.objects for update to authenticated
  using (
    bucket_id in ('videos', 'thumbnails', 'exports', 'animation-references', 'animations')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('videos', 'thumbnails', 'exports', 'animation-references', 'animations')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop function if exists public.is_admin();

-- Covering indexes for foreign keys
create index if not exists idx_animation_jobs_clip_id on public.animation_jobs (clip_id);
create index if not exists idx_animation_jobs_project_id on public.animation_jobs (project_id);
create index if not exists idx_animation_jobs_video_asset_id on public.animation_jobs (video_asset_id);
create index if not exists idx_app_settings_updated_by on public.app_settings (updated_by);
create index if not exists idx_clips_project_id on public.clips (project_id);
create index if not exists idx_export_jobs_clip_id on public.export_jobs (clip_id);
create index if not exists idx_export_jobs_project_id on public.export_jobs (project_id);
create index if not exists idx_export_jobs_video_asset_id on public.export_jobs (video_asset_id);
