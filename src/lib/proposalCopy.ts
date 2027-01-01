import {
  DealSource,
  DealStrategy,
  ProposalCopyOverrides,
  ProposalStrategyKey,
} from '@/types';
import type {
  SynthesizedRiskMitigantItem,
  SynthesizedStrengthItem,
} from '@/lib/calculations/proposalIntelligence';
import { formatZAR } from '@/lib/formatters';

export const PROPOSAL_STRATEGY_KEYS: readonly ProposalStrategyKey[] = [
  'flip',
  'rental',
  'brrrr',
  'development',
] as const;

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/**
 * Counts how many override fields are actively customized on a single deal.
 * Counts each scalar/array field as 1, plus 1 per customized strategy key in strategyIntro.
 */
export function countProposalOverrides(overrides?: ProposalCopyOverrides | null): number {
  if (!overrides) return 0;
  let count = 0;
  if (typeof overrides.executiveSummary === 'string') count += 1;
  if (
    typeof overrides.dealThesisQuote === 'string' &&
    overrides.dealThesisQuote.trim().length > 0
  ) {
    count += 1;
  }
  if (typeof overrides.sponsorMandate === 'string') count += 1;
  if (Array.isArray(overrides.customStrengths)) count += 1;
  if (Array.isArray(overrides.customMitigants)) count += 1;
  if (
    typeof overrides.customConditionsNote === 'string' &&
    overrides.customConditionsNote.trim().length > 0
  ) {
    count += 1;
  }
  if (isPlainObject(overrides.strategyIntro)) {
    for (const key of PROPOSAL_STRATEGY_KEYS) {
      if (typeof overrides.strategyIntro[key] === 'string') {
        count += 1;
      }
    }
  }
  return count;
}

export function hasActiveProposalOverrides(overrides?: ProposalCopyOverrides | null): boolean {
  return countProposalOverrides(overrides) > 0;
}

/**
 * Normalizes a single ProposalCopyOverrides entry:
 * - Drops undefined keys and empty strategyIntro maps
 * - Drops empty/whitespace-only customConditionsNote
 * - Returns undefined if no active override fields remain
 */
export function pruneProposalCopyOverrides(
  overrides: ProposalCopyOverrides
): ProposalCopyOverrides | undefined {
  const cleaned: ProposalCopyOverrides = {};

  if (typeof overrides.executiveSummary === 'string') {
    cleaned.executiveSummary = overrides.executiveSummary;
  }
  if (
    typeof overrides.dealThesisQuote === 'string' &&
    overrides.dealThesisQuote.trim().length > 0
  ) {
    cleaned.dealThesisQuote = overrides.dealThesisQuote;
  }
  if (typeof overrides.sponsorMandate === 'string') {
    cleaned.sponsorMandate = overrides.sponsorMandate;
  }
  if (Array.isArray(overrides.customStrengths)) {
    cleaned.customStrengths = [...overrides.customStrengths];
  }
  if (Array.isArray(overrides.customMitigants)) {
    cleaned.customMitigants = [...overrides.customMitigants];
  }
  if (
    typeof overrides.customConditionsNote === 'string' &&
    overrides.customConditionsNote.trim().length > 0
  ) {
    cleaned.customConditionsNote = overrides.customConditionsNote;
  }

  if (isPlainObject(overrides.strategyIntro)) {
    const nextStrategyIntro: Partial<Record<ProposalStrategyKey, string>> = {};
    for (const key of PROPOSAL_STRATEGY_KEYS) {
      const val = overrides.strategyIntro[key];
      if (typeof val === 'string') {
        nextStrategyIntro[key] = val;
      }
    }
    if (Object.keys(nextStrategyIntro).length > 0) {
      cleaned.strategyIntro = nextStrategyIntro;
    }
  }

  if (
    typeof overrides.facilityTermMonths === 'number' &&
    Number.isFinite(overrides.facilityTermMonths) &&
    overrides.facilityTermMonths >= 1
  ) {
    cleaned.facilityTermMonths = Math.min(360, Math.round(overrides.facilityTermMonths));
  }
  if (
    overrides.fundingPosition === 'first_charge' ||
    overrides.fundingPosition === 'second_charge'
  ) {
    cleaned.fundingPosition = overrides.fundingPosition;
  }
  if (
    overrides.drawdownMode === 'lump_sum' ||
    overrides.drawdownMode === 'phased_scurve'
  ) {
    cleaned.drawdownMode = overrides.drawdownMode;
  }

  const hasStructurerOverrides =
    cleaned.facilityTermMonths !== undefined ||
    cleaned.fundingPosition !== undefined ||
    cleaned.drawdownMode !== undefined;

  if (countProposalOverrides(cleaned) === 0 && !hasStructurerOverrides) {
    return undefined;
  }

  cleaned.updatedAt =
    typeof overrides.updatedAt === 'string' && overrides.updatedAt.trim().length > 0
      ? overrides.updatedAt
      : new Date().toISOString();

  return cleaned;
}

/**
 * Sanitizes an untrusted proposalOverridesByDealId record (e.g. from localStorage or Supabase JSONB).
 */
export function sanitizeProposalOverridesMap(
  raw: unknown
): Record<string, ProposalCopyOverrides> {
  if (!isPlainObject(raw)) return {};
  const result: Record<string, ProposalCopyOverrides> = {};

  for (const [dealId, entry] of Object.entries(raw)) {
    if (!dealId || !isPlainObject(entry)) continue;

    const candidate: ProposalCopyOverrides = {};
    if (typeof entry.executiveSummary === 'string') {
      candidate.executiveSummary = entry.executiveSummary;
    }
    if (typeof entry.dealThesisQuote === 'string') {
      candidate.dealThesisQuote = entry.dealThesisQuote;
    }
    if (typeof entry.sponsorMandate === 'string') {
      candidate.sponsorMandate = entry.sponsorMandate;
    }
    if (Array.isArray(entry.customStrengths)) {
      candidate.customStrengths = entry.customStrengths.filter(
        (item): item is string => typeof item === 'string'
      );
    }
    if (Array.isArray(entry.customMitigants)) {
      candidate.customMitigants = entry.customMitigants.filter(
        (item): item is string => typeof item === 'string'
      );
    }
    if (typeof entry.customConditionsNote === 'string') {
      candidate.customConditionsNote = entry.customConditionsNote;
    }
    if (isPlainObject(entry.strategyIntro)) {
      const intro: Partial<Record<ProposalStrategyKey, string>> = {};
      for (const key of PROPOSAL_STRATEGY_KEYS) {
        if (typeof entry.strategyIntro[key] === 'string') {
          intro[key] = entry.strategyIntro[key] as string;
        }
      }
      candidate.strategyIntro = intro;
    }
    if (
      typeof entry.facilityTermMonths === 'number' &&
      Number.isFinite(entry.facilityTermMonths) &&
      entry.facilityTermMonths >= 1
    ) {
      candidate.facilityTermMonths = Math.min(360, Math.round(entry.facilityTermMonths));
    }
    if (
      entry.fundingPosition === 'first_charge' ||
      entry.fundingPosition === 'second_charge'
    ) {
      candidate.fundingPosition = entry.fundingPosition;
    }
    if (
      entry.drawdownMode === 'lump_sum' ||
      entry.drawdownMode === 'phased_scurve'
    ) {
      candidate.drawdownMode = entry.drawdownMode;
    }
    if (typeof entry.updatedAt === 'string') {
      candidate.updatedAt = entry.updatedAt;
    }

    const pruned = pruneProposalCopyOverrides(candidate);
    if (pruned) {
      result[dealId] = pruned;
    }
  }

  return result;
}

/**
 * Referentially-stable helper to remove a dealId key from proposalOverridesByDealId on deal deletion.
 */
export function omitDealOverride(
  map: Record<string, ProposalCopyOverrides> | undefined,
  dealId: string
): Record<string, ProposalCopyOverrides> {
  const current = map || {};
  if (!(dealId in current)) return current;
  const next = { ...current };
  delete next[dealId];
  return next;
}

/**
 * Copies a deal's ProposalCopyOverrides to a newly promoted deal ID if present.
 */
export function cloneDealOverride(
  map: Record<string, ProposalCopyOverrides> | undefined,
  fromDealId: string,
  toDealId: string
): Record<string, ProposalCopyOverrides> {
  const current = map || {};
  const existing = current[fromDealId];
  if (!existing || !toDealId) return current;
  const cloned = sanitizeProposalOverridesMap({
    [toDealId]: {
      ...JSON.parse(JSON.stringify(existing)),
      updatedAt: new Date().toISOString(),
    },
  })[toDealId];
  if (!cloned) return current;
  return {
    ...current,
    [toDealId]: cloned,
  };
}

/**
 * Parses `"Title: Detail"` strings for Section 1B custom strengths/mitigants.
 */
export function parseColonBullet(text: string): { title?: string; detail: string } {
  const trimmed = text.trim();
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx > 0 && colonIdx < trimmed.length - 1) {
    const title = trimmed.slice(0, colonIdx).trim();
    const detail = trimmed.slice(colonIdx + 1).trim();
    if (title.length > 0 && detail.length > 0) {
      return { title, detail };
    }
  }
  return { detail: trimmed };
}

export function toProposalStrategyKey(
  pitchStrategy: DealStrategy,
  isDevelopment: boolean
): ProposalStrategyKey {
  if (isDevelopment || pitchStrategy === 'Development') return 'development';
  if (pitchStrategy === 'Flip') return 'flip';
  if (pitchStrategy === 'BRRRR') return 'brrrr';
  return 'rental';
}

export function buildDefaultExecutiveSummaryText(deal: {
  address: string;
  city: string;
  source?: DealSource;
  type: string;
}): string {
  if (deal.source === 'Sheriff Auction') {
    return `The sponsor is acquiring ${deal.address}, ${deal.city} via High Court / Magistrates' Court Sale in Execution at a substantial discount below verified CMA valuation. Unlike private high-street auctions, Sheriff's commission is capped by statutory Rule 68 tariff (maximum R 46,000 incl. VAT), preserving equity while bridge/private funding secures the mandatory 10% fall-of-hammer deposit and balance guarantees.`;
  }
  if (deal.source === 'High-Street Auction') {
    return `The sponsor has secured competitive bidding position for ${deal.address}, ${deal.city} on auction block at a significant discount below open market valuation. Private equity / bridge funding will secure the mandatory 10% fall-of-hammer cash deposit and 21-day balance guarantees, unlocking rapid capital uplift through targeted value-add renovations.`;
  }
  if (deal.source === 'Distressed Sale / Repo') {
    return `The sponsor has negotiated an urgent distressed acquisition for ${deal.address}, ${deal.city} under bank foreclosure / distressed liquidation terms. All municipal Section 118 clearance arrears have been factored into the project outlay, creating substantial built-in equity from day one.`;
  }
  if (deal.source === 'iGrow Rentals') {
    return `The sponsor is acquiring brand-new turnkey sectional title development stock at ${deal.address}, ${deal.city}. Sourced directly via iGrow, this asset incurs R0 SARS Transfer Duty (VAT inclusive in developer price), qualifies for accelerated Section 13sex tax write-offs, and benefits from professional managing agent placement.`;
  }
  if (deal.source === 'Direct Owner') {
    return `The sponsor has proprietary off-market access to ${deal.address}, ${deal.city} through direct seller negotiation. Eliminating traditional estate agency commission overhead allows for deep pricing discounts and clean transactional settlement terms.`;
  }
  if (deal.type === 'rental') {
    return `The sponsor is pitching the seasoned, cash-flowing stabilized rental asset located at ${deal.address}, ${deal.city}. The property maintains strong in-place tenancy, generating predictable monthly yields with established municipal and body corporate records.`;
  }
  return `The sponsor has secured the high-value property located at ${deal.address}, ${deal.city} below market value via registered estate agent mandate. The asset presents an immediate opportunity to create substantial capital value through strategic modernization, leveraging verified trade suppliers (Builders Warehouse, Plumblink, Tile Africa) and experienced master contractors.`;
}

export function buildDefaultStrategyIntroText(params: {
  strategyKey: ProposalStrategyKey;
  isEviction?: boolean;
  totalHoldingDurationMonths: number;
  holdingDuration: number;
  totalHoldingReserve: number;
  evictionDelayDays?: number;
  evictionDelayMonths?: number;
  evictionDelayBurn?: number;
  monthlySiteSecurityZAR?: number;
  worksHoldingReserve?: number;
  projectionYears?: number;
  devDetails?: {
    totalCarryingCostZAR: number;
    preApprovalMonths: number;
    monthlyPreApprovalHoldingBurnZAR: number;
    totalPreApprovalCarryingCostZAR: number;
    constructionMonths: number;
    monthlyConstructionHoldingBurnZAR: number;
    totalConstructionCarryingCostZAR: number;
  };
}): string {
  if (params.strategyKey === 'development' && params.devDetails) {
    const d = params.devDetails;
    return `During municipal rezoning, SPLUMA approvals, and wet works construction, the site generates zero revenue. To eliminate insolvency and completion risk, the project capitalizes a two-stage carrying cost escrow of ${formatZAR(d.totalCarryingCostZAR)} across ${params.totalHoldingDurationMonths} months: Stage 1 (Pre-Approval & Rezoning: ${d.preApprovalMonths} Months @ ${formatZAR(d.monthlyPreApprovalHoldingBurnZAR)}/mo) carrying burn of ${formatZAR(d.totalPreApprovalCarryingCostZAR)}, followed by Stage 2 (Wet Works Construction: ${d.constructionMonths} Months @ ${formatZAR(d.monthlyConstructionHoldingBurnZAR)}/mo) carrying burn of ${formatZAR(d.totalConstructionCarryingCostZAR)}.`;
  }

  if (params.strategyKey === 'flip' && params.isEviction) {
    return `During legal eviction and construction cycles, the property generates zero revenue. To eliminate insolvency and completion risk, the project capitalizes an itemized carrying cost escrow of ${formatZAR(params.totalHoldingReserve)} spanning a compounded ${params.totalHoldingDurationMonths}-month horizon: Stage 1 (Legal Eviction Delay: ~${params.evictionDelayDays ?? 0} days / ${(params.evictionDelayMonths ?? 0).toFixed(1)} mos) carrying burn of ${formatZAR(params.evictionDelayBurn ?? 0)} (including ${formatZAR(params.monthlySiteSecurityZAR ?? 0)}/mo armed site security), followed by Stage 2 (Renovation & Fit-Out: ${params.holdingDuration} mos) carrying burn of ${formatZAR(params.worksHoldingReserve ?? 0)}.`;
  }

  if (params.strategyKey === 'flip' || params.strategyKey === 'development') {
    return `During the active stripout, construction, and staging cycle, the property generates zero tenant revenue. To eliminate insolvency and completion risk, the project capitalizes an itemized carrying cost escrow of ${formatZAR(params.totalHoldingReserve)} covering debt service, municipal rates, body corporate levies, and on-site builder risk insurance for the full ${params.holdingDuration}-month flip horizon.`;
  }

  if (params.strategyKey === 'brrrr') {
    return `The BRRRR (Buy, Rehab, Rent, Refinance, Repeat) strategy forces substantial capital appreciation through cosmetic and structural modernization. Upon tenant stabilization, a Tier-1 South African commercial bank issues a new long-term mortgage bond against the higher After-Repair Value (ARV). The cash proceeds from the bank bond are utilized to repay private investor capital in full, allowing the sponsor to retain the asset indefinitely with minimal to zero net equity trapped.`;
  }

  return `Projected asset valuation, net equity accumulation, and mortgage debt amortization schedule over a ${params.projectionYears ?? 20}-year holding horizon. Compounding rental income covers operating expenses and amortizes the outstanding mortgage bond principal to zero.`;
}

export function formatSynthesizedStrengthsToStrings(
  items: SynthesizedStrengthItem[]
): string[] {
  return items.map((i) => `${i.title}: ${i.detail}`);
}

export function formatSynthesizedMitigantsToStrings(
  items: SynthesizedRiskMitigantItem[]
): string[] {
  return items.map((i) => `${i.riskTitle}: ${i.mitigationDetail}`);
}

export type ProposalCopyTelemetryField =
  | 'executive_summary'
  | 'deal_thesis_quote'
  | 'sponsor_mandate'
  | 'strategy_intro'
  | 'custom_strengths'
  | 'custom_mitigants'
  | 'custom_conditions_note';

export type ProposalCopyLengthDelta = 'shorter' | 'similar' | 'longer';

export type ProposalCopyDealSource =
  | 'auction'
  | 'igrow'
  | 'direct_owner'
  | 'private_agent'
  | 'distressed_repo'
  | 'other';

export interface ProposalCopyOverrideSignal {
  field: ProposalCopyTelemetryField;
  lengthDelta: ProposalCopyLengthDelta;
}

export type ProposalCopyDefaultLengths = Partial<
  Record<ProposalCopyTelemetryField, number>
>;

export function normalizeProposalDealSource(
  source?: string | null
): ProposalCopyDealSource {
  switch (source) {
    case 'Sheriff Auction':
    case 'High-Street Auction':
      return 'auction';
    case 'iGrow Rentals':
      return 'igrow';
    case 'Direct Owner':
      return 'direct_owner';
    case 'Private Agent':
      return 'private_agent';
    case 'Distressed Sale / Repo':
      return 'distressed_repo';
    default:
      return 'other';
  }
}

function normalizeCopySlotString(value?: string): string {
  return (value ?? '').trim();
}

function normalizeCopySlotBullets(items?: string[]): string {
  return (items ?? [])
    .map((item) => item.trim())
    .filter(Boolean)
    .join(' ');
}

function computeCopyLengthDelta(
  nextLen: number,
  defaultLen: number
): ProposalCopyLengthDelta {
  if (defaultLen <= 0) return 'longer';
  // Integer comparison avoids IEEE 754 drift (e.g., 100 * 1.15 === 114.99999999999999)
  if (nextLen * 100 < defaultLen * 85) return 'shorter';
  if (nextLen * 100 > defaultLen * 115) return 'longer';
  return 'similar';
}

/**
 * Computes zero-text override signals for committed narrative copy changes.
 * Intentionally excludes financial structurer settings (facilityTermMonths,
 * fundingPosition, drawdownMode) and strategyIntro keys outside activeStrategyKey.
 */
export function diffCommittedProposalCopyOverrides(
  prev: ProposalCopyOverrides | undefined,
  next: ProposalCopyOverrides | undefined,
  activeStrategyKey: ProposalStrategyKey,
  defaultLengths: ProposalCopyDefaultLengths
): ProposalCopyOverrideSignal[] {
  const slots: Array<{
    field: ProposalCopyTelemetryField;
    prevText: string;
    nextText: string;
  }> = [
    {
      field: 'executive_summary',
      prevText: normalizeCopySlotString(prev?.executiveSummary),
      nextText: normalizeCopySlotString(next?.executiveSummary),
    },
    {
      field: 'deal_thesis_quote',
      prevText: normalizeCopySlotString(prev?.dealThesisQuote),
      nextText: normalizeCopySlotString(next?.dealThesisQuote),
    },
    {
      field: 'sponsor_mandate',
      prevText: normalizeCopySlotString(prev?.sponsorMandate),
      nextText: normalizeCopySlotString(next?.sponsorMandate),
    },
    {
      field: 'strategy_intro',
      prevText: normalizeCopySlotString(prev?.strategyIntro?.[activeStrategyKey]),
      nextText: normalizeCopySlotString(next?.strategyIntro?.[activeStrategyKey]),
    },
    {
      field: 'custom_strengths',
      prevText: normalizeCopySlotBullets(prev?.customStrengths),
      nextText: normalizeCopySlotBullets(next?.customStrengths),
    },
    {
      field: 'custom_mitigants',
      prevText: normalizeCopySlotBullets(prev?.customMitigants),
      nextText: normalizeCopySlotBullets(next?.customMitigants),
    },
    {
      field: 'custom_conditions_note',
      prevText: normalizeCopySlotString(prev?.customConditionsNote),
      nextText: normalizeCopySlotString(next?.customConditionsNote),
    },
  ];

  const signals: ProposalCopyOverrideSignal[] = [];
  for (const slot of slots) {
    if (slot.nextText.length === 0 || slot.nextText === slot.prevText) {
      continue;
    }
    signals.push({
      field: slot.field,
      lengthDelta: computeCopyLengthDelta(
        slot.nextText.length,
        defaultLengths[slot.field] ?? 0
      ),
    });
  }
  return signals;
}
