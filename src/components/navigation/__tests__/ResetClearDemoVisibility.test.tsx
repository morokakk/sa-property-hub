import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToString } from 'react-dom/server';
import TopHeader from '../TopHeader';
import {
  INITIAL_RENTALS,
  INITIAL_FLIPS,
  INITIAL_DEVELOPMENTS,
  INITIAL_OPPORTUNITIES,
  INITIAL_FUNDING,
  INITIAL_TASKS,
  INITIAL_SUPPLIERS,
  INITIAL_INVESTOR_PROFILE,
} from '@/lib/store/initialData';

const mockSyncState = vi.hoisted(() => ({
  status: 'local_only' as 'local_only' | 'syncing' | 'synced' | 'error',
  lastSyncedAt: null as string | null,
  error: null as string | null,
  isAuthenticated: false,
}));

const mockPortfolioState = vi.hoisted(() => ({
  rentals: [] as any[],
  flips: [] as any[],
  developments: [] as any[],
  opportunities: [] as any[],
  funding: [] as any[],
  tasks: [] as any[],
  suppliers: [] as any[],
  investorProfile: {} as any,
  proposalOverridesByDealId: {} as Record<string, any>,
  resetToDemoData: vi.fn(),
  clearAllData: vi.fn(),
  importPortfolioJSON: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
}));

vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
    },
  },
}));

vi.mock('@/hooks/useAutoCloudSync', () => ({
  useCloudSyncStore: (selector: (s: typeof mockSyncState) => unknown) => selector(mockSyncState),
  retrySync: vi.fn(),
}));

vi.mock('@/lib/store/usePortfolioStore', () => ({
  usePortfolioStore: Object.assign(
    (selector: (s: typeof mockPortfolioState) => unknown) => selector(mockPortfolioState),
    { getState: () => mockPortfolioState }
  ),
  usePortfolioSummary: () => ({ netEquity: 5_000_000 }),
}));

describe('Reset Demo & Clear Demo visibility guards', () => {
  beforeEach(() => {
    mockPortfolioState.rentals = INITIAL_RENTALS;
    mockPortfolioState.flips = INITIAL_FLIPS;
    mockPortfolioState.developments = INITIAL_DEVELOPMENTS;
    mockPortfolioState.opportunities = INITIAL_OPPORTUNITIES;
    mockPortfolioState.funding = INITIAL_FUNDING;
    mockPortfolioState.tasks = INITIAL_TASKS;
    mockPortfolioState.suppliers = INITIAL_SUPPLIERS;
    mockPortfolioState.investorProfile = INITIAL_INVESTOR_PROFILE;
    mockPortfolioState.proposalOverridesByDealId = {};
    mockSyncState.isAuthenticated = false;
    mockSyncState.status = 'local_only';
    mockSyncState.lastSyncedAt = null;
    mockSyncState.error = null;
  });

  it('shows both Reset Demo and Clear Demo when unauthenticated', () => {
    const html = renderToString(<TopHeader title="Dashboard" />);
    expect(html).toContain('Reset Demo');
    expect(html).toContain('Clear Demo');
  });

  it('hides Reset Demo and keeps Clear Demo when authenticated on unmodified stock demo data', () => {
    mockSyncState.isAuthenticated = true;
    mockSyncState.status = 'synced';
    const html = renderToString(<TopHeader title="Dashboard" />);
    expect(html).not.toContain('Reset Demo');
    expect(html).not.toContain('Reset Demo Data');
    expect(html).toContain('Clear Demo');
  });

  it('hides both Reset Demo and Clear Demo when authenticated with custom/real portfolio data', () => {
    mockSyncState.isAuthenticated = true;
    mockSyncState.status = 'synced';
    mockPortfolioState.investorProfile = {
      ...INITIAL_INVESTOR_PROFILE,
      entityName: 'Custom Holdings (Pty) Ltd',
    };
    const html = renderToString(<TopHeader title="Dashboard" />);
    expect(html).not.toContain('Reset Demo');
    expect(html).not.toContain('Reset Demo Data');
    expect(html).not.toContain('Clear Demo');
    expect(html).not.toContain('Clear Demo Data');
  });

  it('guards mobile drawer Reset/Clear Demo controls and confirmation handlers in Sidebar.tsx', () => {
    const sidebarSource = readFileSync(
      resolve(process.cwd(), 'src/components/navigation/Sidebar.tsx'),
      'utf8'
    );
    expect(sidebarSource).toContain('const showResetDemo = !isAuthenticated;');
    expect(sidebarSource).toContain('const showClearDemo = !isAuthenticated || isStockDemo;');
    expect(sidebarSource).toContain('{showResetDemo && (');
    expect(sidebarSource).toContain('{showClearDemo && (');
    expect(sidebarSource).toContain('if (isAuthenticated) return;');
    expect(sidebarSource).toContain('if (isAuthenticated && !isStockDemo) return;');
  });
});
