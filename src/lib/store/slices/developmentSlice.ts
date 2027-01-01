import { StateCreator } from 'zustand';
import {
  DevelopmentProject,
  DevelopmentUnit,
  BOQItem,
  RentalProperty,
  Lease,
  TaskItem,
  DevelopmentApprovalStatus,
} from '@/types';
import { RootStoreState, DevelopmentSlice } from '../types';
import { INITIAL_DEVELOPMENTS } from '../initialData';
import {
  SA_SECTION_13SEX_ANNUAL_RATE,
  SA_SECTION_13SEX_BUILDING_BASE_RATIO,
  SA_SECTION_13SEX_MIN_UNITS,
  SA_VAT_MULTIPLIER,
} from '@/lib/calculations/sarsTax';
import {
  syncDevelopmentApprovalTasks,
  cleanupCompletedDevelopmentAutoTasks,
  cleanupCompletedOpportunityAuctionTasks,
  cleanupSettledFundingAutoTasks,
  syncLeaseExpiryTasks,
} from '../utils/taskSync';
import {
  calculateMonthlyBondRepayment,
  buildDefaultSoftCostsFromAllowance,
} from '@/lib/calculations/propertyMetrics';
import { calculateZoningEnvelope } from '@/lib/calculations/zoning';
import {
  calculateDevelopmentFinancials,
  calculateProRataUnitCostBases,
} from '@/lib/calculations/developments';
import { isEvictionActive } from '@/lib/calculations/occupantRisk';
import { getEffectiveBoqItemCostZAR } from '@/lib/calculations/flips';
import { isFundingLinkedToDevelopment } from '@/lib/calculations/entityLinks';
import { isActiveSeniorDevFacility } from '@/lib/calculations/fundingBalances';
import { trackPrivacySafeEvent } from '@/lib/analytics/posthogClient';
import { cloneDealOverride, omitDealOverride } from '@/lib/proposalCopy';
import { resolveStrictInvestmentNodeId } from '@/lib/constants/investmentNodes';

function mintStatementToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `stmt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const createDevelopmentSlice: StateCreator<
  RootStoreState,
  [['zustand/persist', unknown]],
  [],
  DevelopmentSlice
> = (set, get) => ({
  developments: INITIAL_DEVELOPMENTS,

  addDevelopment: (dev) =>
    set((state) => {
      trackPrivacySafeEvent('development_created', {
        development_type: dev.developmentType,
        units_count: dev.units?.length ?? 0,
        is_vat_registered: dev.isVatRegisteredDeveloper,
      });
      const updatedTasks =
        dev.currentPhase === 'Completed'
          ? state.tasks
          : syncDevelopmentApprovalTasks(state.tasks, dev.id, dev.title, dev.approvals);
      return {
        developments: [dev, ...state.developments],
        tasks: updatedTasks,
      };
    }),

  updateDevelopment: (id, updates) =>
    set((state) => {
      const prevDev = state.developments.find((d) => d.id === id);
      const updatedDevelopments = state.developments.map((d) =>
        d.id === id ? { ...d, ...updates } : d
      );
      const target = updatedDevelopments.find((d) => d.id === id);
      let tasks = !target
        ? state.tasks
        : target.currentPhase === 'Completed'
        ? cleanupCompletedDevelopmentAutoTasks(state.tasks, id)
        : syncDevelopmentApprovalTasks(
            state.tasks,
            id,
            target.title,
            target.approvals,
            prevDev?.approvals
          );

      let updatedFunding = state.funding;
      if (
        target &&
        (updates.developmentFacilityRepaidZAR !== undefined ||
          updates.developmentFacilityLimitZAR !== undefined ||
          updates.developmentFacilityDrawnZAR !== undefined)
      ) {
        updatedFunding = state.funding.map((f) => {
          const isTargetFacility = target.linkedFundingSourceId
            ? f.id === target.linkedFundingSourceId
            : f.linkedDealId === target.id;
          if (isTargetFacility) {
            const nextRepaid =
              updates.developmentFacilityRepaidZAR !== undefined
                ? updates.developmentFacilityRepaidZAR
                : f.totalRepaidZAR;
            const nextLimit =
              updates.developmentFacilityLimitZAR !== undefined && updates.developmentFacilityLimitZAR > 0
                ? updates.developmentFacilityLimitZAR
                : f.capitalAmountZAR;
            const nextDrawn =
              updates.developmentFacilityDrawnZAR !== undefined
                ? updates.developmentFacilityDrawnZAR
                : f.drawnAmountZAR ?? target.developmentFacilityDrawnZAR;
            const settlementBasis =
              nextDrawn !== undefined && nextDrawn > 0 ? nextDrawn : nextLimit;
            const isSettled = settlementBasis > 0 && nextRepaid >= settlementBasis;
            if (isSettled) {
              tasks = cleanupSettledFundingAutoTasks(tasks, f.id);
            }
            return {
              ...f,
              capitalAmountZAR: nextLimit,
              drawnAmountZAR: nextDrawn,
              totalRepaidZAR: nextRepaid,
              status: isSettled
                ? ('Settled' as const)
                : f.status === 'Settled'
                  ? ('Active' as const)
                  : f.status,
            };
          }
          return f;
        });
      }

      return {
        developments: updatedDevelopments,
        tasks,
        funding: updatedFunding,
      };
    }),

  deleteDevelopment: (id) =>
    set((state) => ({
      developments: state.developments.filter((d) => d.id !== id),
      tasks: state.tasks.filter((t) => t.linkedEntity?.id !== id),
      funding: state.funding.map((f) =>
        f.linkedDealId === id
          ? { ...f, linkedDealId: undefined, linkedDealName: undefined }
          : f
      ),
      proposalOverridesByDealId: omitDealOverride(state.proposalOverridesByDealId, id),
    })),

  sellDevelopmentUnit: (devId, unitId, buyerName, salePriceZAR, conveyancerRef) =>
    set((state) => {
      const dev = state.developments.find((d) => d.id === devId);
      if (!dev) return state;

      const unit = (dev.units || []).find((u) => u.id === unitId);
      if (!unit) return state;

      const trimmedBuyer = buyerName?.trim();
      const trimmedRef = conveyancerRef?.trim();

      // Idempotent metadata-only update when unit is already sold & transferred
      if (unit.status === 'Sold & Transferred') {
        const nextBuyerName = trimmedBuyer || unit.buyerName;
        const nextConveyancerRef = trimmedRef ?? unit.conveyancerRef;
        if (nextBuyerName === unit.buyerName && nextConveyancerRef === unit.conveyancerRef) {
          return state;
        }
        return {
          developments: state.developments.map((d) =>
            d.id === devId
              ? {
                  ...d,
                  units: (d.units || []).map((u) =>
                    u.id === unitId
                      ? {
                          ...u,
                          buyerName: nextBuyerName,
                          conveyancerRef: nextConveyancerRef,
                        }
                      : u
                  ),
                }
              : d
          ),
        };
      }

      const effectivePrice =
        typeof salePriceZAR === 'number' && salePriceZAR > 0
          ? salePriceZAR
          : unit.listPriceVatInclZAR || 0;

      // Net proceeds: output VAT stripped if VAT registered developer (15% standard rate)
      const netProceeds = dev.isVatRegisteredDeveloper
        ? Math.round(effectivePrice / SA_VAT_MULTIPLIER)
        : effectivePrice;

      const drawnDebt = dev.developmentFacilityDrawnZAR || 0;
      const repaidDebt = dev.developmentFacilityRepaidZAR || 0;
      const outstandingDebt = Math.max(0, drawnDebt - repaidDebt);

      const debtPayment = Math.min(netProceeds, outstandingDebt);
      const surplusCash = netProceeds - debtPayment;
      const newRepaidDebt = repaidDebt + debtPayment;

      const updatedUnits: DevelopmentUnit[] = (dev.units || []).map((u) =>
        u.id === unitId
          ? {
              ...u,
              status: 'Sold & Transferred' as const,
              buyerName: trimmedBuyer || u.buyerName || 'Private Buyer',
              conveyancerRef: trimmedRef || u.conveyancerRef,
              soldDate: new Date().toISOString().split('T')[0],
              listPriceVatInclZAR: effectivePrice,
            }
          : u
      );

      // Check whether this sale settles the final for-sale unit while retained units are already graduated onto a RentalProperty
      const hasRemainingUnsoldForSaleUnits = updatedUnits.some(
        (u) => u.status !== 'Retained for Rental' && u.status !== 'Sold & Transferred'
      );
      const hasGraduatedRetainedUnit = updatedUnits.some((u) => Boolean(u.graduatedRentalId));
      const graduatedRental = hasGraduatedRetainedUnit
        ? state.rentals.find((r) => r.convertedFromDevelopmentId === dev.id && r.status !== 'Sold')
        : undefined;

      // Update linked funding source if exists
      let nextTasks = state.tasks;
      const updatedFunding = state.funding.map((f) => {
        const isTargetFacility = dev.linkedFundingSourceId
          ? f.id === dev.linkedFundingSourceId
          : isFundingLinkedToDevelopment(f, dev);
        if (isTargetFacility && (f.id === dev.linkedFundingSourceId || isActiveSeniorDevFacility(f))) {
          const updatedRepaid = (f.totalRepaidZAR || 0) + debtPayment;
          const nextDrawn =
            drawnDebt > 0 ? drawnDebt : (f.drawnAmountZAR ?? f.capitalAmountZAR ?? 0);
          const isSettled = nextDrawn > 0 && updatedRepaid >= nextDrawn;
          if (isSettled) {
            nextTasks = cleanupSettledFundingAutoTasks(nextTasks, f.id);
          }
          const shouldTransitionToBankBond =
            !isSettled &&
            !hasRemainingUnsoldForSaleUnits &&
            hasGraduatedRetainedUnit &&
            Boolean(graduatedRental);
          return {
            ...f,
            drawnAmountZAR: drawnDebt > 0 ? drawnDebt : f.drawnAmountZAR,
            totalRepaidZAR: updatedRepaid,
            status: isSettled ? ('Settled' as const) : f.status,
            ...(shouldTransitionToBankBond && graduatedRental
              ? {
                  fundingType: 'Bank Bond' as const,
                  linkedDealId: graduatedRental.id,
                  linkedDealName: graduatedRental.title,
                }
              : {}),
          };
        }
        return f;
      });

      trackPrivacySafeEvent('development_unit_sold', {
        development_type: dev.developmentType,
        debt_repaid_boolean: debtPayment > 0,
      });

      return {
        developments: state.developments.map((d) =>
          d.id === devId
            ? {
                ...d,
                developmentFacilityRepaidZAR: newRepaidDebt,
                units: updatedUnits,
              }
            : d
        ),
        funding: updatedFunding,
        tasks: nextTasks,
        liquidCapitalReserve: state.liquidCapitalReserve + surplusCash,
      };
    }),

  updateDevelopmentUnit: (devId, unitId, updates) =>
    set((state) => {
      const dev = state.developments.find((d) => d.id === devId);
      if (!dev) return state;
      const hasUnit = (dev.units || []).some((u) => u.id === unitId);
      if (!hasUnit) return state;

      return {
        developments: state.developments.map((d) =>
          d.id === devId
            ? {
                ...d,
                units: (d.units || []).map((u) =>
                  u.id === unitId ? { ...u, ...updates } : u
                ),
              }
            : d
        ),
      };
    }),

  graduateRetainedUnitsToRental: (devId) => {
    const dev = get().developments.find((d) => d.id === devId);
    if (!dev) throw new Error(`Development with id ${devId} not found`);

    const retainedUnits = (dev.units || []).filter(
      (u) => u.status === 'Retained for Rental' && !u.graduatedRentalId
    );
    if (retainedUnits.length === 0) {
      throw new Error(`No ungraduated retained units found in development ${dev.title}`);
    }

    const today = new Date().toISOString().split('T')[0];
    const oneYearLater = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const newRentalId = `rental-dev-${dev.id}-${Date.now()}`;

    const financials = calculateDevelopmentFinancials(dev);
    const priorGraduatedBondsZAR = get()
      .rentals.filter((r) => r.convertedFromDevelopmentId === dev.id)
      .reduce((sum, r) => sum + Math.max(0, r.outstandingBondBalanceZAR || 0), 0);
    const residualDebtForRental = Math.max(
      0,
      financials.remainingDebtOnRetainedUnitsZAR - priorGraduatedBondsZAR
    );
    const hasRemainingUnsoldForSaleUnits = (dev.units || []).some(
      (u) => u.status !== 'Retained for Rental' && u.status !== 'Sold & Transferred'
    );

    const linkedFunding = get().funding.find(
      (f) => f.id === dev.linkedFundingSourceId || f.linkedDealId === dev.id
    );
    const bondInterestRatePercent =
      linkedFunding?.returnRatePercent && linkedFunding.returnRatePercent > 0
        ? linkedFunding.returnRatePercent
        : (get().investorProfile?.defaultPrimeRatePercent ?? 11.75);
    const loanTermYears = 15;
    const taxEntityTypeOverride: RentalProperty['taxEntityTypeOverride'] =
      dev.taxEntityType === 'Individual' || dev.taxEntityType === 'Trust'
        ? 'Individual (45%)'
        : 'Company (27%)';

    const totalCostBasis = retainedUnits.reduce((sum, u) => sum + (u.allocatedCostBasisZAR || 0), 0);
    const totalMarketValuation = retainedUnits.reduce(
      (sum, u) => sum + (u.listPriceVatInclZAR || (u.allocatedCostBasisZAR || 0) * 1.25),
      0
    );
    const totalGrossRent = retainedUnits.reduce((sum, u) => sum + (u.estimatedMonthlyRentZAR || 0), 0);
    const totalFloorArea = retainedUnits.reduce((sum, u) => sum + (u.floorAreaSqm || 0), 0);
    const isSection13Sex = retainedUnits.length >= SA_SECTION_13SEX_MIN_UNITS;
    // Gross 5% annual deduction (rentals.ts applies entity taxRate to section13sexAnnualShieldZAR)
    const section13sexAnnualAllowance = isSection13Sex
      ? Math.round(totalCostBasis * SA_SECTION_13SEX_BUILDING_BASE_RATIO * SA_SECTION_13SEX_ANNUAL_RATE)
      : undefined;

    const leases: Lease[] = retainedUnits.map((u, idx) => {
      const rawUnitNum = (u.unitNumber || '').trim();
      const unitName = !rawUnitNum
        ? `Unit ${idx + 1}`
        : /^unit\b/i.test(rawUnitNum)
          ? rawUnitNum
          : `Unit ${rawUnitNum}`;
      return {
        id: `lease-${newRentalId}-${u.id || idx + 1}`,
        statementToken: mintStatementToken(),
        unitName,
        tenantName: 'Tenant Pending Placement',
        tenantPhone: '+27 —',
        tenantEmail: '',
        leaseStartDate: today,
        leaseEndDate: oneYearLater,
        monthlyRentZAR: u.estimatedMonthlyRentZAR || 0,
        depositHeldZAR:
          u.depositHeldZAR && u.depositHeldZAR > 0
            ? u.depositHeldZAR
            : (u.estimatedMonthlyRentZAR || 0) * 2,
        annualEscalationPercent: 7.0,
        status: 'Vacant' as const,
        roomType: u.configuration,
      };
    });

    const newRental: RentalProperty = {
      id: newRentalId,
      title: `${dev.title} (Retained Rental)`,
      address: dev.address,
      city: dev.city,
      province: dev.province,
      investmentNodeId: dev.investmentNodeId ?? resolveStrictInvestmentNodeId(dev.city, dev.province),
      propertyType:
        dev.developmentType === 'Sectional Title Apartments'
          ? 'Sectional Title Apartment'
          : 'Freehold House',
      numberOfUnits: retainedUnits.length,
      floorAreaSqm: totalFloorArea,
      marketValueZAR: totalMarketValuation,
      purchasePriceZAR: totalCostBasis > 0 ? totalCostBasis : totalMarketValuation,
      purchaseDate: today,
      outstandingBondBalanceZAR: residualDebtForRental,
      bondInterestRatePercent,
      loanTermYears,
      monthlyBondPaymentZAR:
        residualDebtForRental > 0
          ? calculateMonthlyBondRepayment(residualDebtForRental, bondInterestRatePercent, loanTermYears)
          : 0,
      leases,
      utilityType: 'prepaid_submeter',
      managementType: 'Agency',
      agencyCommissionPercent: 8.0,
      agencyVatApplicable: true,
      monthlyGrossRentZAR: 0,
      monthlyLeviesZAR: 0,
      monthlyRatesTaxesZAR: Math.round(totalGrossRent * 0.06),
      monthlyAgentFeeZAR: 0,
      monthlyMaintenanceReserveZAR: Math.max(500, retainedUnits.length * 250),
      maintenanceHistory: [],
      status: 'Vacant',
      taxEntityTypeOverride,
      section13sexAnnualShieldZAR: section13sexAnnualAllowance,
      notes: `Graduated from Development: ${dev.title}. ${retainedUnits.length} units retained under Hybrid Split-Exit strategy.${
        isSection13Sex ? ' Qualified for SARS Section 13sex 55% tax write-off (>= 5 residential units).' : ''
      }`,
      convertedFromDevelopmentId: dev.id,
      section13SexEligible: isSection13Sex,
      zoningProfile: dev.zoningProfile ? structuredClone(dev.zoningProfile) : undefined,
    };

    const updatedDevelopments = get().developments.map((d) =>
      d.id === devId
        ? {
            ...d,
            units: (d.units || []).map((u) =>
              retainedUnits.some((ru) => ru.id === u.id)
                ? { ...u, graduatedRentalId: newRentalId }
                : u
            ),
          }
        : d
    );

    // Preserve FundingSource.linkedDealId on the development while unsold for-sale units still remain to settle the facility.
    // Once all for-sale units are settled and residual debt carries onto the RentalProperty bond, mark the facility as 'Bank Bond'
    // so portfolioSummarySelector never deducts the same residual debt in both totalBondLiabilities and totalPrivateFundingLiability.
    const updatedFunding = hasRemainingUnsoldForSaleUnits
      ? get().funding
      : get().funding.map((f) => {
          if (f.id === dev.linkedFundingSourceId || f.linkedDealId === dev.id) {
            return {
              ...f,
              linkedDealId: newRental.id,
              linkedDealName: newRental.title,
              ...(residualDebtForRental > 0 ? { fundingType: 'Bank Bond' as const } : {}),
            };
          }
          return f;
        });

    const updatedTasks = syncLeaseExpiryTasks(
      get().tasks,
      newRental.id,
      newRental.title,
      newRental.leases
    );

    set({
      rentals: [newRental, ...get().rentals],
      developments: updatedDevelopments,
      funding: updatedFunding,
      tasks: updatedTasks,
    });

    trackPrivacySafeEvent('development_units_graduated_to_rental', {
      retained_units_count: retainedUnits.length,
      section_13sex_eligible: isSection13Sex,
    });

    return newRental;
  },

  promoteOpportunityToDevelopment: (oppId) => {
    const opp = get().opportunities.find((o) => o.id === oppId);
    if (!opp) return '';

    const unitCount = opp.numberOfUnits && opp.numberOfUnits >= 1 ? Math.round(opp.numberOfUnits) : 4;
    const totalArea =
      opp.floorAreaSqm && opp.floorAreaSqm > 0
        ? opp.floorAreaSqm
        : opp.numberOfUnits === 1
        ? 65
        : 320;
    const unitArea = Math.round(totalArea / unitCount);
    const landPrice = opp.purchasePrice;
    const buildCostPerSqm =
      opp.hardCostPerSqmZAR && opp.hardCostPerSqmZAR > 0
        ? opp.hardCostPerSqmZAR
        : opp.floorAreaSqm && opp.estimatedRehabCost
        ? Math.round(opp.estimatedRehabCost / opp.floorAreaSqm)
        : 9800;
    const hardBuildCostZAR = totalArea * buildCostPerSqm;
    const softCosts =
      opp.useCustomSoftCosts && opp.softCosts
        ? { ...opp.softCosts }
        : buildDefaultSoftCostsFromAllowance(
            hardBuildCostZAR,
            opp.softCostAllowancePercent ?? 15
          );
    const estimatedUnitListPrice = Math.round(
      (opp.targetExitPrice || landPrice * 1.5) / unitCount
    );
    const estimatedUnitRent = Math.round(
      (opp.monthlyRentalEstimate || 36000) / unitCount
    );

    const exitMode = opp.developmentExitMode ?? 'Build-to-Sell';
    const retainedUnitsCount =
      exitMode === 'Build-to-Rent Hold'
        ? unitCount
        : exitMode === 'Split-Exit Hybrid'
        ? Math.min(unitCount, Math.max(0, Math.round(opp.unitsRetainedCount ?? Math.floor(unitCount / 2))))
        : 0;
    const soldUnitsCount = Math.max(0, unitCount - retainedUnitsCount);

    const hasEviction = opp.occupantRisk ? isEvictionActive(opp.occupantRisk) : false;
    const legalEvictionCost = hasEviction ? Math.max(0, opp.occupantRisk!.budgetedLegalEvictionCostZAR || 0) : 0;
    const baseAcqCosts = opp.costs ? opp.costs.totalAcquisitionCost - landPrice : 75000;
    const acquisitionCostsZAR = baseAcqCosts + (opp.auctioneerCommissionZAR || 0) + legalEvictionCost;

    const newDevId = `dev-${Date.now()}`;
    const baseUnits: DevelopmentUnit[] = Array.from({ length: unitCount }, (_, idx) => ({
      id: `dev-unit-${Date.now()}-${idx + 1}`,
      unitNumber: `${idx + 1}`,
      configuration: '2 Bed 1 Bath',
      floorAreaSqm: unitArea,
      allocatedCostBasisZAR: 0,
      listPriceVatInclZAR: estimatedUnitListPrice,
      estimatedMonthlyRentZAR: estimatedUnitRent,
      status: idx < soldUnitsCount ? 'Available' : 'Retained for Rental',
    }));

    const preApprovalMonths = opp.preApprovalMonths ?? 4;
    const constructionMonths = opp.constructionMonths ?? (opp.holdingPeriodMonths || 8);
    const baseRatesAndLevies = (opp.monthlyLevies || 0) + (opp.monthlyRatesTaxes || 0);
    const preApprovalBurn = opp.monthlyPreApprovalBurnZAR ?? baseRatesAndLevies;
    const constructionBurn = opp.monthlyConstructionBurnZAR ?? (baseRatesAndLevies + 8000);
    const seniorLtcFraction = (opp.seniorDebtLtcPercent ?? 65) / 100;

    const existingLinkedFunding = get().funding.find((f) => f.linkedDealId === opp.id);
    const newDevTitle = opp.title.includes('(Development)') ? opp.title : `${opp.title} (Development)`;

    const zoningProfile = opp.zoningProfile ? structuredClone(opp.zoningProfile) : undefined;
    let splumaStatus: DevelopmentApprovalStatus = 'Not Started';
    let splumaNotes: string | undefined = undefined;
    if (zoningProfile) {
      const zoningResult = calculateZoningEnvelope(zoningProfile, totalArea, unitCount);
      if (!zoningResult.isSplumaRezoningTriggered) {
        splumaStatus = 'N/A';
        splumaNotes = 'As-of-Right municipal zoning rights confirmed. No SPLUMA Section 42 rezoning tribunal required.';
      }
    }

    const baseDevDraft: DevelopmentProject = {
      id: newDevId,
      title: newDevTitle,
      address: opp.address,
      city: opp.city,
      province: opp.province,
      investmentNodeId: opp.investmentNodeId ?? resolveStrictInvestmentNodeId(opp.city, opp.province),
      developmentType: opp.developmentType ?? 'Subdivision & Cluster',
      isVatRegisteredDeveloper: opp.isVatRegisteredDeveloper ?? true,
      taxEntityType: 'Company (27%)',
      currentPhase: 'Feasibility',
      preApprovalMonths,
      constructionMonths,
      sellDownMonths: 3,
      landPurchasePriceZAR: landPrice,
      acquisitionCostsZAR,
      sec118ArrearsZAR: opp.municipalArrearsZAR || 0,
      softCosts,
      totalBuildableAreaSqm: totalArea,
      budgetedHardCostPerSqmZAR: buildCostPerSqm,
      contingencyPercent: opp.contingencyPercent ?? 7.5,
      boqItems: [],
      monthlyPreApprovalHoldingBurnZAR: preApprovalBurn,
      monthlyConstructionHoldingBurnZAR: constructionBurn,
      developmentFacilityLimitZAR: 0,
      developmentFacilityDrawnZAR: 0,
      developmentFacilityRepaidZAR: 0,
      preSalesHurdlePercent: opp.preSalesHurdlePercent ?? (get().investorProfile?.defaultPreSalesHurdlePercent ?? 40),
      linkedFundingSourceId: existingLinkedFunding?.id,
      zoningProfile,
      occupantRisk: opp.occupantRisk ? { ...opp.occupantRisk } : undefined,
      driveVault: opp.driveVault ? { ...opp.driveVault } : undefined,
      notes: opp.notes,
      approvals: {
        splumaRezoningSubdivision: {
          status: splumaStatus,
          notes: splumaNotes,
        },
        sgDiagramApproval: { status: 'Not Started' },
        municipalBuildingPlans: { status: 'Not Started' },
        nhbrcEnrolment: { status: 'Not Started' },
        sectionalTitleRegister: { status: 'Not Started' },
        occupancyCertificate: { status: 'Not Started' },
      },
      units: baseUnits,
      commentsLedger: Array.isArray(opp.commentsLedger)
        ? opp.commentsLedger.map((comment, idx) => ({
            ...structuredClone(comment),
            id: `dev-comment-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
          }))
        : [],
    };

    const fullTdc = calculateDevelopmentFinancials(baseDevDraft).tdcZAR;
    const allocatedBasisMap = calculateProRataUnitCostBases(baseUnits, fullTdc);
    const units: DevelopmentUnit[] = baseUnits.map((u) => ({
      ...u,
      allocatedCostBasisZAR: allocatedBasisMap.get(u.id) ?? Math.round(fullTdc / unitCount),
    }));
    const newDev: DevelopmentProject = {
      ...baseDevDraft,
      developmentFacilityLimitZAR: Math.round(fullTdc * seniorLtcFraction),
      units,
    };

    const onboardingTask: TaskItem = {
      id: `task-${Date.now()}-dev-conveyance`,
      title: `Instruct conveyancer & town planner for ${newDev.title}`,
      description:
        splumaStatus === 'N/A'
          ? `Promoted from Deal Analyzer. As-of-Right development (no SPLUMA rezoning required). Begin building plan submissions. Land purchase price: R ${landPrice.toLocaleString('en-ZA')}`
          : `Promoted from Deal Analyzer. Begin SPLUMA rezoning and title deed search. Land purchase price: R ${landPrice.toLocaleString('en-ZA')}`,
      dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      priority: 'Urgent',
      status: 'Pending',
      linkedEntity: {
        type: 'development',
        id: newDev.id,
        name: newDev.title,
      },
      createdAt: new Date().toISOString().split('T')[0],
    };

    set((state) => ({
      developments: [newDev, ...state.developments],
      opportunities: state.opportunities.map((o) =>
        o.id === oppId ? { ...o, status: 'Promoted to Development' as any } : o
      ),
      funding: state.funding.map((f) =>
        f.linkedDealId === oppId
          ? {
              ...f,
              linkedDealId: newDev.id,
              linkedDealName: newDev.title,
            }
          : f
      ),
      tasks: [onboardingTask, ...cleanupCompletedOpportunityAuctionTasks(state.tasks, oppId)],
      proposalOverridesByDealId: cloneDealOverride(
        state.proposalOverridesByDealId,
        oppId,
        newDev.id
      ),
    }));

    trackPrivacySafeEvent('development_promoted_from_analyzer', {
      development_type: newDev.developmentType,
      units_count: unitCount,
      exit_mode: exitMode,
    });

    return newDev.id;
  },

  addDevelopmentBOQItem: (devId, item) =>
    set((state) => ({
      developments: state.developments.map((d) => {
        if (d.id !== devId) return d;
        const candidate: BOQItem = {
          ...item,
          id: `boq-${Date.now()}`,
          varianceZAR: 0,
        };
        const newItem: BOQItem = {
          ...candidate,
          varianceZAR: getEffectiveBoqItemCostZAR(candidate) - (candidate.baselineTotalZAR || 0),
        };
        return {
          ...d,
          boqItems: [...(d.boqItems || []), newItem],
        };
      }),
    })),

  updateDevelopmentBOQItem: (devId, boqId, updates) =>
    set((state) => ({
      developments: state.developments.map((d) => {
        if (d.id !== devId) return d;
        return {
          ...d,
          boqItems: (d.boqItems || []).map((item) => {
            if (item.id !== boqId) return item;
            const updated = { ...item, ...updates };
            updated.varianceZAR =
              getEffectiveBoqItemCostZAR(updated) - (updated.baselineTotalZAR || 0);
            return updated;
          }),
        };
      }),
    })),

  deleteDevelopmentBOQItem: (devId, boqId) =>
    set((state) => ({
      developments: state.developments.map((d) => {
        if (d.id !== devId) return d;
        return {
          ...d,
          boqItems: (d.boqItems || []).filter((item) => item.id !== boqId),
        };
      }),
    })),

  syncDevelopmentReminders: (devId) => {
    const dev = get().developments.find((d) => d.id === devId);
    if (!dev || dev.currentPhase === 'Completed') return 0;

    const currentTasks = get().tasks;
    const prevIds = new Set(currentTasks.map((t) => t.id));
    const nextTasks = syncDevelopmentApprovalTasks(
      currentTasks,
      dev.id,
      dev.title,
      dev.approvals
    );
    const addedCount = nextTasks.filter((t) => !prevIds.has(t.id)).length;

    if (addedCount > 0) {
      set({ tasks: nextTasks });
    }
    return addedCount;
  },
});
