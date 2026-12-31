'use client';

import React, { useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Phone,
} from 'lucide-react';
import { AuctionListing } from '@/types';
import { formatAuctionGuaranteePeriod } from '@/lib/auctions/auctionDirectory';
import { formatDate, formatZAR } from '@/lib/formatters';

export interface EnrichedAuctionEntry {
  listing: AuctionListing;
  isUrgent: boolean;
  commissionPreviewZAR: number;
  isSavedToPipeline: boolean;
}

export interface AuctionListingLedgerProps {
  entries: readonly EnrichedAuctionEntry[];
  onAnalyze: (listing: AuctionListing) => void;
  onSaveToPipeline: (listing: AuctionListing) => void;
}

export default function AuctionListingLedger({
  entries,
  onAnalyze,
  onSaveToPipeline,
}: AuctionListingLedgerProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  return (
    <div
      data-testid="auctions-compact-ledger"
      className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden"
    >
      <table className="w-full table-fixed text-left text-xs border-collapse">
        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          <tr>
            <th className="py-2.5 px-2 sm:px-3 w-[43%] sm:w-[35%] md:w-[31%]">
              Property &amp; Suburb
            </th>
            <th className="py-2.5 px-2 hidden sm:table-cell sm:w-[21%] md:w-[17%] whitespace-nowrap">
              Auction Date
            </th>
            <th className="py-2.5 px-2 hidden md:table-cell md:w-[18%]">
              Sheriff / House
            </th>
            <th className="py-2.5 px-1.5 sm:px-2 text-right w-[25%] sm:w-[21%] md:w-[16%] whitespace-nowrap">
              Reserve
            </th>
            <th className="py-2.5 px-1.5 sm:px-3 text-right w-[32%] sm:w-[23%] md:w-[18%] whitespace-nowrap">
              Actions
            </th>
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-100">
          {entries.map(({ listing, isUrgent, commissionPreviewZAR, isSavedToPipeline }) => {
            const isExpanded = Boolean(expandedIds[listing.id]);
            const isReserveSet =
              listing.reserveStatus === 'Reserve Set' && listing.reservePriceZAR > 0;
            const isNoReserve = listing.reserveStatus === 'No Reserve';
            const isSheriff = listing.auctionChannel === 'Sheriff Auction';
            const hasExtent = listing.extentSqm > 0;
            const hasRegFee = listing.registrationFeeZAR > 0;
            const hasKnownArrears = listing.knownArrearsZAR > 0;

            const formattedDate = formatDate(listing.auctionDate);
            const dateLabel = listing.auctionTime
              ? `${formattedDate}, ${listing.auctionTime}`
              : formattedDate;
            const shortDateLabel = listing.auctionTime
              ? `${formattedDate} · ${listing.auctionTime}`
              : formattedDate;
            const locationSubline = `${listing.citySuburb} · ${listing.province}`;
            const extentLabel = `${listing.extentSqm.toLocaleString('en-ZA')} m²`;
            const commPrefix = isSheriff ? 'Rule 68' : 'Buyer';
            const commText =
              commissionPreviewZAR > 0
                ? `${formatZAR(commissionPreviewZAR)}`
                : 'On bid price';
            const commDesktopLabel =
              commissionPreviewZAR > 0
                ? `${commPrefix}: ${formatZAR(commissionPreviewZAR)}`
                : 'On bid price';
            const guaranteeLabel = formatAuctionGuaranteePeriod(listing.guaranteeDays);
            const gazetteLabel = listing.gazettePubDate
              ? `No. ${listing.gazetteNumber} (${formatDate(listing.gazettePubDate)})`
              : `No. ${listing.gazetteNumber}`;
            const saveTitle = isSavedToPipeline
              ? 'Already saved in Pipeline'
              : 'Save to Pipeline';

            return (
              <React.Fragment key={listing.id}>
                <tr
                  data-testid={`auction-ledger-row-${listing.id}`}
                  className="hover:bg-slate-50/80 transition-colors align-top"
                >
                  {/* 1. Property & Suburb (Always Visible) */}
                  <td className="py-2.5 px-2 sm:px-3 min-w-0">
                    <button
                      type="button"
                      data-testid={`ledger-expand-${listing.id}`}
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpand(listing.id)}
                      title={listing.physicalAddress}
                      className="group w-full flex items-start gap-1 text-left cursor-pointer min-w-0"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 shrink-0 mt-0.5" />
                      )}
                      <span className="font-bold text-slate-900 group-hover:text-emerald-700 truncate block max-w-full">
                        {listing.physicalAddress}
                      </span>
                    </button>

                    <div className="pl-4.5 mt-0.5 space-y-1 min-w-0">
                      <p
                        title={locationSubline}
                        className="text-[11px] text-slate-600 truncate"
                      >
                        {locationSubline}
                      </p>

                      <div className="flex flex-wrap items-center gap-1 min-w-0">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 truncate max-w-full">
                          {listing.auctionChannel}
                        </span>
                        <span className="hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] font-medium bg-white text-slate-600 border border-slate-200 truncate max-w-full">
                          {listing.propertyType}
                        </span>
                        {hasExtent && (
                          <span className="hidden sm:inline-block text-[10px] font-semibold text-slate-500 tabular-nums whitespace-nowrap">
                            {extentLabel}
                          </span>
                        )}
                      </div>

                      {/* Compact mobile-only date sub-line */}
                      <div
                        className={`sm:hidden inline-flex items-center gap-1 text-[10px] font-semibold tabular-nums ${
                          isUrgent ? 'text-amber-800' : 'text-slate-500'
                        }`}
                      >
                        <Calendar className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{shortDateLabel}</span>
                      </div>
                    </div>
                  </td>

                  {/* 2. Auction Date (sm+) */}
                  <td className="py-2.5 px-2 hidden sm:table-cell">
                    <span
                      data-testid={isUrgent ? 'ledger-date-urgent' : 'ledger-date-pill'}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] lg:text-[11px] font-semibold border tabular-nums max-w-full ${
                        isUrgent
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      <Calendar className="w-3 h-3 shrink-0" />
                      <span className="truncate">{dateLabel}</span>
                    </span>
                  </td>

                  {/* 3. Sheriff / House (md+) */}
                  <td className="py-2.5 px-2 hidden md:table-cell text-slate-700 font-medium min-w-0">
                    <span className="line-clamp-2 break-words">{listing.sheriffOrAuctioneer}</span>
                  </td>

                  {/* 4. Reserve & Est. Comm. (Always Visible) */}
                  <td className="py-2.5 px-1.5 sm:px-2 text-right tabular-nums min-w-0">
                    {isReserveSet ? (
                      <div className="font-bold text-slate-900 text-[11px] sm:text-xs whitespace-nowrap">
                        {formatZAR(listing.reservePriceZAR)}
                      </div>
                    ) : (
                      <span className="inline-flex items-center px-1 sm:px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                        {isNoReserve ? 'NO RESERVE' : 'UNDISCLOSED'}
                      </span>
                    )}
                    <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                      <span className="sm:hidden">{commText}</span>
                      <span className="hidden sm:inline">{commDesktopLabel}</span>
                    </div>
                  </td>

                  {/* 5. Actions (Always Visible) */}
                  <td className="py-2.5 px-1.5 sm:px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button
                        type="button"
                        data-testid={`ledger-analyze-${listing.id}`}
                        onClick={() => onAnalyze(listing)}
                        className="inline-flex items-center gap-0.5 sm:gap-1 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-[10px] sm:text-[11px] font-semibold px-1.5 sm:px-2 py-1.5 rounded-lg shadow-xs transition-colors cursor-pointer"
                      >
                        <span>Analyze</span>
                        <ArrowRight className="w-3 h-3 shrink-0" />
                      </button>

                      {isSavedToPipeline ? (
                        <button
                          type="button"
                          disabled
                          data-testid={`ledger-saved-${listing.id}`}
                          aria-label="Saved in Pipeline"
                          title={saveTitle}
                          className="inline-flex items-center justify-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold p-1.5 sm:px-2 sm:py-1.5 rounded-lg cursor-default"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden lg:inline">Saved</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`ledger-save-${listing.id}`}
                          aria-label="Save to Pipeline"
                          title={saveTitle}
                          onClick={() => onSaveToPipeline(listing)}
                          className="inline-flex items-center justify-center gap-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-semibold p-1.5 sm:px-2 sm:py-1.5 rounded-lg transition-colors cursor-pointer"
                        >
                          <Bookmark className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span className="hidden lg:inline">Save</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>

                {isExpanded && (
                  <tr
                    data-testid={`ledger-details-${listing.id}`}
                    className="bg-slate-50/80"
                  >
                    <td colSpan={5} className="px-3 sm:px-4 py-3 border-t border-slate-100">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-slate-700">
                        <div className="md:hidden">
                          <span className="font-semibold text-slate-900 block">
                            Sheriff / House
                          </span>
                          <span className="break-words">{listing.sheriffOrAuctioneer}</span>
                        </div>

                        {listing.erfOrSchemeDesc && (
                          <div className="sm:col-span-2">
                            <span className="font-semibold text-slate-900 block">
                              Erf / Title Deed
                            </span>
                            <span className="break-words">{listing.erfOrSchemeDesc}</span>
                          </div>
                        )}

                        {listing.auctionVenue && (
                          <div>
                            <span className="font-semibold text-slate-900 block">
                              Auction Venue
                            </span>
                            <span className="break-words">{listing.auctionVenue}</span>
                          </div>
                        )}

                        <div>
                          <span className="font-semibold text-slate-900 flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                            <span>Guarantee Period</span>
                          </span>
                          <span className="tabular-nums">{guaranteeLabel}</span>
                        </div>

                        {listing.improvementsSummary && (
                          <div className="sm:col-span-2">
                            <span className="font-semibold text-slate-900 block">
                              Improvements &amp; Conditions
                            </span>
                            <span className="break-words">
                              {listing.improvementsSummary}
                            </span>
                          </div>
                        )}

                        <div>
                          <span className="font-semibold text-slate-900 block">
                            Gazette Ref
                          </span>
                          <span className="tabular-nums">{gazetteLabel}</span>
                        </div>

                        {listing.caseOrMasterRef && (
                          <div>
                            <span className="font-semibold text-slate-900 block">
                              Case / Master Ref
                            </span>
                            <span className="tabular-nums break-all">
                              {listing.caseOrMasterRef}
                            </span>
                          </div>
                        )}

                        {hasRegFee && (
                          <div>
                            <span className="font-semibold text-slate-900 block">
                              Refundable Reg. Fee
                            </span>
                            <span className="tabular-nums font-semibold text-slate-900">
                              {formatZAR(listing.registrationFeeZAR)}
                            </span>
                          </div>
                        )}

                        {hasKnownArrears && (
                          <div>
                            <span className="font-semibold text-slate-900 block">
                              Known Arrears
                            </span>
                            <span className="tabular-nums font-semibold text-amber-800">
                              {formatZAR(listing.knownArrearsZAR)}
                            </span>
                          </div>
                        )}

                        {listing.attorneyContact && (
                          <div className="sm:col-span-2">
                            <span className="font-semibold text-slate-900 flex items-center gap-1">
                              <Phone className="w-3 h-3 text-slate-500 shrink-0" />
                              <span>Plaintiff Attorney / Contact</span>
                            </span>
                            <span className="break-words">{listing.attorneyContact}</span>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
