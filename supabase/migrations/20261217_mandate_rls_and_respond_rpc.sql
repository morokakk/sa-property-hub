-- ============================================================================
-- Property Manager Fix: User-JWT Audit INSERT RLS & respond_to_property_mandate RPC
-- Migration: 20261217_mandate_rls_and_respond_rpc.sql
-- Idempotent: Safe to re-run via Supabase MCP, SQL Editor, or `supabase db push`
-- ============================================================================
-- Ensures Owner + Manager mandate flows work end-to-end using the authenticated
-- user's JWT even when SUPABASE_SERVICE_ROLE_KEY is not configured in Vercel.

-- 1. Allow authenticated Owners and active Managers to insert audit/alert rows for their own actions
GRANT INSERT ON public.mandate_activity_and_notifications TO authenticated;

DROP POLICY IF EXISTS mandate_activity_actor_insert ON public.mandate_activity_and_notifications;
CREATE POLICY mandate_activity_actor_insert
  ON public.mandate_activity_and_notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = actor_user_id
    AND (
      (SELECT auth.uid()) = owner_user_id
      OR EXISTS (
        SELECT 1
        FROM public.property_mandates m
        WHERE m.id = mandate_id
          AND m.manager_user_id = (SELECT auth.uid())
      )
    )
  );

-- 2. SECURITY DEFINER RPC so invited Managers can accept/decline pending mandates under their own JWT
CREATE OR REPLACE FUNCTION public.respond_to_property_mandate(
  p_mandate_id uuid,
  p_decision text,
  p_invite_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_email text;
  v_mandate public.property_mandates%ROWTYPE;
  v_updated public.property_mandates%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', '')));

  IF v_uid IS NULL OR length(v_email) = 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Your account must have a verified email to respond to a mandate.'
    );
  END IF;

  IF p_decision NOT IN ('accept', 'decline') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid decision.');
  END IF;

  SELECT *
  INTO v_mandate
  FROM public.property_mandates
  WHERE id = p_mandate_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Mandate invitation not found.');
  END IF;

  IF v_mandate.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'This mandate invitation is no longer pending.');
  END IF;

  IF lower(trim(v_mandate.manager_email)) <> v_email THEN
    RETURN jsonb_build_object('success', false, 'error', 'This invitation was issued to a different email address.');
  END IF;

  IF p_invite_token IS NOT NULL AND length(p_invite_token) > 0 AND v_mandate.invite_token <> p_invite_token THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid invitation token.');
  END IF;

  IF p_decision = 'accept' AND v_mandate.expires_at < CURRENT_DATE THEN
    RETURN jsonb_build_object('success', false, 'error', 'This mandate invitation has already expired.');
  END IF;

  IF p_decision = 'accept' THEN
    UPDATE public.property_mandates
    SET manager_user_id = v_uid,
        status = 'active',
        updated_at = now()
    WHERE id = p_mandate_id
    RETURNING * INTO v_updated;
  ELSE
    UPDATE public.property_mandates
    SET status = 'revoked',
        revoked_at = now(),
        updated_at = now()
    WHERE id = p_mandate_id
    RETURNING * INTO v_updated;
  END IF;

  INSERT INTO public.mandate_activity_and_notifications (
    mandate_id,
    owner_user_id,
    property_id,
    actor_user_id,
    kind,
    category,
    title,
    payload,
    status
  ) VALUES (
    v_updated.id,
    v_updated.owner_user_id,
    v_updated.property_id,
    v_uid,
    'audit',
    CASE WHEN p_decision = 'accept' THEN 'mandate_accepted' ELSE 'mandate_declined' END,
    CASE WHEN p_decision = 'accept'
      THEN 'Mandate accepted by ' || v_email
      ELSE 'Mandate declined by ' || v_email
    END,
    '{}'::jsonb,
    'resolved'
  );

  RETURN jsonb_build_object('success', true, 'mandate', to_jsonb(v_updated));
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_property_mandate(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_property_mandate(uuid, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
