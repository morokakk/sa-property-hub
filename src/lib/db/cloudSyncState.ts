/**
 * Shared non-persisted cloud-sync coordination flags and manager-authored entry tracker.
 * Kept in its own leaf module to avoid circular imports between `hydrateFromCloud.ts`
 * and `migrateToCloud.ts`.
 */

export const isApplyingCloudSnapshot = { current: false };

const knownHydratedManagerIds = new Set<string>();

export interface RentalManagerEntriesShape {
  paymentRecords?: ReadonlyArray<unknown> | null;
  maintenanceHistory?: ReadonlyArray<unknown> | null;
  meterReadings?: ReadonlyArray<unknown> | null;
  applicants?: ReadonlyArray<unknown> | null;
}

/**
 * Pure predicate identifying entries authored by a delegated Property Manager.
 */
export function isManagerAuthoredEntry(entry: unknown): boolean {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  const record = entry as Record<string, unknown>;
  return record.loggedByRole === 'manager' || record.loggedByManager === true;
}

export function getKnownHydratedManagerIds(): Set<string> {
  return knownHydratedManagerIds;
}

export function resetKnownHydratedManagerIds(): void {
  knownHydratedManagerIds.clear();
}

export function recordKnownHydratedManagerIds(ids: Iterable<string>): void {
  for (const raw of ids) {
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (trimmed) knownHydratedManagerIds.add(trimmed);
    }
  }
}

export function collectManagerAuthoredIdsFromRentals(
  rentals: ReadonlyArray<RentalManagerEntriesShape> | null | undefined
): string[] {
  if (!Array.isArray(rentals) || rentals.length === 0) return [];
  const ids: string[] = [];
  for (const rental of rentals) {
    if (!rental) continue;
    const arrays = [
      rental.paymentRecords,
      rental.maintenanceHistory,
      rental.meterReadings,
      rental.applicants,
    ];
    for (const arr of arrays) {
      if (!Array.isArray(arr)) continue;
      for (const item of arr) {
        if (!isManagerAuthoredEntry(item)) continue;
        const id = (item as Record<string, unknown>).id;
        if (typeof id === 'string' && id.trim().length > 0) {
          ids.push(id.trim());
        }
      }
    }
  }
  return ids;
}

export function recordHydratedManagerEntriesFromRentals(
  rentals: ReadonlyArray<RentalManagerEntriesShape> | null | undefined
): void {
  recordKnownHydratedManagerIds(collectManagerAuthoredIdsFromRentals(rentals));
}
