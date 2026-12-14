-- ============================================================================
-- Property Manager Phase 0 Hardening: Restore POPIA Scrubbing & Lease Filtering
-- Migration: 20261215_restore_tenant_statement_popia_scrub.sql
-- Idempotent: Safe to re-run via Supabase MCP, SQL Editor, or `supabase db push`
-- ============================================================================
-- Restores the 20261020 POPIA lease scrubbing (`vettingScorecard`,
-- `guarantorContact`, `deedOfSuretyshipRef`, `statementToken`), strict lease-ID
-- filtering of `payment_records` and sanitized `arrears_write_offs`, and
-- top-level payload parity for TenantStatementViewer while preserving the
-- 20261211 GIN-indexable `@>` containment lookup and landlord POPIA minimization.

CREATE OR REPLACE FUNCTION public.get_public_tenant_statement(p_lease_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_property RECORD;
  v_lease JSONB;
  v_lease_id TEXT;
  v_landlord JSONB;
  v_payments JSONB;
  v_sanitized_write_offs JSONB;
  v_statements JSONB;
  v_readings JSONB;
  v_token_filter JSONB;
  v_id_filter JSONB;
  v_is_demo_id BOOLEAN;
  v_is_single_lease_property BOOLEAN;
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

  -- C. Legacy / demo fallback by lease id on active leases (only when no statementToken is set, or demo ID)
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

  -- D. Legacy / demo fallback by lease id on archived leases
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
  IF v_lease IS NULL THEN
    RETURN NULL;
  END IF;

  v_lease_id := v_lease->>'id';

  -- Restore POPIA scrubbing of confidential tenant vetting, guarantor contact, suretyship ref, and capability token
  v_lease := v_lease - 'vettingScorecard' - 'guarantorContact' - 'deedOfSuretyshipRef' - 'statementToken';

  -- Only allow legacy null-leaseId fallback when the property has at most 1 total lease (prevents cross-tenant leakage)
  v_is_single_lease_property := (
    jsonb_array_length(COALESCE(v_property.leases, '[]'::jsonb))
    + jsonb_array_length(COALESCE(v_property.archived_leases, '[]'::jsonb))
  ) <= 1;

  -- Filter payment_records strictly to the matched lease
  SELECT COALESCE(jsonb_agg(p), '[]'::jsonb)
  INTO v_payments
  FROM jsonb_array_elements(COALESCE(v_property.payment_records, '[]'::jsonb)) AS p
  WHERE p->>'leaseId' = v_lease_id
     OR (p->>'leaseId' IS NULL AND v_is_single_lease_property);

  -- Filter and sanitize arrears_write_offs strictly to the matched lease (omits internal reason/notes)
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', w->>'id',
      'leaseId', w->>'leaseId',
      'date', w->>'date',
      'amountZAR', (w->>'amountZAR')::numeric,
      'allocations', COALESCE(w->'allocations', '[]'::jsonb),
      'createdAt', w->>'createdAt'
    )
  ), '[]'::jsonb)
  INTO v_sanitized_write_offs
  FROM jsonb_array_elements(COALESCE(v_property.arrears_write_offs, '[]'::jsonb)) AS w
  WHERE w->>'leaseId' = v_lease_id
     OR (w->>'leaseId' IS NULL AND v_is_single_lease_property);

  -- POPIA-minimized landlord payload (omits registration_or_id)
  SELECT jsonb_build_object(
    'entity_name', COALESCE(pr.entity_name, 'Property Landlord'),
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

  IF v_landlord IS NULL THEN
    v_landlord := jsonb_build_object('entity_name', 'Property Landlord');
  END IF;

  v_statements := COALESCE(v_property.utility_statements, '[]'::jsonb);
  v_readings := COALESCE(v_property.meter_readings, '[]'::jsonb);

  v_result := jsonb_build_object(
    'lease', v_lease,
    'property', jsonb_build_object(
      'id', v_property.id,
      'title', v_property.title,
      'address', v_property.address,
      'city', v_property.city,
      'property_type', v_property.property_type,
      'utility_type', v_property.utility_type,
      'prepaid_vendor_name', v_property.prepaid_vendor_name,
      'agency_name', v_property.agency_name,
      'agency_contact', v_property.agency_contact,
      'monthly_gross_rent_zar', v_property.monthly_gross_rent_zar,
      'arrears_opening_balance_zar', v_property.arrears_opening_balance_zar,
      'payment_records', v_payments,
      'arrears_write_offs', v_sanitized_write_offs,
      'utility_statements', v_statements,
      'meter_readings', v_readings,
      'meter_registry', COALESCE(v_property.meter_registry, '[]'::jsonb)
    ),
    'landlord', v_landlord,
    'utility_statements', v_statements,
    'meter_readings', v_readings,
    'payment_records', v_payments,
    'arrears_write_offs', v_sanitized_write_offs,
    'arrears_opening_balance_zar', COALESCE(v_property.arrears_opening_balance_zar, 0)
  );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_tenant_statement(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_tenant_statement(text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
