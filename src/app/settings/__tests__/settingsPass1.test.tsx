import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import fs from 'fs';
import path from 'path';
import SettingsPage from '../page';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { normalizeAiModel } from '@/lib/ai/modelConfig';
import NodeBenchmarkEditor, {
  sanitizeImportedNodeBenchmarksJson,
  buildNodeBenchmarksCsv,
} from '@/components/settings/NodeBenchmarkEditor';
import { ALL_INVESTMENT_NODES } from '@/lib/constants/investmentNodes';

vi.mock('next/navigation', () => ({
  useSearchParams: vi.fn(() => new URLSearchParams()),
  useRouter: vi.fn(() => ({ push: vi.fn(), replace: vi.fn() })),
  usePathname: vi.fn(() => '/settings'),
}));

describe('Settings Pass 1 — P0 & P1 Hardening', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  it('Bug #1: resetToDemoData wipes private entity, banking, and BYOK API key values and Settings wires external store re-sync', () => {
    usePortfolioStore.getState().updateInvestorProfile({
      entityName: 'Private Family Trust (Pty) Ltd',
      accountNumber: '99998888777',
    });
    usePortfolioStore.getState().updateAiSettings({
      provider: 'google',
      apiKey: 'AIzaSySecretKey123456789012345',
      model: 'gemini-3.1-pro',
    });

    expect(usePortfolioStore.getState().investorProfile.entityName).toBe('Private Family Trust (Pty) Ltd');
    expect(usePortfolioStore.getState().investorProfile.accountNumber).toBe('99998888777');
    expect(usePortfolioStore.getState().aiSettings.apiKey).toBe('AIzaSySecretKey123456789012345');

    usePortfolioStore.getState().resetToDemoData();
    expect(usePortfolioStore.getState().investorProfile.entityName).not.toBe('Private Family Trust (Pty) Ltd');
    expect(usePortfolioStore.getState().investorProfile.accountNumber).not.toBe('99998888777');
    expect(usePortfolioStore.getState().aiSettings.apiKey).toBe('');

    const settingsSource = fs.readFileSync(path.resolve(__dirname, '../page.tsx'), 'utf-8');
    expect(settingsSource).toContain('hydrateFormFromStore(investorProfile, aiSettings);');
    expect(settingsSource).toContain('markSignedOut();');
    expect(settingsSource).toContain('hydrateFormFromStore(freshState.investorProfile, freshState.aiSettings);');
  });

  it('Bug #8: normalizeAiModel respects google provider instead of defaulting to claude-sonnet-5', () => {
    expect(normalizeAiModel('', 'google')).toBe('gemini-3.1-pro');
    expect(normalizeAiModel('claude-3-5-sonnet-20241022', 'google')).toBe('gemini-3.1-pro');
    expect(normalizeAiModel('', 'anthropic')).toBe('claude-sonnet-5');
  });

  it('Bug #9 & #10: preserves 0% commission/prime rate via ?? and renders Transmission only once', () => {
    usePortfolioStore.getState().updateInvestorProfile({
      defaultPrimeRatePercent: 0,
      defaultAgentCommissionPercent: 0,
    });
    const html = renderToString(<SettingsPage />);
    const transmissionCount = (html.match(/<option value="Transmission">/g) || []).length;
    expect(transmissionCount).toBe(1);

    const settingsSource = fs.readFileSync(path.resolve(__dirname, '../page.tsx'), 'utf-8');
    expect(settingsSource).toContain('investorProfile.defaultPrimeRatePercent ?? 10.75');
    expect(settingsSource).toContain('investorProfile.defaultAgentCommissionPercent ?? 5.0');
  });

  it('Bugs #4, #5, #7: removes racing profiles.update, tracks defaultPreSalesHurdle in isDirty, and routes #settings-node-benchmarks', () => {
    const settingsSource = fs.readFileSync(path.resolve(__dirname, '../page.tsx'), 'utf-8');
    expect(settingsSource).not.toContain(".from('profiles')\n        .update(");
    expect(settingsSource).not.toContain(".from('profiles').update(");
    expect(settingsSource).toContain("hash.includes('settings-node-benchmarks')");
    expect(settingsSource).toContain('defaultPreSalesHurdle,');
  });

  it('Bug #13: sanitizeImportedNodeBenchmarksJson rejects invalid structures, unknown IDs, bad types, and inverted ranges', () => {
    const validNodeId = ALL_INVESTMENT_NODES[0].id;

    expect(() => sanitizeImportedNodeBenchmarksJson([])).toThrow();
    expect(() => sanitizeImportedNodeBenchmarksJson('not-an-object')).toThrow();
    expect(() => sanitizeImportedNodeBenchmarksJson({ unknown_corridor_999: { typicalVacancyPercent: 5 } })).toThrow();
    expect(() =>
      sanitizeImportedNodeBenchmarksJson({
        [validNodeId]: {
          typicalVacancyPercent: 'hack',
          grossYieldRangePercent: [14, 8], // inverted
          pricePerSqmRangeZAR: [30000, 10000], // inverted
        },
      })
    ).toThrow();

    const sanitized = sanitizeImportedNodeBenchmarksJson({
      version: '1.0',
      customNodeBenchmarks: {
        [validNodeId]: {
          grossYieldRangePercent: [9.5, 12.0],
          typicalVacancyPercent: 4.5,
          typicalCapitalGrowthPercent: 6.0,
          pricePerSqmRangeZAR: [18000, 26000],
          centsInRandAnnual: 0.92,
          source: 'TPN Q4 2026',
          asOfDate: '2026-12',
        },
        bogus_key: { typicalVacancyPercent: 1 },
      },
    });

    expect(Object.keys(sanitized)).toEqual([validNodeId]);
    expect(sanitized[validNodeId].grossYieldRangePercent).toEqual([9.5, 12.0]);
    expect(sanitized[validNodeId].typicalVacancyPercent).toBe(4.5);
    expect(sanitized[validNodeId].centsInRandAnnual).toBe(0.92);
    expect(sanitized[validNodeId].source).toBe('TPN Q4 2026');
  });

  it('Bug #13: buildNodeBenchmarksCsv prepends UTF-8 BOM and neutralizes formula injection in text cells', () => {
    const validNodeId = ALL_INVESTMENT_NODES[0].id;
    const csv = buildNodeBenchmarksCsv({
      [validNodeId]: {
        source: '=CMD("calc")',
        asOfDate: '+2026-12',
      },
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=CMD(\"\"calc\"\")");
    expect(csv).toContain("'+2026-12");

    const editorSource = fs.readFileSync(
      path.resolve(__dirname, '../../../components/settings/NodeBenchmarkEditor.tsx'),
      'utf-8'
    );
    expect(editorSource).not.toContain('window.confirm');
    expect(editorSource).toContain('ConfirmActionModal');
  });

  it('Pass 2 (#14-#20): aligns Max 1MB copy, removes fake token counter, dynamic privacy copy, and 0 off-palette classes', () => {
    const settingsSource = fs.readFileSync(path.resolve(__dirname, '../page.tsx'), 'utf-8');
    const editorSource = fs.readFileSync(
      path.resolve(__dirname, '../../../components/settings/NodeBenchmarkEditor.tsx'),
      'utf-8'
    );

    expect(settingsSource).toContain('PNG, JPG, or SVG (Max 1MB)');
    expect(settingsSource).not.toContain('0 tokens used in this browser session');
    expect(settingsSource).toContain("aiProvider === 'google' ? 'Google Gemini' : 'Anthropic'");
    expect(settingsSource).not.toMatch(/(purple|violet|blue|teal|cyan|orange|pink)-/);
    expect(editorSource).not.toMatch(/(indigo|sky|purple|violet|blue|teal|cyan|orange|pink)-/);
  });

  it('Collapses 35-corridor benchmarks by default, supports #settings-node-benchmarks deep-link, and renames Tab 3 to AI Extraction (Optional)', () => {
    const collapsedBaselineHtml = renderToString(
      <NodeBenchmarkEditor customNodeBenchmarks={{}} onChange={vi.fn()} />
    );
    expect(collapsedBaselineHtml).toContain('Regional Node Market Benchmarks (35 SA Corridors)');
    expect(collapsedBaselineHtml).toContain('All 35 Baseline Aligned');
    expect(collapsedBaselineHtml).toContain('Customize 35 Corridors');
    expect(collapsedBaselineHtml).toContain('aria-expanded="false"');
    expect(collapsedBaselineHtml).not.toContain('data-testid="export-benchmarks-csv-btn"');

    const validNodeId = ALL_INVESTMENT_NODES[0].id;
    const collapsedCustomHtml = renderToString(
      <NodeBenchmarkEditor
        customNodeBenchmarks={{ [validNodeId]: { typicalVacancyPercent: 5.5 } }}
        onChange={vi.fn()}
      />
    );
    expect(collapsedCustomHtml).toContain('1 Customized');
    expect(collapsedCustomHtml).toContain('bg-emerald-50');

    const expandedHtml = renderToString(
      <NodeBenchmarkEditor customNodeBenchmarks={{}} onChange={vi.fn()} defaultExpanded={true} />
    );
    expect(expandedHtml).toContain('Hide');
    expect(expandedHtml).toContain('aria-expanded="true"');
    expect(expandedHtml).toContain('data-testid="export-benchmarks-csv-btn"');
    expect(expandedHtml).toContain('Restore JSON');

    const settingsHtml = renderToString(<SettingsPage />);
    expect(settingsHtml).toContain('AI Extraction (Optional)');
    expect(settingsHtml).not.toContain('AI Extraction &amp; BYOK');
  });
});
