'use client';

import React, { useState, useEffect } from 'react';
import { DevelopmentProject, BOQItem, DevelopmentSoftCosts } from '@/types';
import { DevelopmentFinancialSummary } from '@/lib/calculations/developments';
import { formatZAR, formatPercent } from '@/lib/formatters';
import { FlipBOQTable } from '@/components/flips/FlipBOQTable';
import { AddBOQItemModal } from '@/components/flips/modals/AddBOQItemModal';
import { exportFlipBOQCSV } from '@/lib/export/csvExport';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import {
  Coins,
  Building2,
  HardHat,
  Clock,
  FileCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export interface DevelopmentCostStackTabProps {
  development: DevelopmentProject;
  financials: DevelopmentFinancialSummary;
  readOnly?: boolean;
  defaultSoftCostsExpanded?: boolean;
  defaultTimelineExpanded?: boolean;
  onUpdateSoftCosts: (softCosts: Partial<DevelopmentSoftCosts>) => void;
  onUpdateDevelopment: (updates: Partial<DevelopmentProject>) => void;
  onAddBOQItem?: (item: Omit<BOQItem, 'id'>) => void;
  onUpdateBOQItem: (itemId: string, updates: Partial<BOQItem>) => void;
  onDeleteBOQItem: (itemId: string) => void;
  onExportBOQCSV?: () => void;
}

export function DevelopmentCostStackTab({
  development,
  financials,
  readOnly = false,
  defaultSoftCostsExpanded = false,
  defaultTimelineExpanded = false,
  onUpdateSoftCosts,
  onUpdateDevelopment,
  onAddBOQItem,
  onUpdateBOQItem,
  onDeleteBOQItem,
  onExportBOQCSV,
}: DevelopmentCostStackTabProps) {
  const [isSoftCostsOpen, setIsSoftCostsOpen] = useState(defaultSoftCostsExpanded);
  const [isTimelineOpen, setIsTimelineOpen] = useState(defaultTimelineExpanded);
  const totalMonths = (development.preApprovalMonths || 0) + (development.constructionMonths || 0);
  const softCosts = development.softCosts || {
    townPlannerZAR: 0,
    architectZAR: 0,
    structuralCivilEngineerZAR: 0,
    quantitySurveyorZAR: 0,
    nhbrcEnrolmentFeeZAR: 0,
    councilBulkContributionsZAR: 0,
    planScrutinyAndSubdivisionFeesZAR: 0,
    marketingAndShowUnitZAR: 0,
  };

  const storeSuppliers = usePortfolioStore((s) => s.suppliers);
  const suppliers =
    (typeof window === 'undefined' ? usePortfolioStore.getState().suppliers : storeSuppliers) ??
    [];

  // Add / Edit BOQ Item Modal State (reusing AddBOQItemModal for parity with /flips)
  const [isBOQModalOpen, setIsBOQModalOpen] = useState(false);
  const [editingBOQItem, setEditingBOQItem] = useState<BOQItem | null>(null);

  useEffect(() => {
    if (readOnly) {
      setIsBOQModalOpen(false);
      setEditingBOQItem(null);
    }
  }, [readOnly]);

  const handleExportCSV = () => {
    if (onExportBOQCSV) {
      onExportBOQCSV();
    } else {
      exportFlipBOQCSV({
        ...development,
        boq: development.boqItems || [],
      } as any);
    }
  };

  const handleSoftCostChange = (field: keyof DevelopmentSoftCosts, val: number) => {
    if (readOnly) return;
    onUpdateSoftCosts({ [field]: val });
  };

  return (
    <div data-testid="development-cost-stack-tab" className="space-y-6">
      {/* Overview Cards: Land, Soft, Hard, Holding */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Land & Acquisition */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Land & Acquisition</span>
            <Building2 className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-lg font-bold text-slate-900">
            {formatZAR(financials.totalLandAndAcquisitionZAR)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 space-y-0.5">
            <div>Purchase: {formatZAR(development.landPurchasePriceZAR)}</div>
            <div>Legal & Fees: {formatZAR(development.acquisitionCostsZAR)}</div>
            {development.sec118ArrearsZAR > 0 && (
              <div className="text-rose-600">Sec 118 Arrears: {formatZAR(development.sec118ArrearsZAR)}</div>
            )}
          </div>
        </div>

        {/* Soft Costs & Contributions */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Soft Costs & SPLUMA</span>
            <Coins className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-lg font-bold text-slate-900">
            {formatZAR(financials.totalSoftCostsZAR)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            <span>{formatPercent(financials.softCostsPercentOfTdc)} of Total Build Cost</span>
            <div className="text-[10px] text-slate-400 mt-0.5">Council bulk + Professional fees</div>
          </div>
        </div>

        {/* Hard Construction BOQ */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Hard Build BOQ</span>
            <HardHat className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-lg font-bold text-slate-900">
            {formatZAR(financials.activeHardBuildCostZAR)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            <span>Budget: {formatZAR(financials.budgetedHardBuildCostZAR)}</span>
            <div className="text-[10px] text-slate-400 mt-0.5">
              BOQ Spend: {formatZAR(financials.actualBoqSpendZAR)}
            </div>
          </div>
        </div>

        {/* Carrying Burn & Contingency */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Holding & Buffer</span>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-lg font-bold text-slate-900">
            {formatZAR(financials.totalHoldingAndContingencyZAR)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 space-y-0.5">
            <div>Carrying Burn: {formatZAR(financials.totalCarryingCostZAR)}</div>
            <div>Contingency ({development.contingencyPercent}%): {formatZAR(financials.contingencyReserveZAR)}</div>
          </div>
        </div>
      </div>

      {/* Section A: Professional Team Fees & Municipal Bulk Contributions (Collapsed by default) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <button
          type="button"
          data-testid="toggle-soft-costs-btn"
          aria-expanded={isSoftCostsOpen}
          onClick={() => setIsSoftCostsOpen((prev) => !prev)}
          className="w-full px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <FileCheck className="w-4 h-4 text-slate-500 shrink-0" />
            <span
              className="text-sm font-bold text-slate-900"
              title="Town planner, architect, engineer, QS, SPLUMA bulk, NHBRC & marketing"
            >
              Professional &amp; Council Fees
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-sm font-bold text-slate-900 tabular-nums">
              {formatZAR(financials.totalSoftCostsZAR)}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg">
              <span>{isSoftCostsOpen ? 'Hide' : readOnly ? 'View 8 Fees' : 'Edit 8 Fees'}</span>
              {isSoftCostsOpen ? (
                <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              )}
            </span>
          </div>
        </button>

        {isSoftCostsOpen && (
          <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-100 space-y-4">
            <p className="text-[11px] text-slate-500">
              {development.isVatRegisteredDeveloper
                ? 'Enter ZAR amounts VAT-inclusive where applicable — 15/115 input VAT is reclaimed on VAT-bearing professional/build costs (municipal bulk, scrutiny & NHBRC carry 0% VAT credit).'
                : 'Non-VAT registered developer: enter full ZAR contract amounts (no 15/115 VAT credit applied).'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Town Planner (SPLUMA)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">R</span>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={softCosts.townPlannerZAR || 0}
                onChange={(e) => !readOnly && handleSoftCostChange('townPlannerZAR', Number(e.target.value))}
                className="w-full rounded border border-slate-300 pl-6 pr-3 py-1.5 tabular-nums focus:ring-1 focus:ring-slate-400 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Rezoning, SDP & subdivision (incl. VAT)</span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Architect / Draftsperson
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">R</span>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={softCosts.architectZAR || 0}
                onChange={(e) => !readOnly && handleSoftCostChange('architectZAR', Number(e.target.value))}
                className="w-full rounded border border-slate-300 pl-6 pr-3 py-1.5 tabular-nums focus:ring-1 focus:ring-slate-400 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Working drawings & council (incl. VAT)</span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Structural & Civil Engineer
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">R</span>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={softCosts.structuralCivilEngineerZAR || 0}
                onChange={(e) => !readOnly && handleSoftCostChange('structuralCivilEngineerZAR', Number(e.target.value))}
                className="w-full rounded border border-slate-300 pl-6 pr-3 py-1.5 tabular-nums focus:ring-1 focus:ring-slate-400 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Slabs, raft foundations, stormwater (incl. VAT)</span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Quantity Surveyor (QS)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">R</span>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={softCosts.quantitySurveyorZAR || 0}
                onChange={(e) => !readOnly && handleSoftCostChange('quantitySurveyorZAR', Number(e.target.value))}
                className="w-full rounded border border-slate-300 pl-6 pr-3 py-1.5 tabular-nums focus:ring-1 focus:ring-slate-400 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Bank drawdown verification (incl. VAT)</span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Council Bulk Contributions
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">R</span>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={softCosts.councilBulkContributionsZAR || 0}
                onChange={(e) => !readOnly && handleSoftCostChange('councilBulkContributionsZAR', Number(e.target.value))}
                className="w-full rounded border border-slate-300 pl-6 pr-3 py-1.5 tabular-nums focus:ring-1 focus:ring-slate-400 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">SPLUMA Section 42 bulk services (VAT-exempt)</span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              NHBRC Enrolment Fee
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">R</span>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={softCosts.nhbrcEnrolmentFeeZAR || 0}
                onChange={(e) => !readOnly && handleSoftCostChange('nhbrcEnrolmentFeeZAR', Number(e.target.value))}
                className="w-full rounded border border-slate-300 pl-6 pr-3 py-1.5 tabular-nums focus:ring-1 focus:ring-slate-400 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Housing warranty certificate (statutory)</span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Plan Scrutiny & Council Fees
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">R</span>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={softCosts.planScrutinyAndSubdivisionFeesZAR || 0}
                onChange={(e) => !readOnly && handleSoftCostChange('planScrutinyAndSubdivisionFeesZAR', Number(e.target.value))}
                className="w-full rounded border border-slate-300 pl-6 pr-3 py-1.5 tabular-nums focus:ring-1 focus:ring-slate-400 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Municipal submission & approvals (VAT-exempt)</span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Marketing & Show Unit
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">R</span>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={softCosts.marketingAndShowUnitZAR || 0}
                onChange={(e) => !readOnly && handleSoftCostChange('marketingAndShowUnitZAR', Number(e.target.value))}
                className="w-full rounded border border-slate-300 pl-6 pr-3 py-1.5 tabular-nums focus:ring-1 focus:ring-slate-400 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">CGI renders, hoarding & brochures (incl. VAT)</span>
          </div>
            </div>
          </div>
        )}
      </div>

      {/* Section B: Hard Construction BOQ Table */}
      <FlipBOQTable
        title="Construction Budget (BOQ)"
        subtitle={
          development.isVatRegisteredDeveloper
            ? 'BOQ & hard-build budgets entered incl. 15% VAT (15/115 credit apportioned by for-sale GDV).'
            : 'Baseline hard-build estimates vs. actual contractor & supplier invoices.'
        }
        flip={{
          ...development,
          boq: development.boqItems || [],
          baselineRenovationBudgetZAR: financials.budgetedHardBuildCostZAR,
          numberOfUnits: development.units?.length || 0,
        } as any}
        readOnly={readOnly}
        unallocatedLabel="Unallocated Scope"
        onOpenAddBOQ={() => {
          if (readOnly) return;
          setEditingBOQItem(null);
          setIsBOQModalOpen(true);
        }}
        onEditBOQItem={(item) => {
          if (readOnly) return;
          setEditingBOQItem(item);
          setIsBOQModalOpen(true);
        }}
        onUpdateBOQItem={onUpdateBOQItem}
        onDeleteBOQItem={onDeleteBOQItem}
        onExportCSV={handleExportCSV}
      />

      {/* Section C: Holding Burn & Contingency Parameters (Collapsed by default) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <button
          type="button"
          data-testid="toggle-timeline-btn"
          aria-expanded={isTimelineOpen}
          onClick={() => setIsTimelineOpen((prev) => !prev)}
          className="w-full px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="text-sm font-bold text-slate-900">
              Timeline, Holding Costs &amp; Contingency
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-semibold text-slate-600 tabular-nums">
              {totalMonths} mos &bull; {formatZAR(financials.totalHoldingAndContingencyZAR)}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg">
              <span>{isTimelineOpen ? 'Hide' : readOnly ? 'View Timeline' : 'Edit Timeline'}</span>
              {isTimelineOpen ? (
                <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              )}
            </span>
          </div>
        </button>

        {isTimelineOpen && (
          <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-100">
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Pre-Approval Months</label>
            <div className="relative">
              <input
                type="number"
                min={0}
                disabled={readOnly}
                value={development.preApprovalMonths}
                onChange={(e) => !readOnly && onUpdateDevelopment({ preApprovalMonths: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 pl-3 pr-10 py-1.5 tabular-nums disabled:bg-slate-100 disabled:text-slate-500"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-slate-400">mos</span>
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Approvals & zoning timeline</span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Pre-Approval Holding (R/mo)</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">R</span>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={development.monthlyPreApprovalHoldingBurnZAR}
                onChange={(e) =>
                  !readOnly &&
                  onUpdateDevelopment({ monthlyPreApprovalHoldingBurnZAR: Number(e.target.value) })
                }
                className="w-full rounded border border-slate-300 pl-6 pr-9 py-1.5 tabular-nums disabled:bg-slate-100 disabled:text-slate-500"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-slate-400">/mo</span>
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Rates, basic utilities, site security</span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Construction Months</label>
            <div className="relative">
              <input
                type="number"
                min={1}
                disabled={readOnly}
                value={development.constructionMonths}
                onChange={(e) => !readOnly && onUpdateDevelopment({ constructionMonths: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 pl-3 pr-10 py-1.5 tabular-nums disabled:bg-slate-100 disabled:text-slate-500"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-slate-400">mos</span>
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Wet works to practical completion</span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Construction Holding (R/mo)</label>
            <div className="relative">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">R</span>
              <input
                type="number"
                min={0}
                step="any"
                disabled={readOnly}
                value={development.monthlyConstructionHoldingBurnZAR}
                onChange={(e) =>
                  !readOnly &&
                  onUpdateDevelopment({ monthlyConstructionHoldingBurnZAR: Number(e.target.value) })
                }
                className="w-full rounded border border-slate-300 pl-6 pr-9 py-1.5 tabular-nums disabled:bg-slate-100 disabled:text-slate-500"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-slate-400">/mo</span>
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Water, temporary power, security</span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Contingency Reserve (%)</label>
            <div className="relative">
              <input
                type="number"
                min={0}
                max={30}
                step={0.5}
                disabled={readOnly}
                value={development.contingencyPercent}
                onChange={(e) => !readOnly && onUpdateDevelopment({ contingencyPercent: Number(e.target.value) })}
                className="w-full rounded border border-slate-300 pl-3 pr-7 py-1.5 tabular-nums disabled:bg-slate-100 disabled:text-slate-500"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">%</span>
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">
              Reserve: {formatZAR(financials.contingencyReserveZAR)}
            </span>
          </div>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit BOQ Item Modal */}
      <AddBOQItemModal
        isOpen={isBOQModalOpen && !readOnly}
        editingItem={editingBOQItem}
        suppliers={suppliers}
        onClose={() => {
          setIsBOQModalOpen(false);
          setEditingBOQItem(null);
        }}
        onAdd={onAddBOQItem}
        onUpdate={onUpdateBOQItem}
      />
    </div>
  );
}
