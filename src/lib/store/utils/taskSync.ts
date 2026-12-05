import {
  TaskItem,
  Lease,
  PreConstructionApprovals,
  ApprovalItem,
  FlipProject,
  DevelopmentProject,
  ComplianceCertificates,
} from '@/types';
import { parseDateParts } from '@/lib/calculations/arrears';
import { isEvictionActive } from '@/lib/calculations/occupantRisk';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function getTodayISO(): string {
  return new Date().toISOString().split('T')[0];
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const parsed = parseDateParts(isoDate);
  if (parsed) {
    return new Date(parsed.timestamp + deltaDays * MS_PER_DAY).toISOString().split('T')[0];
  }
  const time = new Date(isoDate).getTime();
  if (isNaN(time)) return isoDate;
  return new Date(time + deltaDays * MS_PER_DAY).toISOString().split('T')[0];
}

export function clampToToday(isoDate: string, today: string): string {
  return isoDate > today ? isoDate : today;
}

const AUTO_SYNCED_TASK_PREFIXES = [
  'task-agm-',
  'task-lease-expiry-',
  'task-dev-approval-',
  'task-flip-rcc-',
  'task-flip-exit-',
  'task-flip-eviction-',
  'task-flip-coc-',
] as const;

export function isAutoSyncedTaskId(taskId: string): boolean {
  if (!taskId) return false;
  if (AUTO_SYNCED_TASK_PREFIXES.some((prefix) => taskId.startsWith(prefix))) {
    return true;
  }
  return taskId.startsWith('task-') && taskId.endsWith('-eviction');
}

export function isAutoSyncedTask(task: Pick<TaskItem, 'id'>): boolean {
  return isAutoSyncedTaskId(task.id);
}

export function syncAgmReminderTask(
  tasks: TaskItem[],
  entityType: 'rental' | 'flip' | 'opportunity' | 'development',
  entityId: string,
  entityTitle: string,
  agmDate?: string,
  prevAgmDate?: string
): TaskItem[] {
  const existingIdx = tasks.findIndex(
    (t) =>
      t.id === `task-agm-${entityId}` ||
      (t.linkedEntity?.id === entityId && t.title.startsWith('Attend Body Corporate AGM'))
  );

  if (!agmDate) {
    if (existingIdx >= 0 && tasks[existingIdx].status === 'Pending') {
      return tasks.filter((_, idx) => idx !== existingIdx);
    }
    return tasks;
  }

  const agmTime = new Date(agmDate).getTime();
  const reminderDate = isNaN(agmTime)
    ? agmDate
    : new Date(agmTime - 14 * MS_PER_DAY).toISOString().split('T')[0];

  const today = getTodayISO();
  const title = `Attend Body Corporate AGM & Review Budget: ${entityTitle}`;
  const description = `Scheduled Body Corporate AGM on ${agmDate}. Review financials, trustee election, and proposed levy increases.`;

  if (existingIdx >= 0) {
    const existing = tasks[existingIdx];
    const sourceChanged =
      prevAgmDate !== undefined
        ? prevAgmDate !== agmDate
        : existing.description
        ? !existing.description.includes(agmDate)
        : true;
    const nextTasks = [...tasks];
    nextTasks[existingIdx] = {
      ...existing,
      id: `task-agm-${entityId}`,
      title,
      description,
      dueDate: sourceChanged ? reminderDate : existing.dueDate,
      priority: 'High',
      status: sourceChanged ? 'Pending' : existing.status,
      linkedEntity: {
        type: entityType,
        id: entityId,
        name: entityTitle,
      },
    };
    return nextTasks;
  }

  const agmTask: TaskItem = {
    id: `task-agm-${entityId}`,
    title,
    description,
    dueDate: reminderDate,
    priority: 'High',
    status: 'Pending',
    linkedEntity: {
      type: entityType,
      id: entityId,
      name: entityTitle,
    },
    createdAt: today,
  };

  return [agmTask, ...tasks];
}

export function syncLeaseExpiryTasks(
  tasks: TaskItem[],
  propertyId: string,
  propertyTitle: string,
  leases?: Lease[]
): TaskItem[] {
  let nextTasks = [...tasks];
  const today = new Date().toISOString().split('T')[0];

  const currentLeaseIds = new Set((leases || []).map((l) => l?.id).filter(Boolean));

  // Clean up any pending expiry tasks for this property that are no longer in active leases
  nextTasks = nextTasks.filter((t) => {
    if (t.id.startsWith('task-lease-expiry-') && t.linkedEntity?.id === propertyId && t.status === 'Pending') {
      const leaseIdFromTask = t.id.replace('task-lease-expiry-', '');
      if (!currentLeaseIds.has(leaseIdFromTask)) {
        return false;
      }
    }
    return true;
  });

  if (!leases || leases.length === 0) {
    return nextTasks;
  }

  for (const lease of leases) {
    if (!lease || !lease.id) continue;
    const taskId = `task-lease-expiry-${lease.id}`;
    const existingIdx = nextTasks.findIndex(
      (t) =>
        t.id === taskId ||
        (t.linkedEntity?.id === lease.id && t.title.startsWith('Lease Expiry:')) ||
        (t.linkedEntity?.id === propertyId && t.id === taskId)
    );

    const leaseEndParts = parseDateParts(lease.leaseEndDate);

    // If lease has no end date or is already expired (< today)
    if (!leaseEndParts || leaseEndParts.isoDate < today) {
      if (existingIdx >= 0 && nextTasks[existingIdx].status === 'Pending') {
        nextTasks.splice(existingIdx, 1);
      }
      continue;
    }

    // Reminder date 60 days prior to leaseEndDate
    const reminderDate = new Date(leaseEndParts.timestamp - 60 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];
    const dueDate = reminderDate > today ? reminderDate : today;

    const tenantName = lease.tenantName || 'Tenant';
    const unitPart = lease.unitName || 'Unit';
    const title = `Lease Expiry: ${tenantName} at ${propertyTitle} - ${unitPart}`;
    const description = `Lease expires on ${lease.leaseEndDate}. Initiate renewal discussions or begin marketing for a new tenant.`;

    if (existingIdx >= 0) {
      const existing = nextTasks[existingIdx];
      // If leaseEndDate changed, re-open task to Pending; otherwise preserve existing status (e.g., Completed)
      const dateChanged = existing.description ? !existing.description.includes(lease.leaseEndDate) : true;
      nextTasks[existingIdx] = {
        ...existing,
        id: taskId,
        title,
        description,
        dueDate,
        priority: 'High',
        status: dateChanged ? 'Pending' : existing.status,
        linkedEntity: {
          type: 'rental',
          id: propertyId,
          name: propertyTitle,
        },
      };
    } else {
      const newTask: TaskItem = {
        id: taskId,
        title,
        description,
        dueDate,
        priority: 'High',
        status: 'Pending',
        linkedEntity: {
          type: 'rental',
          id: propertyId,
          name: propertyTitle,
        },
        createdAt: today,
      };
      nextTasks = [newTask, ...nextTasks];
    }
  }

  return nextTasks;
}

export const STATUTORY_GATE_NAMES: Record<keyof PreConstructionApprovals, string> = {
  splumaRezoningSubdivision: 'SPLUMA Rezoning & Subdivision',
  sgDiagramApproval: 'Surveyor-General (SG) Diagram Approval',
  municipalBuildingPlans: 'Municipal Building Plans Approval',
  nhbrcEnrolment: 'NHBRC Project Enrolment',
  sectionalTitleRegister: 'Sectional Title Register Opening',
  occupancyCertificate: 'Municipal Certificate of Occupancy',
};

export function syncDevelopmentApprovalTasks(
  tasks: TaskItem[],
  devId: string,
  devTitle: string,
  approvals?: PreConstructionApprovals,
  prevApprovals?: PreConstructionApprovals
): TaskItem[] {
  let nextTasks = [...tasks];
  const today = getTodayISO();

  if (!approvals) {
    return nextTasks.filter(
      (t) => !(t.linkedEntity?.id === devId && t.id.startsWith('task-dev-approval-'))
    );
  }

  const gateKeys = Object.keys(STATUTORY_GATE_NAMES) as (keyof PreConstructionApprovals)[];

  for (const gateKey of gateKeys) {
    const item: ApprovalItem | undefined = approvals[gateKey];
    const taskId = `task-dev-approval-${devId}-${gateKey}`;
    const gateName = STATUTORY_GATE_NAMES[gateKey];

    const existingIdx = nextTasks.findIndex((t) => t.id === taskId);
    const isObjection = item?.status === 'Objection / Query';
    const isActive = Boolean(
      item &&
        item.status !== 'Approved' &&
        item.status !== 'N/A' &&
        (item.targetApprovalDate || isObjection)
    );

    if (!isActive || !item) {
      if (existingIdx >= 0 && nextTasks[existingIdx].status === 'Pending') {
        nextTasks.splice(existingIdx, 1);
      }
      continue;
    }

    // 14 days prior warning calculation when targetApprovalDate exists; immediate today when objection has no date
    let dueDate = today;
    if (item.targetApprovalDate) {
      const targetTime = new Date(item.targetApprovalDate).getTime();
      const reminderDate = isNaN(targetTime)
        ? item.targetApprovalDate
        : new Date(targetTime - 14 * MS_PER_DAY).toISOString().split('T')[0];
      dueDate = clampToToday(reminderDate, today);
    }

    const title = isObjection
      ? `Statutory Objection: ${gateName} - ${devTitle}`
      : `Statutory Gate: ${gateName} - ${devTitle}`;
    const targetMarker = item.targetApprovalDate || 'Pending resolution';
    const description = `Follow up on statutory submission for ${gateName} (Ref: ${
      item.referenceNo || 'Pending'
    }). Target approval date: ${targetMarker}. Status: ${item.status}.`;

    if (existingIdx >= 0) {
      const existing = nextTasks[existingIdx];
      const prevItem = prevApprovals?.[gateKey];
      const sourceChanged =
        prevApprovals !== undefined
          ? prevItem?.targetApprovalDate !== item.targetApprovalDate ||
            prevItem?.status !== item.status
          : !existing.description?.includes(`Target approval date: ${targetMarker}.`) ||
            !existing.description?.includes(`Status: ${item.status}.`);

      nextTasks[existingIdx] = {
        ...existing,
        id: taskId,
        title,
        description,
        dueDate: sourceChanged ? dueDate : existing.dueDate,
        priority: 'Urgent',
        status: sourceChanged ? 'Pending' : existing.status,
        linkedEntity: {
          type: 'development',
          id: devId,
          name: devTitle,
        },
      };
    } else {
      const newTask: TaskItem = {
        id: taskId,
        title,
        description,
        dueDate,
        priority: 'Urgent',
        status: 'Pending',
        linkedEntity: {
          type: 'development',
          id: devId,
          name: devTitle,
        },
        createdAt: today,
      };
      nextTasks = [newTask, ...nextTasks];
    }
  }

  return nextTasks;
}

const COC_LABEL_MAP: Array<[keyof ComplianceCertificates, string]> = [
  ['electrical', 'Electrical'],
  ['electricFence', 'Electric Fence'],
  ['gas', 'Gas'],
  ['approvedPlansSG', 'Approved SG Plans'],
  ['plumbing', 'Plumbing'],
  ['beetle', 'Beetle'],
];

function getPendingCocLabels(checklist?: ComplianceCertificates): string[] {
  if (!checklist) return [];
  const pending: string[] = [];
  for (const [key, label] of COC_LABEL_MAP) {
    if (checklist[key]?.status === 'Pending Inspection') {
      pending.push(label);
    }
  }
  return pending;
}

function upsertManagedTask(
  tasks: TaskItem[],
  opts: {
    taskId: string;
    matchPredicate?: (t: TaskItem) => boolean;
    active: boolean;
    title: string;
    description: string;
    dueDate: string;
    priority: TaskItem['priority'];
    linkedEntity: TaskItem['linkedEntity'];
    today: string;
    sourceChanged: (existing: TaskItem) => boolean;
  }
): TaskItem[] {
  const nextTasks = [...tasks];
  const existingIdx = nextTasks.findIndex((t) =>
    opts.matchPredicate ? t.id === opts.taskId || opts.matchPredicate(t) : t.id === opts.taskId
  );

  if (!opts.active) {
    if (existingIdx >= 0 && nextTasks[existingIdx].status === 'Pending') {
      nextTasks.splice(existingIdx, 1);
    }
    return nextTasks;
  }

  if (existingIdx >= 0) {
    const existing = nextTasks[existingIdx];
    const changed = opts.sourceChanged(existing);
    nextTasks[existingIdx] = {
      ...existing,
      id: opts.taskId,
      title: opts.title,
      description: opts.description,
      dueDate: changed ? opts.dueDate : existing.dueDate,
      priority: opts.priority,
      status: changed ? 'Pending' : existing.status,
      linkedEntity: opts.linkedEntity,
    };
    return nextTasks;
  }

  const created: TaskItem = {
    id: opts.taskId,
    title: opts.title,
    description: opts.description,
    dueDate: opts.dueDate,
    priority: opts.priority,
    status: 'Pending',
    linkedEntity: opts.linkedEntity,
    createdAt: opts.today,
  };
  return [created, ...nextTasks];
}

export function cleanupCompletedFlipAutoTasks(tasks: TaskItem[], flipId: string): TaskItem[] {
  return tasks.filter(
    (t) =>
      !(
        t.linkedEntity?.id === flipId &&
        t.status === 'Pending' &&
        isAutoSyncedTaskId(t.id)
      )
  );
}

export function cleanupCompletedDevelopmentAutoTasks(tasks: TaskItem[], devId: string): TaskItem[] {
  return tasks.filter(
    (t) =>
      !(
        t.linkedEntity?.id === devId &&
        t.status === 'Pending' &&
        t.id.startsWith('task-dev-approval-')
      )
  );
}

export function syncFlipTasks(
  tasks: TaskItem[],
  flip: FlipProject,
  prevFlip?: FlipProject
): TaskItem[] {
  if (flip.status === 'Completed') {
    return cleanupCompletedFlipAutoTasks(tasks, flip.id);
  }

  const today = getTodayISO();
  const linkedEntity: TaskItem['linkedEntity'] = {
    type: 'flip',
    id: flip.id,
    name: flip.title,
  };

  // 1. Body Corporate AGM (-14d)
  let nextTasks = syncAgmReminderTask(
    tasks,
    'flip',
    flip.id,
    flip.title,
    flip.agmDate,
    prevFlip?.agmDate
  );

  // 2. Section 118 Municipal Rates Clearance (RCC)
  const mc = flip.municipalClearance;
  const rccActive = Boolean(mc && mc.rccStatus !== 'Certificate Issued');
  const isRccDisputed = mc?.rccStatus === 'Disputed';
  let rccDueDate = today;
  if (mc && !isRccDisputed) {
    if (mc.rccApplicationDate && parseDateParts(mc.rccApplicationDate)) {
      rccDueDate = clampToToday(shiftIsoDate(mc.rccApplicationDate, 14), today);
    } else if (flip.targetCompletionDate && parseDateParts(flip.targetCompletionDate)) {
      rccDueDate = clampToToday(shiftIsoDate(flip.targetCompletionDate, -21), today);
    }
  }
  const rccTitle = isRccDisputed
    ? `Resolve Section 118 Municipal Dispute: ${flip.title}`
    : `Section 118 Rates Clearance (${mc?.rccStatus || 'Pending Application'}): ${flip.title}`;
  const rccDescription = isRccDisputed
    ? `Status: Disputed. Contested Section 118 municipal arrears of R ${(mc?.sec118ArrearsZAR || 0).toLocaleString('en-ZA')} blocking clearance.${
        mc?.disputeNotes ? ` Notes: ${mc.disputeNotes}` : ''
      }`
    : `Status: ${mc?.rccStatus || 'Pending Application'}. Application date: ${
        mc?.rccApplicationDate || 'Not lodged'
      }. Advance deposit: R ${(mc?.advanceCouncilDepositZAR || 0).toLocaleString(
        'en-ZA'
      )}, arrears: R ${(mc?.sec118ArrearsZAR || 0).toLocaleString('en-ZA')}.`;

  nextTasks = upsertManagedTask(nextTasks, {
    taskId: `task-flip-rcc-${flip.id}`,
    active: rccActive,
    title: rccTitle,
    description: rccDescription,
    dueDate: rccDueDate,
    priority: isRccDisputed ? 'Urgent' : 'High',
    linkedEntity,
    today,
    sourceChanged: (existing) => {
      if (!mc) return false;
      if (prevFlip) {
        const prevMc = prevFlip.municipalClearance;
        return (
          prevMc?.rccStatus !== mc.rccStatus ||
          prevMc?.rccApplicationDate !== mc.rccApplicationDate ||
          (!mc.rccApplicationDate &&
            !isRccDisputed &&
            prevFlip.targetCompletionDate !== flip.targetCompletionDate)
        );
      }
      if (isRccDisputed) {
        return !existing.description?.includes('Status: Disputed.');
      }
      return (
        !existing.description?.includes(`Status: ${mc.rccStatus}.`) ||
        !existing.description?.includes(`Application date: ${mc.rccApplicationDate || 'Not lodged'}.`)
      );
    },
  });

  // 3. Target Completion / Exit Handover (-14d)
  const hasValidTargetExit = Boolean(
    flip.targetCompletionDate && parseDateParts(flip.targetCompletionDate)
  );
  const exitDueDate = hasValidTargetExit
    ? clampToToday(shiftIsoDate(flip.targetCompletionDate, -14), today)
    : today;

  nextTasks = upsertManagedTask(nextTasks, {
    taskId: `task-flip-exit-${flip.id}`,
    active: hasValidTargetExit,
    title: `Target Exit Handover: ${flip.title}`,
    description: `Target completion date: ${flip.targetCompletionDate}. Confirm snag list closure, buyer conveyancing, and transfer readiness.`,
    dueDate: exitDueDate,
    priority: 'High',
    linkedEntity,
    today,
    sourceChanged: (existing) =>
      prevFlip
        ? prevFlip.targetCompletionDate !== flip.targetCompletionDate
        : !existing.description?.includes(flip.targetCompletionDate),
  });

  // 4. PIE Act Eviction (Urgent +3d, auto-clears on vacant possession)
  const evictionActive = Boolean(flip.occupantRisk && isEvictionActive(flip.occupantRisk));
  const jurisdictionLabel =
    flip.occupantRisk?.evictionJurisdiction === 'high_court' ? 'High Court' : "Magistrate's Court";
  const evictionLegalCost = flip.occupantRisk?.budgetedLegalEvictionCostZAR || 0;
  const evictionDelayDays = flip.occupantRisk?.estimatedEvictionDelayDays || 0;

  nextTasks = upsertManagedTask(nextTasks, {
    taskId: `task-flip-eviction-${flip.id}`,
    matchPredicate: (t) => t.linkedEntity?.id === flip.id && t.id.endsWith('-eviction'),
    active: evictionActive,
    title: `Instruct litigation attorney for PIE Act Section 4(2) eviction on ${flip.title}`,
    description: `Budgeted legal reserve R ${evictionLegalCost.toLocaleString('en-ZA')}. Jurisdiction: ${jurisdictionLabel}. Estimated delay: ${evictionDelayDays} days.`,
    dueDate: shiftIsoDate(today, 3),
    priority: 'Urgent',
    linkedEntity,
    today,
    sourceChanged: () => {
      if (!prevFlip || !flip.occupantRisk) return false;
      return (
        !isEvictionActive(prevFlip.occupantRisk) ||
        prevFlip.occupantRisk?.evictionJurisdiction !== flip.occupantRisk.evictionJurisdiction ||
        prevFlip.occupantRisk?.estimatedEvictionDelayDays !==
          flip.occupantRisk.estimatedEvictionDelayDays
      );
    },
  });

  // 5. Rolled-Up Pending CoCs (-21d from targetCompletionDate, or +7d fallback)
  const pendingCocLabels = getPendingCocLabels(flip.cocChecklist);
  const cocDueDate = hasValidTargetExit
    ? clampToToday(shiftIsoDate(flip.targetCompletionDate, -21), today)
    : shiftIsoDate(today, 7);
  const cocCount = pendingCocLabels.length;

  nextTasks = upsertManagedTask(nextTasks, {
    taskId: `task-flip-coc-${flip.id}`,
    active: cocCount > 0,
    title: `Obtain ${cocCount} pending CoC${cocCount === 1 ? '' : 's'} before transfer: ${flip.title}`,
    description: `Pending certificates: ${pendingCocLabels.join(', ')}. Target completion: ${
      flip.targetCompletionDate || 'TBD'
    }.`,
    dueDate: cocDueDate,
    priority: 'High',
    linkedEntity,
    today,
    sourceChanged: (existing) => {
      if (prevFlip) {
        const prevLabels = getPendingCocLabels(prevFlip.cocChecklist);
        return (
          prevLabels.join('|') !== pendingCocLabels.join('|') ||
          prevFlip.targetCompletionDate !== flip.targetCompletionDate
        );
      }
      return !existing.description?.includes(
        `Pending certificates: ${pendingCocLabels.join(', ')}.`
      );
    },
  });

  return nextTasks;
}

export function countMissingFlipReminders(tasks: TaskItem[], flip: FlipProject): number {
  if (flip.status === 'Completed') return 0;
  const existingIds = new Set(tasks.map((t) => t.id));
  const hasLegacyEviction = tasks.some(
    (t) => t.linkedEntity?.id === flip.id && t.id.endsWith('-eviction')
  );
  const synced = syncFlipTasks(tasks, flip);
  return synced.filter((t) => {
    if (existingIds.has(t.id)) return false;
    if (t.id === `task-flip-eviction-${flip.id}` && hasLegacyEviction) return false;
    return true;
  }).length;
}

export function countMissingDevelopmentReminders(
  tasks: TaskItem[],
  dev: DevelopmentProject
): number {
  if (dev.currentPhase === 'Completed') return 0;
  const existingIds = new Set(tasks.map((t) => t.id));
  const synced = syncDevelopmentApprovalTasks(tasks, dev.id, dev.title, dev.approvals);
  return synced.filter((t) => !existingIds.has(t.id)).length;
}


