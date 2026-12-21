/**
 * Pure feedback sanitization, validation, and formatting helpers.
 * Safe in both browser and Node.js server environments with zero dependencies.
 */

export const VALID_FEEDBACK_CATEGORIES = ['bug', 'feature', 'data_math', 'ux'] as const;
export type ValidFeedbackCategory = (typeof VALID_FEEDBACK_CATEGORIES)[number];

export const MAX_FEEDBACK_ROUTE_LENGTH = 200;
export const MAX_FEEDBACK_USER_ID_LENGTH = 64;

const VALID_CATEGORY_SET = new Set<string>(VALID_FEEDBACK_CATEGORIES);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LONG_HEX_REGEX = /^[0-9a-f]{16,}$/i;
const OPAQUE_TOKEN_REGEX = /^(?:(?=.*[0-9])[A-Za-z0-9_-]{16,}|[A-Za-z0-9_-]{24,})$/;
const SENSITIVE_PREFIXES = new Set(['invite', 'statement', 'deal-room']);

/**
 * Coerces an untrusted category string to the allow-listed feedback categories,
 * falling back to `'ux'`.
 */
export function coerceFeedbackCategory(category?: unknown): ValidFeedbackCategory {
  if (typeof category === 'string' && VALID_CATEGORY_SET.has(category)) {
    return category as ValidFeedbackCategory;
  }
  return 'ux';
}

/**
 * Sanitizes a userId for email/log metadata: strips CR/LF, preserves valid UUIDs,
 * and caps non-UUID identifiers to `MAX_FEEDBACK_USER_ID_LENGTH`.
 */
export function sanitizeFeedbackUserId(userId?: string | null): string | null {
  if (typeof userId !== 'string') return null;
  const cleaned = userId.replace(/[\r\n]+/g, '').trim();
  if (!cleaned) return null;
  if (UUID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return cleaned.slice(0, MAX_FEEDBACK_USER_ID_LENGTH);
}

/**
 * Sanitizes a module route for POPIA-safe storage, diagnostics, and email subjects:
 * - Strips CR/LF, query strings (`?`), and hash fragments (`#`)
 * - Redacts capability-token path segments after `/invite/`, `/statement/`, `/deal-room/`
 * - Redacts UUIDs, long hex strings, and opaque/base64url tokens anywhere in the path
 * - Caps output to `MAX_FEEDBACK_ROUTE_LENGTH`
 */
export function sanitizeFeedbackRoute(route?: string | null): string {
  if (typeof route !== 'string') return '/';

  let raw = route.replace(/[\r\n]+/g, ' ').trim();
  if (!raw) return '/';

  if (/^https?:\/\//i.test(raw)) {
    try {
      raw = new URL(raw).pathname;
    } catch {
      // Keep raw string when URL parsing fails
    }
  }

  const pathOnly = raw.split(/[?#]/)[0]?.trim() || '';
  if (!pathOnly) return '/';

  const segments = pathOnly.split('/');
  let redactFollowing = false;

  const sanitizedSegments = segments.map((seg) => {
    if (!seg) return '';
    if (redactFollowing) {
      return '[redacted]';
    }
    const lower = seg.toLowerCase();
    if (SENSITIVE_PREFIXES.has(lower)) {
      redactFollowing = true;
      return lower;
    }
    if (
      UUID_REGEX.test(seg) ||
      LONG_HEX_REGEX.test(seg) ||
      OPAQUE_TOKEN_REGEX.test(seg)
    ) {
      return '[redacted]';
    }
    return seg;
  });

  const joined = sanitizedSegments.join('/').trim() || '/';
  return joined.slice(0, MAX_FEEDBACK_ROUTE_LENGTH);
}

/**
 * Extracts client IP with Vercel-first header precedence for server-action rate limiting.
 */
export function extractFeedbackClientIp(
  headerGetter: (name: string) => string | null | undefined
): string {
  const vercelForwarded = headerGetter('x-vercel-forwarded-for');
  if (vercelForwarded && vercelForwarded.trim()) {
    const first = vercelForwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = headerGetter('x-real-ip');
  if (realIp && realIp.trim()) {
    return realIp.trim();
  }

  const forwarded = headerGetter('x-forwarded-for');
  if (forwarded && forwarded.trim()) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  return 'unknown-client';
}

/**
 * Formats a concise human-readable browser/OS label from a User-Agent string
 * for disclosure inside the collapsible diagnostics panel.
 */
export function formatConciseBrowserLabel(userAgent?: string | null): string {
  if (!userAgent || typeof userAgent !== 'string') return 'Unknown';
  const ua = userAgent.trim();
  if (!ua) return 'Unknown';

  let browser = '';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Firefox\//i.test(ua) || /FxiOS\//i.test(ua)) browser = 'Firefox';
  else if (/Chrome\//i.test(ua) || /CriOS\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  let os = '';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  if (browser && os) {
    return `${browser} · ${os}`;
  }
  if (browser) return browser;
  if (os) return os;
  return ua.length > 48 ? `${ua.slice(0, 45)}...` : ua;
}
