import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import GlobalDashboardPage from '@/app/dashboard/page';
import PriorityTasksWidget from '../PriorityTasksWidget';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';

describe('Global Dashboard Progressive Disclosure & Plain-Language Declutter', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('renders condensed Buying Power banner, Debt-to-Value KPI, promoted Operations Row, and unified Active Portfolio tabs', () => {
    const html = renderToString(<GlobalDashboardPage />).replace(/<!-- -->/g, '');

    // 1. Buying Power banner plain-language copy & omitted empty R 0 Realized Profit tile
    expect(html).toContain('Available Buying Power');
    expect(html).toContain('Committed to Projects');
    expect(html).toContain('Standby Credit');
    expect(html).toContain('title="Edit Seed Capital Reserve"');
    expect(html).not.toContain('Seed Capital &amp; Purchasing Power');
    expect(html).not.toContain('Net Deployable Purchasing Power');
    expect(html).not.toContain('>Ring-Fenced<');
    expect(html).not.toContain('>Pre-Approved Lines<');
    expect(html).not.toContain('>Realized Profit<');

    // 2. Executive KPI Row Debt-to-Value label + LTV/Gearing tooltip
    expect(html).toContain('Debt-to-Value');
    expect(html).toContain('title="Loan-to-Value (LTV) / Gearing"');
    expect(html).toContain('id="dashboard-kpis"');

    // 3. Vertical hierarchy: Operations Row appears BEFORE Tax Reserve & Actuals strip
    const opsIdx = html.indexOf('Asset Allocation');
    const taxIdx = html.indexOf('id="dashboard-tax-reserve"');
    const actualsIdx = html.indexOf('id="dashboard-actuals"');
    const activePortfolioIdx = html.indexOf('Active Portfolio');
    expect(opsIdx).toBeGreaterThan(-1);
    expect(taxIdx).toBeGreaterThan(opsIdx);
    expect(actualsIdx).toBeGreaterThan(taxIdx);
    expect(activePortfolioIdx).toBeGreaterThan(actualsIdx);

    // 4. Unified tabbed Active Portfolio card (defaults to Rentals tab)
    const state = usePortfolioStore.getState();
    const expectedRentals = state.rentals.filter((r) => r.status !== 'Sold').length;
    const expectedFlips = state.flips.filter(
      (f) => f.status === 'Active' || f.status === 'Delayed'
    ).length;
    const expectedDevs = state.developments.filter((d) => d.currentPhase !== 'Completed').length;

    expect(html).toContain(`Rentals (${expectedRentals})`);
    expect(html).toContain(`Flips (${expectedFlips})`);
    expect(html).toContain(`Developments (${expectedDevs})`);
    expect(html).toContain('View Rentals');
    expect(html).toContain('Rent Overdue:');
    expect(html).toContain('Funding &amp; Capital Facility Status');
    expect(html).toContain('Manage Ledger');
  });

  it('caps PriorityTasksWidget to top 3 pending tasks and displays Manage (N) count', () => {
    const html = renderToString(<PriorityTasksWidget />).replace(/<!-- -->/g, '');
    const pendingCount = usePortfolioStore
      .getState()
      .tasks.filter((t) => t.status !== 'Completed').length;

    expect(pendingCount).toBeGreaterThan(3);
    expect(html).toContain(`Manage (${pendingCount})`);
    const taskCheckboxes = html.match(/type="checkbox"/g) || [];
    expect(taskCheckboxes.length).toBe(3);
  });
});
