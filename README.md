# CLIPFORGE AI

**CLIPFORGE AI** is an AI video clipper SaaS (inspired by Opus Clip) with an integrated **Video-to-Animation** studio.

- **Web App:** Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui-style components — deployable to **Cloudflare Workers + Static Assets** via `@opennextjs/cloudflare` (recommended modern replacement for legacy `@cloudflare/next-on-pages`).
- **Database, Auth, Storage & Job Queue:** Supabase (Postgres with strict RLS, Supabase Auth, Supabase Storage resumable uploads via TUS, and an atomic `jobs` queue table).
- **Video Processing Worker:** Standalone Python worker (`worker/`) using **FFmpeg** and **faster-whisper** (with optional MediaPipe face-tracked 9:16 reframing). Never runs FFmpeg or Whisper inside serverless functions.
- **Provider Abstractions:** Pluggable Speech-to-Text, LLM Clip Selection (Gemini or any OpenAI-compatible API), and Video-to-Video Animation (**Luma Modify Video** real integration + **Runway `video_to_video`** adapter interface).

> **Honest Status & Demo Mode:** If Supabase or AI provider API keys are missing from the environment, the app displays an explicit **Setup Required** screen/banner and clearly labeled **Demo Data**. No API call is ever faked as succeeding.

---

## Architecture Overview

```text
Browser (Next.js App Router on Cloudflare)
   │
   ├── Resumable TUS Upload ──► Supabase Storage (videos, thumbnails, exports, references)
   ├── Auth & RLS Queries   ──► Supabase Postgres (profiles, projects, video_assets,
   │                                              transcripts, clips, animation_jobs,
   │                                              export_jobs, credit_transactions,
   │                                              app_settings, jobs)
   └── Server Route Handlers ─► Provider APIs (server-side only):
                                  • LLM Clip Finder (Gemini / OpenAI-compatible)
                                  • Luma Modify Video (ray-2 / ray-flash-2) + Webhook
                                  • Runway video_to_video (adapter interface)

Standalone Python Worker (Docker / VPS / Local GPU/CPU)
   │
   └── Polls public.jobs via claim_next_job() RPC (FOR UPDATE SKIP LOCKED)
         • transcribe      → FFmpeg audio extract → faster-whisper word timestamps
         • find_clips      → LLM clip selection + real sentence boundary snapping
         • export_clip     → FFmpeg trim + face-tracked/manual crop + ASS captions + watermark
         • animate_clip    → Duration/size check → Luma/Runway submit → poll → save MP4
```

---

## Repository Structure

```text
clipforge-ai/
├── .env.example                 # Root environment variables template
├── .github/workflows/ci.yml     # CI: typecheck, Next.js build, Python worker unit tests
├── open-next.config.ts          # @opennextjs/cloudflare adapter configuration
├── wrangler.jsonc               # Cloudflare Workers + Static Assets deployment config
├── THIRD_PARTY_NOTICES.md       # MIT notices for adapted architectural concepts
├── supabase/
│   ├── migrations/
│   │   ├── 0001_initial_schema.sql
│   │   ├── 0002_rls_policies.sql
│   │   └── 0003_credit_and_job_functions.sql
│   ├── seed.sql
│   └── tests/verify_schema.py
├── src/                         # Next.js App Router web app
│   ├── app/
│   ├── components/
│   └── lib/
└── worker/                      # Standalone Python video worker
    ├── Dockerfile
    ├── requirements.txt
    ├── .env.example
    ├── worker.py
    ├── api.py
    ├── pipeline/
    ├── providers/
    └── tests/
```

---

## Setup Steps

### 1. Supabase Setup
1. Create a new Supabase project at https://supabase.com.
2. In **SQL Editor**, run these files in order:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_policies.sql`
   - `supabase/migrations/0003_credit_and_job_functions.sql`
   - `supabase/seed.sql`
3. In **Storage**, verify these private buckets were created (or create them if your project restricts SQL inserts to `storage.buckets`):
   - `videos` (max 500 MB, MP4/MOV/WebM)
   - `thumbnails` (max 10 MB, JPEG/PNG/WebP)
   - `exports` (max 500 MB, MP4/SRT)
   - `animation-references` (max 20 MB, JPEG/PNG/WebP)
   - `animations` (max 200 MB, MP4)
4. Copy your Project URL, `anon` key, and `service_role` key into `.env.local` and `worker/.env`.
5. (Optional) Promote your account to admin in SQL:
   ```sql
   update public.profiles set is_admin = true where email = 'you@example.com';
   ```

### 2. Web App Local Development
```bash
npm install
cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
npm run dev
```
Open http://localhost:3000.

### 3. Python Worker Setup
FFmpeg and faster-whisper run strictly inside `worker/` (never on Vercel/Cloudflare).
```bash
cd worker
cp .env.example .env
# Fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, LLM keys, LUMA_API_KEY
pip install -r requirements.txt
python worker.py
```
Or with Docker:
```bash
cd worker
docker build -t clipforge-worker .
docker run --env-file .env clipforge-worker
```
Optional FastAPI health/inspection server:
```bash
uvicorn api:app --host 0.0.0.0 --port 8080
```

### 4. Provider API Keys
| Key | Where | Purpose |
|-----|-------|---------|
| `LLM_PROVIDER` | Web + Worker | `gemini` or `openai_compatible` |
| `GEMINI_API_KEY` | Web + Worker | Google Gemini clip selection |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | Web + Worker | Any OpenAI-compatible API (OpenAI, OpenRouter, Ollama, LM Studio, vLLM) |
| `STT_PROVIDER` / `WHISPER_MODEL` | Worker | `faster_whisper` (`tiny`, `base`, `small`, `medium`, `large-v3`) |
| `LUMA_API_KEY` | Web + Worker | Luma Dream Machine Modify Video (`ray-2` max 10s, `ray-flash-2` max 15s, max 100 MB) |
| `LUMA_WEBHOOK_SECRET` | Web | Optional shared secret for `/api/webhooks/luma?token=...` |
| `RUNWAY_API_KEY` | Web + Worker | Optional future Runway `video_to_video` adapter |

### 5. Deploy Web App to Cloudflare (Workers + Static Assets / Pages)
This repository uses **`@opennextjs/cloudflare`**, Cloudflare's officially supported adapter for Next.js App Router (replacing the legacy `@cloudflare/next-on-pages`).

**Option A — Deploy via Wrangler CLI:**
```bash
npm install
npx wrangler login
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put LUMA_API_KEY
# Add NEXT_PUBLIC_* vars in wrangler.jsonc or Cloudflare Dashboard build vars
npm run cf:deploy
```

**Option B — Connect GitHub Repo in Cloudflare Dashboard:**
1. Push this repo to GitHub.
2. In Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import a repository**.
3. Select `clipforge-ai`.
4. Build command: `npm run cf:build`
5. Deploy command: `npx wrangler deploy`
6. Add environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`) and secrets (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `LUMA_API_KEY`, `LUMA_WEBHOOK_SECRET`).

---

## Testing
```bash
# Schema & SQL integrity checks
python supabase/tests/verify_schema.py

# Python worker unit tests
python -m unittest discover -s worker/tests -v

# Web app typecheck & build
npm run typecheck
npm run build
```

---

## Security & Privacy Notes
- All third-party AI calls (LLM, Luma, Runway) execute **server-side only**.
- Row Level Security (RLS) isolates every table per `auth.uid()`.
- Credit deductions use an **idempotent ledger** (`idempotency_key` unique constraint + `FOR UPDATE` row locking) so a job can never be charged twice, and failures can automatically refund based on `app_settings`.
- Video-to-Animation requires explicit **user consent** before sending source media to any external provider.

## Licenses
See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
