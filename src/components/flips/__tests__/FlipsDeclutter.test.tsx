import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import { INITIAL_FLIPS, INITIAL_FUNDING } from '@/lib/store/initialData';
import {
  calculateFlipFinancials,
  calculateFundingCampaignSummary,
} from '@/lib/calculations/flips';
import { FlipProjectHeader } from '@/components/flips/FlipProjectHeader';
import { FlipMetricsCards } from '@/components/flips/FlipMetricsCards';
import { FlipOperationalMathBanner } from '@/components/flips/FlipOperationalMathBanner';
import { FlipActivePipeline } from '@/components/flips/FlipActivePipeline';
import { FlipMilestoneDrawdownCard } from '@/components/flips/FlipMilestoneDrawdownCard';
import { FlipBOQTable } from '@/components/flips/FlipBOQTable';
import { FlipRatesClearanceCard } from '@/components/flips/FlipRatesClearanceCard';
import { FlipFundingCampaignCard } from '@/components/flips/FlipFundingCampaignCard';
import ComplianceChecklist from '@/components/common/ComplianceChecklist';

const demoFlip = INITIAL_FLIPS[0];
const demoFinancials = calculateFlipFinancials(demoFlip);
const demoLinkedFunding = INITIAL_FUNDING.slice(0, 2);
const demoFundingSummary = calculateFundingCampaignSummary(
  demoFlip,
  demoLinkedFunding
);

describe('/flips progressive disclosure declutter & plain-language copy pass', () => {
  it('streamlines FlipProjectHeader into inline stage select + single muted metadata row', () => {
    const html = renderToStaticMarkup(
      <FlipProjectHeader
        flip={demoFlip}
        onUpdatePhase={() => {}}
        onOpenEdit={() => {}}
        onOpenExit={() => {}}
        onOpenConvert={() => {}}
        onOpenTasks={() => {}}
      />
    );

    expect(html).toContain(demoFlip.title);
    expect(html).toContain(demoFlip.address);
    expect(html).toContain('title="Change current project phase"');
    expect(html).toContain('Freehold House');
    expect(html).toContain('id="flips-exit-lifecycle-btn"');
  });

  it('uses plain-language labels on FlipMetricsCards while preserving anchors', () => {
    const html = renderToStaticMarkup(
      <FlipMetricsCards flip={demoFlip} financials={demoFinancials} />
    );

    expect(html).toContain('Renovation Spend');
    expect(html).toContain('Target Sale Price');
    expect(html).toContain('Projected Net Profit');
    expect(html).toContain('id="flips-holding-cost"');
    expect(html).toContain('data-sensitive="true"');
    expect(html).not.toContain('BOQ Renovation Spend');
    expect(html).toContain('title="Target Exit Valuation"');
    expect(html).toContain('>Target Sale Price<');
    expect(html).not.toContain('Projected Net Upside');
  });

  it('collapses FlipOperationalMathBanner by default and expands to show full Profit Math', () => {
    const collapsedHtml = renderToStaticMarkup(
      <FlipOperationalMathBanner
        flip={demoFlip}
        financials={demoFinancials}
        onUpdateTaxMode={() => {}}
        onOpenDelayMatrix={() => {}}
      />
    );

    expect(collapsedHtml).toContain('Pre-Tax');
    expect(collapsedHtml).toContain('Net Profit');
    expect(collapsedHtml).toContain('Tax Entity:');
    expect(collapsedHtml).toContain('Simulate Delay');
    expect(collapsedHtml).toContain('Show Math');
    expect(collapsedHtml).toContain('aria-expanded="false"');
    expect(collapsedHtml).not.toContain('Profit Math:');

    const expandedHtml = renderToStaticMarkup(
      <FlipOperationalMathBanner
        flip={demoFlip}
        financials={demoFinancials}
        defaultExpanded={true}
        onUpdateTaxMode={() => {}}
        onOpenDelayMatrix={() => {}}
      />
    );

    expect(expandedHtml).toContain('Hide Math');
    expect(expandedHtml).toContain('aria-expanded="true"');
    expect(expandedHtml).toContain('Profit Math:');
    expect(expandedHtml).toContain('Renovation Spend');
  });

  it('removes redundant dark glance strip and renames workspace sub-tabs in FlipActivePipeline', () => {
    const disputedFlip = {
      ...demoFlip,
      municipalClearance: {
        sec118ArrearsZAR: demoFlip.municipalClearance?.sec118ArrearsZAR ?? 0,
        advanceCouncilDepositZAR: demoFlip.municipalClearance?.advanceCouncilDepositZAR ?? 0,
        ...demoFlip.municipalClearance,
        rccStatus: 'Disputed' as const,
      },
    };
    const disputedFinancials = calculateFlipFinancials(disputedFlip);
    const html = renderToStaticMarkup(
      <FlipActivePipeline
        activeFlip={disputedFlip}
        financials={disputedFinancials}
        fundingSummary={demoFundingSummary}
        linkedFunding={demoLinkedFunding}
        onOpenModal={() => {}}
        onUpdatePhase={() => {}}
      />
    );

    expect(html).toContain('Renovation Budget &amp; Draws');
    expect(html).toContain('Transfer &amp; Compliance');
    expect(html).toContain('Funding &amp; Investors');
    expect(html).toContain('RCC Disputed');
    expect(html).not.toContain('Transfer Readiness:');
    expect(html).not.toContain('BOQ &amp; Contractor Draws');
    expect(html).not.toContain('Funding &amp; Syndicate');
  });

  it('uses clean investor-facing copy on FlipMilestoneDrawdownCard', () => {
    const html = renderToStaticMarkup(
      <FlipMilestoneDrawdownCard
        flip={demoFlip}
        milestoneDraws={demoFinancials.milestoneDraws}
        onToggleDrawPhase={() => {}}
      />
    );

    expect(html).toContain('Contractor Payment Milestones');
    expect(html).toContain('Phase-gated progress payments and snag retention holdbacks.');
    expect(html).not.toContain('Flipping Johannesburg');
  });

  it('renders Renovation Budget (BOQ) by default on FlipBOQTable and supports custom title prop', () => {
    const defaultHtml = renderToStaticMarkup(
      <FlipBOQTable
        flip={demoFlip}
        onOpenAddBOQ={() => {}}
        onUpdateBOQItem={() => {}}
        onDeleteBOQItem={() => {}}
        onExportCSV={() => {}}
      />
    );

    expect(defaultHtml).toContain('Renovation Budget (BOQ)');
    expect(defaultHtml).toContain('id="flips-boq"');
    expect(defaultHtml).toContain('Actions');

    const devHtml = renderToStaticMarkup(
      <FlipBOQTable
        flip={demoFlip}
        title="Construction Budget (BOQ)"
        onOpenAddBOQ={() => {}}
        onUpdateBOQItem={() => {}}
        onDeleteBOQItem={() => {}}
        onExportCSV={() => {}}
      />
    );

    expect(devHtml).toContain('Construction Budget (BOQ)');
  });

  it('uses plain-language labels on FlipRatesClearanceCard, ComplianceChecklist, and FlipFundingCampaignCard', () => {
    const rccHtml = renderToStaticMarkup(
      <FlipRatesClearanceCard
        flip={demoFlip}
        financials={demoFinancials}
        onUpdateClearance={() => {}}
      />
    );
    expect(rccHtml).toContain('Municipal Rates Clearance');
    expect(rccHtml).toContain('Municipal Systems Act Section 118(1) RCC');
    expect(rccHtml).toContain('Total Clearance Cost');
    expect(rccHtml).toContain('Clearance Issued / Lodged');

    const cocFullHtml = renderToStaticMarkup(
      <ComplianceChecklist certificates={undefined} onUpdate={() => {}} />
    );
    expect(cocFullHtml).toContain('Compliance Certificates (CoC)');

    const cocCompactHtml = renderToStaticMarkup(
      <ComplianceChecklist certificates={undefined} onUpdate={() => {}} compact={true} />
    );
    expect(cocCompactHtml).toContain('Compliance (CoC)');

    const fundingHtml = renderToStaticMarkup(
      <FlipFundingCampaignCard
        flip={demoFlip}
        fundingSummary={demoFundingSummary}
        linkedFunding={demoLinkedFunding}
        onOpenFundingModal={() => {}}
        onSyncLedgerToDeal={() => {}}
      />
    );
    expect(fundingHtml).toContain('Total Project Cost');
    expect(fundingHtml).toContain('data-sensitive="true"');
    expect(fundingHtml).not.toContain('Pre-Exit Cost Basis');
  });

  it('aligns Sidebar Buy-and-Flip Manager badge count with canonical active + delayed flips (4 in demo)', () => {
    const canonicalActiveFlipsCount = INITIAL_FLIPS.filter(
      (f) => f && (f.status === 'Active' || f.status === 'Delayed')
    ).length;
    expect(canonicalActiveFlipsCount).toBe(4);

    const sidebarSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/navigation/Sidebar.tsx'),
      'utf8'
    );
    expect(sidebarSource).toContain("f.status === 'Active' || f.status === 'Delayed'");
  });
});
