'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, Info, Loader2, MapPin } from 'lucide-react';
import { Province } from '@/types';

export interface AddressAutocompleteSuggestion {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
}

export interface SelectedPlaceResult {
  formattedAddress: string;
  location: { lat: number; lng: number };
  matchedNodeId: string | null;
  province?: Province;
}

export type AddressMatchFeedback =
  | { status: 'matched'; nodeName: string }
  | { status: 'outside' }
  | null;

interface AddressAutocompleteInputProps {
  value: string;
  onChange: (value: string) => void;
  onPlaceSelected: (result: SelectedPlaceResult) => void;
  onManualEdit?: () => void;
  onConfiguredChange?: (configured: boolean) => void;
  matchFeedback?: AddressMatchFeedback;
  placeholder?: string;
  name?: string;
  className?: string;
  required?: boolean;
}

const DEBOUNCE_MS = 350;
const MIN_INPUT_LENGTH = 4;

// In-memory session cache for /api/maps/status (HTTP 200 responses only)
let cachedConfiguredStatus: boolean | null = null;
let pendingStatusPromise: Promise<boolean> | null = null;

/**
 * Resets the module-level Maps configuration status cache (for unit tests).
 */
export function resetMapsStatusCacheForTests(): void {
  cachedConfiguredStatus = null;
  pendingStatusPromise = null;
}

/**
 * Fetches GET /api/maps/status with concurrent request deduplication.
 * Caches only successful HTTP 200 JSON responses so transient/aborted errors
 * never permanently pin the session cache to `false`.
 */
export function fetchMapsConfiguredStatus(): Promise<boolean> {
  if (cachedConfiguredStatus !== null) {
    return Promise.resolve(cachedConfiguredStatus);
  }
  if (pendingStatusPromise) {
    return pendingStatusPromise;
  }

  pendingStatusPromise = fetch('/api/maps/status', {
    method: 'GET',
    cache: 'no-store',
  })
    .then(async (res) => {
      if (!res.ok) {
        return false;
      }
      const data = (await res.json()) as { configured?: boolean };
      const isReady = Boolean(data?.configured);
      cachedConfiguredStatus = isReady;
      return isReady;
    })
    .catch(() => false)
    .finally(() => {
      pendingStatusPromise = null;
    });

  return pendingStatusPromise;
}

function generateSessionToken(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  // RFC 4122 v4 fallback for non-secure test contexts
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const val = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return val.toString(16);
  });
}

export default function AddressAutocompleteInput({
  value,
  onChange,
  onPlaceSelected,
  onManualEdit,
  onConfiguredChange,
  matchFeedback = null,
  placeholder = 'e.g. 14 Somerset Road',
  name = 'propertyAddress',
  className = 'w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500',
  required = false,
}: AddressAutocompleteInputProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const sessionTokenRef = useRef<string>(generateSessionToken());
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const skipNextFetchRef = useRef<boolean>(false);

  const [configured, setConfigured] = useState<boolean>(cachedConfiguredStatus === true);
  const [suggestions, setSuggestions] = useState<AddressAutocompleteSuggestion[]>([]);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isResolvingPlace, setIsResolvingPlace] = useState<boolean>(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const rotateSessionToken = useCallback(() => {
    sessionTokenRef.current = generateSessionToken();
  }, []);

  const cancelPendingLookup = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  // Probe server once per session (deduplicated; does not abort shared promise on unmount)
  useEffect(() => {
    let active = true;

    void fetchMapsConfiguredStatus().then((isReady) => {
      if (!active) return;
      setConfigured(isReady);
      onConfiguredChange?.(isReady);
    });

    return () => {
      active = false;
    };
  }, [onConfiguredChange]);

  // Cancel any pending autocomplete requests on unmount
  useEffect(() => {
    return () => {
      cancelPendingLookup();
    };
  }, [cancelPendingLookup]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isOpen]);

  const scheduleAutocomplete = useCallback(
    (nextValue: string) => {
      cancelPendingLookup();
      setLookupError(null);

      if (!configured) return;
      if (skipNextFetchRef.current) {
        skipNextFetchRef.current = false;
        return;
      }

      const trimmed = nextValue.trim();
      if (trimmed.length < MIN_INPUT_LENGTH) {
        setSuggestions([]);
        setIsOpen(false);
        setIsSearching(false);
        setHighlightedIndex(-1);
        return;
      }

      setIsSearching(true);
      debounceTimerRef.current = setTimeout(async () => {
        const controller = new AbortController();
        abortControllerRef.current = controller;

        try {
          const response = await fetch('/api/maps/autocomplete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              input: trimmed,
              sessionToken: sessionTokenRef.current,
            }),
          });

          if (!response.ok) {
            setSuggestions([]);
            setIsOpen(false);
            if (response.status === 429) {
              setLookupError('Rate limit reached. Please wait a moment.');
            }
            return;
          }

          const data = (await response.json()) as {
            configured?: boolean;
            suggestions?: AddressAutocompleteSuggestion[];
          };

          if (data.configured === false) {
            cachedConfiguredStatus = false;
            setConfigured(false);
            onConfiguredChange?.(false);
            setSuggestions([]);
            setIsOpen(false);
            return;
          }

          const items = Array.isArray(data.suggestions) ? data.suggestions : [];
          setSuggestions(items);
          setIsOpen(items.length > 0);
          setHighlightedIndex(items.length > 0 ? 0 : -1);
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') {
            return;
          }
          setSuggestions([]);
          setIsOpen(false);
        } finally {
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
          setIsSearching(false);
        }
      }, DEBOUNCE_MS);
    },
    [cancelPendingLookup, configured, onConfiguredChange]
  );

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = event.target.value;
    onChange(nextValue);
    if (configured) {
      onManualEdit?.();
      scheduleAutocomplete(nextValue);
    }
  };

  const handleSelectSuggestion = useCallback(
    async (suggestion: AddressAutocompleteSuggestion) => {
      cancelPendingLookup();
      setIsOpen(false);
      setSuggestions([]);
      setHighlightedIndex(-1);
      setLookupError(null);
      setIsResolvingPlace(true);

      const activeToken = sessionTokenRef.current;

      try {
        const response = await fetch('/api/maps/place-details', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            placeId: suggestion.placeId,
            sessionToken: activeToken,
          }),
        });

        if (!response.ok) {
          setLookupError('Could not load address details. You can continue typing manually.');
          return;
        }

        const data = (await response.json()) as SelectedPlaceResult;
        skipNextFetchRef.current = true;
        onChange(data.formattedAddress || suggestion.description);
        onPlaceSelected(data);
      } catch {
        setLookupError('Could not load address details. You can continue typing manually.');
      } finally {
        // Immediately rotate sessionToken so the next typing session bundles cleanly
        rotateSessionToken();
        setIsResolvingPlace(false);
      }
    },
    [cancelPendingLookup, onChange, onPlaceSelected, rotateSessionToken]
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || suggestions.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) => {
        const lastIndex = Math.max(0, suggestions.length - 1);
        return prev >= lastIndex ? 0 : Math.min(lastIndex, prev + 1);
      });
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) => {
        const lastIndex = Math.max(0, suggestions.length - 1);
        return prev <= 0 ? lastIndex : Math.max(0, prev - 1);
      });
    } else if (event.key === 'Enter' && highlightedIndex >= 0 && highlightedIndex < suggestions.length) {
      event.preventDefault();
      void handleSelectSuggestion(suggestions[highlightedIndex]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      setHighlightedIndex(-1);
    }
  };

  // Graceful missing-key fallback: exact plain text input preserving all existing props/styling
  if (!configured) {
    return (
      <input
        type="text"
        name={name}
        autoComplete="off"
        required={required}
        placeholder={placeholder}
        value={value}
        onChange={handleInputChange}
        className={className}
      />
    );
  }

  return (
    <div ref={containerRef} className="relative space-y-1">
      <div className="relative">
        <input
          type="text"
          name={name}
          autoComplete="off"
          required={required}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={isOpen ? listboxId : undefined}
          placeholder={placeholder}
          value={value}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (suggestions.length > 0) setIsOpen(true);
          }}
          className={`${className} pr-8`}
        />
        {(isSearching || isResolvingPlace) && (
          <Loader2
            className="w-3.5 h-3.5 text-slate-400 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
        )}
      </div>

      {isOpen && suggestions.length > 0 && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden"
        >
          <ul className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {suggestions.map((suggestion, index) => {
              const isHighlighted = index === highlightedIndex;
              return (
                <li
                  key={suggestion.placeId}
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    void handleSelectSuggestion(suggestion);
                  }}
                  className={`flex items-start gap-2 px-3 py-2 text-xs cursor-pointer transition-colors ${
                    isHighlighted ? 'bg-slate-100 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 truncate">{suggestion.mainText}</div>
                    {suggestion.secondaryText && (
                      <div className="text-[11px] text-slate-500 truncate">{suggestion.secondaryText}</div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {/* Required Places API (New) off-map attribution inside the same visual container */}
          <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end">
            <span translate="no" className="text-xs font-normal text-slate-600 whitespace-nowrap">
              Google Maps
            </span>
          </div>
        </div>
      )}

      {lookupError && (
        <p className="text-[11px] text-rose-700 flex items-center gap-1">
          <Info className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>{lookupError}</span>
        </p>
      )}

      {!lookupError && matchFeedback?.status === 'matched' && (
        <span
          data-testid="matched-corridor-pill"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 max-w-full"
        >
          <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" aria-hidden="true" />
          <span className="truncate">Matched corridor: {matchFeedback.nodeName}</span>
        </span>
      )}

      {!lookupError && matchFeedback?.status === 'outside' && (
        <p
          data-testid="outside-corridor-note"
          className="text-[11px] text-slate-500 flex items-center gap-1"
        >
          <Info className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
          <span>Outside curated SA corridors — node benchmarks optional</span>
        </p>
      )}
    </div>
  );
}
