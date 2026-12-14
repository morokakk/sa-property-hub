'use client';

import React, { useMemo } from 'react';
import type { ManagedRentalProperty } from '@/types/mandates';
import { toManagedDisplayProperty } from '@/lib/mandates/toManagedDisplayProperty';
import { calculatePropertyArrears } from '@/lib/calculations/arrears';
import { formatZAR } from '@/lib/formatters';
import { Building2, Coins, Users, AlertCircle, Wrench } from 'lucide-react';

export interface ManagedRentalSummaryKpisProps {
  properties: ManagedRentalProperty[];
}

export function ManagedRentalSummaryKpis({ properties }: ManagedRentalSummaryKpisProps) {
  const stats = useMemo(() => {
    let totalUnits = 0;
    let occupiedUnits = 0;
    let grossRentRollZAR = 0;
    let totalArrearsZAR = 0;
    let openMaintenanceCount = 0;

    for (const prop of properties) {
      const leases = prop.leases || [];
      const unitCount = Math.max(1, leases.length || prop.numberOfUnits || 1);
      totalUnits += unitCount;

      if (leases.length > 0) {
        for (const lease of leases) {
          if (lease.status !== 'Vacant') {
            occupiedUnits += 1;
            grossRentRollZAR += lease.monthlyRentZAR || 0;
          }
        }
      } else {
        if (prop.status !== 'Vacant') {
          occupiedUnits += unitCount;
        }
        grossRentRollZAR += prop.monthlyGrossRentZAR || 0;
      }

      const arrears = calculatePropertyArrears(toManagedDisplayProperty(prop));
      totalArrearsZAR += arrears.totalArrearsZAR || 0;

      for (const item of prop.maintenanceHistory || []) {
        if (item.status !== 'Resolved') {
          openMaintenanceCount += 1;
        }
      }
    }

    const occupancyPercent = totalUnits > 0 ? Math.round((occupiedUnits / totalUnits) * 100) : 0;

    return {
      propertyCount: properties.length,
      totalUnits,
      occupiedUnits,
      occupancyPercent,
      grossRentRollZAR,
      totalArrearsZAR,
      openMaintenanceCount,
    };
  }, [properties]);

  const occupancyTone =
    stats.occupancyPercent >= 90
      ? 'text-emerald-700'
      : stats.occupancyPercent >= 75
      ? 'text-amber-700'
      : 'text-rose-700';

  return (
    <div
      data-testid="managed-rental-summary-kpis"
      data-sensitive="true"
      className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4"
    >
      {/* 1. Managed Units */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
        <div className="flex items-center justify-between text-slate-500 mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider">Managed Units</span>
          <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
        </div>
        <div className="text-xl font-extrabold text-slate-900 tabular-nums tracking-tight">
          {stats.totalUnits}
        </div>
        <p className="text-[11px] text-slate-500 mt-1">
          Across {stats.propertyCount} {stats.propertyCount === 1 ? 'property' : 'properties'}
        </p>
      </div>

      {/* 2. Gross Rent Roll */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
        <div className="flex items-center justify-between text-slate-500 mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider">Gross Rent Roll</span>
          <Coins className="w-4 h-4 text-emerald-600 shrink-0" />
        </div>
        <div className="text-xl font-extrabold text-emerald-700 tabular-nums tracking-tight">
          {formatZAR(stats.grossRentRollZAR)}
          <span className="ml-0.5 text-xs font-normal text-slate-400">/mo</span>
        </div>
        <p className="text-[11px] text-slate-500 mt-1">Active leased monthly billing</p>
      </div>

      {/* 3. Occupancy */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
        <div className="flex items-center justify-between text-slate-500 mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider">Occupancy</span>
          <Users className="w-4 h-4 text-slate-400 shrink-0" />
        </div>
        <div className={`text-xl font-extrabold tabular-nums tracking-tight ${occupancyTone}`}>
          {stats.occupancyPercent}%
        </div>
        <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
          {stats.occupiedUnits} of {stats.totalUnits} units occupied
        </p>
      </div>

      {/* 4. Total Arrears */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
        <div className="flex items-center justify-between text-slate-500 mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider">Total Arrears</span>
          <AlertCircle
            className={`w-4 h-4 shrink-0 ${stats.totalArrearsZAR > 0 ? 'text-rose-500' : 'text-emerald-600'}`}
          />
        </div>
        <div
          className={`text-xl font-extrabold tabular-nums tracking-tight ${
            stats.totalArrearsZAR > 0 ? 'text-rose-700' : 'text-emerald-700'
          }`}
        >
          {stats.totalArrearsZAR > 0 ? `-${formatZAR(stats.totalArrearsZAR)}` : 'R 0'}
        </div>
        <p className="text-[11px] text-slate-500 mt-1">
          {stats.totalArrearsZAR > 0 ? 'Outstanding tenant balances' : 'All managed units up to date'}
        </p>
      </div>

      {/* 5. Open Maintenance */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs col-span-2 lg:col-span-1">
        <div className="flex items-center justify-between text-slate-500 mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider">Open Maintenance</span>
          <Wrench
            className={`w-4 h-4 shrink-0 ${stats.openMaintenanceCount > 0 ? 'text-amber-600' : 'text-slate-400'}`}
          />
        </div>
        <div
          className={`text-xl font-extrabold tabular-nums tracking-tight ${
            stats.openMaintenanceCount > 0 ? 'text-amber-700' : 'text-slate-900'
          }`}
        >
          {stats.openMaintenanceCount}
        </div>
        <p className="text-[11px] text-slate-500 mt-1">
          {stats.openMaintenanceCount > 0 ? 'Active work orders' : 'No open tickets'}
        </p>
      </div>
    </div>
  );
}

export default ManagedRentalSummaryKpis;
