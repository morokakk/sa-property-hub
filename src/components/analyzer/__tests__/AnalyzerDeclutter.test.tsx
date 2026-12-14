import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  resolveStrategySwitchValues,
  StrategySwitchSnapshots,
  StrategySwitchValues,
} from '@/lib/analyzer/strategySwitchState';
import { InvestmentNodeBanner } from '@/components/common/InvestmentNodeSelect';
import { AnalyzerModeSwitcher } from '@/components/analyzer/AnalyzerModeSwitcher';
import { OccupancyRiskCard } from '@/components/analyzer/OccupancyRiskCard';
import { RateShockStrip } from '@/components/analytics/RateShockStrip';
import { PipelineDealCard } from '@/components/analyzer/PipelineDealCard';
import { INITIAL_OPPORTUNITIES, INITIAL_INVESTOR_PROFILE } from '@/lib/store/initialData';
import { getOccupantRiskDefaults } from '@/lib/calculations/occupantRisk';
import { calculateRateShockScenarios } from '@/lib/calculations/propertyMetrics';

describe('/analyzer declutter, plain-language copy & strategy-switch state isolation', () => {
  describe('resolveStrategySwitchValues (Development <-> Rental/Flip/BRRRR isolation)', () => {
    it('restores exact single-unit values when switching Rental -> Development -> Flip -> BRRRR -> Rental', () => {
      const purchasePrice = 1_250_000;
      const singleUnit: StrategySwitchValues = {
        numberOfUnits: 1,
        floorAreaSqm: 68,
        monthlyRent: 17_500,
        targetExitPrice: 1_650_000,
      };
      let snapshots: StrategySwitchSnapshots = {
        nonDevSnapshot: null,
        devSnapshot: null,
      };

      // 1. Rental -> Development: applies multi-unit scheme values and saves single-unit snapshot
      const toDev = resolveStrategySwitchValues(
        'Rental',
        'Development',
        singleUnit,
        purchasePrice,
        snapshots
      );
      expect(toDev.changed).toBe(true);
      expect(toDev.nextValues.numberOfUnits).toBe(6);
      expect(toDev.nextValues.floorAreaSqm).toBe(390);
      expect(toDev.nextValues.monthlyRent).toBe(57_000);
      expect(toDev.nextValues.targetExitPrice).toBe(8_370_000);
      expect(toDev.nextSnapshots.nonDevSnapshot).toEqual(singleUnit);
      snapshots = toDev.nextSnapshots;

      // 2. Development -> Flip: restores single-unit values cleanly (zero 6-unit / R8.37M bleed)
      const toFlip = resolveStrategySwitchValues(
        'Development',
        'Flip',
        toDev.nextValues,
        purchasePrice,
        snapshots
      );
      expect(toFlip.changed).toBe(true);
      expect(toFlip.nextValues).toEqual(singleUnit);
      expect(toFlip.nextSnapshots.devSnapshot).toEqual(toDev.nextValues);
      snapshots = toFlip.nextSnapshots;

      // 3. Flip -> BRRRR -> Rental: keeps single-unit values untouched
      const toBrrrr = resolveStrategySwitchValues(
        'Flip',
        'BRRRR',
        toFlip.nextValues,
        purchasePrice,
        snapshots
      );
      expect(toBrrrr.changed).toBe(false);
      expect(toBrrrr.nextValues).toEqual(singleUnit);

      const toRental = resolveStrategySwitchValues(
        'BRRRR',
        'Rental',
        toBrrrr.nextValues,
        purchasePrice,
        toBrrrr.nextSnapshots
      );
      expect(toRental.changed).toBe(false);
      expect(toRental.nextValues).toEqual(singleUnit);
    });

    it('preserves user-edited Development values when toggling back to Development', () => {
      const purchasePrice = 1_250_000;
      const singleUnit: StrategySwitchValues = {
        numberOfUnits: 1,
        floorAreaSqm: 68,
        monthlyRent: 17_500,
        targetExitPrice: 1_650_000,
      };
      const toDev = resolveStrategySwitchValues('Rental', 'Development', singleUnit, purchasePrice, {
        nonDevSnapshot: null,
        devSnapshot: null,
      });

      const editedDev: StrategySwitchValues = {
        numberOfUnits: 8,
        floorAreaSqm: 520,
        monthlyRent: 76_000,
        targetExitPrice: 11_200_000,
      };
      const backToRental = resolveStrategySwitchValues(
        'Development',
        'Rental',
        editedDev,
        purchasePrice,
        toDev.nextSnapshots
      );
      expect(backToRental.nextValues).toEqual(singleUnit);

      const backToDev = resolveStrategySwitchValues(
        'Rental',
        'Development',
        backToRental.nextValues,
        purchasePrice,
        backToRental.nextSnapshots
      );
      expect(backToDev.changed).toBe(true);
      expect(backToDev.nextValues).toEqual(editedDev);
    });
  });

  it('collapses InvestmentNodeBanner by default and expands cleanly with defaultExpanded', () => {
    const liveInputs = {
      strategy: 'Rental' as const,
      purchasePrice: 1_250_000,
      openMarketValue: 1_450_000,
      grossYield: 14.5,
      vacancyRatePercent: 6.0,
      annualCapitalGrowthPercent: 5.0,
      monthlyRatesZAR: 800,
      purchasePricePerSqm: 18_382,
    };

    const collapsedHtml = renderToStaticMarkup(
      <InvestmentNodeBanner
        city="Johannesburg"
        province="Gauteng"
        liveInputs={liveInputs}
        onApplyNodeBenchmarks={vi.fn()}
      />
    );
    expect(collapsedHtml).toContain('Gauteng • Greater Johannesburg');
    expect(collapsedHtml).toContain('Use Node Defaults');
    expect(collapsedHtml).toContain('View Norms');
    expect(collapsedHtml).toContain('aria-expanded="false"');
    expect(collapsedHtml).not.toContain('Primary Investment Profile:');

    const expandedHtml = renderToStaticMarkup(
      <InvestmentNodeBanner
        city="Johannesburg"
        province="Gauteng"
        liveInputs={liveInputs}
        onApplyNodeBenchmarks={vi.fn()}
        defaultExpanded={true}
      />
    );
    expect(expandedHtml).toContain('Hide Norms');
    expect(expandedHtml).toContain('aria-expanded="true"');
    expect(expandedHtml).toContain('Primary Investment Profile:');
    expect(expandedHtml).toContain('data-testid="node-benchmark-reference-strip"');
  });

  it('uses plain-language headings across AnalyzerModeSwitcher, OccupancyRiskCard, and RateShockStrip', () => {
    const switcherHtml = renderToStaticMarkup(
      <AnalyzerModeSwitcher
        activeTab="calculator"
        onTabChange={vi.fn()}
        activeDealsCount={3}
        passedDealsCount={0}
        isStacked={false}
        onToggleStacked={vi.fn()}
      />
    );
    expect(switcherHtml).toContain('Deal Calculator');
    expect(switcherHtml).not.toContain('Deal Calculator &amp; Underwriting');
    expect(switcherHtml).toContain('Deal Sourcing Pipeline');

    const pieHtml = renderToStaticMarkup(
      <OccupancyRiskCard
        value={getOccupantRiskDefaults('vacant')}
        onChange={vi.fn()}
      />
    );
    expect(pieHtml).toContain('Occupancy &amp; Eviction Risk (PIE Act)');

    const shockHtml = renderToStaticMarkup(
      <RateShockStrip
        scenarios={calculateRateShockScenarios({
          bondAmount: 1_000_000,
          baseRatePercent: 10.75,
          loanTermYears: 20,
          monthlyNoi: 14_000,
          minDscr: 1.2,
        })}
      />
    );
    expect(shockHtml).toContain('Interest Rate Stress Test (+1% / +2%)');
  });

  it('renders PipelineDealCard with inline muted metadata row and collapsed Est. Closing Costs strip', () => {
    const deal = INITIAL_OPPORTUNITIES[0];
    const html = renderToStaticMarkup(
      <PipelineDealCard
        deal={deal}
        displayDeal={deal}
        selected={false}
        onToggleSelect={vi.fn()}
        onEdit={vi.fn()}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
        onAdvanceStage={vi.fn()}
        onPass={vi.fn()}
        onReactivate={vi.fn()}
        onPromoteToFlip={vi.fn()}
        onPromoteToRental={vi.fn()}
        onPromoteToDevelopment={vi.fn()}
        investorProfile={INITIAL_INVESTOR_PROFILE}
        copiedDealId={null}
        onCopyWhatsApp={vi.fn()}
      />
    );

    expect(html).toContain('Est. Closing Costs:');
    expect(html).toContain('data-testid="pipeline-closing-costs-toggle"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('Breakdown');
    expect(html).not.toContain('SARS Transfer Duty:');
  });
});
