export const DEFAULT_TRUSTED_APP_ORIGIN = 'https://moremelaproperties.co.za';

const STATIC_TRUSTED_ORIGINS = [
  'https://moremelaproperties.co.za',
  'https://www.moremelaproperties.co.za',
] as const;

function parseOrigin(raw: string | undefined | null, assumeHttps = false): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const normalized =
    assumeHttps && !/^https?:\/\//i.test(trimmed) ? `https://${trimmed}` : trimmed;

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function isDevLocalhostOrigin(raw: string): string | null {
  if (process.env.NODE_ENV === 'production') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return null;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves a safe origin for outbound links in Server Action emails (mandate invites,
 * owner escalations, etc.). Rejects arbitrary caller-supplied origins to prevent
 * phishing-link injection and invite-token exfiltration (P0-3).
 */
export function resolveTrustedAppOrigin(candidate?: string): string {
  const siteUrlOrigin = parseOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  const vercelUrlOrigin = parseOrigin(process.env.VERCEL_URL, true);

  const allowedOrigins = new Set<string>(STATIC_TRUSTED_ORIGINS);
  if (siteUrlOrigin) allowedOrigins.add(siteUrlOrigin);
  if (vercelUrlOrigin) allowedOrigins.add(vercelUrlOrigin);

  const fallbackOrigin = siteUrlOrigin || vercelUrlOrigin || DEFAULT_TRUSTED_APP_ORIGIN;

  if (typeof candidate !== 'string' || !candidate.trim()) {
    return fallbackOrigin;
  }

  const parsedCandidate = parseOrigin(candidate);
  if (parsedCandidate && allowedOrigins.has(parsedCandidate)) {
    return parsedCandidate;
  }

  const localhostOrigin = isDevLocalhostOrigin(candidate);
  if (localhostOrigin) {
    return localhostOrigin;
  }

  return fallbackOrigin;
}

/**
 * Validates that a tenant statement URL points to a trusted app origin
 * (matching `resolveTrustedAppOrigin`, including localhost in non-production)
 * and targets a `/statement/<token_or_demo_id>` path without traversal.
 */
export function sanitizeTrustedStatementUrl(rawUrl?: string | null): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\\]/.test(trimmed)) {
    return undefined;
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    if (parsed.username || parsed.password) {
      return undefined;
    }
    const trustedOrigin = resolveTrustedAppOrigin(parsed.origin);
    if (parsed.origin !== trustedOrigin) {
      return undefined;
    }
    if (
      !/^\/statement\/[^/?#]+/.test(parsed.pathname) ||
      parsed.pathname.includes('..') ||
      parsed.pathname.includes('\\')
    ) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}
