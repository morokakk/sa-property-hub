'use client';

import React, { useEffect, useRef } from 'react';
import { Check, Plus, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { parseColonBullet } from '@/lib/proposalCopy';

interface AutoResizeTextareaProps {
  value: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
  onBlur?: (value: string) => void;
  placeholder?: string;
  testId?: string;
  className?: string;
  minRows?: number;
}

export function AutoResizeTextarea({
  value,
  onChange,
  onFocus,
  onBlur,
  placeholder,
  testId,
  className = '',
  minRows = 2,
}: AutoResizeTextareaProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      data-testid={testId}
      placeholder={placeholder}
      onFocus={onFocus}
      onBlur={(e) => onBlur?.(e.target.value)}
      onChange={(e) => {
        onChange(e.target.value);
      }}
      className={`w-full resize-none overflow-hidden rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 leading-relaxed focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 ${className}`}
    />
  );
}

interface OverrideBadgeBarProps {
  label?: string;
  isCustomized: boolean;
  resetTestId: string;
  onReset: () => void;
}

function OverrideBadgeBar({
  label,
  isCustomized,
  resetTestId,
  onReset,
}: OverrideBadgeBarProps) {
  if (!label && !isCustomized) return null;
  return (
    <div className="no-print print:hidden flex flex-wrap items-center justify-between gap-2 text-[10px]">
      <div className="flex flex-wrap items-center gap-1.5">
        {label && (
          <span className="font-bold uppercase tracking-wider text-amber-900">
            {label}
          </span>
        )}
        {isCustomized && (
          <>
            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-bold">
              Edited
            </span>
            <span className="text-slate-500 italic">
              Custom text active — reset to pull updated deal numbers.
            </span>
          </>
        )}
      </div>
      {isCustomized && (
        <button
          type="button"
          data-testid={resetTestId}
          onClick={onReset}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-300 bg-white hover:bg-amber-50 text-amber-900 font-bold transition-colors cursor-pointer"
        >
          <RotateCcw className="w-2.5 h-2.5" />
          <span>Reset</span>
        </button>
      )}
    </div>
  );
}

export interface EditableNarrativeBlockProps {
  isEditMode: boolean;
  isCustomized: boolean;
  value: string;
  customText?: string;
  label?: string;
  placeholder?: string;
  testId: string;
  renderDefaultPreview: () => React.ReactNode;
  renderCustomPreview?: (text: string) => React.ReactNode;
  onFocusDraft?: () => void;
  onChange: (value: string) => void;
  onBlurDraft?: (value: string) => void;
  onReset: () => void;
}

export function EditableNarrativeBlock({
  isEditMode,
  isCustomized,
  value,
  customText,
  label,
  placeholder,
  testId,
  renderDefaultPreview,
  renderCustomPreview,
  onFocusDraft,
  onChange,
  onBlurDraft,
  onReset,
}: EditableNarrativeBlockProps) {
  const previewNode =
    isCustomized && customText !== undefined ? (
      renderCustomPreview ? (
        renderCustomPreview(customText)
      ) : (
        <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
          {customText}
        </p>
      )
    ) : (
      renderDefaultPreview()
    );

  if (!isEditMode) {
    return (
      <div data-testid={`block-${testId}`} className="space-y-1.5">
        {previewNode}
        {isCustomized && (
          <OverrideBadgeBar
            isCustomized={isCustomized}
            resetTestId={`reset-${testId}`}
            onReset={onReset}
          />
        )}
      </div>
    );
  }

  return (
    <div data-testid={`block-${testId}`}>
      <div className="no-print print:hidden rounded-lg border border-dashed border-amber-400/80 bg-amber-50/20 p-2.5 space-y-1.5">
        <OverrideBadgeBar
          label={label}
          isCustomized={isCustomized}
          resetTestId={`reset-${testId}`}
          onReset={onReset}
        />
        <AutoResizeTextarea
          value={value}
          testId={`input-${testId}`}
          placeholder={placeholder}
          onFocus={onFocusDraft}
          onChange={onChange}
          onBlur={onBlurDraft}
        />
      </div>
      <div className="hidden print:block">{previewNode}</div>
    </div>
  );
}

export interface EditableBulletListEditorProps {
  isEditMode: boolean;
  isCustomized: boolean;
  items: string[];
  iconType: 'strength' | 'mitigant';
  testId: string;
  addButtonLabel: string;
  renderDefaultList: () => React.ReactNode;
  onChangeItems: (nextItems: string[]) => void;
  onReset: () => void;
}

export function EditableBulletListEditor({
  isEditMode,
  isCustomized,
  items,
  iconType,
  testId,
  addButtonLabel,
  renderDefaultList,
  onChangeItems,
  onReset,
}: EditableBulletListEditorProps) {
  const renderCustomBullets = () => {
    const visibleItems = items.filter((line) => line.trim().length > 0);
    if (visibleItems.length === 0) {
      return (
        <p className="text-[11px] text-slate-400 italic">
          No items listed.
        </p>
      );
    }
    return (
      <ul className="space-y-2">
        {visibleItems.map((line, idx) => {
          const parsed = parseColonBullet(line);
          return (
            <li key={`${testId}-${idx}`} className="space-y-0.5">
              <div className="flex items-start gap-1.5 text-[11px] leading-snug text-slate-700">
                {iconType === 'strength' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                )}
                <span>
                  {parsed.title ? (
                    <>
                      <strong className="text-slate-900">{parsed.title}:</strong>{' '}
                      {parsed.detail}
                    </>
                  ) : (
                    parsed.detail
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    );
  };

  const previewNode = isCustomized ? renderCustomBullets() : renderDefaultList();

  if (!isEditMode) {
    return (
      <div data-testid={`block-${testId}`} className="space-y-2">
        {previewNode}
        {isCustomized && (
          <OverrideBadgeBar
            isCustomized={isCustomized}
            resetTestId={`reset-${testId}`}
            onReset={onReset}
          />
        )}
      </div>
    );
  }

  const handleUpdateItem = (index: number, nextValue: string) => {
    const next = [...items];
    next[index] = nextValue;
    onChangeItems(next);
  };

  const handleRemoveItem = (index: number) => {
    const next = items.filter((_, i) => i !== index);
    onChangeItems(next);
  };

  const handleAddItem = () => {
    onChangeItems([...items, 'Title: Detail']);
  };

  return (
    <div data-testid={`block-${testId}`}>
      <div className="no-print print:hidden rounded-lg border border-dashed border-amber-400/80 bg-amber-50/20 p-2 space-y-2">
        <OverrideBadgeBar
          label="Title: Detail format"
          isCustomized={isCustomized}
          resetTestId={`reset-${testId}`}
          onReset={onReset}
        />
        <div className="space-y-1.5">
          {items.map((item, idx) => (
            <div key={`${testId}-edit-${idx}`} className="flex items-start gap-1.5">
              <AutoResizeTextarea
                value={item}
                minRows={2}
                testId={`${testId}-item-${idx}`}
                placeholder="Title: Supporting detail..."
                onChange={(val) => handleUpdateItem(idx, val)}
              />
              <button
                type="button"
                aria-label={`Remove item ${idx + 1}`}
                data-testid={`${testId}-remove-${idx}`}
                onClick={() => handleRemoveItem(idx)}
                className="p-1.5 rounded border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-300 text-slate-500 hover:text-rose-700 transition-colors shrink-0 cursor-pointer"
                title="Remove item"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          data-testid={`${testId}-add-btn`}
          onClick={handleAddItem}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-300 bg-white hover:bg-amber-50 text-[11px] font-bold text-amber-900 transition-colors cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          <span>{addButtonLabel}</span>
        </button>
      </div>
      <div className="hidden print:block">{previewNode}</div>
    </div>
  );
}
