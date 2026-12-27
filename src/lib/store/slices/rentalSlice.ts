import { StateCreator } from 'zustand';
import {
  RentalProperty,
  ExtractedRentalUnit,
  RentalRefinanceParams,
  Lease,
  ArchivedLease,
  RentalApplicant,
} from '@/types';
import { RootStoreState, RentalSlice } from '../types';
import { INITIAL_RENTALS } from '../initialData';
import {
  syncAgmReminderTask,
  syncLeaseExpiryTasks,
  syncRentalTasks,
  syncRentalNoticeTasks,
  syncRentalDepositSettlementTask,
  cleanupSoldRentalAutoTasks,
} from '../utils/taskSync';
import { calculatePropertyArrears } from '@/lib/calculations/arrears';
import { reconcilePropertyStatus, calculateAgencyCommission } from '@/lib/calculations/rentals';
import { reevaluateTenantScorecard } from '@/lib/calculations/vettingEngine';
import { omitDealOverride } from '@/lib/proposalCopy';
import { formatSastDateISO, parseSaDateToISO } from '@/lib/utils/saDate';

function mintImportedLeaseId(idx: number): string {
  const randomSuffix =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `lease-${Date.now()}-${idx}-${randomSuffix}`;
}

function computeActiveGrossRentZAR(leases: Lease[]): number {
  return leases
    .filter((l) => l.status !== 'Vacant')
    .reduce((sum, l) => sum + (l.monthlyRentZAR || 0), 0);
}

function reconcileMonthlyAgentFeeZAR(r: RentalProperty, activeGrossRentZAR: number): number {
  if (activeGrossRentZAR <= 0) return 0;
  if (
    r.managementType === 'Agency' ||
    ((r.agencyCommissionPercent ?? 0) > 0 && r.managementType !== 'Self-Managed')
  ) {
    return calculateAgencyCommission(
      activeGrossRentZAR,
      r.agencyCommissionPercent ?? 8,
      r.agencyVatApplicable !== false,
      r.agencyName
    ).monthlyAgentFeeZAR;
  }
  return 0;
}

function settleUnitApplicantsAfterPlacement(
  applicants: RentalApplicant[] | undefined,
  placedApplicantId: string,
  unitName: string,
  declineCompetingForUnit: boolean | undefined,
  nowIso: string
): RentalApplicant[] {
  const remaining = (applicants || []).filter((a) => a.id !== placedApplicantId);
  if (!declineCompetingForUnit) return remaining;
  return remaining.map((a) =>
    a.unitName === unitName && a.status !== 'Declined'
      ? { ...a, status: 'Declined' as const, updatedAt: nowIso }
      : a
  );
}

function mintStatementToken(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `st-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function ensureLeaseTokens(leases: Lease[] | undefined, existingLeaseIds?: Set<string>): Lease[] {
  return (leases || []).map((l) => {
    if (l.statementToken) return l;
    if (existingLeaseIds && existingLeaseIds.has(l.id)) return l;
    return { ...l, statementToken: mintStatementToken() };
  });
}

export const createRentalSlice: StateCreator<
  RootStoreState,
  [['zustand/persist', unknown]],
  [],
  RentalSlice
> = (set, get) => ({
  rentals: INITIAL_RENTALS,

  addRental: (rental) => {
    const normalizedGroup = rental.portfolioGroup?.replace(/\s+/g, ' ').trim() || undefined;
    const rentalWithTokens: RentalProperty = {
      ...rental,
      portfolioGroup: normalizedGroup,
      leases: ensureLeaseTokens(rental.leases),
    };
    return set((state) => ({
      rentals: [rentalWithTokens, ...state.rentals],
      tasks: syncRentalTasks(state.tasks, rentalWithTokens),
    }));
  },

  bulkAddRentals: (newRentals) => {
    let duplicateCount = 0;
    const currentRentals = get().rentals;
    const currentTasks = get().tasks;
    let updatedTasks = [...currentTasks];

    const tokenizedRentals = newRentals.map((r) => ({
      ...r,
      leases: ensureLeaseTokens(r.leases),
    }));

    tokenizedRentals.forEach((r) => {
      const isDup = currentRentals.some(
        (cr) =>
          cr.title.trim().toLowerCase() === r.title.trim().toLowerCase() ||
          (r.address && cr.address.trim().toLowerCase() === r.address.trim().toLowerCase())
      );
      if (isDup) duplicateCount++;

      updatedTasks = syncRentalTasks(updatedTasks, r);
    });

    set((state) => ({
      rentals: [...tokenizedRentals, ...state.rentals],
      tasks: updatedTasks,
    }));

    return { addedCount: tokenizedRentals.length, duplicateCount };
  },

  reconcileImportedRentals: (units: ExtractedRentalUnit[]) => {
    const currentRentals = get().rentals;
    let updatedCount = 0;
    let newCount = 0;
    let varianceCount = 0;

    const normalizeKey = (s?: string) =>
      s ? s.toLowerCase().replace(/[^a-z0-9]/g, '') : '';

    const updatedRentals = [...currentRentals];
    const newlyCreatedRentals: RentalProperty[] = [];

    units.forEach((unit, idx) => {
      const unitKey = normalizeKey(unit.propertyName);
      const unitAddrKey = normalizeKey(unit.address || unit.propertyAddress);
      const unitLabel = (unit.unitName || unit.unitLabel || '').trim();
      const unitLabelKey = normalizeKey(unitLabel);
      const unitTenantKey = normalizeKey(unit.tenantName);

      const matchIndex = updatedRentals.findIndex((r) => {
        const titleKey = normalizeKey(r.title);
        const addrKey = normalizeKey(r.address);
        if (!unitKey && !unitAddrKey) return false;
        return (
          (Boolean(unitKey) && titleKey === unitKey) ||
          (Boolean(unitAddrKey) && addrKey === unitAddrKey)
        );
      });

      const calcNoi =
        unit.grossRentZAR -
        ((unit.leviesZAR || 0) +
          (unit.municipalRatesZAR || 0) +
          (unit.agencyCommissionZAR || 0));
      if (Math.abs(calcNoi - (unit.netOperatingIncomeZAR || 0)) > 1.0) {
        varianceCount++;
      }

      // Compute VAT & commission metrics accurately to avoid double-taxation
      const hasExplicitVatInfo =
        unit.isCommissionInclusiveOfVat !== undefined ||
        unit.agencyCommissionVatZAR !== undefined;
      const isVatInclusive = unit.isCommissionInclusiveOfVat !== false;
      const commTotal = unit.agencyCommissionZAR ?? 0;
      const vatAmount =
        unit.agencyCommissionVatZAR !== undefined
          ? unit.agencyCommissionVatZAR
          : isVatInclusive && commTotal > 0
          ? (commTotal * 0.15) / 1.15
          : 0;
      const commExVat = isVatInclusive ? Math.max(0, commTotal - vatAmount) : commTotal;
      const baseCommissionPercent =
        unit.grossRentZAR > 0 && commTotal > 0
          ? Number(((commExVat / unit.grossRentZAR) * 100).toFixed(2))
          : 8.0;

      const todaySast = formatSastDateISO();
      const oneYearLaterSast = formatSastDateISO(
        new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
      );

      if (matchIndex >= 0) {
        const existing = updatedRentals[matchIndex];
        const existingLeases = existing.leases || [];
        let reconciledLeases: Lease[];

        if (existingLeases.length === 0) {
          reconciledLeases = [{
            id: mintImportedLeaseId(idx),
            unitName: unitLabel || 'Main Unit',
            tenantName: unit.tenantName || 'Tenant Unassigned',
            leaseStartDate: todaySast,
            leaseEndDate: unit.leaseExpiryDate || unit.leaseEndDate || oneYearLaterSast,
            monthlyRentZAR: unit.grossRentZAR,
            depositHeldZAR: unit.depositHeldZAR ?? unit.grossRentZAR * 2,
            annualEscalationPercent: 7.0,
            status: 'Occupied',
            statementToken: mintStatementToken(),
          }];
        } else if (unitLabelKey) {
          const leaseIdx = existingLeases.findIndex(
            (l) => normalizeKey(l.unitName) === unitLabelKey || l.id === unitLabel
          );
          if (leaseIdx >= 0) {
            reconciledLeases = existingLeases.map((l, i) =>
              i === leaseIdx
                ? {
                    ...l,
                    tenantName: unit.tenantName || l.tenantName,
                    leaseEndDate: unit.leaseExpiryDate || unit.leaseEndDate || l.leaseEndDate,
                    depositHeldZAR: unit.depositHeldZAR ?? l.depositHeldZAR,
                    monthlyRentZAR: unit.grossRentZAR ?? l.monthlyRentZAR,
                  }
                : l
            );
          } else {
            reconciledLeases = [
              ...existingLeases,
              {
                id: mintImportedLeaseId(idx),
                unitName: unitLabel,
                tenantName: unit.tenantName || 'Tenant Unassigned',
                leaseStartDate: todaySast,
                leaseEndDate: unit.leaseExpiryDate || unit.leaseEndDate || oneYearLaterSast,
                monthlyRentZAR: unit.grossRentZAR,
                depositHeldZAR: unit.depositHeldZAR ?? unit.grossRentZAR * 2,
                annualEscalationPercent: 7.0,
                status: 'Occupied',
                statementToken: mintStatementToken(),
              },
            ];
          }
        } else if (existingLeases.length > 1) {
          const tenantMatchIdx = unitTenantKey
            ? existingLeases.findIndex((l) => normalizeKey(l.tenantName) === unitTenantKey)
            : -1;
          reconciledLeases =
            tenantMatchIdx >= 0
              ? existingLeases.map((l, i) =>
                  i === tenantMatchIdx
                    ? {
                        ...l,
                        tenantName: unit.tenantName || l.tenantName,
                        leaseEndDate: unit.leaseExpiryDate || unit.leaseEndDate || l.leaseEndDate,
                        depositHeldZAR: unit.depositHeldZAR ?? l.depositHeldZAR,
                        monthlyRentZAR: unit.grossRentZAR ?? l.monthlyRentZAR,
                      }
                    : l
                )
              : existingLeases;
        } else {
          reconciledLeases = existingLeases.map((l, i) =>
            i === 0
              ? {
                  ...l,
                  tenantName: unit.tenantName || l.tenantName,
                  leaseEndDate: unit.leaseExpiryDate || unit.leaseEndDate || l.leaseEndDate,
                  depositHeldZAR: unit.depositHeldZAR ?? l.depositHeldZAR,
                  monthlyRentZAR: unit.grossRentZAR ?? l.monthlyRentZAR,
                }
              : l
          );
        }

        const reconciledGrossRent =
          reconciledLeases.length > 0
            ? computeActiveGrossRentZAR(reconciledLeases)
            : unit.grossRentZAR;

        const effectiveVatApplicable = hasExplicitVatInfo
          ? unit.isCommissionInclusiveOfVat === true || (unit.agencyCommissionVatZAR ?? 0) > 0
          : Boolean(existing.agencyVatApplicable);
        const matchedVatAmount =
          unit.agencyCommissionVatZAR !== undefined
            ? unit.agencyCommissionVatZAR
            : effectiveVatApplicable && commTotal > 0
            ? (commTotal * 0.15) / 1.15
            : 0;
        const matchedCommExVat = effectiveVatApplicable
          ? Math.max(0, commTotal - matchedVatAmount)
          : commTotal;
        const matchedBaseCommissionPercent =
          unit.grossRentZAR > 0 && commTotal > 0
            ? Number(((matchedCommExVat / unit.grossRentZAR) * 100).toFixed(2))
            : (existing.agencyCommissionPercent ?? 8.0);

        updatedRentals[matchIndex] = {
          ...existing,
          numberOfUnits:
            reconciledLeases.length > (existing.numberOfUnits ?? 1)
              ? reconciledLeases.length
              : existing.numberOfUnits,
          monthlyGrossRentZAR: reconciledGrossRent,
          monthlyLeviesZAR:
            existing.propertyType === 'Freehold House' ? 0 : (unit.leviesZAR ?? existing.monthlyLeviesZAR),
          monthlyRatesTaxesZAR: unit.municipalRatesZAR ?? existing.monthlyRatesTaxesZAR,
          monthlyAgentFeeZAR:
            unit.agencyCommissionZAR !== undefined
              ? Math.round(unit.agencyCommissionZAR)
              : existing.monthlyAgentFeeZAR,
          agencyCommissionPercent:
            unit.agencyCommissionZAR !== undefined
              ? matchedBaseCommissionPercent
              : existing.agencyCommissionPercent,
          agencyVatApplicable:
            unit.agencyCommissionZAR !== undefined
              ? effectiveVatApplicable
              : existing.agencyVatApplicable,
          marketValueZAR:
            unit.estimatedMarketValueZAR && unit.estimatedMarketValueZAR > 0
              ? Math.round(unit.estimatedMarketValueZAR)
              : existing.marketValueZAR,
          purchasePriceZAR:
            unit.purchasePriceZAR && unit.purchasePriceZAR > 0
              ? Math.round(unit.purchasePriceZAR)
              : existing.purchasePriceZAR,
          monthlyBondPaymentZAR:
            unit.monthlyBondPaymentZAR !== undefined && unit.monthlyBondPaymentZAR > 0
              ? Math.round(unit.monthlyBondPaymentZAR)
              : existing.monthlyBondPaymentZAR,
          bondPaymentEffectiveDate:
            unit.bondPaymentEffectiveDate || existing.bondPaymentEffectiveDate,
          leases: reconciledLeases,
        };
        updatedCount++;
      } else {
        const isHouse =
          unit.propertyName.toLowerCase().includes('house') ||
          unit.propertyName.toLowerCase().includes('freehold');
        const marketValue =
          unit.estimatedMarketValueZAR && unit.estimatedMarketValueZAR > 0
            ? Math.round(unit.estimatedMarketValueZAR)
            : Math.round(unit.grossRentZAR * 120);
        const purchasePrice =
          unit.purchasePriceZAR && unit.purchasePriceZAR > 0
            ? Math.round(unit.purchasePriceZAR)
            : Math.round(unit.grossRentZAR * 110);
        const bondPayment =
          unit.monthlyBondPaymentZAR && unit.monthlyBondPaymentZAR > 0
            ? Math.round(unit.monthlyBondPaymentZAR)
            : 0;

        const newProperty: RentalProperty = {
          id: `rental-ai-${Date.now()}-${idx}`,
          title: unit.propertyName,
          address: unit.address || unit.propertyAddress || `${unit.propertyName}, South Africa`,
          city: 'Johannesburg',
          propertyType: isHouse ? 'Freehold House' : 'Sectional Title Apartment',
          marketValueZAR: marketValue,
          purchasePriceZAR: purchasePrice,
          purchaseDate: todaySast,
          outstandingBondBalanceZAR: 0,
          bondInterestRatePercent: 11.75,
          monthlyBondPaymentZAR: bondPayment,
          bondPaymentEffectiveDate: unit.bondPaymentEffectiveDate,
          leases: [{
            id: mintImportedLeaseId(idx),
            unitName: unitLabel || 'Main Unit',
            tenantName: unit.tenantName || 'Tenant Unassigned',
            tenantPhone: '+27 —',
            tenantEmail: 'pending@tenant.co.za',
            leaseStartDate: todaySast,
            leaseEndDate:
              unit.leaseExpiryDate ||
              unit.leaseEndDate ||
              oneYearLaterSast,
            monthlyRentZAR: unit.grossRentZAR,
            depositHeldZAR: unit.depositHeldZAR ?? unit.grossRentZAR * 2,
            annualEscalationPercent: 7.0,
            status: 'Occupied',
            statementToken: mintStatementToken(),
          }],
          managementType: 'Agency',
          agencyName: unit.managingAgent || 'iGrow Rentals / WeconnectU',
          agencyCommissionPercent: baseCommissionPercent,
          agencyVatApplicable: isVatInclusive || vatAmount > 0,
          monthlyGrossRentZAR: unit.grossRentZAR,
          monthlyLeviesZAR: isHouse ? 0 : (unit.leviesZAR ?? 0),
          monthlyRatesTaxesZAR: unit.municipalRatesZAR ?? 0,
          monthlyAgentFeeZAR: Math.round(commTotal),
          monthlyMaintenanceReserveZAR: 500,
          unpaidUtilityArrearsZAR: 0,
          maintenanceHistory: [],
          status: 'Occupied',
        };
        newlyCreatedRentals.push(newProperty);
        newCount++;
      }
    });

    set((state) => {
      let tasks = state.tasks;
      [...newlyCreatedRentals, ...updatedRentals].forEach((r) => {
        tasks = syncLeaseExpiryTasks(tasks, r.id, r.title, r.leases);
      });
      return {
        rentals: [...newlyCreatedRentals, ...updatedRentals],
        tasks,
      };
    });

    return { updatedCount, newCount, addedCount: newCount, varianceCount };
  },

  updateRental: (id, updates) =>
    set((state) => {
      const prevRental = state.rentals.find((r) => r.id === id);
      const updatedRentals = state.rentals.map((r) => {
        if (r.id !== id) return r;
        const reconciledUpdates = { ...updates };
        if (updates.leases !== undefined) {
          const existingLeaseIds = new Set((r.leases || []).map((l) => l.id));
          reconciledUpdates.leases = ensureLeaseTokens(updates.leases, existingLeaseIds);
        }
        if ('portfolioGroup' in updates) {
          reconciledUpdates.portfolioGroup =
            updates.portfolioGroup?.replace(/\s+/g, ' ').trim() || undefined;
        }
        if (updates.arrearsOpeningBalanceZAR !== undefined) {
          reconciledUpdates.arrearsOpeningBalanceZAR = Math.max(0, updates.arrearsOpeningBalanceZAR);
        }
        if (
          updates.arrearsOpeningBalanceZAR !== undefined ||
          updates.arrearsWriteOffs !== undefined ||
          updates.paymentRecords !== undefined ||
          updates.leases !== undefined ||
          updates.monthlyGrossRentZAR !== undefined
        ) {
          const tempRental = { ...r, ...reconciledUpdates };
          const updatedLeases = (tempRental.leases || []).map((l) => {
            const leaseArrears = calculatePropertyArrears(tempRental, undefined, { leaseId: l.id });
            return {
              ...l,
              unpaidUtilityArrearsZAR: Math.max(0, leaseArrears.totalArrearsZAR),
            };
          });
          const arrearsResult = calculatePropertyArrears({ ...tempRental, leases: updatedLeases });
          reconciledUpdates.leases = updatedLeases;
          if (updates.unpaidUtilityArrearsZAR === undefined) {
            reconciledUpdates.unpaidUtilityArrearsZAR = Math.max(0, arrearsResult.totalArrearsZAR);
          }
        }
        return { ...r, ...reconciledUpdates };
      });
      const target = updatedRentals.find((r) => r.id === id);
      const tasks = target
        ? syncRentalTasks(state.tasks, target, prevRental)
        : state.tasks;
      return {
        rentals: updatedRentals,
        tasks,
      };
    }),

  deleteRental: (id) =>
    set((state) => {
      const deletedRental = state.rentals.find((r) => r.id === id);
      const remainingRentals = state.rentals.filter((r) => r.id !== id);
      return {
        rentals: remainingRentals,
        tasks: state.tasks.filter((t) => t.linkedEntity?.id !== id),
        proposalOverridesByDealId: omitDealOverride(state.proposalOverridesByDealId, id),
        funding: (state.funding || []).map((f) =>
          f.linkedDealId === id
            ? { ...f, linkedDealId: undefined, linkedDealName: undefined }
            : f
        ),
        developments: (state.developments || []).map((dev) => {
          const hasMatch = (dev.units || []).some((u) => u.graduatedRentalId === id);
          if (!hasMatch) return dev;
          return {
            ...dev,
            units: (dev.units || []).map((u) =>
              u.graduatedRentalId === id ? { ...u, graduatedRentalId: undefined } : u
            ),
          };
        }),
        flips: (state.flips || []).map((flip) => {
          const clearConverted = flip.convertedToRentalId === id;
          const clearLinked = flip.linkedRentalPropertyId === id;
          const matchesDeletedOrigin = deletedRental?.convertedFromFlipId === flip.id;
          if (!clearConverted && !clearLinked && !matchesDeletedOrigin) return flip;
          const remainingGraduatedUnits = remainingRentals
            .filter((r) => r.convertedFromFlipId === flip.id)
            .reduce((s, r) => s + Math.max(1, r.numberOfUnits || r.leases?.length || 1), 0);
          return {
            ...flip,
            ...(clearConverted ? { convertedToRentalId: undefined } : {}),
            ...(clearLinked ? { linkedRentalPropertyId: undefined } : {}),
            graduatedUnitsCount: remainingGraduatedUnits > 0 ? remainingGraduatedUnits : undefined,
          };
        }),
      };
    }),

  addMaintenanceLog: (rentalId, log) =>
    set((state) => ({
      rentals: state.rentals.map((r) => {
        if (r.id !== rentalId) return r;
        const suffix =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID().slice(0, 8)
            : Math.random().toString(36).slice(2, 10);
        const newLog = { ...log, id: `maint-${Date.now()}-${suffix}` };
        return {
          ...r,
          maintenanceHistory: [newLog, ...(r.maintenanceHistory || [])],
        };
      }),
    })),

  updateMaintenanceLog: (rentalId, logId, updates) =>
    set((state) => ({
      rentals: state.rentals.map((r) =>
        r.id !== rentalId
          ? r
          : {
              ...r,
              maintenanceHistory: (r.maintenanceHistory || []).map((m) =>
                m.id === logId ? { ...m, ...updates } : m
              ),
            }
      ),
    })),

  deleteMaintenanceLog: (rentalId, logId) =>
    set((state) => ({
      rentals: state.rentals.map((r) =>
        r.id !== rentalId
          ? r
          : {
              ...r,
              maintenanceHistory: (r.maintenanceHistory || []).filter((m) => m.id !== logId),
            }
      ),
    })),

  markRentalAsSold: (rentalId, actualSalePrice, netCashProceeds, soldDate, exitNotes, exitDetails) =>
    set((state) => {
      const rental = state.rentals.find((r) => r.id === rentalId);
      if (!rental || rental.status === 'Sold') return state;
      return {
        rentals: state.rentals.map((r) =>
          r.id === rentalId
            ? {
                ...r,
                status: 'Sold',
                actualSalePriceZAR: actualSalePrice,
                netCashProceedsZAR: netCashProceeds,
                soldDate,
                exitNotes,
                ...(exitDetails?.exitCommissionPercent !== undefined
                  ? { exitCommissionPercent: exitDetails.exitCommissionPercent }
                  : {}),
                ...(exitDetails?.bondCancellationFeeZAR !== undefined
                  ? { bondCancellationFeeZAR: exitDetails.bondCancellationFeeZAR }
                  : {}),
                ...(exitDetails?.earlyTerminationNoticeGiven !== undefined
                  ? { earlyTerminationNoticeGiven: exitDetails.earlyTerminationNoticeGiven }
                  : {}),
                ...(exitDetails?.earlyTerminationPenaltyZAR !== undefined
                  ? { earlyTerminationPenaltyZAR: exitDetails.earlyTerminationPenaltyZAR }
                  : {}),
              }
            : r
        ),
        tasks: cleanupSoldRentalAutoTasks(state.tasks, rentalId),
        liquidCapitalReserve: state.liquidCapitalReserve + (netCashProceeds || 0),
      };
    }),

  reopenRental: (rentalId) =>
    set((state) => {
      const rental = state.rentals.find((r) => r.id === rentalId);
      if (!rental || rental.status !== 'Sold') return state;
      const deducted = Math.max(0, state.liquidCapitalReserve - (rental.netCashProceedsZAR || 0));
      const reopenedRental: RentalProperty = {
        ...rental,
        status: reconcilePropertyStatus(rental.leases),
        actualSalePriceZAR: undefined,
        netCashProceedsZAR: undefined,
        soldDate: undefined,
        exitNotes: undefined,
      };
      return {
        rentals: state.rentals.map((r) => (r.id === rentalId ? reopenedRental : r)),
        tasks: syncRentalTasks(state.tasks, reopenedRental),
        liquidCapitalReserve: deducted,
      };
    }),

  refinanceRental: (params) =>
    set((state) => {
      const rental = state.rentals.find((r) => r.id === params.rentalId);
      if (!rental) return state;

      const dateStr = params.refinanceDate || formatSastDateISO();
      const normalizedDate = parseSaDateToISO(dateStr) || formatSastDateISO();
      const effectiveMonth = normalizedDate.slice(0, 7);

      const record = {
        id: `refinance-${Date.now()}`,
        refinanceDate: normalizedDate,
        newBankValuationZAR: params.newBankValuationZAR,
        newMonthlyBondPaymentZAR: params.newMonthlyBondPaymentZAR,
        cashEquityPulledOutZAR: params.cashEquityPulledOutZAR,
        newBondBalanceZAR: params.newBondBalanceZAR,
        notes: params.notes,
      };

      const updatedRentals = state.rentals.map((r) => {
        if (r.id !== params.rentalId) return r;
        return {
          ...r,
          marketValueZAR: params.newBankValuationZAR,
          monthlyBondPaymentZAR: params.newMonthlyBondPaymentZAR,
          outstandingBondBalanceZAR: params.newBondBalanceZAR,
          bondPaymentEffectiveDate: effectiveMonth,
          ...(params.newLoanTermYears !== undefined && params.newLoanTermYears > 0
            ? { loanTermYears: params.newLoanTermYears }
            : {}),
          ...(params.newInterestRatePercent !== undefined && params.newInterestRatePercent >= 0
            ? { bondInterestRatePercent: params.newInterestRatePercent }
            : {}),
          bondRevisionNote: `BRRRR Refinance: R ${params.cashEquityPulledOutZAR.toLocaleString('en-ZA')} equity pulled out`,
          totalEquityExtractedZAR: (r.totalEquityExtractedZAR || 0) + params.cashEquityPulledOutZAR,
          refinanceHistory: [record, ...(r.refinanceHistory || [])],
        };
      });

      return {
        rentals: updatedRentals,
        liquidCapitalReserve: state.liquidCapitalReserve + params.cashEquityPulledOutZAR,
      };
    }),

  markTenantNotice: (propertyId, leaseId, notice) =>
    set((state) => {
      const prevRental = state.rentals.find((r) => r.id === propertyId);
      const updatedRentals = state.rentals.map((r) => {
        if (r.id !== propertyId) return r;
        const updatedLeases = (r.leases || []).map((l) => {
          if (l.id !== leaseId) return l;
          return {
            ...l,
            status: 'Notice Given' as const,
            noticeGivenDate: notice.noticeGivenDate,
            vacationDate: notice.vacationDate,
            noticeReason: notice.noticeReason,
            noticeNotes: notice.noticeNotes,
          };
        });
        const reconciledStatus = reconcilePropertyStatus(updatedLeases);
        return {
          ...r,
          leases: updatedLeases,
          status: reconciledStatus,
        };
      });

      const target = updatedRentals.find((r) => r.id === propertyId);
      let tasks = state.tasks;
      if (target) {
        tasks = syncLeaseExpiryTasks(tasks, propertyId, target.title, target.leases);
        tasks = syncRentalNoticeTasks(
          tasks,
          propertyId,
          target.title,
          target.leases,
          prevRental?.leases
        );
      }

      return {
        rentals: updatedRentals,
        tasks,
      };
    }),

  cancelTenantNotice: (propertyId, leaseId) =>
    set((state) => {
      const prevRental = state.rentals.find((r) => r.id === propertyId);
      const updatedRentals = state.rentals.map((r) => {
        if (r.id !== propertyId) return r;
        const updatedLeases = (r.leases || []).map((l) => {
          if (l.id !== leaseId) return l;
          return {
            ...l,
            status: 'Occupied' as const,
            noticeGivenDate: undefined,
            vacationDate: undefined,
            noticeReason: undefined,
            noticeNotes: undefined,
          };
        });
        const reconciledStatus = reconcilePropertyStatus(updatedLeases);
        return {
          ...r,
          leases: updatedLeases,
          status: reconciledStatus,
        };
      });

      const target = updatedRentals.find((r) => r.id === propertyId);
      let tasks = state.tasks;
      if (target) {
        tasks = syncLeaseExpiryTasks(tasks, propertyId, target.title, target.leases);
        tasks = syncRentalNoticeTasks(
          tasks,
          propertyId,
          target.title,
          target.leases,
          prevRental?.leases
        );
      }

      return {
        rentals: updatedRentals,
        tasks,
      };
    }),

  finalizeTenantMoveOut: (propertyId, leaseId, params) =>
    set((state) => {
      const prevRental = state.rentals.find((r) => r.id === propertyId);
      let createdArchivedRecord: ArchivedLease | null = null;

      const updatedRentals = state.rentals.map((r) => {
        if (r.id !== propertyId) return r;
        const departingLease = (r.leases || []).find((l) => l.id === leaseId);
        if (!departingLease) return r;

        // Create archived lease record
        const archivedRecord: ArchivedLease = {
          id: departingLease.id,
          unitName: departingLease.unitName || 'Main Unit',
          tenantName: departingLease.tenantName,
          tenantPhone: departingLease.tenantPhone,
          tenantEmail: departingLease.tenantEmail,
          leaseStartDate: departingLease.leaseStartDate,
          leaseEndDate: departingLease.leaseEndDate,
          monthlyRentZAR: departingLease.monthlyRentZAR,
          depositHeldZAR: departingLease.depositHeldZAR,
          depositRefundedZAR: params.depositRefundedZAR,
          annualEscalationPercent: departingLease.annualEscalationPercent,
          roomType: departingLease.roomType,
          noticeGivenDate: departingLease.noticeGivenDate || params.vacationDate,
          vacationDate: params.vacationDate,
          departureReason: params.departureReason,
          forwardingNotes: params.forwardingNotes,
          archivedAt: new Date().toISOString(),
          statementToken: departingLease.statementToken,
          inspectionRecord: params.inspectionRecord ?? departingLease.inspectionRecord,
        };
        createdArchivedRecord = archivedRecord;

        let updatedLeases: Lease[];
        let updatedGrossRent = r.monthlyGrossRentZAR;
        let updatedApplicants = r.applicants;
        const unitName = departingLease.unitName || 'Main Unit';
        const nowIso = new Date().toISOString();

        if (params.action === 'replacement' && params.replacementLease) {
          const replacement: Lease = {
            id: `lease-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            unitName,
            tenantName: params.replacementLease.tenantName || 'Tenant Unassigned',
            tenantPhone: params.replacementLease.tenantPhone || '',
            tenantEmail: params.replacementLease.tenantEmail || '',
            leaseStartDate: params.replacementLease.leaseStartDate || params.vacationDate,
            leaseEndDate:
              params.replacementLease.leaseEndDate ||
              new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
            monthlyRentZAR: params.replacementLease.monthlyRentZAR ?? departingLease.monthlyRentZAR,
            depositHeldZAR: params.replacementLease.depositHeldZAR ?? departingLease.depositHeldZAR,
            annualEscalationPercent: params.replacementLease.annualEscalationPercent ?? 7.0,
            status: 'Occupied',
            roomType: departingLease.roomType,
            utilityType: departingLease.utilityType,
            vettingScorecard: params.replacementLease.vettingScorecard,
            guarantorName: params.replacementLease.guarantorName,
            guarantorContact: params.replacementLease.guarantorContact,
            deedOfSuretyshipRef: params.replacementLease.deedOfSuretyshipRef,
            inspectionRecord: undefined,
            statementToken: mintStatementToken(),
          };
          updatedLeases = (r.leases || []).map((l) => (l.id === leaseId ? replacement : l));
          updatedGrossRent = computeActiveGrossRentZAR(updatedLeases);
          if (params.placedApplicantId) {
            updatedApplicants = settleUnitApplicantsAfterPlacement(
              r.applicants,
              params.placedApplicantId,
              unitName,
              params.declineCompetingForUnit,
              nowIso
            );
          }
        } else {
          // Vacant unit: rotate id & statementToken and wipe departed tenant PII/ledger fields (POPIA)
          const vacantLease: Lease = {
            id: `lease-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            unitName,
            roomType: departingLease.roomType,
            utilityType: departingLease.utilityType,
            tenantName: 'Vacant',
            tenantPhone: undefined,
            tenantEmail: undefined,
            leaseStartDate: departingLease.leaseStartDate,
            leaseEndDate: departingLease.leaseEndDate,
            monthlyRentZAR: departingLease.monthlyRentZAR,
            depositHeldZAR: 0,
            annualEscalationPercent: departingLease.annualEscalationPercent,
            status: 'Vacant',
            vettingScorecard: undefined,
            guarantorName: undefined,
            guarantorContact: undefined,
            deedOfSuretyshipRef: undefined,
            arrearsOpeningBalanceZAR: undefined,
            unpaidUtilityArrearsZAR: undefined,
            noticeGivenDate: undefined,
            vacationDate: undefined,
            noticeReason: undefined,
            noticeNotes: undefined,
            inspectionRecord: undefined,
            statementToken: mintStatementToken(),
          };
          updatedLeases = (r.leases || []).map((l) => (l.id === leaseId ? vacantLease : l));
          updatedGrossRent = computeActiveGrossRentZAR(updatedLeases);
        }

        const reconciledStatus = reconcilePropertyStatus(updatedLeases);
        const existingArchived = r.archivedLeases || [];
        const updatedAgentFee = reconcileMonthlyAgentFeeZAR(r, updatedGrossRent);

        return {
          ...r,
          leases: updatedLeases,
          monthlyGrossRentZAR: updatedGrossRent,
          monthlyAgentFeeZAR: updatedAgentFee,
          archivedLeases: [archivedRecord, ...existingArchived],
          applicants: updatedApplicants,
          status: reconciledStatus,
        };
      });

      const target = updatedRentals.find((r) => r.id === propertyId);
      let tasks = state.tasks;
      if (target) {
        tasks = syncLeaseExpiryTasks(tasks, propertyId, target.title, target.leases);
        tasks = syncRentalNoticeTasks(
          tasks,
          propertyId,
          target.title,
          target.leases,
          prevRental?.leases
        );
        const archived = createdArchivedRecord as ArchivedLease | null;
        if (archived && (archived.depositHeldZAR || 0) > 0) {
          tasks = syncRentalDepositSettlementTask(tasks, propertyId, target.title, archived);
        }
      }

      return {
        rentals: updatedRentals,
        tasks,
      };
    }),

  addRentalApplicant: (propertyId, applicant) =>
    set((state) => ({
      rentals: state.rentals.map((r) => {
        if (r.id !== propertyId) return r;
        const newApplicant: RentalApplicant = {
          ...applicant,
          id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: new Date().toISOString(),
        };
        return {
          ...r,
          applicants: [newApplicant, ...(r.applicants || [])],
        };
      }),
    })),

  updateRentalApplicant: (propertyId, applicantId, updates) =>
    set((state) => ({
      rentals: state.rentals.map((r) => {
        if (r.id !== propertyId) return r;
        const nowIso = new Date().toISOString();
        return {
          ...r,
          applicants: (r.applicants || []).map((a) =>
            a.id === applicantId ? { ...a, ...updates, updatedAt: nowIso } : a
          ),
        };
      }),
    })),

  deleteRentalApplicant: (propertyId, applicantId) =>
    set((state) => ({
      rentals: state.rentals.map((r) => {
        if (r.id !== propertyId) return r;
        return {
          ...r,
          applicants: (r.applicants || []).filter((a) => a.id !== applicantId),
        };
      }),
    })),

  onboardApplicantToVacantUnit: (propertyId, leaseId, applicantId, params) =>
    set((state) => {
      const updatedRentals = state.rentals.map((r) => {
        if (r.id !== propertyId) return r;
        const targetLease = (r.leases || []).find((l) => l.id === leaseId);
        const applicant = (r.applicants || []).find((a) => a.id === applicantId);
        if (!targetLease || targetLease.status !== 'Vacant' || !applicant) {
          return r;
        }

        const nowIso = new Date().toISOString();
        const unitName = targetLease.unitName || 'Main Unit';
        const newLease: Lease = {
          id: `lease-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          unitName,
          roomType: targetLease.roomType,
          utilityType: targetLease.utilityType,
          tenantName: applicant.fullName,
          tenantPhone: applicant.phone,
          tenantEmail: params.tenantEmail?.trim() || undefined,
          leaseStartDate: params.leaseStartDate,
          leaseEndDate: params.leaseEndDate,
          monthlyRentZAR: params.monthlyRentZAR,
          depositHeldZAR: params.depositHeldZAR,
          annualEscalationPercent:
            params.annualEscalationPercent ?? targetLease.annualEscalationPercent ?? 7.0,
          status: 'Occupied',
          vettingScorecard: applicant.vettingScorecard
            ? reevaluateTenantScorecard(params.monthlyRentZAR, applicant.vettingScorecard)
            : undefined,
          inspectionRecord: undefined,
          statementToken: mintStatementToken(),
        };

        const updatedLeases = (r.leases || []).map((l) => (l.id === leaseId ? newLease : l));
        const updatedApplicants = settleUnitApplicantsAfterPlacement(
          r.applicants,
          applicantId,
          unitName,
          params.declineCompetingForUnit,
          nowIso
        );

        const updatedGrossRent = computeActiveGrossRentZAR(updatedLeases);
        return {
          ...r,
          leases: updatedLeases,
          monthlyGrossRentZAR: updatedGrossRent,
          monthlyAgentFeeZAR: reconcileMonthlyAgentFeeZAR(r, updatedGrossRent),
          status: reconcilePropertyStatus(updatedLeases),
          applicants: updatedApplicants,
        };
      });

      const target = updatedRentals.find((r) => r.id === propertyId);
      let tasks = state.tasks;
      if (target) {
        tasks = syncLeaseExpiryTasks(tasks, propertyId, target.title, target.leases);
      }

      return {
        rentals: updatedRentals,
        tasks,
      };
    }),

  setRentalsPortfolioGroup: (propertyIds, groupName) => {
    const idSet = new Set(
      (propertyIds || []).map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean)
    );
    if (idSet.size === 0) return;
    const normalized =
      typeof groupName === 'string' ? groupName.replace(/\s+/g, ' ').trim() || undefined : undefined;
    set((state) => ({
      rentals: state.rentals.map((r) =>
        idSet.has(r.id) ? { ...r, portfolioGroup: normalized } : r
      ),
    }));
  },

  syncRentalReminders: (propertyId) => {
    const rental = get().rentals.find((r) => r.id === propertyId);
    if (!rental || rental.status === 'Sold') return 0;

    const currentTasks = get().tasks;
    const prevIds = new Set(currentTasks.map((t) => t.id));
    const nextTasks = syncRentalTasks(currentTasks, rental);
    const addedCount = nextTasks.filter((t) => !prevIds.has(t.id)).length;

    if (addedCount > 0) {
      set({ tasks: nextTasks });
    }
    return addedCount;
  },
});
