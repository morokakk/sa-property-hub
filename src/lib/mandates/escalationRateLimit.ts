/**
 * Bounded in-memory sliding-window rate limiter for manager-to-owner escalation emails.
 * Keeps `'use server'` exports in `managedPropertyWrites.ts` strictly async functions.
 */

export const ESCALATION_RATE_LIMIT_MAX = 5;
export const ESCALATION_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_TRACKED_KEYS = 500;

const escalationRateMap = new Map<string, number[]>();

function pruneMap(now: number): void {
  for (const [key, timestamps] of escalationRateMap.entries()) {
    const recent = timestamps.filter((ts) => now - ts < ESCALATION_RATE_LIMIT_WINDOW_MS);
    if (recent.length === 0) {
      escalationRateMap.delete(key);
    } else if (recent.length !== timestamps.length) {
      escalationRateMap.set(key, recent);
    }
  }
  while (escalationRateMap.size >= MAX_TRACKED_KEYS) {
    const oldestKey = escalationRateMap.keys().next().value;
    if (oldestKey === undefined) break;
    escalationRateMap.delete(oldestKey);
  }
}

export function checkOwnerEscalationRateLimit(
  userId: string,
  propertyId: string,
  options?: { now?: number; bypassInTest?: boolean }
): boolean {
  const bypass = options?.bypassInTest ?? false;
  if (bypass && process.env.NODE_ENV === 'test') {
    return true;
  }
  const key = `${userId.trim()}:${propertyId.trim()}`;
  const now = options?.now ?? Date.now();
  pruneMap(now);

  const recent = (escalationRateMap.get(key) || []).filter(
    (ts) => now - ts < ESCALATION_RATE_LIMIT_WINDOW_MS
  );
  if (recent.length >= ESCALATION_RATE_LIMIT_MAX) {
    escalationRateMap.set(key, recent);
    return false;
  }
  recent.push(now);
  escalationRateMap.set(key, recent);
  return true;
}

export function resetOwnerEscalationRateLimits(): void {
  escalationRateMap.clear();
}
