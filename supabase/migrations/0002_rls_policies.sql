-- ============================================================================
-- CLIPFORGE AI — Stage 1: Row Level Security (RLS) & Storage Buckets
-- ============================================================================

-- Helper function to check admin flag without recursive RLS issues
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select is_admin from public.profiles where id = auth.uid()),
    false
  );
$$;

-- Enable RLS on all 10 application tables
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.video_assets enable row level security;
alter table public.transcripts enable row level security;
alter table public.clips enable row level security;
alter table public.animation_jobs enable row level security;
alter table public.export_jobs enable row level security;
alter table public.credit_transactions enable row level security;
alter table public.app_settings enable row level security;
alter table public.jobs enable row level security;

-- 1. profiles
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

create policy "profiles_update_own_safe_fields"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and is_admin = (select p.is_admin from public.profiles p where p.id = auth.uid())
    and credit_balance = (select p.credit_balance from public.profiles p where p.id = auth.uid())
  );

-- 2. projects
create policy "projects_all_own"
  on public.projects for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

-- 3. video_assets
create policy "video_assets_all_own"
  on public.video_assets for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

-- 4. transcripts
create policy "transcripts_select_own"
  on public.transcripts for select
  using (auth.uid() = user_id or public.is_admin());

create policy "transcripts_insert_own"
  on public.transcripts for insert
  with check (auth.uid() = user_id);

create policy "transcripts_update_own"
  on public.transcripts for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "transcripts_delete_own"
  on public.transcripts for delete
  using (auth.uid() = user_id or public.is_admin());

-- 5. clips
create policy "clips_all_own"
  on public.clips for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id);

-- 6. animation_jobs
create policy "animation_jobs_select_own"
  on public.animation_jobs for select
  using (auth.uid() = user_id or public.is_admin());

create policy "animation_jobs_insert_own"
  on public.animation_jobs for insert
  with check (auth.uid() = user_id);

create policy "animation_jobs_update_own_cancel"
  on public.animation_jobs for update
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

-- 7. export_jobs
create policy "export_jobs_select_own"
  on public.export_jobs for select
  using (auth.uid() = user_id or public.is_admin());

create policy "export_jobs_insert_own"
  on public.export_jobs for insert
  with check (auth.uid() = user_id);

create policy "export_jobs_update_own"
  on public.export_jobs for update
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

-- 8. credit_transactions (append-only for users via RPC; read own only)
create policy "credit_transactions_select_own"
  on public.credit_transactions for select
  using (auth.uid() = user_id or public.is_admin());

-- 9. app_settings (authenticated can read public settings; only admin can modify)
create policy "app_settings_select_public_or_admin"
  on public.app_settings for select
  using (is_public = true or public.is_admin());

create policy "app_settings_admin_all"
  on public.app_settings for all
  using (public.is_admin())
  with check (public.is_admin());

-- 10. jobs (users can view/enqueue their own jobs; worker uses service_role)
create policy "jobs_select_own"
  on public.jobs for select
  using (auth.uid() = user_id or public.is_admin());

create policy "jobs_insert_own"
  on public.jobs for insert
  with check (auth.uid() = user_id and status = 'queued');

-- ----------------------------------------------------------------------------
-- Private Storage Buckets & Per-User Folder Policies
-- Path convention: {user_id}/{project_or_job_id}/{filename}
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('videos', 'videos', false, 524288000, array['video/mp4', 'video/quicktime', 'video/webm']),
  ('thumbnails', 'thumbnails', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('exports', 'exports', false, 524288000, array['video/mp4', 'application/x-subrip', 'text/plain']),
  ('animation-references', 'animation-references', false, 20971520, array['image/jpeg', 'image/png', 'image/webp']),
  ('animations', 'animations', false, 209715200, array['video/mp4'])
on conflict (id) do nothing;

create policy "storage_select_own_folder"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('videos', 'thumbnails', 'exports', 'animation-references', 'animations')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_insert_own_folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('videos', 'thumbnails', 'exports', 'animation-references', 'animations')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_update_own_folder"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('videos', 'thumbnails', 'exports', 'animation-references', 'animations')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_delete_own_folder"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('videos', 'thumbnails', 'exports', 'animation-references', 'animations')
    and (storage.foldername(name))[1] = auth.uid()::text
  );
