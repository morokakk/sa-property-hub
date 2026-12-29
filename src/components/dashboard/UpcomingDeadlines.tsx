'use client';

import React from 'react';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { useAccountantWorkbenchStore } from '@/lib/store/useAccountantWorkbenchStore';
import { resolveEffectiveAccountantStatus } from '@/lib/accountant/projectAccountantClientSnapshot';
import { formatDate, formatZAR } from '@/lib/formatters';
import { Calendar, Clock, AlertTriangle, Building2, Coins, Hammer, ShieldAlert } from 'lucide-react';
import Link from 'next/link';

import { PreConstructionApprovals } from '@/types';
import { STATUTORY_GATE_NAMES } from '@/lib/store/utils/taskSync';

export default function UpcomingDeadlines() {
  const storeFlips = usePortfolioStore((state) => state.flips);
  const storeFunding = usePortfolioStore((state) => state.funding);
  const storeRentals = usePortfolioStore((state) => state.rentals);
  const storeDevelopments = usePortfolioStore((state) => state.developments);
  const storeOwnerMandates = useManagedRentalsStore((state) => state.ownerMandates);
  const ownerMandates =
    (typeof window === 'undefined'
      ? useManagedRentalsStore.getState().ownerMandates
      : storeOwnerMandates) ?? [];
  const storeOwnerAccountantEngagements = useAccountantWorkbenchStore(
    (state) => state.ownerEngagements
  );
  const ownerAccountantEngagements =
    (typeof window === 'undefined'
      ? useAccountantWorkbenchStore.getState().ownerEngagements
      : storeOwnerAccountantEngagements) ?? [];
  const flips =
    (typeof window === 'undefined' ? usePortfolioStore.getState().flips : storeFlips) ?? [];
  const funding =
    (typeof window === 'undefined' ? usePortfolioStore.getState().funding : storeFunding) ?? [];
  const rentals =
    (typeof window === 'undefined' ? usePortfolioStore.getState().rentals : storeRentals) ?? [];
  const developments =
    (typeof window === 'undefined'
      ? usePortfolioStore.getState().developments
      : storeDevelopments) ?? [];

  // Compile operational deadlines
  interface DeadlineItem {
    id: string;
    title: string;
    date: string;
    type: 'conveyancing' | 'coupon' | 'flip' | 'lease' | 'development' | 'mandate' | 'accountant';
    badge: string;
    badgeColor: string;
    detail: string;
    titleTooltip?: string;
    isUrgentDispute?: boolean;
  }

  const deadlines: DeadlineItem[] = [];
  const todayMidnight = new Date();
  todayMidnight.setHours(0, 0, 0, 0);
  const todayISO = todayMidnight.toISOString().split('T')[0];

  // 1. Section 118 Municipal Rates Clearance & Billing Disputes
  flips
    .filter((f) => f.status === 'Active' || f.status === 'Delayed')
    .forEach((f) => {
      const mc = f.municipalClearance;
      if (!mc) return;

      if (mc.rccStatus === 'Disputed') {
        deadlines.push({
          id: `rcc-dispute-${f.id}`,
          title: `Municipal Clearance Dispute: ${f.title}`,
          titleTooltip: `Sec 118 RCC — Municipal Rates Clearance Certificate dispute (${f.title})`,
          date: mc.rccApplicationDate || new Date().toISOString().split('T')[0],
          type: 'conveyancing',
          badge: 'Municipal Dispute',
          badgeColor: 'bg-rose-100 text-rose-800 border-rose-300 font-bold',
          detail: mc.disputeNotes || `Contested municipal arrears of ${formatZAR(mc.sec118ArrearsZAR)} blocking clearance`,
          isUrgentDispute: true,
        });
      } else if (
        mc.rccStatus === 'Pending Application' ||
        mc.rccStatus === 'Figures Issued' ||
        mc.rccStatus === 'Paid & Awaiting Certificate'
      ) {
        deadlines.push({
          id: `rcc-milestone-${f.id}`,
          title: `Municipal Clearance: ${f.title}`,
          titleTooltip: `Sec 118 RCC — Municipal Rates Clearance Certificate (${f.title})`,
          date: mc.rccApplicationDate || f.targetCompletionDate,
          type: 'conveyancing',
          badge: mc.rccStatus === 'Figures Issued' ? 'Figures Ready' : mc.rccStatus,
          badgeColor: 'bg-amber-100 text-amber-800 border-amber-300 font-semibold',
          detail: `Advance Deposit: ${formatZAR(mc.advanceCouncilDepositZAR)} • Arrears: ${formatZAR(mc.sec118ArrearsZAR)}`,
        });
      }
    });

  // 3. Flip target completion dates
  flips
    .filter((f) => f.status === 'Active')
    .forEach((f) => {
      deadlines.push({
        id: `f-${f.id}`,
        title: `Target Exit: ${f.title}`,
        date: f.targetCompletionDate,
        type: 'flip',
        badge: 'Flip Handover',
        badgeColor: 'bg-slate-100 text-slate-700 border-slate-200',
        detail: `${f.city} • Phase: ${f.currentPhase}`,
      });
    });

  // 4. Funding maturity dates
  funding
    .filter((f) => f.status === 'Active')
    .forEach((f) => {
      const delayBadge = f.delayExtensionDays && f.delayExtensionDays > 0 ? ` (+${f.delayExtensionDays}d)` : '';
      deadlines.push({
        id: `fund-${f.id}`,
        title: `Loan Maturity: ${f.lenderName}${delayBadge}`,
        date: f.maturityDate,
        type: 'coupon',
        badge: 'Capital Repayment',
        badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        detail: `${f.returnTermsType} • ${f.fundingType}${f.delayNotes ? ` • ${f.delayNotes}` : ''}`,
      });
    });

  // 5. Active Lease Expiries (Surfaced if expiring within 90 days or overdue)
  rentals.forEach((r) => {
    (r.leases || []).forEach((l) => {
      if (!l.leaseEndDate || l.status === 'Vacant') return;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const end = new Date(l.leaseEndDate);
      const diffDays = Math.ceil((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays <= 90 && diffDays >= -30) {
        const isExpired = diffDays < 0;
        deadlines.push({
          id: `lease-${r.id}-${l.id}`,
          title: `Lease Expiry: ${l.tenantName}`,
          date: l.leaseEndDate,
          type: 'lease',
          badge: isExpired ? 'Lease Overdue' : 'Lease Renewal',
          badgeColor: isExpired
            ? 'bg-rose-100 text-rose-800 border-rose-300 font-bold'
            : 'bg-amber-100 text-amber-800 border-amber-200 font-medium',
          detail: `${r.title} (${l.unitName}) • ${formatZAR(l.monthlyRentZAR)}/mo`,
          isUrgentDispute: isExpired,
        });
      }
    });
  });

  // 6. Sectional Title Body Corporate AGMs (Within 90 days)
  rentals.forEach((r) => {
    if (!r.agmDate) return;
    const agm = new Date(r.agmDate);
    const diffDays = Math.ceil((agm.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 90 && diffDays >= -7) {
      deadlines.push({
        id: `agm-${r.id}`,
        title: `Body Corporate AGM: ${r.title}`,
        date: r.agmDate,
        type: 'conveyancing',
        badge: 'Sectional Title AGM',
        badgeColor: 'bg-slate-100 text-slate-700 border-slate-200 font-medium',
        detail: 'Review scheme maintenance plan, CSOS compliance & levy budget',
      });
    }
  });

  // 7. Development Statutory Approvals & Objections (Active Developments)
  const gateKeys = Object.keys(STATUTORY_GATE_NAMES) as (keyof PreConstructionApprovals)[];
  developments
    .filter((d) => d.currentPhase !== 'Completed' && d.approvals)
    .forEach((d) => {
      gateKeys.forEach((gateKey) => {
        const item = d.approvals[gateKey];
        if (!item || item.status === 'Approved' || item.status === 'N/A') return;
        const gateName = STATUTORY_GATE_NAMES[gateKey];

        if (item.status === 'Objection / Query') {
          deadlines.push({
            id: `dev-obj-${d.id}-${gateKey}`,
            title: `${gateName}: ${d.title}`,
            date: item.targetApprovalDate || item.submittedDate || todayISO,
            type: 'development',
            badge: 'Statutory Objection',
            badgeColor: 'bg-rose-100 text-rose-800 border-rose-300 font-bold',
            detail:
              item.notes ||
              `Ref: ${item.referenceNo || 'Pending'} — Council objection or query blocking approval`,
            isUrgentDispute: true,
          });
          return;
        }

        if (!item.targetApprovalDate) return;
        const target = new Date(item.targetApprovalDate);
        if (isNaN(target.getTime())) return;
        const diffDays = Math.ceil(
          (target.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24)
        );
        if (diffDays <= 90) {
          const isOverdue = diffDays < 0;
          deadlines.push({
            id: `dev-gate-${d.id}-${gateKey}`,
            title: `${gateName}: ${d.title}`,
            date: item.targetApprovalDate,
            type: 'development',
            badge: isOverdue ? 'Approval Overdue' : 'Statutory Gate',
            badgeColor: isOverdue
              ? 'bg-rose-100 text-rose-800 border-rose-300 font-bold'
              : 'bg-amber-100 text-amber-800 border-amber-300 font-semibold',
            detail: `${d.title} — ${item.status}${
              item.referenceNo ? ` (Ref: ${item.referenceNo})` : ''
            }`,
            isUrgentDispute: isOverdue,
          });
        }
      });
    });

  // 8. Expiring Property Management Mandates (Within 30 days or expired within 14 days)
  ownerMandates.forEach((m) => {
    if (m.status !== 'active' && m.status !== 'expired') return;
    if (!m.expiresAt) return;
    const expiry = new Date(m.expiresAt);
    if (isNaN(expiry.getTime())) return;
    const diffDays = Math.ceil(
      (expiry.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays <= 30 && diffDays >= -14) {
      const rentalMatch = rentals.find((r) => r.id === m.propertyId);
      const propTitle = rentalMatch?.title || 'Rental Property';
      const isUrgent = diffDays <= 7;
      deadlines.push({
        id: `mandate-${m.id}`,
        title:
          diffDays < 0
            ? `Mandate Expired: ${propTitle}`
            : `Mandate Expiring: ${propTitle}`,
        date: m.expiresAt,
        type: 'mandate',
        badge: diffDays < 0 ? 'Mandate Expired' : 'Mandate Expiring',
        badgeColor: isUrgent
          ? 'bg-rose-100 text-rose-800 border-rose-300 font-bold'
          : 'bg-amber-100 text-amber-800 border-amber-300 font-semibold',
        detail: `${m.managerEmail} • ${
          m.accessLevel === 'full_agent' ? 'Full Managing Agent' : 'Operations Manager'
        }`,
        isUrgentDispute: isUrgent,
      });
    }
  });

  // 9. Expiring Accountant Engagements (Optional expiry only; within 30 days or expired within 14 days)
  ownerAccountantEngagements.forEach((eng) => {
    if (!eng.expiresAt) return;
    const effectiveStatus = resolveEffectiveAccountantStatus(eng.status, eng.expiresAt);
    if (effectiveStatus !== 'active' && effectiveStatus !== 'expired') return;
    const expiry = new Date(eng.expiresAt);
    if (isNaN(expiry.getTime())) return;
    const diffDays = Math.ceil(
      (expiry.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays <= 30 && diffDays >= -14) {
      const label = eng.firmLabel || eng.accountantEmail;
      const isUrgent = diffDays <= 7;
      deadlines.push({
        id: `accountant-${eng.id}`,
        title:
          diffDays < 0
            ? `Accountant Access Expired: ${label}`
            : `Accountant Access Expiring: ${label}`,
        date: eng.expiresAt,
        type: 'accountant',
        badge: diffDays < 0 ? 'Accountant Expired' : 'Accountant Expiring',
        badgeColor: isUrgent
          ? 'bg-rose-100 text-rose-800 border-rose-300 font-bold'
          : 'bg-amber-100 text-amber-800 border-amber-300 font-semibold',
        detail: `${eng.accountantEmail} • Read-Only Workbench`,
        isUrgentDispute: isUrgent,
      });
    }
  });

  // Sort: Active disputes first, then chronological by earliest date (capped to top 3)
  const sortedDeadlines = deadlines
    .sort((a, b) => {
      if (a.isUrgentDispute && !b.isUrgentDispute) return -1;
      if (!a.isUrgentDispute && b.isUrgentDispute) return 1;
      return new Date(a.date).getTime() - new Date(b.date).getTime();
    })
    .slice(0, 3);

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500" />
            <h3 className="font-semibold text-slate-900 text-sm">Contract &amp; Statutory Deadlines</h3>
          </div>
          <Link
            href="/tasks"
            className="text-xs text-emerald-700 hover:text-emerald-800 font-medium"
          >
            View Calendar ➔
          </Link>
        </div>

        {sortedDeadlines.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">No upcoming statutory deadlines registered.</p>
        ) : (
          <div className="space-y-3">
            {sortedDeadlines.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-100 hover:bg-slate-100/70 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${item.badgeColor}`}
                    >
                      {item.badge}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-400" />
                      {formatDate(item.date)}
                    </span>
                  </div>
                  <p
                    className="text-xs font-semibold text-slate-900 truncate flex items-center gap-1.5"
                    title={item.titleTooltip || item.title}
                  >
                    {item.isUrgentDispute && (
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    )}
                    <span className="truncate">{item.title}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <span>Contract &amp; statutory pipeline</span>
        <span className="font-semibold text-slate-700">{deadlines.length} tracked dates</span>
      </div>
    </div>
  );
}
