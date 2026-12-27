'use client';

import React, { useMemo, useState } from 'react';
import { FlipProject, BOQItem } from '@/types';
import { formatZAR } from '@/lib/formatters';
import { getEffectiveBoqItemCostZAR } from '@/lib/calculations/flips';
import { FileSpreadsheet, Plus, Pencil, Trash2, CheckCircle2, Search, X } from 'lucide-react';

export interface FlipBOQTableProps {
  flip: FlipProject;
  title?: string;
  subtitle?: string;
  readOnly?: boolean;
  unallocatedLabel?: string;
  onOpenAddBOQ: () => void;
  onEditBOQItem?: (item: BOQItem) => void;
  onUpdateBOQItem: (itemId: string, updates: Partial<BOQItem>) => void;
  onDeleteBOQItem: (itemId: string) => void;
  onExportCSV: () => void;
}

export function FlipBOQTable({
  flip,
  title = 'Renovation Budget (BOQ)',
  subtitle = 'Baseline estimates vs. actual contractor & supplier invoices with phase milestones and sponsor barter tracking.',
  readOnly = false,
  unallocatedLabel = 'Reserve',
  onOpenAddBOQ,
  onEditBOQItem,
  onUpdateBOQItem,
  onDeleteBOQItem,
  onExportCSV,
}: FlipBOQTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const boqItems = flip.boq || [];

  const filteredBoqItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return boqItems;
    return boqItems.filter((item) =>
      [
        item.category,
        item.itemDescription,
        item.supplierOrContractor,
        item.invoiceRef,
        item.milestonePhase,
        item.status,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    );
  }, [boqItems, searchQuery]);

  // Table summary calculations (always across full BOQ items using canonical effective cost helper)
  const totalBaselineZAR = boqItems.reduce((acc, i) => acc + (i.baselineTotalZAR || 0), 0);
  const totalActualCostZAR = boqItems.reduce((acc, i) => acc + getEffectiveBoqItemCostZAR(i), 0);
  const totalVarianceZAR = totalActualCostZAR - totalBaselineZAR;
  const totalSponsorSavingsZAR = boqItems.reduce((acc, i) => {
    if (!i.isSponsoredOrBarter) return acc;
    const retail = i.commercialRetailValueZAR || i.baselineTotalZAR || 0;
    return acc + Math.max(0, retail - getEffectiveBoqItemCostZAR(i));
  }, 0);
  const contingencyBufferZAR = Math.max(0, flip.baselineRenovationBudgetZAR - totalActualCostZAR);
  const effectivePerUnitCostZAR = Math.round(
    (boqItems.length > 0 ? totalActualCostZAR : (flip.baselineRenovationBudgetZAR || 0)) /
      Math.max(1, flip.numberOfUnits || 1)
  );

  const completedCount = boqItems.filter((i) => i.status === 'Completed').length;
  const inProgressCount = boqItems.filter((i) => i.status === 'In Progress').length;
  const quotedCount = boqItems.filter((i) => i.status === 'Quoted').length;
  const notStartedCount = boqItems.filter((i) => i.status === 'Not Started').length;

  return (
    <div id="flips-boq" className="scroll-mt-20 bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
      <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <span>{title}</span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              {boqItems.length} Line Items
            </span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {boqItems.length > 0 && (
            <button
              type="button"
              onClick={onExportCSV}
              title="Download Bill of Quantities as CSV"
              className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold px-3 py-2 rounded-lg shadow-2xs transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Export BOQ (CSV)</span>
            </button>
          )}
          <button
            type="button"
            disabled={readOnly}
            onClick={() => !readOnly && onOpenAddBOQ()}
            className={`inline-flex items-center gap-1 text-xs font-semibold px-3 py-2 rounded-lg transition-colors shadow-xs ${
              readOnly
                ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add BOQ Item</span>
          </button>
        </div>
      </div>

      {/* Search / Trade Filter Strip */}
      <div className="px-4 sm:px-5 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            data-testid="boq-search-input"
            aria-label="Filter BOQ line items"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter trades, scope, or supplier (e.g. Plumbing, Buco)..."
            className="w-full text-xs pl-8 pr-8 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-emerald-600 focus:border-emerald-600"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear BOQ filter"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {searchQuery.trim() && (
          <span className="text-[11px] font-semibold text-slate-600 shrink-0">
            Showing {filteredBoqItems.length} of {boqItems.length} line items
          </span>
        )}
      </div>

      <div className="overflow-x-auto relative w-full">
        <table className="w-full min-w-[760px] text-left text-xs border-collapse">
          <thead className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-xs">
            <tr className="border-b border-slate-200 text-slate-500 uppercase font-semibold text-[10px] tracking-wider">
              <th className="py-2.5 px-2 pl-3">Trade Category</th>
              <th className="py-2.5 px-2">Draw Phase</th>
              <th className="py-2.5 px-2">Scope / Item Description</th>
              <th className="py-2.5 px-2 whitespace-nowrap">Unit / Qty</th>
              <th className="py-2.5 px-2 whitespace-nowrap">Baseline</th>
              <th className="py-2.5 px-2 whitespace-nowrap">Actual</th>
              <th className="py-2.5 px-2 whitespace-nowrap">Variance</th>
              <th className="py-2.5 px-2">Supplier / Contractor</th>
              <th className="py-2.5 px-2">Status</th>
              <th className="py-2.5 px-2 pr-3 w-[68px] text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {filteredBoqItems.length === 0 && searchQuery.trim() ? (
              <tr>
                <td colSpan={10} className="py-8 px-4 text-center text-xs text-slate-500">
                  <span>No BOQ items match &ldquo;{searchQuery.trim()}&rdquo;.</span>{' '}
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="font-bold text-emerald-700 hover:text-emerald-900 underline cursor-pointer ml-1"
                  >
                    Clear filter
                  </button>
                </td>
              </tr>
            ) : (
              filteredBoqItems.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                <td
                  className="py-2.5 px-2 pl-3 font-semibold text-slate-900 max-w-[118px] truncate"
                  title={item.category}
                >
                  {item.category}
                </td>
                <td className="py-2.5 px-2">
                  <select
                    value={item.milestonePhase || 'First Fix / Wet Works'}
                    disabled={readOnly}
                    onChange={(e) =>
                      !readOnly &&
                      onUpdateBOQItem(item.id, {
                        milestonePhase: e.target.value as NonNullable<BOQItem['milestonePhase']>,
                      })
                    }
                    className={`w-[116px] text-[10px] font-semibold px-1.5 py-1 rounded-md border border-slate-200 shadow-2xs block ${
                      readOnly
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'cursor-pointer bg-slate-50 text-slate-700 hover:bg-white'
                    }`}
                    title={readOnly ? 'Locked in Read-Only View' : 'Change milestone draw phase'}
                  >
                    <option value="Deposit">Phase 1: Deposit</option>
                    <option value="First Fix / Wet Works">Phase 2: First Fix</option>
                    <option value="Finishes">Phase 3: Finishes</option>
                    <option value="Retention">Phase 4: Retention</option>
                  </select>
                  {item.retentionPercent && item.retentionPercent > 0 ? (
                    <span className="text-[9px] text-amber-800 font-bold bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded mt-1 inline-block">
                      {item.retentionPercent}% Ret
                    </span>
                  ) : null}
                </td>
                <td className="py-2.5 px-2 min-w-[140px] max-w-[210px]">
                  <div className="font-medium text-slate-800 leading-snug">{item.itemDescription}</div>
                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                    {item.invoiceRef && (
                      <span className="text-[10px] text-slate-400 font-mono">
                        Ref: {item.invoiceRef}
                      </span>
                    )}
                    {item.isSponsoredOrBarter && (
                      <span className="inline-flex items-center gap-1 text-[9px] bg-slate-100 text-slate-600 font-semibold px-1.5 py-0.5 rounded border border-slate-200">
                        <span>Sponsor Barter • Retail {formatZAR(item.commercialRetailValueZAR || item.baselineTotalZAR)}</span>
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-2.5 px-2 text-slate-500 whitespace-nowrap">
                  {item.quantity} {item.unit}
                </td>
                <td className="py-2.5 px-2 font-medium text-slate-700 whitespace-nowrap tabular-nums">
                  {formatZAR(item.baselineTotalZAR)}
                </td>
                <td className="py-2.5 px-2 font-bold text-slate-900 whitespace-nowrap tabular-nums">
                  {(() => {
                    const effectiveCost = getEffectiveBoqItemCostZAR(item);
                    const isUninvoicedEstimate =
                      !item.isSponsoredOrBarter && (!item.actualCostZAR || item.actualCostZAR <= 0);
                    return (
                      <>
                        <div className={`leading-snug ${isUninvoicedEstimate ? 'text-slate-500 font-medium' : ''}`}>
                          {isUninvoicedEstimate ? `Est. ${formatZAR(effectiveCost)}` : formatZAR(effectiveCost)}
                        </div>
                        {item.isSponsoredOrBarter && (
                          <div className="text-[9px] text-slate-500 font-normal">
                            Retail: {formatZAR(item.commercialRetailValueZAR || item.baselineTotalZAR)}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </td>
                <td className="py-2.5 px-2 whitespace-nowrap tabular-nums">
                  {(() => {
                    const effectiveVariance =
                      getEffectiveBoqItemCostZAR(item) - (item.baselineTotalZAR || 0);
                    return (
                      <span
                        className={`font-bold leading-snug ${
                          effectiveVariance <= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {effectiveVariance > 0
                          ? `+${formatZAR(effectiveVariance)}`
                          : formatZAR(effectiveVariance)}
                      </span>
                    );
                  })()}
                </td>
                <td className="py-2.5 px-2 text-slate-600 font-medium max-w-[120px] truncate" title={item.supplierOrContractor}>
                  {item.supplierOrContractor}
                </td>
                <td className="py-2.5 px-2">
                  <select
                    value={item.status}
                    disabled={readOnly}
                    onChange={(e) =>
                      !readOnly &&
                      onUpdateBOQItem(item.id, {
                        status: e.target.value as BOQItem['status'],
                      })
                    }
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md border ${
                      readOnly
                        ? 'bg-slate-100 text-slate-500 border-slate-200 cursor-not-allowed'
                        : item.status === 'Completed'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 cursor-pointer'
                        : 'bg-slate-100 text-slate-700 border-slate-200 cursor-pointer'
                    }`}
                  >
                    <option value="Not Started">Not Started</option>
                    <option value="Quoted">Quoted</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                  </select>
                </td>
                <td className="py-2.5 px-2 pr-3 w-[68px] text-right whitespace-nowrap">
                  {confirmDeleteId === item.id && !readOnly ? (
                    <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded-md">
                      <span className="text-[10px] font-semibold text-rose-800">Delete?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteBOQItem(item.id);
                          setConfirmDeleteId(null);
                        }}
                        className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1">
                      {onEditBOQItem && (
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => !readOnly && onEditBOQItem(item)}
                          className={`p-1 rounded transition-colors ${
                            readOnly
                              ? 'text-slate-300 cursor-not-allowed'
                              : 'text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer'
                          }`}
                          title={readOnly ? 'Locked in Read-Only View' : 'Edit BOQ line item'}
                          aria-label={`Edit ${item.itemDescription}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => {
                          if (readOnly) return;
                          setConfirmDeleteId(item.id);
                        }}
                        className={`p-1 rounded transition-colors ${
                          readOnly
                            ? 'text-slate-300 cursor-not-allowed'
                            : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer'
                        }`}
                        title={readOnly ? 'Locked in Read-Only View' : 'Delete line item'}
                        aria-label={`Delete ${item.itemDescription}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </td>
              </tr>
              ))
            )}
          </tbody>
          {/* Sticky Totals Summary Footer */}
          <tfoot className="sticky bottom-0 z-10 bg-slate-100/95 backdrop-blur-xs border-t-2 border-slate-300 font-bold text-slate-900 text-xs shadow-xs">
            <tr>
              <td className="py-2.5 px-2 pl-3 text-slate-900 whitespace-nowrap">
                <div>Total ({boqItems.length} Items)</div>
                {searchQuery.trim() && (
                  <div className="text-[10px] font-medium text-slate-500 whitespace-normal">
                    Showing {filteredBoqItems.length} of {boqItems.length}
                  </div>
                )}
              </td>
              <td className="py-2.5 px-2 text-[11px] text-slate-600 whitespace-nowrap">
                4 Phases
              </td>
              <td className="py-2.5 px-2 text-[11px] text-slate-600" title={`Master Budget: ${formatZAR(flip.baselineRenovationBudgetZAR)}`}>
                Master: {formatZAR(flip.baselineRenovationBudgetZAR, { compact: true })}{' '}
                <span className="text-emerald-700 font-semibold">({formatZAR(contingencyBufferZAR, { compact: true })} {unallocatedLabel})</span>
              </td>
              <td className="py-2.5 px-2 text-slate-400 text-center">
                —
              </td>
              <td className="py-2.5 px-2 font-bold text-slate-900 whitespace-nowrap tabular-nums">
                {formatZAR(totalBaselineZAR)}
              </td>
              <td className="py-2.5 px-2 font-bold text-slate-900 whitespace-nowrap tabular-nums">
                <div>{formatZAR(totalActualCostZAR)}</div>
                {(flip.numberOfUnits || 1) > 1 && (
                  <div className="text-[10px] font-semibold text-slate-500">
                    {formatZAR(effectivePerUnitCostZAR, { compact: true })} / unit
                  </div>
                )}
              </td>
              <td className="py-2.5 px-2 whitespace-nowrap tabular-nums">
                <span className={`font-black ${totalVarianceZAR <= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {totalVarianceZAR > 0 ? `+${formatZAR(totalVarianceZAR)}` : formatZAR(totalVarianceZAR)}
                </span>
              </td>
              <td className="py-2.5 px-2 text-[11px]">
                {totalSponsorSavingsZAR > 0 ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full whitespace-nowrap">
                    <span>Saved {formatZAR(totalSponsorSavingsZAR)}</span>
                  </span>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </td>
              <td className="py-2.5 px-2 text-[10px] text-slate-600">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                  <span>
                    {[
                      `${completedCount} Done`,
                      `${inProgressCount} Active`,
                      quotedCount > 0 ? `${quotedCount} Quoted` : null,
                      notStartedCount > 0 ? `${notStartedCount} Pending` : null,
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </span>
                </span>
              </td>
              <td className="py-2.5 px-2 pr-3 w-[68px] text-right text-slate-400">
                —
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export default FlipBOQTable;
