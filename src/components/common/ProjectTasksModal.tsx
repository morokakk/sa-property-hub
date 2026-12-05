'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  ListTodo,
  Lock,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { isAutoSyncedTask } from '@/lib/store/utils/taskSync';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import BottomSheetHandle from '@/components/common/BottomSheetHandle';
import { formatDate } from '@/lib/formatters';
import { formatDateParts } from '@/lib/calculations/recurrence';
import { isTaskOverdue, sortTasksChronologically } from '@/lib/calculations/taskCalendar';
import { TaskItem, TaskPriority, TaskRecurrence } from '@/types';

export interface ProjectTasksModalProps {
  isOpen: boolean;
  onClose: () => void;
  entityType: 'flip' | 'development' | 'rental' | 'funding';
  entityId: string;
  entityTitle: string;
  readOnly?: boolean;
  missingRemindersCount?: number;
  onSyncMissingReminders?: () => void;
}

type ModalStatusFilter = 'Active' | 'Completed' | 'All';

const DUE_DATE_PRESETS = [
  { label: 'Today', days: 0 },
  { label: '+3d', days: 3 },
  { label: '+7d', days: 7 },
  { label: '+30d', days: 30 },
] as const;

const PRIORITY_OPTIONS: TaskPriority[] = ['Low', 'Medium', 'High', 'Urgent'];

const PRIORITY_PILL_STYLES: Record<TaskPriority, { base: string; active: string }> = {
  Low: {
    base: 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100',
    active: 'bg-slate-900 text-white border-slate-900 shadow-2xs',
  },
  Medium: {
    base: 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100/70',
    active: 'bg-slate-900 text-white border-slate-900 shadow-2xs',
  },
  High: {
    base: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100/70',
    active: 'bg-amber-600 text-white border-amber-600 shadow-2xs',
  },
  Urgent: {
    base: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100/70',
    active: 'bg-rose-600 text-white border-rose-600 shadow-2xs',
  },
};

const RECURRENCE_OPTIONS: Array<{ value: TaskRecurrence; label: string }> = [
  { value: 'None', label: 'One-off' },
  { value: 'Weekly', label: 'Weekly' },
  { value: 'Monthly', label: 'Monthly' },
  { value: 'Quarterly', label: 'Quarterly' },
  { value: 'Annually', label: 'Annually' },
];

function getLocalTodayISO(): string {
  const now = new Date();
  return formatDateParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function addDaysLocalISO(daysFromToday: number): string {
  const target = new Date();
  target.setDate(target.getDate() + daysFromToday);
  return formatDateParts(target.getFullYear(), target.getMonth() + 1, target.getDate());
}

export default function ProjectTasksModal({
  isOpen,
  onClose,
  entityType,
  entityId,
  entityTitle,
  readOnly = false,
  missingRemindersCount = 0,
  onSyncMissingReminders,
}: ProjectTasksModalProps) {
  const storeTasks = usePortfolioStore((state) => state.tasks);
  const tasks =
    (typeof window === 'undefined' ? usePortfolioStore.getState().tasks : storeTasks) ?? [];
  const addTask = usePortfolioStore((state) => state.addTask);
  const toggleTaskStatus = usePortfolioStore((state) => state.toggleTaskStatus);
  const updateTask = usePortfolioStore((state) => state.updateTask);
  const deleteTask = usePortfolioStore((state) => state.deleteTask);

  const backdropDismiss = useModalBackdropDismiss(onClose);
  const sheetDrag = useBottomSheetDragToDismiss({ onClose });

  const [statusFilter, setStatusFilter] = useState<ModalStatusFilter>('Active');
  const [searchQuery, setSearchQuery] = useState('');
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);

  // Quick-Add Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(() => addDaysLocalISO(3));
  const [priority, setPriority] = useState<TaskPriority>('High');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('None');
  const [recurrenceEndDate, setRecurrenceEndDate] = useState('');
  const [formError, setFormError] = useState('');

  const todayISO = useMemo(() => getLocalTodayISO(), []);
  const snoozeTargetISO = useMemo(() => addDaysLocalISO(7), []);
  const presetDateMap = useMemo(
    () =>
      DUE_DATE_PRESETS.map((preset) => ({
        label: preset.label,
        iso: addDaysLocalISO(preset.days),
      })),
    []
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (readOnly && isQuickAddOpen) {
      setIsQuickAddOpen(false);
    }
  }, [readOnly, isQuickAddOpen]);

  const projectTasks = useMemo(() => {
    const linked = tasks.filter(
      (t) => t.linkedEntity?.type === entityType && t.linkedEntity?.id === entityId
    );
    return sortTasksChronologically(linked);
  }, [tasks, entityType, entityId]);

  const activeCount = useMemo(
    () => projectTasks.filter((t) => t.status !== 'Completed').length,
    [projectTasks]
  );
  const completedCount = useMemo(
    () => projectTasks.filter((t) => t.status === 'Completed').length,
    [projectTasks]
  );
  const overdueCount = useMemo(
    () => projectTasks.filter((t) => isTaskOverdue(t, todayISO)).length,
    [projectTasks, todayISO]
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projectTasks.filter((t) => {
      if (statusFilter === 'Active' && t.status === 'Completed') return false;
      if (statusFilter === 'Completed' && t.status !== 'Completed') return false;
      if (q) {
        const hay = `${t.title} ${t.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [projectTasks, statusFilter, searchQuery]);

  if (!isOpen) return null;

  const entityLabel =
    entityType === 'flip'
      ? 'Buy-and-Flip Project'
      : entityType === 'development'
      ? 'Development Project'
      : entityType === 'rental'
      ? 'Rental Property'
      : 'Funding Facility';
  const openBadgeLabel = `${activeCount} Open`;
  const overdueBadgeLabel = `${overdueCount} Overdue`;
  const activeFilterLabel = `Active (${activeCount})`;
  const completedFilterLabel = `Completed (${completedCount})`;
  const allFilterLabel = `All (${projectTasks.length})`;
  const missingSyncLabel =
    missingRemindersCount === 1
      ? 'Sync 1 Missing Reminder'
      : `Sync ${missingRemindersCount} Missing Reminders`;
  const deepLinkHref = `/tasks?entityType=${entityType}&entityId=${encodeURIComponent(entityId)}`;
  const showMissingSync = !readOnly && missingRemindersCount > 0 && Boolean(onSyncMissingReminders);

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Please enter a task title.');
      return;
    }

    addTask({
      title: trimmedTitle,
      description: description.trim() || undefined,
      dueDate: dueDate || addDaysLocalISO(3),
      priority,
      status: 'Pending',
      recurrence: recurrence !== 'None' ? recurrence : undefined,
      recurrenceEndDate:
        recurrence !== 'None' && recurrenceEndDate ? recurrenceEndDate : undefined,
      linkedEntity: {
        type: entityType,
        id: entityId,
        name: entityTitle,
      },
    });

    setTitle('');
    setDescription('');
    setDueDate(addDaysLocalISO(3));
    setPriority('High');
    setRecurrence('None');
    setRecurrenceEndDate('');
    setFormError('');
    setIsQuickAddOpen(false);
    if (statusFilter === 'Completed') {
      setStatusFilter('Active');
    }
  };

  const renderTaskRow = (task: TaskItem) => {
    const overdue = isTaskOverdue(task, todayISO);
    const isCompleted = task.status === 'Completed';
    const isAuto = isAutoSyncedTask(task);
    const priorityBadgeClass =
      task.priority === 'Urgent'
        ? 'bg-rose-100 text-rose-800'
        : task.priority === 'High'
        ? 'bg-amber-100 text-amber-800'
        : task.priority === 'Medium'
        ? 'bg-sky-100 text-sky-800'
        : 'bg-slate-100 text-slate-700';

    const rowSurfaceClass = isCompleted
      ? 'border-slate-200 bg-slate-50/70 opacity-75'
      : overdue
      ? 'border-slate-200 border-l-4 border-l-rose-500 bg-white'
      : 'border-slate-200 bg-white';

    return (
      <div
        key={task.id}
        data-testid={`project-task-row-${task.id}`}
        className={`rounded-xl border p-3.5 shadow-2xs transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${rowSurfaceClass}`}
      >
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <input
            type="checkbox"
            checked={isCompleted}
            disabled={readOnly}
            onChange={() => {
              if (!readOnly) toggleTaskStatus(task.id);
            }}
            aria-label={`Mark "${task.title}" as completed`}
            className={`mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0 ${
              readOnly ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
            }`}
          />

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${priorityBadgeClass}`}>
                {task.priority}
              </span>

              {isAuto && (
                <span
                  data-testid={`project-task-auto-badge-${task.id}`}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200"
                >
                  <Sparkles className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                  <span>Auto</span>
                </span>
              )}

              {task.recurrence && task.recurrence !== 'None' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                  <Repeat className="w-2.5 h-2.5 shrink-0" />
                  <span>{task.recurrence}</span>
                </span>
              )}

              <span
                className={`text-xs font-semibold ${
                  isCompleted ? 'line-through text-slate-500' : 'text-slate-900'
                }`}
              >
                {task.title}
              </span>
            </div>

            {task.description && (
              <p className="text-xs text-slate-500 leading-relaxed whitespace-pre-line">
                {task.description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
              {overdue ? (
                <span
                  data-testid={`project-task-overdue-${task.id}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold"
                >
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>Overdue: {formatDate(task.dueDate)}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-medium text-slate-500">
                  <Calendar className="w-3 h-3 shrink-0 text-slate-400" />
                  <span>Due {formatDate(task.dueDate)}</span>
                </span>
              )}

              {task.recurrence && task.recurrence !== 'None' && task.recurrenceEndDate && (
                <span className="text-indigo-600 font-medium">
                  Repeats until {formatDate(task.recurrenceEndDate)}
                </span>
              )}
            </div>
          </div>
        </div>

        {!readOnly && (
          <div className="flex items-center gap-2 self-end sm:self-start shrink-0">
            {overdue && !isCompleted && (
              <button
                type="button"
                data-testid={`project-task-snooze-${task.id}`}
                onClick={() => updateTask(task.id, { dueDate: snoozeTargetISO })}
                title="Snooze due date +7 days from today"
                className="inline-flex items-center px-2 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold tabular-nums cursor-pointer whitespace-nowrap"
              >
                +7d
              </button>
            )}

            <button
              type="button"
              data-testid={`project-task-delete-${task.id}`}
              onClick={() => deleteTask(task.id)}
              aria-label={`Delete "${task.title}"`}
              title="Delete task"
              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      {...backdropDismiss}
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-tasks-modal-title"
      data-testid="project-tasks-modal"
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={sheetDrag.sheetStyle}
        className="bg-white rounded-t-3xl sm:rounded-2xl max-w-2xl w-full max-h-[88svh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden cursor-default"
      >
        <div className="px-5 pt-2 sm:hidden">
          <BottomSheetHandle className="mb-1" {...sheetDrag.dragHandleProps} />
        </div>

        {/* Header */}
        <div
          {...sheetDrag.dragHandleProps}
          className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-start justify-between gap-3 touch-none sm:touch-auto select-none sm:select-auto"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0 mt-0.5">
              <ListTodo className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="project-tasks-modal-title"
                  className="text-base font-bold text-slate-900 truncate"
                >
                  Project Tasks &amp; Reminders
                </h2>
                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-amber-100 text-amber-800 border border-amber-300 tabular-nums">
                  {openBadgeLabel}
                </span>
                {overdueCount > 0 && (
                  <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-rose-100 text-rose-800 border border-rose-300 tabular-nums">
                    {overdueBadgeLabel}
                  </span>
                )}
                {readOnly && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full bg-slate-200 text-slate-800 border border-slate-300">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>Read-Only View</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {entityTitle} ({entityLabel})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close project tasks modal"
            data-testid="close-project-tasks-modal-btn"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Read-Only Banner */}
        {readOnly && (
          <div
            data-testid="project-tasks-readonly-banner"
            className="px-5 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center gap-2 text-xs font-medium text-slate-700"
          >
            <Lock className="w-3.5 h-3.5 text-slate-600 shrink-0" />
            <span>
              Read-Only Deal Room Preview is active. You can filter and inspect linked tasks, while adding, completing, snoozing, deleting, and reminder syncing are locked.
            </span>
          </div>
        )}

        {/* Toolbar: Filter Pills + Search + Quick Add / Sync */}
        <div className="px-5 py-3 border-b border-slate-200 bg-white space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="tablist"
              aria-label="Filter project tasks"
            >
              {(
                [
                  { key: 'Active', label: activeFilterLabel },
                  { key: 'Completed', label: completedFilterLabel },
                  { key: 'All', label: allFilterLabel },
                ] as const
              ).map((tab) => {
                const isSelected = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-testid={`project-tasks-filter-${tab.key.toLowerCase()}`}
                    onClick={() => setStatusFilter(tab.key)}
                    className={`px-3 py-1 rounded-full border text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {!readOnly && (
              <div className="flex flex-wrap items-center gap-2">
                {showMissingSync && (
                  <button
                    type="button"
                    data-testid="sync-missing-reminders-btn"
                    onClick={onSyncMissingReminders}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold tabular-nums cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    <span>{missingSyncLabel}</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="project-tasks-quick-add-toggle"
                  onClick={() => setIsQuickAddOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>{isQuickAddOpen ? 'Hide Form' : 'Add Task'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter tasks by title or notes..."
              aria-label="Filter project tasks"
              className="w-full pl-8 pr-8 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50 focus:bg-white text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear project task search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/50">
          {/* Quick-Add Form */}
          {!readOnly && isQuickAddOpen && (
            <form
              onSubmit={handleQuickAddSubmit}
              noValidate
              data-testid="project-tasks-quick-add-form"
              className="bg-white rounded-xl border border-slate-200 p-4 space-y-3.5 text-xs shadow-2xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">New Pre-Linked Task</span>
                <span className="text-[11px] text-slate-500 truncate max-w-[220px]">
                  {entityTitle}
                </span>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium"
                >
                  {formError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Task Title *</label>
                <input
                  type="text"
                  name="projectTaskTitle"
                  autoComplete="off"
                  required
                  placeholder="e.g. Confirm municipal rates clearance figures"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (formError) setFormError('');
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg min-h-[40px]"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Description / Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  name="projectTaskDescription"
                  autoComplete="off"
                  placeholder="Attorney ref, contractor milestone, or council details..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg resize-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  name="projectTaskDueDate"
                  autoComplete="off"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg min-h-[40px]"
                />
                <div
                  className="flex flex-wrap gap-1.5 mt-1.5"
                  role="group"
                  aria-label="Quick Due Date Presets"
                >
                  {presetDateMap.map((preset) => {
                    const isSelected = dueDate === preset.iso;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setDueDate(preset.iso)}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold tabular-nums whitespace-nowrap cursor-pointer ${
                          isSelected
                            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Priority</label>
                <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Task Priority">
                  {PRIORITY_OPTIONS.map((opt) => {
                    const isSelected = priority === opt;
                    const classes = isSelected
                      ? PRIORITY_PILL_STYLES[opt].active
                      : PRIORITY_PILL_STYLES[opt].base;
                    return (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setPriority(opt)}
                        className={`px-2 py-2 rounded-lg border text-xs font-semibold text-center whitespace-nowrap cursor-pointer ${classes}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Recurrence Schedule
                  </label>
                  <div
                    className="flex flex-wrap gap-1.5"
                    role="group"
                    aria-label="Recurrence Schedule"
                  >
                    {RECURRENCE_OPTIONS.map((opt) => {
                      const isSelected = recurrence === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setRecurrence(opt.value)}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer ${
                            isSelected
                              ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {recurrence !== 'None' && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Repeat Until (Optional)
                    </label>
                    <input
                      type="date"
                      name="projectTaskRecurrenceEndDate"
                      autoComplete="off"
                      value={recurrenceEndDate}
                      min={dueDate}
                      onChange={(e) => setRecurrenceEndDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg min-h-[40px]"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsQuickAddOpen(false);
                    setFormError('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="project-tasks-submit-btn"
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                >
                  Save Task
                </button>
              </div>
            </form>
          )}

          {/* Task List */}
          {filteredTasks.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="text-xs font-semibold text-slate-700">
                {projectTasks.length === 0
                  ? 'No linked tasks or reminders for this project yet.'
                  : 'No tasks match your selected filter.'}
              </p>
              <p className="text-[11px] text-slate-400">
                {!readOnly
                  ? 'Use Add Task above or Sync Missing Reminders when statutory dates are populated.'
                  : 'Switch filter tabs above to inspect other task statuses.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">{filteredTasks.map((task) => renderTaskRow(task))}</div>
          )}
        </div>

        {/* Footer Deep-Link */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex items-center justify-between gap-3 text-xs">
          <span className="text-slate-500 tabular-nums">
            Showing {filteredTasks.length} of {projectTasks.length} linked tasks
          </span>
          <Link
            href={deepLinkHref}
            onClick={onClose}
            data-testid="project-tasks-open-full-link"
            className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
          >
            <span>Open in /tasks</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </Link>
        </div>
      </div>
    </div>
  );
}
