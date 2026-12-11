-- ============================================================================
-- P2 Hardening Migration: DB-08 (GIN-indexable lease lookup) & SEC-V2-05 (POPIA)
-- Date: 2026-12-11
-- Idempotent: Safe to re-run via Supabase SQL Editor, MCP, or `supabase db push`
-- ============================================================================

-- 1. GIN jsonb_path_ops indexes on properties.leases and properties.archived_leases
--    so `@>` containment lookups in get_public_tenant_statement avoid full-table scans.
CREATE INDEX IF NOT EXISTS idx_properties_leases_gin
  ON public.properties USING gin (leases jsonb_path_ops);

CREATE INDEX IF NOT EXISTS idx_properties_archived_leases_gin
  ON public.properties USING gin (archived_leases jsonb_path_ops);

-- 2. Update get_public_tenant_statement:
--    - Queries leases and archived_leases via separate GIN-indexable `@>` containment checks
--      instead of concatenating `leases || archived_leases` inside jsonb_array_elements.
--    - Preserves `SET search_path = public, pg_temp`, token-first matching, and demo fallback.
--    - Omits `registration_or_id` from v_landlord (POPIA minimization; unused by TenantStatementViewer).
CREATE OR REPLACE FUNCTION public.get_public_tenant_statement(p_lease_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_property RECORD;
  v_lease JSONB;
  v_landlord JSONB;
  v_token_filter JSONB;
  v_id_filter JSONB;
  v_is_demo_id BOOLEAN;
  v_result JSONB;
BEGIN
  IF p_lease_id IS NULL OR length(trim(p_lease_id)) = 0 THEN
    RETURN NULL;
  END IF;

  v_token_filter := jsonb_build_array(jsonb_build_object('statementToken', p_lease_id));
  v_id_filter := jsonb_build_array(jsonb_build_object('id', p_lease_id));
  v_is_demo_id := p_lease_id IN ('lease-1', 'lease-2', 'lease-3', 'lease-4');

  -- A. Primary token-based lookup on active leases (GIN-indexable `@>`)
  SELECT p.*, elem AS matched_lease
  INTO v_property
  FROM public.properties p,
       LATERAL jsonb_array_elements(COALESCE(p.leases, '[]'::jsonb)) elem
  WHERE p.leases @> v_token_filter
    AND elem->>'statementToken' = p_lease_id
  LIMIT 1;

  -- B. Token-based lookup on archived leases (GIN-indexable `@>`)
  IF NOT FOUND THEN
    SELECT p.*, elem AS matched_lease
    INTO v_property
    FROM public.properties p,
         LATERAL jsonb_array_elements(COALESCE(p.archived_leases, '[]'::jsonb)) elem
    WHERE p.archived_leases @> v_token_filter
      AND elem->>'statementToken' = p_lease_id
    LIMIT 1;
  END IF;

  -- C. Legacy / demo fallback by lease id (only when no statementToken is set, or demo ID)
  IF NOT FOUND THEN
    SELECT p.*, elem AS matched_lease
    INTO v_property
    FROM public.properties p,
         LATERAL jsonb_array_elements(COALESCE(p.leases, '[]'::jsonb)) elem
    WHERE p.leases @> v_id_filter
      AND elem->>'id' = p_lease_id
      AND (
        v_is_demo_id
        OR elem->>'statementToken' IS NULL
        OR elem->>'statementToken' = ''
      )
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    SELECT p.*, elem AS matched_lease
    INTO v_property
    FROM public.properties p,
         LATERAL jsonb_array_elements(COALESCE(p.archived_leases, '[]'::jsonb)) elem
    WHERE p.archived_leases @> v_id_filter
      AND elem->>'id' = p_lease_id
      AND (
        v_is_demo_id
        OR elem->>'statementToken' IS NULL
        OR elem->>'statementToken' = ''
      )
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_lease := v_property.matched_lease;

  -- POPIA-minimized landlord payload (omits registration_or_id)
  SELECT jsonb_build_object(
    'entity_name', pr.entity_name,
    'trading_as', pr.trading_as,
    'contact_number', pr.contact_number,
    'email', pr.email,
    'website', pr.website,
    'physical_address', pr.physical_address,
    'logo_base64', pr.logo_base64,
    'bank_name', pr.bank_name,
    'account_holder', pr.account_holder,
    'account_number', pr.account_number,
    'account_type', pr.account_type,
    'branch_code', pr.branch_code,
    'swift_code', pr.swift_code,
    'remittance_instructions', pr.remittance_instructions
  )
  INTO v_landlord
  FROM public.profiles pr
  WHERE pr.user_id = v_property.user_id
  LIMIT 1;

  v_result := jsonb_build_object(
    'property', jsonb_build_object(
      'id', v_property.id,
      'title', v_property.title,
      'address', v_property.address,
      'city', v_property.city,
      'property_type', v_property.property_type,
      'agency_name', v_property.agency_name,
      'agency_contact', v_property.agency_contact,
      'monthly_gross_rent_zar', v_property.monthly_gross_rent_zar,
      'arrears_opening_balance_zar', v_property.arrears_opening_balance_zar,
      'arrears_write_offs', COALESCE(v_property.arrears_write_offs, '[]'::jsonb),
      'payment_records', COALESCE(v_property.payment_records, '[]'::jsonb),
      'utility_statements', COALESCE(v_property.utility_statements, '[]'::jsonb),
      'meter_readings', COALESCE(v_property.meter_readings, '[]'::jsonb),
      'meter_registry', COALESCE(v_property.meter_registry, '[]'::jsonb)
    ),
    'lease', v_lease,
    'landlord', COALESCE(v_landlord, '{}'::jsonb)
  );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_tenant_statement(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_tenant_statement(TEXT) TO anon, authenticated;
