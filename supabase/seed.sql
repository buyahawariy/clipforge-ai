-- ============================================================================
-- CLIPFORGE AI — Default App Settings Seed
-- ============================================================================

insert into public.app_settings (key, value, description, is_public)
values
  (
    'credit_costs',
    '{
      "signup_bonus_credits": 50,
      "transcribe_per_minute": 1,
      "ai_clip_finder": 2,
      "export_clip_mp4": 2,
      "animate_luma_ray_2_per_sec": 4,
      "animate_luma_ray_flash_2_per_sec": 2,
      "animate_runway_per_sec": 5
    }'::jsonb,
    'Admin-configurable credit costs for transcription, AI clipping, exports, and video-to-animation.',
    true
  ),
  (
    'refund_policy',
    '{
      "refund_on_failure": true,
      "allow_manual_refund_requests": true
    }'::jsonb,
    'Controls automatic credit refunds when background jobs fail permanently.',
    true
  ),
  (
    'upload_limits',
    '{
      "max_file_size_mb": 500,
      "max_duration_seconds": 7200,
      "allowed_mime_types": ["video/mp4", "video/quicktime", "video/webm"]
    }'::jsonb,
    'Validation limits for source video uploads.',
    true
  ),
  (
    'animation_limits',
    '{
      "luma": {
        "max_size_mb": 100,
        "models": {
          "ray-2": { "max_duration_seconds": 10, "label": "Ray 2 (Cinema Quality)" },
          "ray-flash-2": { "max_duration_seconds": 15, "label": "Ray Flash 2 (Faster)" }
        },
        "modes": [
          "adhere_1", "adhere_2", "adhere_3",
          "flex_1", "flex_2", "flex_3",
          "reimagine_1", "reimagine_2", "reimagine_3"
        ]
      },
      "runway": {
        "max_size_mb": 100,
        "models": {
          "aleph2": { "max_duration_seconds": 30, "label": "Runway Aleph 2 (Planned)" }
        },
        "modes": ["default"]
      }
    }'::jsonb,
    'Provider duration, size, and mode limits enforced before third-party upload.',
    true
  )
on conflict (key) do update
  set value = excluded.value,
      description = excluded.description;
