'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { AccountantRentalRow, AccountantRentalTotals } from '@/lib/calculations/accountantWorkbench';
import { formatDate, formatZAR } from '@/lib/formatters';

interface RentalsGlTabProps {
  rows: AccountantRentalRow[];
  totals: AccountantRentalTotals;
}

export default function RentalsGlTab({ rows, totals }: RentalsGlTabProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (rows.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
        No rental properties match the selected Tax Entity filter.
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Rentals &amp; General Ledger</h2>
          <p className="text-[11px] text-slate-500">
            Includes active and sold properties. Tenant contacts, vetting scorecards &amp; raw statement text are redacted.
          </p>
        </div>
        <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
          {totals.count} {totals.count === 1 ? 'Property' : 'Properties'}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50/80 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="py-2.5 px-3 font-semibold w-8" />
              <th className="py-2.5 px-3 font-semibold">Property</th>
              <th className="py-2.5 px-3 font-semibold">Status</th>
              <th className="py-2.5 px-3 font-semibold">Tax Entity</th>
              <th className="py-2.5 px-3 font-semibold text-right">Rent Roll / mo</th>
              <th className="py-2.5 px-3 font-semibold text-right">Arrears</th>
              <th className="py-2.5 px-3 font-semibold text-right">Bond Balance</th>
              <th className="py-2.5 px-3 font-semibold text-right">Bond / mo</th>
              <th className="py-2.5 px-3 font-semibold text-right">Sec 11(a) Int / yr</th>
              <th className="py-2.5 px-3 font-semibold text-right">Sec 13sex Shield</th>
              <th className="py-2.5 px-3 font-semibold text-right">Utility Stmts</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => {
              const r = row.rental;
              const isSold = r.status === 'Sold';
              const isExpanded = expandedId === r.id;
              return (
                <React.Fragment key={r.id}>
                  <tr className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        aria-label={isExpanded ? `Collapse ledger for ${r.title}` : `Expand ledger for ${r.title}`}
                        onClick={() => setExpandedId(isExpanded ? null : r.id)}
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
                      <div className="font-semibold text-slate-900">{r.title}</div>
                      <div className="text-[11px] text-slate-500">{r.city}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                          isSold
                            ? 'bg-slate-100 text-slate-600 border-slate-300'
                            : r.status === 'Occupied'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                      {row.entityBucket}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {isSold ? <span className="text-slate-400 font-normal">—</span> : formatZAR(row.grossRentZAR)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right tabular-nums whitespace-nowrap font-semibold ${
                        !isSold && row.effectiveArrearsZAR > 0 ? 'text-rose-700' : 'text-slate-600'
                      }`}
                    >
                      {isSold ? <span className="text-slate-400 font-normal">—</span> : formatZAR(row.effectiveArrearsZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-800 tabular-nums whitespace-nowrap">
                      {isSold ? <span className="text-slate-400">—</span> : formatZAR(row.outstandingBondBalanceZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-700 tabular-nums whitespace-nowrap">
                      {isSold ? <span className="text-slate-400">—</span> : formatZAR(row.monthlyBondPaymentZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                      {isSold ? <span className="text-slate-400">—</span> : formatZAR(row.annualBondInterestZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-700 tabular-nums whitespace-nowrap">
                      {isSold ? <span className="text-slate-400">—</span> : formatZAR(row.sec13SexAnnualShieldZAR)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-700 tabular-nums whitespace-nowrap">
                      <div>{formatZAR(row.utilityTotalZAR)}</div>
                      <div className="text-[10px] text-slate-400">
                        {row.utilityStatementsCount} {row.utilityStatementsCount === 1 ? 'stmt' : 'stmts'}
                      </div>
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr className="bg-slate-50/70">
                      <td colSpan={11} className="p-4 space-y-4">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                            <div className="px-3 py-2 bg-slate-100/80 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                              GL Transactions ({row.sortedTransactions.length})
                            </div>
                            {row.sortedTransactions.length === 0 ? (
                              <div className="p-3 text-[11px] text-slate-500">
                                No manual GL transactions recorded.
                              </div>
                            ) : (
                              <div className="max-h-56 overflow-y-auto">
                                <table className="w-full text-left text-[11px]">
                                  <thead className="bg-slate-50 text-slate-500 sticky top-0">
                                    <tr>
                                      <th className="py-1.5 px-2.5 font-semibold">Date</th>
                                      <th className="py-1.5 px-2.5 font-semibold">Category</th>
                                      <th className="py-1.5 px-2.5 font-semibold">Ref</th>
                                      <th className="py-1.5 px-2.5 font-semibold text-right">Amount</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {row.sortedTransactions.map((tx) => (
                                      <tr key={tx.id}>
                                        <td className="py-1.5 px-2.5 whitespace-nowrap text-slate-600 tabular-nums">
                                          {formatDate(tx.date)}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-slate-800">
                                          {tx.category}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-slate-500 truncate max-w-[120px]">
                                          {tx.invoiceRef || tx.description || '—'}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                                          {formatZAR(tx.amountZAR, { includeDecimals: true })}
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
                              Tenant Payment Records ({row.sortedPaymentRecords.length})
                            </div>
                            {row.sortedPaymentRecords.length === 0 ? (
                              <div className="p-3 text-[11px] text-slate-500">
                                No tenant payment records logged.
                              </div>
                            ) : (
                              <div className="max-h-56 overflow-y-auto">
                                <table className="w-full text-left text-[11px]">
                                  <thead className="bg-slate-50 text-slate-500 sticky top-0">
                                    <tr>
                                      <th className="py-1.5 px-2.5 font-semibold">Date</th>
                                      <th className="py-1.5 px-2.5 font-semibold">Period</th>
                                      <th className="py-1.5 px-2.5 font-semibold">Method</th>
                                      <th className="py-1.5 px-2.5 font-semibold text-right">Received</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {row.sortedPaymentRecords.map((pay) => (
                                      <tr key={pay.id}>
                                        <td className="py-1.5 px-2.5 whitespace-nowrap text-slate-600 tabular-nums">
                                          {formatDate(pay.paymentDate)}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-slate-700 tabular-nums">
                                          {pay.periodMonth || '—'}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-slate-600">
                                          {pay.paymentMethod}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                                          {formatZAR(pay.amountReceivedZAR, { includeDecimals: true })}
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
                Active Totals ({totals.activeCount})
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalMonthlyRentZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap text-rose-700">
                {formatZAR(totals.totalArrearsZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalBondBalanceZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalMonthlyBondZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap text-emerald-700">
                {formatZAR(totals.totalAnnualInterestZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalSec13SexZAR)}
              </td>
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {formatZAR(totals.totalUtilityChargesZAR)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
