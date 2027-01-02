import type {
  RentalProperty,
  FlipProject,
  DevelopmentProject,
  OpportunityDeal,
  FundingSource,
  LocalSupplier,
  TaskItem,
  InvestorProfile,
  AnalyzerDraft,
  AiSettings,
  AnalyzerSectionId,
  ProposalCopyOverrides,
  MunicipalContact,
} from '@/types';
import { sanitizeProposalOverridesMap } from '@/lib/proposalCopy';
import {
  INITIAL_ANALYZER_DRAFT,
  EMPTY_ANALYZER_DRAFT,
  DEFAULT_AI_SETTINGS,
  INITIAL_MUNICIPAL_DIRECTORY,
} from '@/lib/store/initialData';
import { migrateNegativeArrearsToRental } from '@/lib/calculations/arrears';
import { isAutoSyncedTask } from '@/lib/store/utils/taskSync';

export const DEMO_RENTAL_IDS = new Set(['rental-1', 'rental-2', 'rental-3', 'rental-4']);

export function isDemoRentalProperty(propertyId?: string | null): boolean {
  if (!propertyId || typeof propertyId !== 'string') return false;
  return DEMO_RENTAL_IDS.has(propertyId) || propertyId.startsWith('demo-rental-');
}

export const DEMO_LEASE_IDS = new Set([
  'lease-1',
  'lease-2',
  'lease-3',
  'lease-4a',
  'lease-4b',
  'lease-4c',
  'lease-4c-prev',
]);

export function isDemoLeaseId(leaseId?: string | null): boolean {
  if (!leaseId || typeof leaseId !== 'string') return false;
  return DEMO_LEASE_IDS.has(leaseId) || leaseId.startsWith('demo-lease-');
}
export const DEMO_FLIP_IDS = new Set(['flip-1', 'flip-2', 'flip-3', 'flip-btr-tembisa']);
export const DEMO_DEV_IDS = new Set(['dev-1', 'dev-2']);
export const DEMO_DEVELOPMENT_IDS = DEMO_DEV_IDS;

export function isDemoDevelopment(devId?: string | null): boolean {
  if (!devId || typeof devId !== 'string') return false;
  return DEMO_DEV_IDS.has(devId) || devId.startsWith('demo-dev-');
}
export const DEMO_BOQ_IDS = new Set([
  'boq-1', 'boq-2', 'boq-3', 'boq-4', 'boq-5', 'boq-6', 'boq-7', 'boq-8',
  'boq-9', 'boq-10', 'boq-11', 'boq-12', 'boq-13', 'boq-14', 'boq-15', 'boq-16',
  'boq-tembisa-1', 'boq-tembisa-2', 'boq-tembisa-3', 'boq-tembisa-4', 'boq-tembisa-5',
]);
export const DEMO_OPP_IDS = new Set(['opp-1', 'opp-2', 'opp-3', 'opp-4', 'opp-5']);
export const DEMO_FUNDING_IDS = new Set([
  'fund-1', 'fund-2', 'fund-3', 'fund-dev-ferndale', 'fund-tuhf-kempton',
]);
export const DEMO_TASK_IDS = new Set([
  'task-1', 'task-2', 'task-3', 'task-4', 'task-5', 'task-6', 'task-7',
  'task-8', 'task-9',
  'task-agm-rental-1', 'task-agm-rental-2', 'task-agm-rental-3',
  'task-lease-expiry-lease-1',
  'task-rental-exit-insp-rental-2-lease-2',
  'task-rental-deposit-rental-4-lease-4c-prev',
  'task-flip-rcc-flip-2',
  'task-flip-exit-flip-2',
  'task-dev-approval-dev-1-sectionalTitleRegister',
  'task-dev-approval-dev-2-occupancyCertificate',
]);
export const DEMO_SUPPLIER_IDS = new Set([
  'sup-1', 'sup-2', 'sup-3', 'sup-4', 'sup-5', 'sup-6',
  'sup-7', 'sup-8', 'sup-9', 'sup-10',
]);

export interface DemoDetectablePortfolioState {
  rentals?: ReadonlyArray<Pick<RentalProperty, 'id'>>;
  flips?: ReadonlyArray<Pick<FlipProject, 'id'>>;
  developments?: ReadonlyArray<Pick<DevelopmentProject, 'id'>>;
  opportunities?: ReadonlyArray<Pick<OpportunityDeal, 'id'>>;
  funding?: ReadonlyArray<Pick<FundingSource, 'id'>>;
  tasks?: ReadonlyArray<Pick<TaskItem, 'id' | 'linkedEntity'>>;
}

export interface RemainingDemoItemCounts {
  rentals: number;
  flips: number;
  developments: number;
  opportunities: number;
  funding: number;
  tasks: number;
  total: number;
}

export function isDemoEntityId(entityId?: string | null): boolean {
  if (!entityId || typeof entityId !== 'string') return false;
  return (
    DEMO_RENTAL_IDS.has(entityId) ||
    DEMO_FLIP_IDS.has(entityId) ||
    DEMO_DEV_IDS.has(entityId) ||
    DEMO_OPP_IDS.has(entityId) ||
    DEMO_FUNDING_IDS.has(entityId)
  );
}

export function isDemoDealId(dealId?: string | null): boolean {
  if (!dealId || typeof dealId !== 'string') return false;
  return (
    DEMO_RENTAL_IDS.has(dealId) ||
    DEMO_FLIP_IDS.has(dealId) ||
    DEMO_DEV_IDS.has(dealId) ||
    DEMO_OPP_IDS.has(dealId)
  );
}

export function isDemoTask(task: Pick<TaskItem, 'id' | 'linkedEntity'>): boolean {
  if (!task?.id || typeof task.id !== 'string') return false;
  if (
    task.id.startsWith('task-mandate-') ||
    task.id.startsWith('task-accountant-expiry-')
  ) {
    return false;
  }
  if (DEMO_TASK_IDS.has(task.id)) return true;
  if (isAutoSyncedTask(task) && isDemoEntityId(task.linkedEntity?.id)) {
    return true;
  }
  return false;
}

export function countRemainingDemoItems(
  state?: DemoDetectablePortfolioState | null
): RemainingDemoItemCounts {
  const rentals = (state?.rentals || []).filter((r) => DEMO_RENTAL_IDS.has(r.id)).length;
  const flips = (state?.flips || []).filter((f) => DEMO_FLIP_IDS.has(f.id)).length;
  const developments = (state?.developments || []).filter((d) => DEMO_DEV_IDS.has(d.id)).length;
  const opportunities = (state?.opportunities || []).filter((o) => DEMO_OPP_IDS.has(o.id)).length;
  const funding = (state?.funding || []).filter((f) => DEMO_FUNDING_IDS.has(f.id)).length;
  const tasks = (state?.tasks || []).filter((t) => isDemoTask(t)).length;
  return {
    rentals,
    flips,
    developments,
    opportunities,
    funding,
    tasks,
    total: rentals + flips + developments + opportunities + funding + tasks,
  };
}

export function hasAnyDemoItems(state?: DemoDetectablePortfolioState | null): boolean {
  return countRemainingDemoItems(state).total > 0;
}

export function formatDemoItemsBreakdown(counts: RemainingDemoItemCounts): string {
  const segments: string[] = [];
  if (counts.rentals > 0) {
    segments.push(counts.rentals === 1 ? '1 rental' : `${counts.rentals} rentals`);
  }
  if (counts.flips > 0) {
    segments.push(counts.flips === 1 ? '1 flip' : `${counts.flips} flips`);
  }
  if (counts.developments > 0) {
    segments.push(
      counts.developments === 1 ? '1 development' : `${counts.developments} developments`
    );
  }
  if (counts.opportunities > 0) {
    segments.push(
      counts.opportunities === 1 ? '1 opportunity' : `${counts.opportunities} opportunities`
    );
  }
  if (counts.funding > 0) {
    segments.push(
      counts.funding === 1 ? '1 funding facility' : `${counts.funding} funding facilities`
    );
  }
  if (counts.tasks > 0) {
    segments.push(counts.tasks === 1 ? '1 task' : `${counts.tasks} tasks`);
  }
  return segments.join(', ');
}

export interface PortfolioStateSnapshot {
  rentals: RentalProperty[];
  flips: FlipProject[];
  developments?: DevelopmentProject[];
  funding: FundingSource[];
  opportunities: OpportunityDeal[];
  suppliers: LocalSupplier[];
  tasks: TaskItem[];
  municipalDirectory?: MunicipalContact[];
  investorProfile?: InvestorProfile;
  liquidCapitalReserve?: number;
  rentalForecastView?: 'wealth-only' | 'cashflow-only';
  aiSettings?: AiSettings;
  analyzerDraft?: AnalyzerDraft;
  analyzerSectionOrder?: AnalyzerSectionId[];
  hiddenAnalyzerSections?: AnalyzerSectionId[];
  proposalOverridesByDealId?: Record<string, ProposalCopyOverrides>;
}

export interface MergeResult {
  mergedState: PortfolioStateSnapshot;
  hasNewLocalItems: boolean;
}

function normalizeStr(str?: string | null): string {
  return (str || '').trim().toLowerCase();
}

/**
 * Merges incoming Cloud state snapshot with active Local Zustand state.
 *
 * Principles:
 * 1. Cloud records take precedence on direct conflict (matching ID, or exact matching title/address).
 * 2. Untouched stock demo records on the local device are discarded when cloud records exist.
 * 3. User-created local records (non-demo IDs) that do NOT conflict with cloud records are preserved & appended.
 * 4. `hasNewLocalItems` is true if any user-created local records were preserved into the merged state.
 */
export function mergePortfolioState(
  cloudState: PortfolioStateSnapshot,
  localState: PortfolioStateSnapshot
): MergeResult {
  let hasNewLocalItems = false;

  // 1. Merge Rentals
  const cloudRentals = cloudState.rentals || [];
  const localRentals = localState.rentals || [];
  const mergedRentals: RentalProperty[] = [...cloudRentals];

  const cloudRentalIds = new Set(cloudRentals.map((r) => r.id));
  const cloudRentalTitles = new Set(
    cloudRentals.map((r) => normalizeStr(r.title)).filter(Boolean)
  );
  const cloudRentalAddresses = new Set(
    cloudRentals.map((r) => normalizeStr(r.address)).filter(Boolean)
  );

  for (const localR of localRentals) {
    // If it's a stock demo rental, discard it unless it's already in cloud
    if (DEMO_RENTAL_IDS.has(localR.id)) {
      continue;
    }
    // Check for direct conflict
    const conflicts =
      cloudRentalIds.has(localR.id) ||
      (localR.title && cloudRentalTitles.has(normalizeStr(localR.title))) ||
      (localR.address && cloudRentalAddresses.has(normalizeStr(localR.address)));

    if (!conflicts) {
      mergedRentals.push(localR);
      hasNewLocalItems = true;
    }
  }

  // 2. Merge Flips
  const cloudFlips = cloudState.flips || [];
  const localFlips = localState.flips || [];
  const mergedFlips: FlipProject[] = [...cloudFlips];

  const cloudFlipIds = new Set(cloudFlips.map((f) => f.id));
  const cloudFlipTitles = new Set(
    cloudFlips.map((f) => normalizeStr(f.title)).filter(Boolean)
  );
  const cloudFlipAddresses = new Set(
    cloudFlips.map((f) => normalizeStr(f.address)).filter(Boolean)
  );

  for (const localF of localFlips) {
    if (DEMO_FLIP_IDS.has(localF.id)) {
      continue;
    }
    const conflicts =
      cloudFlipIds.has(localF.id) ||
      (localF.title && cloudFlipTitles.has(normalizeStr(localF.title))) ||
      (localF.address && cloudFlipAddresses.has(normalizeStr(localF.address)));

    if (!conflicts) {
      mergedFlips.push(localF);
      hasNewLocalItems = true;
    }
  }

  // 2b. Merge Developments
  const cloudDevelopments = cloudState.developments || [];
  const localDevelopments = localState.developments || [];
  const mergedDevelopments: DevelopmentProject[] = [...cloudDevelopments];

  const cloudDevIds = new Set(cloudDevelopments.map((d) => d.id));
  const cloudDevTitles = new Set(
    cloudDevelopments.map((d) => normalizeStr(d.title)).filter(Boolean)
  );
  const cloudDevAddresses = new Set(
    cloudDevelopments.map((d) => normalizeStr(d.address)).filter(Boolean)
  );

  for (const localD of localDevelopments) {
    if (DEMO_DEV_IDS.has(localD.id)) {
      continue;
    }
    const conflicts =
      cloudDevIds.has(localD.id) ||
      (localD.title && cloudDevTitles.has(normalizeStr(localD.title))) ||
      (localD.address && cloudDevAddresses.has(normalizeStr(localD.address)));

    if (!conflicts) {
      mergedDevelopments.push(localD);
      hasNewLocalItems = true;
    }
  }

  // 3. Merge Opportunities
  const cloudOpps = cloudState.opportunities || [];
  const localOpps = localState.opportunities || [];
  const mergedOpps: OpportunityDeal[] = [...cloudOpps];

  const cloudOppIds = new Set(cloudOpps.map((o) => o.id));
  const cloudOppTitles = new Set(
    cloudOpps.map((o) => normalizeStr(o.title)).filter(Boolean)
  );
  const cloudOppAddresses = new Set(
    cloudOpps.map((o) => normalizeStr(o.address)).filter(Boolean)
  );

  for (const localO of localOpps) {
    if (DEMO_OPP_IDS.has(localO.id)) {
      continue;
    }
    const conflicts =
      cloudOppIds.has(localO.id) ||
      (localO.title && cloudOppTitles.has(normalizeStr(localO.title))) ||
      (localO.address && cloudOppAddresses.has(normalizeStr(localO.address)));

    if (!conflicts) {
      mergedOpps.push(localO);
      hasNewLocalItems = true;
    }
  }

  // 4. Merge Funding Sources
  const cloudFunding = cloudState.funding || [];
  const localFunding = localState.funding || [];
  const mergedFunding: FundingSource[] = [...cloudFunding];

  const cloudFundingIds = new Set(cloudFunding.map((f) => f.id));

  for (const localF of localFunding) {
    if (DEMO_FUNDING_IDS.has(localF.id)) {
      continue;
    }
    const conflicts =
      cloudFundingIds.has(localF.id) ||
      (Boolean(normalizeStr(localF.lenderName)) &&
        cloudFunding.some(
          (cf) =>
            normalizeStr(cf.lenderName) === normalizeStr(localF.lenderName) &&
            cf.capitalAmountZAR === localF.capitalAmountZAR
        ));

    if (!conflicts) {
      mergedFunding.push(localF);
      hasNewLocalItems = true;
    }
  }

  // 5. Merge Tasks
  const cloudTasks = cloudState.tasks || [];
  const localTasks = localState.tasks || [];
  const mergedTasks: TaskItem[] = [...cloudTasks];

  const cloudTaskIds = new Set(cloudTasks.map((t) => t.id));

  for (const localT of localTasks) {
    if (DEMO_TASK_IDS.has(localT.id)) {
      continue;
    }
    const conflicts =
      cloudTaskIds.has(localT.id) ||
      cloudTasks.some(
        (ct) =>
          normalizeStr(ct.title) === normalizeStr(localT.title) &&
          normalizeStr(ct.linkedEntity?.name) === normalizeStr(localT.linkedEntity?.name) &&
          ct.dueDate === localT.dueDate
      );

    if (!conflicts) {
      mergedTasks.push(localT);
      hasNewLocalItems = true;
    }
  }

  // 6. Merge Suppliers
  const cloudSuppliers = cloudState.suppliers || [];
  const localSuppliers = localState.suppliers || [];
  const mergedSuppliers: LocalSupplier[] = [...cloudSuppliers];

  const cloudSupplierIds = new Set(cloudSuppliers.map((s) => s.id));
  const cloudSupplierNames = new Set(
    cloudSuppliers.map((s) => normalizeStr(s.name)).filter(Boolean)
  );

  for (const localS of localSuppliers) {
    if (DEMO_SUPPLIER_IDS.has(localS.id)) {
      continue;
    }
    const conflicts =
      cloudSupplierIds.has(localS.id) ||
      (localS.name && cloudSupplierNames.has(normalizeStr(localS.name)));

    if (!conflicts) {
      mergedSuppliers.push(localS);
      hasNewLocalItems = true;
    }
  }

  // 7. Profile & Settings (Cloud profile takes precedence, but protect local active draft & BYOK API key)
  const mergedProfile = cloudState.investorProfile || localState.investorProfile;
  const mergedReserve =
    cloudState.liquidCapitalReserve !== undefined
      ? cloudState.liquidCapitalReserve
      : localState.liquidCapitalReserve;
  const mergedForecast = cloudState.rentalForecastView || localState.rentalForecastView;

  // Preserve local BYOK API key if set and cloud has no key
  const baseAi = cloudState.aiSettings || localState.aiSettings || DEFAULT_AI_SETTINGS;
  const localApiKey = localState.aiSettings?.apiKey?.trim();
  const cloudApiKey = cloudState.aiSettings?.apiKey?.trim();
  const mergedAiSettings = {
    ...baseAi,
    apiKey: localApiKey || cloudApiKey || '',
  };

  // Preserve active in-flight analyzer draft if user modified it locally
  const isLocalDraftModified =
    Boolean(localState.analyzerDraft) &&
    JSON.stringify(localState.analyzerDraft) !== JSON.stringify(INITIAL_ANALYZER_DRAFT) &&
    JSON.stringify(localState.analyzerDraft) !== JSON.stringify(EMPTY_ANALYZER_DRAFT);

  const mergedAnalyzerDraft = isLocalDraftModified
    ? localState.analyzerDraft
    : (cloudState.analyzerDraft || localState.analyzerDraft);

  // 8. Merge Proposal Copy Overrides at dealId key level (cloud wins on same dealId)
  const mergedDealIds = new Set<string>([
    ...mergedRentals.map((r) => r.id),
    ...mergedFlips.map((f) => f.id),
    ...mergedDevelopments.map((d) => d.id),
    ...mergedOpps.map((o) => o.id),
  ]);
  const cloudOverrides = sanitizeProposalOverridesMap(cloudState.proposalOverridesByDealId);
  const localOverrides = sanitizeProposalOverridesMap(localState.proposalOverridesByDealId);
  const mergedProposalOverrides: Record<string, ProposalCopyOverrides> = { ...cloudOverrides };

  for (const [dealId, localOverride] of Object.entries(localOverrides)) {
    const isStockDemoDealId =
      DEMO_RENTAL_IDS.has(dealId) ||
      DEMO_FLIP_IDS.has(dealId) ||
      DEMO_DEV_IDS.has(dealId) ||
      DEMO_OPP_IDS.has(dealId);
    if (isStockDemoDealId && !mergedDealIds.has(dealId)) {
      continue;
    }
    if (!(dealId in cloudOverrides)) {
      mergedProposalOverrides[dealId] = localOverride;
      hasNewLocalItems = true;
    }
  }

  // 9. Merge Municipal Directory (cloud wins on matching ID; preserve local custom entries)
  const INITIAL_MUNICIPAL_IDS = new Set(INITIAL_MUNICIPAL_DIRECTORY.map((m) => m.id));
  let mergedMunicipalDirectory: MunicipalContact[] | undefined = undefined;
  if (Array.isArray(cloudState.municipalDirectory) && cloudState.municipalDirectory.length > 0) {
    mergedMunicipalDirectory = [...cloudState.municipalDirectory];
    const cloudMuniIds = new Set(cloudState.municipalDirectory.map((m) => m.id));
    for (const localMuni of localState.municipalDirectory || []) {
      if (
        (localMuni.isCustom || !INITIAL_MUNICIPAL_IDS.has(localMuni.id)) &&
        !cloudMuniIds.has(localMuni.id)
      ) {
        mergedMunicipalDirectory.push(localMuni);
        hasNewLocalItems = true;
      }
    }
  } else if (
    Array.isArray(localState.municipalDirectory) &&
    localState.municipalDirectory.length > 0 &&
    JSON.stringify(localState.municipalDirectory) !== JSON.stringify(INITIAL_MUNICIPAL_DIRECTORY)
  ) {
    mergedMunicipalDirectory = localState.municipalDirectory;
    hasNewLocalItems = true;
  }

  return {
    mergedState: {
      rentals: mergedRentals.map(migrateNegativeArrearsToRental),
      flips: mergedFlips,
      developments: mergedDevelopments,
      funding: mergedFunding,
      opportunities: mergedOpps,
      suppliers: mergedSuppliers,
      tasks: mergedTasks,
      municipalDirectory: mergedMunicipalDirectory,
      investorProfile: mergedProfile,
      liquidCapitalReserve: mergedReserve,
      rentalForecastView: mergedForecast,
      aiSettings: mergedAiSettings,
      analyzerDraft: mergedAnalyzerDraft,
      analyzerSectionOrder:
        cloudState.analyzerSectionOrder || localState.analyzerSectionOrder,
      hiddenAnalyzerSections:
        cloudState.hiddenAnalyzerSections || localState.hiddenAnalyzerSections,
      proposalOverridesByDealId: mergedProposalOverrides,
    },
    hasNewLocalItems,
  };
}
