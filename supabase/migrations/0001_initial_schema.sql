-- ============================================================================
-- CLIPFORGE AI — Stage 1: Initial Database Schema
-- Tables: profiles, projects, video_assets, transcripts, clips,
--         animation_jobs, export_jobs, credit_transactions, app_settings, jobs
-- ============================================================================

create extension if not exists "pgcrypto";

-- Helper trigger function for updated_at
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. profiles (extends auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  credit_balance integer not null default 50 check (credit_balance >= 0),
  is_admin boolean not null default false,
  preferred_aspect_ratio text not null default '9:16'
    check (preferred_aspect_ratio in ('9:16', '1:1', '16:9')),
  default_caption_style jsonb not null default '{
    "preset": "bold-pop",
    "fontFamily": "Inter",
    "fontSize": 56,
    "primaryColor": "#FFFFFF",
    "highlightColor": "#FACC15",
    "outlineColor": "#000000",
    "position": "bottom",
    "uppercase": true
  }'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

-- Auto-create profile + signup bonus ledger row when a user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bonus integer := 50;
begin
  select coalesce((value->>'signup_bonus_credits')::integer, 50)
    into v_bonus
    from public.app_settings
   where key = 'credit_costs'
   limit 1;

  insert into public.profiles (id, email, full_name, avatar_url, credit_balance)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    new.raw_user_meta_data->>'avatar_url',
    v_bonus
  )
  on conflict (id) do nothing;

  if v_bonus > 0 then
    insert into public.credit_transactions (
      user_id,
      amount,
      balance_after,
      tx_type,
      reason,
      idempotency_key,
      metadata
    )
    values (
      new.id,
      v_bonus,
      v_bonus,
      'grant',
      'Welcome signup credit grant',
      'signup_bonus:' || new.id::text,
      jsonb_build_object('source', 'auth.users trigger')
    )
    on conflict (idempotency_key) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. projects
-- ----------------------------------------------------------------------------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 180),
  description text,
  status text not null default 'draft'
    check (status in ('draft', 'processing', 'ready', 'failed', 'archived')),
  tags text[] not null default '{}',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_projects_user_created
  on public.projects (user_id, created_at desc);

create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 3. video_assets
-- ----------------------------------------------------------------------------
create table if not exists public.video_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  original_filename text not null,
  storage_bucket text not null default 'videos',
  storage_path text not null unique,
  thumbnail_path text,
  mime_type text not null
    check (mime_type in ('video/mp4', 'video/quicktime', 'video/webm')),
  file_size_bytes bigint not null check (file_size_bytes > 0),
  duration_seconds numeric(10, 3) check (duration_seconds is null or duration_seconds > 0),
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  fps numeric(6, 2) check (fps is null or fps > 0),
  has_audio boolean not null default true,
  upload_status text not null default 'pending'
    check (upload_status in ('pending', 'uploading', 'uploaded', 'ready', 'failed')),
  processing_status text not null default 'idle'
    check (processing_status in ('idle', 'queued', 'transcribing', 'transcribed', 'analyzing', 'ready', 'failed')),
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_video_assets_project
  on public.video_assets (project_id, created_at desc);
create index if not exists idx_video_assets_user
  on public.video_assets (user_id, created_at desc);

create trigger trg_video_assets_updated_at
  before update on public.video_assets
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 4. transcripts (real word-level timestamps from faster-whisper)
-- ----------------------------------------------------------------------------
create table if not exists public.transcripts (
  id uuid primary key default gen_random_uuid(),
  video_asset_id uuid not null references public.video_assets (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null default 'faster_whisper',
  model text not null default 'base',
  language text not null default 'en',
  full_text text not null default '',
  segments jsonb not null default '[]'::jsonb,
  words jsonb not null default '[]'::jsonb,
  duration_seconds numeric(10, 3),
  is_edited boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (video_asset_id)
);

create index if not exists idx_transcripts_user
  on public.transcripts (user_id, created_at desc);

create trigger trg_transcripts_updated_at
  before update on public.transcripts
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 5. clips (AI-selected or user-trimmed clips anchored to real transcript)
-- ----------------------------------------------------------------------------
create table if not exists public.clips (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  video_asset_id uuid not null references public.video_assets (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  start_seconds numeric(10, 3) not null check (start_seconds >= 0),
  end_seconds numeric(10, 3) not null,
  excerpt text not null default '',
  hook text not null default '',
  caption text not null default '',
  reason text not null default '',
  viral_score integer not null default 0 check (viral_score between 0 and 100),
  suggested_aspect_ratio text not null default '9:16'
    check (suggested_aspect_ratio in ('9:16', '1:1', '16:9')),
  aspect_ratio text not null default '9:16'
    check (aspect_ratio in ('9:16', '1:1', '16:9')),
  crop_mode text not null default 'auto_face'
    check (crop_mode in ('auto_face', 'center', 'left', 'right', 'manual')),
  crop_x numeric(5, 4) not null default 0.5 check (crop_x between 0 and 1),
  crop_y numeric(5, 4) not null default 0.5 check (crop_y between 0 and 1),
  burn_subtitles boolean not null default true,
  subtitle_style jsonb not null default '{
    "preset": "bold-pop",
    "fontFamily": "Inter",
    "fontSize": 56,
    "primaryColor": "#FFFFFF",
    "highlightColor": "#FACC15",
    "outlineColor": "#000000",
    "position": "bottom",
    "uppercase": true
  }'::jsonb,
  watermark_enabled boolean not null default false,
  watermark_text text,
  watermark_position text not null default 'top_right'
    check (watermark_position in ('top_left', 'top_right', 'bottom_left', 'bottom_right')),
  source_provider text,
  source_model text,
  status text not null default 'draft'
    check (status in ('draft', 'ready', 'exporting', 'exported', 'failed')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint chk_clip_time_range check (end_seconds > start_seconds)
);

create index if not exists idx_clips_video_score
  on public.clips (video_asset_id, viral_score desc);
create index if not exists idx_clips_user
  on public.clips (user_id, created_at desc);

create trigger trg_clips_updated_at
  before update on public.clips
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 6. animation_jobs (Video-to-Animation via Luma Modify Video / Runway)
-- ----------------------------------------------------------------------------
create table if not exists public.animation_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  video_asset_id uuid references public.video_assets (id) on delete set null,
  clip_id uuid references public.clips (id) on delete set null,
  provider text not null check (provider in ('luma', 'runway')),
  model text not null,
  mode text not null,
  preset_key text not null default 'custom',
  prompt text not null,
  style_settings jsonb not null default '{}'::jsonb,
  source_storage_path text not null,
  source_duration_seconds numeric(10, 3) not null check (source_duration_seconds > 0),
  source_size_bytes bigint not null check (source_size_bytes > 0),
  first_frame_storage_path text,
  output_storage_path text,
  output_url text,
  provider_job_id text,
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'completed', 'failed', 'cancelled')),
  progress integer not null default 0 check (progress between 0 and 100),
  credit_cost integer not null default 0 check (credit_cost >= 0),
  credit_tx_id uuid,
  consent_accepted_at timestamptz not null,
  consent_provider_name text not null,
  retry_count integer not null default 0 check (retry_count >= 0),
  error_message text,
  raw_response jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz
);

create index if not exists idx_animation_jobs_user_created
  on public.animation_jobs (user_id, created_at desc);
create index if not exists idx_animation_jobs_provider_id
  on public.animation_jobs (provider, provider_job_id)
  where provider_job_id is not null;

create trigger trg_animation_jobs_updated_at
  before update on public.animation_jobs
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 7. export_jobs (MP4 / SRT renders performed by the Python worker)
-- ----------------------------------------------------------------------------
create table if not exists public.export_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  video_asset_id uuid references public.video_assets (id) on delete set null,
  clip_id uuid references public.clips (id) on delete set null,
  export_type text not null default 'mp4'
    check (export_type in ('mp4', 'srt')),
  aspect_ratio text not null default '9:16'
    check (aspect_ratio in ('9:16', '1:1', '16:9')),
  render_options jsonb not null default '{}'::jsonb,
  output_storage_path text,
  output_size_bytes bigint,
  duration_seconds numeric(10, 3),
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'completed', 'failed', 'cancelled')),
  progress integer not null default 0 check (progress between 0 and 100),
  credit_cost integer not null default 0 check (credit_cost >= 0),
  credit_tx_id uuid,
  error_message text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz
);

create index if not exists idx_export_jobs_user_created
  on public.export_jobs (user_id, created_at desc);

create trigger trg_export_jobs_updated_at
  before update on public.export_jobs
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 8. credit_transactions (idempotent append-only ledger)
-- ----------------------------------------------------------------------------
create table if not exists public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount integer not null check (amount <> 0),
  balance_after integer not null check (balance_after >= 0),
  tx_type text not null
    check (tx_type in ('grant', 'purchase', 'deduct', 'refund', 'admin_adjustment')),
  reason text not null,
  reference_type text,
  reference_id uuid,
  idempotency_key text not null unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_credit_transactions_user_created
  on public.credit_transactions (user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 9. app_settings (admin-configurable costs, refund rules, limits)
-- ----------------------------------------------------------------------------
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  description text,
  is_public boolean not null default true,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_app_settings_updated_at
  before update on public.app_settings
  for each row execute function public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 10. jobs (Postgres-backed queue polled by standalone Python worker)
-- ----------------------------------------------------------------------------
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  job_type text not null
    check (job_type in ('transcribe', 'find_clips', 'export_clip', 'animate_clip', 'generate_thumbnail')),
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'completed', 'failed', 'cancelled')),
  priority integer not null default 100,
  payload jsonb not null default '{}'::jsonb,
  result jsonb not null default '{}'::jsonb,
  progress integer not null default 0 check (progress between 0 and 100),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 3 check (max_attempts between 1 and 10),
  locked_by text,
  locked_at timestamptz,
  available_at timestamptz not null default timezone('utc', now()),
  credit_idempotency_key text,
  credit_cost integer not null default 0 check (credit_cost >= 0),
  error_message text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  started_at timestamptz,
  completed_at timestamptz
);

create index if not exists idx_jobs_poll
  on public.jobs (status, priority asc, available_at asc, created_at asc)
  where status = 'queued';
create index if not exists idx_jobs_user_created
  on public.jobs (user_id, created_at desc);

create trigger trg_jobs_updated_at
  before update on public.jobs
  for each row execute function public.handle_updated_at();
