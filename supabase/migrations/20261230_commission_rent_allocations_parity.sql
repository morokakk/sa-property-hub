-- ============================================================================
-- Migration: 20261230_commission_rent_allocations_parity.sql
-- Purpose:   Fix P1-1 — Strip bundled pass-through utilities and attribute
--            split-month payment allocations identically to TypeScript
--            (sumCollectedRentForPeriod in agencyCommission.ts) inside
--            public.manager_create_commission_invoice while preserving the
--            exact 4-parameter signature (text, text, text, uuid) and all
--            fixed_fee / contractual_rent / collected_rent branches from
--            20261227_commission_basis_support.sql.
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
  SELECT
    id,
    title,
    address,
    city,
    leases,
    archived_leases,
    monthly_gross_rent_zar,
    payment_records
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

  -- Compute contractual rent upfront (reused for contractual_rent basis & unlinked payment cap)
  SELECT round(
    COALESCE(
      SUM(
        CASE
          WHEN trim(coalesce(elem->>'monthlyRentZAR', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
            THEN GREATEST(0, (trim(elem->>'monthlyRentZAR'))::numeric)
          ELSE 0
        END
      ),
      0
    ),
    2
  )
  INTO v_lease_contractual_rent
  FROM jsonb_array_elements(
    CASE
      WHEN jsonb_typeof(v_prop.leases) = 'array' THEN v_prop.leases
      ELSE '[]'::jsonb
    END
  ) elem
  WHERE lower(trim(coalesce(elem->>'status', ''))) <> 'vacant';

  v_contractual_rent := CASE
    WHEN COALESCE(v_lease_contractual_rent, 0) > 0 THEN v_lease_contractual_rent
    ELSE round(GREATEST(0, COALESCE(v_prop.monthly_gross_rent_zar, 0)), 2)
  END;

  -- Compute rent-only collected rent for the target YYYY-MM period:
  -- 1. Expand non-empty payment allocations (skipping utility-tagged lines) and attribute to
  --    each allocation's periodMonth / legacy month; fall back to top-level periodMonth +
  --    amountReceivedZAR only when allocations is absent or empty.
  -- 2. Group attributed amounts per leaseId (or '__unassigned__') and cap each bucket at
  --    that lease's contractual monthlyRentZAR (leases -> archived_leases -> v_contractual_rent)
  --    so bundled pass-through municipal utility recoveries never inflate commission.
  WITH payments AS (
    SELECT elem
    FROM jsonb_array_elements(
      CASE
        WHEN jsonb_typeof(v_prop.payment_records) = 'array' THEN v_prop.payment_records
        ELSE '[]'::jsonb
      END
    ) elem
    WHERE jsonb_typeof(elem) = 'object'
  ),
  attributed AS (
    -- Branch A: non-empty allocations array
    SELECT
      COALESCE(NULLIF(trim(coalesce(p.elem->>'leaseId', '')), ''), '__unassigned__') AS bucket_key,
      CASE
        WHEN trim(coalesce(alloc->>'amountZAR', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
          THEN GREATEST(0, (trim(alloc->>'amountZAR'))::numeric)
        ELSE 0
      END AS amount_zar
    FROM payments p
    CROSS JOIN LATERAL jsonb_array_elements(p.elem->'allocations') alloc
    WHERE jsonb_typeof(p.elem->'allocations') = 'array'
      AND jsonb_array_length(p.elem->'allocations') > 0
      AND jsonb_typeof(alloc) = 'object'
      AND lower(trim(coalesce(alloc->>'category', ''))) <> 'utilities'
      AND lower(trim(coalesce(alloc->>'type', ''))) <> 'utilities'
      AND COALESCE(
        NULLIF(trim(coalesce(alloc->>'periodMonth', '')), ''),
        NULLIF(trim(coalesce(alloc->>'month', '')), ''),
        NULLIF(trim(coalesce(p.elem->>'periodMonth', '')), '')
      ) = v_month

    UNION ALL

    -- Branch B: allocations absent or empty
    SELECT
      COALESCE(NULLIF(trim(coalesce(p.elem->>'leaseId', '')), ''), '__unassigned__') AS bucket_key,
      CASE
        WHEN trim(coalesce(p.elem->>'amountReceivedZAR', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
          THEN GREATEST(0, (trim(p.elem->>'amountReceivedZAR'))::numeric)
        ELSE 0
      END AS amount_zar
    FROM payments p
    WHERE (
      jsonb_typeof(p.elem->'allocations') IS DISTINCT FROM 'array'
      OR jsonb_array_length(p.elem->'allocations') = 0
    )
      AND trim(coalesce(p.elem->>'periodMonth', '')) = v_month
  ),
  lease_caps_raw AS (
    SELECT
      trim(coalesce(elem->>'id', '')) AS lease_id,
      1 AS priority,
      CASE
        WHEN trim(coalesce(elem->>'monthlyRentZAR', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
          THEN (trim(elem->>'monthlyRentZAR'))::numeric
        ELSE 0
      END AS cap_zar
    FROM jsonb_array_elements(
      CASE
        WHEN jsonb_typeof(v_prop.leases) = 'array' THEN v_prop.leases
        ELSE '[]'::jsonb
      END
    ) elem
    WHERE jsonb_typeof(elem) = 'object'

    UNION ALL

    SELECT
      trim(coalesce(elem->>'id', '')) AS lease_id,
      2 AS priority,
      CASE
        WHEN trim(coalesce(elem->>'monthlyRentZAR', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
          THEN (trim(elem->>'monthlyRentZAR'))::numeric
        ELSE 0
      END AS cap_zar
    FROM jsonb_array_elements(
      CASE
        WHEN jsonb_typeof(v_prop.archived_leases) = 'array' THEN v_prop.archived_leases
        ELSE '[]'::jsonb
      END
    ) elem
    WHERE jsonb_typeof(elem) = 'object'
  ),
  lease_caps AS (
    SELECT DISTINCT ON (lease_id)
      lease_id,
      cap_zar
    FROM lease_caps_raw
    WHERE lease_id <> ''
      AND cap_zar > 0
    ORDER BY lease_id, priority ASC
  ),
  bucketed AS (
    SELECT
      a.bucket_key,
      SUM(a.amount_zar) AS bucket_sum
    FROM attributed a
    WHERE a.amount_zar > 0
    GROUP BY a.bucket_key
  )
  SELECT round(
    COALESCE(
      SUM(
        CASE
          WHEN (
            CASE
              WHEN b.bucket_key <> '__unassigned__' AND lc.cap_zar IS NOT NULL AND lc.cap_zar > 0
                THEN lc.cap_zar
              ELSE v_contractual_rent
            END
          ) > 0
            THEN LEAST(
              b.bucket_sum,
              CASE
                WHEN b.bucket_key <> '__unassigned__' AND lc.cap_zar IS NOT NULL AND lc.cap_zar > 0
                  THEN lc.cap_zar
                ELSE v_contractual_rent
              END
            )
          ELSE b.bucket_sum
        END
      ),
      0
    ),
    2
  )
  INTO v_collected_rent
  FROM bucketed b
  LEFT JOIN lease_caps lc
    ON lc.lease_id = b.bucket_key;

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
