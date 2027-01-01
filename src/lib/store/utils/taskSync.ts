import {
  TaskItem,
  Lease,
  ArchivedLease,
  RentalProperty,
  PreConstructionApprovals,
  ApprovalItem,
  FlipProject,
  DevelopmentProject,
  ComplianceCertificates,
  FundingSource,
  TaskRecurrence,
} from '@/types';
import type { PropertyMandate } from '@/types/mandates';
import type { AccountantEngagement } from '@/types/accountant';
import { resolveEffectiveAccountantStatus } from '@/lib/accountant/projectAccountantClientSnapshot';
import { parseDateParts } from '@/lib/calculations/arrears';
import { formatSastDateISO } from '@/lib/utils/saDate';
import { isEvictionActive } from '@/lib/calculations/occupantRisk';
import { calculateInspectionDepositSummary } from '@/lib/calculations/inspections';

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
  'task-auction-prep-',
  'task-auction-day-',
  'task-lease-expiry-',
  'task-rental-exit-insp-',
  'task-rental-deposit-',
  'task-dev-approval-',
  'task-flip-rcc-',
  'task-flip-exit-',
  'task-flip-eviction-',
  'task-flip-coc-',
  'task-funding-maturity-',
  'task-funding-coupon-',
  'task-funding-delay-',
  'task-mandate-expiry-',
  'task-accountant-expiry-',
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
    const isVacatedSlot =
      lease.status === 'Vacant' &&
      (!lease.tenantName || lease.tenantName.trim().toLowerCase() === 'vacant');

    // Skip vacated slots and Notice Given leases (superseded by exit inspection / deposit clocks)
    if (
      isVacatedSlot ||
      lease.status === 'Notice Given' ||
      !leaseEndParts ||
      leaseEndParts.isoDate < today
    ) {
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
      // If leaseEndDate changed, re-open task to Pending and update dueDate; otherwise preserve existing status & +7d snoozes
      const dateChanged = existing.description ? !existing.description.includes(lease.leaseEndDate) : true;
      nextTasks[existingIdx] = {
        ...existing,
        id: taskId,
        title,
        description,
        dueDate: dateChanged ? dueDate : existing.dueDate,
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
    recurrence?: TaskRecurrence;
    recurrenceEndDate?: string;
    recurrenceGroupId?: string;
    sourceChanged: (existing: TaskItem) => boolean;
  }
): TaskItem[] {
  const existingIdx = tasks.findIndex((t) =>
    opts.matchPredicate ? t.id === opts.taskId || opts.matchPredicate(t) : t.id === opts.taskId
  );

  if (!opts.active) {
    if (existingIdx < 0 || tasks[existingIdx].status !== 'Pending') {
      return tasks;
    }
    const nextTasks = [...tasks];
    nextTasks.splice(existingIdx, 1);
    return nextTasks;
  }

  if (existingIdx >= 0) {
    const existing = tasks[existingIdx];
    const changed = opts.sourceChanged(existing);
    const nextDueDate = changed ? opts.dueDate : existing.dueDate;
    const nextStatus = changed ? 'Pending' : existing.status;
    const nextRecurrence = changed ? opts.recurrence : existing.recurrence ?? opts.recurrence;
    const nextRecurrenceEndDate = changed
      ? opts.recurrenceEndDate
      : existing.recurrenceEndDate ?? opts.recurrenceEndDate;
    const nextRecurrenceGroupId = changed
      ? opts.recurrenceGroupId
      : existing.recurrenceGroupId ?? opts.recurrenceGroupId;

    const isUnchanged =
      existing.id === opts.taskId &&
      existing.title === opts.title &&
      existing.description === opts.description &&
      existing.dueDate === nextDueDate &&
      existing.priority === opts.priority &&
      existing.status === nextStatus &&
      existing.linkedEntity?.type === opts.linkedEntity?.type &&
      existing.linkedEntity?.id === opts.linkedEntity?.id &&
      existing.linkedEntity?.name === opts.linkedEntity?.name &&
      existing.recurrence === nextRecurrence &&
      existing.recurrenceEndDate === nextRecurrenceEndDate &&
      existing.recurrenceGroupId === nextRecurrenceGroupId;

    if (isUnchanged) {
      return tasks;
    }

    const nextTasks = [...tasks];
    nextTasks[existingIdx] = {
      ...existing,
      id: opts.taskId,
      title: opts.title,
      description: opts.description,
      dueDate: nextDueDate,
      priority: opts.priority,
      status: nextStatus,
      linkedEntity: opts.linkedEntity,
      recurrence: nextRecurrence,
      recurrenceEndDate: nextRecurrenceEndDate,
      recurrenceGroupId: nextRecurrenceGroupId,
    };
    return nextTasks;
  }

  const nextTasks = [...tasks];

  const created: TaskItem = {
    id: opts.taskId,
    title: opts.title,
    description: opts.description,
    dueDate: opts.dueDate,
    priority: opts.priority,
    status: 'Pending',
    linkedEntity: opts.linkedEntity,
    createdAt: opts.today,
    ...(opts.recurrence && opts.recurrence !== 'None'
      ? {
          recurrence: opts.recurrence,
          ...(opts.recurrenceEndDate ? { recurrenceEndDate: opts.recurrenceEndDate } : {}),
          ...(opts.recurrenceGroupId ? { recurrenceGroupId: opts.recurrenceGroupId } : {}),
        }
      : {}),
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

export function syncRentalNoticeTasks(
  tasks: TaskItem[],
  propertyId: string,
  propertyTitle: string,
  leases?: Lease[],
  prevLeases?: Lease[]
): TaskItem[] {
  const today = getTodayISO();
  const activeNoticeLeaseIds = new Set(
    (leases || [])
      .filter((l) => l && l.id && l.status === 'Notice Given' && Boolean(l.vacationDate && parseDateParts(l.vacationDate)))
      .map((l) => l.id)
  );

  // Remove pending exit inspection tasks for leases that cancelled notice, vacated, or were removed
  const prefix = `task-rental-exit-insp-${propertyId}-`;
  let nextTasks = tasks.filter((t) => {
    if (t.id.startsWith(prefix) && t.linkedEntity?.id === propertyId && t.status === 'Pending') {
      const leaseIdFromTask = t.id.slice(prefix.length);
      if (!activeNoticeLeaseIds.has(leaseIdFromTask)) {
        return false;
      }
    }
    return true;
  });

  if (!leases || leases.length === 0) {
    return nextTasks;
  }

  const linkedEntity: TaskItem['linkedEntity'] = {
    type: 'rental',
    id: propertyId,
    name: propertyTitle,
  };

  for (const lease of leases) {
    if (!lease || !lease.id || lease.status !== 'Notice Given' || !lease.vacationDate) continue;
    const vacParts = parseDateParts(lease.vacationDate);
    if (!vacParts) continue;

    const taskId = `${prefix}${lease.id}`;
    const dueDate = clampToToday(shiftIsoDate(vacParts.isoDate, -7), today);
    const tenantName = lease.tenantName || 'Tenant';
    const unitName = lease.unitName || 'Main Unit';
    const title = `Schedule RHA Exit Inspection: ${tenantName} (${unitName}, ${propertyTitle})`;
    const description = `Tenant vacating on ${lease.vacationDate}. Arrange mandatory RHA Section 5(3)(e) joint outgoing inspection and record meter readings.`;

    nextTasks = upsertManagedTask(nextTasks, {
      taskId,
      active: true,
      title,
      description,
      dueDate,
      priority: 'High',
      linkedEntity,
      today,
      sourceChanged: (existing) => {
        if (prevLeases !== undefined) {
          const prevLease = prevLeases.find((pl) => pl.id === lease.id);
          return (
            prevLease?.status !== 'Notice Given' ||
            prevLease?.vacationDate !== lease.vacationDate
          );
        }
        return !existing.description?.includes(`Tenant vacating on ${lease.vacationDate}.`);
      },
    });
  }

  return nextTasks;
}

export function syncRentalDepositSettlementTask(
  tasks: TaskItem[],
  propertyId: string,
  propertyTitle: string,
  archivedLease: ArchivedLease
): TaskItem[] {
  const depositHeld = Math.max(0, archivedLease?.depositHeldZAR || 0);
  if (!archivedLease || !archivedLease.id || depositHeld <= 0) {
    return tasks;
  }

  const today = getTodayISO();
  const summary = calculateInspectionDepositSummary(depositHeld, archivedLease.inspectionRecord);
  const noDeductions =
    summary.totalRepairDeductionsZAR === 0 &&
    (archivedLease.depositRefundedZAR ?? depositHeld) >= depositHeld;
  const windowDays = noDeductions ? 7 : 14;

  const vacParts = parseDateParts(archivedLease.vacationDate);
  const baseDate = vacParts ? vacParts.isoDate : today;
  const dueDate = clampToToday(shiftIsoDate(baseDate, windowDays), today);

  const netRefundable =
    archivedLease.depositRefundedZAR !== undefined
      ? Math.max(0, archivedLease.depositRefundedZAR)
      : summary.netDepositRefundableZAR;
  const deductions = Math.max(
    summary.totalRepairDeductionsZAR,
    Math.max(0, depositHeld - netRefundable)
  );

  const tenantName = archivedLease.tenantName || 'Departing Tenant';
  const taskId = `task-rental-deposit-${propertyId}-${archivedLease.id}`;
  const title = `RHA Deposit Refund (${windowDays}d): ${tenantName} — ${propertyTitle}`;
  const settlementNote =
    netRefundable === 0
      ? 'Net refund R 0 — deliver itemized repair receipts within 14 days (RHA Sec 5(3)(g)).'
      : noDeductions
      ? `Net Refundable: R ${netRefundable.toLocaleString('en-ZA')} (RHA Sec 5(3)(i) 7-day refund window).`
      : `Net Refundable: R ${netRefundable.toLocaleString('en-ZA')} (deliver balance and itemized repair receipts within 14 days under RHA Sec 5(3)(g)).`;
  const description = `Deposit Held: R ${depositHeld.toLocaleString('en-ZA')}. Deductions: R ${deductions.toLocaleString('en-ZA')}. ${settlementNote}`;

  return upsertManagedTask(tasks, {
    taskId,
    active: true,
    title,
    description,
    dueDate,
    priority: 'Urgent',
    linkedEntity: {
      type: 'rental',
      id: propertyId,
      name: propertyTitle,
    },
    today,
    sourceChanged: () => true,
  });
}

export function cleanupSoldRentalAutoTasks(tasks: TaskItem[], propertyId: string): TaskItem[] {
  return tasks.filter((t) => {
    if (t.linkedEntity?.id !== propertyId || t.status !== 'Pending') return true;
    // Preserve pending RHA deposit settlement obligations to departed tenants even after property sale
    if (t.id.startsWith('task-rental-deposit-')) return true;
    if (
      t.id.startsWith('task-agm-') ||
      t.id.startsWith('task-lease-expiry-') ||
      t.id.startsWith('task-rental-exit-insp-')
    ) {
      return false;
    }
    return true;
  });
}

export function syncRentalTasks(
  tasks: TaskItem[],
  rental: RentalProperty,
  prevRental?: RentalProperty
): TaskItem[] {
  if (rental.status === 'Sold') {
    return cleanupSoldRentalAutoTasks(tasks, rental.id);
  }

  let nextTasks = syncAgmReminderTask(
    tasks,
    'rental',
    rental.id,
    rental.title,
    rental.agmDate,
    prevRental?.agmDate
  );
  nextTasks = syncLeaseExpiryTasks(nextTasks, rental.id, rental.title, rental.leases);
  nextTasks = syncRentalNoticeTasks(
    nextTasks,
    rental.id,
    rental.title,
    rental.leases,
    prevRental?.leases
  );
  return nextTasks;
}

export function countMissingRentalReminders(tasks: TaskItem[], rental: RentalProperty): number {
  if (rental.status === 'Sold') return 0;
  const existingIds = new Set(tasks.map((t) => t.id));
  const synced = syncRentalTasks(tasks, rental);
  return synced.filter((t) => !existingIds.has(t.id)).length;
}

const FUNDING_COUPON_ELIGIBLE_SCHEDULES = new Set<FundingSource['paymentSchedule']>([
  'Monthly Interest',
  'Quarterly',
  'Bi-Annual',
]);

const FUNDING_COUPON_ELIGIBLE_TERMS = new Set<FundingSource['returnTermsType']>([
  'Monthly Coupon',
  'Fixed Interest',
]);

function addCalendarMonthsISO(isoDate: string, monthsToAdd: number): string {
  const parts = parseDateParts(isoDate);
  if (!parts) return isoDate;
  const d = new Date(parts.timestamp);
  const year = d.getUTCFullYear();
  const monthIdx = d.getUTCMonth() + monthsToAdd;
  const day = d.getUTCDate();
  const targetMonthStart = new Date(Date.UTC(year, monthIdx, 1));
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetMonthStart.getUTCFullYear(), targetMonthStart.getUTCMonth() + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);
  return new Date(
    Date.UTC(targetMonthStart.getUTCFullYear(), targetMonthStart.getUTCMonth(), clampedDay)
  )
    .toISOString()
    .split('T')[0];
}

function computeNextFundingCouponDate(funding: FundingSource, today: string): string {
  const stepMonths =
    funding.paymentSchedule === 'Monthly Interest'
      ? 1
      : funding.paymentSchedule === 'Quarterly'
      ? 3
      : 6;
  const startParts = parseDateParts(funding.disbursementDate);
  const maturityParts = parseDateParts(funding.maturityDate);
  let candidate = startParts ? addCalendarMonthsISO(startParts.isoDate, stepMonths) : addCalendarMonthsISO(today, stepMonths);
  let guard = 0;
  while (candidate < today && guard < 2400) {
    candidate = addCalendarMonthsISO(candidate, stepMonths);
    guard += 1;
  }
  if (maturityParts && candidate > maturityParts.isoDate) {
    return maturityParts.isoDate >= today ? maturityParts.isoDate : today;
  }
  return candidate;
}

function getFundingRemainingPrincipal(funding: FundingSource): number {
  const hasTranches = Array.isArray(funding.tranches) && funding.tranches.length > 0;
  const drawn = hasTranches
    ? funding.tranches!.filter((t) => t.isDisbursed).reduce((s, t) => s + (t.amountZAR || 0), 0)
    : funding.capitalAmountZAR || 0;
  return Math.max(0, drawn - (funding.totalRepaidZAR || 0));
}

function isSelfFundedOrInactiveFunding(funding: FundingSource): boolean {
  return (
    funding.status === 'Settled' ||
    funding.status === 'Standby' ||
    funding.fundingType === 'Phased Own-Cash (Brick-by-Brick)'
  );
}

export function cleanupSettledFundingAutoTasks(tasks: TaskItem[], fundingId: string): TaskItem[] {
  const couponSeriesId = `series-funding-coupon-${fundingId}`;
  return tasks.filter(
    (t) =>
      !(
        t.linkedEntity?.id === fundingId &&
        t.status === 'Pending' &&
        (t.id.startsWith('task-funding-maturity-') ||
          t.id.startsWith('task-funding-coupon-') ||
          t.id.startsWith('task-funding-delay-') ||
          t.recurrenceGroupId === couponSeriesId)
      )
  );
}

export function syncFundingTasks(
  tasks: TaskItem[],
  funding: FundingSource,
  prevFunding?: FundingSource
): TaskItem[] {
  if (isSelfFundedOrInactiveFunding(funding)) {
    return cleanupSettledFundingAutoTasks(tasks, funding.id);
  }

  const today = getTodayISO();
  const entityName = funding.linkedDealName
    ? `${funding.lenderName} (${funding.linkedDealName})`
    : funding.lenderName;
  const linkedEntity: TaskItem['linkedEntity'] = {
    type: 'funding',
    id: funding.id,
    name: entityName,
  };

  // 1. Facility Maturity Runway (-30d, clamped >= today; Urgent on Matured or due maturity)
  const matParts = parseDateParts(funding.maturityDate);
  const maturityClockEligible =
    (funding.status === 'Active' ||
      funding.status === 'Accruing' ||
      funding.status === 'Matured') &&
    Boolean(matParts);
  const matDueDate = matParts ? clampToToday(shiftIsoDate(matParts.isoDate, -30), today) : today;
  const matPriority: TaskItem['priority'] =
    funding.status === 'Matured' || (matParts ? matParts.isoDate <= today : false)
      ? 'Urgent'
      : 'High';
  const remainingPrincipal = getFundingRemainingPrincipal(funding);

  let nextTasks = upsertManagedTask(tasks, {
    taskId: `task-funding-maturity-${funding.id}`,
    active: maturityClockEligible,
    title: `Facility Maturity Runway: ${funding.lenderName} (${
      funding.linkedDealName || 'Portfolio Reserve'
    })`,
    description: `Maturity date: ${
      matParts?.isoDate || 'TBD'
    }. Remaining principal: R ${remainingPrincipal.toLocaleString('en-ZA')}. Facility status: ${
      funding.status
    }. Prepare settlement, refinance, or extension notice.`,
    dueDate: matDueDate,
    priority: matPriority,
    linkedEntity,
    today,
    sourceChanged: (existing) => {
      if (prevFunding) {
        return (
          prevFunding.maturityDate !== funding.maturityDate ||
          prevFunding.status !== funding.status
        );
      }
      return (
        !existing.description?.includes(`Maturity date: ${matParts?.isoDate || 'TBD'}.`) ||
        !existing.description?.includes(`Facility status: ${funding.status}.`)
      );
    },
  });

  // 2. Recurring Coupon / Interest Payout (Active only, excluding Bullet / Equity Split / At Exit)
  const couponClockEligible =
    funding.status === 'Active' &&
    FUNDING_COUPON_ELIGIBLE_TERMS.has(funding.returnTermsType) &&
    FUNDING_COUPON_ELIGIBLE_SCHEDULES.has(funding.paymentSchedule);
  const couponRecurrence: TaskRecurrence =
    funding.paymentSchedule === 'Monthly Interest' ? 'Monthly' : 'Quarterly';
  const cycleNote =
    funding.paymentSchedule === 'Bi-Annual' ? ' (Bi-Annual 6-month cycle)' : '';
  const couponDueDate = couponClockEligible ? computeNextFundingCouponDate(funding, today) : today;
  const couponRecurrenceEndDate = matParts?.isoDate;
  const couponSeriesId = `series-funding-coupon-${funding.id}`;
  const maturityMarker = matParts?.isoDate || funding.maturityDate || 'Open';

  nextTasks = upsertManagedTask(nextTasks, {
    taskId: `task-funding-coupon-${funding.id}`,
    active: couponClockEligible,
    title: `Process Lender Interest Payout: ${funding.lenderName} (${funding.returnRatePercent}% p.a.)`,
    description: `Schedule: ${funding.paymentSchedule}${cycleNote}. Terms: ${
      funding.returnTermsType
    } at ${funding.returnRatePercent}% p.a. Maturity: ${maturityMarker}. Linked deal: ${
      funding.linkedDealName || 'Portfolio Reserve'
    }.`,
    dueDate: couponDueDate,
    priority: 'High',
    linkedEntity,
    today,
    recurrence: couponRecurrence,
    recurrenceEndDate: couponRecurrenceEndDate,
    recurrenceGroupId: couponSeriesId,
    sourceChanged: (existing) => {
      if (prevFunding) {
        return (
          prevFunding.paymentSchedule !== funding.paymentSchedule ||
          prevFunding.returnTermsType !== funding.returnTermsType ||
          prevFunding.returnRatePercent !== funding.returnRatePercent ||
          prevFunding.maturityDate !== funding.maturityDate ||
          prevFunding.status !== funding.status
        );
      }
      return (
        !existing.description?.includes(`Schedule: ${funding.paymentSchedule}`) ||
        !existing.description?.includes(
          `Terms: ${funding.returnTermsType} at ${funding.returnRatePercent}% p.a.`
        ) ||
        !existing.description?.includes(`Maturity: ${maturityMarker}.`)
      );
    },
  });

  return nextTasks;
}

export function syncFundingDelayNoticeTask(
  tasks: TaskItem[],
  funding: FundingSource,
  delayDays: number,
  reason: string
): TaskItem[] {
  if (isSelfFundedOrInactiveFunding(funding)) {
    return tasks;
  }

  const today = getTodayISO();
  const entityName = funding.linkedDealName
    ? `${funding.lenderName} (${funding.linkedDealName})`
    : funding.lenderName;

  return upsertManagedTask(tasks, {
    taskId: `task-funding-delay-${funding.id}`,
    active: true,
    title: `Notify ${funding.lenderName} of +${delayDays}d Maturity Extension`,
    description: `Reason: ${reason}. Revised maturity date: ${funding.maturityDate}. Total extension: +${
      funding.delayExtensionDays || delayDays
    }d.`,
    dueDate: shiftIsoDate(today, 2),
    priority: 'High',
    linkedEntity: {
      type: 'funding',
      id: funding.id,
      name: entityName,
    },
    today,
    sourceChanged: () => true,
  });
}

export function countMissingFundingReminders(tasks: TaskItem[], funding: FundingSource): number {
  if (isSelfFundedOrInactiveFunding(funding)) return 0;
  const existingIds = new Set(tasks.map((t) => t.id));
  const synced = syncFundingTasks(tasks, funding);
  return synced.filter((t) => !existingIds.has(t.id)).length;
}

/**
 * Syncs 30-day Expiring Mandate alerts into owner tasks using deterministic IDs
 * (`task-mandate-expiry-${mandate.id}`), preserving user snoozes & completion history.
 * Returns the original `tasks` array reference when nothing changed.
 */
export function syncMandateExpiryTasks(
  tasks: TaskItem[],
  ownerMandates: PropertyMandate[],
  rentals: ReadonlyArray<Pick<RentalProperty, 'id' | 'title'>>,
  todayIso: string = getTodayISO()
): TaskItem[] {
  const rentalTitleById = new Map<string, string>();
  for (const r of rentals) {
    rentalTitleById.set(r.id, r.title);
  }

  const todayParsed = parseDateParts(todayIso);
  const todayMs = todayParsed ? todayParsed.timestamp : new Date(`${todayIso}T00:00:00Z`).getTime();

  let nextTasks = tasks;
  let mutated = false;
  const activeAlertIds = new Set<string>();

  for (const mandate of ownerMandates) {
    const taskId = `task-mandate-expiry-${mandate.id}`;
    const isTrackableStatus = mandate.status === 'active' || mandate.status === 'expired';
    const expiryParsed = parseDateParts(mandate.expiresAt);
    const expiryMs = expiryParsed
      ? expiryParsed.timestamp
      : new Date(`${mandate.expiresAt}T00:00:00Z`).getTime();
    const daysLeft = Number.isFinite(expiryMs)
      ? Math.ceil((expiryMs - todayMs) / MS_PER_DAY)
      : 999;

    const inAlertWindow = isTrackableStatus && daysLeft <= 30 && daysLeft >= -14;
    if (inAlertWindow) {
      activeAlertIds.add(taskId);
      const propertyTitle = rentalTitleById.get(mandate.propertyId) || 'Rental Property';
      const dueDate = clampToToday(shiftIsoDate(mandate.expiresAt, -30), todayIso);
      const priority: TaskItem['priority'] = daysLeft <= 7 ? 'Urgent' : 'High';
      const title =
        daysLeft < 0
          ? `Mandate Expired (${mandate.managerEmail}): ${propertyTitle}`
          : `Renew Management Mandate (${mandate.managerEmail}): ${propertyTitle}`;
      const description = `Management mandate for ${mandate.managerEmail} (${
        mandate.accessLevel === 'full_agent' ? 'Full Managing Agent' : 'Operations Manager'
      }) expires on ${mandate.expiresAt}. Review and renew or revoke access in Rentals.`;

      const before = nextTasks;
      nextTasks = upsertManagedTask(nextTasks, {
        taskId,
        active: true,
        title,
        description,
        dueDate,
        priority,
        linkedEntity: {
          type: 'rental',
          id: mandate.propertyId,
          name: propertyTitle,
        },
        today: todayIso,
        sourceChanged: (existing) =>
          !existing.description?.includes(mandate.expiresAt) ||
          !existing.description?.includes(mandate.managerEmail),
      });
      if (nextTasks !== before) {
        mutated = true;
      }
    }
  }

  // Clean up stale pending mandate expiry tasks for revoked, removed, or renewed (>30d) mandates
  const cleaned = nextTasks.filter((t) => {
    if (!t.id.startsWith('task-mandate-expiry-')) return true;
    if (t.status === 'Completed') return true;
    return activeAlertIds.has(t.id);
  });

  if (cleaned.length !== nextTasks.length) {
    nextTasks = cleaned;
    mutated = true;
  }

  return mutated ? nextTasks : tasks;
}

/**
 * Syncs optional 30-day Expiring Accountant Engagement alerts into owner tasks using
 * deterministic IDs (`task-accountant-expiry-${engagement.id}`).
 * Engagements with `expiresAt === null` (Ongoing) never trigger expiry alerts.
 */
export function syncAccountantExpiryTasks(
  tasks: TaskItem[],
  ownerEngagements: AccountantEngagement[],
  todayIso: string = getTodayISO()
): TaskItem[] {
  const todayParsed = parseDateParts(todayIso);
  const todayMs = todayParsed ? todayParsed.timestamp : new Date(`${todayIso}T00:00:00Z`).getTime();

  let nextTasks = tasks;
  let mutated = false;
  const activeAlertIds = new Set<string>();

  for (const eng of ownerEngagements || []) {
    if (!eng || !eng.expiresAt) continue;
    const effectiveStatus = resolveEffectiveAccountantStatus(eng.status, eng.expiresAt, todayIso);
    if (effectiveStatus !== 'active' && effectiveStatus !== 'expired') continue;

    const expiryParsed = parseDateParts(eng.expiresAt);
    const expiryMs = expiryParsed
      ? expiryParsed.timestamp
      : new Date(`${eng.expiresAt}T00:00:00Z`).getTime();
    const daysLeft = Number.isFinite(expiryMs)
      ? Math.ceil((expiryMs - todayMs) / MS_PER_DAY)
      : 999;

    const inAlertWindow = daysLeft <= 30 && daysLeft >= -14;
    if (inAlertWindow) {
      const taskId = `task-accountant-expiry-${eng.id}`;
      activeAlertIds.add(taskId);
      const label = eng.firmLabel || eng.accountantEmail;
      const dueDate = clampToToday(shiftIsoDate(eng.expiresAt, -30), todayIso);
      const priority: TaskItem['priority'] = daysLeft <= 7 ? 'Urgent' : 'High';
      const title =
        daysLeft < 0
          ? `Accountant Access Expired (${eng.accountantEmail}): ${label}`
          : `Renew Accountant Access (${eng.accountantEmail}): ${label}`;
      const description = `Read-only Accountant Workbench access for ${eng.accountantEmail} expires on ${eng.expiresAt}. Extend, keep ongoing, or revoke access in Settings.`;

      const before = nextTasks;
      nextTasks = upsertManagedTask(nextTasks, {
        taskId,
        active: true,
        title,
        description,
        dueDate,
        priority,
        linkedEntity: {
          type: 'general',
          id: eng.id,
          name: label,
        },
        today: todayIso,
        sourceChanged: (existing) =>
          !existing.description?.includes(eng.expiresAt || '') ||
          !existing.description?.includes(eng.accountantEmail),
      });
      if (nextTasks !== before) {
        mutated = true;
      }
    }
  }

  const cleaned = nextTasks.filter((t) => {
    if (!t.id.startsWith('task-accountant-expiry-')) return true;
    if (t.status === 'Completed') return true;
    return activeAlertIds.has(t.id);
  });

  if (cleaned.length !== nextTasks.length) {
    nextTasks = cleaned;
    mutated = true;
  }

  return mutated ? nextTasks : tasks;
}

/**
 * Removes pending auto-synced auction reminder tasks for an opportunity
 * (preserving Completed history and manual tasks).
 * Returns the original `tasks` array reference when nothing is removed.
 */
export function cleanupCompletedOpportunityAuctionTasks(
  tasks: TaskItem[],
  oppId: string
): TaskItem[] {
  const prepId = `task-auction-prep-${oppId}`;
  const dayId = `task-auction-day-${oppId}`;
  const filtered = tasks.filter(
    (t) => !(t.status === 'Pending' && (t.id === prepId || t.id === dayId))
  );
  return filtered.length === tasks.length ? tasks : filtered;
}

/**
 * Deterministically syncs pre-auction prep (-3d, High) and auction-day (Urgent)
 * reminders for an opportunity's `auctionDate` into `/tasks` (and calendar exports).
 * Preserves snoozed dueDates, Completed status, and exact array reference when unchanged.
 */
export function syncAuctionReminderTasks(
  tasks: TaskItem[],
  oppId: string,
  title: string,
  auctionDate?: string,
  options?: {
    prevAuctionDate?: string;
    isClosedOrPassed?: boolean;
    todayIso?: string;
  }
): TaskItem[] {
  const today = options?.todayIso ?? formatSastDateISO();
  const parsed = auctionDate ? parseDateParts(auctionDate) : null;

  if (!parsed || options?.isClosedOrPassed === true || parsed.isoDate < today) {
    return cleanupCompletedOpportunityAuctionTasks(tasks, oppId);
  }

  const normalizedDate = parsed.isoDate;
  const prevNormalized = options?.prevAuctionDate
    ? parseDateParts(options.prevAuctionDate)?.isoDate ?? options.prevAuctionDate
    : undefined;

  const linkedEntity: TaskItem['linkedEntity'] = {
    type: 'opportunity',
    id: oppId,
    name: title,
  };

  const hasSourceChanged = (existing: TaskItem): boolean => {
    if (options?.prevAuctionDate !== undefined) {
      return prevNormalized !== normalizedDate;
    }
    return existing.description
      ? !existing.description.includes(`(${normalizedDate})`)
      : true;
  };

  const tomorrowIso = shiftIsoDate(today, 1);
  const prepActive = normalizedDate > tomorrowIso;
  const prepDueDate = clampToToday(shiftIsoDate(normalizedDate, -3), today);

  // Upsert Auction Day first, then Prep so Prep sits ahead of Auction Day when freshly created
  let nextTasks = upsertManagedTask(tasks, {
    taskId: `task-auction-day-${oppId}`,
    active: true,
    title: `Auction Day: ${title}`,
    description: `Scheduled auction date (${normalizedDate}). Confirm registration number, MAO bid ceiling, and 10% deposit + Rule 68 commission readiness.`,
    dueDate: normalizedDate,
    priority: 'Urgent',
    linkedEntity,
    today,
    sourceChanged: hasSourceChanged,
  });

  nextTasks = upsertManagedTask(nextTasks, {
    taskId: `task-auction-prep-${oppId}`,
    active: prepActive,
    title: `Auction Prep & FICA Registration: ${title}`,
    description: `Verify Conditions of Sale, FICA registration & refundable deposit, municipal/levy arrears, and final MAO ceiling before auction day (${normalizedDate}).`,
    dueDate: prepDueDate,
    priority: 'High',
    linkedEntity,
    today,
    sourceChanged: hasSourceChanged,
  });

  return nextTasks;
}



