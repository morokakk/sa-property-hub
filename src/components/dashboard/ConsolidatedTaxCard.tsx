'use client';

import React from 'react';
import { PortfolioSummary, RentalProperty } from '@/types';
import { formatZAR } from '@/lib/formatters';
import { Coins, ShieldCheck, Info, FileCheck2 } from 'lucide-react';
import Link from 'next/link';

interface ConsolidatedTaxCardProps {
  summary: PortfolioSummary;
  rentals: RentalProperty[];
}

export default function ConsolidatedTaxCard({ summary, rentals }: ConsolidatedTaxCardProps) {
  // Compute annual Section 11(a) bond interest tax deduction across active rentals
  const sec11aDeductibleInterest = React.useMemo(() => {
    return (rentals || [])
      .filter((r) => r && r.status !== 'Sold')
      .reduce((sum, r) => {
        if (r.outstandingBondBalanceZAR && r.bondInterestRatePercent) {
          return sum + Math.round(r.outstandingBondBalanceZAR * (r.bondInterestRatePercent / 100));
        }
        return sum;
      }, 0);
  }, [rentals]);

  return (
    <div
      data-sensitive="true"
      className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between"
    >
      <div>
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-slate-100 text-slate-600 border border-slate-200">
              <Coins className="w-4 h-4 text-slate-500" />
            </div>
            <div>
              <span
                className="text-[10px] font-bold uppercase tracking-wider text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200"
                title="SARS Provisional & ITR12 Reserve"
              >
                Estimated Tax Reserve
              </span>
              <h3 className="text-sm font-bold text-slate-900 mt-0.5">Total Provisional Tax Reserve</h3>
            </div>
          </div>
          <Link
            href="/rentals"
            className="text-xs text-emerald-700 hover:text-emerald-800 font-medium"
          >
            Audit Tax ➔
          </Link>
        </div>

        {/* Primary Headline */}
        <div className="flex items-baseline gap-2 mb-3">
          <span className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            {formatZAR(summary.totalSarsProvisionalTaxReserve)}
          </span>
          <span className="text-xs font-semibold text-slate-500 font-sans">Combined Reserve</span>
        </div>

        {/* 2-Column Tax Breakdown */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
          {/* Flips 27% Corporate Tax */}
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
              <span className="font-medium text-slate-600">Flips 27% Corporate Tax</span>
              <span className="text-[10px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200">
                {summary.activeFlipsCount} Active
              </span>
            </div>
            <div className="text-sm font-bold text-slate-900">
              {formatZAR(summary.totalSarsFlipTaxReserve)}
            </div>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Payable via 6-monthly provisional returns
            </p>
          </div>

          {/* Rentals Income Tax Reserve */}
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
              <span className="font-medium text-slate-600">Rentals Net Cashflow Tax</span>
              <span className="text-[10px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200">
                {formatZAR(summary.monthlyRentalTaxReserve)}/mo
              </span>
            </div>
            <div className="text-sm font-bold text-slate-900">
              <span>{formatZAR(summary.annualRentalTaxReserve)}</span>
              <span className="ml-0.5 text-xs font-normal text-slate-500">/yr</span>
            </div>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Net taxable rental cashflow reserve
            </p>
          </div>
        </div>
      </div>

      {/* Footer: SARS Section 11(a) Deductible Interest Shield */}
      <div
        className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs"
        title="Reflects interest-only bond deduction under SARS Section 11(a); capital repayments are excluded."
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="text-slate-700 font-medium truncate">
            Sec 11(a) Deductible Bond Interest: <strong className="text-emerald-800 font-bold">{formatZAR(sec11aDeductibleInterest)}</strong>
          </span>
          <span
            className="text-slate-400 hover:text-slate-600 cursor-help shrink-0"
            title="Reflects interest-only bond deduction under SARS Section 11(a); capital repayments are excluded."
          >
            <Info className="w-3.5 h-3.5" />
          </span>
        </div>
        <span
          className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200 shrink-0 whitespace-nowrap"
          title="Reflects interest-only bond deduction under SARS Section 11(a); capital repayments are excluded."
        >
          Rental Tax Shield
        </span>
      </div>
    </div>
  );
}
