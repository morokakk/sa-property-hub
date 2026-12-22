'use client';

import React from 'react';
import { RentalProperty } from '@/types';
import { formatZAR, formatPercent, formatDate } from '@/lib/formatters';
import { isAgmUpcoming } from '@/components/common/PropertyTypeBadge';
import { calculatePropertyArrears } from '@/lib/calculations/arrears';
import { calculateRentalCashflow } from '@/lib/calculations/propertyMetrics';
import { calculateRentalTaxProvision } from '@/lib/calculations/rentals';
import { formatCompactRentalZoningPill } from '@/lib/calculations/rentalZoning';
import { normalizeWhatsAppPhone } from '@/lib/calculations/inspections';
import {
  Building2,
  Phone,
  MessageCircle,
  Mail,
  AlertCircle,
  User,
} from 'lucide-react';

export type RentalAccessMode = 'owner' | 'ops_manager' | 'full_agent';

export interface RentalMandateDisplayMeta {
  expiresAt?: string;
  ownerLabel?: string;
  collectionModel?: string;
  activeMandateCount?: number;
}

export interface RentalCardHeaderProps {
  property: RentalProperty;
  grossYieldPercent: number;
  netMonthlyCashflowZAR?: number;
  postTaxCashflowZAR?: number;
  accessMode?: RentalAccessMode;
  mandateMeta?: RentalMandateDisplayMeta;
  onOpenEdit: () => void;
  onOpenExit: () => void;
  onOpenAuditHistory: () => void;
  onOpenMaintenance: () => void;
  onOpenMeterModal: () => void;
  onDeleteProperty: () => void;
  selectable?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (propertyId: string) => void;
}

export function renderAgencyContactLinks(contact: string) {
  if (!contact) return null;
  const isEmail = contact.includes('@');
  const cleanPhone = normalizeWhatsAppPhone(contact);
  const isPhone = !isEmail && cleanPhone.length >= 7;

  return (
    <div className="flex items-center gap-1">
      {isPhone ? (
        <>
          <a
            href={`tel:${contact.replace(/\s+/g, '')}`}
            className="p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition-colors inline-flex items-center justify-center cursor-pointer"
            title={`Call Agent: ${contact}`}
            aria-label={`Call ${contact}`}
          >
            <Phone className="w-3 h-3 text-slate-600" />
          </a>
          <a
            href={`https://wa.me/${cleanPhone}`}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors inline-flex items-center justify-center cursor-pointer"
            title="WhatsApp Agent"
            aria-label="WhatsApp Agent"
          >
            <MessageCircle className="w-3 h-3 text-emerald-600" />
          </a>
        </>
      ) : (
        <a
          href={`mailto:${contact.trim()}`}
          className="p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition-colors inline-flex items-center justify-center cursor-pointer"
          title={`Email Agent: ${contact}`}
          aria-label={`Email ${contact}`}
        >
          <Mail className="w-3 h-3 text-slate-600" />
        </a>
      )}
    </div>
  );
}

export function RentalCardHeader({
  property,
  grossYieldPercent,
  netMonthlyCashflowZAR,
  postTaxCashflowZAR,
  accessMode = 'owner',
  mandateMeta,
  onOpenAuditHistory,
  selectable = false,
  isSelected = false,
  onToggleSelect,
}: RentalCardHeaderProps) {
  const isOwner = accessMode === 'owner';
  const arrearsInfo = calculatePropertyArrears(property);

  const cashflowCalc = calculateRentalCashflow(property);
  const netCashflow =
    netMonthlyCashflowZAR !== undefined
      ? netMonthlyCashflowZAR
      : cashflowCalc.netMonthlyCashflowZAR;

  const postTaxCashflow =
    postTaxCashflowZAR !== undefined
      ? postTaxCashflowZAR
      : isOwner
      ? calculateRentalTaxProvision(property, netCashflow).postTaxCashflowZAR
      : 0;

  const currentLtv =
    isOwner && property.marketValueZAR > 0 && property.outstandingBondBalanceZAR
      ? (property.outstandingBondBalanceZAR / property.marketValueZAR) * 100
      : undefined;
  const isRefinanceReady =
    isOwner &&
    currentLtv !== undefined &&
    currentLtv < 70 &&
    (property.outstandingBondBalanceZAR || 0) > 0;

  const propertyTypeLabel = (() => {
    switch (property.propertyType) {
      case 'Freehold House':
        return {
          label: 'Freehold House',
          title: 'Freehold Standalone Title (STSMA levies not applicable)',
        };
      case 'Townhouse / Cluster':
        return {
          label: 'Townhouse / Cluster',
          title: 'Townhouse / Cluster Scheme (HOA / Body Corporate)',
        };
      case 'Multi-unit Commercial':
        return {
          label: 'Commercial',
          title: 'Multi-unit Commercial Asset',
        };
      case 'Sectional Title Apartment':
      default:
        return {
          label: 'Sectional Title',
          title: 'Sectional Title Scheme (Body Corporate STSMA)',
        };
    }
  })();

  const floorAreaSqm =
    property.floorAreaSqm ||
    (property.notes ? Number(property.notes.match(/(\d+)\s*m²/)?.[1]) : undefined);
  const purchasePerSqm =
    floorAreaSqm && floorAreaSqm > 0 ? Math.round(property.purchasePriceZAR / floorAreaSqm) : 0;
  const valuationPerSqm =
    floorAreaSqm && floorAreaSqm > 0 && property.marketValueZAR > 0
      ? Math.round(property.marketValueZAR / floorAreaSqm)
      : 0;

  const zoningMeta =
    Boolean(property.zoningProfile) && property.propertyType !== 'Sectional Title Apartment'
      ? formatCompactRentalZoningPill(property.zoningProfile!)
      : null;

  const agmUpcoming = isAgmUpcoming(property.agmDate);

  const metadataItems: React.ReactNode[] = [
    <span key="type" title={propertyTypeLabel.title}>
      {propertyTypeLabel.label}
    </span>,
  ];

  if (floorAreaSqm && floorAreaSqm > 0) {
    metadataItems.push(
      <span
        key="sqm"
        className="tabular-nums"
        title={
          isOwner
            ? `Total Floor Area: ${floorAreaSqm} m² • Purchase Rate: R ${purchasePerSqm.toLocaleString('en-ZA')}/m²${
                valuationPerSqm > 0
                  ? ` • Current Valuation: R ${valuationPerSqm.toLocaleString('en-ZA')}/m²`
                  : ''
              }`
            : `Total Floor Area: ${floorAreaSqm} m²`
        }
      >
        {floorAreaSqm} m²
      </span>
    );
  }

  if (zoningMeta) {
    metadataItems.push(
      <span
        key="zoning"
        data-testid="rental-card-zoning-pill"
        className="font-medium text-slate-600 truncate max-w-[160px]"
        title={zoningMeta.tooltip}
      >
        {zoningMeta.label}
      </span>
    );
  }

  if (property.agmDate) {
    metadataItems.push(
      <span
        key="agm"
        className={agmUpcoming ? 'text-amber-700 font-semibold' : undefined}
        title={
          agmUpcoming
            ? 'Body Corporate AGM scheduled within 30 days. Check quorum and budget proxy.'
            : 'Scheduled Body Corporate Annual General Meeting (AGM)'
        }
      >
        AGM: {formatDate(property.agmDate)}
      </span>
    );
  }

  if (isOwner && property.isBrrrrProperty) {
    metadataItems.push(
      <span key="brrrr" className="font-medium text-slate-600">
        BRRRR Asset
      </span>
    );
  }

  return (
    <div>
      {/* Property Header */}
      <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            {isOwner && selectable && onToggleSelect && (
              <input
                type="checkbox"
                data-testid={`select-rental-checkbox-${property.id}`}
                aria-label={`Select ${property.title}`}
                checked={isSelected}
                onChange={() => onToggleSelect(property.id)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
              />
            )}
            <div className="min-w-0 flex-1">
              <h3 className="font-bold text-sm text-slate-900 truncate">{property.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {property.address}, {property.city}
              </p>
            </div>
          </div>
          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 whitespace-nowrap ${
              property.status === 'Occupied'
                ? 'bg-emerald-100 text-emerald-800'
                : property.status === 'Notice Given'
                ? 'bg-amber-100 text-amber-900 border border-amber-200'
                : property.status === 'Partially Vacant'
                ? 'bg-amber-100 text-amber-900 border border-amber-200'
                : property.status === 'Sold'
                ? 'bg-slate-100 text-slate-600'
                : 'bg-rose-100 text-rose-800'
            }`}
          >
            {property.status}
          </span>
        </div>

        {/* Consolidated Inline Metadata Row + Optional Refinance Chip */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-slate-500 leading-tight">
          {metadataItems.map((item, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && (
                <span aria-hidden="true" className="text-slate-300 select-none">
                  •
                </span>
              )}
              {item}
            </React.Fragment>
          ))}
          {isOwner && isRefinanceReady && (
            <span
              className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap"
              title={`Current LTV is ${currentLtv.toFixed(0)}% (below 70% threshold). Ready for cash equity extraction!`}
            >
              Refinance Ready ({currentLtv.toFixed(0)}% LTV)
            </span>
          )}
          {isOwner && (property.totalEquityExtractedZAR || 0) > 0 && (
            <button
              type="button"
              onClick={onOpenAuditHistory}
              className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer whitespace-nowrap"
              title="View timestamped refinance and equity extraction history"
            >
              Equity Recycled: {formatZAR(property.totalEquityExtractedZAR || 0, { compact: true })}
            </button>
          )}
        </div>

        {/* Management Status & 1-Click Contact */}
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
          {!isOwner ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 min-w-0">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-[10px]">
                {accessMode === 'full_agent' ? 'Full Managing Agent' : 'Operations Manager'}
              </span>
              {mandateMeta?.ownerLabel && (
                <span className="truncate text-slate-500">Owner: {mandateMeta.ownerLabel}</span>
              )}
              {mandateMeta?.expiresAt && (
                <span className="text-[10px] text-slate-400 whitespace-nowrap">
                  • Exp. {formatDate(mandateMeta.expiresAt)}
                </span>
              )}
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1.5 min-w-0">
                {property.managementType === 'Agency' ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 truncate">
                    <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">
                      Managed: {property.agencyName || 'Agency'} ({property.agencyCommissionPercent ?? 8}%
                      {property.agencyVatApplicable !== false
                        ? ` + VAT = ${((property.agencyCommissionPercent ?? 8) * 1.15).toFixed(1)}%`
                        : ''}
                      )
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 shrink-0">
                    <User className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>Self-Managed</span>
                  </span>
                )}
                {(mandateMeta?.activeMandateCount || 0) > 0 && (
                  <span className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap shrink-0">
                    Delegated
                  </span>
                )}
              </div>

              {property.managementType === 'Agency' && property.agencyContact && (
                <div className="flex items-center gap-1 shrink-0">
                  {renderAgencyContactLinks(property.agencyContact)}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Rent Overdue Alert Banner */}
      {arrearsInfo.totalArrearsZAR > 0 && (
        <div
          data-sensitive="true"
          className="bg-rose-50 border-y border-rose-200 px-4 py-2 flex items-center justify-between gap-2 text-xs"
        >
          <span className="flex items-center gap-1.5 font-bold text-rose-700">
            <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
            Rent Overdue
          </span>
          <span className="font-extrabold text-rose-700 font-mono tabular-nums tracking-tight whitespace-nowrap">
            -{formatZAR(arrearsInfo.totalArrearsZAR)}
          </span>
        </div>
      )}

      {/* Property Financial Highlights (Owner) vs. Operational Highlights (Manager) */}
      {isOwner ? (
        <div
          data-sensitive="true"
          className="p-3.5 sm:p-4 bg-slate-50/60 border-b border-slate-100"
        >
          {/* Hero Tier: #1 Decision Metric (Net Cashflow /mo) */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                Net Cashflow
              </span>
              <span className="text-[10px] text-slate-500 block font-medium tabular-nums tracking-tight mt-0.5">
                Post-tax: {formatZAR(postTaxCashflow)}/mo
              </span>
            </div>
            <strong
              className={`text-lg sm:text-xl font-extrabold tabular-nums tracking-tight shrink-0 ${
                netCashflow >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              <span>{formatZAR(netCashflow)}</span>
              <span className="ml-0.5 text-xs font-normal text-slate-400">/mo</span>
            </strong>
          </div>

          {/* Secondary Tier: Market Value & Gross Yield */}
          <div className="border-t border-slate-200/70 pt-2.5 mt-2.5 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[10px] text-slate-400 block">Market Value</span>
              <strong className="text-slate-900 font-bold tabular-nums tracking-tight">
                {formatZAR(property.marketValueZAR, { compact: true })}
              </strong>
              {(() => {
                const sqm = property.floorAreaSqm || (property.notes ? Number(property.notes.match(/(\d+)\s*m²/)?.[1]) : undefined);
                if (!sqm || sqm <= 0 || property.marketValueZAR <= 0) return null;
                return (
                  <span className="text-[9px] text-slate-400 block font-normal tabular-nums">
                    R {Math.round(property.marketValueZAR / sqm).toLocaleString('en-ZA')}/m²
                  </span>
                );
              })()}
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block">Gross Yield</span>
              <strong className="text-emerald-700 font-bold tabular-nums tracking-tight">
                {formatPercent(grossYieldPercent)}
              </strong>
            </div>
          </div>
        </div>
      ) : (
        <div
          data-sensitive="true"
          data-testid={`managed-operational-strip-${property.id}`}
          className="p-3.5 sm:p-4 bg-slate-50/60 border-b border-slate-100"
        >
          {(() => {
            const leases = property.leases || [];
            const totalUnits = Math.max(1, leases.length || property.numberOfUnits || 1);
            const occupiedUnits =
              leases.length > 0
                ? leases.filter((l) => l.status !== 'Vacant').length
                : property.status === 'Vacant'
                ? 0
                : totalUnits;
            const openMaint = (property.maintenanceHistory || []).filter(
              (m) => m.status !== 'Resolved'
            ).length;
            return (
              <>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                      Gross Rent Roll
                    </span>
                    <span className="text-[10px] text-slate-500 block font-medium tabular-nums mt-0.5">
                      Occupancy: {occupiedUnits}/{totalUnits} {totalUnits === 1 ? 'unit' : 'units'}
                    </span>
                  </div>
                  <strong className="text-lg sm:text-xl font-extrabold text-emerald-700 tabular-nums tracking-tight shrink-0">
                    <span>{formatZAR(cashflowCalc.totalGrossIncomeZAR)}</span>
                    <span className="ml-0.5 text-xs font-normal text-slate-400">/mo</span>
                  </strong>
                </div>

                <div className="border-t border-slate-200/70 pt-2.5 mt-2.5 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Arrears</span>
                    <strong
                      className={`font-bold tabular-nums tracking-tight ${
                        arrearsInfo.totalArrearsZAR > 0 ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {arrearsInfo.totalArrearsZAR > 0
                        ? `-${formatZAR(arrearsInfo.totalArrearsZAR)}`
                        : 'R 0'}
                    </strong>
                  </div>
                  <div>
                    {accessMode === 'full_agent' ? (
                      <>
                        <span className="text-[10px] text-slate-400 block">Monthly OpEx</span>
                        <strong className="text-slate-900 font-bold tabular-nums tracking-tight">
                          {formatZAR(cashflowCalc.monthlyOperatingExpensesZAR)}/mo
                        </strong>
                      </>
                    ) : (
                      <>
                        <span className="text-[10px] text-slate-400 block">Open Maintenance</span>
                        <strong
                          className={`font-bold tabular-nums tracking-tight ${
                            openMaint > 0 ? 'text-amber-700' : 'text-slate-900'
                          }`}
                        >
                          {openMaint} Open
                        </strong>
                      </>
                    )}
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}

export default RentalCardHeader;
