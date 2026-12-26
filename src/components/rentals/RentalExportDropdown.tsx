'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { FileSpreadsheet, ChevronDown, BookOpen, FileText, FileUp, Download } from 'lucide-react';

interface RentalExportDropdownProps {
  id?: string;
  onExportCsv: () => void;
  onExportAccountantJournal: () => void;
  onExportItr12: () => void;
  onTriggerImport?: () => void;
  onDownloadTemplate?: () => void;
  label?: string;
  className?: string;
}

export default function RentalExportDropdown({
  id,
  onExportCsv,
  onExportAccountantJournal,
  onExportItr12,
  onTriggerImport,
  onDownloadTemplate,
  label = 'Data & Exports',
  className = '',
}: RentalExportDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [align, setAlign] = useState<'left' | 'right'>('right');
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties | undefined>(undefined);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const updateMenuPosition = useCallback(() => {
    if (!dropdownRef.current || typeof window === 'undefined') return;
    const rect = dropdownRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const padding = 16; // Matches calc(100vw - 2rem)
    const desiredWidth = viewportWidth >= 640 ? 320 : 288; // sm:w-80 vs w-72
    const menuWidth = Math.min(desiredWidth, viewportWidth - padding * 2);

    const fitsRightAligned = rect.right - menuWidth >= padding;
    const fitsLeftAligned = rect.left + menuWidth <= viewportWidth - padding;

    if (viewportWidth >= 640) {
      if (fitsRightAligned) {
        setAlign('right');
        setMenuStyle(undefined);
      } else if (fitsLeftAligned) {
        setAlign('left');
        setMenuStyle(undefined);
      } else {
        setAlign('left');
        setMenuStyle({ left: padding - rect.left, right: 'auto' });
      }
    } else {
      if (fitsLeftAligned) {
        setAlign('left');
        setMenuStyle(undefined);
      } else if (fitsRightAligned) {
        setAlign('right');
        setMenuStyle(undefined);
      } else {
        const clampedScreenLeft = Math.max(padding, viewportWidth - padding - menuWidth);
        setAlign('left');
        setMenuStyle({ left: clampedScreenLeft - rect.left, right: 'auto' });
      }
    }
  }, []);

  // Close dropdown menu on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Recompute alignment if viewport resizes while menu is open
  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener('resize', updateMenuPosition);
    return () => window.removeEventListener('resize', updateMenuPosition);
  }, [isOpen, updateMenuPosition]);

  const handleToggle = () => {
    if (!isOpen) {
      updateMenuPosition();
    }
    setIsOpen((prev) => !prev);
  };

  const handleSelect = (callback?: () => void) => {
    setIsOpen(false);
    if (callback) callback();
  };

  return (
    <div id={id} className={`relative inline-block ${className}`} ref={dropdownRef}>
      <button
        type="button"
        id="rentals-export-csv-dropdown"
        data-testid="rentals-export-csv-dropdown"
        onClick={handleToggle}
        title="Import or export rental portfolio spreadsheets, GL journals, and SARS schedules"
        className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors shadow-xs"
      >
        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>{label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && (
        <div
          data-testid="rentals-export-dropdown-menu"
          style={menuStyle}
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} mt-1.5 w-72 sm:w-80 max-w-[calc(100vw-2rem)] bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150`}
        >
          {/* Section 1: Import & Templates */}
          {(onTriggerImport || onDownloadTemplate) && (
            <>
              <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Import & Templates
              </div>

              {onTriggerImport && (
                <button
                  type="button"
                  data-testid="import-rentals-spreadsheet"
                  onClick={() => handleSelect(onTriggerImport)}
                  className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-indigo-50 hover:text-indigo-900 flex items-start gap-2.5 transition-colors cursor-pointer"
                >
                  <div className="p-1 rounded bg-indigo-100 text-indigo-700 mt-0.5 shrink-0">
                    <FileUp className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900">Import CSV / Excel</div>
                    <div className="text-[10px] text-slate-500">
                      Bulk upload properties, active leases & financial line items
                    </div>
                  </div>
                </button>
              )}

              {onDownloadTemplate && (
                <button
                  type="button"
                  data-testid="download-rentals-template"
                  onClick={() => handleSelect(onDownloadTemplate)}
                  className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-start gap-2.5 transition-colors cursor-pointer"
                >
                  <div className="p-1 rounded bg-slate-100 text-slate-600 mt-0.5 shrink-0">
                    <Download className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900">Download Template (.xlsx)</div>
                    <div className="text-[10px] text-slate-500">
                      Standardized Excel spreadsheet template with validation hints
                    </div>
                  </div>
                </button>
              )}
            </>
          )}

          {/* Section 2: Export Schedules */}
          <div className="px-3 py-1.5 border-b border-t border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Export Schedules & Reports
          </div>

          {/* Option 1: Active Rentals Register CSV */}
          <button
            type="button"
            data-testid="export-rentals-register-csv"
            onClick={() => handleSelect(onExportCsv)}
            className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <div className="p-1 rounded bg-emerald-100 text-emerald-700 mt-0.5 shrink-0">
              <FileSpreadsheet className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-900">Rentals Register (.csv)</div>
              <div className="text-[10px] text-slate-500">
                Active units, leases, deposits, arrears & monthly net cashflow
              </div>
            </div>
          </button>

          {/* Option 2: Accountant GL Journal CSV */}
          <button
            type="button"
            data-testid="export-accountant-journal-csv"
            onClick={() => handleSelect(onExportAccountantJournal)}
            className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-amber-50 hover:text-amber-900 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <div className="p-1 rounded bg-amber-100 text-amber-700 mt-0.5 shrink-0">
              <BookOpen className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-900">Accountant GL Journal (.csv)</div>
              <div className="text-[10px] text-slate-500">
                Xero, QuickBooks & Sage balanced general ledger (tax-year-to-date)
              </div>
            </div>
          </button>

          {/* Option 3: SARS ITR12 Tax Report */}
          <button
            type="button"
            data-testid="export-sars-itr12"
            onClick={() => handleSelect(onExportItr12)}
            className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-indigo-50 hover:text-indigo-900 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <div className="p-1 rounded bg-indigo-100 text-indigo-700 mt-0.5 shrink-0">
              <FileText className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-900">SARS ITR12 Tax Schedule (.xlsx)</div>
              <div className="text-[10px] text-slate-500">
                Owned rental (Codes 4210/4211) &amp; Managing Agency Income / VAT201 (ITR12 / ITR14)
              </div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
