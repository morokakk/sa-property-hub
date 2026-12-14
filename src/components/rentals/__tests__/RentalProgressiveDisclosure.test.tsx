import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { RentalCard } from '../RentalCard';
import { RentalCardHeader } from '../RentalCardHeader';
import { RentalFinancialsTab } from '../RentalFinancialsTab';
import { INITIAL_RENTALS } from '@/lib/store/initialData';
import { calculateRentalCashflow } from '@/lib/calculations/propertyMetrics';
import { calculateRentalTaxProvision } from '@/lib/calculations/rentals';

const sandhurst = INITIAL_RENTALS.find((r) => r.id === 'rental-1')!;
const kruger = INITIAL_RENTALS.find((r) => r.id === 'rental-4')!;

const noopCardProps = {
  forecastView: 'wealth-only' as const,
  onForecastViewChange: vi.fn(),
  onOpenEdit: vi.fn(),
  onOpenExit: vi.fn(),
  onOpenRefinance: vi.fn(),
  onOpenAuditHistory: vi.fn(),
  onOpenMaintenance: vi.fn(),
  onOpenMeterModal: vi.fn(),
  onOpenStatementModal: vi.fn(),
  onOpenPmtCalculator: vi.fn(),
  onOpenNoticeModal: vi.fn(),
  onOpenApplicantsModal: vi.fn(),
  onOpenLogPayment: vi.fn(),
  onOpenEditPayment: vi.fn(),
  onOpenWriteOff: vi.fn(),
  onUpdateOpeningBalance: vi.fn(),
  onDeletePayment: vi.fn(),
  onDeleteWriteOff: vi.fn(),
  onMarkMonthPaid: vi.fn(),
  onShowToast: vi.fn(),
  onDeleteProperty: vi.fn(),
  onUpdateProperty: vi.fn(),
};

describe('Rentals Progressive Disclosure & Plain-Language Copy', () => {
  it('renders streamlined RentalCardHeader with Rent Overdue banner, inline metadata row, and Refinance Ready chip', () => {
    const sandhurstHtml = renderToString(
      <RentalCardHeader
        property={sandhurst}
        grossYieldPercent={9.1}
        onOpenEdit={vi.fn()}
        onOpenExit={vi.fn()}
        onOpenAuditHistory={vi.fn()}
        onOpenMaintenance={vi.fn()}
        onOpenMeterModal={vi.fn()}
        onDeleteProperty={vi.fn()}
      />
    ).replace(/<!-- -->/g, '');

    expect(sandhurstHtml).toContain('Rent Overdue');
    expect(sandhurstHtml).not.toContain('Tenant Default Risk: Arrears Accruing');
    expect(sandhurstHtml).toContain('Sectional Title');
    expect(sandhurstHtml).toContain('95 m²');
    expect(sandhurstHtml).toContain('Refinance Ready');
    expect(sandhurstHtml).toContain('Post-tax:');

    const krugerHtml = renderToString(
      <RentalCardHeader
        property={kruger}
        grossYieldPercent={12.0}
        onOpenEdit={vi.fn()}
        onOpenExit={vi.fn()}
        onOpenAuditHistory={vi.fn()}
        onOpenMaintenance={vi.fn()}
        onOpenMeterModal={vi.fn()}
        onDeleteProperty={vi.fn()}
      />
    ).replace(/<!-- -->/g, '');

    expect(krugerHtml).not.toContain('Rent Overdue');
    expect(krugerHtml).toContain('data-testid="rental-card-zoning-pill"');
    expect(krugerHtml).toContain('BRRRR Asset');
    expect(krugerHtml).toContain('Refinance Ready');
  });

  it('renames Mandatory CoC tab to Compliance and keeps RentalCard anchors intact', () => {
    const html = renderToString(<RentalCard property={sandhurst} {...noopCardProps} />).replace(
      /<!-- -->/g,
      ''
    );

    expect(html).toContain('data-testid="rental-card-rental-1"');
    expect(html).toContain('data-sensitive="true"');
    expect(html).toContain('Compliance');
    expect(html).not.toContain('Mandatory CoC');
    // P&L waterfall starts collapsed so duplicate bottom post-tax box is hidden on default card face
    expect(html).toContain('Monthly Cashflow &amp; Tax Breakdown');
    expect(html).not.toContain('Net Post-Tax Cash Flow:');
  });

  it('collapses monthly P&L waterfall by default and exposes plain-language controls when expanded', () => {
    const cf = calculateRentalCashflow(sandhurst);
    const tax = calculateRentalTaxProvision(sandhurst, cf.netMonthlyCashflowZAR);

    const collapsedHtml = renderToString(
      <RentalFinancialsTab
        property={sandhurst}
        calculatedCashflow={cf}
        taxCalculation={tax}
        onUpdateProperty={vi.fn()}
        onOpenPmtCalculator={vi.fn()}
      />
    ).replace(/<!-- -->/g, '');

    expect(collapsedHtml).toContain('Dr. Thabo Mokoena');
    expect(collapsedHtml).toContain('Monthly Cashflow &amp; Tax Breakdown');
    expect(collapsedHtml).toContain('aria-expanded="false"');
    expect(collapsedHtml).toContain('Rent R');
    expect(collapsedHtml).toContain('Costs -R');
    expect(collapsedHtml).not.toContain('Gross Monthly Rent:');
    expect(collapsedHtml).not.toContain('Net Post-Tax Cash Flow:');

    const expandedHtml = renderToString(
      <RentalFinancialsTab
        property={sandhurst}
        calculatedCashflow={cf}
        taxCalculation={tax}
        defaultWaterfallExpanded={true}
        onUpdateProperty={vi.fn()}
        onOpenPmtCalculator={vi.fn()}
      />
    ).replace(/<!-- -->/g, '');

    expect(expandedHtml).toContain('aria-expanded="true"');
    expect(expandedHtml).toContain('Gross Monthly Rent:');
    expect(expandedHtml).toContain('Monthly Expenses (4 items)');
    expect(expandedHtml).not.toContain('View Itemized OpEx');
    expect(expandedHtml).toContain('Bond Calc');
    expect(expandedHtml).toContain('title="Auto-calculate bond repayment using SARB prime rate"');
    expect(expandedHtml).not.toContain('SARB PMT');
    expect(expandedHtml).toContain('Est. SARS Tax:');
    expect(expandedHtml).toContain('Net Post-Tax Cash Flow:');
  });
});
