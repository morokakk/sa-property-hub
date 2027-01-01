import { useState, useMemo, useCallback, useEffect } from 'react';
import { RentalProperty } from '@/types';
import { usePortfolioStore, usePortfolioSummary } from '@/lib/store/usePortfolioStore';
import { calculateAggregateRentalKPIs, getSaTaxYearInfo } from '@/lib/calculations/rentals';
import { calculatePropertyArrears } from '@/lib/calculations/arrears';
import { exportRentalsCSV, exportAccountantJournalCSV } from '@/lib/export/csvExport';
import { formatZAR } from '@/lib/formatters';
import { trackPrivacySafeEvent } from '@/lib/analytics/posthogClient';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';

export interface ConsolidatedMonthPaidEntry {
  leaseId: string;
  amountDueZAR: number;
  reference: string;
  notes: string;
}

/**
 * Resolves per-lease unpaid balances strictly for the requested `month` (YYYY-MM),
 * ensuring historical mark-paid actions never read today's `currentMonthDueZAR`.
 */
export function buildConsolidatedMonthPaidEntries(
  prop: RentalProperty,
  month: string
): ConsolidatedMonthPaidEntry[] {
  const entries: ConsolidatedMonthPaidEntry[] = [];
  for (const lease of prop.leases || []) {
    const leaseArrears = calculatePropertyArrears(prop, undefined, { leaseId: lease.id });
    const targetMonthItem = leaseArrears.ledger.find((item) => item.month === month);
    const monthDueZAR = targetMonthItem
      ? Math.max(0, targetMonthItem.netVariance)
      : leaseArrears.currentMonth === month
      ? Math.max(0, leaseArrears.currentMonthDueZAR)
      : 0;
    if (monthDueZAR > 0) {
      entries.push({
        leaseId: lease.id,
        amountDueZAR: monthDueZAR,
        reference: `${lease.unitName || 'Rent'} Paid in Full`,
        notes: `Paid in full for ${month} (${lease.tenantName})`,
      });
    }
  }
  return entries;
}

export interface UseRentalPortfolioReturn {
  rentals: RentalProperty[];
  activeRentals: RentalProperty[];
  soldRentals: RentalProperty[];
  summary: {
    totalRentalValue: number;
    totalGrossMonthlyRent: number;
    monthlyNetRentalCashflow: number;
    totalBondLiabilities: number;
    annualRentalTaxReserve: number;
    monthlyRentalTaxReserve: number;
    liquidCapitalReserve: number;
  };
  investorProfile: any;
  viewTab: 'active' | 'archive';
  setViewTab: (tab: 'active' | 'archive') => void;
  forecastView: 'wealth-only' | 'cashflow-only';
  setForecastView: (mode: 'wealth-only' | 'cashflow-only') => void;
  feedbackToast: string | null;
  showToast: (msg: string) => void;
  handleExportCsv: () => void;
  handleExportAccountantJournal: () => void;
  handleExportItr12: (taxYear?: number) => void;
  handleDeleteProperty: (propertyId: string, title?: string) => void;
  handleReopenProperty: (propertyId: string, title?: string, proceedsToRevert?: number) => void;
  handleMarkMonthPaid: (propertyId: string, month: string, amountDue: number, leaseId?: string) => void;
  handleAddRental: (payload: Partial<RentalProperty>, isNew: boolean, editingPropertyId?: string) => void;
}

export function useRentalPortfolio(): UseRentalPortfolioReturn {
  const storeRentals = usePortfolioStore((state) => state.rentals);
  const rentals =
    typeof window === 'undefined'
      ? usePortfolioStore.getState().rentals
      : storeRentals;
  const investorProfile = usePortfolioStore((state) => state.investorProfile);
  const rentalForecastView = usePortfolioStore((state) => state.rentalForecastView);
  const setRentalForecastView = usePortfolioStore((state) => state.setRentalForecastView);
  const deleteRental = usePortfolioStore((state) => state.deleteRental);
  const reopenRental = usePortfolioStore((state) => state.reopenRental);
  const addRental = usePortfolioStore((state) => state.addRental);
  const updateRental = usePortfolioStore((state) => state.updateRental);
  const recordTenantPayment = usePortfolioStore((state) => state.recordTenantPayment);
  const summary = usePortfolioSummary();

  const [viewTab, setViewTab] = useState<'active' | 'archive'>('active');

  const activeRentals = useMemo(() => rentals.filter((r) => r.status !== 'Sold'), [rentals]);
  const soldRentals = useMemo(() => rentals.filter((r) => r.status === 'Sold'), [rentals]);
  const aggregateKPIs = useMemo(() => calculateAggregateRentalKPIs(rentals), [rentals]);

  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setFeedbackToast(msg);
  }, []);

  useEffect(() => {
    if (!feedbackToast) return;
    const timer = setTimeout(() => setFeedbackToast(null), 3500);
    return () => clearTimeout(timer);
  }, [feedbackToast]);

  const handleExportCsv = useCallback(() => {
    trackPrivacySafeEvent('portfolio_exported', { format: 'csv' });
    exportRentalsCSV(activeRentals);
    showToast('Exported active rentals register as CSV');
  }, [activeRentals, showToast]);

  const handleExportAccountantJournal = useCallback(() => {
    trackPrivacySafeEvent('portfolio_exported', { format: 'csv' });
    const { ownerCommissionInvoices } = useManagedRentalsStore.getState();
    const count = exportAccountantJournalCSV(rentals, new Date(), { ownerCommissionInvoices });
    showToast(
      count > 0
        ? `Exported Accountant GL journal (${count} lines, .csv)`
        : 'Exported Accountant GL journal (no rental lines for this tax year)'
    );
  }, [rentals, showToast]);

  const handleExportItr12 = useCallback(
    async (taxYear: number = getSaTaxYearInfo().endYear) => {
      trackPrivacySafeEvent('portfolio_exported', { format: 'itr12' });
      const { managerCommissionInvoices, ownerCommissionInvoices, managedRentals } =
        useManagedRentalsStore.getState();
      const { exportITR12TaxReport } = await import('@/lib/export/excelExport');
      await exportITR12TaxReport(activeRentals, taxYear, {
        managerCommissionInvoices,
        ownerCommissionInvoices,
        managedRentals,
      });
      showToast(`Exported SARS ITR12 tax schedule (${taxYear})`);
    },
    [activeRentals, showToast]
  );

  const handleDeleteProperty = useCallback(
    (propertyId: string, title?: string) => {
      deleteRental(propertyId);
      showToast(`Deleted ${title || 'property'}`);
    },
    [deleteRental, showToast]
  );

  const handleReopenProperty = useCallback(
    (propertyId: string, title?: string, _proceedsToRevert?: number) => {
      reopenRental(propertyId);
      setViewTab('active');
      showToast(`Reopened ${title || 'property'} back to active portfolio`);
    },
    [reopenRental, showToast]
  );

  const handleMarkMonthPaid = useCallback(
    (propertyId: string, month: string, amountDue: number, leaseId?: string) => {
      const prop = rentals.find((p) => p.id === propertyId);
      if (!prop) return;
      if (leaseId) {
        const lease = (prop.leases || []).find((l) => l.id === leaseId);
        recordTenantPayment(propertyId, {
          periodMonth: month,
          paymentDate: new Date().toISOString().split('T')[0],
          amountReceivedZAR: amountDue,
          paymentMethod: 'EFT',
          leaseId: lease?.id,
          reference: `${lease?.unitName || 'Rent'} Paid in Full`,
          notes: `Paid in full for ${month} (${lease?.tenantName || 'Tenant'})`,
        });
        trackPrivacySafeEvent('lease_payment_logged', {
          isMultiLet: (prop.leases?.length ?? 0) > 1,
          hasPaymentRef: true,
        });
        showToast(`Marked ${lease?.unitName || 'unit'} as Paid in Full (${formatZAR(amountDue)})`);
      } else if ((prop.leases || []).length > 0) {
        const entries = buildConsolidatedMonthPaidEntries(prop, month);
        if (entries.length === 0) {
          showToast(`No unpaid balance found for ${month}`);
          return;
        }
        const paymentDate = new Date().toISOString().split('T')[0];
        let totalRecordedZAR = 0;
        entries.forEach((entry) => {
          recordTenantPayment(propertyId, {
            periodMonth: month,
            paymentDate,
            amountReceivedZAR: entry.amountDueZAR,
            paymentMethod: 'EFT',
            leaseId: entry.leaseId,
            reference: entry.reference,
            notes: entry.notes,
          });
          totalRecordedZAR += entry.amountDueZAR;
        });
        trackPrivacySafeEvent('lease_payment_logged', {
          isMultiLet: (prop.leases?.length ?? 0) > 1,
          hasPaymentRef: true,
        });
        showToast(`Marked ${entries.length} lease(s) as Paid in Full (${formatZAR(totalRecordedZAR)})`);
      } else {
        recordTenantPayment(propertyId, {
          periodMonth: month,
          paymentDate: new Date().toISOString().split('T')[0],
          amountReceivedZAR: amountDue,
          paymentMethod: 'EFT',
          reference: 'Full Rent & Utilities',
          notes: `Paid in full for ${month}`,
        });
        trackPrivacySafeEvent('lease_payment_logged', {
          isMultiLet: (prop.leases?.length ?? 0) > 1,
          hasPaymentRef: true,
        });
        showToast(`Marked ${month} as Paid in Full (${formatZAR(amountDue)})`);
      }
    },
    [rentals, recordTenantPayment, showToast]
  );

  const handleAddRental = useCallback(
    (payload: Partial<RentalProperty>, isNew: boolean, editingPropertyId?: string) => {
      if (isNew) {
        const newUnit: RentalProperty = {
          id: payload.id || `rental-${Date.now()}`,
          title: payload.title || 'New Rental Property',
          address: payload.address || `${payload.city || 'Johannesburg'} Property`,
          city: payload.city || 'Johannesburg',
          province: payload.province,
          investmentNodeId: payload.investmentNodeId,
          portfolioGroup: payload.portfolioGroup?.replace(/\s+/g, ' ').trim() || undefined,
          propertyType: payload.propertyType || 'Sectional Title Apartment',
          source: payload.source,
          numberOfUnits: payload.numberOfUnits,
          floorAreaSqm: payload.floorAreaSqm,
          agmDate: payload.agmDate,
          marketValueZAR: payload.marketValueZAR ?? 0,
          purchasePriceZAR: payload.purchasePriceZAR ?? 0,
          purchaseDate: payload.purchaseDate || new Date().toISOString().split('T')[0],
          outstandingBondBalanceZAR: payload.outstandingBondBalanceZAR ?? 0,
          bondInterestRatePercent: payload.bondInterestRatePercent ?? 11.75,
          loanTermYears: payload.loanTermYears,
          monthlyBondPaymentZAR: payload.monthlyBondPaymentZAR ?? 0,
          extraMonthlyPaymentZAR: payload.extraMonthlyPaymentZAR,
          bondPaymentEffectiveDate: payload.bondPaymentEffectiveDate,
          bondRevisionNote: payload.bondRevisionNote,
          leases: payload.leases || [],
          managementType: payload.managementType,
          agencyName: payload.agencyName,
          agencyCommissionPercent: payload.agencyCommissionPercent,
          agencyVatApplicable: payload.agencyVatApplicable,
          agencyContact: payload.agencyContact,
          monthlyGrossRentZAR: payload.monthlyGrossRentZAR ?? 0,
          monthlyLeviesZAR: payload.monthlyLeviesZAR ?? 0,
          monthlyRatesTaxesZAR: payload.monthlyRatesTaxesZAR ?? 0,
          monthlyAgentFeeZAR: payload.monthlyAgentFeeZAR ?? 0,
          monthlyMaintenanceReserveZAR: payload.monthlyMaintenanceReserveZAR ?? 600,
          monthlyCommunalServicesZAR: payload.monthlyCommunalServicesZAR,
          annualBuildingInsuranceZAR: payload.annualBuildingInsuranceZAR,
          paymentRecords: payload.paymentRecords,
          arrearsWriteOffs: payload.arrearsWriteOffs,
          arrearsOpeningBalanceZAR: payload.arrearsOpeningBalanceZAR,
          unpaidUtilityArrearsZAR: payload.unpaidUtilityArrearsZAR,
          maintenanceHistory: payload.maintenanceHistory || [],
          status: payload.status || (payload.leases?.some((l) => l.status === 'Occupied') ? 'Occupied' : 'Vacant'),
          cocChecklist: payload.cocChecklist,
          zoningProfile: payload.zoningProfile,
          driveVault: payload.driveVault,
          notes: payload.notes,
          taxEntityTypeOverride: payload.taxEntityTypeOverride,
          section13SexEligible: payload.section13SexEligible,
          section13sexAnnualShieldZAR: payload.section13sexAnnualShieldZAR,
          utilityType: payload.utilityType,
          prepaidVendorName: payload.prepaidVendorName,
          monthlyPrepaidVendingFeeZAR: payload.monthlyPrepaidVendingFeeZAR,
          ancillaryIncomes: payload.ancillaryIncomes,
          meterRegistry: payload.meterRegistry,
          transactions: payload.transactions,
        };
        addRental(newUnit);
        trackPrivacySafeEvent('rental_property_saved', {
          mode: 'create',
          isMultiLet: (newUnit.leases?.length ?? 0) > 1 || (newUnit.numberOfUnits ?? 1) > 1,
          hasVettingScorecard: Boolean(
            (newUnit.leases || []).some((l) => Boolean(l.vettingScorecard)) ||
              (payload.applicants || []).some((a) => Boolean(a.vettingScorecard))
          ),
        });
        showToast(`Added rental property "${newUnit.title}"`);
      } else if (editingPropertyId) {
        const existingProp = rentals.find((r) => r.id === editingPropertyId);
        const effectiveLeases = payload.leases ?? existingProp?.leases ?? [];
        const effectiveApplicants = payload.applicants ?? existingProp?.applicants ?? [];
        updateRental(editingPropertyId, payload);
        trackPrivacySafeEvent('rental_property_saved', {
          mode: 'edit',
          isMultiLet:
            effectiveLeases.length > 1 ||
            (payload.numberOfUnits ?? existingProp?.numberOfUnits ?? 1) > 1,
          hasVettingScorecard: Boolean(
            effectiveLeases.some((l) => Boolean(l.vettingScorecard)) ||
              effectiveApplicants.some((a) => Boolean(a.vettingScorecard))
          ),
        });
        showToast('Updated rental property successfully');
      }
    },
    [addRental, updateRental, showToast]
  );

  return {
    rentals,
    activeRentals,
    soldRentals,
    summary: {
      totalRentalValue: summary.totalRentalValue,
      totalGrossMonthlyRent: aggregateKPIs.totalGrossMonthlyRentZAR,
      monthlyNetRentalCashflow: summary.monthlyNetRentalCashflow,
      totalBondLiabilities: summary.totalBondLiabilities,
      annualRentalTaxReserve: summary.annualRentalTaxReserve,
      monthlyRentalTaxReserve: summary.monthlyRentalTaxReserve,
      liquidCapitalReserve: summary.liquidCapitalReserve,
    },
    investorProfile,
    viewTab,
    setViewTab,
    forecastView: rentalForecastView,
    setForecastView: setRentalForecastView,
    feedbackToast,
    showToast,
    handleExportCsv,
    handleExportAccountantJournal,
    handleExportItr12,
    handleDeleteProperty,
    handleReopenProperty,
    handleMarkMonthPaid,
    handleAddRental,
  };
}

export default useRentalPortfolio;
