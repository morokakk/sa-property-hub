'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Gavel,
  Search,
  Lock,
  Filter,
  RotateCcw,
  CheckCircle2,
  Scale,
  Calculator,
  AlertCircle,
  Loader2,
  Calendar,
  LayoutGrid,
  List,
} from 'lucide-react';
import TopHeader from '@/components/navigation/TopHeader';
import AuctionListingCard from '@/components/auctions/AuctionListingCard';
import AuctionListingLedger from '@/components/auctions/AuctionListingLedger';
import { supabase } from '@/lib/supabaseClient';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { AuctionChannel, AuctionListing, AuctionReserveStatus } from '@/types';
import {
  AuctionDirectoryFilters,
  AuctionDirectorySort,
  DEFAULT_AUCTION_FILTERS,
  buildAnalyzerDraftFromAuctionListing,
  buildScreeningOpportunityFromAuctionListing,
  computeListingCommissionPreviewZAR,
  filterAndSortAuctionListings,
  isAuctionListingInPipeline,
  isAuctionWithinDays,
  summarizeAuctionDirectory,
} from '@/lib/auctions/auctionDirectory';
import { mapDbRowToAuctionListing } from '@/lib/auctions/auctionListingMapper';
import { formatDate } from '@/lib/formatters';
import { trackPrivacySafeEvent } from '@/lib/analytics/posthogClient';

function parseOptionalNumberInput(raw: string): number | null {
  const cleaned = raw.replace(/[\s,]/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export default function AuctionsPage() {
  const router = useRouter();
  const opportunities = usePortfolioStore((state) => state.opportunities);
  const addOpportunity = usePortfolioStore((state) => state.addOpportunity);
  const updateAnalyzerDraft = usePortfolioStore((state) => state.updateAnalyzerDraft);
  const defaultPrimeRate = usePortfolioStore(
    (state) => state.investorProfile.defaultPrimeRatePercent ?? 10.75
  );

  const [authLoading, setAuthLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [upcomingTeaserCount, setUpcomingTeaserCount] = useState<number | null>(null);

  const [listings, setListings] = useState<AuctionListing[]>([]);
  const [listingsLoading, setListingsLoading] = useState(false);
  const [listingsError, setListingsError] = useState<string | null>(null);

  const [filters, setFilters] = useState<AuctionDirectoryFilters>(DEFAULT_AUCTION_FILTERS);
  const [viewMode, setViewMode] = useState<'cards' | 'ledger'>('cards');
  const [minPriceText, setMinPriceText] = useState('');
  const [maxPriceText, setMaxPriceText] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const gateViewedTrackedRef = useRef(false);

  // Track Supabase Auth session
  useEffect(() => {
    let active = true;

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!active) return;
      setUserId(user?.id ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUserId(session?.user?.id ?? null);
      setAuthLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Load live upcoming count teaser for signed-out visitors via SECURITY DEFINER RPC
  useEffect(() => {
    if (authLoading || userId) return;
    let active = true;
    supabase.rpc('get_upcoming_auction_count').then(({ data, error }) => {
      if (!active) return;
      if (!error && typeof data === 'number') {
        setUpcomingTeaserCount(data);
      } else {
        setUpcomingTeaserCount(0);
      }
    });
    return () => {
      active = false;
    };
  }, [authLoading, userId]);

  // Fire auction_gate_viewed once per mount when signed-out visitor views locked preview
  useEffect(() => {
    if (authLoading || userId || upcomingTeaserCount === null || gateViewedTrackedRef.current) {
      return;
    }
    gateViewedTrackedRef.current = true;
    trackPrivacySafeEvent('auction_gate_viewed', {
      isAuthenticated: false,
      upcomingListingCount: upcomingTeaserCount,
    });
  }, [authLoading, userId, upcomingTeaserCount]);

  // Fetch published/verified auction listings when signed in
  useEffect(() => {
    if (authLoading || !userId) return;
    let active = true;
    setListingsLoading(true);
    setListingsError(null);

    supabase
      .from('auction_listings')
      .select('*')
      .order('auction_date', { ascending: true })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setListingsError(error.message || 'Could not load SA auction listings.');
          setListings([]);
        } else {
          setListings((data ?? []).map(mapDbRowToAuctionListing));
        }
        setListingsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authLoading, userId]);

  const summary = useMemo(() => summarizeAuctionDirectory(listings), [listings]);

  const filteredListings = useMemo(
    () => filterAndSortAuctionListings(listings, filters),
    [listings, filters]
  );

  const enrichedCards = useMemo(
    () =>
      filteredListings.map((listing) => ({
        listing,
        isUrgent: isAuctionWithinDays(listing.auctionDate, 7),
        commissionPreviewZAR: computeListingCommissionPreviewZAR(listing),
        isSavedToPipeline: isAuctionListingInPipeline(listing, opportunities),
      })),
    [filteredListings, opportunities]
  );

  const latestGazetteLabel = summary.latestGazetteNumber
    ? `No. ${summary.latestGazetteNumber}`
    : '—';
  const latestGazetteDateLabel = summary.latestGazettePubDate
    ? formatDate(summary.latestGazettePubDate)
    : 'Awaiting sync';

  const handleAnalyze = (listing: AuctionListing) => {
    trackPrivacySafeEvent('auction_listing_analyzed', {
      channel: listing.auctionChannel,
      reserveStatus: listing.reserveStatus,
    });
    const draftPatch = buildAnalyzerDraftFromAuctionListing(listing);
    updateAnalyzerDraft(draftPatch);
    router.push('/analyzer');
  };

  const handleSaveToPipeline = (listing: AuctionListing) => {
    if (isAuctionListingInPipeline(listing, opportunities)) return;
    trackPrivacySafeEvent('auction_listing_saved', {
      channel: listing.auctionChannel,
      reserveStatus: listing.reserveStatus,
    });
    const opportunity = buildScreeningOpportunityFromAuctionListing(
      listing,
      defaultPrimeRate
    );
    addOpportunity(opportunity);
    setToastMessage(`Saved "${opportunity.title}" to Pipeline (Screening).`);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleResetFilters = () => {
    setFilters(DEFAULT_AUCTION_FILTERS);
    setMinPriceText('');
    setMaxPriceText('');
  };

  const hasActiveFilters =
    filters.query.trim().length > 0 ||
    filters.province !== 'All' ||
    filters.sheriff !== 'All' ||
    filters.channel !== 'All' ||
    filters.propertyType !== 'All' ||
    filters.reserveStatus !== 'All' ||
    filters.minPriceZAR !== null ||
    filters.maxPriceZAR !== null ||
    !filters.hideExpired ||
    filters.sortBy !== 'auctionDateAsc';

  const teaserCountLabel =
    upcomingTeaserCount === null
      ? 'Live Feed'
      : upcomingTeaserCount === 1
      ? '1 Upcoming Auction'
      : `${upcomingTeaserCount} Upcoming Auctions`;

  const matchingCountLabel =
    enrichedCards.length === 1 ? '1 lot' : `${enrichedCards.length} lots`;

  return (
    <div className="flex-1 flex flex-col min-w-0">
      <TopHeader
        title="SA Auctions Directory"
        subtitle="Weekly South African Sheriff Sales in Execution & Public Auctions (GPW Legal B)"
      />

      <main className="flex-1 p-4 sm:p-6 space-y-5 max-w-7xl w-full mx-auto min-w-0">
        {authLoading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 flex items-center justify-center gap-2.5 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
            <span>Checking session...</span>
          </div>
        ) : !userId ? (
          /* Signed-Out Value-Add Gate */
          <section
            data-testid="auctions-locked-gate"
            className="space-y-5"
          >
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold">
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                    <span>Signed-In Investor Feature</span>
                  </div>
                  <h2 className="font-heading text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                    Weekly SA Sheriff &amp; Public Auctions Directory
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Browse verified Government Gazette (GPW Legal B) Sales in Execution and insolvent estate auctions, filter by Sheriff district and reserve status, and send any lot directly into the Opportunity Analyzer with statutory Rule 68 commission pre-loaded.
                  </p>
                </div>

                <div
                  data-testid="auctions-teaser-count"
                  className="bg-slate-900 text-white rounded-xl px-4 py-3 shrink-0 flex flex-col items-start sm:items-end justify-center tabular-nums"
                >
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                    Upcoming Gazette Feed
                  </span>
                  <span className="text-lg font-bold text-emerald-400 mt-0.5">
                    {teaserCountLabel}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5">
                  <Scale className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-slate-900 block">
                      Weekly GPW Legal B Feed
                    </span>
                    <span className="text-slate-600">
                      Deduplicated Sheriff Sales in Execution and High-Street estate auctions.
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5">
                  <Filter className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-slate-900 block">
                      Filter by Sheriff &amp; Reserve
                    </span>
                    <span className="text-slate-600">
                      Narrow lots by Province, Sheriff office, Property Type, and Reserve ZAR.
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5">
                  <Calculator className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-slate-900 block">
                      1-Click Rule 68 Handoff
                    </span>
                    <span className="text-slate-600">
                      Pre-fill the Opportunity Analyzer with reserve, commission, deed, and attorney notes.
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/settings?action=unlock_auctions&returnTo=auctions"
                  data-testid="unlock-auctions-cta"
                  onClick={() =>
                    trackPrivacySafeEvent('auction_gate_cta_clicked', {
                      target: 'sign_in_unlock',
                    })
                  }
                  className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold px-5 py-2.5 rounded-lg shadow-xs transition-colors"
                >
                  <Gavel className="w-4 h-4 shrink-0" />
                  <span>Sign In to View Live Auctions</span>
                </Link>
              </div>
            </div>

            {/* Anonymized / Redacted Preview Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div
                aria-hidden="true"
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 select-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                    Sheriff Auction
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-50 text-slate-500 border border-slate-200">
                    <Calendar className="w-3 h-3" />
                    <span className="blur-[3px]">2027-02-15, 09:00</span>
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="h-4 w-3/4 bg-slate-200 rounded blur-[2px]" />
                  <div className="h-3 w-1/2 bg-slate-100 rounded blur-[2px]" />
                </div>
                <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">
                      Court Reserve
                    </span>
                    <span className="font-bold text-slate-800 blur-[4px] tabular-nums">
                      R 650,000
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">
                      Extent
                    </span>
                    <span className="font-semibold text-slate-700 blur-[4px] tabular-nums">
                      459 m²
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">
                      Sheriff District
                    </span>
                    <span className="font-semibold text-slate-700 blur-[4px]">
                      Gauteng District
                    </span>
                  </div>
                </div>
              </div>

              <div
                aria-hidden="true"
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 select-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                    High-Street Auction
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                    <Calendar className="w-3 h-3" />
                    <span className="blur-[3px]">2026-12-28, 11:00</span>
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="h-4 w-2/3 bg-slate-200 rounded blur-[2px]" />
                  <div className="h-3 w-2/5 bg-slate-100 rounded blur-[2px]" />
                </div>
                <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">
                      Court Reserve
                    </span>
                    <span className="font-bold text-slate-700 blur-[4px]">
                      Undisclosed
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">
                      Guarantee
                    </span>
                    <span className="font-semibold text-slate-700 blur-[4px] tabular-nums">
                      30 days
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">
                      Province
                    </span>
                    <span className="font-semibold text-slate-700 blur-[4px]">
                      Western Cape
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        ) : (
          /* Signed-In Live Directory */
          <div className="space-y-5 min-w-0">
            {/* Summary Strip */}
            <section
              data-testid="auctions-summary-strip"
              className="grid grid-cols-2 lg:grid-cols-4 gap-3"
            >
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 block">
                  Upcoming Auctions
                </span>
                <span className="text-xl font-bold text-slate-900 tabular-nums mt-1 block">
                  {summary.totalUpcoming}
                </span>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 block">
                  Sheriff / Houses
                </span>
                <span className="text-xl font-bold text-slate-900 tabular-nums mt-1 block">
                  {summary.sheriffCount}
                </span>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 block">
                  No-Reserve Lots
                </span>
                <span className="text-xl font-bold text-slate-900 tabular-nums mt-1 block">
                  {summary.noReserveCount}
                </span>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 block">
                  Latest Gazette
                </span>
                <span className="text-base sm:text-lg font-bold text-slate-900 tabular-nums mt-1 block">
                  {latestGazetteLabel}
                </span>
                <span className="text-[11px] text-slate-500 block truncate">
                  {latestGazetteDateLabel}
                </span>
              </div>
            </section>

            {/* Filter Bar */}
            <section
              data-testid="auctions-filter-bar"
              className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    data-testid="auctions-search-input"
                    value={filters.query}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, query: e.target.value }))
                    }
                    placeholder="Search suburb, address, sheriff, case no..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-900 bg-white focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                  {hasActiveFilters && (
                    <button
                      type="button"
                      data-testid="auctions-reset-filters-btn"
                      onClick={handleResetFilters}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Filters</span>
                    </button>
                  )}

                  <span
                    data-testid="auctions-count-badge"
                    className="text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1.5 rounded-lg whitespace-nowrap tabular-nums"
                  >
                    {matchingCountLabel}
                  </span>

                  <div
                    role="group"
                    aria-label="Auctions view mode"
                    className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 shrink-0"
                  >
                    <button
                      type="button"
                      data-testid="auctions-view-cards"
                      aria-pressed={viewMode === 'cards'}
                      onClick={() => setViewMode('cards')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        viewMode === 'cards'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>Cards</span>
                    </button>
                    <button
                      type="button"
                      data-testid="auctions-view-ledger"
                      aria-pressed={viewMode === 'ledger'}
                      onClick={() => setViewMode('ledger')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        viewMode === 'ledger'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                      <span>Ledger</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 text-xs">
                <select
                  aria-label="Province"
                  value={filters.province}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, province: e.target.value }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium"
                >
                  <option value="All">All Provinces</option>
                  {summary.provinces.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sheriff / Auctioneer"
                  value={filters.sheriff}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, sheriff: e.target.value }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium"
                >
                  <option value="All">All Sheriffs / Houses</option>
                  {summary.sheriffs.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Channel"
                  value={filters.channel}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      channel: e.target.value as 'All' | AuctionChannel,
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium"
                >
                  <option value="All">All Channels</option>
                  <option value="Sheriff Auction">Sheriff Auction</option>
                  <option value="High-Street Auction">High-Street Auction</option>
                </select>

                <select
                  aria-label="Property Type"
                  value={filters.propertyType}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, propertyType: e.target.value }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium"
                >
                  <option value="All">All Property Types</option>
                  {summary.propertyTypes.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Reserve Status"
                  value={filters.reserveStatus}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      reserveStatus: e.target.value as 'All' | AuctionReserveStatus,
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium"
                >
                  <option value="All">All Reserve Types</option>
                  <option value="Reserve Set">Reserve Set</option>
                  <option value="No Reserve">No Reserve</option>
                  <option value="Undisclosed">Undisclosed</option>
                </select>

                <select
                  aria-label="Sort Auctions"
                  value={filters.sortBy}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      sortBy: e.target.value as AuctionDirectorySort,
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium"
                >
                  <option value="auctionDateAsc">Soonest First</option>
                  <option value="reserveAsc">Reserve: Low to High</option>
                  <option value="reserveDesc">Reserve: High to Low</option>
                  <option value="newestGazette">Newest Gazette</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    aria-label="Min Reserve Price ZAR"
                    value={minPriceText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMinPriceText(val);
                      setFilters((prev) => ({
                        ...prev,
                        minPriceZAR: parseOptionalNumberInput(val),
                      }));
                    }}
                    placeholder="Min Reserve (ZAR)"
                    className="w-36 sm:w-40 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 tabular-nums"
                  />
                  <span className="text-slate-400">to</span>
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    aria-label="Max Reserve Price ZAR"
                    value={maxPriceText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMaxPriceText(val);
                      setFilters((prev) => ({
                        ...prev,
                        maxPriceZAR: parseOptionalNumberInput(val),
                      }));
                    }}
                    placeholder="Max Reserve (ZAR)"
                    className="w-36 sm:w-40 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 tabular-nums"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-slate-700 font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={!filters.hideExpired}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        hideExpired: !e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span>Include Past Auctions</span>
                </label>
              </div>
            </section>

            {/* Results Area */}
            {listingsError && (
              <div
                role="alert"
                className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl p-4 text-xs flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Failed to load auctions</span>
                  <span>{listingsError}</span>
                </div>
              </div>
            )}

            {listingsLoading ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 flex items-center justify-center gap-2.5 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                <span>Loading SA auctions directory...</span>
              </div>
            ) : enrichedCards.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                <Gavel className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-900">
                    No matching auction lots
                  </h3>
                  <p className="text-xs text-slate-500">
                    Adjust your filters or search query to see other upcoming South African auctions.
                  </p>
                </div>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Filters</span>
                  </button>
                )}
              </div>
            ) : viewMode === 'ledger' ? (
              <AuctionListingLedger
                entries={enrichedCards}
                onAnalyze={handleAnalyze}
                onSaveToPipeline={handleSaveToPipeline}
              />
            ) : (
              <section
                data-testid="auctions-cards-grid"
                className="grid grid-cols-1 lg:grid-cols-2 gap-4"
              >
                {enrichedCards.map((entry) => (
                  <AuctionListingCard
                    key={entry.listing.id}
                    listing={entry.listing}
                    isUrgent={entry.isUrgent}
                    commissionPreviewZAR={entry.commissionPreviewZAR}
                    isSavedToPipeline={entry.isSavedToPipeline}
                    onAnalyze={handleAnalyze}
                    onSaveToPipeline={handleSaveToPipeline}
                  />
                ))}
              </section>
            )}
          </div>
        )}
      </main>

      {toastMessage && (
        <div
          role="status"
          data-testid="auctions-toast"
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 bg-slate-900 text-white text-xs px-4 py-2.5 rounded-lg shadow-xl border border-slate-700 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
