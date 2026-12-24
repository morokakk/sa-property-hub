'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Gavel,
  Layers,
  Loader2,
  RotateCcw,
  Search,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import {
  AnalyzerDraft,
  DealSource,
  DealStrategy,
  InvestorProfile,
  OpportunityDeal,
} from '@/types';
import {
  BatchDealParseResult,
  downloadBatchDealScoutTemplate,
  parseBatchDealFile,
} from '@/lib/import/batchDealImport';
import {
  BatchDealFilterState,
  BatchDealSortKey,
  BatchScoutStrategy,
  buildAnalyzerDraftPatchFromBatchRow,
  buildOpportunityFromBatchRow,
  filterAndSortBatchDeals,
  scoreBatchDeals,
  ScoredBatchDealRow,
  summarizeBatchDeals,
} from '@/lib/calculations/batchDealTriage';
import { formatDate, formatPercent, formatZAR } from '@/lib/formatters';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import { useBottomSheetDragToDismiss } from '@/hooks/useBottomSheetDragToDismiss';
import BottomSheetHandle from '@/components/common/BottomSheetHandle';
import { sanitizeSafeExternalUrl } from '@/lib/utils/urlSanitizer';
import { trackPrivacySafeEvent } from '@/lib/analytics/posthogClient';

export interface BatchDealScoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  investorProfile: InvestorProfile;
  liquidCapitalReserve: number;
  existingOpportunities: OpportunityDeal[];
  initialStrategy?: DealStrategy;
  onImportSelected: (deals: OpportunityDeal[]) => void;
  onAnalyzeDeal: (draftPatch: Partial<AnalyzerDraft>, dealTitle: string) => void;
}

const DEFAULT_FILTER_STATE: BatchDealFilterState = {
  searchQuery: '',
  channelFilter: 'all',
  onlyBuyBoxPass: false,
  onlyPositiveHeadroom: false,
  sortBy: 'buyBoxScore',
};

function resolveInitialScoutStrategy(strategy?: DealStrategy): BatchScoutStrategy {
  if (strategy === 'Flip' || strategy === 'BRRRR') return strategy;
  return 'Rental';
}

function getBuyBoxBadgeClass(meets: boolean, passedCount: number): string {
  if (meets) return 'bg-emerald-50 text-emerald-800 border-emerald-300';
  if (passedCount > 0) return 'bg-amber-50 text-amber-800 border-amber-300';
  return 'bg-rose-50 text-rose-800 border-rose-300';
}

function getHeadroomTextClass(value: number, isNoReserve: boolean): string {
  if (isNoReserve) return 'text-slate-700';
  return value >= 0 ? 'text-emerald-700' : 'text-rose-700';
}

export default function BatchDealScoutModal({
  isOpen,
  onClose,
  investorProfile,
  liquidCapitalReserve,
  existingOpportunities,
  initialStrategy,
  onImportSelected,
  onAnalyzeDeal,
}: BatchDealScoutModalProps) {
  const [parsedResult, setParsedResult] = useState<BatchDealParseResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);

  const resolvedInitStrategy = resolveInitialScoutStrategy(initialStrategy);
  const [strategy, setStrategy] = useState<BatchScoutStrategy>(resolvedInitStrategy);
  const [ltvPercent, setLtvPercent] = useState<0 | 80>(
    resolvedInitStrategy === 'Flip' ? 0 : 80
  );
  const [userOverrodeLtv, setUserOverrodeLtv] = useState(false);
  const [applyUnknownArrearsBuffer, setApplyUnknownArrearsBuffer] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [filterState, setFilterState] = useState<BatchDealFilterState>(DEFAULT_FILTER_STATE);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const backdropDismiss = useModalBackdropDismiss(onClose, isParsing);
  const { sheetStyle, dragHandleProps } = useBottomSheetDragToDismiss({
    onClose,
    disabled: isParsing,
  });

  const scoringProfile = useMemo(
    () => ({ ...investorProfile, liquidCapitalReserveZAR: liquidCapitalReserve }),
    [investorProfile, liquidCapitalReserve]
  );

  const scoredRows = useMemo(() => {
    if (!parsedResult || parsedResult.rows.length === 0) return [];
    return scoreBatchDeals(parsedResult.rows, {
      strategy,
      investorProfile: scoringProfile,
      applyUnknownArrearsBuffer,
      sheriffVatRegistered: true,
      defaultLtvPercent: ltvPercent,
      existingOpportunities,
    });
  }, [
    parsedResult,
    strategy,
    scoringProfile,
    applyUnknownArrearsBuffer,
    ltvPercent,
    existingOpportunities,
  ]);

  const summary = useMemo(
    () => summarizeBatchDeals(scoredRows, selectedIds),
    [scoredRows, selectedIds]
  );

  const visibleRows = useMemo(
    () => filterAndSortBatchDeals(scoredRows, filterState),
    [scoredRows, filterState]
  );

  if (!isOpen) return null;

  const hasLoadedRows = Boolean(parsedResult && parsedResult.rows.length > 0);
  const primaryReturnColumnLabel =
    strategy === 'Flip' ? 'Flip ROI' : 'Net Yield';

  const handleResetUpload = () => {
    setParsedResult(null);
    setFileName('');
    setParseError(null);
    setSelectedIds(new Set());
    setFilterState(DEFAULT_FILTER_STATE);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleStrategySelect = (nextStrategy: BatchScoutStrategy) => {
    setStrategy(nextStrategy);
    if (!userOverrodeLtv) {
      setLtvPercent(nextStrategy === 'Flip' ? 0 : 80);
    }
  };

  const handleLtvSelect = (nextLtv: 0 | 80) => {
    setLtvPercent(nextLtv);
    setUserOverrodeLtv(true);
  };

  const handleFileProcess = async (file: File) => {
    setParseError(null);
    setIsParsing(true);
    setFileName(file.name);
    try {
      const result = await parseBatchDealFile(file);
      if (result.rows.length === 0) {
        setParsedResult(null);
        setParseError(
          result.warnings[0] ||
            'No valid property rows found in this file. Please check the headers or download the template.'
        );
      } else {
        setParsedResult(result);
        setSelectedIds(new Set());
        setFilterState(DEFAULT_FILTER_STATE);
        const initialScored = scoreBatchDeals(result.rows, {
          strategy,
          investorProfile: scoringProfile,
          applyUnknownArrearsBuffer,
          sheriffVatRegistered: true,
          defaultLtvPercent: ltvPercent,
          existingOpportunities,
        });
        const initialSummary = summarizeBatchDeals(initialScored, new Set());
        trackPrivacySafeEvent('batch_scout_parsed', {
          totalRows: initialSummary.totalCount,
          buyBoxWinnerCount: initialSummary.buyBoxWinnerCount,
          hasDistressedRows: initialSummary.hasDistressedRows,
          strategy,
        });
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not read the spreadsheet. Upload a valid .xlsx or .csv file.';
      setParsedResult(null);
      setParseError(message);
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleFileProcess(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFileProcess(file);
    }
  };

  const handleDownloadTemplate = async () => {
    setIsDownloadingTemplate(true);
    try {
      await downloadBatchDealScoutTemplate();
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const toggleRowSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectWinners = () => {
    setSelectedIds(new Set(summary.selectableWinnerIds));
  };

  const handleSelectAllVisible = () => {
    const next = new Set(selectedIds);
    for (const row of visibleRows) {
      next.add(row.input.id);
    }
    setSelectedIds(next);
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleImportClick = () => {
    const toImport = scoredRows
      .filter((row) => selectedIds.has(row.input.id))
      .map((row) =>
        buildOpportunityFromBatchRow(row, {
          strategy,
          sheriffVatRegistered: true,
        })
      );
    if (toImport.length === 0) return;
    trackPrivacySafeEvent('batch_scout_promoted', {
      importedCount: toImport.length,
      totalRowsInBatch: summary.totalCount,
      usedArrearsBuffer: summary.hasDistressedRows && applyUnknownArrearsBuffer,
      strategy,
    });
    onImportSelected(toImport);
  };

  const handleAnalyzeClick = (row: ScoredBatchDealRow) => {
    trackPrivacySafeEvent('batch_scout_single_analyzed', {
      channel: row.input.source,
      meetsBuyBox: Boolean(row.buyBox.meetsBuyBox),
    });
    const patch = buildAnalyzerDraftPatchFromBatchRow(row, {
      strategy,
      sheriffVatRegistered: true,
    });
    onAnalyzeDeal(patch, row.input.title);
  };

  return (
    <div
      {...backdropDismiss}
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-2xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-deal-scout-title"
    >
      <div
        style={sheetStyle}
        className="w-full sm:max-w-6xl max-h-[92vh] sm:max-h-[90vh] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
      >
        <BottomSheetHandle {...dragHandleProps} />

        {/* Sticky Modal Header */}
        <div
          {...dragHandleProps}
          className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-white shrink-0"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-slate-100 text-slate-700 shrink-0 mt-0.5">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="batch-deal-scout-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                Batch Deal Scout &amp; Triage
              </h3>
              <p className="text-[11px] text-slate-500">
                {hasLoadedRows
                  ? `${fileName}${parsedResult?.detectedSheetName ? ` • Sheet: ${parsedResult.detectedSheetName}` : ''} • ${summary.totalCount} lots scored against your Buy Box`
                  : 'Upload any .xlsx or .csv batch across Sheriff Auctions, High-Street Auctions, Repos, iGrow, or Private Agents'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isParsing}
            data-no-drag
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Close Batch Deal Scout"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {!hasLoadedRows ? (
          <div className="p-5 sm:p-8 overflow-y-auto flex-1 space-y-5 bg-slate-50/50">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv"
              className="hidden"
              onChange={handleFileInputChange}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-xl border-2 border-dashed p-8 sm:p-12 text-center transition-colors cursor-pointer ${
                isDraggingFile
                  ? 'border-emerald-500 bg-emerald-50/60'
                  : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/80'
              }`}
            >
              <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mb-3">
                {isParsing ? (
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                ) : (
                  <Upload className="w-6 h-6" />
                )}
              </div>
              <p className="text-sm font-bold text-slate-900">
                {isParsing
                  ? 'Parsing spreadsheet & auto-detecting headers...'
                  : 'Drop your .xlsx or .csv batch here, or click to browse'}
              </p>
              <p className="text-xs text-slate-500 mt-1.5 max-w-lg mx-auto">
                Supports Moremela&apos;s 14-column template as well as third-party Sheriff, Auction, and Agent sheets with grouped title rows or extra calculated columns.
              </p>
              <div className="mt-4 inline-flex items-center gap-2 text-[11px] font-semibold text-slate-600 bg-slate-100 px-3 py-1 rounded-full border border-slate-200">
                <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
                <span>Ephemeral preview — nothing is saved to your Pipeline until imported</span>
              </div>
            </div>

            {parseError && (
              <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{parseError}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-white border border-slate-200">
              <div className="space-y-0.5">
                <h4 className="text-xs font-bold text-slate-900">
                  Need a clean starting sheet?
                </h4>
                <p className="text-[11px] text-slate-500">
                  Download the official 14-column input-only template pre-loaded with 3 sample SA deals (Sheriff Auction, Private Agent, iGrow Rentals).
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                disabled={isDownloadingTemplate}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-2xs transition-colors cursor-pointer shrink-0 disabled:opacity-60"
              >
                {isDownloadingTemplate ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-emerald-600" />
                )}
                <span>Download Moremela Batch Template (.xlsx)</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Top Control Strip */}
            <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Strategy Lens */}
                  <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
                    {(['Rental', 'Flip', 'BRRRR'] as BatchScoutStrategy[]).map((lens) => (
                      <button
                        key={lens}
                        type="button"
                        onClick={() => handleStrategySelect(lens)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                          strategy === lens
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {lens}
                      </button>
                    ))}
                  </div>

                  {/* Financing LTV Toggle */}
                  <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => handleLtvSelect(0)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                        ltvPercent === 0
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Cash (0%)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLtvSelect(80)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                        ltvPercent === 80
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      80% Bond
                    </button>
                  </div>

                  {/* Contextual 10% Unknown Arrears Buffer Toggle (Auction / Distressed only) */}
                  {summary.hasDistressedRows && (
                    <button
                      type="button"
                      data-testid="batch-arrears-buffer-toggle"
                      aria-pressed={applyUnknownArrearsBuffer}
                      onClick={() => setApplyUnknownArrearsBuffer((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        applyUnknownArrearsBuffer
                          ? 'bg-amber-50 text-amber-800 border-amber-300'
                          : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      <span>10% OMV Arrears Buffer (Unknowns)</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleResetUpload}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Upload Different File</span>
                </button>
              </div>

              {/* Filter & Sort Row */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
                  <input
                    type="text"
                    value={filterState.searchQuery}
                    onChange={(e) =>
                      setFilterState((prev) => ({ ...prev, searchQuery: e.target.value }))
                    }
                    placeholder="Filter address, suburb, sheriff..."
                    className="w-full text-[11px] pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 focus:ring-1 focus:ring-slate-400"
                  />
                </div>

                {summary.availableChannels.length > 1 && (
                  <select
                    value={filterState.channelFilter}
                    onChange={(e) =>
                      setFilterState((prev) => ({
                        ...prev,
                        channelFilter: e.target.value as 'all' | DealSource,
                      }))
                    }
                    aria-label="Filter by deal channel"
                    className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700"
                  >
                    <option value="all">All Channels</option>
                    {summary.availableChannels.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setFilterState((prev) => ({
                      ...prev,
                      onlyBuyBoxPass: !prev.onlyBuyBoxPass,
                    }))
                  }
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    filterState.onlyBuyBoxPass
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Buy Box Pass Only
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setFilterState((prev) => ({
                      ...prev,
                      onlyPositiveHeadroom: !prev.onlyPositiveHeadroom,
                    }))
                  }
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    filterState.onlyPositiveHeadroom
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Positive MAO Headroom
                </button>

                <select
                  value={filterState.sortBy}
                  onChange={(e) =>
                    setFilterState((prev) => ({
                      ...prev,
                      sortBy: e.target.value as BatchDealSortKey,
                    }))
                  }
                  aria-label="Sort batch deals"
                  className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 ml-auto"
                >
                  <option value="buyBoxScore">Sort: Buy Box Score</option>
                  <option value="maoHeadroom">Sort: MAO Headroom</option>
                  <option value="priceToOmv">Sort: Price / OMV %</option>
                  <option value="auctionDate">Sort: Auction Date</option>
                  <option value="primaryReturn">Sort: {primaryReturnColumnLabel}</option>
                </select>
              </div>

              {parsedResult && parsedResult.warnings.length > 0 && (
                <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {parsedResult.skippedCount > 0
                      ? `${parsedResult.skippedCount} row(s) skipped: ${parsedResult.warnings[0]}`
                      : parsedResult.warnings[0]}
                  </span>
                </div>
              )}
            </div>

            {/* Scrollable Results Area */}
            <div className="flex-1 overflow-y-auto bg-white">
              {visibleRows.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  No deals match the active filters.
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                        <tr>
                          <th className="py-2.5 px-3 w-9"></th>
                          <th className="py-2.5 px-3">Property / Suburb &amp; Channel</th>
                          <th className="py-2.5 px-3 text-right">Asking / Reserve</th>
                          <th className="py-2.5 px-3 text-right">OMV</th>
                          <th className="py-2.5 px-3 text-right">MAO &amp; Headroom</th>
                          <th className="py-2.5 px-3 text-right">All-In @ Price</th>
                          <th className="py-2.5 px-3 text-right">{primaryReturnColumnLabel}</th>
                          <th className="py-2.5 px-3 text-center">Buy Box</th>
                          <th className="py-2.5 px-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {visibleRows.map((row) => {
                          const isSelected = selectedIds.has(row.input.id);
                          const safeUrl = sanitizeSafeExternalUrl(row.input.listingUrl);
                          return (
                            <tr
                              key={row.input.id}
                              className={`transition-colors ${
                                isSelected ? 'bg-emerald-50/40' : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="py-2.5 px-3 align-top">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleRowSelection(row.input.id)}
                                  aria-label={`Select ${row.input.title}`}
                                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 mt-0.5 cursor-pointer"
                                />
                              </td>
                              <td className="py-2.5 px-3 align-top max-w-[260px]">
                                <div className="flex items-start gap-1.5 flex-wrap">
                                  <span className="font-bold text-slate-900 leading-snug">
                                    {row.input.title}
                                  </span>
                                  {safeUrl && (
                                    <a
                                      href={safeUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-slate-400 hover:text-slate-700 mt-0.5"
                                      title="Open listing link"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                                  <span>{row.matchedNodeName || row.input.suburbCity}</span>
                                  <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold">
                                    {row.input.source}
                                  </span>
                                  {row.isAlreadyInPipeline && (
                                    <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-300 text-[10px] font-bold">
                                      In Pipeline
                                    </span>
                                  )}
                                </div>
                                {(row.input.sheriffOffice || row.input.auctionDate) && (
                                  <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                                    <Gavel className="w-2.5 h-2.5 shrink-0 text-slate-400" />
                                    <span>
                                      {row.input.sheriffOffice || 'Auction'}
                                      {row.input.auctionDate
                                        ? ` • ${formatDate(row.input.auctionDate)}`
                                        : ''}
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                                <div className="font-bold text-slate-900">
                                  {formatZAR(row.evalPriceZAR)}
                                </div>
                                <div className="mt-0.5">
                                  {row.effectiveIsNoReserve ? (
                                    <span className="inline-flex px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold">
                                      NO RESERVE
                                    </span>
                                  ) : row.priceToOmvPercent !== null ? (
                                    <span className="text-[10px] font-semibold text-slate-500">
                                      {formatPercent(row.priceToOmvPercent)} of OMV
                                    </span>
                                  ) : null}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                                <div className="font-semibold text-slate-800">
                                  {formatZAR(row.input.openMarketValueZAR)}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  Rent: {formatZAR(row.monthlyRentZAR)}
                                  {row.rentIsNodeEstimate ? ' (est)' : ''}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                                <div className="font-semibold text-slate-800">
                                  {formatZAR(row.maoZAR)}
                                </div>
                                <div
                                  className={`text-[10px] font-bold ${getHeadroomTextClass(
                                    row.maoHeadroomZAR,
                                    row.effectiveIsNoReserve
                                  )}`}
                                >
                                  {row.effectiveIsNoReserve
                                    ? 'No Reserve'
                                    : `${row.maoHeadroomZAR >= 0 ? '+' : ''}${formatZAR(row.maoHeadroomZAR)}`}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                                <div className="font-bold text-slate-900">
                                  {formatZAR(row.totalAllInAtPriceZAR)}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {row.isVatInclusiveDeveloperSale
                                    ? 'R 0 Duty (VAT Incl.)'
                                    : row.arrearsSource === 'assumed_10pct'
                                    ? '10% Est. Arrears'
                                    : row.arrearsSource === 'known'
                                    ? 'Known Arrears'
                                    : 'Std Duty'}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                                <span className="font-bold text-slate-900">
                                  {formatPercent(row.primaryReturnPercent)}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 align-top text-center whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${getBuyBoxBadgeClass(
                                    row.buyBox.meetsBuyBox,
                                    row.buyBox.passedCount
                                  )}`}
                                >
                                  {row.buyBox.meetsBuyBox && (
                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  )}
                                  <span>
                                    {row.buyBox.passedCount}/{row.buyBox.totalCount}
                                  </span>
                                </span>
                              </td>
                              <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleAnalyzeClick(row)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 transition-colors cursor-pointer"
                                >
                                  <span>Analyze</span>
                                  <ArrowUpRight className="w-3 h-3" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Stacked Cards (390px-safe) */}
                  <div className="md:hidden divide-y divide-slate-200">
                    {visibleRows.map((row) => {
                      const isSelected = selectedIds.has(row.input.id);
                      return (
                        <div
                          key={row.input.id}
                          className={`p-3.5 space-y-2.5 tabular-nums ${
                            isSelected ? 'bg-emerald-50/40' : 'bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <label className="flex items-start gap-2.5 min-w-0 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleRowSelection(row.input.id)}
                                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 mt-1 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 leading-snug">
                                  {row.input.title}
                                </div>
                                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1 mt-0.5">
                                  <span>{row.matchedNodeName || row.input.suburbCity}</span>
                                  <span>•</span>
                                  <span>{row.input.source}</span>
                                </div>
                              </div>
                            </label>

                            <span
                              className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${getBuyBoxBadgeClass(
                                row.buyBox.meetsBuyBox,
                                row.buyBox.passedCount
                              )}`}
                            >
                              {row.buyBox.passedCount}/{row.buyBox.totalCount}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                            <div>
                              <span className="text-[10px] text-slate-500 block">
                                Asking / Reserve
                              </span>
                              <span className="font-bold text-slate-900">
                                {formatZAR(row.evalPriceZAR)}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-500 block">
                                MAO Headroom
                              </span>
                              <span
                                className={`font-bold ${getHeadroomTextClass(
                                  row.maoHeadroomZAR,
                                  row.effectiveIsNoReserve
                                )}`}
                              >
                                {row.effectiveIsNoReserve
                                  ? 'No Reserve'
                                  : `${row.maoHeadroomZAR >= 0 ? '+' : ''}${formatZAR(row.maoHeadroomZAR)}`}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-500 block">
                                All-In @ Price
                              </span>
                              <span className="font-semibold text-slate-800">
                                {formatZAR(row.totalAllInAtPriceZAR)}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-500 block">
                                {primaryReturnColumnLabel}
                              </span>
                              <span className="font-bold text-slate-900">
                                {formatPercent(row.primaryReturnPercent)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                              {row.isAlreadyInPipeline && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-300 font-bold">
                                  In Pipeline
                                </span>
                              )}
                              {row.effectiveIsNoReserve && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-bold">
                                  NO RESERVE
                                </span>
                              )}
                              {row.arrearsSource === 'assumed_10pct' && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                                  10% Est. Arrears
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => handleAnalyzeClick(row)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 cursor-pointer shrink-0"
                            >
                              <span>Analyze</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="px-4 sm:px-6 py-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={handleSelectWinners}
                    disabled={summary.selectableWinnerIds.length === 0}
                    className="text-emerald-700 hover:text-emerald-900 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
                  >
                    Select Buy-Box Winners ({summary.selectableWinnerIds.length})
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectAllVisible}
                    className="text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    Select All Visible
                  </button>
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    disabled={summary.selectedCount === 0}
                    className="text-slate-500 hover:text-slate-800 disabled:text-slate-300 cursor-pointer disabled:cursor-not-allowed"
                  >
                    Clear
                  </button>
                </div>
                <span className="text-[10px] text-slate-500">
                  {summary.selectedCount} of {summary.totalCount} selected • Ephemeral preview — nothing saved until imported
                </span>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleImportClick}
                  disabled={summary.selectedCount === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Import {summary.selectedCount} Selected to Pipeline</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
