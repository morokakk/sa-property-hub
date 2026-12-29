'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Download } from 'lucide-react';
import type { AccountantFlipRow, AccountantFlipTotals } from '@/lib/calculations/accountantWorkbench';
import { exportFlipBOQCSV } from '@/lib/export/csvExport';
import { formatPercent, formatZAR } from '@/lib/formatters';

interface FlipsBoqTabProps {
  rows: AccountantFlipRow[];
  totals: AccountantFlipTotals;
  allowExports: boolean;
  isExporting?: boolean;
  onExportAudit: (exportType: string, label: string, execute: () => void) => Promise<void>;
}

export default function FlipsBoqTab({
  rows,
  totals,
  allowExports,
  isExporting = false,
  onExportAudit,
}: FlipsBoqTabProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (rows.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
        No flip projects match the selected Tax Entity filter.
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Flips &amp; Bills of Quantities (BOQs)</h2>
          <p className="text-[11px] text-slate-500">
            Active and completed flip cost basis, Sec 118 municipal clearance, and line-item BOQ actuals
          </p>
        </div>
        <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
          {totals.count} {totals.count === 1 ? 'Project' : 'Projects'}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50/80 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-2.5 px-3 font-semibold w-8" />
              <th className="py-2.5 px-3 font-semibold">Project</th>
              <th className="py-2.5 px-3 font-semibold">Status</th>
              <th className="py-2.5 px-3 font-semibold">Tax Entity</th>
              <th className="py-2.5 px-3 font-semibold text-right">Purchase</th>
              <th className="py-2.5 px-3 font-semibold text-right">Acq. Costs</th>
              <th className="py-2.5 px-3 font-semibold text-right">Sec 118</th>
              <th className="py-2.5 px-3 font-semibold text-right">Holding</th>
              <th className="py-2.5 px-3 font-semibold text-right">BOQ Base</th>
              <th className="py-2.5 px-3 font-semibold text-right">BOQ Actual</th>
              <th className="py-2.5 px-3 font-semibold text-right">Exit Value</th>
              <th className="py-2.5 px-3 font-semibold text-right">Net Profit</th>
              <th className="py-2.5 px-3 font-semibold text-right">ROI</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => {
              const f = row.flip;
              const isExpanded = expandedId === f.id;
              return (
                <React.Fragment key={f.id}>
                  <tr className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        aria-label={isExpanded ? `Collapse BOQ for ${f.title}` : `Expand BOQ for ${f.title}`}
                        onClick={() => setExpandedId(isExpanded ? null : f.id)}
                        className="p-1 rounded hover:bg-slate-200/70 text-slate-500 cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{f.title}</div>
                      <div className="text-[11px] text-slate-500">{f.city}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                          row.isCompleted
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : f.status === 'Delayed'
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {f.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                      {row.entityBucket}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatZAR(row.purchasePriceZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatZAR(row.acquisitionCostsZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatZAR(row.sec118ArrearsZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatZAR(row.holdingCostZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatZAR(row.boqBaselineZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap">
                      {formatZAR(row.boqActualZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatZAR(row.exitValueZAR)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-bold tabular-nums whitespace-nowrap ${
                        row.netProfitZAR >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatZAR(row.netProfitZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap text-slate-700">
                      {formatPercent(row.roiPercent)}
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr className="bg-slate-50/70">
                      <td colSpan={13} className="p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="text-xs font-bold text-slate-800">
                            Read-Only BOQ Breakdown ({row.boqRows.length} items)
                          </div>
                          {allowExports && (
                            <button
                              type="button"
                              disabled={isExporting}
                              onClick={() =>
                                void onExportAudit('flip_boq_csv', `${f.title} BOQ (.csv)`, () => {
                                  exportFlipBOQCSV(f);
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Export BOQ (.csv)
                            </button>
                          )}
                        </div>

                        {row.boqRows.length === 0 ? (
                          <div className="text-[11px] text-slate-500">
                            No BOQ line items logged for this project.
                          </div>
                        ) : (
                          <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
                            <table className="w-full text-left text-[11px]">
                              <thead className="bg-slate-100/80 border-b border-slate-200 text-slate-500 uppercase">
                                <tr>
                                  <th className="py-2 px-2.5 font-semibold">Category</th>
                                  <th className="py-2 px-2.5 font-semibold">Item Description</th>
                                  <th className="py-2 px-2.5 font-semibold">Invoice Ref</th>
                                  <th className="py-2 px-2.5 font-semibold">Status</th>
                                  <th className="py-2 px-2.5 font-semibold text-right">Baseline</th>
                                  <th className="py-2 px-2.5 font-semibold text-right">Actual</th>
                                  <th className="py-2 px-2.5 font-semibold text-right">Variance</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {row.boqRows.map((boqRow) => (
                                  <tr key={boqRow.item.id}>
                                    <td className="py-1.5 px-2.5 text-slate-600">
                                      {boqRow.item.category}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-slate-900 font-medium">
                                      {boqRow.item.itemDescription}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-slate-500">
                                      {boqRow.item.invoiceRef || '—'}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-slate-600">
                                      {boqRow.item.status}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-right tabular-nums whitespace-nowrap">
                                      {formatZAR(boqRow.baselineZAR)}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-right font-semibold tabular-nums whitespace-nowrap">
                                      {formatZAR(boqRow.actualZAR)}
                                    </td>
                                    <td
                                      className={`py-1.5 px-2.5 text-right font-semibold tabular-nums whitespace-nowrap ${
                                        boqRow.varianceZAR > 0 ? 'text-rose-700' : 'text-emerald-700'
                                      }`}
                                    >
                                      {formatZAR(boqRow.varianceZAR)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
          <tfoot className="bg-slate-100/90 border-t-2 border-slate-300 font-bold text-slate-900 tabular-nums">
            <tr>
              <td colSpan={4} className="py-2.5 px-3 text-[11px] uppercase tracking-wider">
                Totals ({totals.count})
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalPurchaseZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalAcquisitionZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalSec118ZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalHoldingZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalBoqBaselineZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalBoqActualZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalExitValueZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap text-emerald-700">
                {formatZAR(totals.totalNetProfitZAR)}
              </td>
              <td className="py-2.5 px-3" />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
