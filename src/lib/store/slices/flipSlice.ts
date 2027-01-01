import { StateCreator } from 'zustand';
import {
  FlipProject,
  BOQItem,
  FlipToRentalConversionParams,
  Lease,
  RentalProperty,
} from '@/types';
import { RootStoreState, FlipSlice } from '../types';
import { INITIAL_FLIPS } from '../initialData';
import {
  syncAgmReminderTask,
  syncLeaseExpiryTasks,
  syncFlipTasks,
  cleanupCompletedFlipAutoTasks,
} from '../utils/taskSync';
import { calculateFlipFinancials, getEffectiveBoqItemCostZAR } from '@/lib/calculations/flips';
import { calculateAgencyCommission, reconcilePropertyStatus } from '@/lib/calculations/rentals';
import { calculateBondPrincipalFromRepayment } from '@/lib/calculations/propertyMetrics';
import {
  SA_SECTION_13SEX_ANNUAL_RATE,
  SA_SECTION_13SEX_BUILDING_BASE_RATIO,
  SA_SECTION_13SEX_MIN_UNITS,
} from '@/lib/calculations/sarsTax';
import { omitDealOverride } from '@/lib/proposalCopy';
import { resolveStrictInvestmentNodeId } from '@/lib/constants/investmentNodes';

function mintStatementToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `stmt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function buildGraduatedLeases(opts: {
  startUnitIndex: number;
  unitsCount: number;
  isMultiUnit: boolean;
  initialRent: number;
  leaseStartDate: string;
  leaseEndDate: string;
  hasInitialTenant: boolean;
  tenantName?: string;
  tenantPhone?: string;
  tenantEmail?: string;
  depositHeldZAR?: number;
  timestamp: number;
}): Lease[] {
  if (!opts.isMultiUnit) {
    return [
      {
        id: `lease-${opts.timestamp}`,
        statementToken: mintStatementToken(),
        unitName: 'Main Unit',
        tenantName: opts.tenantName || 'Tenant Pending Placement',
        tenantPhone: opts.tenantPhone || '+27 —',
        tenantEmail: opts.tenantEmail || 'pending@tenant.co.za',
        leaseStartDate: opts.leaseStartDate,
        leaseEndDate: opts.leaseEndDate,
        monthlyRentZAR: opts.initialRent,
        depositHeldZAR: opts.depositHeldZAR ?? opts.initialRent * 2,
        annualEscalationPercent: 7.0,
        status: opts.hasInitialTenant ? ('Occupied' as const) : ('Vacant' as const),
      },
    ];
  }

  const baseUnitRent = Math.floor(opts.initialRent / opts.unitsCount);
  const remainder = opts.initialRent - baseUnitRent * opts.unitsCount;

  return Array.from({ length: opts.unitsCount }, (_, idx) => {
    const unitNumber = opts.startUnitIndex + idx + 1;
    const unitRent = idx === 0 ? baseUnitRent + remainder : baseUnitRent;
    const isFirstOccupied = idx === 0 && opts.hasInitialTenant;
    return {
      id: `lease-${opts.timestamp}-${unitNumber}`,
      statementToken: mintStatementToken(),
      unitName: `Unit ${unitNumber}`,
      tenantName: isFirstOccupied ? opts.tenantName! : 'Tenant Pending Placement',
      tenantPhone: isFirstOccupied ? opts.tenantPhone || '+27 —' : '+27 —',
      tenantEmail: isFirstOccupied
        ? opts.tenantEmail || 'pending@tenant.co.za'
        : 'pending@tenant.co.za',
      leaseStartDate: opts.leaseStartDate,
      leaseEndDate: opts.leaseEndDate,
      monthlyRentZAR: unitRent,
      depositHeldZAR:
        idx === 0 && opts.depositHeldZAR !== undefined
          ? opts.depositHeldZAR
          : unitRent * 2,
      annualEscalationPercent: 7.0,
      status: isFirstOccupied ? ('Occupied' as const) : ('Vacant' as const),
      utilityType: 'prepaid_submeter' as const,
    };
  });
}

export const createFlipSlice: StateCreator<
  RootStoreState,
  [['zustand/persist', unknown]],
  [],
  FlipSlice
> = (set, get) => ({
  flips: INITIAL_FLIPS,

  addFlip: (flip) =>
    set((state) => {
      const normalizedFlip: FlipProject = {
        ...flip,
        exitCommissionPercent: flip.exitCommissionPercent ?? 5.75,
      };
      return {
        flips: [normalizedFlip, ...state.flips],
        tasks: syncFlipTasks(state.tasks, normalizedFlip),
      };
    }),

  bulkAddFlips: (newFlips) => {
    let duplicateCount = 0;
    const currentFlips = get().flips;
    const currentTasks = get().tasks;
    let updatedTasks = [...currentTasks];

    const standardizedFlips = newFlips.map((f) => {
      const isDup = currentFlips.some(
        (cf) =>
          cf.title.trim().toLowerCase() === f.title.trim().toLowerCase() ||
          (f.address && cf.address.trim().toLowerCase() === f.address.trim().toLowerCase())
      );
      if (isDup) duplicateCount++;

      const normalized: FlipProject = {
        ...f,
        exitCommissionPercent: f.exitCommissionPercent ?? 5.75,
      };
      updatedTasks = syncFlipTasks(updatedTasks, normalized);
      return normalized;
    });

    set((state) => ({
      flips: [...standardizedFlips, ...state.flips],
      tasks: updatedTasks,
    }));

    return { addedCount: newFlips.length, duplicateCount };
  },

  updateFlip: (id, updates) =>
    set((state) => {
      const prevFlip = state.flips.find((f) => f.id === id);
      const updatedFlips = state.flips.map((f) =>
        f.id === id ? { ...f, ...updates } : f
      );
      const target = updatedFlips.find((f) => f.id === id);
      const tasks = target
        ? syncFlipTasks(state.tasks, target, prevFlip)
        : state.tasks;
      return {
        flips: updatedFlips,
        tasks,
      };
    }),

  deleteFlip: (id) =>
    set((state) => ({
      flips: state.flips.filter((f) => f.id !== id),
      tasks: state.tasks.filter((t) => t.linkedEntity?.id !== id),
      funding: state.funding.map((f) =>
        f.linkedDealId === id
          ? { ...f, linkedDealId: undefined, linkedDealName: undefined }
          : f
      ),
      proposalOverridesByDealId: omitDealOverride(state.proposalOverridesByDealId, id),
    })),

  addBOQItem: (flipId, item) =>
    set((state) => ({
      flips: state.flips.map((f) => {
        if (f.id !== flipId) return f;
        const tempId = `boq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const draftItem: BOQItem = { ...item, id: tempId };
        const newItem: BOQItem = {
          ...draftItem,
          varianceZAR: getEffectiveBoqItemCostZAR(draftItem) - (draftItem.baselineTotalZAR || 0),
        };
        return {
          ...f,
          boq: [...(f.boq || []), newItem],
        };
      }),
    })),

  updateBOQItem: (flipId, boqId, updates) =>
    set((state) => ({
      flips: state.flips.map((f) => {
        if (f.id !== flipId) return f;
        return {
          ...f,
          boq: (f.boq || []).map((item) => {
            if (item.id !== boqId) return item;
            const updated = { ...item, ...updates };
            updated.varianceZAR =
              getEffectiveBoqItemCostZAR(updated) - (updated.baselineTotalZAR || 0);
            return updated;
          }),
        };
      }),
    })),

  deleteBOQItem: (flipId, boqId) =>
    set((state) => ({
      flips: state.flips.map((f) => {
        if (f.id !== flipId) return f;
        return {
          ...f,
          boq: (f.boq || []).filter((item) => item.id !== boqId),
        };
      }),
    })),

  markFlipAsCompleted: (flipId, actualSalePrice, netCashProceeds, soldDate, exitNotes, exitDetails) =>
    set((state) => {
      const flip = state.flips.find((f) => f.id === flipId);
      if (!flip || flip.status === 'Completed') return state;
      return {
        flips: state.flips.map((f) =>
          f.id === flipId
            ? {
                ...f,
                status: 'Completed',
                currentPhase: 'Sold / Awaiting Transfer',
                exitStrategy: 'Sold' as const,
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
            : f
        ),
        tasks: cleanupCompletedFlipAutoTasks(state.tasks, flipId),
        liquidCapitalReserve: state.liquidCapitalReserve + (netCashProceeds || 0),
      };
    }),

  reopenFlip: (flipId) =>
    set((state) => {
      const flip = state.flips.find((f) => f.id === flipId);
      if (
        !flip ||
        (flip.status !== 'Completed' &&
          !flip.graduatedUnitsCount &&
          !flip.linkedRentalPropertyId)
      ) {
        return state;
      }
      const deducted = Math.max(0, state.liquidCapitalReserve - (flip.netCashProceedsZAR || 0));
      const targetRentalId = flip.convertedToRentalId || flip.linkedRentalPropertyId;
      const targetRental = targetRentalId
        ? state.rentals.find((r) => r.id === targetRentalId)
        : undefined;
      const hasActiveOrHistoricalRentalData = Boolean(
        targetRental &&
          ((targetRental.leases || []).some((l) => l.status !== 'Vacant') ||
            (targetRental.paymentRecords?.length ?? 0) > 0 ||
            (targetRental.utilityStatements?.length ?? 0) > 0 ||
            (targetRental.archivedLeases?.length ?? 0) > 0)
      );
      const nextRentals =
        targetRentalId && !hasActiveOrHistoricalRentalData
          ? state.rentals.filter((r) => r.id !== targetRentalId)
          : state.rentals;

      const linkedFundingIds = new Set(flip.linkedFundingIds || []);
      const nextFunding = state.funding.map((f) => {
        if (
          (targetRentalId && f.linkedDealId === targetRentalId) ||
          linkedFundingIds.has(f.id)
        ) {
          return {
            ...f,
            linkedDealId: flip.id,
            linkedDealName: flip.title,
          };
        }
        return f;
      });

      const reopenedFlip: FlipProject = {
        ...flip,
        status: 'Active',
        currentPhase:
          flip.currentPhase === 'Sold / Awaiting Transfer'
            ? 'Staging & Marketing'
            : flip.currentPhase,
        actualSalePriceZAR: undefined,
        netCashProceedsZAR: undefined,
        soldDate: undefined,
        exitNotes: undefined,
        exitStrategy: undefined,
        convertedToRentalId: undefined,
        graduatedUnitsCount: undefined,
        linkedRentalPropertyId: undefined,
      };

      return {
        rentals: nextRentals,
        funding: nextFunding,
        flips: state.flips.map((f) => (f.id === flipId ? reopenedFlip : f)),
        tasks: syncFlipTasks(state.tasks, reopenedFlip),
        liquidCapitalReserve: deducted,
      };
    }),

  convertFlipToRental: (params) => {
    const flip = get().flips.find((f) => f.id === params.flipId);
    if (!flip) throw new Error(`Flip with id ${params.flipId} not found`);

    const linkedFunding = get().funding.filter(
      (f) => f && (f.linkedDealId === flip.id || (flip.linkedFundingIds || []).includes(f.id))
    );
    const defaultBondCancelFee = get().investorProfile?.defaultBondCancellationFeeZAR;
    const flipFin = calculateFlipFinancials(flip, defaultBondCancelFee, linkedFunding);
    const totalCostBasis =
      (flip.purchasePriceZAR || 0) +
      (flip.acquisitionCostsZAR || 0) +
      flipFin.totalBOQActualZAR +
      flipFin.totalHoldingCostZAR +
      flipFin.totalSyndicateInterestZAR;

    const totalPlannedUnits = Math.max(
      1,
      Math.round(flip.numberOfUnits ?? params.numberOfUnits ?? 1)
    );
    const alreadyGraduated = Math.max(0, Math.round(flip.graduatedUnitsCount ?? 0));
    const remainingUnits = Math.max(1, totalPlannedUnits - alreadyGraduated);
    const requestedUnits =
      params.unitsToGraduateNow !== undefined
        ? params.unitsToGraduateNow
        : flip.graduatedUnitsCount
        ? remainingUnits
        : params.numberOfUnits ?? remainingUnits;
    const unitsGraduating = Math.min(
      remainingUnits,
      Math.max(1, Math.round(requestedUnits))
    );
    const isFinalPhase = alreadyGraduated + unitsGraduating >= totalPlannedUnits;
    const newTotalGraduated = alreadyGraduated + unitsGraduating;

    const existingRental = flip.linkedRentalPropertyId
      ? get().rentals.find((r) => r.id === flip.linkedRentalPropertyId)
      : undefined;

    const nowTs = Date.now();
    const todayStr = new Date().toISOString().split('T')[0];
    const leaseStartDate = params.leaseStartDate || todayStr;
    const leaseEndDate =
      params.leaseEndDate ||
      new Date(nowTs + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const hasInitialTenant = Boolean(
      params.tenantName && params.tenantName !== 'Tenant Pending Placement'
    );
    const initialRent = params.initialGrossRentZAR;
    const isMultiUnit = totalPlannedUnits > 1 || unitsGraduating > 1;

    let targetRental: RentalProperty;
    let nextRentals: RentalProperty[];

    if (!existingRental) {
      // Case A: First Graduation — scaffold a new RentalProperty
      const newRentalId = `rental-brrrr-${nowTs}`;
      const isHouse = flip.propertyType === 'Freehold House';
      const commPercent = params.agencyCommissionPercent ?? 8.0;
      const isAgency = params.managementType !== 'Self-Managed';
      const activeInitialRent = hasInitialTenant ? initialRent : 0;
      const agentFee =
        isAgency && activeInitialRent > 0
          ? calculateAgencyCommission(activeInitialRent, commPercent, true, params.agencyName).monthlyAgentFeeZAR
          : 0;
      const marketVal = params.marketValuationZAR || flip.targetExitPriceZAR || totalCostBasis;
      const loanTermYears = params.loanTermYears ?? 20;
      const bondRate = params.bondInterestRatePercent ?? 11.75;

      const leases = buildGraduatedLeases({
        startUnitIndex: 0,
        unitsCount: unitsGraduating,
        isMultiUnit,
        initialRent,
        leaseStartDate,
        leaseEndDate,
        hasInitialTenant,
        tenantName: params.tenantName,
        tenantPhone: params.tenantPhone,
        tenantEmail: params.tenantEmail,
        depositHeldZAR: params.depositHeldZAR,
        timestamp: nowTs,
      });

      const isMultiLetOrBuildToRent = isMultiUnit || flip.projectStrategy === 'build_to_rent';
      const isSec13Sex = unitsGraduating >= SA_SECTION_13SEX_MIN_UNITS;

      targetRental = {
        id: newRentalId,
        title: flip.title.replace(/\s*\(Flip\)$/i, '') + ' (Rental)',
        address: flip.address,
        city: flip.city,
        province: flip.province,
        investmentNodeId: flip.investmentNodeId ?? resolveStrictInvestmentNodeId(flip.city, flip.province),
        source: flip.source,
        numberOfUnits: unitsGraduating,
        floorAreaSqm: flip.floorAreaSqm,
        propertyType: flip.propertyType || 'Freehold House',
        agmDate: flip.agmDate,
        marketValueZAR: marketVal,
        purchasePriceZAR: totalCostBasis,
        totalCapitalDeployedZAR: totalCostBasis,
        purchaseDate: flip.purchaseDate || todayStr,
        outstandingBondBalanceZAR: flip.monthlyBondPaymentZAR
          ? calculateBondPrincipalFromRepayment(flip.monthlyBondPaymentZAR, bondRate, loanTermYears)
          : 0,
        bondInterestRatePercent: bondRate,
        loanTermYears,
        monthlyBondPaymentZAR: flip.monthlyBondPaymentZAR || 0,
        bondPaymentEffectiveDate: flip.bondPaymentEffectiveDate,
        leases,
        utilityType: isMultiLetOrBuildToRent ? 'prepaid_submeter' : undefined,
        managementType: params.managementType || 'Agency',
        agencyName: params.agencyName || 'Pam Golding Rentals',
        agencyCommissionPercent: commPercent,
        agencyVatApplicable: true,
        monthlyGrossRentZAR: activeInitialRent,
        monthlyLeviesZAR: isHouse ? 0 : (flip.monthlyLeviesZAR || 0),
        monthlyRatesTaxesZAR: flip.monthlyRatesTaxesZAR || 0,
        monthlyAgentFeeZAR: agentFee,
        monthlyMaintenanceReserveZAR: 500,
        maintenanceHistory: [],
        status: reconcilePropertyStatus(leases),
        section13SexEligible: isSec13Sex ? true : undefined,
        // Store gross 5% annual allowance; rentals.ts multiplies by active entity tax rate
        section13sexAnnualShieldZAR: isSec13Sex
          ? Math.round(totalCostBasis * SA_SECTION_13SEX_BUILDING_BASE_RATIO * SA_SECTION_13SEX_ANNUAL_RATE)
          : undefined,
        cocChecklist: flip.cocChecklist ? { ...flip.cocChecklist } : undefined,
        driveVault: flip.driveVault ? { ...flip.driveVault } : undefined,
        zoningProfile: flip.zoningProfile ? structuredClone(flip.zoningProfile) : undefined,
        convertedFromFlipId: flip.id,
        isBrrrrProperty: true,
        totalEquityExtractedZAR: 0,
        refinanceHistory: [],
      };

      nextRentals = [targetRental, ...get().rentals];
    } else {
      // Case B: Subsequent Graduation — merge newly completed units into existing RentalProperty
      const appendedLeases = buildGraduatedLeases({
        startUnitIndex: alreadyGraduated,
        unitsCount: unitsGraduating,
        isMultiUnit: true,
        initialRent,
        leaseStartDate,
        leaseEndDate,
        hasInitialTenant,
        tenantName: params.tenantName,
        tenantPhone: params.tenantPhone,
        tenantEmail: params.tenantEmail,
        depositHeldZAR: params.depositHeldZAR,
        timestamp: nowTs,
      });

      const mergedLeases = [...(existingRental.leases || []), ...appendedLeases];
      const updatedGrossRent = mergedLeases
        .filter((l) => l.status !== 'Vacant')
        .reduce((sum, l) => sum + (l.monthlyRentZAR || 0), 0);
      const effectiveMgmtType = params.managementType || existingRental.managementType || 'Agency';
      const effectiveCommPercent =
        params.agencyCommissionPercent ?? existingRental.agencyCommissionPercent ?? 8.0;
      const effectiveAgencyName = params.agencyName || existingRental.agencyName;
      const updatedAgentFee =
        effectiveMgmtType !== 'Self-Managed' && updatedGrossRent > 0
          ? calculateAgencyCommission(
              updatedGrossRent,
              effectiveCommPercent,
              existingRental.agencyVatApplicable !== false,
              effectiveAgencyName
            ).monthlyAgentFeeZAR
          : 0;

      const isSec13Sex = newTotalGraduated >= SA_SECTION_13SEX_MIN_UNITS || Boolean(existingRental.section13SexEligible);
      const sec13Shield = isSec13Sex
        ? existingRental.section13sexAnnualShieldZAR ||
          Math.round(totalCostBasis * SA_SECTION_13SEX_BUILDING_BASE_RATIO * SA_SECTION_13SEX_ANNUAL_RATE)
        : existingRental.section13sexAnnualShieldZAR;

      targetRental = {
        ...existingRental,
        investmentNodeId:
          existingRental.investmentNodeId ??
          flip.investmentNodeId ??
          resolveStrictInvestmentNodeId(flip.city, flip.province),
        numberOfUnits: newTotalGraduated,
        leases: mergedLeases,
        utilityType: existingRental.utilityType || 'prepaid_submeter',
        monthlyGrossRentZAR: updatedGrossRent,
        monthlyAgentFeeZAR: updatedAgentFee,
        marketValueZAR:
          params.marketValuationZAR || flip.targetExitPriceZAR || existingRental.marketValueZAR,
        purchasePriceZAR: totalCostBasis,
        totalCapitalDeployedZAR: totalCostBasis,
        status: reconcilePropertyStatus(mergedLeases),
        section13SexEligible: isSec13Sex ? true : existingRental.section13SexEligible,
        section13sexAnnualShieldZAR: sec13Shield,
        cocChecklist: flip.cocChecklist ? { ...flip.cocChecklist } : existingRental.cocChecklist,
        driveVault: flip.driveVault ? { ...flip.driveVault } : existingRental.driveVault,
        zoningProfile: flip.zoningProfile
          ? structuredClone(flip.zoningProfile)
          : existingRental.zoningProfile,
      };

      nextRentals = get().rentals.map((r) =>
        r.id === existingRental.id ? targetRental : r
      );
    }

    const updatedFlips = get().flips.map((f) => {
      if (f.id !== flip.id) return f;
      if (!isFinalPhase) {
        return {
          ...f,
          graduatedUnitsCount: newTotalGraduated,
          linkedRentalPropertyId: targetRental.id,
        };
      }
      return {
        ...f,
        status: 'Completed' as const,
        currentPhase: 'Sold / Awaiting Transfer' as const,
        exitStrategy: 'BRRRR' as const,
        exitNotes:
          params.notes ||
          (existingRental
            ? 'Converted to Rental (Phased BRRRR Lifecycle Completed)'
            : 'Converted to Rental (BRRRR Lifecycle)'),
        convertedToRentalId: targetRental.id,
        linkedRentalPropertyId: targetRental.id,
        graduatedUnitsCount: newTotalGraduated,
        actualSalePriceZAR: undefined,
        netCashProceedsZAR: 0,
        soldDate: todayStr,
      };
    });

    const updatedFunding = isFinalPhase
      ? get().funding.map((fnd) => {
          if (fnd.linkedDealId === flip.id || (flip.linkedFundingIds || []).includes(fnd.id)) {
            return {
              ...fnd,
              linkedDealId: targetRental.id,
              linkedDealName: targetRental.title,
            };
          }
          return fnd;
        })
      : get().funding;

    let updatedTasks = isFinalPhase
      ? cleanupCompletedFlipAutoTasks(get().tasks, flip.id)
      : get().tasks;
    if (targetRental.agmDate) {
      updatedTasks = syncAgmReminderTask(
        updatedTasks,
        'rental',
        targetRental.id,
        targetRental.title,
        targetRental.agmDate
      );
    }
    updatedTasks = syncLeaseExpiryTasks(
      updatedTasks,
      targetRental.id,
      targetRental.title,
      targetRental.leases
    );

    set({
      rentals: nextRentals,
      flips: updatedFlips,
      funding: updatedFunding,
      tasks: updatedTasks,
    });

    return targetRental;
  },

  syncFlipReminders: (flipId) => {
    const flip = get().flips.find((f) => f.id === flipId);
    if (!flip || flip.status === 'Completed') return 0;

    const currentTasks = get().tasks;
    const prevIds = new Set(currentTasks.map((t) => t.id));
    const hasLegacyEviction = currentTasks.some(
      (t) => t.linkedEntity?.id === flip.id && t.id.endsWith('-eviction')
    );
    const nextTasks = syncFlipTasks(currentTasks, flip);
    const addedCount = nextTasks.filter((t) => {
      if (prevIds.has(t.id)) return false;
      if (t.id === `task-flip-eviction-${flip.id}` && hasLegacyEviction) return false;
      return true;
    }).length;

    if (addedCount > 0) {
      set({ tasks: nextTasks });
    }
    return addedCount;
  },
});
