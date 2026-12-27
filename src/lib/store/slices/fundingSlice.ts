import { StateCreator } from 'zustand';
import { FundingSource } from '@/types';
import { RootStoreState, FundingSlice } from '../types';
import { INITIAL_FUNDING } from '../initialData';
import {
  syncFundingTasks,
  syncFundingDelayNoticeTask,
} from '../utils/taskSync';
import {
  computeFundingFacilityBalances,
  isActiveSeniorDevFacility,
} from '@/lib/calculations/fundingBalances';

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

      let next: FundingSource = { ...prev, ...updates };
      if (
        updates.drawnAmountZAR === undefined &&
        (updates.tranches !== undefined ||
          updates.capitalAmountZAR !== undefined ||
          updates.status !== undefined)
      ) {
        const recomputed = computeFundingFacilityBalances({
          ...next,
          drawnAmountZAR: undefined,
        }).drawnZAR;
        next = { ...next, drawnAmountZAR: recomputed };
      }

      const nextFlips =
        next.linkedDealId !== prev.linkedDealId
          ? state.flips.map((f) => {
              const hasId = (f.linkedFundingIds || []).includes(id);
              if (f.id === next.linkedDealId && !hasId) {
                return { ...f, linkedFundingIds: [...(f.linkedFundingIds || []), id] };
              }
              if (f.id !== next.linkedDealId && hasId) {
                return {
                  ...f,
                  linkedFundingIds: (f.linkedFundingIds || []).filter((fid) => fid !== id),
                };
              }
              return f;
            })
          : state.flips;

      const nextDrawn = computeFundingFacilityBalances(next).drawnZAR;
      const nextIsSeniorActive = isActiveSeniorDevFacility(next);
      const nextDevelopments = state.developments.map((d) => {
        if (d.linkedFundingSourceId === id && next.linkedDealId !== d.id) {
          return { ...d, linkedFundingSourceId: undefined };
        }
        if (next.linkedDealId === d.id) {
          const isAlreadyPrimary = d.linkedFundingSourceId === id;
          const hasOtherSeniorDebt =
            Boolean(d.linkedFundingSourceId && d.linkedFundingSourceId !== id) ||
            (!isAlreadyPrimary &&
              ((d.developmentFacilityDrawnZAR || 0) > 0 ||
                (d.developmentFacilityLimitZAR || 0) > 0));
          if (isAlreadyPrimary) {
            if (next.status === 'Settled') return d;
            return {
              ...d,
              developmentFacilityLimitZAR: next.capitalAmountZAR,
              developmentFacilityDrawnZAR: nextDrawn,
            };
          }
          if (nextIsSeniorActive && !hasOtherSeniorDebt) {
            return {
              ...d,
              linkedFundingSourceId: id,
              developmentFacilityLimitZAR: next.capitalAmountZAR,
              developmentFacilityDrawnZAR: nextDrawn,
            };
          }
        }
        return d;
      });

      return {
        funding: state.funding.map((f) => (f.id === id ? next : f)),
        flips: nextFlips,
        developments: nextDevelopments,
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
