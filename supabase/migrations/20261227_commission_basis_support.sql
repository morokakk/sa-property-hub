-- ============================================================================
-- Migration: 20261227_commission_basis_support.sql
-- Purpose:   Fix P0-5 — Support 'fixed_fee' and 'contractual_rent' commission
--            mandates inside public.manager_create_commission_invoice while
--            preserving the exact 4-parameter signature (text, text, text, uuid)
--            from 20261226_harden_mandate_rls_and_disambiguate_rpcs.sql.
-- Security:  SECURITY DEFINER, SET search_path = public, pg_temp.
--            REVOKE ALL FROM PUBLIC, anon; GRANT EXECUTE TO authenticated.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.manager_create_commission_invoice(
  p_property_id text,
  p_billing_month text,
  p_notes text DEFAULT NULL,
  p_mandate_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_mandate public.property_mandates%ROWTYPE;
  v_prop RECORD;
  v_profile RECORD;
  v_month text;
  v_notes text;
  v_email text;
  v_basis text;
  v_collected_rent numeric;
  v_lease_contractual_rent numeric;
  v_contractual_rent numeric;
  v_fixed_fee numeric;
  v_commission_base numeric;
  v_comm_excl numeric;
  v_vat numeric;
  v_total_incl numeric;
  v_net_disbursement numeric;
  v_direction text;
  v_cleaned_prop text;
  v_invoice_number text;
  v_issuer_snapshot jsonb;
  v_payload jsonb;
  v_row public.mandate_activity_and_notifications%ROWTYPE;
BEGIN
  -- Restrict commission invoicing strictly to active, non-expired full_agent mandates
  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['full_agent'], p_mandate_id);
  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', v_mandate.manager_email, '')));

  v_month := trim(coalesce(p_billing_month, ''));
  IF v_month !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Billing month must be in YYYY-MM format.' USING ERRCODE = '22023';
  END IF;

  v_basis := CASE
    WHEN v_mandate.commission_basis IN ('collected_rent', 'contractual_rent', 'fixed_fee')
      THEN v_mandate.commission_basis
    ELSE 'collected_rent'
  END;

  -- Lock property row strictly scoped to composite PK (user_id, id)
  SELECT id, title, address, city, leases, monthly_gross_rent_zar, payment_records
  INTO v_prop
  FROM public.properties
  WHERE user_id = v_mandate.owner_user_id
    AND id = v_mandate.property_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Property not found.' USING ERRCODE = 'P0002';
  END IF;

  -- Duplicate guard: one commission invoice per (mandate_id, property_id, billingMonth)
  IF EXISTS (
    SELECT 1
    FROM public.mandate_activity_and_notifications
    WHERE mandate_id = v_mandate.id
      AND property_id = v_mandate.property_id
      AND kind = 'commission_invoice'
      AND payload->>'billingMonth' = v_month
  ) THEN
    RAISE EXCEPTION 'Commission invoice already exists for %.', v_month USING ERRCODE = '23505';
  END IF;

  -- Compute collected rent directly server-side from payment_records for the target YYYY-MM period
  SELECT round(
    COALESCE(
      SUM(
        GREATEST(0, COALESCE((elem->>'amountReceivedZAR')::numeric, 0))
      ),
      0
    ),
    2
  )
  INTO v_collected_rent
  FROM jsonb_array_elements(COALESCE(v_prop.payment_records, '[]'::jsonb)) elem
  WHERE elem->>'periodMonth' = v_month
    AND (elem->>'amountReceivedZAR') ~ '^-?\d+(\.\d+)?$';

  v_collected_rent := COALESCE(v_collected_rent, 0.00);

  -- Branch commission calculation strictly on mandate commission_basis
  IF v_basis = 'fixed_fee' THEN
    IF COALESCE(v_mandate.fixed_monthly_fee_zar, 0) <= 0 THEN
      RAISE EXCEPTION 'Mandate fixed_monthly_fee_zar must be greater than zero to issue a commission invoice.'
        USING ERRCODE = '22023';
    END IF;

    IF v_mandate.collection_model = 'agency_trust' AND v_collected_rent <= 0 THEN
      RAISE EXCEPTION 'No collected rent recorded for %; cannot deduct a fixed fee from an empty agency trust balance.', v_month
        USING ERRCODE = '22023';
    END IF;

    v_fixed_fee := round(v_mandate.fixed_monthly_fee_zar, 2);
    v_commission_base := v_fixed_fee;
    v_comm_excl := v_fixed_fee;

  ELSIF v_basis = 'contractual_rent' THEN
    IF COALESCE(v_mandate.commission_percent, 0) <= 0 THEN
      RAISE EXCEPTION 'Mandate commission_percent must be greater than zero to issue a commission invoice.'
        USING ERRCODE = '22023';
    END IF;

    SELECT round(
      COALESCE(
        SUM(
          GREATEST(0, COALESCE((elem->>'monthlyRentZAR')::numeric, 0))
        ),
        0
      ),
      2
    )
    INTO v_lease_contractual_rent
    FROM jsonb_array_elements(COALESCE(v_prop.leases, '[]'::jsonb)) elem
    WHERE lower(trim(coalesce(elem->>'status', ''))) <> 'vacant'
      AND (elem->>'monthlyRentZAR') ~ '^-?\d+(\.\d+)?$';

    v_contractual_rent := CASE
      WHEN COALESCE(v_lease_contractual_rent, 0) > 0 THEN v_lease_contractual_rent
      ELSE round(GREATEST(0, COALESCE(v_prop.monthly_gross_rent_zar, 0)), 2)
    END;

    IF COALESCE(v_contractual_rent, 0) <= 0 THEN
      RAISE EXCEPTION 'No contractual rent configured for this property; cannot issue a R0 commission invoice.'
        USING ERRCODE = '22023';
    END IF;

    v_fixed_fee := NULL;
    v_commission_base := v_contractual_rent;
    v_comm_excl := round(v_contractual_rent * (v_mandate.commission_percent / 100.0), 2);

  ELSE
    -- Default: collected_rent
    IF COALESCE(v_mandate.commission_percent, 0) <= 0 THEN
      RAISE EXCEPTION 'Mandate commission_percent must be greater than zero to issue a commission invoice.'
        USING ERRCODE = '22023';
    END IF;

    IF v_collected_rent <= 0 THEN
      RAISE EXCEPTION 'No collected rent recorded for %; cannot issue a R0 commission invoice.', v_month
        USING ERRCODE = '22023';
    END IF;

    v_fixed_fee := NULL;
    v_commission_base := v_collected_rent;
    v_comm_excl := round(v_collected_rent * (v_mandate.commission_percent / 100.0), 2);
  END IF;

  -- Server-side 15% SA VAT & net disbursement calculations (never trust client totals)
  v_vat := CASE WHEN v_mandate.vat_applicable THEN round(v_comm_excl * 0.15, 2) ELSE 0.00 END;
  v_total_incl := round(v_comm_excl + v_vat, 2);
  v_net_disbursement := CASE
    WHEN v_mandate.collection_model = 'agency_trust'
      THEN round(GREATEST(0, v_collected_rent - v_total_incl), 2)
    ELSE v_collected_rent
  END;
  v_direction := CASE
    WHEN v_mandate.collection_model = 'agency_trust' THEN 'deducted_from_trust'
    ELSE 'invoice_owner'
  END;

  v_cleaned_prop := upper(regexp_replace(v_mandate.property_id, '[^a-zA-Z0-9]', '', 'g'));
  v_invoice_number :=
    'INV-' || replace(v_month, '-', '') || '-' ||
    lpad(COALESCE(NULLIF(right(v_cleaned_prop, 4), ''), 'PROP'), 4, '0');

  -- Snapshot manager profile for immutable historical invoices
  SELECT
    entity_name,
    trading_as,
    registration_or_id,
    contact_number,
    email,
    physical_address,
    bank_name,
    account_holder,
    account_number,
    account_type,
    branch_code,
    swift_code,
    remittance_instructions
  INTO v_profile
  FROM public.profiles
  WHERE user_id = v_mandate.manager_user_id
  LIMIT 1;

  v_issuer_snapshot := jsonb_strip_nulls(jsonb_build_object(
    'entityName', COALESCE(NULLIF(trim(coalesce(v_profile.entity_name, '')), ''), NULLIF(v_email, ''), 'Managing Agent'),
    'tradingAs', nullif(trim(coalesce(v_profile.trading_as, '')), ''),
    'registrationOrId', nullif(trim(coalesce(v_profile.registration_or_id, '')), ''),
    'contactNumber', nullif(trim(coalesce(v_profile.contact_number, '')), ''),
    'email', COALESCE(NULLIF(trim(coalesce(v_profile.email, '')), ''), NULLIF(v_email, '')),
    'physicalAddress', nullif(trim(coalesce(v_profile.physical_address, '')), ''),
    'bankName', nullif(trim(coalesce(v_profile.bank_name, '')), ''),
    'accountHolder', nullif(trim(coalesce(v_profile.account_holder, '')), ''),
    'accountNumber', nullif(trim(coalesce(v_profile.account_number, '')), ''),
    'accountType', nullif(trim(coalesce(v_profile.account_type, '')), ''),
    'branchCode', nullif(trim(coalesce(v_profile.branch_code, '')), ''),
    'swiftCode', nullif(trim(coalesce(v_profile.swift_code, '')), ''),
    'remittanceInstructions', nullif(trim(coalesce(v_profile.remittance_instructions, '')), '')
  ));

  v_notes := nullif(left(trim(coalesce(p_notes, '')), 1000), '');

  v_payload := jsonb_strip_nulls(jsonb_build_object(
    'invoiceNumber', v_invoice_number,
    'billingMonth', v_month,
    'propertyTitle', v_prop.title,
    'propertyAddress', v_prop.address,
    'commissionBasis', v_basis,
    'fixedMonthlyFeeZAR', v_fixed_fee,
    'commissionBaseZAR', v_commission_base,
    'collectedRentZAR', v_collected_rent,
    'commissionPercent', v_mandate.commission_percent,
    'vatApplicable', v_mandate.vat_applicable,
    'collectionModel', v_mandate.collection_model,
    'commissionExclVatZAR', v_comm_excl,
    'vatAmountZAR', v_vat,
    'totalCommissionInclVatZAR', v_total_incl,
    'netDisbursementToOwnerZAR', v_net_disbursement,
    'settlementDirection', v_direction,
    'managerEmail', nullif(v_email, ''),
    'notes', v_notes,
    'issuerSnapshot', v_issuer_snapshot
  ));

  INSERT INTO public.mandate_activity_and_notifications (
    mandate_id,
    owner_user_id,
    property_id,
    actor_user_id,
    kind,
    category,
    title,
    body,
    payload,
    status
  )
  VALUES (
    v_mandate.id,
    v_mandate.owner_user_id,
    v_mandate.property_id,
    v_mandate.manager_user_id,
    'commission_invoice',
    'commission_invoice',
    v_invoice_number || ' — Commission Invoice (' || v_month || ')',
    v_notes,
    v_payload,
    'open'
  )
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.manager_create_commission_invoice(text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_create_commission_invoice(text, text, text, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
