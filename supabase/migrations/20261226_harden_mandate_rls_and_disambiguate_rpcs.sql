-- ============================================================================
-- Migration: 20261226_harden_mandate_rls_and_disambiguate_rpcs.sql
-- Purpose:   Fix P0-1 (direct-INSERT RLS bypass on mandate_activity_and_notifications)
--            and P0-2 (disambiguate multi-owner shared property_id via p_mandate_id).
-- Security:  - Direct INSERT on mandate_activity_and_notifications restricted
--              strictly to property owners logging kind = 'audit' for mandates
--              they actually own on the matching property_id.
--            - Drops old overloaded RPC signatures before recreating with
--              p_mandate_id uuid DEFAULT NULL to prevent PostgREST 42725 errors.
--            - Preserves SECURITY DEFINER, SET search_path = public, pg_temp, and
--              strict REVOKE/GRANT boundaries.
-- ============================================================================

-- 1. P0-1: Replace permissive INSERT policy with owner-only audit INSERT policy
DROP POLICY IF EXISTS mandate_activity_actor_insert ON public.mandate_activity_and_notifications;
DROP POLICY IF EXISTS mandate_activity_owner_audit_insert ON public.mandate_activity_and_notifications;

CREATE POLICY mandate_activity_owner_audit_insert
  ON public.mandate_activity_and_notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = actor_user_id
    AND (SELECT auth.uid()) = owner_user_id
    AND kind = 'audit'
    AND EXISTS (
      SELECT 1
      FROM public.property_mandates m
      WHERE m.id = mandate_activity_and_notifications.mandate_id
        AND m.owner_user_id = (SELECT auth.uid())
        AND m.property_id = mandate_activity_and_notifications.property_id
    )
  );

-- 2. P0-2: Drop previous argument-list signatures to prevent PostgreSQL function overloading
DROP FUNCTION IF EXISTS public._assert_active_mandate(text, text[]);
DROP FUNCTION IF EXISTS public.manager_add_maintenance_log(text, jsonb);
DROP FUNCTION IF EXISTS public.manager_add_meter_reading(text, jsonb);
DROP FUNCTION IF EXISTS public.manager_record_tenant_payment(text, jsonb);
DROP FUNCTION IF EXISTS public.manager_upsert_applicant(text, jsonb, boolean);
DROP FUNCTION IF EXISTS public.manager_create_commission_invoice(text, text, text);

-- 3. Internal Helper Guard: public._assert_active_mandate (with optional p_mandate_id)
CREATE OR REPLACE FUNCTION public._assert_active_mandate(
  p_property_id text,
  p_required_levels text[],
  p_mandate_id uuid DEFAULT NULL
)
RETURNS public.property_mandates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_prop_id text;
  v_match_count integer;
  v_mandate public.property_mandates%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required.' USING ERRCODE = '42501';
  END IF;

  v_prop_id := trim(coalesce(p_property_id, ''));
  IF length(v_prop_id) = 0 THEN
    RAISE EXCEPTION 'Invalid property_id.' USING ERRCODE = '22023';
  END IF;

  IF p_mandate_id IS NOT NULL THEN
    SELECT *
    INTO v_mandate
    FROM public.property_mandates
    WHERE id = p_mandate_id
      AND property_id = v_prop_id
      AND manager_user_id = v_uid
      AND status = 'active'
      AND expires_at >= CURRENT_DATE
      AND access_level = ANY(p_required_levels);

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Unauthorized: active mandate with required access level not found.'
        USING ERRCODE = '42501';
    END IF;

    RETURN v_mandate;
  END IF;

  SELECT count(*)::integer
  INTO v_match_count
  FROM public.property_mandates
  WHERE property_id = v_prop_id
    AND manager_user_id = v_uid
    AND status = 'active'
    AND expires_at >= CURRENT_DATE
    AND access_level = ANY(p_required_levels);

  IF v_match_count = 0 THEN
    RAISE EXCEPTION 'Unauthorized: active mandate with required access level not found.'
      USING ERRCODE = '42501';
  END IF;

  IF v_match_count > 1 THEN
    RAISE EXCEPTION 'Ambiguous property_id: multiple active mandates match this property. Specify p_mandate_id.'
      USING ERRCODE = '21000';
  END IF;

  SELECT *
  INTO v_mandate
  FROM public.property_mandates
  WHERE property_id = v_prop_id
    AND manager_user_id = v_uid
    AND status = 'active'
    AND expires_at >= CURRENT_DATE
    AND access_level = ANY(p_required_levels)
  LIMIT 1;

  RETURN v_mandate;
END;
$$;

REVOKE ALL ON FUNCTION public._assert_active_mandate(text, text[], uuid) FROM PUBLIC, anon, authenticated;

-- 4. Scoped Write RPC 1: public.manager_add_maintenance_log
CREATE OR REPLACE FUNCTION public.manager_add_maintenance_log(
  p_property_id text,
  p_log jsonb,
  p_mandate_id uuid DEFAULT NULL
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
  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['ops_manager', 'full_agent'], p_mandate_id);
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

REVOKE ALL ON FUNCTION public.manager_add_maintenance_log(text, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_add_maintenance_log(text, jsonb, uuid) TO authenticated;

-- 5. Scoped Write RPC 2: public.manager_add_meter_reading
CREATE OR REPLACE FUNCTION public.manager_add_meter_reading(
  p_property_id text,
  p_reading jsonb,
  p_mandate_id uuid DEFAULT NULL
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
  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['ops_manager', 'full_agent'], p_mandate_id);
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

REVOKE ALL ON FUNCTION public.manager_add_meter_reading(text, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_add_meter_reading(text, jsonb, uuid) TO authenticated;

-- 6. Scoped Write RPC 3: public.manager_record_tenant_payment (full_agent ONLY)
CREATE OR REPLACE FUNCTION public.manager_record_tenant_payment(
  p_property_id text,
  p_payment jsonb,
  p_mandate_id uuid DEFAULT NULL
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
  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['full_agent'], p_mandate_id);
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

REVOKE ALL ON FUNCTION public.manager_record_tenant_payment(text, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_record_tenant_payment(text, jsonb, uuid) TO authenticated;

-- 7. Scoped Write RPC 4: public.manager_create_owner_escalation (forward p_mandate_id to guard)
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
  IF p_mandate_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: mandateId does not match active mandate for this property.'
      USING ERRCODE = '42501';
  END IF;

  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['ops_manager', 'full_agent'], p_mandate_id);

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

-- 8. Scoped Write RPC 5: public.manager_upsert_applicant
CREATE OR REPLACE FUNCTION public.manager_upsert_applicant(
  p_property_id text,
  p_applicant jsonb,
  p_notify_owner boolean DEFAULT false,
  p_mandate_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_mandate public.property_mandates%ROWTYPE;
  v_uid uuid;
  v_manager_name text;
  v_now_iso text;
  v_applicants jsonb;
  v_next_applicants jsonb := '[]'::jsonb;
  v_existing jsonb := NULL;
  v_elem jsonb;
  v_is_update boolean := false;
  v_already_submitted boolean := false;
  v_should_notify boolean := false;

  v_id text;
  v_full_name text;
  v_phone text;
  v_unit_name text;
  v_budget_text text;
  v_budget numeric;
  v_status text;
  v_source text;
  v_desired_move_in text;
  v_income_text text;
  v_stated_income numeric := NULL;
  v_notes text;
  v_vetting jsonb := NULL;
  v_rec_dep_text text;
  v_rec_dep numeric := NULL;
  v_created_at text;
  v_submitted_at text := NULL;

  v_saved_applicant jsonb;
  v_vetting_grade text := NULL;
  v_vetting_score numeric := NULL;
  v_body text;
  v_notif_id uuid;
BEGIN
  -- 1. Authenticate and verify active mandate (ops_manager or full_agent)
  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['ops_manager', 'full_agent'], p_mandate_id);
  v_uid := auth.uid();
  v_now_iso := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  -- 2. Validate payload structure
  IF p_applicant IS NULL OR jsonb_typeof(p_applicant) <> 'object' THEN
    RAISE EXCEPTION 'Invalid applicant payload.' USING ERRCODE = '22023';
  END IF;

  v_full_name := trim(coalesce(p_applicant->>'fullName', ''));
  IF length(v_full_name) = 0 OR length(v_full_name) > 200 THEN
    RAISE EXCEPTION 'Applicant fullName is required (1-200 characters).' USING ERRCODE = '22023';
  END IF;

  v_phone := trim(coalesce(p_applicant->>'phone', ''));
  IF length(v_phone) = 0 OR length(v_phone) > 60 THEN
    RAISE EXCEPTION 'Applicant phone is required (1-60 characters).' USING ERRCODE = '22023';
  END IF;

  v_unit_name := trim(coalesce(p_applicant->>'unitName', ''));
  IF length(v_unit_name) = 0 OR length(v_unit_name) > 120 THEN
    RAISE EXCEPTION 'Applicant unitName is required (1-120 characters).' USING ERRCODE = '22023';
  END IF;

  -- monthlyBudgetZAR must be numeric and >= 0
  v_budget_text := trim(coalesce(p_applicant->>'monthlyBudgetZAR', ''));
  IF length(v_budget_text) = 0 OR v_budget_text !~ '^-?\d+(\.\d+)?$' THEN
    RAISE EXCEPTION 'monthlyBudgetZAR must be a valid non-negative number.' USING ERRCODE = '22023';
  END IF;
  v_budget := v_budget_text::numeric;
  IF v_budget < 0 THEN
    RAISE EXCEPTION 'monthlyBudgetZAR cannot be negative.' USING ERRCODE = '22023';
  END IF;

  -- status must be strictly in allow-list (blocks 'Placed')
  v_status := trim(coalesce(p_applicant->>'status', 'Viewing'));
  IF v_status NOT IN ('Viewing', 'Applied', 'Vetted', 'Declined') THEN
    RAISE EXCEPTION 'Invalid applicant status. Managers may only set Viewing, Applied, Vetted, or Declined.'
      USING ERRCODE = '22023';
  END IF;

  -- Optional allow-listed fields
  v_source := trim(coalesce(p_applicant->>'source', 'Walk-In'));
  IF v_source NOT IN ('Property24', 'Private Property', 'Facebook', 'Referral', 'Walk-In', 'WhatsApp', 'Other') THEN
    v_source := 'Walk-In';
  END IF;

  v_desired_move_in := nullif(trim(coalesce(p_applicant->>'desiredMoveInDate', '')), '');
  IF v_desired_move_in IS NOT NULL AND v_desired_move_in !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'desiredMoveInDate must be in YYYY-MM-DD format.' USING ERRCODE = '22023';
  END IF;

  IF p_applicant ? 'statedNetIncomeZAR' AND jsonb_typeof(p_applicant->'statedNetIncomeZAR') <> 'null' THEN
    v_income_text := trim(coalesce(p_applicant->>'statedNetIncomeZAR', ''));
    IF length(v_income_text) > 0 THEN
      IF v_income_text !~ '^-?\d+(\.\d+)?$' THEN
        RAISE EXCEPTION 'statedNetIncomeZAR must be a valid non-negative number.' USING ERRCODE = '22023';
      END IF;
      v_stated_income := v_income_text::numeric;
      IF v_stated_income < 0 THEN
        RAISE EXCEPTION 'statedNetIncomeZAR cannot be negative.' USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;

  v_notes := nullif(trim(coalesce(p_applicant->>'notes', '')), '');
  IF v_notes IS NOT NULL AND length(v_notes) > 1500 THEN
    RAISE EXCEPTION 'Applicant notes must be 1500 characters or fewer.' USING ERRCODE = '22023';
  END IF;

  IF p_applicant ? 'vettingScorecard' AND jsonb_typeof(p_applicant->'vettingScorecard') = 'object' THEN
    v_vetting := p_applicant->'vettingScorecard';
  END IF;

  IF p_applicant ? 'recommendedDepositZAR' AND jsonb_typeof(p_applicant->'recommendedDepositZAR') <> 'null' THEN
    v_rec_dep_text := trim(coalesce(p_applicant->>'recommendedDepositZAR', ''));
    IF length(v_rec_dep_text) > 0 THEN
      IF v_rec_dep_text !~ '^-?\d+(\.\d+)?$' THEN
        RAISE EXCEPTION 'recommendedDepositZAR must be a valid non-negative number.' USING ERRCODE = '22023';
      END IF;
      v_rec_dep := v_rec_dep_text::numeric;
      IF v_rec_dep < 0 THEN
        RAISE EXCEPTION 'recommendedDepositZAR cannot be negative.' USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;

  -- 3. Lock target property row strictly scoped by composite PK
  SELECT coalesce(applicants, '[]'::jsonb)
  INTO v_applicants
  FROM public.properties
  WHERE user_id = v_mandate.owner_user_id
    AND id = v_mandate.property_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Property not found.' USING ERRCODE = '22023';
  END IF;

  -- 4. Resolve manager display name
  SELECT nullif(trim(entity_name), '')
  INTO v_manager_name
  FROM public.profiles
  WHERE user_id = v_uid
  LIMIT 1;

  v_manager_name := coalesce(
    v_manager_name,
    nullif(trim(coalesce(auth.jwt() ->> 'email', '')), ''),
    nullif(trim(coalesce(v_mandate.manager_email, '')), ''),
    'Property Manager'
  );

  -- 5. Resolve existing applicant if id provided
  v_id := nullif(trim(coalesce(p_applicant->>'id', '')), '');
  IF v_id IS NOT NULL THEN
    FOR v_elem IN SELECT value FROM jsonb_array_elements(v_applicants)
    LOOP
      IF jsonb_typeof(v_elem) = 'object' AND (v_elem->>'id') = v_id THEN
        v_existing := v_elem;
        v_is_update := true;
        EXIT;
      END IF;
    END LOOP;
  ELSE
    v_id := 'appl-' || replace(gen_random_uuid()::text, '-', '');
  END IF;

  -- Guardrail: protect already-placed applicants from manager edits
  IF v_is_update AND coalesce(v_existing->>'status', '') = 'Placed' THEN
    RAISE EXCEPTION 'Cannot modify an applicant who has already been placed'
      USING ERRCODE = '22023';
  END IF;

  IF v_is_update THEN
    v_created_at := coalesce(nullif(trim(coalesce(v_existing->>'createdAt', '')), ''), v_now_iso);
    v_submitted_at := nullif(trim(coalesce(v_existing->>'submittedForOwnerApprovalAt', '')), '');
    v_already_submitted := (v_submitted_at IS NOT NULL);
  ELSE
    v_created_at := v_now_iso;
    v_submitted_at := NULL;
    v_already_submitted := false;
  END IF;

  v_should_notify := (coalesce(p_notify_owner, false) IS TRUE) AND NOT v_already_submitted;
  IF v_should_notify THEN
    v_submitted_at := v_now_iso;
  END IF;

  -- 6. Build strictly allow-listed saved applicant JSONB
  v_saved_applicant := jsonb_build_object(
    'id', v_id,
    'unitName', v_unit_name,
    'fullName', v_full_name,
    'phone', v_phone,
    'monthlyBudgetZAR', v_budget,
    'status', v_status,
    'source', v_source,
    'createdAt', v_created_at,
    'updatedAt', v_now_iso,
    'loggedByManager', true,
    'loggedByUserId', v_uid::text,
    'loggedByManagerName', v_manager_name
  );

  IF v_desired_move_in IS NOT NULL THEN
    v_saved_applicant := v_saved_applicant || jsonb_build_object('desiredMoveInDate', v_desired_move_in);
  END IF;

  IF v_stated_income IS NOT NULL THEN
    v_saved_applicant := v_saved_applicant || jsonb_build_object('statedNetIncomeZAR', v_stated_income);
  END IF;

  IF v_notes IS NOT NULL THEN
    v_saved_applicant := v_saved_applicant || jsonb_build_object('notes', v_notes);
  END IF;

  IF v_vetting IS NOT NULL THEN
    v_saved_applicant := v_saved_applicant || jsonb_build_object('vettingScorecard', v_vetting);
  END IF;

  IF v_rec_dep IS NOT NULL THEN
    v_saved_applicant := v_saved_applicant || jsonb_build_object('recommendedDepositZAR', v_rec_dep);
  END IF;

  IF v_submitted_at IS NOT NULL THEN
    v_saved_applicant := v_saved_applicant || jsonb_build_object('submittedForOwnerApprovalAt', v_submitted_at);
  END IF;

  -- 7. Atomically rebuild applicants array
  IF v_is_update THEN
    FOR v_elem IN SELECT value FROM jsonb_array_elements(v_applicants)
    LOOP
      IF jsonb_typeof(v_elem) = 'object' AND (v_elem->>'id') = v_id THEN
        v_next_applicants := v_next_applicants || jsonb_build_array(v_saved_applicant);
      ELSE
        v_next_applicants := v_next_applicants || jsonb_build_array(v_elem);
      END IF;
    END LOOP;
  ELSE
    v_next_applicants := v_applicants || jsonb_build_array(v_saved_applicant);
  END IF;

  UPDATE public.properties
  SET applicants = v_next_applicants,
      updated_at = now()
  WHERE user_id = v_mandate.owner_user_id
    AND id = v_mandate.property_id;

  -- 8. Record owner_alert (first submission only) or audit entry
  IF v_should_notify THEN
    IF v_vetting IS NOT NULL THEN
      v_vetting_grade := nullif(trim(coalesce(v_vetting->>'grade', '')), '');
      IF v_vetting ? 'compositeScore' AND (v_vetting->>'compositeScore') ~ '^-?\d+(\.\d+)?$' THEN
        v_vetting_score := (v_vetting->>'compositeScore')::numeric;
      ELSIF v_vetting ? 'totalScore' AND (v_vetting->>'totalScore') ~ '^-?\d+(\.\d+)?$' THEN
        v_vetting_score := (v_vetting->>'totalScore')::numeric;
      END IF;
    END IF;

    v_body := 'Unit: ' || v_unit_name
      || ' • Budget: R ' || to_char(round(v_budget), 'FM999,999,999') || '/mo'
      || ' • Status: ' || v_status;
    IF v_vetting_grade IS NOT NULL THEN
      v_body := v_body || ' • Vetting: ' || v_vetting_grade;
      IF v_vetting_score IS NOT NULL THEN
        v_body := v_body || ' (' || round(v_vetting_score) || '/100)';
      END IF;
    END IF;
    IF v_rec_dep IS NOT NULL THEN
      v_body := v_body || ' • Rec. Deposit: R ' || to_char(round(v_rec_dep), 'FM999,999,999');
    END IF;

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
      v_uid,
      'owner_alert',
      'applicant_approval',
      'Applicant Ready for Owner Approval — ' || v_full_name,
      v_body,
      jsonb_build_object(
        'applicantId', v_id,
        'fullName', v_full_name,
        'unitName', v_unit_name,
        'monthlyBudgetZAR', v_budget,
        'status', v_status,
        'vettingGrade', v_vetting_grade,
        'vettingScore', v_vetting_score,
        'recommendedDepositZAR', v_rec_dep
      ),
      'open'
    )
    RETURNING id INTO v_notif_id;
  ELSE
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
      v_uid,
      'audit',
      'manager_applicant_upserted',
      CASE WHEN v_is_update THEN 'Applicant Updated — ' ELSE 'Applicant Logged — ' END || v_full_name,
      'Unit: ' || v_unit_name || ' • Status: ' || v_status,
      jsonb_build_object(
        'applicantId', v_id,
        'fullName', v_full_name,
        'unitName', v_unit_name,
        'monthlyBudgetZAR', v_budget,
        'status', v_status,
        'isUpdate', v_is_update
      ),
      'resolved'
    )
    RETURNING id INTO v_notif_id;
  END IF;

  RETURN jsonb_build_object(
    'applicant', v_saved_applicant,
    'notificationId', v_notif_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.manager_upsert_applicant(text, jsonb, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_upsert_applicant(text, jsonb, boolean, uuid) TO authenticated;

-- 9. Commission Invoice RPC: public.manager_create_commission_invoice (full_agent ONLY)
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
  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['full_agent'], p_mandate_id);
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

REVOKE ALL ON FUNCTION public.manager_create_commission_invoice(text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_create_commission_invoice(text, text, text, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
