-- ============================================================================
-- Migration: 20261223_manager_applicant_workflow.sql
-- Purpose:   Owner-Approved Manager Applicant Workflow.
--            Allows delegated property managers (ops_manager / full_agent) to
--            capture, update, vet, decline, and submit applicants for owner
--            approval via a narrow SECURITY DEFINER RPC.
-- Security:  - Zero raw UPDATE RLS for managers on public.properties.
--            - Guarded by public._assert_active_mandate() and FOR UPDATE lock.
--            - Rejects status = 'Placed' input and protects already-placed
--              applicants from manager modification (SQLSTATE 22023).
--            - Prevents duplicate owner_alert notifications when an applicant
--              has already been submitted for owner approval.
--            - Never returns owner wealth, bond, equity, or tax fields.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.manager_upsert_applicant(
  p_property_id text,
  p_applicant jsonb,
  p_notify_owner boolean DEFAULT false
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
  v_mandate := public._assert_active_mandate(p_property_id, ARRAY['ops_manager', 'full_agent']);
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

REVOKE ALL ON FUNCTION public.manager_upsert_applicant(text, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manager_upsert_applicant(text, jsonb, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
