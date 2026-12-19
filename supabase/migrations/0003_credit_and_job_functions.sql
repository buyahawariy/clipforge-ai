-- ============================================================================
-- CLIPFORGE AI — Stage 1: Atomic Idempotent Credit Ledger & Job Queue RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- deduct_credits: Idempotent credit deduction with row lock (never double-charge)
-- Called server-side (service_role) or inside a trusted server handler.
-- ----------------------------------------------------------------------------
create or replace function public.deduct_credits(
  p_user_id uuid,
  p_amount integer,
  p_reason text,
  p_idempotency_key text,
  p_reference_type text default null,
  p_reference_id uuid default null,
  p_metadata jsonb default '{}'::jsonb
)
returns table (
  tx_id uuid,
  balance_after integer,
  already_processed boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.credit_transactions%rowtype;
  v_current_balance integer;
  v_new_balance integer;
  v_tx_id uuid;
begin
  if p_amount <= 0 then
    raise exception 'Deduction amount must be positive';
  end if;

  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) < 4 then
    raise exception 'A valid idempotency_key is required';
  end if;

  -- Lock the profile row first to serialize concurrent deductions for this user
  select credit_balance
    into v_current_balance
    from public.profiles
   where id = p_user_id
   for update;

  if not found then
    raise exception 'Profile not found for user %', p_user_id;
  end if;

  -- Return existing ledger row if idempotency_key was already charged
  select *
    into v_existing
    from public.credit_transactions
   where idempotency_key = p_idempotency_key
   limit 1;

  if found then
    return query select v_existing.id, v_existing.balance_after, true;
    return;
  end if;

  if v_current_balance < p_amount then
    raise exception 'INSUFFICIENT_CREDITS: balance %, required %', v_current_balance, p_amount;
  end if;

  v_new_balance := v_current_balance - p_amount;

  update public.profiles
     set credit_balance = v_new_balance
   where id = p_user_id;

  insert into public.credit_transactions (
    user_id,
    amount,
    balance_after,
    tx_type,
    reason,
    reference_type,
    reference_id,
    idempotency_key,
    metadata
  )
  values (
    p_user_id,
    -p_amount,
    v_new_balance,
    'deduct',
    p_reason,
    p_reference_type,
    p_reference_id,
    p_idempotency_key,
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into v_tx_id;

  return query select v_tx_id, v_new_balance, false;
end;
$$;

-- ----------------------------------------------------------------------------
-- refund_credits: Idempotent refund honoring app_settings.refund_policy
-- ----------------------------------------------------------------------------
create or replace function public.refund_credits(
  p_user_id uuid,
  p_original_idempotency_key text,
  p_reason text default 'Automatic refund on job failure',
  p_force boolean default false
)
returns table (
  tx_id uuid,
  balance_after integer,
  refunded boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_orig public.credit_transactions%rowtype;
  v_refund_key text := 'refund:' || p_original_idempotency_key;
  v_existing public.credit_transactions%rowtype;
  v_current_balance integer;
  v_new_balance integer;
  v_tx_id uuid;
  v_refund_enabled boolean := true;
begin
  select coalesce((value->>'refund_on_failure')::boolean, true)
    into v_refund_enabled
    from public.app_settings
   where key = 'refund_policy'
   limit 1;

  if not v_refund_enabled and not p_force then
    select credit_balance into v_current_balance from public.profiles where id = p_user_id;
    return query select null::uuid, coalesce(v_current_balance, 0), false;
    return;
  end if;

  select credit_balance
    into v_current_balance
    from public.profiles
   where id = p_user_id
   for update;

  if not found then
    raise exception 'Profile not found for user %', p_user_id;
  end if;

  select *
    into v_existing
    from public.credit_transactions
   where idempotency_key = v_refund_key
   limit 1;

  if found then
    return query select v_existing.id, v_existing.balance_after, false;
    return;
  end if;

  select *
    into v_orig
    from public.credit_transactions
   where idempotency_key = p_original_idempotency_key
     and user_id = p_user_id
     and tx_type = 'deduct'
   limit 1;

  if not found then
    return query select null::uuid, v_current_balance, false;
    return;
  end if;

  v_new_balance := v_current_balance + abs(v_orig.amount);

  update public.profiles
     set credit_balance = v_new_balance
   where id = p_user_id;

  insert into public.credit_transactions (
    user_id,
    amount,
    balance_after,
    tx_type,
    reason,
    reference_type,
    reference_id,
    idempotency_key,
    metadata
  )
  values (
    p_user_id,
    abs(v_orig.amount),
    v_new_balance,
    'refund',
    p_reason,
    v_orig.reference_type,
    v_orig.reference_id,
    v_refund_key,
    jsonb_build_object('original_tx_id', v_orig.id, 'original_key', p_original_idempotency_key)
  )
  returning id into v_tx_id;

  return query select v_tx_id, v_new_balance, true;
end;
$$;

-- ----------------------------------------------------------------------------
-- claim_next_job: Atomic queue pop for concurrent Python workers
-- ----------------------------------------------------------------------------
create or replace function public.claim_next_job(
  p_worker_id text,
  p_job_types text[] default null
)
returns setof public.jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job_id uuid;
begin
  select j.id
    into v_job_id
    from public.jobs j
   where j.status = 'queued'
     and j.available_at <= timezone('utc', now())
     and j.attempts < j.max_attempts
     and (p_job_types is null or j.job_type = any(p_job_types))
   order by j.priority asc, j.available_at asc, j.created_at asc
   for update skip locked
   limit 1;

  if v_job_id is null then
    return;
  end if;

  return query
  update public.jobs
     set status = 'processing',
         attempts = attempts + 1,
         locked_by = p_worker_id,
         locked_at = timezone('utc', now()),
         started_at = coalesce(started_at, timezone('utc', now()))
   where id = v_job_id
   returning *;
end;
$$;

-- ----------------------------------------------------------------------------
-- fail_job_with_retry: Retries with backoff, or marks failed + auto-refunds
-- ----------------------------------------------------------------------------
create or replace function public.fail_job_with_retry(
  p_job_id uuid,
  p_error_message text
)
returns public.jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.jobs%rowtype;
  v_backoff_seconds integer;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Job % not found', p_job_id;
  end if;

  if v_job.attempts < v_job.max_attempts then
    v_backoff_seconds := power(2, v_job.attempts)::integer * 15;
    update public.jobs
       set status = 'queued',
           locked_by = null,
           locked_at = null,
           available_at = timezone('utc', now()) + make_interval(secs => v_backoff_seconds),
           error_message = p_error_message
     where id = p_job_id
     returning * into v_job;
  else
    update public.jobs
       set status = 'failed',
           locked_by = null,
           locked_at = null,
           error_message = p_error_message,
           completed_at = timezone('utc', now())
     where id = p_job_id
     returning * into v_job;

    if v_job.credit_idempotency_key is not null and v_job.credit_cost > 0 then
      perform public.refund_credits(
        v_job.user_id,
        v_job.credit_idempotency_key,
        'Auto-refund after job failure: ' || v_job.job_type
      );
    end if;
  end if;

  return v_job;
end;
$$;

-- Restrict privileged RPCs to service_role only (prevent client spoofing)
revoke all on function public.deduct_credits(uuid, integer, text, text, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.refund_credits(uuid, text, text, boolean) from public, anon, authenticated;
revoke all on function public.claim_next_job(text, text[]) from public, anon, authenticated;
revoke all on function public.fail_job_with_retry(uuid, text) from public, anon, authenticated;

grant execute on function public.deduct_credits(uuid, integer, text, text, text, uuid, jsonb) to service_role;
grant execute on function public.refund_credits(uuid, text, text, boolean) to service_role;
grant execute on function public.claim_next_job(text, text[]) to service_role;
grant execute on function public.fail_job_with_retry(uuid, text) to service_role;
