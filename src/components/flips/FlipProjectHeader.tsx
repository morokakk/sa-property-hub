'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { FlipProject } from '@/types';
import { formatDate } from '@/lib/formatters';
import { isAgmUpcoming } from '@/components/common/PropertyTypeBadge';
import {
  Pencil,
  CheckCircle2,
  ArrowRightLeft,
  ShieldAlert,
  ShieldCheck,
  Copy,
  Check,
  Share2,
  ChevronRight,
  ChevronDown,
  Coins,
  ListTodo,
  Trash2,
} from 'lucide-react';
import { isEvictionActive } from '@/lib/calculations/occupantRisk';
import { formatZoningTransitionLabel } from '@/lib/calculations/zoning';
import { useViewportDropdownPosition } from '@/hooks/useViewportDropdownPosition';

export interface FlipProjectHeaderProps {
  flip: FlipProject;
  onUpdatePhase: (phase: FlipProject['currentPhase']) => void;
  onOpenEdit: () => void;
  onOpenExit: () => void;
  onOpenConvert: () => void;
  onOpenDelete?: () => void;
  openTasksCount?: number;
  overdueTasksCount?: number;
  onOpenTasks?: () => void;
  copiedWhatsApp?: boolean;
  onCopyWhatsApp?: () => void;
  whatsAppShareUrl?: string;
}

export function FlipProjectHeader({
  flip,
  onUpdatePhase,
  onOpenEdit,
  onOpenExit,
  onOpenConvert,
  onOpenDelete,
  openTasksCount = 0,
  overdueTasksCount = 0,
  onOpenTasks,
  copiedWhatsApp = false,
  onCopyWhatsApp,
  whatsAppShareUrl,
}: FlipProjectHeaderProps) {
  const [isExitMenuOpen, setIsExitMenuOpen] = useState(false);
  const exitMenuRef = useRef<HTMLDivElement>(null);
  const exitMenuPosition = useViewportDropdownPosition(exitMenuRef, isExitMenuOpen, { width: 224 });

  // Close exit dropdown menu on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (exitMenuRef.current && !exitMenuRef.current.contains(event.target as Node)) {
        setIsExitMenuOpen(false);
      }
    }
    if (isExitMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isExitMenuOpen]);

  const graduatedUnits = flip.graduatedUnitsCount ?? 0;
  const totalUnits = Math.max(1, flip.numberOfUnits ?? 1);
  const remainingUnits = Math.max(1, totalUnits - graduatedUnits);
  const hasPartialGraduation = graduatedUnits > 0 && flip.status !== 'Completed';
  const tasksBtnToneClass =
    overdueTasksCount > 0
      ? 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-300'
      : openTasksCount > 0
      ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
      : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300';
  const mobileTasksLabel = `Tasks (${openTasksCount})`;
  const desktopTasksLabel = `Tasks (${openTasksCount} Open)`;

  const propertyTypeLabel = (() => {
    switch (flip.propertyType) {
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
    flip.floorAreaSqm || (flip.notes ? Number(flip.notes.match(/(\d+)\s*m²/)?.[1]) : undefined);
  const ratePerSqm =
    floorAreaSqm && floorAreaSqm > 0 ? Math.round(flip.purchasePriceZAR / floorAreaSqm) : 0;

  const showZoning =
    Boolean(flip.zoningProfile) &&
    (flip.projectStrategy === 'build_to_rent' ||
      (flip.numberOfUnits ?? 1) > 1 ||
      flip.propertyType !== 'Sectional Title Apartment');

  const zoningTooltip = showZoning
    ? `Municipal Zoning: ${flip.zoningProfile!.currentZoning} • FAR: ${flip.zoningProfile!.farRatio} • Coverage: ${flip.zoningProfile!.coveragePercent}% • Max Storeys: ${flip.zoningProfile!.maxHeightStoreys}${
        [
          flip.zoningProfile!.consentUses?.secondDwellingPermitted ? '2nd Dwelling' : null,
          flip.zoningProfile!.consentUses?.backyardMicroUnitsPermitted ? 'Backyard Micro-Units' : null,
          flip.zoningProfile!.consentUses?.studentCommuneConsent ? 'Student Commune' : null,
        ].filter(Boolean).length > 0
          ? ` • Consent: ${[
              flip.zoningProfile!.consentUses?.secondDwellingPermitted ? '2nd Dwelling' : null,
              flip.zoningProfile!.consentUses?.backyardMicroUnitsPermitted ? 'Backyard Micro-Units' : null,
              flip.zoningProfile!.consentUses?.studentCommuneConsent ? 'Student Commune' : null,
            ]
              .filter(Boolean)
              .join(', ')}`
          : ''
      }`
    : '';

  const agmUpcoming = isAgmUpcoming(flip.agmDate);

  const metadataItems: React.ReactNode[] = [
    <span key="type" title={propertyTypeLabel.title}>
      {propertyTypeLabel.label}
    </span>,
  ];

  if (flip.projectStrategy === 'build_to_rent') {
    metadataItems.push(
      <span
        key="btr"
        className="font-medium text-slate-600"
        title="Build-to-Rent / Multi-Let Hold: R 0 sale commission & R 0 flip tax reserve during construction"
      >
        Build-to-Rent{flip.numberOfUnits && flip.numberOfUnits > 1 ? ` (${flip.numberOfUnits} Units)` : ''}
      </span>
    );
  } else if (flip.numberOfUnits && flip.numberOfUnits > 1) {
    metadataItems.push(
      <span key="units" title={`Multi-Unit Project (${flip.numberOfUnits} Units)`}>
        {flip.numberOfUnits} Units
      </span>
    );
  }

  if (floorAreaSqm && floorAreaSqm > 0) {
    metadataItems.push(
      <span
        key="sqm"
        className="tabular-nums"
        title={`Total Floor Area: ${floorAreaSqm} m² • Purchase Rate: R ${ratePerSqm.toLocaleString('en-ZA')}/m²`}
      >
        {floorAreaSqm} m²
      </span>
    );
  }

  if (showZoning) {
    metadataItems.push(
      <span key="zoning" className="font-medium text-slate-600" title={zoningTooltip}>
        {formatZoningTransitionLabel(flip.zoningProfile!)}
      </span>
    );
  }

  if (flip.agmDate) {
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
        AGM: {formatDate(flip.agmDate)}
      </span>
    );
  }

  return (
    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:flex-wrap md:items-center justify-between gap-3.5">
      <div className="min-w-0 sm:min-w-[240px] flex-1">
        {/* Title Row + Inline Phase Selector + High-Signal Alerts Only */}
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-base font-bold text-slate-900 truncate">{flip.title}</h2>

          {/* Interactive Phase Selector */}
          <select
            value={flip.currentPhase}
            onChange={(e) => onUpdatePhase(e.target.value as FlipProject['currentPhase'])}
            className="text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 rounded-full cursor-pointer hover:bg-emerald-100 transition-colors shrink-0"
            title="Change current project phase"
          >
            <option value="Acquisition & Conveyancing">Acquisition & Conveyancing</option>
            <option value="Strip & Demolition">Strip & Demolition</option>
            <option value="First Fix (Plumbing/Elec)">First Fix (Plumbing/Elec)</option>
            <option value="Finishes & Tiling">Finishes & Tiling</option>
            <option value="Snagging">Snagging</option>
            <option value="Staging & Marketing">Staging & Marketing</option>
            <option value="Sold / Awaiting Transfer">Sold / Awaiting Transfer</option>
          </select>

          {hasPartialGraduation && (
            <span
              data-testid="phased-btr-progress-badge"
              className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full whitespace-nowrap"
              title={`${graduatedUnits} of ${totalUnits} completed units already generating income in Rentals (${remainingUnits} remaining)`}
            >
              PHASED BTR: {graduatedUnits}/{totalUnits} UNITS LIVE IN RENTALS
            </span>
          )}

          {flip.occupantRisk && isEvictionActive(flip.occupantRisk) && (
            <span
              className="text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 px-2 py-0.5 rounded-full inline-flex items-center gap-1"
              title={`Section 4(2) PIE Act Eviction Pending in ${
                flip.occupantRisk.evictionJurisdiction === 'high_court' ? 'High Court' : "Magistrate's Court"
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>Unlawful Occupant • PIE Act Eviction Pending</span>
              <span className="text-[9px] opacity-80">
                ({flip.occupantRisk.evictionJurisdiction === 'high_court' ? 'High Court' : "Magistrate's Court"} •{' '}
                {flip.occupantRisk.estimatedEvictionDelayDays}d)
              </span>
            </span>
          )}

          {flip.occupantRisk?.occupancyStatus === 'vacant' && flip.occupantRisk.possessionObtainedDate && (
            <span
              className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full inline-flex items-center gap-1 whitespace-nowrap"
              title={`Vacant possession obtained on ${flip.occupantRisk.possessionObtainedDate}`}
            >
              <ShieldCheck className="w-3 h-3 text-emerald-600" />
              <span>✓ Vacant Possession Secured</span>
            </span>
          )}
        </div>

        <p className="text-xs text-slate-500 mt-0.5 truncate">{flip.address}, {flip.city}</p>

        {/* Consolidated Muted Inline Metadata Row */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 mt-1 leading-tight">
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
        </div>
      </div>

      {/* Project Action Toolbar */}
      <div className="flex items-center gap-2 flex-wrap md:justify-end min-w-0">
        <div className="text-xs text-slate-500 text-left md:text-right hidden xl:block mr-1">
          <span className="block text-[10px] text-slate-400">Target Completion</span>
          <span className="font-semibold text-slate-800">{formatDate(flip.targetCompletionDate)}</span>
        </div>

        {/* 1. Edit Flip */}
        <button
          type="button"
          onClick={onOpenEdit}
          className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 shadow-2xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
          title="Edit project duration, holding costs, budget & exit targets"
        >
          <Pencil className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>Edit Flip</span>
        </button>

        {/* 1b. Linked Tasks & Reminders */}
        {onOpenTasks && (
          <button
            type="button"
            data-testid="flips-tasks-btn"
            onClick={onOpenTasks}
            title="View and manage project tasks & reminders"
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border shadow-2xs transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${tasksBtnToneClass}`}
          >
            <ListTodo className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">{mobileTasksLabel}</span>
            <span className="hidden sm:inline">{desktopTasksLabel}</span>
          </button>
        )}

        {/* 2. WhatsApp Summary */}
        {onCopyWhatsApp && (
          <div className="inline-flex items-center rounded-lg border border-emerald-300 bg-emerald-50 shadow-2xs overflow-hidden shrink-0">
            <button
              type="button"
              onClick={onCopyWhatsApp}
              className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap"
              title="Copy WhatsApp syndicate update to clipboard"
            >
              {copiedWhatsApp ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-emerald-600" />
              )}
              <span>{copiedWhatsApp ? 'Copied!' : 'WhatsApp'}</span>
            </button>
            {whatsAppShareUrl && (
              <a
                href={whatsAppShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 text-emerald-700 hover:bg-emerald-100 border-l border-emerald-300 transition-colors"
                title="Share directly via WhatsApp"
              >
                <Share2 className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        {/* 3. Pitch Deck Link */}
        <Link
          href={`/proposal?dealId=${flip.id}`}
          className="inline-flex items-center gap-1 text-xs text-slate-700 hover:text-slate-900 font-semibold bg-white hover:bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg transition-colors shadow-2xs whitespace-nowrap shrink-0"
          title="View syndicate presentation deck"
        >
          <span>Pitch Deck</span>
          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
        </Link>

        {/* 4. Exit Lifecycle Dropdown */}
        <div className="relative shrink-0" ref={exitMenuRef}>
          <button
            type="button"
            id="flips-exit-lifecycle-btn"
            data-testid="flips-exit-lifecycle-btn"
            onClick={() => {
              if (!isExitMenuOpen) {
                exitMenuPosition.updatePosition();
              }
              setIsExitMenuOpen((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
            title="Project exit & conversion options"
          >
            <Coins className="w-3.5 h-3.5 text-emerald-200" />
            <span>{hasPartialGraduation ? `Graduate Remaining (${remainingUnits}) Units` : 'Exit / Convert'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-emerald-200 transition-transform duration-150 ${
                isExitMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {isExitMenuOpen && (
            <div
              style={exitMenuPosition.style}
              className={`absolute ${exitMenuPosition.alignClass} mt-1.5 w-56 max-w-[calc(100vw-2rem)] bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-30 animate-in fade-in zoom-in-95 duration-100`}
            >
              <button
                type="button"
                onClick={() => {
                  setIsExitMenuOpen(false);
                  onOpenExit();
                }}
                className="w-full text-left px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <div className="font-bold text-slate-900">Mark as Flipped / Sold</div>
                  <div className="text-[10px] text-slate-500 font-normal">
                    Record realized sale price & archive project
                  </div>
                </div>
              </button>

              <div className="my-1 border-t border-slate-100" />

              <button
                type="button"
                onClick={() => {
                  setIsExitMenuOpen(false);
                  onOpenConvert();
                }}
                className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <ArrowRightLeft className="w-4 h-4 text-slate-500 shrink-0" />
                <div>
                  <div className="font-bold text-slate-900">
                    {hasPartialGraduation ? `Graduate Remaining (${remainingUnits}) Units` : 'Convert to Rental (BRRRR)'}
                  </div>
                  <div className="text-[10px] text-slate-500 font-normal">
                    {hasPartialGraduation
                      ? `Merge Unit ${graduatedUnits + 1}–${totalUnits} into linked rental & close build`
                      : 'Transition asset into active rental portfolio'}
                  </div>
                </div>
              </button>

              {onOpenDelete && (
                <>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    data-testid="flips-delete-project-btn"
                    onClick={() => {
                      setIsExitMenuOpen(false);
                      onOpenDelete();
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />
                    <div>
                      <div className="font-bold text-rose-700">Delete Project</div>
                      <div className="text-[10px] text-slate-500 font-normal">
                        Permanently remove flip &amp; linked tasks
                      </div>
                    </div>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default FlipProjectHeader;
