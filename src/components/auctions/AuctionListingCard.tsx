'use client';

import React, { useState } from 'react';
import {
  Calendar,
  MapPin,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Building2,
  Scale,
  FileText,
  Phone,
  Clock,
} from 'lucide-react';
import { AuctionListing } from '@/types';
import { formatAuctionGuaranteePeriod } from '@/lib/auctions/auctionDirectory';
import { formatDate, formatZAR } from '@/lib/formatters';

export interface AuctionListingCardProps {
  listing: AuctionListing;
  isUrgent: boolean;
  commissionPreviewZAR: number;
  isSavedToPipeline: boolean;
  onAnalyze: (listing: AuctionListing) => void;
  onSaveToPipeline: (listing: AuctionListing) => void;
}

export default function AuctionListingCard({
  listing,
  isUrgent,
  commissionPreviewZAR,
  isSavedToPipeline,
  onAnalyze,
  onSaveToPipeline,
}: AuctionListingCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const isReserveSet =
    listing.reserveStatus === 'Reserve Set' && listing.reservePriceZAR > 0;
  const isNoReserve = listing.reserveStatus === 'No Reserve';
  const isSheriff = listing.auctionChannel === 'Sheriff Auction';
  const hasExtent = listing.extentSqm > 0;
  const hasRegistrationFee = listing.registrationFeeZAR > 0;
  const hasKnownArrears = listing.knownArrearsZAR > 0;

  const formattedDate = formatDate(listing.auctionDate);
  const dateLabel = listing.auctionTime
    ? `${formattedDate}, ${listing.auctionTime}`
    : formattedDate;
  const commissionLabel = isSheriff
    ? 'Est. Rule 68 Comm.'
    : 'Est. Buyer Comm.';
  const extentLabel = `${listing.extentSqm.toLocaleString('en-ZA')} m²`;
  const guaranteeLabel = formatAuctionGuaranteePeriod(listing.guaranteeDays);

  return (
    <article
      data-testid="auction-listing-card"
      className="bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col justify-between min-w-0 overflow-hidden transition-shadow hover:shadow-sm"
    >
      <div className="p-4 sm:p-5 space-y-4">
        {/* Header: Address, Channel Badge & Auction Date Pill */}
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
              <Scale className="w-3 h-3 text-slate-500 shrink-0" />
              <span>{listing.auctionChannel}</span>
            </span>

            <span
              data-testid={isUrgent ? 'auction-date-urgent' : 'auction-date-pill'}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border tabular-nums ${
                isUrgent
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              <Calendar className="w-3 h-3 shrink-0" />
              <span>{dateLabel}</span>
            </span>
          </div>

          <div className="min-w-0">
            <h3 className="font-heading text-sm sm:text-base font-bold text-slate-900 leading-snug break-words">
              {listing.physicalAddress}
            </h3>
            <p className="text-xs text-slate-600 mt-1 flex items-center gap-1.5 min-w-0">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">
                {`${listing.citySuburb} · ${listing.province}`}
              </span>
            </p>
          </div>
        </div>

        {/* Pricing & Statutory Data Row (Factual Only — Zero Verdicts) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="min-w-0">
            <span className="block text-[10px] uppercase tracking-wider font-semibold text-slate-500">
              Court Reserve
            </span>
            {isReserveSet ? (
              <span className="mt-0.5 block font-bold text-slate-900 tabular-nums">
                {formatZAR(listing.reservePriceZAR)}
              </span>
            ) : (
              <span className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
                {isNoReserve ? 'NO RESERVE' : 'RESERVE UNDISCLOSED'}
              </span>
            )}
          </div>

          <div className="min-w-0">
            <span className="block text-[10px] uppercase tracking-wider font-semibold text-slate-500">
              {commissionLabel}
            </span>
            <span className="mt-0.5 block font-semibold text-slate-800 tabular-nums">
              {commissionPreviewZAR > 0
                ? formatZAR(commissionPreviewZAR)
                : 'On bid price'}
            </span>
          </div>

          <div className="min-w-0">
            <span className="block text-[10px] uppercase tracking-wider font-semibold text-slate-500">
              Reg. Fee
            </span>
            <span className="mt-0.5 block font-semibold text-slate-800 tabular-nums">
              {hasRegistrationFee
                ? formatZAR(listing.registrationFeeZAR)
                : 'Not specified'}
            </span>
          </div>

          <div className="min-w-0">
            <span className="block text-[10px] uppercase tracking-wider font-semibold text-slate-500">
              Extent
            </span>
            <span className="mt-0.5 block font-semibold text-slate-800 tabular-nums">
              {hasExtent ? extentLabel : '—'}
            </span>
          </div>
        </div>

        {/* Property Type & Sheriff District Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="font-medium text-slate-800 truncate">
              {listing.propertyType}
            </span>
          </div>
          <span className="text-[11px] font-semibold text-slate-600 truncate max-w-full">
            {listing.sheriffOrAuctioneer}
          </span>
        </div>

        {/* Expandable Details & Conditions Toggle */}
        <div>
          <button
            type="button"
            data-testid="toggle-auction-details"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-50/70 hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Details &amp; Conditions</span>
            </span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            )}
          </button>

          {isExpanded && (
            <div
              data-testid="auction-details-panel"
              className="mt-2.5 p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5 text-xs text-slate-700"
            >
              {listing.erfOrSchemeDesc && (
                <div>
                  <span className="font-semibold text-slate-900 block">
                    Erf / Title Deed
                  </span>
                  <span className="break-words">{listing.erfOrSchemeDesc}</span>
                </div>
              )}

              {listing.improvementsSummary && (
                <div>
                  <span className="font-semibold text-slate-900 block">
                    Improvements &amp; Notes
                  </span>
                  <span className="break-words">
                    {listing.improvementsSummary}
                  </span>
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

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/80">
                <div>
                  <span className="font-semibold text-slate-900 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                    <span>Guarantee Period</span>
                  </span>
                  <span className="tabular-nums">{guaranteeLabel}</span>
                </div>

                <div>
                  <span className="font-semibold text-slate-900 block">
                    Gazette Ref
                  </span>
                  <span className="tabular-nums">
                    {listing.gazettePubDate
                      ? `No. ${listing.gazetteNumber} (${formatDate(listing.gazettePubDate)})`
                      : `No. ${listing.gazetteNumber}`}
                  </span>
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

                {hasKnownArrears && (
                  <div>
                    <span className="font-semibold text-slate-900 block">
                      Known Arrears
                    </span>
                    <span className="tabular-nums text-amber-800 font-semibold">
                      {formatZAR(listing.knownArrearsZAR)}
                    </span>
                  </div>
                )}
              </div>

              {listing.attorneyContact && (
                <div className="pt-2 border-t border-slate-200/80">
                  <span className="font-semibold text-slate-900 flex items-center gap-1">
                    <Phone className="w-3 h-3 text-slate-500 shrink-0" />
                    <span>Plaintiff Attorney / Auctioneer Contact</span>
                  </span>
                  <span className="break-words">{listing.attorneyContact}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <button
          type="button"
          data-testid="analyze-auction-btn"
          onClick={() => onAnalyze(listing)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-semibold px-3.5 py-2.5 rounded-lg shadow-xs transition-colors cursor-pointer"
        >
          <span>Analyze in Calculator</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>

        {isSavedToPipeline ? (
          <button
            type="button"
            disabled
            data-testid="saved-in-pipeline-btn"
            className="inline-flex items-center justify-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold px-3.5 py-2.5 rounded-lg cursor-default"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Saved in Pipeline</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="save-to-pipeline-btn"
            onClick={() => onSaveToPipeline(listing)}
            className="inline-flex items-center justify-center gap-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold px-3.5 py-2.5 rounded-lg transition-colors cursor-pointer"
          >
            <Bookmark className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>Save to Pipeline</span>
          </button>
        )}
      </div>
    </article>
  );
}
