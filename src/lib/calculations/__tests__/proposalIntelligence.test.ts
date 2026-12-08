import { describe, it, expect } from 'vitest';
import {
  recommendOptimalFundingStructure,
  calculateCapitalStackSplit,
  calculateProposalStressScenarios,
  synthesizeStrengthsAndMitigants,
  compareFundingStructures,
} from '@/lib/calculations/proposalIntelligence';
import { ReturnTermType } from '@/types';
import { INITIAL_DEVELOPMENTS } from '@/lib/store/initialData';
import { calculateDevelopmentFinancials } from '@/lib/calculations/developments';
import { calculateBondRegistrationFee } from '@/lib/calculations/sarsTax';

const CANONICAL_RETURN_TYPES: ReturnTermType[] = [
  'Fixed Interest',
  'Monthly Coupon',
  'Bullet Repayment',
  'Equity Profit Split',
];

describe('proposalIntelligence — Guardrail #3 (Canonical ReturnTermType & Exit Friction Parity)', () => {
  it('Guardrail #3: recommendOptimalFundingStructure strictly outputs canonical ReturnTermType strings across all strategies and presets', () => {
    const strategies = ['Flip', 'Rental', 'BRRRR'] as const;

    for (const strategy of strategies) {
      const rec = recommendOptimalFundingStructure({
        strategy,
        totalProjectCostZAR: 1_500_000,
        targetExitPriceZAR: 2_100_000,
        projectedNetProfitZAR: 350_000,
        holdingDurationMonths: 6,
        monthlyRentZAR: strategy === 'Rental' ? 18_000 : 0,
        monthlyBurnRateZAR: 6_000,
        seniorDebtZAR: 0,
        isEviction: false,
      });

      expect(CANONICAL_RETURN_TYPES).toContain(rec.recommended.returnStructure);
      expect(rec.presets.length).toBeGreaterThanOrEqual(3);
      for (const preset of rec.presets) {
        expect(CANONICAL_RETURN_TYPES).toContain(preset.returnStructure);
      }
    }
  });

  it('Guardrail #3: calculateProposalStressScenarios computes exact Principal Break-Even Exit Price accounting for exit commission rate and exitLegalCostZAR', () => {
    const capitalRequestedZAR = 1_000_000;
    const seniorDebtZAR = 200_000;
    const exitLegalCostZAR = 5_200; // bond cancellation fee
    const exitCommissionPercent = 5.75;
    const lenderReturnZAR = 75_000;

    const stress = calculateProposalStressScenarios({
      targetExitPriceZAR: 1_850_000,
      totalProjectCostZAR: 1_450_000,
      capitalRequestedZAR,
      lenderReturnZAR,
      exitCommissionPercent,
      exitLegalCostZAR,
      monthlyBurnRateZAR: 9_500,
      seniorDebtZAR,
      fundingOfferType: 'Bullet Repayment',
      offeredRatePercent: 15,
    });

    // Formula: (Capital Requested + Senior Debt + Exit Legal Fees) / (1 - Exit Commission Rate)
    const expectedPrincipalBreakEven = Math.ceil(
      (capitalRequestedZAR + seniorDebtZAR + exitLegalCostZAR) /
        (1 - exitCommissionPercent / 100)
    );

    expect(stress.principalBreakEvenExitZAR).toBe(expectedPrincipalBreakEven);
    expect(stress.fullPayoutBreakEvenExitZAR).toBeGreaterThan(stress.principalBreakEvenExitZAR);
    expect(stress.scenarios).toHaveLength(4);
  });

  it('flags partial return or principal shortfall when stressed exit valuation drops below break-even thresholds', () => {
    const stress = calculateProposalStressScenarios({
      targetExitPriceZAR: 1_250_000,
      totalProjectCostZAR: 1_200_000,
      capitalRequestedZAR: 1_050_000, // High leverage
      lenderReturnZAR: 112_000,
      exitCommissionPercent: 5.75,
      exitLegalCostZAR: 5_200,
      monthlyBurnRateZAR: 8_000,
      seniorDebtZAR: 0,
      fundingOfferType: 'Bullet Repayment',
      offeredRatePercent: 16,
    });

    const severeRow = stress.scenarios.find((s) => s.id === 'severe_downside');
    expect(severeRow).toBeDefined();
    expect(severeRow!.coverageStatus).toBe('shortfall');
    expect(severeRow!.securityBadgeLabel).toContain('Principal Exposed');
  });

  it('computes Lender vs. Sponsor capital stack split and warns when monthly coupon exceeds rental cashflow', () => {
    const split = calculateCapitalStackSplit({
      strategy: 'Rental',
      capitalRequestedZAR: 1_200_000,
      fundingOfferType: 'Monthly Coupon',
      offeredRatePercent: 15, // R 15,000/mo coupon
      totalProjectCostZAR: 1_500_000,
      targetExitPriceZAR: 1_800_000,
      projectedNetProfitZAR: 300_000,
      holdingDurationMonths: 12,
      netMonthlyCashflowBeforeLenderZAR: 9_500, // Less than R 15,000/mo coupon
      seniorDebtZAR: 0,
    });

    expect(split.monthlyLenderServiceZAR).toBe(15_000);
    expect(split.sponsorNetMonthlyCashflowZAR).toBe(-5_500);
    expect(split.warnings.length).toBeGreaterThan(0);
    expect(split.healthBand).toBe('deficit');
  });

  it('synthesizes rule-based underwriting strengths and risk mitigants for Auction, Section 118, and PIE Act deals', () => {
    const capitalStack = calculateCapitalStackSplit({
      strategy: 'Flip',
      capitalRequestedZAR: 875_000,
      fundingOfferType: 'Bullet Repayment',
      offeredRatePercent: 14.5,
      totalProjectCostZAR: 1_250_000,
      targetExitPriceZAR: 1_650_000,
      projectedNetProfitZAR: 400_000,
      holdingDurationMonths: 6,
      netMonthlyCashflowBeforeLenderZAR: -7_500,
    });

    const stressMatrix = calculateProposalStressScenarios({
      targetExitPriceZAR: 1_650_000,
      totalProjectCostZAR: 1_250_000,
      capitalRequestedZAR: 875_000,
      lenderReturnZAR: capitalStack.lenderReturnZAR,
      exitCommissionPercent: 5.75,
      exitLegalCostZAR: 5_200,
      monthlyBurnRateZAR: 7_500,
    });

    const synthesis = synthesizeStrengthsAndMitigants({
      deal: {
        type: 'flip',
        city: 'Sandton',
        province: 'Gauteng',
        source: 'High-Street Auction',
        purchasePrice: 850_000,
        openMarketValue: 1_350_000,
        builtInEquity: 500_000,
        builtInEquityPercent: 37.0,
        renovationBudget: 180_000,
        targetExitPrice: 1_650_000,
        monthlyRent: 0,
        auctioneerCommission: 85_000,
        municipalArrears: 45_000,
        occupantRisk: {
          occupancyStatus: 'unlawful_occupant',
          evictionRequired: true,
          evictionJurisdiction: 'magistrates_court',
          estimatedEvictionDelayDays: 90,
          budgetedLegalEvictionCostZAR: 35_000,
          monthlySiteSecurityZAR: 5_000,
          totalEvictionCarryingCostZAR: 50_000,
        },
      },
      strategy: 'Flip',
      capitalStack,
      stressMatrix,
    });

    expect(synthesis.strengths.length).toBeGreaterThanOrEqual(2);
    expect(synthesis.riskMitigants.length).toBeGreaterThanOrEqual(2);
    expect(synthesis.strengths.some((s) => s.id === 'built-in-equity')).toBe(true);
    expect(synthesis.riskMitigants.some((m) => m.id === 'pie-act-eviction')).toBe(true);
    expect(synthesis.riskMitigants.some((m) => m.id === 'auction-municipal-clearance')).toBe(true);
  });

  it('synthesizes dynamic bankability strengths and mitigants for development projects', () => {
    const capitalStack = calculateCapitalStackSplit({
      strategy: 'Development',
      capitalRequestedZAR: 2_500_000,
      fundingOfferType: 'Bullet Repayment',
      offeredRatePercent: 16.0,
      totalProjectCostZAR: 6_500_000,
      targetExitPriceZAR: 9_200_000,
      projectedNetProfitZAR: 2_700_000,
      holdingDurationMonths: 14,
      netMonthlyCashflowBeforeLenderZAR: -25_000,
    });

    const stressMatrix = calculateProposalStressScenarios({
      targetExitPriceZAR: 9_200_000,
      totalProjectCostZAR: 6_500_000,
      capitalRequestedZAR: 2_500_000,
      lenderReturnZAR: capitalStack.lenderReturnZAR,
      exitCommissionPercent: 5.0,
      exitLegalCostZAR: 5_200,
      monthlyBurnRateZAR: 25_000,
    });

    const synthesis = synthesizeStrengthsAndMitigants({
      deal: {
        type: 'development',
        city: 'Johannesburg',
        province: 'Gauteng',
        purchasePrice: 1_800_000,
        openMarketValue: 9_200_000,
        builtInEquity: 0,
        builtInEquityPercent: 0,
        renovationBudget: 0,
        targetExitPrice: 9_200_000,
        monthlyRent: 0,
        developmentFinancials: {
          tdcZAR: 6_500_000,
          tdcPerSqmZAR: 13_500,
          gdvInclVatZAR: 9_200_000,
          totalUnitsCount: 8,
          pocPercent: 41.5,
          netProfitBeforeTaxZAR: 2_700_000,
          isDeferredLandPaymentLAA: true,
          seniorJvPartnerName: 'Apex Construction JV',
          bankReadiness: {
            paperRights: { met: true, statusLabel: 'Approved', details: 'SPLUMA & Plans Approved' },
            qsAndGeotech: { met: true, statusLabel: 'Validated', details: 'NHBRC & QS engaged' },
            preSalesGate: { met: true, statusLabel: 'Cleared', details: '60% pre-sold' },
            deliveryTrackRecord: { met: true, statusLabel: 'JV Partnered', partnerOrEntity: 'Apex Construction JV', isJvPartnerBacked: true },
            overallBankable: true,
          },
        },
      },
      strategy: 'Development',
      capitalStack,
      stressMatrix,
    });

    expect(synthesis.strengths.some((s) => s.id === 'development-bulk-value-creation')).toBe(true);
    expect(synthesis.strengths.some((s) => s.id === 'shovel-ready-paper-rights')).toBe(true);
    expect(synthesis.strengths.some((s) => s.id === 'laa-land-jv-structure')).toBe(true);
    expect(synthesis.riskMitigants.some((m) => m.id === 'senior-jv-co-developer')).toBe(true);
  });

  it('reconciles VAT-stripped Base Case net profit for VAT-registered developments and avoids double-deducting capitalized carrying interest', () => {
    // dev-1 numbers: GDV = 8,390,000; TDC = 7,061,813; Input VAT Credit = 693,913; Capital = 4,200,000
    const stress = calculateProposalStressScenarios({
      targetExitPriceZAR: 8_390_000,
      totalProjectCostZAR: 7_061_813,
      capitalRequestedZAR: 4_200_000,
      lenderReturnZAR: 643_125,
      exitCommissionPercent: 5.0,
      exitLegalCostZAR: 0,
      monthlyBurnRateZAR: 16_500,
      isDevelopment: true,
      isVatRegisteredDeveloper: true,
      estimatedInputVatCreditZAR: 693_913,
    });

    const baseScenario = stress.scenarios.find((s) => s.id === 'base');
    expect(baseScenario).toBeDefined();
    // Base Case Net Deal Profit = (8,390,000 / 1.15) + 693,913 - 7,061,813 = R 927,752
    expect(baseScenario!.projectedNetProfitZAR).toBe(927_752);
    // Sponsor Net Take Home does not double-deduct lender return on Development deals
    expect(baseScenario!.sponsorNetTakeHomeZAR).toBe(927_752);

    // dev-1 calibration using actual seed project numbers
    const dev1 = INITIAL_DEVELOPMENTS[0];
    const dev1Fin = calculateDevelopmentFinancials(dev1);
    const dev1Stress = calculateProposalStressScenarios({
      targetExitPriceZAR: dev1Fin.gdvInclVatZAR,
      totalProjectCostZAR: dev1Fin.tdcZAR,
      capitalRequestedZAR: 4_200_000,
      lenderReturnZAR: 643_125,
      exitCommissionPercent: 5.0,
      exitLegalCostZAR: 25_825,
      monthlyBurnRateZAR: 19_400,
      isDevelopment: true,
      isVatRegisteredDeveloper: dev1.isVatRegisteredDeveloper,
      estimatedInputVatCreditZAR: dev1Fin.estimatedInputVatCreditZAR,
      // Retained rental units are VAT-exempt: no output VAT stripped on their GDV (hybrid apportionment parity)
      vatExemptRetainedGdvZAR: dev1Fin.gdvInclVatZAR - dev1Fin.projectedSalesGdvZAR,
    });

    const dev1Base = dev1Stress.scenarios.find((s) => s.id === 'base')!;
    expect(dev1Base.projectedNetProfitZAR).toBe(dev1Fin.netProfitBeforeTaxZAR);
    expect(dev1Base.sponsorRoiPercent).toBe(Number(dev1Fin.pocPercent.toFixed(1)));
    expect(dev1Base.sponsorNetTakeHomeZAR).toBe(dev1Fin.netProfitBeforeTaxZAR);
    expect(dev1Stress.threeMonthDelayBurnZAR).toBe(58_200);
    expect(dev1Stress.profitAfterThreeMonthDelayZAR).toBe(dev1Fin.netProfitBeforeTaxZAR - 58_200);

    // Capital stack split for Development strategy does not double-deduct facility carrying interest
    const split = calculateCapitalStackSplit({
      strategy: 'Development',
      capitalRequestedZAR: 4_200_000,
      fundingOfferType: 'Monthly Coupon',
      offeredRatePercent: 12.25,
      totalProjectCostZAR: 7_061_813,
      targetExitPriceZAR: 8_390_000,
      projectedNetProfitZAR: 927_752,
      holdingDurationMonths: 15,
      netMonthlyCashflowBeforeLenderZAR: 0,
    });

    expect(split.sponsorNetProfitFlipZAR).toBe(927_752);
  });
});

describe('proposalIntelligence — Senior Debt, Development Branch, BRRRR Take-Out & S-Curve Drawdowns', () => {
  it('reduces safe facility sizing, elevates Exit LTV & Break-Even Exit, applies 2nd-charge spread, and switches security wording when seniorDebtZAR > 0', () => {
    const firstChargeRec = recommendOptimalFundingStructure({
      strategy: 'Rental',
      totalProjectCostZAR: 2_500_000,
      targetExitPriceZAR: 2_800_000,
      projectedNetProfitZAR: 300_000,
      holdingDurationMonths: 12,
      monthlyRentZAR: 26_000,
      monthlyBurnRateZAR: 5_000,
      seniorDebtZAR: 0,
      investorProfile: { defaultPrimeRatePercent: 10.75, minDscr: 1.2 },
    });

    const secondChargeRec = recommendOptimalFundingStructure({
      strategy: 'Rental',
      totalProjectCostZAR: 2_500_000,
      targetExitPriceZAR: 2_800_000,
      projectedNetProfitZAR: 300_000,
      holdingDurationMonths: 12,
      monthlyRentZAR: 26_000,
      monthlyBurnRateZAR: 5_000,
      seniorDebtZAR: 1_500_000,
      investorProfile: { defaultPrimeRatePercent: 10.75, minDscr: 1.2 },
    });

    const firstBullet = firstChargeRec.presets.find((p) => p.id === 'bullet_bridge')!;
    const secondBullet = secondChargeRec.presets.find((p) => p.id === 'bullet_bridge')!;

    expect(secondBullet.capitalRequestedZAR).toBeLessThan(firstBullet.capitalRequestedZAR);
    expect(secondBullet.offeredRatePercent).toBeGreaterThan(firstBullet.offeredRatePercent);
    expect(secondBullet.securityOffered).toContain('2nd Mortgage Bond');
    expect(firstBullet.securityOffered).toContain('1st Mortgage Bond');

    const splitNoSenior = calculateCapitalStackSplit({
      strategy: 'Rental',
      capitalRequestedZAR: 460_000,
      fundingOfferType: 'Monthly Coupon',
      offeredRatePercent: 13,
      totalProjectCostZAR: 2_500_000,
      targetExitPriceZAR: 2_800_000,
      projectedNetProfitZAR: 300_000,
      holdingDurationMonths: 12,
      netMonthlyCashflowBeforeLenderZAR: 21_000,
      seniorDebtZAR: 0,
    });

    const splitWithSenior = calculateCapitalStackSplit({
      strategy: 'Rental',
      capitalRequestedZAR: 460_000,
      fundingOfferType: 'Monthly Coupon',
      offeredRatePercent: 14,
      totalProjectCostZAR: 2_500_000,
      targetExitPriceZAR: 2_800_000,
      projectedNetProfitZAR: 300_000,
      holdingDurationMonths: 12,
      netMonthlyCashflowBeforeLenderZAR: 21_000,
      seniorDebtZAR: 1_500_000,
    });

    expect(splitWithSenior.loanToExitValuePercent).toBeGreaterThan(splitNoSenior.loanToExitValuePercent);
    expect(splitWithSenior.sponsorCoInvestmentZAR).toBeLessThan(splitNoSenior.sponsorCoInvestmentZAR);

    const stressNoSenior = calculateProposalStressScenarios({
      targetExitPriceZAR: 2_800_000,
      totalProjectCostZAR: 2_500_000,
      capitalRequestedZAR: 460_000,
      lenderReturnZAR: splitNoSenior.lenderReturnZAR,
      exitCommissionPercent: 5.75,
      exitLegalCostZAR: 5_200,
      monthlyBurnRateZAR: 5_000,
      seniorDebtZAR: 0,
    });

    const stressWithSenior = calculateProposalStressScenarios({
      targetExitPriceZAR: 2_800_000,
      totalProjectCostZAR: 2_500_000,
      capitalRequestedZAR: 460_000,
      lenderReturnZAR: splitWithSenior.lenderReturnZAR,
      exitCommissionPercent: 5.75,
      exitLegalCostZAR: 5_200,
      monthlyBurnRateZAR: 5_000,
      seniorDebtZAR: 1_500_000,
    });

    expect(stressWithSenior.principalBreakEvenExitZAR).toBeGreaterThan(stressNoSenior.principalBreakEvenExitZAR);
  });

  it('anchors rates to Prime + risk spreads and caps at 22% p.a.', () => {
    const rec = recommendOptimalFundingStructure({
      strategy: 'Flip',
      totalProjectCostZAR: 1_800_000,
      targetExitPriceZAR: 2_100_000,
      projectedNetProfitZAR: 300_000,
      holdingDurationMonths: 8,
      monthlyRentZAR: 0,
      monthlyBurnRateZAR: 10_000,
      seniorDebtZAR: 1_000_000,
      isEviction: true,
      dealSource: 'High-Street Auction',
      investorProfile: { defaultPrimeRatePercent: 18.0 },
    });

    const bullet = rec.presets.find((p) => p.id === 'bullet_bridge')!;
    expect(bullet.offeredRatePercent).toBe(22.0);
    expect(bullet.riskSpreadAppliedPercent).toBeGreaterThanOrEqual(2.5);
  });

  it('enforces dedicated Development branch presets, LAA Day-1 equity sizing, and POC/LTV/Wipeout guardrails', () => {
    // 1. Bankable 1st-charge -> Senior S-Curve Facility
    const seniorDevRec = recommendOptimalFundingStructure({
      strategy: 'Development',
      totalProjectCostZAR: 7_000_000,
      targetExitPriceZAR: 9_500_000,
      projectedNetProfitZAR: 2_000_000,
      holdingDurationMonths: 15,
      monthlyRentZAR: 0,
      monthlyBurnRateZAR: 20_000,
      seniorDebtZAR: 0,
      devFin: {
        tdcZAR: 7_000_000,
        netRealizableGdvZAR: 9_000_000,
        gdvInclVatZAR: 9_500_000,
        pocPercent: 28.5,
        totalUnitsCount: 10,
        unitsRequiredForDebtWipeout: 5,
        totalDevMonths: 15,
        developmentFacilityLimitZAR: 4_500_000,
        developmentFacilityDrawnZAR: 0,
        overallBankable: true,
      },
      investorProfile: { defaultPrimeRatePercent: 10.75, minDevPocPercent: 20 },
    });

    expect(seniorDevRec.presets.map((p) => p.id)).toEqual([
      'dev_senior_scurve',
      'dev_mezz_gap',
      'dev_equity_jv',
    ]);
    expect(seniorDevRec.recommended.label).toBe('Senior S-Curve Facility');
    expect(seniorDevRec.recommended.drawdownUtilizationFactor).toBe(0.6);
    expect(seniorDevRec.recommended.returnStructure).toBe('Bullet Repayment');
    expect(CANONICAL_RETURN_TYPES).toContain(seniorDevRec.recommended.returnStructure);

    // 2. Bankable 2nd-charge -> Mezzanine Gap Facility
    const mezzDevRec = recommendOptimalFundingStructure({
      strategy: 'Development',
      totalProjectCostZAR: 7_000_000,
      targetExitPriceZAR: 9_500_000,
      projectedNetProfitZAR: 2_000_000,
      holdingDurationMonths: 15,
      monthlyRentZAR: 0,
      monthlyBurnRateZAR: 20_000,
      seniorDebtZAR: 4_500_000,
      devFin: {
        tdcZAR: 7_000_000,
        netRealizableGdvZAR: 9_000_000,
        gdvInclVatZAR: 9_500_000,
        pocPercent: 28.5,
        totalUnitsCount: 10,
        unitsRequiredForDebtWipeout: 5,
        totalDevMonths: 15,
        developmentFacilityLimitZAR: 4_500_000,
        developmentFacilityDrawnZAR: 4_500_000,
        overallBankable: true,
      },
      investorProfile: { defaultPrimeRatePercent: 10.75, minDevPocPercent: 20 },
    });
    expect(mezzDevRec.recommended.label).toBe('Mezzanine Gap Facility');
    expect(mezzDevRec.recommended.securityOffered).toContain('2nd Mortgage Bond');

    // 3. Low POC + LAA -> Co-Development Equity JV sized to day1EquityOutlayZAR
    const laaEquityRec = recommendOptimalFundingStructure({
      strategy: 'Development',
      totalProjectCostZAR: 7_000_000,
      targetExitPriceZAR: 8_100_000,
      projectedNetProfitZAR: 900_000,
      holdingDurationMonths: 15,
      monthlyRentZAR: 0,
      monthlyBurnRateZAR: 20_000,
      seniorDebtZAR: 0,
      devFin: {
        tdcZAR: 7_000_000,
        netRealizableGdvZAR: 7_900_000,
        gdvInclVatZAR: 8_100_000,
        pocPercent: 12.8,
        totalUnitsCount: 10,
        unitsRequiredForDebtWipeout: 8,
        totalDevMonths: 15,
        developmentFacilityLimitZAR: 4_500_000,
        developmentFacilityDrawnZAR: 0,
        isDeferredLandPaymentLAA: true,
        day1EquityOutlayZAR: 1_240_000,
        overallBankable: false,
      },
      investorProfile: { defaultPrimeRatePercent: 10.75, minDevPocPercent: 20 },
    });
    expect(laaEquityRec.recommended.label).toBe('Co-Development Equity JV');
    expect(laaEquityRec.recommended.capitalRequestedZAR).toBe(1_240_000);
    expect(laaEquityRec.recommended.returnStructure).toBe('Equity Profit Split');

    // 4. Development guardrails: POC < min -> deficit; Wipeout > 65% & Exit LTV > 75% -> watch
    const devDeficitSplit = calculateCapitalStackSplit({
      strategy: 'Development',
      capitalRequestedZAR: 6_200_000,
      fundingOfferType: 'Bullet Repayment',
      offeredRatePercent: 13,
      totalProjectCostZAR: 7_000_000,
      targetExitPriceZAR: 8_000_000, // 77.5% Exit LTV
      projectedNetProfitZAR: 900_000,
      holdingDurationMonths: 15,
      netMonthlyCashflowBeforeLenderZAR: 0,
      hasCapitalizedDevTdc: true,
      devMetrics: {
        pocPercent: 14.0,
        totalUnitsCount: 10,
        unitsRequiredForDebtWipeout: 7, // 70% > 65%
      },
      minDevPocPercent: 20,
    });

    expect(devDeficitSplit.healthBand).toBe('deficit');
    expect(devDeficitSplit.warnings.some((w) => w.includes('Profit on Cost'))).toBe(true);
    expect(devDeficitSplit.warnings.some((w) => w.includes('debt wipeout'))).toBe(true);
    expect(devDeficitSplit.warnings.some((w) => w.includes('75% institutional development ceiling'))).toBe(true);

    // 5. Non-development / uncapitalized deal with Development strategy still deducts lender interest
    const uncapitalizedSplit = calculateCapitalStackSplit({
      strategy: 'Development',
      capitalRequestedZAR: 2_000_000,
      fundingOfferType: 'Bullet Repayment',
      offeredRatePercent: 12,
      totalProjectCostZAR: 3_000_000,
      targetExitPriceZAR: 3_500_000,
      projectedNetProfitZAR: 300_000,
      holdingDurationMonths: 12,
      netMonthlyCashflowBeforeLenderZAR: 0,
      hasCapitalizedDevTdc: false,
    });
    expect(uncapitalizedSplit.lenderReturnZAR).toBe(240_000);
    expect(uncapitalizedSplit.sponsorNetProfitFlipZAR).toBe(60_000);
  });

  it('detects BRRRR refinance take-out shortfall using LPC bond registration + NCA initiation fees', () => {
    // Pass case: targetExitPrice 2,500,000 * 75% = 1,875,000 refi loan clears 1,400,000 + interest + bond costs
    const passingBrrrr = calculateCapitalStackSplit({
      strategy: 'BRRRR',
      capitalRequestedZAR: 1_400_000,
      fundingOfferType: 'Bullet Repayment',
      offeredRatePercent: 14.5,
      totalProjectCostZAR: 1_800_000,
      targetExitPriceZAR: 2_500_000,
      projectedNetProfitZAR: 700_000,
      holdingDurationMonths: 6,
      netMonthlyCashflowBeforeLenderZAR: 0,
      refinanceLtvPercent: 75,
    });
    expect(passingBrrrr.brrrrRefinanceLoanZAR).toBe(1_875_000);
    expect(passingBrrrr.brrrrRefinanceShortfallZAR).toBe(0);
    expect(passingBrrrr.healthBand).toBe('healthy');

    // Shortfall case: targetExitPrice 2,000,000 * 75% = 1,500,000 refi loan < 1,500,000 principal + interest + refi costs
    const expectedRefiLoan = 1_500_000;
    const expectedRefiCosts = calculateBondRegistrationFee(expectedRefiLoan) + 6037;
    const shortfallBrrrr = calculateCapitalStackSplit({
      strategy: 'BRRRR',
      capitalRequestedZAR: 1_500_000,
      fundingOfferType: 'Bullet Repayment',
      offeredRatePercent: 14.5,
      totalProjectCostZAR: 1_750_000,
      targetExitPriceZAR: 2_000_000,
      projectedNetProfitZAR: 250_000,
      holdingDurationMonths: 12,
      netMonthlyCashflowBeforeLenderZAR: 0,
      refinanceLtvPercent: 75,
    });

    const expectedTotalNeed = shortfallBrrrr.lenderTotalPayoutZAR + expectedRefiCosts;
    expect(shortfallBrrrr.brrrrRefinanceLoanZAR).toBe(expectedRefiLoan);
    expect(shortfallBrrrr.brrrrRefinanceShortfallZAR).toBe(expectedTotalNeed - expectedRefiLoan);
    expect(shortfallBrrrr.healthBand).toBe('deficit');
    expect(shortfallBrrrr.warnings.some((w) => w.includes('cash-to-refinance'))).toBe(true);
  });

  it('computes phased S-curve (0.60) vs lump-sum (1.0) interest math, explicit facilityTermMonths, and 0.75 rental cashflow cap', () => {
    const lumpSum = calculateCapitalStackSplit({
      strategy: 'Flip',
      capitalRequestedZAR: 1_000_000,
      fundingOfferType: 'Bullet Repayment',
      offeredRatePercent: 15,
      totalProjectCostZAR: 1_500_000,
      targetExitPriceZAR: 2_100_000,
      projectedNetProfitZAR: 500_000,
      holdingDurationMonths: 6,
      facilityTermMonths: 12,
      drawdownUtilizationFactor: 1.0,
      netMonthlyCashflowBeforeLenderZAR: 0,
    });

    const phasedSCurve = calculateCapitalStackSplit({
      strategy: 'Flip',
      capitalRequestedZAR: 1_000_000,
      fundingOfferType: 'Bullet Repayment',
      offeredRatePercent: 15,
      totalProjectCostZAR: 1_500_000,
      targetExitPriceZAR: 2_100_000,
      projectedNetProfitZAR: 500_000,
      holdingDurationMonths: 6,
      facilityTermMonths: 12,
      drawdownUtilizationFactor: 0.6,
      netMonthlyCashflowBeforeLenderZAR: 0,
    });

    expect(lumpSum.effectiveTermMonths).toBe(12);
    expect(lumpSum.lenderReturnZAR).toBe(150_000);
    expect(phasedSCurve.drawdownUtilizationFactor).toBe(0.6);
    expect(phasedSCurve.lenderReturnZAR).toBe(90_000);

    // Rental cashflow cap parity: min(0.75, 1 / minDscr)
    const rentalRec = recommendOptimalFundingStructure({
      strategy: 'Rental',
      totalProjectCostZAR: 2_000_000,
      targetExitPriceZAR: 2_500_000,
      projectedNetProfitZAR: 500_000,
      holdingDurationMonths: 12,
      monthlyRentZAR: 18_000,
      monthlyBurnRateZAR: 8_000, // net monthly = 10,000
      seniorDebtZAR: 0,
      investorProfile: { defaultPrimeRatePercent: 10.75, minDscr: 1.2 },
    });

    // Sustainable coupon <= 0.75 * 10,000 = 7,500/mo -> max capital = (7500 * 12) / 0.13 = 692,307 -> 690,000
    const couponPreset = rentalRec.presets.find((p) => p.id === 'monthly_coupon')!;
    expect(couponPreset.capitalRequestedZAR).toBe(690_000);
    expect(rentalRec.recommended.returnStructure).toBe('Fixed Interest');

    // compareFundingStructures includes the 4th Fixed Interest recommendation without duplication
    const compared = compareFundingStructures({
      recommendation: rentalRec,
      strategy: 'Rental',
      totalProjectCostZAR: 2_000_000,
      targetExitPriceZAR: 2_500_000,
      projectedNetProfitZAR: 500_000,
      holdingDurationMonths: 12,
      facilityTermMonths: 12,
      netMonthlyCashflowBeforeLenderZAR: 10_000,
      seniorDebtZAR: 0,
      exitCommissionPercent: 5.75,
      exitLegalCostZAR: 5_200,
      monthlyBurnRateZAR: 8_000,
    });
    expect(compared).toHaveLength(4);
    expect(compared.filter((r) => r.isRecommended)).toHaveLength(1);
    expect(compared[0].option.returnStructure).toBe('Fixed Interest');
  });

  it('never recommends a monthly-deficit Fixed Interest facility on low-cashflow or negative-cashflow rentals (falls back to Accrued Bullet Bridge)', () => {
    // Low positive net cashflow (R 1,250/mo — below R 100k sustainable coupon floor)
    const lowCashflowRec = recommendOptimalFundingStructure({
      strategy: 'Rental',
      totalProjectCostZAR: 1_732_500,
      targetExitPriceZAR: 1_850_000,
      projectedNetProfitZAR: 117_500,
      holdingDurationMonths: 12,
      monthlyRentZAR: 14_500,
      monthlyBurnRateZAR: 13_250, // net monthly = R 1,250/mo
      seniorDebtZAR: 940_000,
      investorProfile: { defaultPrimeRatePercent: 10.75, minDscr: 1.2 },
    });

    expect(lowCashflowRec.recommended.returnStructure).toBe('Bullet Repayment');
    expect(lowCashflowRec.recommended.label).toBe('Accrued Bullet Bridge');

    const lowSplit = calculateCapitalStackSplit({
      strategy: 'Rental',
      capitalRequestedZAR: lowCashflowRec.recommended.capitalRequestedZAR,
      fundingOfferType: lowCashflowRec.recommended.returnStructure,
      offeredRatePercent: lowCashflowRec.recommended.offeredRatePercent,
      totalProjectCostZAR: 1_732_500,
      targetExitPriceZAR: 1_850_000,
      projectedNetProfitZAR: 117_500,
      holdingDurationMonths: 12,
      netMonthlyCashflowBeforeLenderZAR: 1_250,
      seniorDebtZAR: 940_000,
    });
    expect(lowSplit.monthlyLenderServiceZAR).toBe(0);
    expect(lowSplit.sponsorNetMonthlyCashflowZAR).toBe(1_250);
    expect(lowSplit.healthBand).toBe('healthy');

    // Manual Monthly Coupon preset never silently jumps to full optimalCapital or R 0, and doesn't claim 75% cap
    const manualCoupon = lowCashflowRec.presets.find((p) => p.id === 'monthly_coupon')!;
    expect(manualCoupon.capitalRequestedZAR).toBe(100_000);
    expect(manualCoupon.rationale).not.toContain('coverage cap');
    expect(manualCoupon.rationale).not.toContain('cashflow cap');

    // Negative net cashflow (-R 144/mo) also recommends Accrued Bullet Bridge
    const negativeCashflowRec = recommendOptimalFundingStructure({
      strategy: 'Rental',
      totalProjectCostZAR: 2_887_500,
      targetExitPriceZAR: 2_750_000,
      projectedNetProfitZAR: -137_500,
      holdingDurationMonths: 12,
      monthlyRentZAR: 18_500,
      monthlyBurnRateZAR: 18_644,
      seniorDebtZAR: 1_550_000,
      investorProfile: { defaultPrimeRatePercent: 10.75, minDscr: 1.2 },
    });
    expect(negativeCashflowRec.recommended.returnStructure).toBe('Bullet Repayment');
    const negSplit = calculateCapitalStackSplit({
      strategy: 'Rental',
      capitalRequestedZAR: negativeCashflowRec.recommended.capitalRequestedZAR,
      fundingOfferType: negativeCashflowRec.recommended.returnStructure,
      offeredRatePercent: negativeCashflowRec.recommended.offeredRatePercent,
      totalProjectCostZAR: 2_887_500,
      targetExitPriceZAR: 2_750_000,
      projectedNetProfitZAR: -137_500,
      holdingDurationMonths: 12,
      netMonthlyCashflowBeforeLenderZAR: -144,
      seniorDebtZAR: 1_550_000,
    });
    expect(negSplit.monthlyLenderServiceZAR).toBe(0);
  });

  it('models 1st-Charge pre-debt NOI (bond excluded) vs. 2nd-Charge post-bond cashflow consistently', () => {
    // Same property: R 18,000 rent; non-bond opex R 6,000 -> pre-debt NOI = R 12,000/mo; existing bond = R 10,750/mo -> post-bond = R 1,250/mo
    const firstChargeRec = recommendOptimalFundingStructure({
      strategy: 'Rental',
      totalProjectCostZAR: 1_732_500,
      targetExitPriceZAR: 1_850_000,
      projectedNetProfitZAR: 117_500,
      holdingDurationMonths: 12,
      monthlyRentZAR: 18_000,
      monthlyBurnRateZAR: 6_000, // Bond excluded in 1st-Charge replacement mode
      seniorDebtZAR: 0,
      investorProfile: { defaultPrimeRatePercent: 10.75, minDscr: 1.2 },
    });

    expect(['Fixed Interest', 'Monthly Coupon']).toContain(firstChargeRec.recommended.returnStructure);
    const firstChargeSplit = calculateCapitalStackSplit({
      strategy: 'Rental',
      capitalRequestedZAR: firstChargeRec.recommended.capitalRequestedZAR,
      fundingOfferType: firstChargeRec.recommended.returnStructure,
      offeredRatePercent: firstChargeRec.recommended.offeredRatePercent,
      totalProjectCostZAR: 1_732_500,
      targetExitPriceZAR: 1_850_000,
      projectedNetProfitZAR: 117_500,
      holdingDurationMonths: 12,
      netMonthlyCashflowBeforeLenderZAR: 12_000,
      seniorDebtZAR: 0,
    });
    expect(firstChargeSplit.sponsorNetMonthlyCashflowZAR).toBeGreaterThan(0);
    expect(firstChargeSplit.healthBand).toBe('healthy');

    // 2nd-Charge mode includes existing bond service (R 1,250/mo remaining) -> switches to Bullet Repayment (healthy)
    const secondChargeRec = recommendOptimalFundingStructure({
      strategy: 'Rental',
      totalProjectCostZAR: 1_732_500,
      targetExitPriceZAR: 1_850_000,
      projectedNetProfitZAR: 117_500,
      holdingDurationMonths: 12,
      monthlyRentZAR: 18_000,
      monthlyBurnRateZAR: 16_750, // Includes R 10,750 senior bond payment
      seniorDebtZAR: 940_000,
      investorProfile: { defaultPrimeRatePercent: 10.75, minDscr: 1.2 },
    });
    expect(secondChargeRec.recommended.returnStructure).toBe('Bullet Repayment');
    const secondChargeSplit = calculateCapitalStackSplit({
      strategy: 'Rental',
      capitalRequestedZAR: secondChargeRec.recommended.capitalRequestedZAR,
      fundingOfferType: secondChargeRec.recommended.returnStructure,
      offeredRatePercent: secondChargeRec.recommended.offeredRatePercent,
      totalProjectCostZAR: 1_732_500,
      targetExitPriceZAR: 1_850_000,
      projectedNetProfitZAR: 117_500,
      holdingDurationMonths: 12,
      netMonthlyCashflowBeforeLenderZAR: 1_250,
      seniorDebtZAR: 940_000,
    });
    expect(secondChargeSplit.healthBand).toBe('healthy');
  });
});
