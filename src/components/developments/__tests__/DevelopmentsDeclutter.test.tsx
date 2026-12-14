import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { INITIAL_DEVELOPMENTS } from '@/lib/store/initialData';
import { calculateDevelopmentFinancials } from '@/lib/calculations/developments';
import DevelopmentsPage from '@/app/developments/page';
import { DevelopmentKpiBanner } from '@/components/developments/DevelopmentKpiBanner';
import { DevelopmentCostStackTab } from '@/components/developments/DevelopmentCostStackTab';
import { DevelopmentUnitInventoryTab } from '@/components/developments/DevelopmentUnitInventoryTab';
import { DevelopmentFinanceTab } from '@/components/developments/DevelopmentFinanceTab';
import DealRoomViewer from '@/components/developments/DealRoomViewer';

const demoDev = INITIAL_DEVELOPMENTS[0];
const demoFinancials = calculateDevelopmentFinancials(demoDev);

describe('/developments progressive disclosure declutter & plain-language copy pass', () => {
  it('renders plain-language KPI banner labels with institutional tooltips and preserved anchors', () => {
    const html = renderToStaticMarkup(
      <DevelopmentKpiBanner development={demoDev} financials={demoFinancials} />
    );

    expect(html).toContain('data-testid="development-kpi-banner"');
    expect(html).toContain('data-sensitive="true"');
    expect(html).toContain('Total Build Cost');
    expect(html).toContain('title="Total Development Cost (TDC)"');
    expect(html).toContain('Target Sale Value');
    expect(html).toContain('title="Gross Development Value (GDV)"');
    expect(html).toContain('Est. Margin (POC)');
    expect(html).toContain('title="Profit on Cost (POC)"');
    expect(html).toContain('Sales vs. Kept Units');
    expect(html).toContain('title="Hybrid Split-Exit: Sold vs. Retained for Rental"');
    expect(html).toContain('aria-label="Toggle 27% Corporate Tax"');
    expect(html).toContain('Apply 27% Tax');
    expect(html).toContain('Pre-Tax');
    expect(html).toContain('Wipeout:');
  });

  it('uses plain-language 4 workspace tabs on /developments and DealRoomViewer', () => {
    const pageHtml = renderToStaticMarkup(<DevelopmentsPage />);
    expect(pageHtml).toContain(`Units &amp; Sales (${demoDev.units.length})`);
    expect(pageHtml).toContain('Budget &amp; Construction (BOQ)');
    expect(pageHtml).toContain('Approvals &amp; Zoning (6)');
    expect(pageHtml).toContain('Bank Finance &amp; Pre-Sales');

    const dealRoomHtml = renderToStaticMarkup(
      <DealRoomViewer
        dealRoomData={{
          development: demoDev,
          sponsor: {
            entityName: 'L&M Property Investments (Pty) Ltd',
            registrationNumber: '2026/123456/07',
          },
          isDemo: true,
        }}
        token={demoDev.id}
      />
    );
    expect(dealRoomHtml).toContain(`Units &amp; Sales (${demoDev.units.length})`);
    expect(dealRoomHtml).toContain('Budget &amp; Construction (BOQ)');
    expect(dealRoomHtml).toContain('Approvals &amp; Zoning (6)');
    expect(dealRoomHtml).toContain('Bank Finance &amp; Pre-Sales');
  });

  it('collapses soft costs & timeline accordions by default in DevelopmentCostStackTab and removes duplicate BOQ heading', () => {
    const collapsedHtml = renderToStaticMarkup(
      <DevelopmentCostStackTab
        development={demoDev}
        financials={demoFinancials}
        onUpdateSoftCosts={() => {}}
        onUpdateDevelopment={() => {}}
        onUpdateBOQItem={() => {}}
        onDeleteBOQItem={() => {}}
      />
    );

    expect(collapsedHtml).toContain('data-testid="toggle-soft-costs-btn"');
    expect(collapsedHtml).toContain('Professional &amp; Council Fees');
    expect(collapsedHtml).toContain('Edit 8 Fees');
    expect(collapsedHtml).toContain('data-testid="toggle-timeline-btn"');
    expect(collapsedHtml).toContain('Timeline, Holding Costs &amp; Contingency');
    expect(collapsedHtml).toContain('Edit Timeline');
    expect(collapsedHtml).toContain('Construction Budget (BOQ)');
    expect(collapsedHtml).not.toContain('Hard Construction Bill of Quantities (BOQ)');
    expect(collapsedHtml).not.toContain('Town Planner (SPLUMA)');

    const readOnlyCollapsedHtml = renderToStaticMarkup(
      <DevelopmentCostStackTab
        development={demoDev}
        financials={demoFinancials}
        readOnly={true}
        onUpdateSoftCosts={() => {}}
        onUpdateDevelopment={() => {}}
        onUpdateBOQItem={() => {}}
        onDeleteBOQItem={() => {}}
      />
    );
    expect(readOnlyCollapsedHtml).toContain('View 8 Fees');
    expect(readOnlyCollapsedHtml).toContain('View Timeline');
  });

  it('uses plain-language labels on DevelopmentUnitInventoryTab and DevelopmentFinanceTab', () => {
    const unitsHtml = renderToStaticMarkup(
      <DevelopmentUnitInventoryTab
        development={demoDev}
        financials={demoFinancials}
        onUpdateUnit={() => {}}
        onMarkUnitSold={() => {}}
        onGraduateRetainedUnits={() => {}}
      />
    );
    expect(unitsHtml).toContain('data-testid="development-unit-inventory-tab"');
    expect(unitsHtml).toContain('Total / Portfolio');

    const financeHtml = renderToStaticMarkup(
      <DevelopmentFinanceTab
        development={demoDev}
        financials={demoFinancials}
        onUpdateDevelopment={() => {}}
      />
    );
    expect(financeHtml).toContain('data-testid="development-finance-tab"');
    expect(financeHtml).toContain('Debt Payoff Breakeven');
    expect(financeHtml).toContain('title="Units required for 100% senior debt wipeout"');
    expect(financeHtml).toContain('Debt-Free Units Left:');
    expect(financeHtml).toContain('Sales Payoff Waterfall: Bank Debt vs. Your Profit');
    expect(financeHtml).toContain('Settled Sale');
    expect(financeHtml).toContain('Pays Off Bank Debt');
    expect(financeHtml).toContain('Debt-Free Profit');
  });
});
