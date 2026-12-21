import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { INITIAL_MUNICIPAL_DIRECTORY } from '@/lib/store/initialData';
import { sanitizeSafeHttpUrl, sanitizeSafeExternalUrl } from '@/lib/utils/urlSanitizer';
import { FlipToRentalModal } from '@/components/flips/modals/FlipToRentalModal';
import MunicipalDirectoryModal from '@/components/rentals/MunicipalDirectoryModal';
import type { FlipProject, MunicipalContact } from '@/types';

const ssrDirectoryOverride = vi.hoisted<{ value: MunicipalContact[] | null }>(() => ({
  value: null,
}));

vi.mock('@/lib/store/usePortfolioStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/store/usePortfolioStore')>();
  const wrapped = Object.assign(
    (selector: (state: ReturnType<typeof actual.usePortfolioStore.getState>) => unknown) => {
      if (ssrDirectoryOverride.value) {
        return selector({
          ...actual.usePortfolioStore.getState(),
          municipalDirectory: ssrDirectoryOverride.value,
        });
      }
      return actual.usePortfolioStore(selector);
    },
    actual.usePortfolioStore
  ) as typeof actual.usePortfolioStore;
  return { ...actual, usePortfolioStore: wrapped };
});

describe('P2 verify-then-fix regressions (#2, #3, #5, #6)', () => {
  beforeEach(() => {
    usePortfolioStore.getState().resetToDemoData();
  });

  describe('#2 reopenFlip resets stale Sold / Awaiting Transfer phase', () => {
    it('resets currentPhase to Staging & Marketing when reopening a completed flip', () => {
      const store = usePortfolioStore.getState();
      const target = store.flips.find((f) => f.status !== 'Completed');
      expect(target).toBeDefined();

      store.markFlipAsCompleted(
        target!.id,
        3500000,
        750000,
        '2026-11-15',
        'Closed transfer'
      );

      const completed = usePortfolioStore.getState().flips.find((f) => f.id === target!.id)!;
      expect(completed.status).toBe('Completed');
      expect(completed.currentPhase).toBe('Sold / Awaiting Transfer');

      usePortfolioStore.getState().reopenFlip(target!.id);

      const reopened = usePortfolioStore.getState().flips.find((f) => f.id === target!.id)!;
      expect(reopened.status).toBe('Active');
      expect(reopened.currentPhase).toBe('Staging & Marketing');
      expect(reopened.actualSalePriceZAR).toBeUndefined();
      expect(reopened.soldDate).toBeUndefined();
    });

    it('preserves an existing active phase when reopening a partially graduated BTR flip', () => {
      const store = usePortfolioStore.getState();
      const target = store.flips[0];
      usePortfolioStore.setState({
        flips: store.flips.map((f) =>
          f.id === target.id
            ? {
                ...f,
                status: 'Active',
                currentPhase: 'Finishes & Tiling',
                graduatedUnitsCount: 1,
                linkedRentalPropertyId: 'rental-existing-btr',
              }
            : f
        ),
      });

      usePortfolioStore.getState().reopenFlip(target.id);

      const reopened = usePortfolioStore.getState().flips.find((f) => f.id === target.id)!;
      expect(reopened.status).toBe('Active');
      expect(reopened.currentPhase).toBe('Finishes & Tiling');
    });
  });

  describe('#3 FlipToRentalModal breakdown sub-cards display real values', () => {
    const sampleFlip: FlipProject = {
      id: 'flip-breakdown-test',
      title: 'Test BRRRR Flip',
      address: '10 Main Road',
      city: 'Johannesburg',
      purchaseDate: '2026-06-01',
      purchasePriceZAR: 1500000,
      acquisitionCostsZAR: 95000,
      baselineRenovationBudgetZAR: 250000,
      estimatedDurationMonths: 6,
      monthlyHoldingCostZAR: 18000,
      targetExitPriceZAR: 2400000,
      targetCompletionDate: '2026-12-01',
      currentPhase: 'Staging & Marketing',
      boq: [],
      linkedFundingIds: [],
      status: 'Active',
    };

    it('renders explicit BOQ and holding props when passed', () => {
      const html = renderToStaticMarkup(
        <FlipToRentalModal
          isOpen={true}
          flip={sampleFlip}
          totalAllInCostZAR={1953000}
          totalBOQActual={250000}
          totalHoldingCost={108000}
          flipHoldingMonths={6}
          onClose={vi.fn()}
          onConverted={vi.fn()}
        />
      );

      expect(html).toContain('Holding (6 mos)');
      expect(html).toMatch(/R\s?250\s?000/);
      expect(html).toMatch(/R\s?108\s?000/);
    });

    it('falls back to calculateFlipFinancials when breakdown props are omitted', () => {
      const html = renderToStaticMarkup(
        <FlipToRentalModal
          isOpen={true}
          flip={sampleFlip}
          totalAllInCostZAR={1953000}
          onClose={vi.fn()}
          onConverted={vi.fn()}
        />
      );

      expect(html).toContain('Holding (6 mos)');
      expect(html).toMatch(/R\s?250\s?000/);
      expect(html).toMatch(/R\s?108\s?000/);
    });
  });

  describe('#5 URL sanitization for MeterReadingsModal & MunicipalDirectoryModal', () => {
    it('keeps sanitizeSafeHttpUrl strict and allows bare domains via sanitizeSafeExternalUrl', () => {
      expect(sanitizeSafeHttpUrl('https://joburg.org.za')).toBe('https://joburg.org.za');
      expect(sanitizeSafeHttpUrl('http://example.co.za/photo.jpg')).toBe('http://example.co.za/photo.jpg');
      expect(sanitizeSafeHttpUrl('www.joburg.org.za')).toBeUndefined();
      expect(sanitizeSafeHttpUrl('javascript:alert(1)')).toBeUndefined();
      expect(sanitizeSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();

      expect(sanitizeSafeExternalUrl('https://joburg.org.za')).toBe('https://joburg.org.za');
      expect(sanitizeSafeExternalUrl('www.joburg.org.za')).toBe('https://www.joburg.org.za');
      expect(sanitizeSafeExternalUrl('joburg.org.za/rates')).toBe('https://joburg.org.za/rates');
      expect(sanitizeSafeExternalUrl('javascript:alert(1)')).toBeUndefined();
      expect(sanitizeSafeExternalUrl('data:text/html,boom')).toBeUndefined();
      expect(sanitizeSafeExternalUrl('vbscript:msgbox(1)')).toBeUndefined();
      expect(sanitizeSafeExternalUrl('//evil.example/phish')).toBeUndefined();
      expect(sanitizeSafeExternalUrl('file:///etc/passwd')).toBeUndefined();
      expect(sanitizeSafeExternalUrl('https://bad.example/\nnewline')).toBeUndefined();
    });

    it('keeps all built-in SA municipal directory websites clickable', () => {
      for (const muni of INITIAL_MUNICIPAL_DIRECTORY) {
        if (muni.website) {
          expect(sanitizeSafeHttpUrl(muni.website)).toBe(muni.website);
          expect(sanitizeSafeExternalUrl(muni.website)).toBe(muni.website);
        }
      }
    });

    it('renders normalized bare-domain portals and suppresses unsafe javascript: links in MunicipalDirectoryModal', () => {
      ssrDirectoryOverride.value = [
        ...INITIAL_MUNICIPAL_DIRECTORY,
        {
          id: 'muni-bare-test',
          municipalityName: 'Bare Domain Test Muni',
          shortCode: 'BDM',
          revenueEmail: 'rev@bare.gov.za',
          website: 'www.baremuni.gov.za',
          isCustom: true,
        },
        {
          id: 'muni-unsafe-test',
          municipalityName: 'Unsafe Scheme Test Muni',
          shortCode: 'USM',
          revenueEmail: 'rev@unsafe.gov.za',
          website: 'javascript:alert(1)',
          isCustom: true,
        },
      ];

      let html = '';
      try {
        html = renderToStaticMarkup(
          <MunicipalDirectoryModal isOpen={true} onClose={vi.fn()} />
        );
      } finally {
        ssrDirectoryOverride.value = null;
      }

      expect(html).toContain('href="https://www.baremuni.gov.za"');
      expect(html.toLowerCase()).not.toContain('href="javascript:');
      expect(html).toContain('href="https://joburg.org.za"');
    });

    it('sanitizes reading.photoUrl in MeterReadingsModal', () => {
      const meterPath = path.resolve(process.cwd(), 'src/components/rentals/MeterReadingsModal.tsx');
      const source = fs.readFileSync(meterPath, 'utf8');
      expect(source).toContain('sanitizeSafeHttpUrl(reading.photoUrl)');
      expect(source).not.toContain('href={reading.photoUrl}');
    });
  });

  describe('#6 Analyzer inline Day-1 Outlay Breakdown includes PIE Act eviction reserve', () => {
    it('renders a PIE Act Eviction chip gated on calculatedMetrics.evictionLegalCostZAR', () => {
      const analyzerPath = path.resolve(process.cwd(), 'src/app/analyzer/page.tsx');
      const source = fs.readFileSync(analyzerPath, 'utf8');
      expect(source).toContain('(calculatedMetrics.evictionLegalCostZAR ?? 0) > 0');
      expect(source).toContain('PIE Act Eviction:');
    });
  });
});
