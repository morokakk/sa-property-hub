-- ============================================================================
-- Migration: 20261222_phase3a_commission_invoicing_rpcs.sql
-- Purpose:   Property Manager Phase 3A — Commission Invoicing Engine RPCs
--            (Zero table schema churn: reuses public.property_mandates and
--            public.mandate_activity_and_notifications with kind='commission_invoice'
--            and JSONB column payload).
-- Security:  SECURITY DEFINER, SET search_path = public, pg_temp.
--            REVOKE ALL FROM PUBLIC, anon; GRANT EXECUTE TO authenticated.
-- ============================================================================

-- 1. RPC 1: public.manager_create_commission_invoice
CREATE OR REPLACE FUNCTION public.manager_create_commission_invoice(
  p_property_id text,
  p_billing_month text,
  p_notes text DEFAULT NULL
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
  v_collected_rent numeric;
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
  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['full_agent']);
  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', v_mandate.manager_email, '')));

  v_month := trim(coalesce(p_billing_month, ''));
  IF v_month !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Billing month must be in YYYY-MM format.' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(v_mandate.commission_percent, 0) <= 0 THEN
    RAISE EXCEPTION 'Mandate commission_percent must be greater than zero to issue a commission invoice.'
      USING ERRCODE = '22023';
  END IF;

  -- Lock property row strictly scoped to composite PK (user_id, id)
  SELECT id, title, address, city, payment_records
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

  IF COALESCE(v_collected_rent, 0) <= 0 THEN
    RAISE EXCEPTION 'No collected rent recorded for %; cannot issue a R0 commission invoice.', v_month
      USING ERRCODE = '22023';
  END IF;

  -- Server-side ZAR commission & 15% SA VAT calculations (never trust client totals)
  v_comm_excl := round(v_collected_rent * (v_mandate.commission_percent / 100.0), 2);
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

-- 2. RPC 2: public.owner_update_commission_invoice_status
CREATE OR REPLACE FUNCTION public.owner_update_commission_invoice_status(
  p_invoice_id uuid,
  p_new_status text,
  p_payment_reference text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_status text;
  v_ref text;
  v_now_iso text;
  v_row public.mandate_activity_and_notifications%ROWTYPE;
  v_updated_payload jsonb;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required.' USING ERRCODE = '42501';
  END IF;

  v_status := lower(trim(coalesce(p_new_status, '')));
  IF v_status NOT IN ('acknowledged', 'resolved') THEN
    RAISE EXCEPTION 'Invalid status: must be acknowledged or resolved.' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_row
  FROM public.mandate_activity_and_notifications
  WHERE id = p_invoice_id
    AND kind = 'commission_invoice'
  FOR UPDATE;

  IF NOT FOUND OR v_row.owner_user_id <> v_uid THEN
    RAISE EXCEPTION 'Unauthorized: commission invoice not found for this owner.'
      USING ERRCODE = '42501';
  END IF;

  v_ref := nullif(left(trim(coalesce(p_payment_reference, '')), 160), '');
  v_now_iso := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');

  v_updated_payload := COALESCE(v_row.payload, '{}'::jsonb);
  IF v_ref IS NOT NULL THEN
    v_updated_payload := v_updated_payload || jsonb_build_object('paymentReference', v_ref);
  END IF;
  IF v_status = 'acknowledged' THEN
    v_updated_payload := v_updated_payload || jsonb_build_object('acknowledgedAt', v_now_iso);
  ELSIF v_status = 'resolved' THEN
    v_updated_payload := v_updated_payload || jsonb_build_object('settledAt', v_now_iso);
  END IF;

  UPDATE public.mandate_activity_and_notifications
  SET status = v_status,
      payload = v_updated_payload
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.manager_create_commission_invoice(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_create_commission_invoice(text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_update_commission_invoice_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_update_commission_invoice_status(uuid, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
