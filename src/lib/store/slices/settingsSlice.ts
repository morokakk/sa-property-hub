import { StateCreator } from 'zustand';
import {
  InvestorProfile,
  AnalyzerDraft,
  AiSettings,
  DealStrategy,
  ProposalCopyOverrides,
  ProposalStrategyKey,
} from '@/types';
import { RootStoreState, SettingsSlice } from '../types';
import {
  INITIAL_INVESTOR_PROFILE,
  INITIAL_ANALYZER_DRAFT,
  DEFAULT_AI_SETTINGS,
  DEFAULT_ANALYZER_SECTION_ORDER,
  NAPKIN_VISIBLE_ANALYZER_SECTIONS,
  STRATEGY_NAPKIN_VISIBLE_SECTIONS,
} from '../initialData';
import {
  pruneProposalCopyOverrides,
  sanitizeProposalOverridesMap,
} from '@/lib/proposalCopy';

export const createSettingsSlice: StateCreator<
  RootStoreState,
  [['zustand/persist', unknown]],
  [],
  SettingsSlice
> = (set) => ({
  liquidCapitalReserve: 650_000,
  investorProfile: INITIAL_INVESTOR_PROFILE,
  analyzerDraft: INITIAL_ANALYZER_DRAFT,
  aiSettings: DEFAULT_AI_SETTINGS,
  rentalForecastView: 'wealth-only',
  completedGuideSteps: [],
  analyzerSectionOrder: [...DEFAULT_ANALYZER_SECTION_ORDER],
  hiddenAnalyzerSections: [],
  proposalOverridesByDealId: {},

  toggleGuideStep: (stepId) => {
    if (typeof stepId !== 'string' || stepId.trim().length === 0) return;
    set((state) => ({
      completedGuideSteps: state.completedGuideSteps.includes(stepId)
        ? state.completedGuideSteps.filter((id) => id !== stepId)
        : [...state.completedGuideSteps, stepId],
    }));
  },

  resetGuideProgress: () => set({ completedGuideSteps: [] }),

  setRentalForecastView: (mode) => set({ rentalForecastView: mode }),

  updateAiSettings: (updates) =>
    set((state) => ({
      aiSettings: { ...state.aiSettings, ...updates },
    })),

  updateInvestorProfile: (updates) =>
    set((state) => ({
      investorProfile: { ...state.investorProfile, ...updates },
    })),

  updateAnalyzerDraft: (patch) =>
    set((state) => ({
      analyzerDraft: { ...state.analyzerDraft, ...patch },
    })),

  updateLiquidReserve: (amount) => set({ liquidCapitalReserve: amount }),

  toggleAnalyzerSectionVisibility: (id) =>
    set((state) => ({
      hiddenAnalyzerSections: state.hiddenAnalyzerSections.includes(id)
        ? state.hiddenAnalyzerSections.filter((sectionId) => sectionId !== id)
        : [...state.hiddenAnalyzerSections, id],
    })),

  moveAnalyzerSection: (id, direction) =>
    set((state) => {
      const order = [...state.analyzerSectionOrder];
      const index = order.indexOf(id);
      if (index === -1) return state;
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= order.length) return state;
      const temp = order[index];
      order[index] = order[targetIndex];
      order[targetIndex] = temp;
      return { analyzerSectionOrder: order };
    }),

  applyAnalyzerLayoutPreset: (preset, strategy = 'Rental') =>
    set(() => {
      if (preset === 'napkin') {
        const visibleSet =
          STRATEGY_NAPKIN_VISIBLE_SECTIONS[strategy] ?? NAPKIN_VISIBLE_ANALYZER_SECTIONS;
        const hidden = DEFAULT_ANALYZER_SECTION_ORDER.filter(
          (id) => !visibleSet.includes(id)
        );
        return {
          hiddenAnalyzerSections: hidden,
        };
      }
      return {
        analyzerSectionOrder: [...DEFAULT_ANALYZER_SECTION_ORDER],
        hiddenAnalyzerSections: [],
      };
    }),

  setProposalCopyOverride: (dealId, patch) =>
    set((state) => {
      if (!dealId || !patch) return state;
      const existing = state.proposalOverridesByDealId[dealId] || {};
      const nextEntry: ProposalCopyOverrides = { ...existing };

      if ('executiveSummary' in patch) {
        if (patch.executiveSummary === undefined) {
          delete nextEntry.executiveSummary;
        } else {
          nextEntry.executiveSummary = patch.executiveSummary;
        }
      }
      if ('dealThesisQuote' in patch) {
        if (patch.dealThesisQuote === undefined) {
          delete nextEntry.dealThesisQuote;
        } else {
          nextEntry.dealThesisQuote = patch.dealThesisQuote;
        }
      }
      if ('sponsorMandate' in patch) {
        if (patch.sponsorMandate === undefined) {
          delete nextEntry.sponsorMandate;
        } else {
          nextEntry.sponsorMandate = patch.sponsorMandate;
        }
      }
      if ('customStrengths' in patch) {
        if (patch.customStrengths === undefined) {
          delete nextEntry.customStrengths;
        } else {
          nextEntry.customStrengths = [...patch.customStrengths];
        }
      }
      if ('customMitigants' in patch) {
        if (patch.customMitigants === undefined) {
          delete nextEntry.customMitigants;
        } else {
          nextEntry.customMitigants = [...patch.customMitigants];
        }
      }
      if ('customConditionsNote' in patch) {
        if (patch.customConditionsNote === undefined) {
          delete nextEntry.customConditionsNote;
        } else {
          nextEntry.customConditionsNote = patch.customConditionsNote;
        }
      }
      if ('strategyIntro' in patch) {
        if (patch.strategyIntro === undefined) {
          delete nextEntry.strategyIntro;
        } else {
          const mergedIntro: Partial<Record<ProposalStrategyKey, string>> = {
            ...(existing.strategyIntro || {}),
          };
          for (const [key, val] of Object.entries(patch.strategyIntro)) {
            const stratKey = key as ProposalStrategyKey;
            if (val === undefined) {
              delete mergedIntro[stratKey];
            } else {
              mergedIntro[stratKey] = val;
            }
          }
          if (Object.keys(mergedIntro).length > 0) {
            nextEntry.strategyIntro = mergedIntro;
          } else {
            delete nextEntry.strategyIntro;
          }
        }
      }
      if ('facilityTermMonths' in patch) {
        if (patch.facilityTermMonths === undefined) {
          delete nextEntry.facilityTermMonths;
        } else {
          nextEntry.facilityTermMonths = patch.facilityTermMonths;
        }
      }
      if ('fundingPosition' in patch) {
        if (patch.fundingPosition === undefined) {
          delete nextEntry.fundingPosition;
        } else {
          nextEntry.fundingPosition = patch.fundingPosition;
        }
      }
      if ('drawdownMode' in patch) {
        if (patch.drawdownMode === undefined) {
          delete nextEntry.drawdownMode;
        } else {
          nextEntry.drawdownMode = patch.drawdownMode;
        }
      }

      nextEntry.updatedAt = new Date().toISOString();
      const pruned = pruneProposalCopyOverrides(nextEntry);
      const nextMap = { ...state.proposalOverridesByDealId };
      if (!pruned) {
        if (!(dealId in nextMap)) return state;
        delete nextMap[dealId];
      } else {
        nextMap[dealId] = pruned;
      }
      return { proposalOverridesByDealId: nextMap };
    }),

  resetProposalCopyField: (dealId, field, strategyKey) =>
    set((state) => {
      const existing = state.proposalOverridesByDealId[dealId];
      if (!existing) return state;

      const nextEntry: ProposalCopyOverrides = { ...existing };
      if (field === 'strategyIntro' && strategyKey) {
        if (existing.strategyIntro) {
          const nextIntro = { ...existing.strategyIntro };
          delete nextIntro[strategyKey];
          if (Object.keys(nextIntro).length > 0) {
            nextEntry.strategyIntro = nextIntro;
          } else {
            delete nextEntry.strategyIntro;
          }
        }
      } else {
        delete nextEntry[field];
      }

      nextEntry.updatedAt = new Date().toISOString();
      const pruned = pruneProposalCopyOverrides(nextEntry);
      const nextMap = { ...state.proposalOverridesByDealId };
      if (!pruned) {
        delete nextMap[dealId];
      } else {
        nextMap[dealId] = pruned;
      }
      return { proposalOverridesByDealId: nextMap };
    }),

  resetProposalCopyOverrides: (dealId) =>
    set((state) => {
      const existing = state.proposalOverridesByDealId[dealId];
      if (!existing) return state;

      const nextEntry: ProposalCopyOverrides = { ...existing };
      delete nextEntry.executiveSummary;
      delete nextEntry.dealThesisQuote;
      delete nextEntry.sponsorMandate;
      delete nextEntry.strategyIntro;
      delete nextEntry.customStrengths;
      delete nextEntry.customMitigants;
      delete nextEntry.customConditionsNote;

      const pruned = pruneProposalCopyOverrides(nextEntry);
      const nextMap = { ...state.proposalOverridesByDealId };
      if (!pruned) {
        delete nextMap[dealId];
      } else {
        nextMap[dealId] = pruned;
      }
      return { proposalOverridesByDealId: nextMap };
    }),

  restoreProposalCopyOverrides: (dealId, snapshot) =>
    set((state) => {
      if (!dealId || !snapshot) return state;
      const cloned = sanitizeProposalOverridesMap({
        [dealId]: JSON.parse(JSON.stringify(snapshot)),
      })[dealId];
      if (!cloned) return state;
      return {
        proposalOverridesByDealId: {
          ...state.proposalOverridesByDealId,
          [dealId]: cloned,
        },
      };
    }),
});
