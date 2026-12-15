-- ============================================================================
-- Migration: 20261219_fix_get_managed_properties_zoning_profile.sql
-- Purpose:   Fix column p.zoning_profile does not exist in get_managed_properties().
--            zoningProfile is stored inside p.coc_checklist->'_zoningProfile'.
--            Also strips internal keys ('_zoningProfile', '_exitMeta') from
--            returned cocChecklist.
-- ============================================================================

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
          'cocChecklist', CASE
            WHEN p.coc_checklist IS NOT NULL THEN
              p.coc_checklist - '_zoningProfile' - '_exitMeta'
            ELSE NULL
          END,
          'zoningProfile', CASE
            WHEN p.coc_checklist IS NOT NULL THEN
              p.coc_checklist->'_zoningProfile'
            ELSE NULL
          END,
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
GRANT EXECUTE ON FUNCTION public.get_managed_properties() TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
