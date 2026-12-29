'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, FileSpreadsheet } from 'lucide-react';
import type {
  AccountantDevelopmentRow,
  AccountantDevelopmentTotals,
} from '@/lib/calculations/accountantWorkbench';
import { formatPercent, formatZAR } from '@/lib/formatters';

interface DevelopmentsTabProps {
  rows: AccountantDevelopmentRow[];
  totals: AccountantDevelopmentTotals;
  sponsorEntityName: string;
  allowExports: boolean;
  isExporting?: boolean;
  onExportAudit: (exportType: string, label: string, execute: () => Promise<void>) => Promise<void>;
}

export default function DevelopmentsTab({
  rows,
  totals,
  sponsorEntityName,
  allowExports,
  isExporting = false,
  onExportAudit,
}: DevelopmentsTabProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (rows.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
        No development projects match the selected Tax Entity filter.
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Developments &amp; Capital Stack</h2>
          <p className="text-[11px] text-slate-500">
            TDC, GDV, Profit on Cost, VAT/LAA flags, unit inventory &amp; hard construction BOQs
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
              <th className="py-2.5 px-3 font-semibold">Phase</th>
              <th className="py-2.5 px-3 font-semibold">Tax Entity</th>
              <th className="py-2.5 px-3 font-semibold text-right">TDC</th>
              <th className="py-2.5 px-3 font-semibold text-right">GDV (incl. VAT)</th>
              <th className="py-2.5 px-3 font-semibold text-right">POC %</th>
              <th className="py-2.5 px-3 font-semibold">Flags</th>
              <th className="py-2.5 px-3 font-semibold text-right">Senior Drawn</th>
              <th className="py-2.5 px-3 font-semibold text-right">Senior Outst.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => {
              const d = row.development;
              const s = row.summary;
              const isExpanded = expandedId === d.id;
              return (
                <React.Fragment key={d.id}>
                  <tr className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        aria-label={isExpanded ? `Collapse details for ${d.title}` : `Expand details for ${d.title}`}
                        onClick={() => setExpandedId(isExpanded ? null : d.id)}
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
                      <div className="font-semibold text-slate-900">{d.title}</div>
                      <div className="text-[11px] text-slate-500">{d.city}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                      {d.currentPhase}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                      {row.entityBucket}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatZAR(s.tdcZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap">
                      {formatZAR(s.gdvInclVatZAR)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-bold tabular-nums whitespace-nowrap ${
                        s.pocPercent >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatPercent(s.pocPercent)}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-wrap gap-1">
                        <span
                          className={`inline-flex px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                            s.isVatRegisteredDeveloper
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-300'
                          }`}
                        >
                          {s.isVatRegisteredDeveloper ? 'VAT Reg' : 'Non-VAT'}
                        </span>
                        {s.isDeferredLandPaymentLAA && (
                          <span className="inline-flex px-1.5 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-200 text-[10px] font-semibold">
                            LAA
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {formatZAR(d.developmentFacilityDrawnZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap text-rose-700">
                      {formatZAR(s.outstandingDevFacilityZAR)}
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr className="bg-slate-50/70">
                      <td colSpan={10} className="p-4 space-y-4">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="text-xs font-bold text-slate-800">
                            {d.title} — Unit Inventory ({row.unitTotals.unitCount}) &amp; Hard Build BOQ ({row.boqTotals.count})
                          </div>
                          {allowExports && (
                            <button
                              type="button"
                              disabled={isExporting}
                              onClick={() =>
                                void onExportAudit(
                                  'development_xlsx',
                                  `${d.title} 5-Sheet Pack (.xlsx)`,
                                  async () => {
                                    const { exportDevelopmentProjectToExcel } = await import(
                                      '@/lib/export/excelExport'
                                    );
                                    await exportDevelopmentProjectToExcel(
                                      d,
                                      s,
                                      undefined,
                                      sponsorEntityName
                                    );
                                  }
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[11px] font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5" />
                              Export 5-Sheet Excel (.xlsx)
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                            <div className="px-3 py-2 bg-slate-100/80 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                              Unit Inventory
                            </div>
                            {(d.units || []).length === 0 ? (
                              <div className="p-3 text-[11px] text-slate-500">
                                No units configured.
                              </div>
                            ) : (
                              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                                <table className="w-full text-left text-[11px]">
                                  <thead className="bg-slate-50 text-slate-500 sticky top-0">
                                    <tr>
                                      <th className="py-1.5 px-2.5 font-semibold">Unit</th>
                                      <th className="py-1.5 px-2.5 font-semibold">Status</th>
                                      <th className="py-1.5 px-2.5 font-semibold text-right">m2</th>
                                      <th className="py-1.5 px-2.5 font-semibold text-right">Cost Basis</th>
                                      <th className="py-1.5 px-2.5 font-semibold text-right">List Price</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {(d.units || []).map((unit) => (
                                      <tr key={unit.id}>
                                        <td className="py-1.5 px-2.5 font-semibold text-slate-900">
                                          {unit.unitNumber}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-slate-600">
                                          {unit.status}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-right tabular-nums">
                                          {unit.floorAreaSqm}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-right tabular-nums whitespace-nowrap">
                                          {formatZAR(unit.allocatedCostBasisZAR)}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-right font-semibold tabular-nums whitespace-nowrap">
                                          {formatZAR(unit.listPriceVatInclZAR)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>

                          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                            <div className="px-3 py-2 bg-slate-100/80 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                              Hard Build BOQ
                            </div>
                            {row.boqRows.length === 0 ? (
                              <div className="p-3 text-[11px] text-slate-500">
                                No hard construction BOQ line items logged.
                              </div>
                            ) : (
                              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                                <table className="w-full text-left text-[11px]">
                                  <thead className="bg-slate-50 text-slate-500 sticky top-0">
                                    <tr>
                                      <th className="py-1.5 px-2.5 font-semibold">Category</th>
                                      <th className="py-1.5 px-2.5 font-semibold">Description</th>
                                      <th className="py-1.5 px-2.5 font-semibold text-right">Baseline</th>
                                      <th className="py-1.5 px-2.5 font-semibold text-right">Actual</th>
                                      <th className="py-1.5 px-2.5 font-semibold text-right">Variance</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {row.boqRows.map((boqRow) => (
                                      <tr key={boqRow.item.id}>
                                        <td className="py-1.5 px-2.5 text-slate-600">
                                          {boqRow.item.category}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-slate-900">
                                          {boqRow.item.itemDescription}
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
                          </div>
                        </div>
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
                {formatZAR(totals.totalTdcZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalGdvZAR)}
              </td>
              <td colSpan={2} className="py-2.5 px-3" />
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalSeniorDrawnZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap text-rose-700">
                {formatZAR(totals.totalSeniorOutstandingZAR)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
