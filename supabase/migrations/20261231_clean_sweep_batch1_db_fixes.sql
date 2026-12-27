-- Clean-Sweep Batch 1 DB Fixes (P1-04 & P1-06)
-- 1. P1-06: Persist FundingSource.drawnAmountZAR in public.funding_sources.drawn_amount_zar
-- 2. P1-04: Harden public.get_public_tenant_statement(p_lease_id text) to match strictly on
--    capability statementToken across leases and archived_leases (removing v_is_demo_id and
--    un-tokenized id fallbacks on cloud rows). Demo links continue to render via local
--    INITIAL_RENTALS fallback in src/app/statement/[lease_id]/page.tsx.

-- 1. Add nullable drawn_amount_zar column to public.funding_sources
ALTER TABLE public.funding_sources
  ADD COLUMN IF NOT EXISTS drawn_amount_zar numeric DEFAULT NULL;

-- 2. Replace public.get_public_tenant_statement(p_lease_id text)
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
  v_owner_profile RECORD;
  v_agency_mandate RECORD;
  v_mgr_profile RECORD;
  v_landlord JSONB;
  v_statement_issuer JSONB;
  v_payments JSONB;
  v_sanitized_write_offs JSONB;
  v_statements JSONB;
  v_readings JSONB;
  v_token_filter JSONB;
  v_is_single_lease_property BOOLEAN;
  v_result JSONB;
BEGIN
  IF p_lease_id IS NULL OR length(trim(p_lease_id)) = 0 THEN
    RETURN NULL;
  END IF;

  v_token_filter := jsonb_build_array(jsonb_build_object('statementToken', p_lease_id));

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

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_lease := v_property.matched_lease;
  IF v_lease IS NULL THEN
    RETURN NULL;
  END IF;

  v_lease_id := v_lease->>'id';

  -- POPIA scrubbing of confidential tenant vetting, guarantor contact, suretyship ref, and capability token
  v_lease := v_lease - 'vettingScorecard' - 'guarantorContact' - 'deedOfSuretyshipRef' - 'statementToken';

  -- Only allow legacy null-leaseId fallback when the property has at most 1 total lease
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

  -- Filter and sanitize arrears_write_offs strictly to the matched lease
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

  -- Fetch owner profile (POPIA-minimized: never exposes registration_or_id)
  SELECT
    COALESCE(nullif(trim(pr.entity_name), ''), 'Property Landlord') AS entity_name,
    pr.trading_as,
    pr.contact_number,
    pr.email,
    pr.website,
    pr.physical_address,
    pr.logo_base64,
    pr.bank_name,
    pr.account_holder,
    pr.account_number,
    pr.account_type,
    pr.branch_code,
    pr.swift_code,
    pr.remittance_instructions
  INTO v_owner_profile
  FROM public.profiles pr
  WHERE pr.user_id = v_property.user_id
  LIMIT 1;

  -- Check for an active, non-expired agency_trust mandate on this property
  SELECT m.id, m.manager_user_id, m.manager_email
  INTO v_agency_mandate
  FROM public.property_mandates m
  WHERE m.owner_user_id = v_property.user_id
    AND m.property_id = v_property.id
    AND m.status = 'active'
    AND m.expires_at >= CURRENT_DATE
    AND m.collection_model = 'agency_trust'
  ORDER BY m.created_at DESC
  LIMIT 1;

  IF FOUND AND v_agency_mandate.manager_user_id IS NOT NULL THEN
    SELECT
      COALESCE(nullif(trim(pr.entity_name), ''), nullif(trim(v_property.agency_name), ''), 'Managing Agent') AS entity_name,
      pr.trading_as,
      COALESCE(nullif(trim(pr.contact_number), ''), nullif(trim(v_property.agency_contact), '')) AS contact_number,
      COALESCE(nullif(trim(pr.email), ''), v_agency_mandate.manager_email) AS email,
      pr.website,
      pr.physical_address,
      pr.logo_base64,
      pr.bank_name,
      pr.account_holder,
      pr.account_number,
      pr.account_type,
      pr.branch_code,
      pr.swift_code,
      pr.remittance_instructions
    INTO v_mgr_profile
    FROM public.profiles pr
    WHERE pr.user_id = v_agency_mandate.manager_user_id
    LIMIT 1;

    -- Replace v_landlord with Managing Agency details so owner bank details NEVER leak on agency_trust statements
    v_landlord := jsonb_build_object(
      'entity_name', COALESCE(v_mgr_profile.entity_name, nullif(trim(v_property.agency_name), ''), 'Managing Agent'),
      'trading_as', v_mgr_profile.trading_as,
      'contact_number', COALESCE(v_mgr_profile.contact_number, nullif(trim(v_property.agency_contact), '')),
      'email', COALESCE(v_mgr_profile.email, v_agency_mandate.manager_email),
      'website', v_mgr_profile.website,
      'physical_address', v_mgr_profile.physical_address,
      'logo_base64', v_mgr_profile.logo_base64,
      'bank_name', v_mgr_profile.bank_name,
      'account_holder', v_mgr_profile.account_holder,
      'account_number', v_mgr_profile.account_number,
      'account_type', v_mgr_profile.account_type,
      'branch_code', v_mgr_profile.branch_code,
      'swift_code', v_mgr_profile.swift_code,
      'remittance_instructions', v_mgr_profile.remittance_instructions
    );

    v_statement_issuer := jsonb_build_object(
      'mode', 'agency_trust',
      'issuerName', COALESCE(v_mgr_profile.entity_name, nullif(trim(v_property.agency_name), ''), 'Managing Agent'),
      'issuerTradingAs', v_mgr_profile.trading_as,
      'issuerEmail', COALESCE(v_mgr_profile.email, v_agency_mandate.manager_email),
      'issuerPhone', COALESCE(v_mgr_profile.contact_number, nullif(trim(v_property.agency_contact), '')),
      'issuerAddress', v_mgr_profile.physical_address,
      'issuerWebsite', v_mgr_profile.website,
      'issuerLogoBase64', v_mgr_profile.logo_base64,
      'issuerBankDetails', jsonb_build_object(
        'bankName', v_mgr_profile.bank_name,
        'accountHolder', v_mgr_profile.account_holder,
        'accountNumber', v_mgr_profile.account_number,
        'accountType', v_mgr_profile.account_type,
        'branchCode', v_mgr_profile.branch_code,
        'swiftCode', v_mgr_profile.swift_code,
        'remittanceInstructions', v_mgr_profile.remittance_instructions
      ),
      'onBehalfOfOwnerName', COALESCE(v_owner_profile.entity_name, 'Property Owner')
    );
  ELSE
    v_landlord := jsonb_build_object(
      'entity_name', COALESCE(v_owner_profile.entity_name, 'Property Landlord'),
      'trading_as', v_owner_profile.trading_as,
      'contact_number', v_owner_profile.contact_number,
      'email', v_owner_profile.email,
      'website', v_owner_profile.website,
      'physical_address', v_owner_profile.physical_address,
      'logo_base64', v_owner_profile.logo_base64,
      'bank_name', v_owner_profile.bank_name,
      'account_holder', v_owner_profile.account_holder,
      'account_number', v_owner_profile.account_number,
      'account_type', v_owner_profile.account_type,
      'branch_code', v_owner_profile.branch_code,
      'swift_code', v_owner_profile.swift_code,
      'remittance_instructions', v_owner_profile.remittance_instructions
    );

    v_statement_issuer := jsonb_build_object(
      'mode', 'owner_direct',
      'issuerName', COALESCE(v_owner_profile.entity_name, 'Property Landlord'),
      'issuerTradingAs', v_owner_profile.trading_as,
      'issuerEmail', v_owner_profile.email,
      'issuerPhone', v_owner_profile.contact_number,
      'issuerAddress', v_owner_profile.physical_address,
      'issuerWebsite', v_owner_profile.website,
      'issuerLogoBase64', v_owner_profile.logo_base64,
      'issuerBankDetails', jsonb_build_object(
        'bankName', v_owner_profile.bank_name,
        'accountHolder', v_owner_profile.account_holder,
        'accountNumber', v_owner_profile.account_number,
        'accountType', v_owner_profile.account_type,
        'branchCode', v_owner_profile.branch_code,
        'swiftCode', v_owner_profile.swift_code,
        'remittanceInstructions', v_owner_profile.remittance_instructions
      ),
      'onBehalfOfOwnerName', COALESCE(v_owner_profile.entity_name, 'Property Landlord')
    );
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
    'statementIssuer', v_statement_issuer,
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
