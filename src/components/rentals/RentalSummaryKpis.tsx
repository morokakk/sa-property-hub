'use client';

import React from 'react';
import { formatZAR } from '@/lib/formatters';

export interface RentalSummaryKpisProps {
  totalRentalValue: number;
  totalGrossMonthlyRent: number;
  netMonthlyCashflow: number;
  totalBondLiabilities: number;
  annualRentalTaxReserve: number;
  monthlyRentalTaxReserve: number;
  activeRentalsCount: number;
  activeUnitsCount?: number;
}

export function RentalSummaryKpis({
  totalRentalValue,
  totalGrossMonthlyRent,
  netMonthlyCashflow,
  totalBondLiabilities,
  annualRentalTaxReserve,
  monthlyRentalTaxReserve,
  activeRentalsCount,
  activeUnitsCount,
}: RentalSummaryKpisProps) {
  const propertyLabel = activeRentalsCount === 1 ? 'property' : 'properties';
  const assetSubtitle =
    activeUnitsCount !== undefined && activeUnitsCount !== activeRentalsCount
      ? `${activeRentalsCount} active ${propertyLabel} (${activeUnitsCount} ${activeUnitsCount === 1 ? 'unit' : 'units'})`
      : `${activeRentalsCount} active ${propertyLabel}`;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
      <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs">
        <span className="text-[11px] font-semibold text-slate-500 uppercase">Total Rental Asset Value</span>
        <div className="text-xl font-bold text-slate-900 mt-1">{formatZAR(totalRentalValue)}</div>
        <p className="text-[11px] text-slate-400 mt-0.5">{assetSubtitle}</p>
      </div>

      <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs">
        <span className="text-[11px] font-semibold text-slate-500 uppercase">Gross Monthly Rent</span>
        <div className="text-xl font-bold text-slate-900 mt-1">
          <span>{formatZAR(totalGrossMonthlyRent)}</span>
          <span className="ml-0.5 text-xs font-normal text-slate-400">/mo</span>
        </div>
        <p className="text-[11px] text-slate-400 mt-0.5">Annual: {formatZAR(totalGrossMonthlyRent * 12)}</p>
      </div>

      <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs">
        <span className="text-[11px] font-semibold text-slate-500 uppercase">Net Monthly Cash Flow</span>
        <div className={`text-xl font-bold mt-1 ${netMonthlyCashflow >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
          <span>{formatZAR(netMonthlyCashflow)}</span>
          <span className="ml-0.5 text-xs font-normal text-slate-400">/mo</span>
        </div>
        <p className="text-[11px] text-slate-400 mt-0.5">Operational pre-tax cash flow</p>
      </div>

      <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs">
        <span className="text-[11px] font-semibold text-slate-500 uppercase">Rental Bonds Outstanding</span>
        <div className="text-xl font-bold text-slate-900 mt-1">{formatZAR(totalBondLiabilities)}</div>
        <p className="text-[11px] text-slate-400 mt-0.5">Active mortgage debt</p>
      </div>

      <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-xs">
        <span className="text-[11px] font-semibold text-slate-500 uppercase">Rental Tax Reserve</span>
        <div className="text-xl font-bold text-slate-900 mt-1">
          <span>{formatZAR(annualRentalTaxReserve)}</span>
          <span className="ml-0.5 text-xs font-normal text-slate-400">/yr</span>
        </div>
        <p className="text-[11px] text-slate-400 mt-0.5">
          {formatZAR(monthlyRentalTaxReserve)}/mo • SARS Liability Reserve
        </p>
      </div>
    </div>
  );
}

export default RentalSummaryKpis;
