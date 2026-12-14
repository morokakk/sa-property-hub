import type { RentalProperty, PropertyTitleType, SouthAfricanProvince } from '@/types';
import type { ManagedRentalProperty } from '@/types/mandates';

/**
 * Pure read-only display bridge from a redacted `ManagedRentalProperty` to the
 * `RentalProperty` shape expected by `RentalCard` / `calculatePropertyArrears`.
 *
 * All stripped owner-private financial fields default to `0` / empty and are
 * strictly gated off when `accessMode !== 'owner'`. Never insert the returned
 * object into `usePortfolioStore` or `localStorage`.
 */
export function toManagedDisplayProperty(managed: ManagedRentalProperty): RentalProperty {
  return {
    id: managed.id,
    title: managed.title,
    address: managed.address,
    city: managed.city,
    province: managed.province as SouthAfricanProvince | undefined,
    propertyType: (managed.propertyType || 'Sectional Title Apartment') as PropertyTitleType,
    source: undefined,
    numberOfUnits: managed.numberOfUnits,
    floorAreaSqm: managed.floorAreaSqm,
    agmDate: managed.agmDate,
    // Owner-private financial fields strictly zeroed (never rendered in manager modes)
    marketValueZAR: 0,
    purchasePriceZAR: 0,
    purchaseDate: '',
    outstandingBondBalanceZAR: 0,
    bondInterestRatePercent: 0,
    monthlyBondPaymentZAR: 0,
    // Operational & role-gated fields
    leases: managed.leases || [],
    archivedLeases: managed.archivedLeases || [],
    applicants: managed.applicants || [],
    managementType: managed.managementType,
    agencyName: managed.agencyName,
    agencyContact: managed.agencyContact,
    agencyCommissionPercent: managed.agencyCommissionPercent,
    agencyVatApplicable: managed.agencyVatApplicable,
    monthlyGrossRentZAR: managed.monthlyGrossRentZAR || 0,
    monthlyLeviesZAR: managed.monthlyLeviesZAR ?? 0,
    monthlyRatesTaxesZAR: managed.monthlyRatesTaxesZAR ?? 0,
    monthlyAgentFeeZAR: managed.monthlyAgentFeeZAR ?? 0,
    monthlyMaintenanceReserveZAR: managed.monthlyMaintenanceReserveZAR ?? 0,
    monthlyCommunalServicesZAR: managed.monthlyCommunalServicesZAR,
    annualBuildingInsuranceZAR: managed.annualBuildingInsuranceZAR,
    monthlyPrepaidVendingFeeZAR: managed.monthlyPrepaidVendingFeeZAR,
    ancillaryIncomes: managed.ancillaryIncomes,
    paymentRecords: managed.paymentRecords || [],
    arrearsWriteOffs: managed.arrearsWriteOffs || [],
    arrearsOpeningBalanceZAR: managed.arrearsOpeningBalanceZAR || 0,
    unpaidUtilityArrearsZAR: managed.unpaidUtilityArrearsZAR || 0,
    maintenanceHistory: managed.maintenanceHistory || [],
    status: managed.status,
    cocChecklist: managed.cocChecklist,
    driveVault: managed.driveVault
      ? { ratesBillUrl: managed.driveVault.ratesBillUrl }
      : undefined,
    zoningProfile: managed.zoningProfile,
    utilityStatements: managed.utilityStatements || [],
    meterReadings: managed.meterReadings || [],
    meterRegistry: managed.meterRegistry || [],
    utilityType: managed.utilityType,
    prepaidVendorName: managed.prepaidVendorName,
  };
}
