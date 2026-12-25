-- ============================================================================
-- Migration: 20261231_persistent_rate_limits.sql
-- Purpose:   Fix P1-2 — Persistent Postgres sliding-window rate limiting across
--            serverless Vercel lambdas for all email Server Actions.
-- Security:  - public.rate_limit_events has RLS enabled and ZERO privileges for
--              PUBLIC, anon, and authenticated.
--            - public.consume_rate_limit is SECURITY DEFINER with
--              SET search_path = public, pg_temp and executable strictly by
--              service_role.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.rate_limit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bucket_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_events_bucket_created
  ON public.rate_limit_events (bucket_key, created_at DESC);

ALTER TABLE public.rate_limit_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.rate_limit_events FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_bucket_key text,
  p_max_requests integer,
  p_window_seconds integer
)
RETURNS TABLE (
  allowed boolean,
  remaining integer,
  retry_after_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_key text;
  v_now timestamptz;
  v_cutoff timestamptz;
  v_count integer;
  v_oldest timestamptz;
  v_retry integer;
BEGIN
  v_key := left(trim(coalesce(p_bucket_key, '')), 256);
  IF v_key = '' THEN
    RAISE EXCEPTION 'bucket_key must be non-empty.' USING ERRCODE = '22023';
  END IF;

  IF p_max_requests IS NULL OR p_max_requests <= 0 THEN
    RAISE EXCEPTION 'max_requests must be greater than zero.' USING ERRCODE = '22023';
  END IF;

  IF p_window_seconds IS NULL OR p_window_seconds <= 0 THEN
    RAISE EXCEPTION 'window_seconds must be greater than zero.' USING ERRCODE = '22023';
  END IF;

  -- Serialize concurrent requests per bucket across serverless instances
  PERFORM pg_advisory_xact_lock(hashtext(v_key));

  v_now := clock_timestamp();
  v_cutoff := v_now - make_interval(secs => p_window_seconds);

  -- Auto-prune expired rows for this bucket
  DELETE FROM public.rate_limit_events
  WHERE bucket_key = v_key
    AND created_at < v_cutoff;

  SELECT count(*)::integer, min(created_at)
  INTO v_count, v_oldest
  FROM public.rate_limit_events
  WHERE bucket_key = v_key
    AND created_at >= v_cutoff;

  IF COALESCE(v_count, 0) < p_max_requests THEN
    INSERT INTO public.rate_limit_events (bucket_key, created_at)
    VALUES (v_key, v_now);

    RETURN QUERY
      SELECT true, (p_max_requests - COALESCE(v_count, 0) - 1)::integer, 0::integer;
  ELSE
    v_retry := GREATEST(
      1,
      COALESCE(
        CEIL(EXTRACT(EPOCH FROM ((v_oldest + make_interval(secs => p_window_seconds)) - v_now)))::integer,
        1
      )
    );

    RETURN QUERY
      SELECT false, 0::integer, v_retry;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) TO service_role;

NOTIFY pgrst, 'reload schema';
