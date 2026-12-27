/**
 * Pure concurrency guard helpers for managed-mode payment recording (P1-12).
 * Prevents rapid double-clicks from dispatching duplicate manager_record_tenant_payment RPCs.
 */

export function buildManagedPaymentFlightKey(
  propertyId: string,
  leaseId: string,
  monthKey: string
): string {
  return `${propertyId}:${leaseId}:${monthKey}`;
}

export async function runWithManagedPaymentLock(
  inFlightKeys: Set<string>,
  key: string,
  onChange: () => void,
  task: () => Promise<void>
): Promise<boolean> {
  if (inFlightKeys.has(key)) {
    return false;
  }
  inFlightKeys.add(key);
  onChange();
  try {
    await task();
    return true;
  } finally {
    inFlightKeys.delete(key);
    onChange();
  }
}
