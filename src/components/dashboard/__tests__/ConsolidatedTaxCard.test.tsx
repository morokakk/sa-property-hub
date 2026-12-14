import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import ConsolidatedTaxCard from '../ConsolidatedTaxCard';
import EquityExtractionCard from '../EquityExtractionCard';
import ActualVsBudgetKpiStrip from '../ActualVsBudgetKpiStrip';
import { INITIAL_RENTALS } from '@/lib/store/initialData';
import type { PortfolioSummary } from '@/types';

const FORBIDDEN_LINE_ITEM_CODES_RE = /Code\s*421[2468]|Code\s*422[0246]/;

const mockSummary: PortfolioSummary = {
  totalGrossAssetValue: 10_000_000,
  totalRentalValue: 10_000_000,
  totalFlipValue: 0,
  liquidCapitalReserve: 500_000,
  ringFencedWorkingCapital: 0,
  freeUnallocatedCash: 500_000,
  unallocatedFundingReserve: 0,
  deployableWarChest: 500_000,
  totalAvailablePurchasingPower: 500_000,
  totalFundingLiabilities: 3_000_000,
  totalPrivateFundingLiability: 0,
  totalBondLiabilities: 3_000_000,
  netEquity: 7_000_000,
  monthlyNetRentalCashflow: 25_000,
  totalProjectedFlipProfits: 0,
  totalGrossProjectedFlipProfits: 0,
  totalSarsFlipTaxReserve: 0,
  totalSarsRentalTaxReserve: 81_000,
  totalSarsProvisionalTaxReserve: 81_000,
  totalNetProjectedFlipProfits: 0,
  totalRealizedFlipProfits: 0,
  activeRentalsCount: 1,
  soldRentalsCount: 0,
  activeFlipsCount: 0,
  completedFlipsCount: 0,
  pendingOpportunitiesCount: 0,
  annualRentalTaxReserve: 81_000,
  monthlyRentalTaxReserve: 6_750,
  equityAlerts: [],
};

describe('Dashboard Tax Components (Entity-Neutral Section 11(a) Labels)', () => {
  it('renders entity-neutral Section 11(a) bond interest copy and tooltip on ConsolidatedTaxCard', () => {
    const html = renderToString(
      <ConsolidatedTaxCard summary={mockSummary} rentals={[INITIAL_RENTALS[0]]} />
    );

    expect(html).toContain('Estimated Tax Reserve');
    expect(html).toContain('title="SARS Provisional &amp; ITR12 Reserve"');
    expect(html).not.toContain('SARS Provisional Tax &amp; ITR12 Reserve');
    expect(html).toContain('Sec 11(a) Deductible Bond Interest:');
    expect(html).toContain('Rental Tax Shield');
    expect(html).toContain(
      'Reflects interest-only bond deduction under SARS Section 11(a); capital repayments are excluded.'
    );
    expect(html).not.toMatch(FORBIDDEN_LINE_ITEM_CODES_RE);
  });

  it('renders plain-language Equity Ready to Refinance copy and Ready badges on EquityExtractionCard', () => {
    const html = renderToString(
      <EquityExtractionCard
        summary={{
          ...mockSummary,
          equityAlerts: [
            {
              propertyId: 'rental-1',
              propertyTitle: 'Sandhurst Executive Suite',
              currentLTV: 0.52,
              extractableEquityZAR: 435_000,
              monthsStabilized: 24,
              isRipe: true,
            },
          ],
        }}
        rentals={[INITIAL_RENTALS[0]]}
      />
    ).replace(/<!-- -->/g, '');

    expect(html).toContain('Equity Ready to Refinance');
    expect(html).toContain('title="BRRRR Refinance Opportunities • &lt; 70% LTV"');
    expect(html).toContain('1 Property Ready');
    expect(html).toContain('Ready');
    expect(html).not.toContain('Property Ripe');
    expect(html).not.toContain('Properties Ripe');
  });

  it('renders plain-language collapsed summary bar and entity-neutral Section 11(a) expanded labels on ActualVsBudgetKpiStrip', () => {
    const collapsedHtml = renderToString(
      <ActualVsBudgetKpiStrip rentals={[INITIAL_RENTALS[0]]} />
    ).replace(/<!-- -->/g, '');
    expect(collapsedHtml).toContain('SA Tax Year');
    expect(collapsedHtml).toContain('Rent Collected:');
    expect(collapsedHtml).toContain('Occupancy:');
    expect(collapsedHtml).toContain('View Tax-Year Budget vs. Actuals');
    expect(collapsedHtml).not.toContain('Operating Costs (YTD)');
    expect(collapsedHtml).not.toMatch(FORBIDDEN_LINE_ITEM_CODES_RE);

    const expandedHtml = renderToString(
      <ActualVsBudgetKpiStrip rentals={[INITIAL_RENTALS[0]]} defaultCollapsed={false} />
    ).replace(/<!-- -->/g, '');
    expect(expandedHtml).toContain('Rent Collected (YTD)');
    expect(expandedHtml).toContain('title="SARS Code 4210');
    expect(expandedHtml).not.toContain('Collected Rent (Code 4210)');
    expect(expandedHtml).toContain('Operating Costs (YTD)');
    expect(expandedHtml).toContain('Net Cashflow (YTD)');
    expect(expandedHtml).toContain('Tax-Deductible Bond Interest');
    expect(expandedHtml).toContain('SARS Sec 11(a) Shield');
    expect(expandedHtml).toContain('Portfolio Occupancy (YTD)');
    expect(expandedHtml).toContain('Hide');
    expect(expandedHtml).not.toMatch(FORBIDDEN_LINE_ITEM_CODES_RE);
  });
});
