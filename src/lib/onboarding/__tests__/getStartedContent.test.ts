import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  GET_STARTED_STAGES,
  GO_LIVE_STEP,
  GUIDE_ROUTES,
  getAllGuideStepIds,
  parseGuideHref,
  countCompletedGuideSteps,
} from '../getStartedContent';

const APP_DIR = path.resolve(__dirname, '../../../app');

function pageSourceFor(route: string): string {
  const rel = route === '/' ? 'page.tsx' : path.join(route.replace(/^\//, ''), 'page.tsx');
  const pageSource = fs.readFileSync(path.join(APP_DIR, rel), 'utf8');
  if (route === '/settings') {
    const accountantCardPath = path.resolve(APP_DIR, '../components/accountant/OwnerAccountantAccessCard.tsx');
    return `${pageSource}\n${fs.readFileSync(accountantCardPath, 'utf8')}`;
  }
  return pageSource;
}

const allFeatures = GET_STARTED_STAGES.flatMap((s) => s.modules.flatMap((m) => m.features));

describe('Get Started content integrity', () => {
  it('orders the journey 0 → 5 with Settings as Step 0 Foundation', () => {
    expect(GET_STARTED_STAGES.map((s) => s.stepNumber)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(GET_STARTED_STAGES.map((s) => s.phase)).toEqual(['Foundation', 'Find', 'Fund', 'Execute', 'Pitch', 'Monitor']);
    expect(GET_STARTED_STAGES[0].modules.map((m) => m.route)).toEqual(['/settings']);
    expect(GET_STARTED_STAGES[1].modules.map((m) => m.route)).toEqual(['/analyzer']);
    expect(GET_STARTED_STAGES[2].modules.map((m) => m.route)).toEqual(['/funding']);
    expect(GET_STARTED_STAGES[3].modules.map((m) => m.route)).toEqual(['/flips', '/developments', '/rentals']);
    expect(GET_STARTED_STAGES[4].modules.map((m) => m.route)).toEqual(['/proposal']);
    expect(GET_STARTED_STAGES[5].modules.map((m) => m.route)).toEqual(['/dashboard', '/tasks']);
  });

  it('splits Settings into Entity & Branding, Finance Defaults, Buy Box and Regional Benchmarks, each stating what it powers', () => {
    const settings = GET_STARTED_STAGES[0].modules[0];
    expect(settings.features.map((f) => f.title)).toEqual([
      '0a · Entity & Branding',
      '0b · Finance Defaults',
      '0c · Buy Box Hurdles',
      '0d · Regional Node Benchmarks',
    ]);
    settings.features.forEach((f) => expect(f.powers && f.powers.length).toBeTruthy());
    const finance = settings.features[1];
    const financeText = [finance.summary, ...finance.howTo].join(' ');
    expect(financeText).toContain('10.75%');
    expect(financeText).toContain('31%');
    expect(financeText).toMatch(/VAT-Exempt/);
    expect(financeText).toMatch(/commission/i);
  });

  it('gives every module a one-line purpose and 3–6 key features', () => {
    for (const stage of GET_STARTED_STAGES) {
      for (const mod of stage.modules) {
        expect(mod.purpose.trim().length).toBeGreaterThan(10);
        expect(mod.purpose).not.toContain('\n');
        expect(mod.features.length).toBeGreaterThanOrEqual(3);
        expect(mod.features.length).toBeLessThanOrEqual(6);
      }
    }
  });

  it('gives every feature exactly 3 non-empty How-to steps, an SA Pro Tip and a deep link', () => {
    for (const f of allFeatures) {
      expect(f.howTo).toHaveLength(3);
      f.howTo.forEach((step) => expect(step.trim().length).toBeGreaterThan(5));
      expect(f.proTip.trim().length).toBeGreaterThan(20);
      expect(f.href.startsWith('/')).toBe(true);
      expect(f.ctaLabel.trim().length).toBeGreaterThan(0);
    }
    expect(GO_LIVE_STEP.howTo).toHaveLength(3);
  });

  it('uses globally unique, non-empty checklist IDs', () => {
    const ids = getAllGuideStepIds();
    expect(ids.length).toBe(allFeatures.length + 1);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(id).toMatch(/^[a-z0-9-]+$/));
    expect(ids[ids.length - 1]).toBe(GO_LIVE_STEP.id);
  });

  it('only deep links to real routes, and every #anchor exists as an id on the target page', () => {
    const allHrefs = [
      ...allFeatures.map((f) => f.href),
      ...GET_STARTED_STAGES.flatMap((s) => s.modules.map((m) => m.route)),
    ];
    for (const href of allHrefs) {
      const { path: route, anchor } = parseGuideHref(href);
      expect(GUIDE_ROUTES, `unknown route in ${href}`).toContain(route);
      const source = pageSourceFor(route);
      if (anchor) {
        expect(source.includes(`id="${anchor}"`), `missing id="${anchor}" on ${route}`).toBe(true);
      }
    }
  });

  it('anchor ids are unique within each target page source', () => {
    const anchorsByRoute = new Map<string, Set<string>>();
    for (const f of allFeatures) {
      const { path: route, anchor } = parseGuideHref(f.href);
      if (!anchor) continue;
      if (!anchorsByRoute.has(route)) anchorsByRoute.set(route, new Set());
      anchorsByRoute.get(route)!.add(anchor);
    }
    for (const [route, anchors] of anchorsByRoute) {
      const source = pageSourceFor(route);
      for (const anchor of anchors) {
        expect(source.split(`id="${anchor}"`).length - 1, `${anchor} on ${route}`).toBe(1);
      }
    }
  });

  it('encourages demo-data practice and explains Clear Demo as the final Go Live step', () => {
    expect(GO_LIVE_STEP.title).toMatch(/Go Live/);
    expect(GO_LIVE_STEP.howTo.join(' ')).toMatch(/Clear Demo/);
  });

  it('documents Sheriff & Private Auctions in Step 1 (Find) using live UI labels and Rule 68 pro tip', () => {
    expect(GUIDE_ROUTES).toContain('/auctions');
    const analyzerMod = GET_STARTED_STAGES[1].modules[0];
    const auctionsFeature = analyzerMod.features.find((f) => f.id === 'analyzer-auctions');
    expect(auctionsFeature).toBeDefined();
    expect(auctionsFeature!.title).toBe('Sheriff & Private Auctions');
    expect(auctionsFeature!.href).toBe('/auctions');
    expect(auctionsFeature!.powers).toBeTruthy();

    const text = [
      auctionsFeature!.title,
      auctionsFeature!.summary,
      auctionsFeature!.powers!,
      ...auctionsFeature!.howTo,
      auctionsFeature!.proTip,
    ].join(' ');
    expect(text).toContain('SA Auctions');
    expect(text).toContain('Analyze in Calculator');
    expect(text).toContain('High-Street Auction');
    expect(text).toContain('R40,000 + VAT');
    expect(text).not.toContain('—');
  });

  it('documents Developments Team Ledger, Export Team Excel (.xlsx), Public Deal Room, and Tasks sync', () => {
    const devMod = GET_STARTED_STAGES[3].modules.find((m) => m.id === 'developments');
    expect(devMod).toBeDefined();
    const devText = [
      devMod!.purpose,
      ...devMod!.features.flatMap((f) => [f.title, f.summary, ...f.howTo, f.proTip]),
    ].join(' ');
    expect(devText).toContain('Team Ledger');
    expect(devText).toContain('Export Team Excel (.xlsx)');
    expect(devText).toContain('/deal-room/[token]');

    const tasksMod = GET_STARTED_STAGES[5].modules.find((m) => m.id === 'tasks');
    const tasksCreate = tasksMod?.features.find((f) => f.id === 'tasks-create');
    expect(tasksCreate).toBeDefined();
    expect([tasksCreate!.summary, ...tasksCreate!.howTo].join(' ')).toContain('Sync to /tasks');
  });

  it('documents Rental Portfolio Open-Day Applicants & Waitlist and Place Tenant workflow', () => {
    const rentalsMod = GET_STARTED_STAGES[3].modules.find((m) => m.id === 'rentals');
    expect(rentalsMod).toBeDefined();
    const rentalsText = rentalsMod!.features
      .flatMap((f) => [f.title, f.summary, ...f.howTo, f.proTip])
      .join(' ');
    expect(rentalsText).toContain('Applicants / Waitlist');
    expect(rentalsText).toContain('Place Tenant');
  });

  it('documents Portfolio Groups, Manager Delegation, Approvals, and Commission Invoices without vendor jargon', () => {
    const rentalsMod = GET_STARTED_STAGES[3].modules.find((m) => m.id === 'rentals');
    expect(rentalsMod).toBeDefined();
    const byId = new Map(rentalsMod!.features.map((f) => [f.id, f]));

    const groupsCard = byId.get('rentals-groups-delegation');
    const approvalsCard = byId.get('rentals-manager-approvals-commission');
    expect(groupsCard).toBeDefined();
    expect(approvalsCard).toBeDefined();

    const combined = [
      groupsCard!.title,
      groupsCard!.summary,
      ...groupsCard!.howTo,
      groupsCard!.proTip,
      approvalsCard!.title,
      approvalsCard!.summary,
      ...approvalsCard!.howTo,
      approvalsCard!.proTip,
    ].join(' ');

    expect(combined).toContain('Portfolio Group');
    expect(combined).toContain('Delegate Group');
    expect(combined).toContain('Manager Activity');
    expect(combined).toContain('Commission Invoices');
    expect(combined).not.toMatch(/\b(Supabase|Zustand|Resend)\b/i);
  });

  it('uses plain-spoken terminology and omits internal spec/vendor jargon across the guide', () => {
    const byId = new Map(allFeatures.map((f) => [f.id, f]));

    expect(byId.get('flips-holding-burn')?.title).toBe('Holding Costs & Delays');
    expect(byId.get('rentals-tenant-statements')?.title).toBe('Tenant Statements & Portal');

    const smartImport = byId.get('rentals-smart-import')!;
    expect(smartImport.howTo[0]).toContain('no AI key needed for standard statements');
    expect(smartImport.howTo[1]).toContain('optional AI key');

    const proposalPdf = byId.get('proposal-export-pdf')!;
    expect(proposalPdf.howTo[2]).toContain('Copy the WhatsApp pitch summary');

    const tasksCreate = byId.get('tasks-create')!;
    expect(tasksCreate.howTo[1]).not.toContain('—');

    const calendarSync = byId.get('tasks-calendar-sync')!;
    const calendarText = [calendarSync.summary, ...calendarSync.howTo, calendarSync.proTip].join(' ');
    expect(calendarText).not.toContain('RFC 5545');
    expect(calendarText).not.toMatch(/\bghost\b/i);
    expect(calendarText).not.toMatch(/\bseamlessly\b/i);

    expect(GO_LIVE_STEP.proTip).not.toContain('Supabase');
    expect(GO_LIVE_STEP.proTip).toContain('real-time background cloud sync');
  });

  it('documents Share Read-Only Books with Your Accountant in Step 5 Dashboard without vendor jargon or em dashes', () => {
    const dashboardMod = GET_STARTED_STAGES[5].modules.find((m) => m.id === 'dashboard');
    expect(dashboardMod).toBeDefined();
    const acctCard = dashboardMod!.features.find((f) => f.id === 'dashboard-accountant-workbench');
    expect(acctCard).toBeDefined();
    expect(acctCard!.title).toBe('Share Read-Only Books with Your Accountant');
    expect(acctCard!.href).toBe('/settings#settings-accountant');

    const text = [
      acctCard!.title,
      acctCard!.summary,
      ...acctCard!.howTo,
      acctCard!.proTip,
    ].join(' ');
    expect(text).toContain('Accountant Access');
    expect(text).toContain('Client Books');
    expect(text).toContain('Accountant Queries');
    expect(text).toContain('Export Audit Log');
    expect(text).not.toMatch(/\b(Supabase|Zustand|Resend)\b/i);
    expect(text).not.toContain('—');
  });
});

describe('guide helpers', () => {
  it('parseGuideHref splits path and anchor', () => {
    expect(parseGuideHref('/settings#settings-finance')).toEqual({ path: '/settings', anchor: 'settings-finance' });
    expect(parseGuideHref('/tasks')).toEqual({ path: '/tasks', anchor: null });
    expect(parseGuideHref('/dashboard#dashboard-kpis')).toEqual({ path: '/dashboard', anchor: 'dashboard-kpis' });
    expect(parseGuideHref('/flips#')).toEqual({ path: '/flips', anchor: null });
  });

  it('countCompletedGuideSteps ignores unknown/stale IDs and duplicates', () => {
    const [first, second] = getAllGuideStepIds();
    expect(countCompletedGuideSteps([])).toBe(0);
    expect(countCompletedGuideSteps([first, 'removed-old-step', first])).toBe(1);
    expect(countCompletedGuideSteps([first, second])).toBe(2);
    expect(countCompletedGuideSteps(getAllGuideStepIds())).toBe(getAllGuideStepIds().length);
  });
});
