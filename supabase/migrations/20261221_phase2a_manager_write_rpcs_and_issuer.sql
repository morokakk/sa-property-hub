-- ============================================================================
-- Migration: 20261221_phase2a_manager_write_rpcs_and_issuer.sql
-- Purpose:   Property Manager Phase 2A — Scoped Manager Write RPCs,
--            Owner Escalation RPC, and Statement Issuer Resolution
--            (agency_trust vs. owner_direct) in get_public_tenant_statement.
-- Security:  Zero raw UPDATE RLS for managers on public.properties.
--            All manager writes go through narrow SECURITY DEFINER RPCs
--            guarded by _assert_active_mandate() and FOR UPDATE row locks.
-- ============================================================================

-- 1. Internal Helper Guard: public._assert_active_mandate
CREATE OR REPLACE FUNCTION public._assert_active_mandate(
  p_property_id text,
  p_required_levels text[]
)
RETURNS public.property_mandates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_mandate public.property_mandates%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required.' USING ERRCODE = '42501';
  END IF;

  IF p_property_id IS NULL OR length(trim(p_property_id)) = 0 THEN
    RAISE EXCEPTION 'Invalid property_id.' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_mandate
  FROM public.property_mandates
  WHERE property_id = trim(p_property_id)
    AND manager_user_id = v_uid
    AND status = 'active'
    AND expires_at >= CURRENT_DATE
    AND access_level = ANY(p_required_levels)
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: active mandate with required access level not found.'
      USING ERRCODE = '42501';
  END IF;

  RETURN v_mandate;
END;
$$;

REVOKE ALL ON FUNCTION public._assert_active_mandate(text, text[]) FROM PUBLIC, anon, authenticated;

-- 2. Scoped Write RPC 1: public.manager_add_maintenance_log
CREATE OR REPLACE FUNCTION public.manager_add_maintenance_log(
  p_property_id text,
  p_log jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_mandate public.property_mandates%ROWTYPE;
  v_prop_id text;
  v_email text;
  v_id text;
  v_date text;
  v_desc text;
  v_category text;
  v_contractor text;
  v_cost numeric;
  v_status text;
  v_invoice_ref text;
  v_entry jsonb;
BEGIN
  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['ops_manager', 'full_agent']);
  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', v_mandate.manager_email, '')));

  IF p_log IS NULL OR jsonb_typeof(p_log) <> 'object' THEN
    RAISE EXCEPTION 'Invalid maintenance log payload.' USING ERRCODE = '22023';
  END IF;

  v_desc := trim(coalesce(p_log->>'issueDescription', p_log->>'description', ''));
  IF length(v_desc) = 0 OR length(v_desc) > 1000 THEN
    RAISE EXCEPTION 'Maintenance issue description is required (1-1000 characters).' USING ERRCODE = '22023';
  END IF;

  v_date := trim(coalesce(p_log->>'dateLogged', p_log->>'date', to_char(CURRENT_DATE, 'YYYY-MM-DD')));
  IF v_date !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Maintenance date must be in YYYY-MM-DD format.' USING ERRCODE = '22023';
  END IF;

  v_category := trim(coalesce(p_log->>'category', 'General Wear'));
  IF v_category NOT IN ('Plumbing', 'Electrical', 'Appliance', 'Structural', 'General Wear') THEN
    v_category := 'General Wear';
  END IF;

  v_contractor := left(trim(coalesce(nullif(trim(p_log->>'contractorName'), ''), nullif(trim(p_log->>'contractor'), ''), 'TBD')), 200);

  BEGIN
    v_cost := COALESCE((p_log->>'costZAR')::numeric, 0);
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Invalid costZAR value.' USING ERRCODE = '22023';
  END;
  IF v_cost < 0 THEN
    RAISE EXCEPTION 'costZAR cannot be negative.' USING ERRCODE = '22023';
  END IF;

  v_status := trim(coalesce(p_log->>'status', 'Open'));
  IF v_status NOT IN ('Open', 'In Progress', 'Resolved') THEN
    v_status := 'Open';
  END IF;

  v_invoice_ref := nullif(left(trim(coalesce(p_log->>'invoiceRef', '')), 120), '');
  v_id := coalesce(nullif(left(trim(coalesce(p_log->>'id', '')), 120), ''), 'maint-' || gen_random_uuid()::text);

  -- Lock target property row strictly scoped to composite PK (user_id, id)
  SELECT id
  INTO v_prop_id
  FROM public.properties
  WHERE user_id = v_mandate.owner_user_id
    AND id = v_mandate.property_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Property not found.' USING ERRCODE = 'P0002';
  END IF;

  v_entry := jsonb_strip_nulls(jsonb_build_object(
    'id', v_id,
    'dateLogged', v_date,
    'issueDescription', v_desc,
    'category', v_category,
    'contractorName', v_contractor,
    'costZAR', v_cost,
    'status', v_status,
    'invoiceRef', v_invoice_ref,
    'loggedByRole', 'manager',
    'loggedByEmail', nullif(v_email, '')
  ));

  UPDATE public.properties
  SET maintenance_history = COALESCE(maintenance_history, '[]'::jsonb) || jsonb_build_array(v_entry),
      updated_at = now()
  WHERE user_id = v_mandate.owner_user_id
    AND id = v_mandate.property_id;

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
  ) VALUES (
    v_mandate.id,
    v_mandate.owner_user_id,
    v_mandate.property_id,
    auth.uid(),
    'audit',
    'manager_maintenance_logged',
    'Maintenance logged (' || v_category || '): ' || left(v_desc, 80),
    v_desc,
    jsonb_build_object('logId', v_id, 'costZAR', v_cost, 'status', v_status, 'managerEmail', v_email),
    'resolved'
  );

  RETURN v_entry;
END;
$$;

REVOKE ALL ON FUNCTION public.manager_add_maintenance_log(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_add_maintenance_log(text, jsonb) TO authenticated;

-- 3. Scoped Write RPC 2: public.manager_add_meter_reading
CREATE OR REPLACE FUNCTION public.manager_add_meter_reading(
  p_property_id text,
  p_reading jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_mandate public.property_mandates%ROWTYPE;
  v_prop_id text;
  v_email text;
  v_id text;
  v_date text;
  v_utility_type text;
  v_reading_val numeric;
  v_prev_val numeric;
  v_consumption numeric;
  v_meter_number text;
  v_reading_type text;
  v_photo_url text;
  v_notes text;
  v_created_at text;
  v_entry jsonb;
BEGIN
  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['ops_manager', 'full_agent']);
  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', v_mandate.manager_email, '')));

  IF p_reading IS NULL OR jsonb_typeof(p_reading) <> 'object' THEN
    RAISE EXCEPTION 'Invalid meter reading payload.' USING ERRCODE = '22023';
  END IF;

  v_date := trim(coalesce(p_reading->>'date', to_char(CURRENT_DATE, 'YYYY-MM-DD')));
  IF v_date !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Meter reading date must be in YYYY-MM-DD format.' USING ERRCODE = '22023';
  END IF;

  v_utility_type := lower(trim(coalesce(p_reading->>'utilityType', '')));
  IF v_utility_type NOT IN ('electricity', 'water') THEN
    RAISE EXCEPTION 'utilityType must be electricity or water.' USING ERRCODE = '22023';
  END IF;

  BEGIN
    v_reading_val := (p_reading->>'readingValue')::numeric;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Invalid readingValue.' USING ERRCODE = '22023';
  END;
  IF v_reading_val IS NULL OR v_reading_val < 0 THEN
    RAISE EXCEPTION 'readingValue must be zero or positive.' USING ERRCODE = '22023';
  END IF;

  IF p_reading ? 'previousReadingValue' AND p_reading->>'previousReadingValue' IS NOT NULL AND trim(p_reading->>'previousReadingValue') <> '' THEN
    BEGIN
      v_prev_val := (p_reading->>'previousReadingValue')::numeric;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Invalid previousReadingValue.' USING ERRCODE = '22023';
    END;
    IF v_prev_val < 0 THEN
      RAISE EXCEPTION 'previousReadingValue cannot be negative.' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_reading ? 'consumption' AND p_reading->>'consumption' IS NOT NULL AND trim(p_reading->>'consumption') <> '' THEN
    BEGIN
      v_consumption := (p_reading->>'consumption')::numeric;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Invalid consumption value.' USING ERRCODE = '22023';
    END;
    IF v_consumption < 0 THEN
      RAISE EXCEPTION 'consumption cannot be negative.' USING ERRCODE = '22023';
    END IF;
  ELSIF v_prev_val IS NOT NULL AND v_reading_val >= v_prev_val THEN
    v_consumption := v_reading_val - v_prev_val;
  END IF;

  v_meter_number := nullif(left(trim(coalesce(p_reading->>'meterNumber', '')), 80), '');
  v_reading_type := trim(coalesce(p_reading->>'readingType', 'Actual'));
  IF v_reading_type NOT IN ('Actual', 'Estimated') THEN
    v_reading_type := 'Actual';
  END IF;

  v_photo_url := nullif(trim(coalesce(p_reading->>'photoUrl', '')), '');
  IF v_photo_url IS NOT NULL AND v_photo_url !~* '^https?://' THEN
    v_photo_url := NULL;
  END IF;

  v_notes := nullif(left(trim(coalesce(p_reading->>'notes', '')), 500), '');
  v_id := coalesce(nullif(left(trim(coalesce(p_reading->>'id', '')), 120), ''), 'meter-' || gen_random_uuid()::text);
  v_created_at := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  SELECT id
  INTO v_prop_id
  FROM public.properties
  WHERE user_id = v_mandate.owner_user_id
    AND id = v_mandate.property_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Property not found.' USING ERRCODE = 'P0002';
  END IF;

  v_entry := jsonb_strip_nulls(jsonb_build_object(
    'id', v_id,
    'date', v_date,
    'utilityType', v_utility_type,
    'readingValue', v_reading_val,
    'previousReadingValue', v_prev_val,
    'consumption', v_consumption,
    'meterNumber', v_meter_number,
    'readingType', v_reading_type,
    'source', 'manual',
    'photoUrl', v_photo_url,
    'notes', v_notes,
    'createdAt', v_created_at,
    'loggedByRole', 'manager',
    'loggedByEmail', nullif(v_email, '')
  ));

  UPDATE public.properties
  SET meter_readings = COALESCE(meter_readings, '[]'::jsonb) || jsonb_build_array(v_entry),
      updated_at = now()
  WHERE user_id = v_mandate.owner_user_id
    AND id = v_mandate.property_id;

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
  ) VALUES (
    v_mandate.id,
    v_mandate.owner_user_id,
    v_mandate.property_id,
    auth.uid(),
    'audit',
    'manager_meter_logged',
    'Meter reading logged (' || v_utility_type || ': ' || v_reading_val::text || ')',
    v_notes,
    jsonb_build_object('readingId', v_id, 'utilityType', v_utility_type, 'readingValue', v_reading_val, 'date', v_date, 'managerEmail', v_email),
    'resolved'
  );

  RETURN v_entry;
END;
$$;

REVOKE ALL ON FUNCTION public.manager_add_meter_reading(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_add_meter_reading(text, jsonb) TO authenticated;

-- 4. Scoped Write RPC 3: public.manager_record_tenant_payment (full_agent ONLY)
CREATE OR REPLACE FUNCTION public.manager_record_tenant_payment(
  p_property_id text,
  p_payment jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_mandate public.property_mandates%ROWTYPE;
  v_leases jsonb;
  v_lease_id text;
  v_lease_found boolean;
  v_email text;
  v_id text;
  v_period_month text;
  v_payment_date text;
  v_amount numeric;
  v_method text;
  v_reference text;
  v_notes text;
  v_allocations jsonb;
  v_created_at text;
  v_entry jsonb;
BEGIN
  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['full_agent']);
  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', v_mandate.manager_email, '')));

  IF p_payment IS NULL OR jsonb_typeof(p_payment) <> 'object' THEN
    RAISE EXCEPTION 'Invalid payment payload.' USING ERRCODE = '22023';
  END IF;

  v_lease_id := trim(coalesce(p_payment->>'leaseId', ''));
  IF length(v_lease_id) = 0 THEN
    RAISE EXCEPTION 'leaseId is required.' USING ERRCODE = '22023';
  END IF;

  BEGIN
    v_amount := (p_payment->>'amountReceivedZAR')::numeric;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Invalid amountReceivedZAR.' USING ERRCODE = '22023';
  END;
  IF v_amount IS NULL OR v_amount <= 0 THEN
    RAISE EXCEPTION 'amountReceivedZAR must be greater than zero.' USING ERRCODE = '22023';
  END IF;

  v_payment_date := trim(coalesce(p_payment->>'paymentDate', to_char(CURRENT_DATE, 'YYYY-MM-DD')));
  IF v_payment_date !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'paymentDate must be in YYYY-MM-DD format.' USING ERRCODE = '22023';
  END IF;

  v_period_month := trim(coalesce(p_payment->>'periodMonth', left(v_payment_date, 7)));
  IF v_period_month !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'periodMonth must be in YYYY-MM format.' USING ERRCODE = '22023';
  END IF;

  v_method := trim(coalesce(p_payment->>'paymentMethod', 'EFT'));
  IF v_method NOT IN ('EFT', 'Cash Deposit', 'Debit Order', 'Instant EFT / Card', 'Deposit Applied', 'Other') THEN
    v_method := 'EFT';
  END IF;

  v_reference := nullif(left(trim(coalesce(p_payment->>'reference', '')), 160), '');
  v_notes := nullif(left(trim(coalesce(p_payment->>'notes', '')), 500), '');
  v_id := coalesce(nullif(left(trim(coalesce(p_payment->>'id', '')), 120), ''), 'pay-' || gen_random_uuid()::text);
  v_created_at := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  IF p_payment ? 'allocations' AND jsonb_typeof(p_payment->'allocations') = 'array' THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'periodMonth', trim(a->>'periodMonth'),
        'amountZAR', (a->>'amountZAR')::numeric
      )
    ), '[]'::jsonb)
    INTO v_allocations
    FROM jsonb_array_elements(p_payment->'allocations') AS a
    WHERE (a->>'periodMonth') ~ '^\d{4}-\d{2}$'
      AND (a->>'amountZAR')::numeric > 0;
  END IF;

  -- Lock target property and verify leaseId matches an active lease on this property
  SELECT COALESCE(leases, '[]'::jsonb)
  INTO v_leases
  FROM public.properties
  WHERE user_id = v_mandate.owner_user_id
    AND id = v_mandate.property_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Property not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_leases) AS elem
    WHERE elem->>'id' = v_lease_id
  ) INTO v_lease_found;

  IF NOT v_lease_found THEN
    RAISE EXCEPTION 'leaseId does not match an active lease on this property.' USING ERRCODE = '22023';
  END IF;

  v_entry := jsonb_strip_nulls(jsonb_build_object(
    'id', v_id,
    'propertyId', v_mandate.property_id,
    'leaseId', v_lease_id,
    'periodMonth', v_period_month,
    'paymentDate', v_payment_date,
    'amountReceivedZAR', v_amount,
    'paymentMethod', v_method,
    'reference', v_reference,
    'notes', v_notes,
    'allocations', CASE WHEN v_allocations IS NOT NULL AND jsonb_array_length(v_allocations) > 0 THEN v_allocations ELSE NULL END,
    'createdAt', v_created_at,
    'loggedByRole', 'manager',
    'loggedByEmail', nullif(v_email, '')
  ));

  -- Append ONLY to payment_records; never touch leases, arrears_write_offs, or monthly_gross_rent_zar
  UPDATE public.properties
  SET payment_records = COALESCE(payment_records, '[]'::jsonb) || jsonb_build_array(v_entry),
      updated_at = now()
  WHERE user_id = v_mandate.owner_user_id
    AND id = v_mandate.property_id;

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
  ) VALUES (
    v_mandate.id,
    v_mandate.owner_user_id,
    v_mandate.property_id,
    auth.uid(),
    'audit',
    'manager_payment_logged',
    'Tenant payment recorded (R ' || round(v_amount, 2)::text || ' for ' || v_period_month || ')',
    v_notes,
    jsonb_build_object('paymentId', v_id, 'leaseId', v_lease_id, 'amountReceivedZAR', v_amount, 'periodMonth', v_period_month, 'managerEmail', v_email),
    'resolved'
  );

  RETURN v_entry;
END;
$$;

REVOKE ALL ON FUNCTION public.manager_record_tenant_payment(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_record_tenant_payment(text, jsonb) TO authenticated;

-- 5. Scoped Write RPC 4: public.manager_create_owner_escalation
CREATE OR REPLACE FUNCTION public.manager_create_owner_escalation(
  p_mandate_id uuid,
  p_property_id text,
  p_category text,
  p_title text,
  p_message text,
  p_estimated_cost_zar numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_mandate public.property_mandates%ROWTYPE;
  v_email text;
  v_cat text;
  v_title text;
  v_msg text;
  v_inserted public.mandate_activity_and_notifications%ROWTYPE;
  v_owner_email text;
  v_owner_entity text;
  v_prop_title text;
BEGIN
  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['ops_manager', 'full_agent']);

  IF p_mandate_id IS NULL OR v_mandate.id <> p_mandate_id THEN
    RAISE EXCEPTION 'Unauthorized: mandateId does not match active mandate for this property.'
      USING ERRCODE = '42501';
  END IF;

  v_cat := lower(trim(coalesce(p_category, 'general')));
  IF v_cat NOT IN ('maintenance_approval', 'arrears_escalation', 'lease_renewal', 'municipal_dispute', 'general') THEN
    RAISE EXCEPTION 'Invalid escalation category.' USING ERRCODE = '22023';
  END IF;

  v_title := left(trim(coalesce(p_title, '')), 200);
  v_msg := left(trim(coalesce(p_message, '')), 2000);
  IF length(v_title) = 0 OR length(v_msg) = 0 THEN
    RAISE EXCEPTION 'Escalation title and message are required.' USING ERRCODE = '22023';
  END IF;

  IF p_estimated_cost_zar IS NOT NULL AND p_estimated_cost_zar < 0 THEN
    RAISE EXCEPTION 'estimatedCostZAR cannot be negative.' USING ERRCODE = '22023';
  END IF;

  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', v_mandate.manager_email, '')));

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
  ) VALUES (
    v_mandate.id,
    v_mandate.owner_user_id,
    v_mandate.property_id,
    auth.uid(),
    'owner_alert',
    v_cat,
    v_title,
    v_msg,
    jsonb_strip_nulls(jsonb_build_object(
      'estimatedCostZAR', p_estimated_cost_zar,
      'managerEmail', nullif(v_email, '')
    )),
    'open'
  )
  RETURNING * INTO v_inserted;

  SELECT
    coalesce(nullif(trim(owner_pr.email), ''), owner_u.email),
    coalesce(nullif(trim(owner_pr.entity_name), ''), 'Property Owner'),
    coalesce(nullif(trim(p.title), ''), 'Rental Property')
  INTO v_owner_email, v_owner_entity, v_prop_title
  FROM public.properties p
  LEFT JOIN public.profiles owner_pr ON owner_pr.user_id = p.user_id
  LEFT JOIN auth.users owner_u ON owner_u.id = p.user_id
  WHERE p.user_id = v_mandate.owner_user_id
    AND p.id = v_mandate.property_id
  LIMIT 1;

  RETURN jsonb_build_object(
    'notification', jsonb_build_object(
      'id', v_inserted.id,
      'mandateId', v_inserted.mandate_id,
      'ownerUserId', v_inserted.owner_user_id,
      'propertyId', v_inserted.property_id,
      'actorUserId', v_inserted.actor_user_id,
      'kind', v_inserted.kind,
      'category', v_inserted.category,
      'title', v_inserted.title,
      'body', v_inserted.body,
      'payload', v_inserted.payload,
      'status', v_inserted.status,
      'createdAt', v_inserted.created_at
    ),
    'ownerEmail', v_owner_email,
    'ownerEntityName', coalesce(v_owner_entity, 'Property Owner'),
    'propertyTitle', coalesce(v_prop_title, 'Rental Property'),
    'managerEmail', v_email
  );
END;
$$;

REVOKE ALL ON FUNCTION public.manager_create_owner_escalation(uuid, text, text, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_create_owner_escalation(uuid, text, text, text, text, numeric) TO authenticated;

-- 6. Statement Issuer Resolution in public.get_public_tenant_statement(p_lease_id text)
--    Preserves all token-first @> lookups, v_lease_id payment/write-off filtering,
--    and POPIA lease scrubbing while resolving agency_trust vs. owner_direct issuer.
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

GRANT EXECUTE ON FUNCTION public.get_public_tenant_statement(text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
