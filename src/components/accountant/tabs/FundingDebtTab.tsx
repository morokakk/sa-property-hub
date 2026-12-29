'use client';

import React from 'react';
import type {
  AccountantFundingRow,
  AccountantFundingTotals,
} from '@/lib/calculations/accountantWorkbench';
import { formatDate, formatZAR } from '@/lib/formatters';

interface FundingDebtTabProps {
  matchedRows: AccountantFundingRow[];
  matchedTotals: AccountantFundingTotals;
  unlinkedRows: AccountantFundingRow[];
  unlinkedTotals: AccountantFundingTotals;
  taxEntityFilter: string;
}

function FundingTable({
  rows,
  totals,
  emptyMessage,
}: {
  rows: AccountantFundingRow[];
  totals: AccountantFundingTotals;
  emptyMessage: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="p-6 text-center text-xs text-slate-500">{emptyMessage}</div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse text-xs">
        <thead className="bg-slate-50/80 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
          <tr>
            <th className="py-2.5 px-3 font-semibold">Lender</th>
            <th className="py-2.5 px-3 font-semibold">Type</th>
            <th className="py-2.5 px-3 font-semibold">Linked Deal</th>
            <th className="py-2.5 px-3 font-semibold text-right">Limit</th>
            <th className="py-2.5 px-3 font-semibold text-right">Drawn</th>
            <th className="py-2.5 px-3 font-semibold text-right">Undrawn</th>
            <th className="py-2.5 px-3 font-semibold text-right">Interest Paid</th>
            <th className="py-2.5 px-3 font-semibold">Maturity</th>
            <th className="py-2.5 px-3 font-semibold">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => {
            const f = row.facility;
            return (
              <tr key={f.id} className="hover:bg-slate-50/60">
                <td className="py-2.5 px-3 font-semibold text-slate-900">{f.lenderName}</td>
                <td className="py-2.5 px-3 text-slate-700">{f.fundingType}</td>
                <td className="py-2.5 px-3 text-slate-600">{row.linkedLabel}</td>
                <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                  {formatZAR(row.limitZAR)}
                </td>
                <td className="py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap">
                  {formatZAR(row.balances.drawnZAR)}
                </td>
                <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                  {formatZAR(row.balances.undrawnZAR)}
                </td>
                <td className="py-2.5 px-3 text-right text-slate-700 tabular-nums whitespace-nowrap">
                  {formatZAR(row.interestPaidZAR)}
                </td>
                <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap tabular-nums">
                  {f.maturityDate ? formatDate(f.maturityDate) : '—'}
                </td>
                <td className="py-2.5 px-3">
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                      f.status === 'Active' || f.status === 'Accruing'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : f.status === 'Standby'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-slate-100 text-slate-600 border-slate-300'
                    }`}
                  >
                    {f.status || 'Active'}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="bg-slate-100/90 border-t-2 border-slate-300 font-bold text-slate-900 tabular-nums">
          <tr>
            <td colSpan={3} className="py-2.5 px-3 text-[11px] uppercase tracking-wider">
              Totals ({totals.count})
            </td>
            <td className="py-2.5 px-3 text-right whitespace-nowrap">
              {formatZAR(totals.totalLimitZAR)}
            </td>
            <td className="py-2.5 px-3 text-right whitespace-nowrap">
              {formatZAR(totals.totalDrawnZAR)}
            </td>
            <td className="py-2.5 px-3 text-right whitespace-nowrap">
              {formatZAR(totals.totalUndrawnZAR)}
            </td>
            <td className="py-2.5 px-3 text-right whitespace-nowrap">
              {formatZAR(totals.totalInterestPaidZAR)}
            </td>
            <td colSpan={2} className="py-2.5 px-3" />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export default function FundingDebtTab({
  matchedRows,
  matchedTotals,
  unlinkedRows,
  unlinkedTotals,
  taxEntityFilter,
}: FundingDebtTabProps) {
  const showUnlinkedSection = taxEntityFilter !== 'All Entities' && unlinkedRows.length > 0;

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {taxEntityFilter === 'All Entities'
                ? 'Funding & Debt Facilities'
                : `Funding & Debt — ${taxEntityFilter}`}
            </h2>
            <p className="text-[11px] text-slate-500">
              Funder contact details and bank account numbers are redacted.
            </p>
          </div>
          <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
            {matchedTotals.count} {matchedTotals.count === 1 ? 'Facility' : 'Facilities'}
          </span>
        </div>

        <FundingTable
          rows={matchedRows}
          totals={matchedTotals}
          emptyMessage={
            taxEntityFilter === 'All Entities'
              ? 'No funding facilities recorded for this client.'
              : `No deal-linked funding facilities match ${taxEntityFilter}.`
          }
        />
      </div>

      {showUnlinkedSection && (
        <div
          data-testid="unlinked-portfolio-facilities-section"
          className="bg-white border border-amber-200 rounded-xl overflow-hidden shadow-xs"
        >
          <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-amber-900">
                Portfolio / Unlinked Facilities
              </h3>
              <p className="text-[11px] text-amber-800">
                General liquidity or unlinked lines without a deal entity link. Excluded from entity-specific debt KPIs.
              </p>
            </div>
            <span className="text-[11px] font-semibold text-amber-800 tabular-nums">
              {unlinkedTotals.count} {unlinkedTotals.count === 1 ? 'Facility' : 'Facilities'}
            </span>
          </div>

          <FundingTable
            rows={unlinkedRows}
            totals={unlinkedTotals}
            emptyMessage="No unlinked facilities."
          />
        </div>
      )}
    </div>
  );
}
