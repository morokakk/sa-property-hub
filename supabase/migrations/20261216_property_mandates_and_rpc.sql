-- ============================================================================
-- Property Manager Phase 1A: Mandates, Activity/Notifications & Redacted RPC
-- Migration: 20261216_property_mandates_and_rpc.sql
-- Idempotent: Safe to re-run via Supabase MCP, SQL Editor, or `supabase db push`
-- ============================================================================

-- 1. public.property_mandates
CREATE TABLE IF NOT EXISTS public.property_mandates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id text NOT NULL,
  manager_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  manager_email text NOT NULL CHECK (
    manager_email = lower(trim(manager_email))
    AND length(trim(manager_email)) > 3
  ),
  access_level text NOT NULL CHECK (access_level IN ('ops_manager', 'full_agent')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'expired', 'revoked')),
  collection_model text NOT NULL DEFAULT 'owner_direct' CHECK (collection_model IN ('owner_direct', 'agency_trust')),
  commission_basis text NOT NULL DEFAULT 'collected_rent' CHECK (commission_basis IN ('collected_rent', 'contractual_rent', 'fixed_fee')),
  commission_percent numeric(5,2) NOT NULL DEFAULT 8.00 CHECK (commission_percent >= 0 AND commission_percent <= 50),
  fixed_monthly_fee_zar numeric(12,2) CHECK (fixed_monthly_fee_zar IS NULL OR fixed_monthly_fee_zar >= 0),
  vat_applicable boolean NOT NULL DEFAULT true,
  starts_at date NOT NULL DEFAULT CURRENT_DATE,
  expires_at date NOT NULL,
  revoked_at timestamptz,
  invite_token text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_property_mandates_property
    FOREIGN KEY (owner_user_id, property_id)
    REFERENCES public.properties(user_id, id)
    ON DELETE CASCADE
);

-- At most 1 pending/active mandate per (owner, property, manager_email)
CREATE UNIQUE INDEX IF NOT EXISTS idx_property_mandates_unique_active_email
  ON public.property_mandates (owner_user_id, property_id, lower(manager_email))
  WHERE status IN ('pending', 'active');

-- At most 1 pending/active agency_trust collector per (owner, property) for unambiguous statement EFT payee
CREATE UNIQUE INDEX IF NOT EXISTS idx_property_mandates_unique_agency_trust
  ON public.property_mandates (owner_user_id, property_id)
  WHERE status IN ('pending', 'active') AND collection_model = 'agency_trust';

CREATE INDEX IF NOT EXISTS idx_property_mandates_owner_prop
  ON public.property_mandates (owner_user_id, property_id);

CREATE INDEX IF NOT EXISTS idx_property_mandates_manager_status
  ON public.property_mandates (manager_user_id, status);

CREATE INDEX IF NOT EXISTS idx_property_mandates_email_status
  ON public.property_mandates (lower(manager_email), status);

ALTER TABLE public.property_mandates ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.property_mandates FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.property_mandates TO authenticated;

DROP POLICY IF EXISTS property_mandates_owner_select ON public.property_mandates;
CREATE POLICY property_mandates_owner_select
  ON public.property_mandates
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = owner_user_id);

DROP POLICY IF EXISTS property_mandates_owner_insert ON public.property_mandates;
CREATE POLICY property_mandates_owner_insert
  ON public.property_mandates
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = owner_user_id);

DROP POLICY IF EXISTS property_mandates_owner_update ON public.property_mandates;
CREATE POLICY property_mandates_owner_update
  ON public.property_mandates
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = owner_user_id)
  WITH CHECK ((SELECT auth.uid()) = owner_user_id);

DROP POLICY IF EXISTS property_mandates_owner_delete ON public.property_mandates;
CREATE POLICY property_mandates_owner_delete
  ON public.property_mandates
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = owner_user_id);

DROP POLICY IF EXISTS property_mandates_manager_select ON public.property_mandates;
CREATE POLICY property_mandates_manager_select
  ON public.property_mandates
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = manager_user_id
    OR (
      status = 'pending'
      AND lower(manager_email) = lower(coalesce((SELECT auth.jwt() ->> 'email'), ''))
    )
  );

-- 2. public.mandate_activity_and_notifications
CREATE TABLE IF NOT EXISTS public.mandate_activity_and_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mandate_id uuid NOT NULL REFERENCES public.property_mandates(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id text NOT NULL,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('audit', 'owner_alert', 'commission_invoice')),
  category text NOT NULL,
  title text NOT NULL,
  body text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mandate_activity_owner_kind_status
  ON public.mandate_activity_and_notifications (owner_user_id, kind, status);

CREATE INDEX IF NOT EXISTS idx_mandate_activity_mandate_created
  ON public.mandate_activity_and_notifications (mandate_id, created_at DESC);

ALTER TABLE public.mandate_activity_and_notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.mandate_activity_and_notifications FROM anon;
GRANT SELECT, UPDATE ON public.mandate_activity_and_notifications TO authenticated;

DROP POLICY IF EXISTS mandate_activity_owner_select ON public.mandate_activity_and_notifications;
CREATE POLICY mandate_activity_owner_select
  ON public.mandate_activity_and_notifications
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = owner_user_id);

DROP POLICY IF EXISTS mandate_activity_owner_update ON public.mandate_activity_and_notifications;
CREATE POLICY mandate_activity_owner_update
  ON public.mandate_activity_and_notifications
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = owner_user_id)
  WITH CHECK ((SELECT auth.uid()) = owner_user_id);

DROP POLICY IF EXISTS mandate_activity_actor_select ON public.mandate_activity_and_notifications;
CREATE POLICY mandate_activity_actor_select
  ON public.mandate_activity_and_notifications
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = actor_user_id);

-- 3. Allow-List RPC: public.get_managed_properties()
--    Never grants managers direct SELECT on public.properties.
--    Projects strictly allow-listed operational fields + role-gated full_agent fields
--    + resolved statementIssuerProfile based on mandate.collection_model.
CREATE OR REPLACE FUNCTION public.get_managed_properties()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid;
  v_result jsonb;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(item ORDER BY item->>'title' ASC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      (
        jsonb_build_object(
          'id', p.id,
          'title', p.title,
          'address', p.address,
          'city', p.city,
          'province', p.province,
          'propertyType', p.property_type,
          'numberOfUnits', p.number_of_units,
          'floorAreaSqm', p.floor_area_sqm,
          'agmDate', p.agm_date,
          'leases', COALESCE(p.leases, '[]'::jsonb),
          'archivedLeases', COALESCE(p.archived_leases, '[]'::jsonb),
          'applicants', COALESCE(p.applicants, '[]'::jsonb),
          'managementType', p.management_type,
          'agencyName', p.agency_name,
          'agencyContact', p.agency_contact,
          'monthlyGrossRentZAR', COALESCE(p.monthly_gross_rent_zar, 0),
          'paymentRecords', COALESCE(p.payment_records, '[]'::jsonb),
          'arrearsWriteOffs', COALESCE(p.arrears_write_offs, '[]'::jsonb),
          'arrearsOpeningBalanceZAR', COALESCE(p.arrears_opening_balance_zar, 0),
          'unpaidUtilityArrearsZAR', COALESCE(p.unpaid_utility_arrears_zar, 0),
          'maintenanceHistory', COALESCE(p.maintenance_history, '[]'::jsonb),
          'status', COALESCE(p.status, 'Occupied'),
          'cocChecklist', p.coc_checklist,
          'zoningProfile', p.zoning_profile,
          'utilityStatements', (
            SELECT COALESCE(
              jsonb_agg(
                CASE
                  WHEN m.access_level = 'full_agent' THEN
                    stmt - 'rawText' - 'municipalValuationZAR'
                  ELSE
                    stmt - 'rawText' - 'municipalValuationZAR'
                         - 'propertyRatesZAR' - 'bodyCorporateLeviesZAR'
                         - 'agencyCommissionZAR' - 'agencyCommissionVatZAR'
                         - 'netDisbursementZAR'
                END
              ),
              '[]'::jsonb
            )
            FROM jsonb_array_elements(COALESCE(p.utility_statements, '[]'::jsonb)) AS stmt
          ),
          'meterReadings', COALESCE(p.meter_readings, '[]'::jsonb),
          'meterRegistry', COALESCE(p.meter_registry, '[]'::jsonb),
          'utilityType', p.utility_type,
          'prepaidVendorName', p.prepaid_vendor_name,
          'driveVault', CASE
            WHEN p.drive_vault IS NOT NULL AND p.drive_vault ? 'ratesBillUrl' THEN
              jsonb_build_object('ratesBillUrl', p.drive_vault->'ratesBillUrl')
            ELSE NULL
          END,
          'updatedAt', p.updated_at,
          'mandate', jsonb_build_object(
            'id', m.id,
            'ownerUserId', m.owner_user_id,
            'propertyId', m.property_id,
            'managerUserId', m.manager_user_id,
            'managerEmail', m.manager_email,
            'accessLevel', m.access_level,
            'status', m.status,
            'collectionModel', m.collection_model,
            'commissionBasis', m.commission_basis,
            'commissionPercent', m.commission_percent,
            'fixedMonthlyFeeZAR', m.fixed_monthly_fee_zar,
            'vatApplicable', m.vat_applicable,
            'startsAt', m.starts_at,
            'expiresAt', m.expires_at,
            'revokedAt', m.revoked_at,
            'createdAt', m.created_at,
            'updatedAt', m.updated_at
          ),
          'statementIssuerProfile', CASE
            WHEN m.collection_model = 'agency_trust' THEN
              jsonb_build_object(
                'collectionModel', 'agency_trust',
                'entityName', COALESCE(mgr_pr.entity_name, p.agency_name, 'Managing Agent'),
                'tradingAs', mgr_pr.trading_as,
                'contactNumber', COALESCE(mgr_pr.contact_number, p.agency_contact),
                'email', mgr_pr.email,
                'website', mgr_pr.website,
                'physicalAddress', mgr_pr.physical_address,
                'logoBase64', mgr_pr.logo_base64,
                'bankName', mgr_pr.bank_name,
                'accountHolder', mgr_pr.account_holder,
                'accountNumber', mgr_pr.account_number,
                'accountType', mgr_pr.account_type,
                'branchCode', mgr_pr.branch_code,
                'swiftCode', mgr_pr.swift_code,
                'remittanceInstructions', mgr_pr.remittance_instructions,
                'attributionLabel',
                  COALESCE(mgr_pr.entity_name, p.agency_name, 'Managing Agent')
                  || ' (Managing Agent for '
                  || COALESCE(owner_pr.entity_name, 'Property Owner')
                  || ')'
              )
            ELSE
              jsonb_build_object(
                'collectionModel', 'owner_direct',
                'entityName', COALESCE(owner_pr.entity_name, 'Property Owner'),
                'tradingAs', owner_pr.trading_as,
                'contactNumber', COALESCE(mgr_pr.contact_number, p.agency_contact, owner_pr.contact_number),
                'email', COALESCE(mgr_pr.email, owner_pr.email),
                'website', owner_pr.website,
                'physicalAddress', owner_pr.physical_address,
                'logoBase64', owner_pr.logo_base64,
                'bankName', owner_pr.bank_name,
                'accountHolder', owner_pr.account_holder,
                'accountNumber', owner_pr.account_number,
                'accountType', owner_pr.account_type,
                'branchCode', owner_pr.branch_code,
                'swiftCode', owner_pr.swift_code,
                'remittanceInstructions', owner_pr.remittance_instructions,
                'attributionLabel',
                  'Managed by '
                  || COALESCE(mgr_pr.entity_name, p.agency_name, 'Managing Agent')
                  || ' on behalf of '
                  || COALESCE(owner_pr.entity_name, 'Property Owner')
              )
          END
        )
        || CASE
          WHEN m.access_level = 'full_agent' THEN
            jsonb_build_object(
              'monthlyLeviesZAR', p.monthly_levies_zar,
              'monthlyRatesTaxesZAR', p.monthly_rates_taxes_zar,
              'annualBuildingInsuranceZAR', p.annual_building_insurance_zar,
              'agencyCommissionPercent', p.agency_commission_percent,
              'agencyVatApplicable', p.agency_vat_applicable,
              'monthlyAgentFeeZAR', p.monthly_agent_fee_zar,
              'monthlyMaintenanceReserveZAR', p.monthly_maintenance_reserve_zar,
              'monthlyCommunalServicesZAR', p.monthly_communal_services_zar,
              'monthlyPrepaidVendingFeeZAR', p.monthly_prepaid_vending_fee_zar,
              'ancillaryIncomes', COALESCE(p.ancillary_incomes, '[]'::jsonb)
            )
          ELSE '{}'::jsonb
        END
      ) AS item
    FROM public.property_mandates m
    INNER JOIN public.properties p
      ON p.user_id = m.owner_user_id
     AND p.id = m.property_id
    LEFT JOIN public.profiles owner_pr
      ON owner_pr.user_id = m.owner_user_id
    LEFT JOIN public.profiles mgr_pr
      ON mgr_pr.user_id = m.manager_user_id
    WHERE m.manager_user_id = v_uid
      AND m.status = 'active'
      AND m.expires_at >= CURRENT_DATE
      AND coalesce(p.status, 'Occupied') <> 'Sold'
  ) sub;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_managed_properties() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_managed_properties() TO authenticated;

NOTIFY pgrst, 'reload schema';
