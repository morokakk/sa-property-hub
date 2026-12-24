import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import posthog from 'posthog-js';
import { trackPrivacySafeEvent, sanitizeTelemetryProperties } from '@/lib/analytics/posthogClient';

vi.mock('posthog-js', () => ({
  default: {
    __loaded: true,
    init: vi.fn(),
    capture: vi.fn(),
    register: vi.fn(),
    reset: vi.fn(),
    identify: vi.fn(),
  },
}));

const BLOCKED_KEY_SUBSTRING_REGEX =
  /(zar|price|rent|amount|value|balance|address|email|phone|tenant|lender|attorney|name|token|api_?key|secret|password|bank|account|landlord)/i;

function expectPopiaSafePayload(
  eventName: string,
  payload: Record<string, string | number | boolean | null>
) {
  for (const [key, value] of Object.entries(payload)) {
    if (!key.startsWith('$')) {
      expect(
        BLOCKED_KEY_SUBSTRING_REGEX.test(key),
        `Blocked sensitive key "${key}" found in event "${eventName}"`
      ).toBe(false);
    }
    expect(['string', 'number', 'boolean'].includes(typeof value) || value === null).toBe(true);
  }
}

function readSource(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf-8');
}

describe('POPIA-Safe POC Telemetry Events (Metrics 1–5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (posthog as unknown as { __loaded?: boolean }).__loaded = true;
  });

  it('passes all 5 POC metric event schemas cleanly through trackPrivacySafeEvent with zero PII/ZAR and zero dropped keys', () => {
    const events: Array<[string, Record<string, string | number | boolean | null>]> = [
      // Metric 1: Capital-Raising Conversion
      ['proposal_exported', { format: 'pdf', dealType: 'flip', hasTargetRaise: true }],
      ['proposal_exported', { format: 'whatsapp', dealType: 'opportunity', hasTargetRaise: false }],
      [
        'funding_facility_created',
        { linkedDealType: 'development', fundingType: 'Private Lender', hasMilestones: true },
      ],
      // Metric 2: Rental & Project Operations Retention
      ['lease_payment_logged', { isMultiLet: true, hasPaymentRef: true }],
      ['utility_reconciled', { hasSubMeter: true, hasDispute: false, method: 'ai_ocr' }],
      ['utility_reconciled', { hasSubMeter: false, hasDispute: true, method: 'regex' }],
      ['utility_reconciled', { hasSubMeter: true, hasDispute: true, method: 'manual' }],
      ['boq_drawdown_updated', { milestonePhase: 'First Fix / Wet Works', hasOverrun: true }],
      ['statement_link_shared', { channel: 'copy_link', isCloudSynced: true }],
      ['statement_link_shared', { channel: 'email_and_copy', isCloudSynced: true }],
      ['statement_link_shared', { channel: 'whatsapp_fallback', isCloudSynced: false }],
      // Metric 3: Cross-Module Completion Rates
      ['flip_project_saved', { mode: 'create', hasBoqItems: false }],
      ['development_project_saved', { mode: 'edit', unitCount: 12 }],
      [
        'rental_property_saved',
        { mode: 'create', isMultiLet: true, hasVettingScorecard: false },
      ],
      // Metric 4: Auction Gate Conversion & Directory Engagement
      ['auction_gate_viewed', { isAuthenticated: false, upcomingListingCount: 14 }],
      ['auction_gate_cta_clicked', { target: 'sign_in_unlock' }],
      [
        'auction_listing_analyzed',
        { channel: 'Sheriff Auction', reserveStatus: 'Reserve Set' },
      ],
      [
        'auction_listing_saved',
        { channel: 'High-Street Auction', reserveStatus: 'No Reserve' },
      ],
      // Metric 5: Batch-to-Pipeline Promotion Rate
      [
        'batch_scout_parsed',
        { totalRows: 42, buyBoxWinnerCount: 7, hasDistressedRows: true, strategy: 'BRRRR' },
      ],
      [
        'batch_scout_promoted',
        { importedCount: 5, totalRowsInBatch: 42, usedArrearsBuffer: true, strategy: 'BRRRR' },
      ],
      [
        'batch_scout_single_analyzed',
        { channel: 'Sheriff Auction', meetsBuyBox: true },
      ],
    ];

    for (const [eventName, payload] of events) {
      expectPopiaSafePayload(eventName, payload);
      trackPrivacySafeEvent(eventName, payload);
      expect(posthog.capture).toHaveBeenLastCalledWith(eventName, payload);
    }
  });

  it('Metric 1: wires proposal_exported in proposal/page.tsx and funding_facility_created only on create in AddFundingModal.tsx', () => {
    const proposalSrc = readSource('src/app/proposal/page.tsx');
    expect(proposalSrc).toContain("trackPrivacySafeEvent('proposal_exported'");
    expect(proposalSrc).toContain("trackProposalExported('pdf')");
    expect(proposalSrc).toContain("trackProposalExported('whatsapp')");
    expect(proposalSrc).toContain('hasTargetRaise: capitalRequested > 0');

    const fundingModalSrc = readSource('src/components/funding/AddFundingModal.tsx');
    expect(fundingModalSrc).toContain("trackPrivacySafeEvent('funding_facility_created'");
    expect(fundingModalSrc).toContain('linkedDealType');
    expect(fundingModalSrc).toContain('fundingType');
    expect(fundingModalSrc).toContain('hasMilestones');

    // Ensure funding_facility_created is emitted AFTER the editingFacility early-return branch
    const editBranchIdx = fundingModalSrc.indexOf('if (editingFacility)');
    const emitIdx = fundingModalSrc.indexOf("trackPrivacySafeEvent('funding_facility_created'");
    expect(editBranchIdx).toBeGreaterThan(-1);
    expect(emitIdx).toBeGreaterThan(editBranchIdx);
    const editSection = fundingModalSrc.slice(editBranchIdx, emitIdx);
    expect(editSection).toContain('return;');
  });

  it('Metric 2: wires lease_payment_logged, utility_reconciled, boq_drawdown_updated, and statement_link_shared without removing existing events', () => {
    const rentalsPageSrc = readSource('src/app/rentals/page.tsx');
    expect(rentalsPageSrc).toContain("trackPrivacySafeEvent('lease_payment_logged'");
    expect(rentalsPageSrc).toContain('isMultiLet');
    expect(rentalsPageSrc).toContain('hasPaymentRef');

    const rentalHookSrc = readSource('src/hooks/rentals/useRentalPortfolio.ts');
    expect(rentalHookSrc).toContain("trackPrivacySafeEvent('lease_payment_logged'");
    expect(rentalHookSrc).toContain("trackPrivacySafeEvent('rental_property_saved'");
    expect(rentalHookSrc).toContain('hasVettingScorecard');

    const stmtUploadSrc = readSource('src/components/rentals/StatementUploadModal.tsx');
    expect(stmtUploadSrc).toContain("trackPrivacySafeEvent('utility_reconciled'");
    expect(stmtUploadSrc).toContain("'ai_ocr'");
    expect(stmtUploadSrc).toContain("'regex'");

    const unifiedModalSrc = readSource('src/components/rentals/UnifiedPdfVerificationModal.tsx');
    expect(unifiedModalSrc).toContain("trackPrivacySafeEvent('utility_reconciled'");

    const meterModalSrc = readSource('src/components/rentals/MeterReadingsModal.tsx');
    expect(meterModalSrc).toContain("trackPrivacySafeEvent('utility_reconciled'");
    expect(meterModalSrc).toContain("method: 'manual'");

    const tenantStmtSrc = readSource('src/components/rentals/TenantStatement.tsx');
    expect(tenantStmtSrc).toContain("trackPrivacySafeEvent('utility_reconciled'");
    expect(tenantStmtSrc).toContain("trackPrivacySafeEvent('statement_link_shared'");
    expect(tenantStmtSrc).toContain("channel: 'copy_link'");
    expect(tenantStmtSrc).toContain("channel: 'email_and_copy'");
    expect(tenantStmtSrc).toContain("channel: 'whatsapp_fallback'");
    expect(tenantStmtSrc).toContain('isCloudSyncedOverride: false');
    expect(tenantStmtSrc).toContain('onClick={() => {\n                  void handleCopyWhatsApp();\n                }}');
    // Preserve existing statement_pdf_generated
    expect(tenantStmtSrc).toContain("trackPrivacySafeEvent('statement_pdf_generated'");

    const stmtViewerSrc = readSource('src/components/statements/TenantStatementViewer.tsx');
    expect(stmtViewerSrc).toContain("trackPrivacySafeEvent('statement_pdf_generated'");

    const flipsPageSrc = readSource('src/app/flips/page.tsx');
    expect(flipsPageSrc).toContain("trackPrivacySafeEvent('boq_drawdown_updated'");
    expect(flipsPageSrc).toContain("trackPrivacySafeEvent('flip_project_saved'");

    const boqModalSrc = readSource('src/components/flips/modals/AddBOQItemModal.tsx');
    expect(boqModalSrc).toContain("trackPrivacySafeEvent('boq_drawdown_updated'");
  });

  it('Metric 3: emits development_project_saved in developments/page.tsx while preserving development_created in developmentSlice.ts', () => {
    const devPageSrc = readSource('src/app/developments/page.tsx');
    expect(devPageSrc).toContain("trackPrivacySafeEvent('development_project_saved'");
    expect(devPageSrc).toContain('unitCount');

    const devSliceSrc = readSource('src/lib/store/slices/developmentSlice.ts');
    expect(devSliceSrc).toContain("trackPrivacySafeEvent('development_created'");
  });

  it('Metric 4: wires Auctions gate and directory events while preserving data-testid attributes', () => {
    const auctionsSrc = readSource('src/app/auctions/page.tsx');
    expect(auctionsSrc).toContain('data-testid="auctions-locked-gate"');
    expect(auctionsSrc).toContain('data-testid="unlock-auctions-cta"');
    expect(auctionsSrc).toContain('gateViewedTrackedRef');
    expect(auctionsSrc).toContain("trackPrivacySafeEvent('auction_gate_viewed'");
    expect(auctionsSrc).toContain("trackPrivacySafeEvent('auction_gate_cta_clicked'");
    expect(auctionsSrc).toContain("trackPrivacySafeEvent('auction_listing_analyzed'");
    expect(auctionsSrc).toContain("trackPrivacySafeEvent('auction_listing_saved'");
    expect(auctionsSrc).toContain('isAuthenticated: false');
    expect(auctionsSrc).toContain('upcomingListingCount: upcomingTeaserCount');
    expect(auctionsSrc).toContain("target: 'sign_in_unlock'");
  });

  it('Metric 5: wires Batch Deal Scout parse, promote, and single-analyze events', () => {
    const batchSrc = readSource('src/components/analyzer/BatchDealScoutModal.tsx');
    expect(batchSrc).toContain("trackPrivacySafeEvent('batch_scout_parsed'");
    expect(batchSrc).toContain('totalRows: initialSummary.totalCount');
    expect(batchSrc).toContain('buyBoxWinnerCount: initialSummary.buyBoxWinnerCount');
    expect(batchSrc).toContain('hasDistressedRows: initialSummary.hasDistressedRows');
    expect(batchSrc).toContain("trackPrivacySafeEvent('batch_scout_promoted'");
    expect(batchSrc).toContain('importedCount: toImport.length');
    expect(batchSrc).toContain('totalRowsInBatch: summary.totalCount');
    expect(batchSrc).toContain('usedArrearsBuffer');
    expect(batchSrc).toContain("trackPrivacySafeEvent('batch_scout_single_analyzed'");
    expect(batchSrc).toContain('channel: row.input.source');
    expect(batchSrc).toContain('meetsBuyBox: Boolean(row.buyBox.meetsBuyBox)');
  });

  it('ensures sanitizeTelemetryProperties never strips $-prefixed system keys while stripping sensitive custom substrings', () => {
    const sanitized = sanitizeTelemetryProperties({
      $pathname: '/statement/uuid-1234',
      $current_url: 'https://moremela.co.za/deal-room/tok-999',
      $prev_pageview_pathname: '/auctions',
      purchasePriceZAR: 950000,
      tenantEmail: 'user@example.co.za',
      rentRollStatus: 'active', // contains "rent" -> stripped defensively
      lenderCount: 2, // contains "lender" -> stripped defensively
      attorneyRef: 'ATT-1', // contains "attorney" -> stripped defensively
      totalRows: 10,
      isMultiLet: false,
    });

    expect(sanitized).toEqual({
      $pathname: '/statement/[redacted_token]',
      $current_url: 'https://moremela.co.za/deal-room/[redacted_token]',
      $prev_pageview_pathname: '/auctions',
      totalRows: 10,
      isMultiLet: false,
    });
  });

  it('verifies no newly wired event emits blocked sensitive substrings', () => {
    const filesToScan = [
      'src/app/proposal/page.tsx',
      'src/components/funding/AddFundingModal.tsx',
      'src/app/rentals/page.tsx',
      'src/hooks/rentals/useRentalPortfolio.ts',
      'src/components/rentals/StatementUploadModal.tsx',
      'src/components/rentals/UnifiedPdfVerificationModal.tsx',
      'src/components/rentals/MeterReadingsModal.tsx',
      'src/components/rentals/TenantStatement.tsx',
      'src/app/flips/page.tsx',
      'src/components/flips/modals/AddBOQItemModal.tsx',
      'src/app/developments/page.tsx',
      'src/app/auctions/page.tsx',
      'src/components/analyzer/BatchDealScoutModal.tsx',
    ];

    const callRegex = /trackPrivacySafeEvent\(\s*'[^']+'\s*,\s*\{([^}]+)\}/g;
    for (const file of filesToScan) {
      const src = readSource(file);
      let match: RegExpExecArray | null;
      while ((match = callRegex.exec(src)) !== null) {
        const body = match[1];
        const keyMatches = body.matchAll(/(?:^|,)\s*([a-zA-Z_$][a-zA-Z0-9_$]*)\s*(?::|,|$)/g);
        for (const km of keyMatches) {
          const key = km[1];
          expect(
            BLOCKED_KEY_SUBSTRING_REGEX.test(key),
            `File ${file} passes blocked key "${key}" to trackPrivacySafeEvent`
          ).toBe(false);
        }
      }
    }
  });
});
