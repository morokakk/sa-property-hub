'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  ALL_INVESTMENT_NODES,
  INVESTMENT_REGION_GROUPS,
  findInvestmentNode,
  getEffectiveNodeBenchmarks,
  InvestmentNode,
  EffectiveNodeBenchmarks,
} from '@/lib/constants/investmentNodes';
import { CustomNodeBenchmarkOverride, SouthAfricanProvince } from '@/types';
import { escapeCSV } from '@/lib/export/csvExport';
import ConfirmActionModal from '@/components/common/ConfirmActionModal';
import {
  Sliders,
  RotateCcw,
  Download,
  Upload,
  Search,
  CheckCircle2,
  AlertTriangle,
  Info,
  ChevronDown,
  ChevronUp,
  MapPin,
  FileSpreadsheet,
  FileCode,
  ShieldCheck,
  Pencil,
} from 'lucide-react';

const SA_PROVINCES: (SouthAfricanProvince | 'All')[] = [
  'All',
  'Gauteng',
  'Western Cape',
  'KwaZulu-Natal',
  'Eastern Cape',
  'Free State',
  'Limpopo',
  'Mpumalanga',
  'North West',
  'Northern Cape',
];

const VALID_NODE_IDS = new Set(ALL_INVESTMENT_NODES.map((n) => n.id));

export type NodeBenchmarkTelemetryField =
  | 'gross_yield'
  | 'vacancy'
  | 'capital_growth'
  | 'sqm_band'
  | 'municipal_rates';

export interface NodeBenchmarkOverrideSignal {
  nodeId: string;
  field: NodeBenchmarkTelemetryField;
  direction: 'higher' | 'lower' | 'changed';
}

function getOverrideAnnualRatesCents(
  ov: CustomNodeBenchmarkOverride | undefined,
  baselineCents: number
): number {
  if (!ov) return baselineCents;
  if (typeof ov.centsInRandAnnual === 'number' && Number.isFinite(ov.centsInRandAnnual)) {
    return ov.centsInRandAnnual;
  }
  if (
    typeof ov.typicalMonthlyRatesPercentOfVal === 'number' &&
    Number.isFinite(ov.typicalMonthlyRatesPercentOfVal)
  ) {
    return Number((ov.typicalMonthlyRatesPercentOfVal * 12).toFixed(4));
  }
  return baselineCents;
}

function resolveRangeDirection(
  nextRange: [number, number],
  baselineRange: [number, number]
): 'higher' | 'lower' | 'changed' {
  const nextMid = (nextRange[0] + nextRange[1]) / 2;
  const baseMid = (baselineRange[0] + baselineRange[1]) / 2;
  if (Math.abs(nextMid - baseMid) <= 1e-6) return 'changed';
  return nextMid > baseMid ? 'higher' : 'lower';
}

function resolveScalarDirection(
  nextVal: number,
  baselineVal: number
): 'higher' | 'lower' | 'changed' {
  if (Math.abs(nextVal - baselineVal) <= 1e-6) return 'changed';
  return nextVal > baselineVal ? 'higher' : 'lower';
}

/**
 * Pure diff helper emitting zero-ZAR directional telemetry signals only for committed
 * benchmark fields that changed relative to prevOverrides and differ from built-in baselines.
 */
export function diffCommittedNodeBenchmarkOverrides(
  prevOverrides: Record<string, CustomNodeBenchmarkOverride> | undefined,
  nextOverrides: Record<string, CustomNodeBenchmarkOverride> | undefined
): NodeBenchmarkOverrideSignal[] {
  const signals: NodeBenchmarkOverrideSignal[] = [];
  if (!nextOverrides) return signals;

  const prev = prevOverrides || {};
  const approxEq = (a: number, b: number) => Math.abs(a - b) <= 1e-4;

  for (const node of ALL_INVESTMENT_NODES) {
    const nextOv = nextOverrides[node.id];
    if (!nextOv) continue;
    const prevOv = prev[node.id];
    const base = node.benchmarks;

    // 1. Gross Yield range (%)
    const nextYield = nextOv.grossYieldRangePercent ?? base.grossYieldRangePercent;
    const prevYield = prevOv?.grossYieldRangePercent ?? base.grossYieldRangePercent;
    const yieldDiffersFromBaseline =
      !approxEq(nextYield[0], base.grossYieldRangePercent[0]) ||
      !approxEq(nextYield[1], base.grossYieldRangePercent[1]);
    const yieldChangedFromPrev =
      !approxEq(nextYield[0], prevYield[0]) || !approxEq(nextYield[1], prevYield[1]);
    if (yieldDiffersFromBaseline && yieldChangedFromPrev) {
      signals.push({
        nodeId: node.id,
        field: 'gross_yield',
        direction: resolveRangeDirection(nextYield, base.grossYieldRangePercent),
      });
    }

    // 2. Vacancy (%)
    const nextVac = nextOv.typicalVacancyPercent ?? base.typicalVacancyPercent;
    const prevVac = prevOv?.typicalVacancyPercent ?? base.typicalVacancyPercent;
    if (!approxEq(nextVac, base.typicalVacancyPercent) && !approxEq(nextVac, prevVac)) {
      signals.push({
        nodeId: node.id,
        field: 'vacancy',
        direction: resolveScalarDirection(nextVac, base.typicalVacancyPercent),
      });
    }

    // 3. Capital Growth (% p.a.)
    const nextGrowth = nextOv.typicalCapitalGrowthPercent ?? base.typicalCapitalGrowthPercent;
    const prevGrowth = prevOv?.typicalCapitalGrowthPercent ?? base.typicalCapitalGrowthPercent;
    if (
      !approxEq(nextGrowth, base.typicalCapitalGrowthPercent) &&
      !approxEq(nextGrowth, prevGrowth)
    ) {
      signals.push({
        nodeId: node.id,
        field: 'capital_growth',
        direction: resolveScalarDirection(nextGrowth, base.typicalCapitalGrowthPercent),
      });
    }

    // 4. Price per m² band (range midpoint direction only — zero currency values)
    const nextSqm = nextOv.pricePerSqmRangeZAR ?? base.pricePerSqmRangeZAR;
    const prevSqm = prevOv?.pricePerSqmRangeZAR ?? base.pricePerSqmRangeZAR;
    const sqmDiffersFromBaseline =
      !approxEq(nextSqm[0], base.pricePerSqmRangeZAR[0]) ||
      !approxEq(nextSqm[1], base.pricePerSqmRangeZAR[1]);
    const sqmChangedFromPrev =
      !approxEq(nextSqm[0], prevSqm[0]) || !approxEq(nextSqm[1], prevSqm[1]);
    if (sqmDiffersFromBaseline && sqmChangedFromPrev) {
      signals.push({
        nodeId: node.id,
        field: 'sqm_band',
        direction: resolveRangeDirection(nextSqm, base.pricePerSqmRangeZAR),
      });
    }

    // 5. Municipal Rates (cents in R annual / derived monthly %)
    const baselineCents =
      base.centsInRandAnnual ?? Number((base.typicalMonthlyRatesPercentOfVal * 12).toFixed(4));
    const nextCents = getOverrideAnnualRatesCents(nextOv, baselineCents);
    const prevCents = getOverrideAnnualRatesCents(prevOv, baselineCents);
    if (!approxEq(nextCents, baselineCents) && !approxEq(nextCents, prevCents)) {
      signals.push({
        nodeId: node.id,
        field: 'municipal_rates',
        direction: resolveScalarDirection(nextCents, baselineCents),
      });
    }
  }

  return signals;
}

export function buildNodeBenchmarksCsv(
  customNodeBenchmarks: Record<string, CustomNodeBenchmarkOverride>
): string {
  const headers = [
    'Node ID',
    'Node Name',
    'Province',
    'Min Gross Yield %',
    'Max Gross Yield %',
    'Typical Vacancy %',
    'Typical Capital Growth %',
    'Min Price/m²',
    'Max Price/m²',
    'Annual Rates (cents in R)',
    'Data Source',
    'As-Of Date',
    'Status',
  ];

  const rows = ALL_INVESTMENT_NODES.map((node) => {
    const effective = getEffectiveNodeBenchmarks(node, customNodeBenchmarks)!;
    const override = customNodeBenchmarks[node.id];
    const cents =
      override?.centsInRandAnnual ??
      Number((effective.typicalMonthlyRatesPercentOfVal * 12).toFixed(4));

    return [
      escapeCSV(node.id),
      escapeCSV(node.name),
      escapeCSV(node.province),
      escapeCSV(effective.grossYieldRangePercent[0]),
      escapeCSV(effective.grossYieldRangePercent[1]),
      escapeCSV(effective.typicalVacancyPercent),
      escapeCSV(effective.typicalCapitalGrowthPercent),
      escapeCSV(effective.pricePerSqmRangeZAR[0]),
      escapeCSV(effective.pricePerSqmRangeZAR[1]),
      escapeCSV(cents),
      escapeCSV(effective.source || ''),
      escapeCSV(effective.asOfDate || ''),
      escapeCSV(effective.provenance === 'custom_verified' ? 'Custom / Verified' : 'Industry Baseline'),
    ].join(',');
  });

  return '\uFEFF' + [headers.map((h) => escapeCSV(h)).join(','), ...rows].join('\r\n');
}

export function sanitizeImportedNodeBenchmarksJson(
  raw: unknown
): Record<string, CustomNodeBenchmarkOverride> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid JSON structure: expected object of corridor overrides.');
  }

  const candidate =
    'customNodeBenchmarks' in raw && (raw as Record<string, unknown>).customNodeBenchmarks !== undefined
      ? (raw as Record<string, unknown>).customNodeBenchmarks
      : raw;

  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    throw new Error('Invalid JSON structure: expected object of corridor overrides.');
  }

  const sanitized: Record<string, CustomNodeBenchmarkOverride> = {};

  for (const [nodeId, rawEntry] of Object.entries(candidate as Record<string, unknown>)) {
    if (!VALID_NODE_IDS.has(nodeId)) continue;
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue;

    const entry = rawEntry as Record<string, unknown>;
    const clean: CustomNodeBenchmarkOverride = {};
    let hasValidField = false;

    if (
      Array.isArray(entry.grossYieldRangePercent) &&
      entry.grossYieldRangePercent.length === 2 &&
      typeof entry.grossYieldRangePercent[0] === 'number' &&
      typeof entry.grossYieldRangePercent[1] === 'number' &&
      Number.isFinite(entry.grossYieldRangePercent[0]) &&
      Number.isFinite(entry.grossYieldRangePercent[1]) &&
      entry.grossYieldRangePercent[0] >= 0 &&
      entry.grossYieldRangePercent[1] >= entry.grossYieldRangePercent[0]
    ) {
      clean.grossYieldRangePercent = [entry.grossYieldRangePercent[0], entry.grossYieldRangePercent[1]];
      hasValidField = true;
    }

    if (
      typeof entry.typicalVacancyPercent === 'number' &&
      Number.isFinite(entry.typicalVacancyPercent) &&
      entry.typicalVacancyPercent >= 0 &&
      entry.typicalVacancyPercent <= 100
    ) {
      clean.typicalVacancyPercent = entry.typicalVacancyPercent;
      hasValidField = true;
    }

    if (
      typeof entry.typicalCapitalGrowthPercent === 'number' &&
      Number.isFinite(entry.typicalCapitalGrowthPercent) &&
      entry.typicalCapitalGrowthPercent >= -50 &&
      entry.typicalCapitalGrowthPercent <= 100
    ) {
      clean.typicalCapitalGrowthPercent = entry.typicalCapitalGrowthPercent;
      hasValidField = true;
    }

    if (
      Array.isArray(entry.pricePerSqmRangeZAR) &&
      entry.pricePerSqmRangeZAR.length === 2 &&
      typeof entry.pricePerSqmRangeZAR[0] === 'number' &&
      typeof entry.pricePerSqmRangeZAR[1] === 'number' &&
      Number.isFinite(entry.pricePerSqmRangeZAR[0]) &&
      Number.isFinite(entry.pricePerSqmRangeZAR[1]) &&
      entry.pricePerSqmRangeZAR[0] >= 0 &&
      entry.pricePerSqmRangeZAR[1] >= entry.pricePerSqmRangeZAR[0]
    ) {
      clean.pricePerSqmRangeZAR = [entry.pricePerSqmRangeZAR[0], entry.pricePerSqmRangeZAR[1]];
      hasValidField = true;
    }

    if (
      typeof entry.centsInRandAnnual === 'number' &&
      Number.isFinite(entry.centsInRandAnnual) &&
      entry.centsInRandAnnual >= 0
    ) {
      clean.centsInRandAnnual = entry.centsInRandAnnual;
      clean.typicalMonthlyRatesPercentOfVal = Number((entry.centsInRandAnnual / 12).toFixed(6));
      hasValidField = true;
    } else if (
      typeof entry.typicalMonthlyRatesPercentOfVal === 'number' &&
      Number.isFinite(entry.typicalMonthlyRatesPercentOfVal) &&
      entry.typicalMonthlyRatesPercentOfVal >= 0
    ) {
      clean.typicalMonthlyRatesPercentOfVal = entry.typicalMonthlyRatesPercentOfVal;
      hasValidField = true;
    }

    if (typeof entry.source === 'string' && entry.source.trim().length > 0) {
      clean.source = entry.source.trim();
      hasValidField = true;
    }

    if (typeof entry.asOfDate === 'string' && entry.asOfDate.trim().length > 0) {
      clean.asOfDate = entry.asOfDate.trim();
      hasValidField = true;
    }

    if (hasValidField) {
      clean.updatedAt =
        typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString();
      sanitized[nodeId] = clean;
    }
  }

  if (Object.keys(sanitized).length === 0) {
    throw new Error('No valid corridor benchmark overrides found in JSON file.');
  }

  return sanitized;
}

export function parseImportedNodeBenchmarksCsv(
  csvText: string,
  existingOverrides: Record<string, CustomNodeBenchmarkOverride>
): {
  nextOverrides: Record<string, CustomNodeBenchmarkOverride>;
  importedCount: number;
  skippedBaselineCount: number;
} {
  if (!csvText) throw new Error('File is empty.');

  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) throw new Error('CSV must contain a header and at least one data row.');

  const parseLine = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const approxEq = (a: number, b: number) => Math.abs(a - b) <= 1e-4;

  const headerCells = parseLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const idIdx = headerCells.findIndex((h) => h.includes('nodeid') || h === 'id');
  const nameIdx = headerCells.findIndex((h) => h.includes('nodename') || h === 'name');
  const minYieldIdx = headerCells.findIndex((h) => h.includes('mingrossyield') || h.includes('minyield'));
  const maxYieldIdx = headerCells.findIndex((h) => h.includes('maxgrossyield') || h.includes('maxyield'));
  const vacIdx = headerCells.findIndex((h) => h.includes('typicalvacancy') || h.includes('vacancy'));
  const growthIdx = headerCells.findIndex((h) => h.includes('typicalcapitalgrowth') || h.includes('growth'));
  const minSqmIdx = headerCells.findIndex((h) => h.includes('minprice') || h.includes('minsqm'));
  const maxSqmIdx = headerCells.findIndex((h) => h.includes('maxprice') || h.includes('maxsqm'));
  const ratesIdx = headerCells.findIndex((h) => h.includes('annualrates') || h.includes('centsinr') || h.includes('rates'));
  const sourceIdx = headerCells.findIndex((h) => h.includes('source'));
  const asOfIdx = headerCells.findIndex((h) => h.includes('asof') || h.includes('date'));

  const nextOverrides = { ...existingOverrides };
  let importedCount = 0;
  let skippedBaselineCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const cells = parseLine(lines[i]);
    const rawId = idIdx >= 0 ? cells[idIdx] : '';
    const rawName = nameIdx >= 0 ? cells[nameIdx] : '';

    const node = findInvestmentNode(rawId) || findInvestmentNode(rawName);
    if (!node) continue;

    const baseline = node.benchmarks;
    const baselineCents =
      baseline.centsInRandAnnual ?? Number((baseline.typicalMonthlyRatesPercentOfVal * 12).toFixed(4));
    const override: CustomNodeBenchmarkOverride = { ...(nextOverrides[node.id] || {}) };
    let rowDiffersFromBaseline = false;

    const minYield = minYieldIdx >= 0 && cells[minYieldIdx] ? parseFloat(cells[minYieldIdx]) : NaN;
    const maxYield = maxYieldIdx >= 0 && cells[maxYieldIdx] ? parseFloat(cells[maxYieldIdx]) : NaN;
    if (
      !isNaN(minYield) &&
      !isNaN(maxYield) &&
      minYield > 0 &&
      maxYield >= minYield &&
      (!approxEq(minYield, baseline.grossYieldRangePercent[0]) ||
        !approxEq(maxYield, baseline.grossYieldRangePercent[1]))
    ) {
      override.grossYieldRangePercent = [minYield, maxYield];
      rowDiffersFromBaseline = true;
    }

    const vac = vacIdx >= 0 && cells[vacIdx] ? parseFloat(cells[vacIdx]) : NaN;
    if (!isNaN(vac) && vac >= 0 && !approxEq(vac, baseline.typicalVacancyPercent)) {
      override.typicalVacancyPercent = vac;
      rowDiffersFromBaseline = true;
    }

    const growth = growthIdx >= 0 && cells[growthIdx] ? parseFloat(cells[growthIdx]) : NaN;
    if (!isNaN(growth) && !approxEq(growth, baseline.typicalCapitalGrowthPercent)) {
      override.typicalCapitalGrowthPercent = growth;
      rowDiffersFromBaseline = true;
    }

    const minSqm = minSqmIdx >= 0 && cells[minSqmIdx] ? parseFloat(cells[minSqmIdx]) : NaN;
    const maxSqm = maxSqmIdx >= 0 && cells[maxSqmIdx] ? parseFloat(cells[maxSqmIdx]) : NaN;
    if (
      !isNaN(minSqm) &&
      !isNaN(maxSqm) &&
      minSqm > 0 &&
      maxSqm >= minSqm &&
      (!approxEq(minSqm, baseline.pricePerSqmRangeZAR[0]) ||
        !approxEq(maxSqm, baseline.pricePerSqmRangeZAR[1]))
    ) {
      override.pricePerSqmRangeZAR = [minSqm, maxSqm];
      rowDiffersFromBaseline = true;
    }

    const rates = ratesIdx >= 0 && cells[ratesIdx] ? parseFloat(cells[ratesIdx]) : NaN;
    if (!isNaN(rates) && rates > 0 && !approxEq(rates, baselineCents)) {
      // Guardrail 2: Store both centsInRandAnnual and derived typicalMonthlyRatesPercentOfVal
      override.centsInRandAnnual = rates;
      override.typicalMonthlyRatesPercentOfVal = Number((rates / 12).toFixed(6));
      rowDiffersFromBaseline = true;
    }

    const sourceVal = sourceIdx >= 0 ? (cells[sourceIdx] || '').trim() : '';
    if (sourceVal && sourceVal !== (baseline.source || '').trim()) {
      override.source = sourceVal;
      rowDiffersFromBaseline = true;
    }

    const asOfVal = asOfIdx >= 0 ? (cells[asOfIdx] || '').trim() : '';
    if (asOfVal && asOfVal !== (baseline.asOfDate || '').trim()) {
      override.asOfDate = asOfVal;
      rowDiffersFromBaseline = true;
    }

    if (!rowDiffersFromBaseline) {
      skippedBaselineCount++;
      continue;
    }

    override.updatedAt = new Date().toISOString();
    nextOverrides[node.id] = override;
    importedCount++;
  }

  return { nextOverrides, importedCount, skippedBaselineCount };
}

interface NodeBenchmarkEditorProps {
  customNodeBenchmarks: Record<string, CustomNodeBenchmarkOverride>;
  onChange: (updated: Record<string, CustomNodeBenchmarkOverride>) => void;
  defaultExpanded?: boolean;
  forceExpanded?: boolean;
}

export default function NodeBenchmarkEditor({
  customNodeBenchmarks,
  onChange,
  defaultExpanded = false,
  forceExpanded = false,
}: NodeBenchmarkEditorProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProvince, setSelectedProvince] = useState<SouthAfricanProvince | 'All'>('All');
  const [expandedNodeId, setExpandedNodeId] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [isResetAllModalOpen, setIsResetAllModalOpen] = useState(false);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (forceExpanded) {
      setIsExpanded(true);
    }
  }, [forceExpanded]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash.includes('settings-node-benchmarks')) {
      setIsExpanded(true);
    }
  }, []);

  const getDraftValue = (nodeId: string, field: string, fallback: number): string | number => {
    const key = `${nodeId}:${field}`;
    return key in draftValues ? draftValues[key] : fallback;
  };

  const setDraftValue = (nodeId: string, field: string, raw: string) => {
    setDraftValues((prev) => ({ ...prev, [`${nodeId}:${field}`]: raw }));
  };

  const clearDraftValue = (nodeId: string, field: string) => {
    setDraftValues((prev) => {
      const key = `${nodeId}:${field}`;
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const fileInputCsvRef = useRef<HTMLInputElement>(null);
  const fileInputJsonRef = useRef<HTMLInputElement>(null);

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  };

  // Filtered nodes
  const filteredNodes = useMemo(() => {
    return ALL_INVESTMENT_NODES.filter((node) => {
      const matchesProv = selectedProvince === 'All' || node.province === selectedProvince;
      if (!matchesProv) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        node.name.toLowerCase().includes(q) ||
        node.id.toLowerCase().includes(q) ||
        node.regionGroup.toLowerCase().includes(q) ||
        node.primaryInvestmentProfile.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, selectedProvince]);

  // Total customized count
  const customCount = useMemo(() => {
    return Object.keys(customNodeBenchmarks || {}).filter((k) => {
      const ov = customNodeBenchmarks[k];
      return ov && Object.keys(ov).some((key) => key !== 'updatedAt' && (ov as any)[key] !== undefined);
    }).length;
  }, [customNodeBenchmarks]);

  // Update a single node override
  const handleUpdateNode = (nodeId: string, updates: Partial<CustomNodeBenchmarkOverride>) => {
    const existing = customNodeBenchmarks[nodeId] || {};
    const updatedOverride: CustomNodeBenchmarkOverride = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    // If centsInRandAnnual is supplied, derive typicalMonthlyRatesPercentOfVal with 6 decimals
    if (typeof updates.centsInRandAnnual === 'number') {
      updatedOverride.typicalMonthlyRatesPercentOfVal = Number(
        (updates.centsInRandAnnual / 12).toFixed(6)
      );
    }

    const nextState = {
      ...customNodeBenchmarks,
      [nodeId]: updatedOverride,
    };
    onChange(nextState);
  };

  // Reset a single node to industry baseline
  const handleResetNode = (nodeId: string, nodeName: string) => {
    if (!customNodeBenchmarks[nodeId]) return;
    const nextState = { ...customNodeBenchmarks };
    delete nextState[nodeId];
    onChange(nextState);
    showNotification(`Reset ${nodeName} to SA Industry Baseline.`);
  };

  // Reset all nodes to industry baseline
  const handleResetAll = () => {
    setIsResetAllModalOpen(true);
  };

  const confirmResetAll = () => {
    setIsResetAllModalOpen(false);
    setDraftValues({});
    onChange({});
    showNotification('All 35 Regional Nodes reset to SA Industry Baselines.');
  };

  // CSV Export
  const handleExportCsv = () => {
    const csvContent = buildNodeBenchmarksCsv(customNodeBenchmarks);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sa_node_market_benchmarks_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showNotification('Exported 35 corridors to CSV.');
  };

  // CSV Import
  const handleImportCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const { nextOverrides, importedCount, skippedBaselineCount } =
          parseImportedNodeBenchmarksCsv(text, customNodeBenchmarks);

        if (importedCount > 0) {
          onChange(nextOverrides);
          const baseMsg = `Successfully imported benchmark updates for ${importedCount} corridor${importedCount === 1 ? '' : 's'}`;
          showNotification(
            skippedBaselineCount > 0
              ? `${baseMsg} (${skippedBaselineCount} unmodified baseline row${skippedBaselineCount === 1 ? '' : 's'} skipped).`
              : `${baseMsg}.`
          );
        } else if (skippedBaselineCount > 0) {
          showNotification(
            `No custom changes detected — all ${skippedBaselineCount} corridors matched SA Industry Baselines.`
          );
        } else {
          showNotification('No matching corridors found in CSV.', 'error');
        }
      } catch (err: any) {
        showNotification(err.message || 'Failed to parse CSV.', 'error');
      }
    };
    reader.readAsText(file);
    if (fileInputCsvRef.current) fileInputCsvRef.current.value = '';
  };

  // JSON Export
  const handleExportJson = () => {
    const payload = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      customNodeBenchmarks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sa_custom_node_benchmarks_${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showNotification('Exported custom benchmarks to JSON.');
  };

  // JSON Import
  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text);
        const sanitized = sanitizeImportedNodeBenchmarksJson(parsed);

        const nextState = { ...customNodeBenchmarks, ...sanitized };
        onChange(nextState);
        showNotification(`Successfully imported JSON benchmarks (${Object.keys(sanitized).length} corridors).`);
      } catch (err: any) {
        showNotification(err.message || 'Failed to parse JSON file.', 'error');
      }
    };
    reader.readAsText(file);
    if (fileInputJsonRef.current) fileInputJsonRef.current.value = '';
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
      {/* Collapsed 1-row Summary Header Bar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${isExpanded ? 'pb-3 border-b border-slate-100' : ''}`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 bg-slate-100 rounded-lg text-slate-700 shrink-0">
            <Sliders className="w-4 h-4" />
          </div>
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Regional Node Market Benchmarks (35 SA Corridors)
            </h2>
            <span
              data-testid="node-benchmarks-status-pill"
              className={`text-[11px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${
                customCount > 0
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {customCount > 0 ? `${customCount} Customized` : 'All 35 Baseline Aligned'}
            </span>
          </div>
        </div>

        <button
          type="button"
          data-testid="toggle-node-benchmarks-btn"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <span>{isExpanded ? 'Hide' : 'Customize 35 Corridors'}</span>
          {isExpanded ? (
            <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          )}
        </button>
      </div>

      {isExpanded && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Customize gross yields, vacancy rates, capital growth, m² ranges, and municipal tariffs for South Africa&apos;s key investment hubs. Overrides immediately power the Opportunity Analyzer and Deal Evaluators.
            </p>

            {/* Action Buttons: Import / Export / Reset All */}
            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
              <input
                type="file"
                ref={fileInputCsvRef}
                onChange={handleImportCsv}
                accept=".csv,text/csv"
                className="hidden"
              />
              <input
                type="file"
                ref={fileInputJsonRef}
                onChange={handleImportJson}
                accept=".json,application/json"
                className="hidden"
              />

              <button
                type="button"
                data-testid="export-benchmarks-csv-btn"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-300 px-2.5 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer"
                title="Download complete 35-corridor benchmarks table as CSV"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                data-testid="import-benchmarks-csv-btn"
                onClick={() => fileInputCsvRef.current?.click()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-300 px-2.5 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer"
                title="Upload CSV to update regional benchmarks in bulk"
              >
                <Upload className="w-3.5 h-3.5 text-slate-500" />
                <span>Import CSV</span>
              </button>

              <button
                type="button"
                data-testid="export-benchmarks-json-btn"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-300 px-2.5 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer"
                title="Export JSON backup of customized benchmarks"
              >
                <FileCode className="w-3.5 h-3.5 text-slate-500" />
                <span>JSON</span>
              </button>

              <button
                type="button"
                data-testid="import-benchmarks-json-btn"
                onClick={() => fileInputJsonRef.current?.click()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-300 px-2.5 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer"
                title="Import JSON backup"
              >
                <Upload className="w-3.5 h-3.5 text-slate-500" />
                <span>Restore JSON</span>
              </button>

              {customCount > 0 && (
                <button
                  type="button"
                  data-testid="reset-all-benchmarks-btn"
                  onClick={handleResetAll}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2.5 py-1.5 rounded-lg shadow-2xs transition-colors cursor-pointer"
                  title="Reset all corridors to default SA baselines"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                  <span>Reset All</span>
                </button>
              )}
            </div>
          </div>

      {/* Notification Toast */}
      {notification && (
        <div
          data-testid="node-benchmark-notification"
          className={`p-3 rounded-lg text-xs font-medium flex items-center justify-between animate-in fade-in ${
            notification.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
              : 'bg-rose-50 text-rose-900 border border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{notification.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotification(null)}
            className="text-slate-400 hover:text-slate-600 font-bold ml-2 cursor-pointer"
          >
            &times;
          </button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search 35 corridors by name, ID, or keywords (e.g. 'Sandton', 'Durban North', 'student')..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 bg-white text-slate-900"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <label className="text-[11px] font-semibold text-slate-600 shrink-0">Province:</label>
          <select
            value={selectedProvince}
            onChange={(e) => setSelectedProvince(e.target.value as any)}
            className="text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 bg-white font-medium text-slate-800 w-full sm:w-auto"
          >
            {SA_PROVINCES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Corridors List / Table */}
      <div className="space-y-3 pt-2">
        {filteredNodes.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
            No regional corridors match your search query &quot;{searchQuery}&quot;.
          </div>
        ) : (
          filteredNodes.map((node) => {
            const effective = getEffectiveNodeBenchmarks(node, customNodeBenchmarks)!;
            const override = customNodeBenchmarks[node.id];
            const isOverridden = effective.isOverridden;
            const isExpanded = expandedNodeId === node.id;

            // Guardrail 2: Read exact user entered centsInRandAnnual with fallback
            const currentCentsInRand =
              override?.centsInRandAnnual ??
              Number((effective.typicalMonthlyRatesPercentOfVal * 12).toFixed(4));

            return (
              <div
                key={node.id}
                data-testid={`node-card-${node.id}`}
                className={`rounded-xl border transition-all ${
                  isOverridden
                    ? 'border-emerald-300 bg-emerald-50/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                {/* Node Summary Row */}
                <div
                  className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-pointer select-none"
                  onClick={() => setExpandedNodeId(isExpanded ? null : node.id)}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="p-1.5 rounded-lg bg-slate-100 text-slate-600 mt-0.5 shrink-0">
                      <MapPin className="w-4 h-4 text-emerald-600" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900">{node.name}</span>
                        <span className="text-[10px] text-slate-500 font-mono bg-slate-100 px-1.5 py-0.5 rounded">
                          {node.id}
                        </span>
                        <span className="text-[10px] text-slate-500 font-medium">
                          • {node.province}
                        </span>

                        {/* Provenance Badge */}
                        {isOverridden ? (
                          <span
                            data-testid={`node-provenance-${node.id}`}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-800 bg-emerald-100/80 px-2 py-0.5 rounded-full border border-emerald-300"
                          >
                            <ShieldCheck className="w-3 h-3 text-emerald-700" />
                            <span>
                              Custom / Verified
                              {effective.source ? ` · ${effective.source}` : ''}
                              {effective.asOfDate ? ` · ${effective.asOfDate}` : ''}
                            </span>
                          </span>
                        ) : (
                          <span
                            data-testid={`node-provenance-${node.id}`}
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200"
                          >
                            <span>Indicative estimate — unverified</span>
                          </span>
                        )}
                      </div>

                      {/* Quick Snapshot Strip */}
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-600 font-mono">
                        <span>Yield: <strong className="text-slate-800">{effective.grossYieldRangePercent[0]}–{effective.grossYieldRangePercent[1]}%</strong></span>
                        <span>•</span>
                        <span>Vacancy: <strong className="text-slate-800">{effective.typicalVacancyPercent}%</strong></span>
                        <span>•</span>
                        <span>Growth: <strong className="text-slate-800">{effective.typicalCapitalGrowthPercent}%</strong></span>
                        <span>•</span>
                        <span>R/m²: <strong className="text-slate-800">R{effective.pricePerSqmRangeZAR[0].toLocaleString('en-ZA')}–R{effective.pricePerSqmRangeZAR[1].toLocaleString('en-ZA')}</strong></span>
                        <span>•</span>
                        <span>Tariff: <strong className="text-slate-800">{currentCentsInRand}c</strong> in R</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions & Chevron */}
                  <div className="flex items-center gap-2 shrink-0 self-end md:self-auto" onClick={(e) => e.stopPropagation()}>
                    {isOverridden && (
                      <button
                        type="button"
                        data-testid={`reset-node-${node.id}-btn`}
                        onClick={() => handleResetNode(node.id, node.name)}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 hover:text-rose-700 bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 px-2 py-1 rounded transition-colors cursor-pointer"
                        title="Reset this node to industry baseline"
                      >
                        <RotateCcw className="w-3 h-3 text-slate-400 group-hover:text-rose-600" />
                        <span>Reset Node</span>
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid={`toggle-expand-${node.id}-btn`}
                      onClick={() => setExpandedNodeId(isExpanded ? null : node.id)}
                      className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors cursor-pointer"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Expanded Benchmark Editor Panel */}
                {isExpanded && (
                  <div className="p-4 border-t border-slate-200/80 bg-slate-50/50 space-y-4 animate-in fade-in duration-150">
                    <div className="text-[11px] text-slate-500 italic">
                      {node.primaryInvestmentProfile}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                      {/* 1. Gross Yield Range % */}
                      <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-1">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Gross Yield Range (%)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            data-testid={`input-min-yield-${node.id}`}
                            value={getDraftValue(node.id, 'minYield', effective.grossYieldRangePercent[0])}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setDraftValue(node.id, 'minYield', raw);
                              if (raw.trim() === '') return;
                              const parsed = parseFloat(raw);
                              if (!Number.isFinite(parsed)) return;
                              const val = Math.max(0, parsed);
                              const nextMax = Math.max(effective.grossYieldRangePercent[1], val);
                              handleUpdateNode(node.id, {
                                grossYieldRangePercent: [val, nextMax],
                              });
                            }}
                            onBlur={() => clearDraftValue(node.id, 'minYield')}
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-mono"
                            placeholder="Min %"
                          />
                          <span className="text-slate-400 font-bold">–</span>
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            data-testid={`input-max-yield-${node.id}`}
                            value={getDraftValue(node.id, 'maxYield', effective.grossYieldRangePercent[1])}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setDraftValue(node.id, 'maxYield', raw);
                              if (raw.trim() === '') return;
                              const parsed = parseFloat(raw);
                              if (!Number.isFinite(parsed)) return;
                              const val = Math.max(0, parsed);
                              const nextMin = Math.min(effective.grossYieldRangePercent[0], val);
                              handleUpdateNode(node.id, {
                                grossYieldRangePercent: [nextMin, val],
                              });
                            }}
                            onBlur={() => clearDraftValue(node.id, 'maxYield')}
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-mono"
                            placeholder="Max %"
                          />
                        </div>
                        <span className="text-[10px] text-slate-400">Baseline: {node.benchmarks.grossYieldRangePercent[0]}–{node.benchmarks.grossYieldRangePercent[1]}%</span>
                      </div>

                      {/* 2. Typical Vacancy % */}
                      <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-1">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Typical Vacancy (%)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          data-testid={`input-vacancy-${node.id}`}
                          value={getDraftValue(node.id, 'vacancy', effective.typicalVacancyPercent)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setDraftValue(node.id, 'vacancy', raw);
                            if (raw.trim() === '') return;
                            const parsed = parseFloat(raw);
                            if (!Number.isFinite(parsed)) return;
                            handleUpdateNode(node.id, {
                              typicalVacancyPercent: Math.min(100, Math.max(0, parsed)),
                            });
                          }}
                          onBlur={() => clearDraftValue(node.id, 'vacancy')}
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-mono"
                        />
                        <span className="text-[10px] text-slate-400">Baseline: {node.benchmarks.typicalVacancyPercent}%</span>
                      </div>

                      {/* 3. Typical Capital Growth % */}
                      <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-1">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Capital Growth (% p.a.)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          data-testid={`input-growth-${node.id}`}
                          value={getDraftValue(node.id, 'growth', effective.typicalCapitalGrowthPercent)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setDraftValue(node.id, 'growth', raw);
                            if (raw.trim() === '' || raw === '-') return;
                            const parsed = parseFloat(raw);
                            if (!Number.isFinite(parsed)) return;
                            handleUpdateNode(node.id, { typicalCapitalGrowthPercent: parsed });
                          }}
                          onBlur={() => clearDraftValue(node.id, 'growth')}
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-mono"
                        />
                        <span className="text-[10px] text-slate-400">Baseline: {node.benchmarks.typicalCapitalGrowthPercent}%</span>
                      </div>

                      {/* 4. Municipal Rates (cents in the Rand annual) */}
                      <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-1">
                        <div className="flex items-center justify-between">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            Rates Tariff (c in R)
                          </label>
                          <span className="text-[10px] text-emerald-700 font-mono" title="Monthly rates as % of valuation">
                            ~{(effective.typicalMonthlyRatesPercentOfVal).toFixed(4)}%/mo
                          </span>
                        </div>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          data-testid={`input-rates-cents-${node.id}`}
                          value={getDraftValue(node.id, 'rates', currentCentsInRand)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setDraftValue(node.id, 'rates', raw);
                            if (raw.trim() === '') return;
                            const parsed = parseFloat(raw);
                            if (!Number.isFinite(parsed)) return;
                            handleUpdateNode(node.id, { centsInRandAnnual: Math.max(0, parsed) });
                          }}
                          onBlur={() => clearDraftValue(node.id, 'rates')}
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-mono"
                          placeholder="e.g. 0.85"
                        />
                        <span className="text-[10px] text-slate-400">
                          Baseline: {(node.benchmarks.typicalMonthlyRatesPercentOfVal * 12).toFixed(2)}c in R
                        </span>
                      </div>

                      {/* 5. Price per m² Range ZAR */}
                      <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-1 sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Price per m² Range (ZAR)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            step="500"
                            data-testid={`input-min-sqm-${node.id}`}
                            value={getDraftValue(node.id, 'minSqm', effective.pricePerSqmRangeZAR[0])}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setDraftValue(node.id, 'minSqm', raw);
                              if (raw.trim() === '') return;
                              const parsed = parseInt(raw, 10);
                              if (!Number.isFinite(parsed)) return;
                              const val = Math.max(0, parsed);
                              const nextMax = Math.max(effective.pricePerSqmRangeZAR[1], val);
                              handleUpdateNode(node.id, {
                                pricePerSqmRangeZAR: [val, nextMax],
                              });
                            }}
                            onBlur={() => clearDraftValue(node.id, 'minSqm')}
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-mono"
                            placeholder="Min R/m²"
                          />
                          <span className="text-slate-400 font-bold">–</span>
                          <input
                            type="number"
                            min="0"
                            step="500"
                            data-testid={`input-max-sqm-${node.id}`}
                            value={getDraftValue(node.id, 'maxSqm', effective.pricePerSqmRangeZAR[1])}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setDraftValue(node.id, 'maxSqm', raw);
                              if (raw.trim() === '') return;
                              const parsed = parseInt(raw, 10);
                              if (!Number.isFinite(parsed)) return;
                              const val = Math.max(0, parsed);
                              const nextMin = Math.min(effective.pricePerSqmRangeZAR[0], val);
                              handleUpdateNode(node.id, {
                                pricePerSqmRangeZAR: [nextMin, val],
                              });
                            }}
                            onBlur={() => clearDraftValue(node.id, 'maxSqm')}
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-mono"
                            placeholder="Max R/m²"
                          />
                        </div>
                        <span className="text-[10px] text-slate-400">
                          Baseline: R{node.benchmarks.pricePerSqmRangeZAR[0].toLocaleString('en-ZA')}–R{node.benchmarks.pricePerSqmRangeZAR[1].toLocaleString('en-ZA')}/m²
                        </span>
                      </div>

                      {/* 6. Provenance & Transparency Metadata */}
                      <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-1 sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Data Provenance &amp; Verification Note
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            data-testid={`input-source-${node.id}`}
                            value={override?.source || ''}
                            onChange={(e) => handleUpdateNode(node.id, { source: e.target.value })}
                            placeholder="Source (e.g. TPN Q3 2026, Lightstone)"
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white"
                          />
                          <input
                            type="text"
                            data-testid={`input-as-of-${node.id}`}
                            value={override?.asOfDate || ''}
                            onChange={(e) => handleUpdateNode(node.id, { asOfDate: e.target.value })}
                            placeholder="As-Of Date (e.g. 2026-10)"
                            className="w-full px-2 py-1 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-mono"
                          />
                        </div>
                        <span className="text-[10px] text-slate-400">
                          Displayed on the Buy-Box guardrail badges and lender proposal tear-sheets.
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
        </div>
      )}

      <ConfirmActionModal
        isOpen={isResetAllModalOpen}
        title="Reset All Regional Node Overrides"
        message="Are you sure you want to reset all 35 Regional Node Overrides to SA Industry Baselines?"
        confirmLabel="Reset All"
        tone="danger"
        onConfirm={confirmResetAll}
        onCancel={() => setIsResetAllModalOpen(false)}
      />
    </div>
  );
}
