'use client';

import React from 'react';
import { ShieldCheck } from 'lucide-react';
import type { AccountantClientProfile } from '@/types/accountant';
import {
  formatRateTwoDecimals,
  type AccountantWorkbenchViewModel,
} from '@/lib/calculations/accountantWorkbench';
import { formatPercent, formatZAR } from '@/lib/formatters';

interface OverviewTaxProfileTabProps {
  profile: AccountantClientProfile;
  viewModel: AccountantWorkbenchViewModel;
  taxEntityFilter: string;
}

export default function OverviewTaxProfileTab({
  profile,
  viewModel,
  taxEntityFilter,
}: OverviewTaxProfileTabProps) {
  const { summary, unlinkedFundingTotals, annualRentalTaxReserveTotalZAR } = viewModel;
  const kpis = [
    {
      label: 'Net Equity',
      value: formatZAR(summary.netEquity),
      sub: 'Matched assets less matched debt',
      tone: 'text-emerald-700',
    },
    {
      label: 'Gross Asset Value',
      value: formatZAR(summary.totalGrossAssetValue),
      sub: 'Rentals, flips, devs & cash',
      tone: 'text-slate-900',
    },
    {
      label: 'Total Debt Liabilities',
      value: formatZAR(summary.totalFundingLiabilities),
      sub:
        taxEntityFilter === 'All Entities'
          ? 'Bonds, private & dev debt'
          : 'Entity-matched debt only',
      tone: 'text-rose-700',
    },
    {
      label: 'Net Monthly Cashflow',
      value: formatZAR(summary.monthlyNetRentalCashflow),
      sub: 'Active rental portfolio',
      tone: summary.monthlyNetRentalCashflow >= 0 ? 'text-emerald-700' : 'text-rose-700',
    },
    {
      label: 'Annual Tax Reserve',
      value: formatZAR(annualRentalTaxReserveTotalZAR),
      sub: 'Est. rental Sec 11(a) tax',
      tone: 'text-amber-700',
    },
    {
      label: 'Liquid Capital Reserve',
      value: formatZAR(summary.liquidCapitalReserve),
      sub: 'Reported owner cash reserve',
      tone: 'text-slate-900',
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {kpi.label}
            </div>
            <div className={`text-xl font-bold mt-1 tabular-nums ${kpi.tone}`}>
              {kpi.value}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {taxEntityFilter !== 'All Entities' && unlinkedFundingTotals.count > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <strong>Entity Debt Note:</strong> {unlinkedFundingTotals.count} unlinked portfolio{' '}
          {unlinkedFundingTotals.count === 1 ? 'facility' : 'facilities'} totalling{' '}
          <strong className="tabular-nums">
            {formatZAR(unlinkedFundingTotals.totalOutstandingZAR)}
          </strong>{' '}
          outstanding are excluded from the entity KPIs above. View them under the{' '}
          <strong>Funding &amp; Debt</strong> tab.
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Owner Entity &amp; SARS Tax Profile</h2>
            <p className="text-[11px] text-slate-500">
              Redacted read-only profile for ITR12 / ITR14 filing headers
            </p>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            Read-Only
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <tbody className="divide-y divide-slate-100">
              <tr>
                <th className="py-2.5 px-4 font-semibold text-slate-500 w-60 bg-slate-50/50">
                  Registered Entity Name
                </th>
                <td className="py-2.5 px-4 font-semibold text-slate-900">
                  {profile.entityName || '—'}
                </td>
              </tr>
              <tr>
                <th className="py-2.5 px-4 font-semibold text-slate-500 bg-slate-50/50">
                  Trading As
                </th>
                <td className="py-2.5 px-4 text-slate-800">{profile.tradingAs || '—'}</td>
              </tr>
              <tr>
                <th className="py-2.5 px-4 font-semibold text-slate-500 bg-slate-50/50">
                  Company Reg / ID / Tax Ref
                </th>
                <td className="py-2.5 px-4 font-mono text-slate-900">
                  {profile.registrationOrId || '—'}
                </td>
              </tr>
              <tr>
                <th className="py-2.5 px-4 font-semibold text-slate-500 bg-slate-50/50">
                  Default Tax Entity
                </th>
                <td className="py-2.5 px-4 font-semibold text-slate-900">
                  {profile.defaultTaxEntityType}
                </td>
              </tr>
              <tr>
                <th className="py-2.5 px-4 font-semibold text-slate-500 bg-slate-50/50">
                  Individual Marginal Tax Rate
                </th>
                <td className="py-2.5 px-4 text-slate-800 tabular-nums">
                  {formatPercent(profile.marginalTaxRatePercent)}
                </td>
              </tr>
              <tr>
                <th className="py-2.5 px-4 font-semibold text-slate-500 bg-slate-50/50">
                  Default SA Prime Rate
                </th>
                <td className="py-2.5 px-4 text-slate-800 tabular-nums">
                  {formatRateTwoDecimals(profile.defaultPrimeRatePercent)}
                </td>
              </tr>
              <tr>
                <th className="py-2.5 px-4 font-semibold text-slate-500 bg-slate-50/50">
                  Default Exit Agent Commission
                </th>
                <td className="py-2.5 px-4 text-slate-800 tabular-nums">
                  {formatPercent(profile.defaultAgentCommissionPercent)}
                </td>
              </tr>
              <tr>
                <th className="py-2.5 px-4 font-semibold text-slate-500 bg-slate-50/50">
                  VAT Flags
                </th>
                <td className="py-2.5 px-4 text-slate-800">
                  <div className="flex flex-wrap gap-2">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                        profile.defaultVatRegisteredDeveloper
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-300'
                      }`}
                    >
                      Developer VAT: {profile.defaultVatRegisteredDeveloper ? 'Registered (15%)' : 'Non-VAT'}
                    </span>
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                        profile.vatExemptAgent
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      Estate Agent VAT: {profile.vatExemptAgent ? 'Exempt' : 'Standard 15%'}
                    </span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="text-slate-500 font-medium">Rentals (Active / Sold)</div>
          <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
            {viewModel.rentalTotals.activeCount} / {viewModel.rentalTotals.soldCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="text-slate-500 font-medium">Flips</div>
          <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
            {viewModel.flipTotals.count}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="text-slate-500 font-medium">Developments</div>
          <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
            {viewModel.developmentTotals.count}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="text-slate-500 font-medium">Matched Funding Lines</div>
          <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
            {viewModel.matchedFundingTotals.count}
          </div>
        </div>
      </div>
    </div>
  );
}
