-- ============================================================================
-- Migration: 20261225_incoming_mandates_property_meta.sql
-- Purpose:   POPIA-safe SECURITY DEFINER RPC returning the authenticated
--            manager's incoming mandates (active, pending, expired, revoked
--            for manager_user_id, plus pending invites matching JWT email)
--            joined with ONLY property title and city.
-- Security:  Zero direct SELECT RLS on public.properties for managers.
--            Never exposes street address, tenant PII, or owner financials.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_incoming_mandates_with_property()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_email text;
  v_result jsonb;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', '')));

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'owner_user_id', m.owner_user_id,
        'property_id', m.property_id,
        'manager_user_id', m.manager_user_id,
        'manager_email', m.manager_email,
        'access_level', m.access_level,
        'status', m.status,
        'collection_model', m.collection_model,
        'commission_basis', m.commission_basis,
        'commission_percent', m.commission_percent,
        'fixed_monthly_fee_zar', m.fixed_monthly_fee_zar,
        'vat_applicable', m.vat_applicable,
        'starts_at', to_char(m.starts_at, 'YYYY-MM-DD'),
        'expires_at', to_char(m.expires_at, 'YYYY-MM-DD'),
        'revoked_at', m.revoked_at,
        'invite_token', m.invite_token,
        'created_at', m.created_at,
        'updated_at', m.updated_at,
        'property_title', nullif(trim(p.title), ''),
        'property_city', nullif(trim(p.city), '')
      )
      ORDER BY m.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM public.property_mandates m
  LEFT JOIN public.properties p
    ON p.user_id = m.owner_user_id
   AND p.id = m.property_id
  WHERE m.manager_user_id = v_uid
     OR (
       m.status = 'pending'
       AND length(v_email) > 0
       AND lower(m.manager_email) = v_email
     );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_incoming_mandates_with_property() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_incoming_mandates_with_property() TO authenticated;

NOTIFY pgrst, 'reload schema';
