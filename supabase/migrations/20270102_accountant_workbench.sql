-- ============================================================================
-- Dedicated Accountant Workbench — Phase 1A
-- Migration: 20270102_accountant_workbench.sql
-- Idempotent: Safe to re-run via Supabase MCP, SQL Editor, or `supabase db push`
-- Security:
--   - Zero direct SELECT RLS on core portfolio tables for accountants.
--   - All client financial reads go strictly through SECURITY DEFINER allow-list
--     RPC `public.get_accountant_client_portfolio(p_engagement_id uuid)`.
--   - All writes to `public.accountant_queries_and_activity` go strictly through
--     SECURITY DEFINER RPCs (no direct INSERT/UPDATE/DELETE grants).
--   - All functions declare `SET search_path = public, pg_temp` and explicitly
--     REVOKE ALL FROM PUBLIC, anon (except public invite preview RPC).
-- ============================================================================

-- 1. public.accountant_engagements (1:1 Owner <-> Accountant link)
CREATE TABLE IF NOT EXISTS public.accountant_engagements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  accountant_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  accountant_email text NOT NULL CHECK (
    accountant_email = lower(trim(accountant_email))
    AND length(trim(accountant_email)) > 3
  ),
  firm_label text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'expired', 'revoked')),
  allow_exports boolean NOT NULL DEFAULT true,
  expires_at date DEFAULT NULL, -- NULL = ongoing until revoked
  revoked_at timestamptz,
  invite_token text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_acct_not_self CHECK (
    accountant_user_id IS NULL OR accountant_user_id <> owner_user_id
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_acct_engagements_unique_active_email
  ON public.accountant_engagements (owner_user_id, lower(accountant_email))
  WHERE status IN ('pending', 'active');

CREATE INDEX IF NOT EXISTS idx_acct_engagements_owner
  ON public.accountant_engagements (owner_user_id, status);

CREATE INDEX IF NOT EXISTS idx_acct_engagements_acct_status
  ON public.accountant_engagements (accountant_user_id, status);

CREATE INDEX IF NOT EXISTS idx_acct_engagements_email_status
  ON public.accountant_engagements (lower(accountant_email), status);

ALTER TABLE public.accountant_engagements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.accountant_engagements FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accountant_engagements TO authenticated;

DROP POLICY IF EXISTS acct_engagements_owner_all ON public.accountant_engagements;
CREATE POLICY acct_engagements_owner_all
  ON public.accountant_engagements
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = owner_user_id)
  WITH CHECK ((SELECT auth.uid()) = owner_user_id);

DROP POLICY IF EXISTS acct_engagements_accountant_select ON public.accountant_engagements;
CREATE POLICY acct_engagements_accountant_select
  ON public.accountant_engagements
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = accountant_user_id
    OR (
      status = 'pending'
      AND lower(accountant_email) = lower(coalesce((SELECT auth.jwt() ->> 'email'), ''))
    )
  );

-- 2. public.accountant_queries_and_activity (Queries + Export Audit + Engagement Audit)
CREATE TABLE IF NOT EXISTS public.accountant_queries_and_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id uuid NOT NULL REFERENCES public.accountant_engagements(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('query', 'export_audit', 'engagement_audit')),
  entity_type text CHECK (
    entity_type IS NULL
    OR entity_type IN ('portfolio', 'rental', 'flip', 'development', 'funding', 'commission_invoice', 'tax')
  ),
  entity_id text,
  entity_label text,
  tax_year text,
  title text NOT NULL,
  body text,
  owner_reply text,
  owner_replied_at timestamptz,
  cleared_at timestamptz,
  status text NOT NULL DEFAULT 'needs_owner' CHECK (status IN ('needs_owner', 'owner_replied', 'cleared', 'logged')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_acct_activity_owner_kind_status
  ON public.accountant_queries_and_activity (owner_user_id, kind, status);

CREATE INDEX IF NOT EXISTS idx_acct_activity_engagement_created
  ON public.accountant_queries_and_activity (engagement_id, created_at DESC);

ALTER TABLE public.accountant_queries_and_activity ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.accountant_queries_and_activity FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.accountant_queries_and_activity FROM authenticated;
GRANT SELECT ON public.accountant_queries_and_activity TO authenticated;

DROP POLICY IF EXISTS acct_activity_owner_select ON public.accountant_queries_and_activity;
CREATE POLICY acct_activity_owner_select
  ON public.accountant_queries_and_activity
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = owner_user_id);

DROP POLICY IF EXISTS acct_activity_accountant_select ON public.accountant_queries_and_activity;
CREATE POLICY acct_activity_accountant_select
  ON public.accountant_queries_and_activity
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.accountant_engagements e
      WHERE e.id = accountant_queries_and_activity.engagement_id
        AND e.accountant_user_id = (SELECT auth.uid())
        AND e.status = 'active'
        AND (e.expires_at IS NULL OR e.expires_at >= CURRENT_DATE)
    )
  );

-- ============================================================================
-- 3. RPC 1: public.get_public_accountant_invite_preview(p_token text)
--    POPIA-minimized public preview for /invite/accountant/[token].
--    Zero financial, property, or tenant PII leaked before authentication.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_public_accountant_invite_preview(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_token text;
  v_row record;
  v_local text;
  v_domain text;
  v_masked_email text;
  v_effective_status text;
BEGIN
  IF p_token IS NULL THEN
    RETURN NULL;
  END IF;

  v_token := trim(p_token);
  IF length(v_token) < 16 THEN
    RETURN NULL;
  END IF;

  SELECT
    e.id AS engagement_id,
    e.status,
    e.accountant_email,
    e.firm_label,
    e.allow_exports,
    e.expires_at,
    owner_pr.entity_name AS owner_entity_name
  INTO v_row
  FROM public.accountant_engagements e
  LEFT JOIN public.profiles owner_pr
    ON owner_pr.user_id = e.owner_user_id
  WHERE e.invite_token = v_token
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_local := split_part(v_row.accountant_email, '@', 1);
  v_domain := split_part(v_row.accountant_email, '@', 2);

  IF length(v_local) > 2 THEN
    v_masked_email := left(v_local, 1) || '***' || right(v_local, 1) || '@' || v_domain;
  ELSIF length(v_local) > 0 THEN
    v_masked_email := left(v_local, 1) || '***@' || v_domain;
  ELSE
    v_masked_email := '***@' || v_domain;
  END IF;

  IF v_row.status = 'pending' AND v_row.expires_at IS NOT NULL AND v_row.expires_at < CURRENT_DATE THEN
    v_effective_status := 'expired';
  ELSIF v_row.status = 'active' AND v_row.expires_at IS NOT NULL AND v_row.expires_at < CURRENT_DATE THEN
    v_effective_status := 'expired';
  ELSE
    v_effective_status := v_row.status;
  END IF;

  RETURN jsonb_build_object(
    'engagementId', v_row.engagement_id,
    'status', v_effective_status,
    'ownerEntityName', coalesce(nullif(trim(v_row.owner_entity_name), ''), 'Property Owner'),
    'firmLabel', nullif(trim(coalesce(v_row.firm_label, '')), ''),
    'allowExports', v_row.allow_exports,
    'expiresAt', CASE WHEN v_row.expires_at IS NOT NULL THEN to_char(v_row.expires_at, 'YYYY-MM-DD') ELSE NULL END,
    'maskedAccountantEmail', v_masked_email
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_accountant_invite_preview(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_accountant_invite_preview(text) TO anon, authenticated, service_role;

-- ============================================================================
-- 4. RPC 2: public.respond_to_accountant_engagement
-- ============================================================================
CREATE OR REPLACE FUNCTION public.respond_to_accountant_engagement(
  p_engagement_id uuid,
  p_decision text,
  p_invite_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_email text;
  v_eng public.accountant_engagements%ROWTYPE;
  v_updated public.accountant_engagements%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', '')));

  IF v_uid IS NULL OR length(v_email) = 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Your account must have a verified email to respond to an accountant invitation.'
    );
  END IF;

  IF p_decision NOT IN ('accept', 'decline') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid decision.');
  END IF;

  SELECT *
  INTO v_eng
  FROM public.accountant_engagements
  WHERE id = p_engagement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Accountant invitation not found.');
  END IF;

  IF v_eng.owner_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'You cannot accept your own accountant invitation.');
  END IF;

  IF v_eng.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'This accountant invitation is no longer pending.');
  END IF;

  IF lower(trim(v_eng.accountant_email)) <> v_email THEN
    RETURN jsonb_build_object('success', false, 'error', 'This invitation was issued to a different email address.');
  END IF;

  IF p_invite_token IS NOT NULL AND length(trim(p_invite_token)) > 0 AND v_eng.invite_token <> trim(p_invite_token) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid invitation token.');
  END IF;

  IF p_decision = 'accept' AND v_eng.expires_at IS NOT NULL AND v_eng.expires_at < CURRENT_DATE THEN
    RETURN jsonb_build_object('success', false, 'error', 'This accountant invitation has already expired.');
  END IF;

  IF p_decision = 'accept' THEN
    UPDATE public.accountant_engagements
    SET accountant_user_id = v_uid,
        status = 'active',
        updated_at = now()
    WHERE id = p_engagement_id
    RETURNING * INTO v_updated;
  ELSE
    UPDATE public.accountant_engagements
    SET status = 'revoked',
        revoked_at = now(),
        updated_at = now()
    WHERE id = p_engagement_id
    RETURNING * INTO v_updated;
  END IF;

  INSERT INTO public.accountant_queries_and_activity (
    engagement_id,
    owner_user_id,
    actor_user_id,
    kind,
    entity_type,
    title,
    payload,
    status
  ) VALUES (
    v_updated.id,
    v_updated.owner_user_id,
    v_uid,
    'engagement_audit',
    'portfolio',
    CASE WHEN p_decision = 'accept'
      THEN 'Accountant engagement accepted by ' || v_email
      ELSE 'Accountant engagement declined by ' || v_email
    END,
    jsonb_build_object('accountantEmail', v_email, 'decision', p_decision),
    'logged'
  );

  RETURN jsonb_build_object('success', true, 'engagement', to_jsonb(v_updated));
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_accountant_engagement(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_accountant_engagement(uuid, text, text) TO authenticated;

-- ============================================================================
-- 5. RPC 3: public.owner_log_accountant_engagement_audit
--    Allows user-JWT Server Actions to log engagement lifecycle audit entries
--    without needing direct INSERT grants or SUPABASE_SERVICE_ROLE_KEY.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.owner_log_accountant_engagement_audit(
  p_engagement_id uuid,
  p_title text,
  p_body text DEFAULT NULL,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_eng public.accountant_engagements%ROWTYPE;
  v_title text;
  v_body text;
  v_payload jsonb;
  v_inserted public.accountant_queries_and_activity%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required.' USING ERRCODE = '42501';
  END IF;

  v_title := left(trim(coalesce(p_title, '')), 200);
  IF length(v_title) = 0 THEN
    RAISE EXCEPTION 'Audit title is required.' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_eng
  FROM public.accountant_engagements
  WHERE id = p_engagement_id
    AND owner_user_id = v_uid
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: accountant engagement not found for this owner.'
      USING ERRCODE = '42501';
  END IF;

  v_body := nullif(left(trim(coalesce(p_body, '')), 2000), '');
  v_payload := CASE
    WHEN p_payload IS NOT NULL AND jsonb_typeof(p_payload) = 'object' THEN p_payload
    ELSE '{}'::jsonb
  END;

  INSERT INTO public.accountant_queries_and_activity (
    engagement_id,
    owner_user_id,
    actor_user_id,
    kind,
    entity_type,
    title,
    body,
    payload,
    status
  ) VALUES (
    v_eng.id,
    v_uid,
    v_uid,
    'engagement_audit',
    'portfolio',
    v_title,
    v_body,
    v_payload,
    'logged'
  )
  RETURNING * INTO v_inserted;

  RETURN to_jsonb(v_inserted);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_log_accountant_engagement_audit(uuid, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_log_accountant_engagement_audit(uuid, text, text, jsonb) TO authenticated;

-- ============================================================================
-- 6. RPC 4: public.list_incoming_accountant_engagements()
--    Lightweight metadata list for Sidebar visibility and client switcher.
--    Returns zero portfolio financial rows.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.list_incoming_accountant_engagements()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_email text;
  v_result jsonb;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', '')));

  SELECT COALESCE(jsonb_agg(item ORDER BY item->>'createdAt' DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT jsonb_build_object(
      'id', e.id,
      'ownerUserId', e.owner_user_id,
      'accountantUserId', e.accountant_user_id,
      'accountantEmail', e.accountant_email,
      'firmLabel', e.firm_label,
      'status', CASE
        WHEN e.status IN ('pending', 'active') AND e.expires_at IS NOT NULL AND e.expires_at < CURRENT_DATE
          THEN 'expired'
        ELSE e.status
      END,
      'allowExports', e.allow_exports,
      'expiresAt', CASE WHEN e.expires_at IS NOT NULL THEN to_char(e.expires_at, 'YYYY-MM-DD') ELSE NULL END,
      'revokedAt', e.revoked_at,
      'createdAt', e.created_at,
      'updatedAt', e.updated_at,
      'ownerEntityName', coalesce(nullif(trim(owner_pr.entity_name), ''), 'Property Owner'),
      'ownerTaxEntityType', coalesce(owner_pr.default_tax_entity_type, 'Company (27%)'),
      'openQueryCount', (
        SELECT count(*)::integer
        FROM public.accountant_queries_and_activity q
        WHERE q.engagement_id = e.id
          AND q.kind = 'query'
          AND q.status = 'needs_owner'
      ),
      'repliedQueryCount', (
        SELECT count(*)::integer
        FROM public.accountant_queries_and_activity q
        WHERE q.engagement_id = e.id
          AND q.kind = 'query'
          AND q.status = 'owner_replied'
      )
    ) AS item
    FROM public.accountant_engagements e
    LEFT JOIN public.profiles owner_pr
      ON owner_pr.user_id = e.owner_user_id
    WHERE e.accountant_user_id = v_uid
       OR (
         e.status = 'pending'
         AND length(v_email) > 0
         AND lower(e.accountant_email) = v_email
       )
  ) sub;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.list_incoming_accountant_engagements() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_incoming_accountant_engagements() TO authenticated;

-- ============================================================================
-- 7. RPC 5: public.get_accountant_client_portfolio(p_engagement_id uuid)
--    Single allow-list read-only financial snapshot.
--    Zero direct SELECT RLS on core tables for accountants.
--    Strictly redacts opportunities, BYOK/ai_settings, analyzer_draft (except
--    _defaultBondCancellationFeeZAR), notes, exit_notes, drive_vault,
--    applicants, comments_ledger, _commentsLedger, share_token, conveyancerRef,
--    buyerName, vettingScorecard, guarantorContact, deedOfSuretyshipRef,
--    statementToken, tenantPhone, tenantEmail, utility_statements.rawText,
--    funder contact info, and bank account numbers (incl. invoice issuerSnapshot).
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
  SELECT COALESCE(jsonb_agg(item ORDER BY item->>'title' ASC), '[]'::jsonb)
  INTO v_rentals
  FROM (
    SELECT jsonb_build_object(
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
      'monthlyBondPaymentZAR', coalesce(p.monthly_bond_payment_zar, 0),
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
      'ancillaryIncomes', COALESCE(p.ancillary_incomes, '[]'::jsonb),
      'paymentRecords', COALESCE(p.payment_records, '[]'::jsonb),
      'arrearsOpeningBalanceZAR', p.arrears_opening_balance_zar,
      'arrearsWriteOffs', COALESCE(p.arrears_write_offs, '[]'::jsonb),
      'unpaidUtilityArrearsZAR', p.unpaid_utility_arrears_zar,
      'transactions', COALESCE(p.transactions, '[]'::jsonb),
      'maintenanceHistory', COALESCE(p.maintenance_history, '[]'::jsonb),
      'refinanceHistory', COALESCE(p.refinance_history, '[]'::jsonb),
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
      -- tenantPhone, tenantEmail, guarantorName, noticeNotes (keep tenantName).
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
    ) AS item
    FROM public.properties p
    WHERE p.user_id = v_owner_id
  ) sub;

  -- C. Flips + nested boq_items (strip notes, exit_notes, drive_vault, _commentsLedger, funder contacts, occupant_risk)
  SELECT COALESCE(jsonb_agg(item ORDER BY item->>'title' ASC), '[]'::jsonb)
  INTO v_flips
  FROM (
    SELECT jsonb_build_object(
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
      'targetExitPriceZAR', coalesce(f.target_exit_price_zar, 0),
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
    ) AS item
    FROM public.flips f
    WHERE f.user_id = v_owner_id
  ) sub;

  -- D. Developments (strip notes, drive_vault, comments_ledger, share_token, units[].conveyancerRef & buyerName)
  SELECT COALESCE(jsonb_agg(item ORDER BY item->>'title' ASC), '[]'::jsonb)
  INTO v_developments
  FROM (
    SELECT jsonb_build_object(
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
      'sec118ArrearsZAR', coalesce(d.sec118_arrears_zar, 0),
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
GRANT EXECUTE ON FUNCTION public.get_accountant_client_portfolio(uuid) TO authenticated;

-- ============================================================================
-- 8. RPC 6: public.accountant_create_query
--    Mirrors manager_create_owner_escalation: resolves ownerEmail &
--    ownerEntityName server-side for optional Resend email ping. Server Action
--    must strip ownerEmail before returning to the client.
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
  v_inserted public.accountant_queries_and_activity%ROWTYPE;
  v_owner_email text;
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

  SELECT
    coalesce(nullif(trim(owner_pr.email), ''), owner_u.email),
    coalesce(nullif(trim(owner_pr.entity_name), ''), 'Property Owner')
  INTO v_owner_email, v_owner_entity
  FROM auth.users owner_u
  LEFT JOIN public.profiles owner_pr
    ON owner_pr.user_id = owner_u.id
  WHERE owner_u.id = v_eng.owner_user_id
  LIMIT 1;

  RETURN jsonb_build_object(
    'query', to_jsonb(v_inserted),
    'ownerEmail', v_owner_email,
    'ownerEntityName', coalesce(v_owner_entity, 'Property Owner'),
    'accountantEmail', v_email
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accountant_create_query(uuid, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accountant_create_query(uuid, text, text, text, text, text, text) TO authenticated;

-- ============================================================================
-- 9. RPC 7: public.owner_reply_accountant_query
-- ============================================================================
CREATE OR REPLACE FUNCTION public.owner_reply_accountant_query(
  p_query_id uuid,
  p_reply text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_reply text;
  v_row public.accountant_queries_and_activity%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required.' USING ERRCODE = '42501';
  END IF;

  v_reply := left(trim(coalesce(p_reply, '')), 2000);
  IF length(v_reply) = 0 THEN
    RAISE EXCEPTION 'Reply text is required.' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_row
  FROM public.accountant_queries_and_activity
  WHERE id = p_query_id
    AND kind = 'query'
  FOR UPDATE;

  IF NOT FOUND OR v_row.owner_user_id <> v_uid THEN
    RAISE EXCEPTION 'Unauthorized: accountant query not found for this owner.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.accountant_queries_and_activity
  SET owner_reply = v_reply,
      owner_replied_at = now(),
      status = 'owner_replied'
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_reply_accountant_query(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_reply_accountant_query(uuid, text) TO authenticated;

-- ============================================================================
-- 10. RPC 8: public.accountant_clear_query
-- ============================================================================
CREATE OR REPLACE FUNCTION public.accountant_clear_query(p_query_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_row public.accountant_queries_and_activity%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT q.*
  INTO v_row
  FROM public.accountant_queries_and_activity q
  INNER JOIN public.accountant_engagements e
    ON e.id = q.engagement_id
  WHERE q.id = p_query_id
    AND q.kind = 'query'
    AND e.accountant_user_id = v_uid
    AND e.status = 'active'
    AND (e.expires_at IS NULL OR e.expires_at >= CURRENT_DATE)
  FOR UPDATE OF q;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: active query not found for this accountant.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.accountant_queries_and_activity
  SET cleared_at = now(),
      status = 'cleared'
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.accountant_clear_query(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accountant_clear_query(uuid) TO authenticated;

-- ============================================================================
-- 11. RPC 9: public.accountant_log_export_event
--     Re-verifies e.allow_exports = true server-side before logging export audit.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.accountant_log_export_event(
  p_engagement_id uuid,
  p_export_type text,
  p_tax_year text DEFAULT NULL,
  p_entity_filter text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_eng public.accountant_engagements%ROWTYPE;
  v_export_type text;
  v_tax_year text;
  v_entity_filter text;
  v_email text;
  v_inserted public.accountant_queries_and_activity%ROWTYPE;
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

  IF NOT v_eng.allow_exports THEN
    RAISE EXCEPTION 'Exports are disabled for this engagement.'
      USING ERRCODE = '42501';
  END IF;

  v_export_type := left(trim(coalesce(p_export_type, '')), 80);
  IF length(v_export_type) = 0 THEN
    RAISE EXCEPTION 'Export type is required.' USING ERRCODE = '22023';
  END IF;

  -- Hard server-side block against full JSON backups or tenant statements
  IF lower(v_export_type) ~ '(json_backup|full_json|tenant_statement)' THEN
    RAISE EXCEPTION 'Export type is not permitted for accountant engagements.'
      USING ERRCODE = '42501';
  END IF;

  v_tax_year := nullif(left(trim(coalesce(p_tax_year, '')), 16), '');
  v_entity_filter := nullif(left(trim(coalesce(p_entity_filter, '')), 40), '');
  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', v_eng.accountant_email, '')));

  INSERT INTO public.accountant_queries_and_activity (
    engagement_id,
    owner_user_id,
    actor_user_id,
    kind,
    entity_type,
    tax_year,
    title,
    payload,
    status
  ) VALUES (
    v_eng.id,
    v_eng.owner_user_id,
    v_uid,
    'export_audit',
    'portfolio',
    v_tax_year,
    'Exported ' || v_export_type || CASE WHEN v_tax_year IS NOT NULL THEN ' (' || v_tax_year || ')' ELSE '' END,
    jsonb_strip_nulls(jsonb_build_object(
      'exportType', v_export_type,
      'taxYear', v_tax_year,
      'entityFilter', v_entity_filter,
      'accountantEmail', nullif(v_email, '')
    )),
    'logged'
  )
  RETURNING * INTO v_inserted;

  RETURN to_jsonb(v_inserted);
END;
$$;

REVOKE ALL ON FUNCTION public.accountant_log_export_event(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accountant_log_export_event(uuid, text, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
