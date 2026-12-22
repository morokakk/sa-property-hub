export type MapsRateLimitBucket = 'autocomplete' | 'place-details' | 'amenities';

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_RATE_LIMIT_KEYS = 500;

const BUCKET_LIMITS: Record<MapsRateLimitBucket, number> = {
  autocomplete: 30,
  'place-details': 10,
  amenities: 6,
};

const rateLimitMaps: Record<MapsRateLimitBucket, Map<string, number[]>> = {
  autocomplete: new Map<string, number[]>(),
  'place-details': new Map<string, number[]>(),
  amenities: new Map<string, number[]>(),
};

/**
 * Returns the server-side Google Maps API key, or null when unconfigured.
 * Never expose this key to client bundles or NEXT_PUBLIC_* variables.
 */
export function getGoogleMapsApiKey(): string | null {
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

/**
 * Extracts client IP with strict Vercel-first precedence matching `sendFeedbackEmail.ts`:
 * x-vercel-forwarded-for -> x-real-ip -> x-forwarded-for -> 'unknown-client'.
 */
export function getClientIp(request: Request): string {
  const vercelForwarded = request.headers.get('x-vercel-forwarded-for');
  if (vercelForwarded && vercelForwarded.trim()) {
    const first = vercelForwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = request.headers.get('x-real-ip');
  if (realIp && realIp.trim()) {
    return realIp.trim();
  }

  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded && forwarded.trim()) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  return 'unknown-client';
}

/**
 * Enforces same-origin requests for public Maps proxy Route Handlers to curb quota abuse.
 */
export function isSameOriginRequest(request: Request): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const hostHeader =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.trim();

  if (!hostHeader) {
    return true;
  }

  const expectedHost = hostHeader.toLowerCase();
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  const referer = request.headers.get('referer');
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  return true;
}

function pruneRateLimitMap(map: Map<string, number[]>, now: number): void {
  for (const [key, timestamps] of map.entries()) {
    const valid = timestamps.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
    if (valid.length === 0) {
      map.delete(key);
    } else if (valid.length !== timestamps.length) {
      map.set(key, valid);
    }
  }
  while (map.size >= MAX_RATE_LIMIT_KEYS) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

/**
 * Bounded per-IP sliding-window rate limiter.
 * Returns `true` when the request is allowed, or `false` when throttled.
 */
export function checkMapsRateLimit(bucket: MapsRateLimitBucket, clientIp: string): boolean {
  const now = Date.now();
  const map = rateLimitMaps[bucket];
  const limit = BUCKET_LIMITS[bucket];

  pruneRateLimitMap(map, now);

  const key = clientIp || 'unknown-client';
  const valid = (map.get(key) ?? []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (valid.length >= limit) {
    return false;
  }

  valid.push(now);
  map.set(key, valid);
  return true;
}

/**
 * Fetch wrapper with an AbortController timeout so upstream stalls never hang route handlers.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
