import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import FundingPage from '../page';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';

describe('/funding banner sync, unclipped search placeholder & plain-language polish', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('syncs dark banner labels with /dashboard, omits Realized Flip Gains when R 0, and updates KPI/ledger copy', () => {
    const html = renderToStaticMarkup(<FundingPage />);

    expect(html).toContain('Available Buying Power');
    expect(html).toContain('Committed to Projects');
    expect(html).toContain('Standby Credit');
    expect(html).not.toContain('Deployable War Chest');
    expect(html).not.toContain('Ring-Fenced Capital');
    expect(html).not.toContain('Unallocated Facilities');

    // Demo state has R 0 realized flip gains -> 3-column grid with Realized Flip Gains omitted
    expect(html).not.toContain('Realized Flip Gains');
    expect(html).toContain('sm:grid-cols-3');

    // KPI & ledger copy + shortened search placeholder
    expect(html).toContain('Outstanding Debt');
    expect(html).toContain('Excludes bonds &amp; own-cash builds');
    expect(html).not.toContain('Outstanding Liability');
    expect(html).toContain('placeholder="Search lender, deal, or facility..."');
    expect(html).toContain('Return / Monthly Cost');
    expect(html).not.toContain('Return / Burn');
  });

  it('guards Realized Flip Gains behind summary.totalRealizedFlipProfits > 0 with 4-column grid', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../page.tsx'), 'utf-8');
    expect(src).toContain('summary.totalRealizedFlipProfits > 0 ? \'xl:grid-cols-4\' : \'sm:grid-cols-3\'');
    expect(src).toContain('{summary.totalRealizedFlipProfits > 0 && (');
    expect(src).toContain('Realized Flip Gains');
  });
});
