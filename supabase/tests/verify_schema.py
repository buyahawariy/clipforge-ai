"""Structural verification test for CLIPFORGE AI Supabase SQL migrations."""

from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"
SEED = ROOT / "seed.sql"

REQUIRED_TABLES = [
    "profiles",
    "projects",
    "video_assets",
    "transcripts",
    "clips",
    "animation_jobs",
    "export_jobs",
    "credit_transactions",
    "app_settings",
    "jobs",
]

REQUIRED_RPCS = [
    "deduct_credits",
    "refund_credits",
    "claim_next_job",
    "fail_job_with_retry",
]


def main() -> int:
    sql_files = sorted(MIGRATIONS.glob("*.sql"))
    assert len(sql_files) >= 3, f"Expected >= 3 migrations, found {len(sql_files)}"

    schema_sql = (MIGRATIONS / "0001_initial_schema.sql").read_text(encoding="utf-8")
    rls_sql = (MIGRATIONS / "0002_rls_policies.sql").read_text(encoding="utf-8")
    rpc_sql = (MIGRATIONS / "0003_credit_and_job_functions.sql").read_text(encoding="utf-8")
    seed_sql = SEED.read_text(encoding="utf-8")

    # Check all required tables exist
    for tbl in REQUIRED_TABLES:
        pattern = rf"create table if not exists public\.{tbl}\b"
        assert re.search(pattern, schema_sql), f"Missing table definition: public.{tbl}"

    # Check RLS enabled on all required tables
    for tbl in REQUIRED_TABLES:
        pattern = rf"alter table public\.{tbl} enable row level security;"
        assert re.search(pattern, rls_sql), f"Missing RLS enable for: public.{tbl}"

    # Check idempotency constraint on credit_transactions
    assert "idempotency_key text not null unique" in schema_sql, (
        "credit_transactions.idempotency_key must be UNIQUE"
    )

    # Check all RPCs defined and locked down to service_role
    for fn in REQUIRED_RPCS:
        assert f"function public.{fn}(" in rpc_sql, f"Missing RPC: {fn}"
        assert f"revoke all on function public.{fn}(" in rpc_sql, (
            f"RPC {fn} must revoke public/anon/authenticated execute"
        )
        assert f"grant execute on function public.{fn}(" in rpc_sql, (
            f"RPC {fn} must grant execute to service_role"
        )

    # Check FOR UPDATE SKIP LOCKED for atomic job queue claiming
    assert "for update skip locked" in rpc_sql.lower(), (
        "claim_next_job must use FOR UPDATE SKIP LOCKED"
    )

    # Check Luma limits seeded accurately
    assert '"max_duration_seconds": 10' in seed_sql, "ray-2 max duration must be 10s"
    assert '"max_duration_seconds": 15' in seed_sql, "ray-flash-2 max duration must be 15s"
    assert '"max_size_mb": 100' in seed_sql, "Luma max size must be 100 MB"

    # Check all 5 private buckets
    for bucket in ["videos", "thumbnails", "exports", "animation-references", "animations"]:
        assert f"'{bucket}', '{bucket}', false" in rls_sql, f"Missing private bucket: {bucket}"

    # Check balanced dollar quotes in every SQL file
    for f in [*sql_files, SEED]:
        content = f.read_text(encoding="utf-8")
        count = content.count("$$")
        assert count % 2 == 0, f"Unbalanced $$ quotes in {f.name}: {count}"

    print(f"OK: Verified {len(REQUIRED_TABLES)} tables, RLS, {len(REQUIRED_RPCS)} RPCs, 5 buckets, and seed.sql")
    return 0


if __name__ == "__main__":
    sys.exit(main())
