/**
 * Validates that an external URL uses an explicit HTTP(S) scheme,
 * blocking `javascript:`, `data:`, `vbscript:`, and control characters.
 */
export function sanitizeSafeHttpUrl(url?: string | null): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return undefined;
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    return trimmed;
  } catch {
    return undefined;
  }
}

/**
 * Validates an external website URL, allowing explicit `http://`/`https://`
 * URLs as well as bare domains (e.g. `www.joburg.org.za`, normalized to `https://`),
 * while blocking unsafe schemes (`javascript:`, `data:`, `vbscript:`, etc.).
 */
export function sanitizeSafeExternalUrl(url?: string | null): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed || /[\u0000-\u001F\u007F\s]/.test(trimmed) || trimmed.startsWith('//')) {
    return undefined;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return sanitizeSafeHttpUrl(trimmed);
  }
  if (!/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:[/:?#].*)?$/.test(trimmed)) {
    return undefined;
  }
  return sanitizeSafeHttpUrl(`https://${trimmed}`);
}
