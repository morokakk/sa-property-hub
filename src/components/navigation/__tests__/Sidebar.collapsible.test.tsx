import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import fs from 'fs';
import path from 'path';
import { renderToString } from 'react-dom/server';
import Sidebar from '../Sidebar';
import {
  SIDEBAR_COLLAPSED_STORAGE_KEY,
  readSidebarCollapsedPref,
  writeSidebarCollapsedPref,
  shouldToggleSidebarShortcut,
  formatSidebarTooltipLabel,
  formatCompactRailCount,
} from '@/lib/navigation/sidebarRail';

vi.mock('next/navigation', () => ({
  usePathname: () => '/rentals',
}));

describe('Collapsible Desktop Sidebar Icon Rail', () => {
  it('defaults to expanded on SSR / initial render with explicit collapse button', () => {
    const html = renderToString(<Sidebar />);

    expect(html).toContain('data-testid="desktop-sidebar"');
    expect(html).toContain('data-collapsed="false"');
    expect(html).toContain('w-64');
    expect(html).toContain('data-testid="sidebar-collapse-toggle"');
    expect(html).toContain('aria-label="Collapse sidebar"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('Core Modules');
    expect(html).toContain('Help &amp; Reference');
    expect(html).toContain('Feedback &amp; Ideas');
    expect(html).not.toContain('data-testid="sidebar-section-divider-core"');
  });

  it('renders collapsed icon rail (w-[72px]) with hairline dividers, centered targets, and accessible labels', () => {
    const html = renderToString(<Sidebar initialCollapsed={true} />);

    expect(html).toContain('data-collapsed="true"');
    expect(html).toContain('w-[72px]');
    expect(html).toContain('aria-label="Expand sidebar"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('data-testid="sidebar-section-divider-core"');
    expect(html).toContain('data-testid="sidebar-section-divider-help"');
    expect(html).toContain('h-10 w-10 mx-auto');
    expect(html).toContain('aria-label="Global Portfolio"');
    expect(html).toContain('aria-label="Rental Portfolio"');
    expect(html).toContain('aria-label="Tasks &amp; Reminders"');
    expect(html).toContain('aria-label="Feedback &amp; Ideas"');
    expect(html).toContain('aria-label="Privacy, POPIA &amp; Legal Disclaimer"');
    expect(html).not.toContain('Core Modules');
    expect(html).not.toContain('Help &amp; Reference');
  });

  it('persists and restores collapsed preference in localStorage safely', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    expect(readSidebarCollapsedPref(storage)).toBe(false);

    writeSidebarCollapsedPref(true, storage);
    expect(store.get(SIDEBAR_COLLAPSED_STORAGE_KEY)).toBe('1');
    expect(readSidebarCollapsedPref(storage)).toBe(true);

    store.set(SIDEBAR_COLLAPSED_STORAGE_KEY, 'true');
    expect(readSidebarCollapsedPref(storage)).toBe(true);

    writeSidebarCollapsedPref(false, storage);
    expect(store.get(SIDEBAR_COLLAPSED_STORAGE_KEY)).toBe('0');
    expect(readSidebarCollapsedPref(storage)).toBe(false);

    const throwingStorage = {
      getItem: () => {
        throw new Error('Blocked');
      },
      setItem: () => {
        throw new Error('QuotaExceeded');
      },
    };
    expect(readSidebarCollapsedPref(throwingStorage)).toBe(false);
    expect(() => writeSidebarCollapsedPref(true, throwingStorage)).not.toThrow();
  });

  it('handles Ctrl+B / Cmd+B shortcuts on desktop while ignoring editable elements and mobile viewports', () => {
    expect(shouldToggleSidebarShortcut({ key: 'b', ctrlKey: true }, 1280)).toBe(true);
    expect(shouldToggleSidebarShortcut({ key: 'B', metaKey: true }, 1024)).toBe(true);
    expect(shouldToggleSidebarShortcut({ key: 'b', ctrlKey: true }, 390)).toBe(false);
    expect(shouldToggleSidebarShortcut({ key: 'b', ctrlKey: true, shiftKey: true }, 1280)).toBe(false);
    expect(shouldToggleSidebarShortcut({ key: 'b', ctrlKey: true, altKey: true }, 1280)).toBe(false);
    expect(shouldToggleSidebarShortcut({ key: 'k', ctrlKey: true }, 1280)).toBe(false);

    expect(
      shouldToggleSidebarShortcut(
        { key: 'b', ctrlKey: true, target: { tagName: 'INPUT' } as unknown as EventTarget },
        1280
      )
    ).toBe(false);
    expect(
      shouldToggleSidebarShortcut(
        { key: 'b', metaKey: true, target: { tagName: 'TEXTAREA' } as unknown as EventTarget },
        1280
      )
    ).toBe(false);
    expect(
      shouldToggleSidebarShortcut(
        { key: 'b', ctrlKey: true, target: { tagName: 'SELECT' } as unknown as EventTarget },
        1280
      )
    ).toBe(false);
    expect(
      shouldToggleSidebarShortcut(
        { key: 'b', ctrlKey: true, target: { isContentEditable: true } as unknown as EventTarget },
        1280
      )
    ).toBe(false);
  });

  it('formats floating tooltip labels with module counts and caps compact rail count at 99+', () => {
    expect(formatSidebarTooltipLabel('Tasks & Reminders', '17')).toBe('Tasks & Reminders (17)');
    expect(formatSidebarTooltipLabel('Rental Portfolio', '4')).toBe('Rental Portfolio (4)');
    expect(formatSidebarTooltipLabel('Global Portfolio', null)).toBe('Global Portfolio');

    expect(formatCompactRailCount(5)).toBe('5');
    expect(formatCompactRailCount(99)).toBe('99');
    expect(formatCompactRailCount(120)).toBe('99+');
  });

  it('wires --sidebar-width sync, fixed tooltip outside aside, and keeps mobile navigation intact', () => {
    const sidebarSource = fs.readFileSync(
      path.resolve(__dirname, '../Sidebar.tsx'),
      'utf-8'
    );
    const ribbonSource = fs.readFileSync(
      path.resolve(__dirname, '../../analyzer/AnalyzerStickyRibbon.tsx'),
      'utf-8'
    );

    expect(sidebarSource).toContain("document.documentElement.style.setProperty");
    expect(sidebarSource).toContain("'--sidebar-width'");
    expect(sidebarSource).toContain('data-testid="sidebar-collapsed-tooltip"');
    expect(sidebarSource).toContain('data-testid="sidebar-tasks-rail-badge"');
    expect(sidebarSource).toContain('bg-amber-500 text-slate-950');
    // Fixed floating tooltip must render outside the closing </aside>
    const asideCloseIdx = sidebarSource.indexOf('</aside>');
    const tooltipIdx = sidebarSource.indexOf('data-testid="sidebar-collapsed-tooltip"');
    expect(asideCloseIdx).toBeGreaterThan(-1);
    expect(tooltipIdx).toBeGreaterThan(asideCloseIdx);
    // No hover-to-expand auto width change
    expect(sidebarSource).not.toContain('hover:w-64');
    // Mobile sections preserved
    expect(sidebarSource).toContain('MOBILE TOP APP BAR (< md)');
    expect(sidebarSource).toContain('MOBILE FIXED BOTTOM QUICK-TAB BAR (< md)');
    // AnalyzerStickyRibbon tracks CSS variable cleanly
    expect(ribbonSource).toContain('md:left-[calc(var(--sidebar-width,256px)+20px)]');
    expect(ribbonSource).toContain('transition-[left] duration-200 ease-out');
  });
});
