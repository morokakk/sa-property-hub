-- ============================================================================
-- Dedicated Accountant Workbench — P0 & P1 Security & POPIA Hardening
-- Migration: 20270104_accountant_p0_p1_hardening.sql
-- Idempotent: Safe to re-run via Supabase MCP, SQL Editor, or `supabase db push`
-- Changes:
--   1. [P0-1] Harden `public.accountant_create_query`:
--      - Remove `ownerEmail` from the returned JSONB payload.
--      - Acquire `pg_advisory_xact_lock` per engagement and enforce SQL-level
--        5 queries / 15 min rate limit per actor_user_id on engagement_id.
--   2. [P0-1] Add `public._resolve_accountant_query_email_target(p_query_id uuid)`:
--      - Service-role-only lookup returning `{ ownerEmail, ownerName }` for
--        server-side Resend notifications without exposing ownerEmail via PostgREST.
--   3. [P0-2] Harden `public.get_accountant_client_portfolio(p_engagement_id uuid)`:
--      - Preserve 20270103 `||` chunking so every `jsonb_build_object(...)` stays
--        well below PostgreSQL's 100-argument FUNC_MAX_ARGS limit (54023).
--      - Strip `- 'inspectionRecord'` from active `leases`.
--      - Null-safely strip `notes` / `loggedByEmail` from `ancillary_incomes`,
--        `payment_records`, `arrears_write_offs`, `maintenance_history`, and
--        `refinance_history`.
-- ============================================================================

-- ============================================================================
-- 1. [P0-1] Harden public.accountant_create_query
-- ============================================================================
CREATE OR REPLACE FUNCTION public.accountant_create_query(
  p_engagement_id uuid,
  p_entity_type text,
  p_entity_id text,
  p_entity_label text,
  p_tax_year text,
  p_title text,
  p_body text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_eng public.accountant_engagements%ROWTYPE;
  v_entity_type text;
  v_title text;
  v_body text;
  v_entity_id text;
  v_entity_label text;
  v_tax_year text;
  v_email text;
  v_recent_count integer := 0;
  v_inserted public.accountant_queries_and_activity%ROWTYPE;
  v_owner_entity text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_eng
  FROM public.accountant_engagements
  WHERE id = p_engagement_id
    AND accountant_user_id = v_uid
    AND status = 'active'
    AND (expires_at IS NULL OR expires_at >= CURRENT_DATE)
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: active accountant engagement not found.'
      USING ERRCODE = '42501';
  END IF;

  v_entity_type := lower(trim(coalesce(p_entity_type, 'portfolio')));
  IF v_entity_type NOT IN ('portfolio', 'rental', 'flip', 'development', 'funding', 'commission_invoice', 'tax') THEN
    RAISE EXCEPTION 'Invalid entity_type.' USING ERRCODE = '22023';
  END IF;

  v_title := left(trim(coalesce(p_title, '')), 200);
  v_body := left(trim(coalesce(p_body, '')), 2000);
  IF length(v_title) = 0 OR length(v_body) = 0 THEN
    RAISE EXCEPTION 'Query title and body are required.' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('acct_query:' || p_engagement_id::text));

  SELECT count(*)
  INTO v_recent_count
  FROM public.accountant_queries_and_activity
  WHERE engagement_id = p_engagement_id
    AND actor_user_id = v_uid
    AND kind = 'query'
    AND created_at >= now() - interval '15 minutes';

  IF v_recent_count >= 5 THEN
    RAISE EXCEPTION 'Rate limit exceeded: maximum 5 queries per 15 minutes for this engagement.'
      USING ERRCODE = 'P0001';
  END IF;

  v_entity_id := nullif(left(trim(coalesce(p_entity_id, '')), 120), '');
  v_entity_label := nullif(left(trim(coalesce(p_entity_label, '')), 200), '');
  v_tax_year := nullif(left(trim(coalesce(p_tax_year, '')), 16), '');
  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', v_eng.accountant_email, '')));

  INSERT INTO public.accountant_queries_and_activity (
    engagement_id,
    owner_user_id,
    actor_user_id,
    kind,
    entity_type,
    entity_id,
    entity_label,
    tax_year,
    title,
    body,
    status,
    payload
  ) VALUES (
    v_eng.id,
    v_eng.owner_user_id,
    v_uid,
    'query',
    v_entity_type,
    v_entity_id,
    v_entity_label,
    v_tax_year,
    v_title,
    v_body,
    'needs_owner',
    jsonb_strip_nulls(jsonb_build_object(
      'accountantEmail', nullif(v_email, ''),
      'firmLabel', nullif(trim(coalesce(v_eng.firm_label, '')), '')
    ))
  )
  RETURNING * INTO v_inserted;

  SELECT coalesce(nullif(trim(owner_pr.entity_name), ''), 'Property Owner')
  INTO v_owner_entity
  FROM public.profiles owner_pr
  WHERE owner_pr.user_id = v_eng.owner_user_id
  LIMIT 1;

  RETURN jsonb_build_object(
    'query', to_jsonb(v_inserted),
    'ownerEntityName', coalesce(v_owner_entity, 'Property Owner'),
    'accountantEmail', v_email
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accountant_create_query(uuid, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accountant_create_query(uuid, text, text, text, text, text, text) TO authenticated;

-- ============================================================================
-- 2. [P0-1] Service-role-only email target resolver for server-side Resend
-- ============================================================================
CREATE OR REPLACE FUNCTION public._resolve_accountant_query_email_target(p_query_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id uuid;
  v_owner_email text;
  v_owner_name text;
BEGIN
  IF p_query_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT q.owner_user_id
  INTO v_owner_id
  FROM public.accountant_queries_and_activity q
  WHERE q.id = p_query_id
    AND q.kind = 'query'
  LIMIT 1;

  IF NOT FOUND OR v_owner_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT
    coalesce(nullif(trim(owner_pr.email), ''), owner_u.email),
    coalesce(nullif(trim(owner_pr.entity_name), ''), 'Property Owner')
  INTO v_owner_email, v_owner_name
  FROM auth.users owner_u
  LEFT JOIN public.profiles owner_pr
    ON owner_pr.user_id = owner_u.id
  WHERE owner_u.id = v_owner_id
  LIMIT 1;

  RETURN jsonb_build_object(
    'ownerEmail', v_owner_email,
    'ownerName', coalesce(v_owner_name, 'Property Owner')
  );
END;
$$;

REVOKE ALL ON FUNCTION public._resolve_accountant_query_email_target(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._resolve_accountant_query_email_target(uuid) TO service_role;

-- ============================================================================
-- 3. [P0-2] POPIA & Drive Vault Redaction Hardening in get_accountant_client_portfolio
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_accountant_client_portfolio(p_engagement_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_eng public.accountant_engagements%ROWTYPE;
  v_owner_id uuid;
  v_profile jsonb;
  v_liquid_reserve numeric := 0;
  v_rentals jsonb;
  v_flips jsonb;
  v_developments jsonb;
  v_funding jsonb;
  v_owner_invoices jsonb;
  v_manager_invoices jsonb;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_eng
  FROM public.accountant_engagements
  WHERE id = p_engagement_id
    AND accountant_user_id = v_uid
    AND status = 'active'
    AND (expires_at IS NULL OR expires_at >= CURRENT_DATE)
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: active accountant engagement not found.'
      USING ERRCODE = '42501';
  END IF;

  v_owner_id := v_eng.owner_user_id;

  -- A. Profiles (entity & tax header ONLY; extract _defaultBondCancellationFeeZAR from analyzer_draft)
  SELECT
    jsonb_build_object(
      'entityName', coalesce(nullif(trim(pr.entity_name), ''), 'Portfolio Owner'),
      'tradingAs', pr.trading_as,
      'registrationOrId', coalesce(pr.registration_or_id, ''),
      'defaultTaxEntityType', coalesce(pr.default_tax_entity_type, 'Company (27%)'),
      'marginalTaxRatePercent', coalesce(pr.marginal_tax_rate_percent, 31.0),
      'defaultPrimeRatePercent', coalesce(pr.default_prime_rate_percent, 10.75),
      'defaultAgentCommissionPercent', coalesce(pr.default_agent_commission_percent, 5.0),
      'vatExemptAgent', coalesce(pr.vat_exempt_agent, false),
      'defaultVatRegisteredDeveloper', coalesce(pr.default_vat_registered_developer, true),
      'defaultBondCancellationFeeZAR', CASE
        WHEN pr.analyzer_draft IS NOT NULL
             AND jsonb_typeof(pr.analyzer_draft) = 'object'
             AND (pr.analyzer_draft->>'_defaultBondCancellationFeeZAR') ~ '^-?\d+(\.\d+)?$'
          THEN (pr.analyzer_draft->>'_defaultBondCancellationFeeZAR')::numeric
        ELSE NULL
      END
    ),
    coalesce(pr.liquid_capital_reserve_zar, 0)
  INTO v_profile, v_liquid_reserve
  FROM public.profiles pr
  WHERE pr.user_id = v_owner_id
  LIMIT 1;

  IF v_profile IS NULL THEN
    v_profile := jsonb_build_object(
      'entityName', 'Portfolio Owner',
      'registrationOrId', '',
      'defaultTaxEntityType', 'Company (27%)',
      'marginalTaxRatePercent', 31.0,
      'defaultPrimeRatePercent', 10.75,
      'defaultAgentCommissionPercent', 5.0,
      'vatExemptAgent', false,
      'defaultVatRegisteredDeveloper', true
    );
    v_liquid_reserve := 0;
  END IF;

  -- B. Rentals (public.properties, INCLUDING status = 'Sold' for prior-FY ITR12)
  --    Split into 3 x 20-key (40-arg) jsonb_build_object blocks joined with ||
  SELECT COALESCE(jsonb_agg(item ORDER BY item->>'title' ASC), '[]'::jsonb)
  INTO v_rentals
  FROM (
    SELECT (
      jsonb_build_object(
        'id', p.id,
        'title', p.title,
        'address', p.address,
        'city', p.city,
        'province', p.province,
        'portfolioGroup', p.portfolio_group,
        'propertyType', coalesce(p.property_type, 'Sectional Title Apartment'),
        'numberOfUnits', coalesce(p.number_of_units, 1),
        'floorAreaSqm', p.floor_area_sqm,
        'status', coalesce(p.status, 'Occupied'),
        'purchaseDate', p.purchase_date,
        'purchasePriceZAR', coalesce(p.purchase_price_zar, 0),
        'marketValueZAR', coalesce(p.market_value_zar, 0),
        'soldDate', p.sold_date,
        'actualSalePriceZAR', p.actual_sale_price_zar,
        'netCashProceedsZAR', p.net_cash_proceeds_zar,
        'outstandingBondBalanceZAR', coalesce(p.outstanding_bond_balance_zar, 0),
        'bondInterestRatePercent', coalesce(p.bond_interest_rate_percent, 0),
        'loanTermYears', coalesce(p.loan_term_years, 20),
        'monthlyBondPaymentZAR', coalesce(p.monthly_bond_payment_zar, 0)
      )
      ||
      jsonb_build_object(
        'extraMonthlyPaymentZAR', p.extra_monthly_payment_zar,
        'bondPaymentEffectiveDate', p.bond_payment_effective_date,
        'managementType', p.management_type,
        'agencyName', p.agency_name,
        'agencyCommissionPercent', p.agency_commission_percent,
        'agencyVatApplicable', p.agency_vat_applicable,
        'monthlyGrossRentZAR', coalesce(p.monthly_gross_rent_zar, 0),
        'monthlyLeviesZAR', coalesce(p.monthly_levies_zar, 0),
        'monthlyRatesTaxesZAR', coalesce(p.monthly_rates_taxes_zar, 0),
        'monthlyAgentFeeZAR', coalesce(p.monthly_agent_fee_zar, 0),
        'monthlyMaintenanceReserveZAR', coalesce(p.monthly_maintenance_reserve_zar, 0),
        'monthlyCommunalServicesZAR', p.monthly_communal_services_zar,
        'monthlyPrepaidVendingFeeZAR', p.monthly_prepaid_vending_fee_zar,
        'annualBuildingInsuranceZAR', p.annual_building_insurance_zar,
        'ancillaryIncomes', CASE
          WHEN jsonb_typeof(p.ancillary_incomes) = 'array' THEN
            COALESCE(
              (SELECT jsonb_agg(elem - 'notes') FROM jsonb_array_elements(p.ancillary_incomes) AS elem),
              '[]'::jsonb
            )
          ELSE '[]'::jsonb
        END,
        'paymentRecords', CASE
          WHEN jsonb_typeof(p.payment_records) = 'array' THEN
            COALESCE(
              (SELECT jsonb_agg(elem - 'notes' - 'loggedByEmail') FROM jsonb_array_elements(p.payment_records) AS elem),
              '[]'::jsonb
            )
          ELSE '[]'::jsonb
        END,
        'arrearsOpeningBalanceZAR', p.arrears_opening_balance_zar,
        'arrearsWriteOffs', CASE
          WHEN jsonb_typeof(p.arrears_write_offs) = 'array' THEN
            COALESCE(
              (SELECT jsonb_agg(elem - 'notes') FROM jsonb_array_elements(p.arrears_write_offs) AS elem),
              '[]'::jsonb
            )
          ELSE '[]'::jsonb
        END,
        'unpaidUtilityArrearsZAR', p.unpaid_utility_arrears_zar,
        'transactions', COALESCE(p.transactions, '[]'::jsonb)
      )
      ||
      jsonb_build_object(
        'maintenanceHistory', CASE
          WHEN jsonb_typeof(p.maintenance_history) = 'array' THEN
            COALESCE(
              (SELECT jsonb_agg(elem - 'loggedByEmail') FROM jsonb_array_elements(p.maintenance_history) AS elem),
              '[]'::jsonb
            )
          ELSE '[]'::jsonb
        END,
        'refinanceHistory', CASE
          WHEN jsonb_typeof(p.refinance_history) = 'array' THEN
            COALESCE(
              (SELECT jsonb_agg(elem - 'notes') FROM jsonb_array_elements(p.refinance_history) AS elem),
              '[]'::jsonb
            )
          ELSE '[]'::jsonb
        END,
        'convertedFromFlipId', p.converted_from_flip_id,
        'isBrrrrProperty', p.is_brrrr_property,
        'totalEquityExtractedZAR', p.total_equity_extracted_zar,
        'taxEntityTypeOverride', p.tax_entity_type_override,
        'section13sexAnnualShieldZAR', p.section_13sex_annual_shield_zar,
        'utilityType', p.utility_type,
        'prepaidVendorName', p.prepaid_vendor_name,
        'cocChecklist', CASE
          WHEN p.coc_checklist IS NOT NULL AND jsonb_typeof(p.coc_checklist) = 'object'
            THEN p.coc_checklist - '_zoningProfile' - '_exitMeta'
          ELSE NULL
        END,
        'zoningProfile', CASE
          WHEN p.coc_checklist IS NOT NULL AND jsonb_typeof(p.coc_checklist) = 'object'
            THEN p.coc_checklist->'_zoningProfile'
          ELSE NULL
        END,
        'bondCancellationFeeZAR', CASE
          WHEN p.coc_checklist IS NOT NULL AND jsonb_typeof(p.coc_checklist->'_exitMeta') = 'object'
               AND (p.coc_checklist->'_exitMeta'->>'bondCancellationFeeZAR') ~ '^-?\d+(\.\d+)?$'
            THEN (p.coc_checklist->'_exitMeta'->>'bondCancellationFeeZAR')::numeric
          ELSE NULL
        END,
        'earlyTerminationNoticeGiven', CASE
          WHEN p.coc_checklist IS NOT NULL AND jsonb_typeof(p.coc_checklist->'_exitMeta') = 'object'
               AND p.coc_checklist->'_exitMeta' ? 'earlyTerminationNoticeGiven'
            THEN (p.coc_checklist->'_exitMeta'->>'earlyTerminationNoticeGiven')::boolean
          ELSE NULL
        END,
        'earlyTerminationPenaltyZAR', CASE
          WHEN p.coc_checklist IS NOT NULL AND jsonb_typeof(p.coc_checklist->'_exitMeta') = 'object'
               AND (p.coc_checklist->'_exitMeta'->>'earlyTerminationPenaltyZAR') ~ '^-?\d+(\.\d+)?$'
            THEN (p.coc_checklist->'_exitMeta'->>'earlyTerminationPenaltyZAR')::numeric
          ELSE NULL
        END,
        'exitCommissionPercent', CASE
          WHEN p.coc_checklist IS NOT NULL AND jsonb_typeof(p.coc_checklist->'_exitMeta') = 'object'
               AND (p.coc_checklist->'_exitMeta'->>'exitCommissionPercent') ~ '^-?\d+(\.\d+)?$'
            THEN (p.coc_checklist->'_exitMeta'->>'exitCommissionPercent')::numeric
          ELSE NULL
        END,
        'convertedFromDevelopmentId', CASE
          WHEN p.coc_checklist IS NOT NULL AND jsonb_typeof(p.coc_checklist->'_exitMeta') = 'object'
            THEN p.coc_checklist->'_exitMeta'->>'convertedFromDevelopmentId'
          ELSE NULL
        END,
        'totalCapitalDeployedZAR', CASE
          WHEN p.coc_checklist IS NOT NULL AND jsonb_typeof(p.coc_checklist->'_exitMeta') = 'object'
               AND (p.coc_checklist->'_exitMeta'->>'totalCapitalDeployedZAR') ~ '^-?\d+(\.\d+)?$'
            THEN (p.coc_checklist->'_exitMeta'->>'totalCapitalDeployedZAR')::numeric
          ELSE NULL
        END,
        -- Strictly strip vettingScorecard, guarantorContact, deedOfSuretyshipRef, statementToken,
        -- tenantPhone, tenantEmail, guarantorName, noticeNotes, inspectionRecord (keep tenantName).
        'leases', (
          SELECT COALESCE(
            jsonb_agg(
              lease_elem
                - 'vettingScorecard'
                - 'guarantorContact'
                - 'deedOfSuretyshipRef'
                - 'statementToken'
                - 'tenantPhone'
                - 'tenantEmail'
                - 'guarantorName'
                - 'noticeNotes'
                - 'inspectionRecord'
            ),
            '[]'::jsonb
          )
          FROM jsonb_array_elements(COALESCE(p.leases, '[]'::jsonb)) AS lease_elem
        ),
        'archivedLeases', (
          SELECT COALESCE(
            jsonb_agg(
              arch_elem
                - 'tenantPhone'
                - 'tenantEmail'
                - 'statementToken'
                - 'forwardingNotes'
                - 'inspectionRecord'
            ),
            '[]'::jsonb
          )
          FROM jsonb_array_elements(COALESCE(p.archived_leases, '[]'::jsonb)) AS arch_elem
        ),
        'utilityStatements', (
          SELECT COALESCE(
            jsonb_agg(
              stmt_elem
                - 'rawText'
                - 'extractedMeterReadings'
            ),
            '[]'::jsonb
          )
          FROM jsonb_array_elements(COALESCE(p.utility_statements, '[]'::jsonb)) AS stmt_elem
        )
      )
    ) AS item
    FROM public.properties p
    WHERE p.user_id = v_owner_id
  ) sub;

  -- C. Flips + nested boq_items (strip notes, exit_notes, drive_vault, _commentsLedger, funder contacts, occupant_risk)
  --    Split into 23-key (46-arg) || 22-key (44-arg) blocks
  SELECT COALESCE(jsonb_agg(item ORDER BY item->>'title' ASC), '[]'::jsonb)
  INTO v_flips
  FROM (
    SELECT (
      jsonb_build_object(
        'id', f.id,
        'title', f.title,
        'address', f.address,
        'city', f.city,
        'province', f.province,
        'propertyType', f.property_type,
        'numberOfUnits', coalesce(f.number_of_units, 1),
        'floorAreaSqm', f.floor_area_sqm,
        'strategy', f.strategy,
        'projectStrategy', coalesce(f.project_strategy, 'flip_for_sale'),
        'purchaseDate', f.purchase_date,
        'purchasePriceZAR', coalesce(f.purchase_price_zar, 0),
        'acquisitionCostsZAR', coalesce(f.acquisition_costs_zar, 0),
        'baselineRenovationBudgetZAR', coalesce(f.baseline_renovation_budget_zar, 0),
        'estimatedDurationMonths', f.estimated_duration_months,
        'monthlyHoldingCostZAR', f.monthly_holding_cost_zar,
        'monthlyBondPaymentZAR', f.monthly_bond_payment_zar,
        'monthlyLeviesZAR', f.monthly_levies_zar,
        'monthlyRatesTaxesZAR', f.monthly_rates_taxes_zar,
        'monthlyOtherHoldingCostZAR', f.monthly_other_holding_cost_zar,
        'municipalValuationZAR', f.municipal_valuation_zar,
        'bondPaymentEffectiveDate', f.bond_payment_effective_date,
        'targetExitPriceZAR', coalesce(f.target_exit_price_zar, 0)
      )
      ||
      jsonb_build_object(
        'exitCommissionPercent', f.exit_commission_percent,
        'targetCompletionDate', f.target_completion_date,
        'currentPhase', f.current_phase,
        'linkedFundingIds', COALESCE(to_jsonb(f.linked_funding_ids), '[]'::jsonb),
        'status', coalesce(f.status, 'Active'),
        'actualSalePriceZAR', f.actual_sale_price_zar,
        'netCashProceedsZAR', f.net_cash_proceeds_zar,
        'soldDate', f.sold_date,
        'exitStrategy', f.exit_strategy,
        'convertedToRentalId', f.converted_to_rental_id,
        'taxEntityType', f.tax_entity_type,
        'fundingRequiredZAR', f.funding_required_zar,
        'capitalRaisedZAR', f.capital_raised_zar,
        'municipalClearance', CASE
          WHEN f.municipal_clearance IS NOT NULL AND jsonb_typeof(f.municipal_clearance) = 'object'
            THEN f.municipal_clearance - 'disputeNotes'
          ELSE NULL
        END,
        'drawSchedule', f.draw_schedule,
        'zoningProfile', CASE
          WHEN f.coc_checklist IS NOT NULL AND jsonb_typeof(f.coc_checklist) = 'object'
            THEN f.coc_checklist->'_zoningProfile'
          ELSE NULL
        END,
        'graduatedUnitsCount', CASE
          WHEN f.coc_checklist IS NOT NULL AND jsonb_typeof(f.coc_checklist) = 'object'
               AND (f.coc_checklist->>'_graduatedUnitsCount') ~ '^\d+$'
            THEN (f.coc_checklist->>'_graduatedUnitsCount')::integer
          ELSE NULL
        END,
        'linkedRentalPropertyId', CASE
          WHEN f.coc_checklist IS NOT NULL AND jsonb_typeof(f.coc_checklist) = 'object'
            THEN f.coc_checklist->>'_linkedRentalPropertyId'
          ELSE NULL
        END,
        'bondCancellationFeeZAR', CASE
          WHEN f.coc_checklist IS NOT NULL AND jsonb_typeof(f.coc_checklist->'_exitMeta') = 'object'
               AND (f.coc_checklist->'_exitMeta'->>'bondCancellationFeeZAR') ~ '^-?\d+(\.\d+)?$'
            THEN (f.coc_checklist->'_exitMeta'->>'bondCancellationFeeZAR')::numeric
          ELSE NULL
        END,
        'earlyTerminationNoticeGiven', CASE
          WHEN f.coc_checklist IS NOT NULL AND jsonb_typeof(f.coc_checklist->'_exitMeta') = 'object'
               AND f.coc_checklist->'_exitMeta' ? 'earlyTerminationNoticeGiven'
            THEN (f.coc_checklist->'_exitMeta'->>'earlyTerminationNoticeGiven')::boolean
          ELSE NULL
        END,
        'earlyTerminationPenaltyZAR', CASE
          WHEN f.coc_checklist IS NOT NULL AND jsonb_typeof(f.coc_checklist->'_exitMeta') = 'object'
               AND (f.coc_checklist->'_exitMeta'->>'earlyTerminationPenaltyZAR') ~ '^-?\d+(\.\d+)?$'
            THEN (f.coc_checklist->'_exitMeta'->>'earlyTerminationPenaltyZAR')::numeric
          ELSE NULL
        END,
        'boq', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'id', b.id,
                'category', b.category,
                'itemDescription', b.item_description,
                'unit', b.unit,
                'quantity', coalesce(b.quantity, 1),
                'baselineUnitCostZAR', coalesce(b.baseline_unit_cost_zar, 0),
                'baselineTotalZAR', coalesce(b.baseline_total_zar, 0),
                'actualCostZAR', coalesce(b.actual_cost_zar, 0),
                'varianceZAR', coalesce(b.variance_zar, 0),
                'supplierOrContractor', coalesce(b.supplier_or_contractor, ''),
                'status', coalesce(b.status, 'Not Started'),
                'invoiceRef', b.invoice_ref,
                'milestonePhase', b.milestone_phase,
                'retentionPercent', b.retention_percent,
                'isSponsoredOrBarter', b.is_sponsored_or_barter,
                'commercialRetailValueZAR', b.commercial_retail_value_zar,
                'actualCashOutflowZAR', b.actual_cash_outflow_zar
              )
              ORDER BY b.category ASC, b.item_description ASC
            ),
            '[]'::jsonb
          )
          FROM public.boq_items b
          WHERE b.user_id = v_owner_id
            AND b.flip_id = f.id
        )
      )
    ) AS item
    FROM public.flips f
    WHERE f.user_id = v_owner_id
  ) sub;

  -- D. Developments (strip notes, drive_vault, comments_ledger, share_token, units[].conveyancerRef & buyerName)
  --    Split into 16-key (32-arg) || 15-key (30-arg) blocks
  SELECT COALESCE(jsonb_agg(item ORDER BY item->>'title' ASC), '[]'::jsonb)
  INTO v_developments
  FROM (
    SELECT (
      jsonb_build_object(
        'id', d.id,
        'title', d.title,
        'address', d.address,
        'city', d.city,
        'province', d.province,
        'developmentType', d.development_type,
        'isVatRegisteredDeveloper', coalesce(d.is_vat_registered_developer, false),
        'taxEntityType', d.tax_entity_type,
        'currentPhase', d.current_phase,
        'preApprovalMonths', coalesce(d.pre_approval_months, 0),
        'constructionMonths', coalesce(d.construction_months, 0),
        'sellDownMonths', coalesce(d.sell_down_months, 0),
        'landPurchasePriceZAR', coalesce(d.land_purchase_price_zar, 0),
        'isDeferredLandPaymentLAA', coalesce(d.is_deferred_land_payment_laa, false),
        'acquisitionCostsZAR', coalesce(d.acquisition_costs_zar, 0),
        'sec118ArrearsZAR', coalesce(d.sec118_arrears_zar, 0)
      )
      ||
      jsonb_build_object(
        'softCosts', COALESCE(d.soft_costs, '{}'::jsonb),
        'totalBuildableAreaSqm', coalesce(d.total_buildable_area_sqm, 0),
        'budgetedHardCostPerSqmZAR', coalesce(d.budgeted_hard_cost_per_sqm_zar, 0),
        'contingencyPercent', coalesce(d.contingency_percent, 0),
        'boqItems', COALESCE(d.boq_items, '[]'::jsonb),
        'monthlyPreApprovalHoldingBurnZAR', coalesce(d.monthly_pre_approval_holding_burn_zar, 0),
        'monthlyConstructionHoldingBurnZAR', coalesce(d.monthly_construction_holding_burn_zar, 0),
        'developmentFacilityLimitZAR', coalesce(d.development_facility_limit_zar, 0),
        'developmentFacilityDrawnZAR', coalesce(d.development_facility_drawn_zar, 0),
        'developmentFacilityRepaidZAR', coalesce(d.development_facility_repaid_zar, 0),
        'preSalesHurdlePercent', coalesce(d.pre_sales_hurdle_percent, 0),
        'linkedFundingSourceId', d.linked_funding_source_id,
        'approvals', CASE
          WHEN d.approvals IS NOT NULL AND jsonb_typeof(d.approvals) = 'object'
            THEN d.approvals - '_zoningProfile'
          ELSE '{}'::jsonb
        END,
        'zoningProfile', CASE
          WHEN d.approvals IS NOT NULL AND jsonb_typeof(d.approvals) = 'object'
            THEN d.approvals->'_zoningProfile'
          ELSE NULL
        END,
        'units', (
          SELECT COALESCE(
            jsonb_agg(unit_elem - 'conveyancerRef' - 'buyerName'),
            '[]'::jsonb
          )
          FROM jsonb_array_elements(COALESCE(d.units, '[]'::jsonb)) AS unit_elem
        )
      )
    ) AS item
    FROM public.developments d
    WHERE d.user_id = v_owner_id
  ) sub;

  -- E. Funding Sources (strip notes, delay_notes, email_phone, contact_person, entity_or_contact, security_offered)
  SELECT COALESCE(jsonb_agg(item ORDER BY item->>'lenderName' ASC), '[]'::jsonb)
  INTO v_funding
  FROM (
    SELECT jsonb_build_object(
      'id', fs.id,
      'lenderName', fs.lender_name,
      'fundingType', fs.funding_type,
      'capitalAmountZAR', coalesce(fs.capital_amount_zar, 0),
      'drawnAmountZAR', fs.drawn_amount_zar,
      'disbursementDate', fs.disbursement_date,
      'maturityDate', fs.maturity_date,
      'returnTermsType', fs.return_terms_type,
      'returnRatePercent', coalesce(fs.return_rate_percent, 0),
      'paymentSchedule', fs.payment_schedule,
      'linkedDealId', fs.linked_deal_id,
      'linkedDealName', fs.linked_deal_name,
      'totalRepaidZAR', coalesce(fs.total_repaid_zar, 0),
      'totalInterestPaidZAR', fs.total_interest_paid_zar,
      'status', fs.status,
      'tranches', COALESCE(fs.tranches, '[]'::jsonb),
      'delayExtensionDays', fs.delay_extension_days,
      'originalMaturityDate', fs.original_maturity_date,
      'lastPaymentReference', fs.last_payment_reference
    ) AS item
    FROM public.funding_sources fs
    WHERE fs.user_id = v_owner_id
  ) sub;

  -- F. Owner Commission Invoices (deductible expenses: acknowledged or resolved ONLY; strip bank details)
  SELECT COALESCE(jsonb_agg(item ORDER BY item->>'createdAt' DESC), '[]'::jsonb)
  INTO v_owner_invoices
  FROM (
    SELECT jsonb_build_object(
      'id', m.id,
      'mandateId', m.mandate_id,
      'ownerUserId', m.owner_user_id,
      'propertyId', m.property_id,
      'actorUserId', m.actor_user_id,
      'title', m.title,
      'body', m.body,
      'status', m.status,
      'createdAt', m.created_at,
      'metadata', (
        (COALESCE(m.payload, '{}'::jsonb) - 'notes' - 'managerEmail' - 'issuerSnapshot')
        || CASE
          WHEN jsonb_typeof(m.payload->'issuerSnapshot') = 'object' THEN
            jsonb_build_object(
              'issuerSnapshot',
              (m.payload->'issuerSnapshot')
                - 'bankName'
                - 'accountHolder'
                - 'accountNumber'
                - 'accountType'
                - 'branchCode'
                - 'swiftCode'
                - 'remittanceInstructions'
            )
          ELSE '{}'::jsonb
        END
      )
    ) AS item
    FROM public.mandate_activity_and_notifications m
    WHERE m.kind = 'commission_invoice'
      AND m.owner_user_id = v_owner_id
      AND m.status IN ('acknowledged', 'resolved')
  ) sub;

  -- G. Manager Commission Invoices (taxable agency income if client is also a manager; all statuses; strip bank details)
  SELECT COALESCE(jsonb_agg(item ORDER BY item->>'createdAt' DESC), '[]'::jsonb)
  INTO v_manager_invoices
  FROM (
    SELECT jsonb_build_object(
      'id', m.id,
      'mandateId', m.mandate_id,
      'ownerUserId', m.owner_user_id,
      'propertyId', m.property_id,
      'actorUserId', m.actor_user_id,
      'title', m.title,
      'body', m.body,
      'status', m.status,
      'createdAt', m.created_at,
      'metadata', (
        (COALESCE(m.payload, '{}'::jsonb) - 'notes' - 'managerEmail' - 'issuerSnapshot')
        || CASE
          WHEN jsonb_typeof(m.payload->'issuerSnapshot') = 'object' THEN
            jsonb_build_object(
              'issuerSnapshot',
              (m.payload->'issuerSnapshot')
                - 'bankName'
                - 'accountHolder'
                - 'accountNumber'
                - 'accountType'
                - 'branchCode'
                - 'swiftCode'
                - 'remittanceInstructions'
            )
          ELSE '{}'::jsonb
        END
      )
    ) AS item
    FROM public.mandate_activity_and_notifications m
    WHERE m.kind = 'commission_invoice'
      AND m.actor_user_id = v_owner_id
  ) sub;

  -- NOTE: public.opportunities is intentionally 100% excluded.
  RETURN jsonb_build_object(
    'engagement', jsonb_build_object(
      'id', v_eng.id,
      'ownerUserId', v_eng.owner_user_id,
      'accountantUserId', v_eng.accountant_user_id,
      'accountantEmail', v_eng.accountant_email,
      'firmLabel', v_eng.firm_label,
      'status', v_eng.status,
      'allowExports', v_eng.allow_exports,
      'expiresAt', CASE WHEN v_eng.expires_at IS NOT NULL THEN to_char(v_eng.expires_at, 'YYYY-MM-DD') ELSE NULL END,
      'revokedAt', v_eng.revoked_at,
      'createdAt', v_eng.created_at,
      'updatedAt', v_eng.updated_at
    ),
    'investorProfile', v_profile,
    'liquidCapitalReserve', v_liquid_reserve,
    'rentals', COALESCE(v_rentals, '[]'::jsonb),
    'flips', COALESCE(v_flips, '[]'::jsonb),
    'developments', COALESCE(v_developments, '[]'::jsonb),
    'funding', COALESCE(v_funding, '[]'::jsonb),
    'ownerCommissionInvoices', COALESCE(v_owner_invoices, '[]'::jsonb),
    'managerCommissionInvoices', COALESCE(v_manager_invoices, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_accountant_client_portfolio(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_accountant_client_portfolio(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
