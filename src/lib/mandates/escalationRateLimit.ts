import {
  checkPersistentRateLimit,
  resetInMemoryRateLimits,
  type PersistentRateLimitResult,
} from '@/lib/security/persistentRateLimit';

/**
 * Persistent sliding-window rate limiter for manager-to-owner escalation emails.
 * Keeps `'use server'` exports in `managedPropertyWrites.ts` strictly async functions.
 */

export const ESCALATION_RATE_LIMIT_MAX = 5;
export const ESCALATION_RATE_LIMIT_WINDOW_SECONDS = 15 * 60; // 15 minutes
export const ESCALATION_RATE_LIMIT_WINDOW_MS = ESCALATION_RATE_LIMIT_WINDOW_SECONDS * 1000;

export async function checkOwnerEscalationRateLimit(
  userId: string,
  propertyId: string,
  options?: { now?: number; bypassInTest?: boolean }
): Promise<PersistentRateLimitResult> {
  const bypass = options?.bypassInTest ?? false;
  if (bypass && process.env.NODE_ENV === 'test') {
    return {
      allowed: true,
      remaining: ESCALATION_RATE_LIMIT_MAX,
      retryAfterSeconds: 0,
      backend: 'memory',
    };
  }

  return checkPersistentRateLimit({
    bucketKey: `escalation:${userId.trim()}:${propertyId.trim()}`,
    maxRequests: ESCALATION_RATE_LIMIT_MAX,
    windowSeconds: ESCALATION_RATE_LIMIT_WINDOW_SECONDS,
    now: options?.now,
  });
}

export function resetOwnerEscalationRateLimits(): void {
  resetInMemoryRateLimits();
}
