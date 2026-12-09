import { StateCreator } from 'zustand';
import { FundingSource } from '@/types';
import { RootStoreState, FundingSlice } from '../types';
import { INITIAL_FUNDING } from '../initialData';
import {
  syncFundingTasks,
  syncFundingDelayNoticeTask,
} from '../utils/taskSync';

export const createFundingSlice: StateCreator<
  RootStoreState,
  [['zustand/persist', unknown]],
  [],
  FundingSlice
> = (set, get) => ({
  funding: INITIAL_FUNDING,

  addFunding: (source) =>
    set((state) => ({
      funding: [source, ...state.funding],
      tasks: syncFundingTasks(state.tasks, source),
    })),

  updateFunding: (id, updates) =>
    set((state) => {
      const prev = state.funding.find((f) => f.id === id);
      if (!prev) return state;

      const next: FundingSource = { ...prev, ...updates };
      return {
        funding: state.funding.map((f) => (f.id === id ? next : f)),
        tasks: syncFundingTasks(state.tasks, next, prev),
      };
    }),

  deleteFunding: (id) =>
    set((state) => ({
      funding: state.funding.filter((f) => f.id !== id),
      tasks: state.tasks.filter((t) => t.linkedEntity?.id !== id),
      developments: state.developments.map((d) =>
        d.linkedFundingSourceId === id
          ? { ...d, linkedFundingSourceId: undefined }
          : d
      ),
      flips: state.flips.map((f) =>
        f.linkedFundingIds?.includes(id)
          ? { ...f, linkedFundingIds: f.linkedFundingIds.filter((fid) => fid !== id) }
          : f
      ),
    })),

  syncFundingWithDealDelay: (fundingId, delayDays, reason) =>
    set((state) => {
      const prev = state.funding.find((f) => f.id === fundingId);
      if (!prev) return state;

      const originalMaturity = prev.originalMaturityDate || prev.maturityDate;
      const currentDelay = prev.delayExtensionDays || 0;
      const newTotalDelay = currentDelay + delayDays;

      const [yearStr, monthStr, dayStr] = originalMaturity.split('-');
      const year = Number(yearStr);
      const month = Number(monthStr);
      const day = Number(dayStr);
      let newMaturityStr = originalMaturity;
      if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
        const utcDate = new Date(Date.UTC(year, month - 1, day));
        utcDate.setUTCDate(utcDate.getUTCDate() + newTotalDelay);
        newMaturityStr = utcDate.toISOString().slice(0, 10);
      }

      const newNotes = prev.delayNotes
        ? `${prev.delayNotes}; +${delayDays}d: ${reason}`
        : `+${delayDays}d: ${reason}`;

      const next: FundingSource = {
        ...prev,
        originalMaturityDate: originalMaturity,
        maturityDate: newMaturityStr,
        delayExtensionDays: newTotalDelay,
        delayNotes: newNotes,
      };

      let nextTasks = syncFundingTasks(state.tasks, next, prev);
      nextTasks = syncFundingDelayNoticeTask(nextTasks, next, delayDays, reason);

      return {
        funding: state.funding.map((f) => (f.id === fundingId ? next : f)),
        tasks: nextTasks,
      };
    }),

  syncFundingReminders: (fundingId) => {
    const target = get().funding.find((f) => f.id === fundingId);
    if (
      !target ||
      target.status === 'Settled' ||
      target.status === 'Standby' ||
      target.fundingType === 'Phased Own-Cash (Brick-by-Brick)'
    ) {
      return 0;
    }

    const currentTasks = get().tasks;
    const prevIds = new Set(currentTasks.map((t) => t.id));
    const nextTasks = syncFundingTasks(currentTasks, target, target);
    const addedCount = nextTasks.filter((t) => !prevIds.has(t.id)).length;

    if (addedCount > 0) {
      set({ tasks: nextTasks });
    }
    return addedCount;
  },
});
