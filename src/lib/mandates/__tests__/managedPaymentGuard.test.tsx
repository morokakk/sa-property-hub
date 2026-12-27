import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildManagedPaymentFlightKey,
  runWithManagedPaymentLock,
} from '../managedPaymentGuard';
import { RentalPaymentsTab } from '@/components/rentals/RentalPaymentsTab';
import { INITIAL_RENTALS } from '@/lib/store/initialData';

describe('Managed Payment Double-Submit Guard (P1-12)', () => {
  it('blocks duplicate rapid calls for the same property/lease/month while the first is in flight', async () => {
    const inFlight = new Set<string>();
    const onChange = vi.fn();
    let resolveFirst!: () => void;
    const rpcSpy = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveFirst = resolve;
        })
    );

    const key = buildManagedPaymentFlightKey('prop-1', 'lease-1', '2026-12');
    expect(key).toBe('prop-1:lease-1:2026-12');

    const p1 = runWithManagedPaymentLock(inFlight, key, onChange, rpcSpy);
    const p2 = runWithManagedPaymentLock(inFlight, key, onChange, rpcSpy);

    expect(await p2).toBe(false);
    expect(rpcSpy).toHaveBeenCalledTimes(1);
    expect(inFlight.has(key)).toBe(true);

    resolveFirst();
    expect(await p1).toBe(true);
    expect(inFlight.has(key)).toBe(false);

    // Subsequent call after completion runs cleanly
    rpcSpy.mockResolvedValueOnce(undefined);
    expect(await runWithManagedPaymentLock(inFlight, key, onChange, rpcSpy)).toBe(true);
    expect(rpcSpy).toHaveBeenCalledTimes(2);
  });

  it('disables Mark Month as Paid and shows Recording... while isRecordingPayment is true', () => {
    const base = {
      ...INITIAL_RENTALS[0],
      paymentRecords: [],
    };
    const commonProps = {
      property: base,
      onOpenLogPayment: vi.fn(),
      onOpenEditPayment: vi.fn(),
      onOpenWriteOff: vi.fn(),
      onOpenStatementModal: vi.fn(),
      onUpdateOpeningBalance: vi.fn(),
      onDeletePayment: vi.fn(),
      onDeleteWriteOff: vi.fn(),
      onMarkMonthPaid: vi.fn(),
      onShowToast: vi.fn(),
      accessMode: 'full_agent' as const,
    };

    const htmlBusy = renderToStaticMarkup(
      <RentalPaymentsTab {...commonProps} isRecordingPayment={true} />
    );
    expect(htmlBusy).toContain(`data-testid="mark-month-paid-btn-${base.id}"`);
    expect(htmlBusy).toContain('disabled=""');
    expect(htmlBusy).toContain('Recording...');
  });
});
