import { createClient } from '@supabase/supabase-js';

export interface PersistentRateLimitInput {
  bucketKey: string;
  maxRequests: number;
  windowSeconds: number;
  now?: number;
}

export interface PersistentRateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  backend: 'postgres' | 'memory';
}

const MAX_MEMORY_KEYS = 500;
const memoryBuckets = new Map<string, number[]>();

function pruneMemoryBuckets(now: number, maxWindowMs: number): void {
  for (const [key, timestamps] of memoryBuckets.entries()) {
    const active = timestamps.filter((ts) => now - ts < maxWindowMs);
    if (active.length === 0) {
      memoryBuckets.delete(key);
    } else if (active.length !== timestamps.length) {
      memoryBuckets.set(key, active);
    }
  }
  while (memoryBuckets.size >= MAX_MEMORY_KEYS) {
    const oldestKey = memoryBuckets.keys().next().value;
    if (oldestKey === undefined) break;
    memoryBuckets.delete(oldestKey);
  }
}

function consumeMemoryRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number,
  now: number
): PersistentRateLimitResult {
  const windowMs = windowSeconds * 1000;
  pruneMemoryBuckets(now, windowMs);

  const recent = (memoryBuckets.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    memoryBuckets.set(bucketKey, recent);
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
      backend: 'memory',
    };
  }

  recent.push(now);
  memoryBuckets.set(bucketKey, recent);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - recent.length),
    retryAfterSeconds: 0,
    backend: 'memory',
  };
}

function parseRpcRow(data: unknown): {
  allowed: boolean;
  remaining: number;
  retry_after_seconds: number;
} | null {
  const candidate = Array.isArray(data) ? data[0] : data;
  if (!candidate || typeof candidate !== 'object') return null;
  const row = candidate as Record<string, unknown>;
  if (typeof row.allowed !== 'boolean') return null;
  return {
    allowed: row.allowed,
    remaining: Number(row.remaining ?? 0),
    retry_after_seconds: Number(row.retry_after_seconds ?? 0),
  };
}

/**
 * Atomic, cross-lambda sliding-window rate limiter backed by Postgres
 * (`public.consume_rate_limit` via `SUPABASE_SERVICE_ROLE_KEY`).
 *
 * Falls back to a bounded in-memory sliding-window limiter ONLY when:
 * - `SUPABASE_SERVICE_ROLE_KEY` or `NEXT_PUBLIC_SUPABASE_URL` is absent (e.g. local dev / tests),
 * - an explicit synthetic `now` timestamp is passed by unit tests, or
 * - the Postgres RPC returns an error or throws transiently (logged via `console.warn`).
 */
export async function checkPersistentRateLimit(
  input: PersistentRateLimitInput
): Promise<PersistentRateLimitResult> {
  const bucketKey = String(input.bucketKey || '').trim().slice(0, 256);
  const maxRequests = Math.max(1, Math.floor(input.maxRequests));
  const windowSeconds = Math.max(1, Math.floor(input.windowSeconds));

  if (!bucketKey) {
    return { allowed: true, remaining: maxRequests, retryAfterSeconds: 0, backend: 'memory' };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (supabaseUrl && serviceKey && input.now === undefined) {
    try {
      const adminClient = createClient(supabaseUrl, serviceKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
      const { data, error } = await adminClient.rpc('consume_rate_limit', {
        p_bucket_key: bucketKey,
        p_max_requests: maxRequests,
        p_window_seconds: windowSeconds,
      });

      if (!error) {
        const row = parseRpcRow(data);
        if (row) {
          return {
            allowed: row.allowed,
            remaining: Number.isFinite(row.remaining) ? Math.max(0, Math.floor(row.remaining)) : 0,
            retryAfterSeconds: row.allowed
              ? 0
              : Math.max(1, Math.ceil(Number.isFinite(row.retry_after_seconds) ? row.retry_after_seconds : 1)),
            backend: 'postgres',
          };
        }
        console.warn('checkPersistentRateLimit: unexpected empty/malformed RPC payload; falling back to in-memory limiter.');
      } else {
        console.warn('checkPersistentRateLimit: falling back to in-memory limiter:', error.message);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('checkPersistentRateLimit: falling back to in-memory limiter:', msg);
    }
  }

  return consumeMemoryRateLimit(bucketKey, maxRequests, windowSeconds, input.now ?? Date.now());
}

export function resetInMemoryRateLimits(): void {
  memoryBuckets.clear();
}
