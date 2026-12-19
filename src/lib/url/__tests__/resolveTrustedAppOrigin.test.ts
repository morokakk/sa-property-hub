import { describe, it, expect, afterEach } from 'vitest';
import {
  DEFAULT_TRUSTED_APP_ORIGIN,
  resolveTrustedAppOrigin,
} from '../resolveTrustedAppOrigin';

describe('resolveTrustedAppOrigin (P0-3)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('allows static production origins and configured NEXT_PUBLIC_SITE_URL / VERCEL_URL', () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://app.moremelaproperties.co.za';
    process.env.VERCEL_URL = 'preview-123.vercel.app';

    expect(resolveTrustedAppOrigin('https://moremelaproperties.co.za')).toBe(
      'https://moremelaproperties.co.za'
    );
    expect(resolveTrustedAppOrigin('https://www.moremelaproperties.co.za/some/path')).toBe(
      'https://www.moremelaproperties.co.za'
    );
    expect(resolveTrustedAppOrigin('https://app.moremelaproperties.co.za')).toBe(
      'https://app.moremelaproperties.co.za'
    );
    expect(resolveTrustedAppOrigin('https://preview-123.vercel.app')).toBe(
      'https://preview-123.vercel.app'
    );
  });

  it('rejects phishing, prefix-spoofed, credentialed, and non-http origins and falls back safely', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.VERCEL_URL;

    expect(resolveTrustedAppOrigin('https://evil-phishing.example')).toBe(
      DEFAULT_TRUSTED_APP_ORIGIN
    );
    expect(resolveTrustedAppOrigin('https://moremelaproperties.co.za.evil.com')).toBe(
      DEFAULT_TRUSTED_APP_ORIGIN
    );
    expect(resolveTrustedAppOrigin('https://user:pass@moremelaproperties.co.za')).toBe(
      DEFAULT_TRUSTED_APP_ORIGIN
    );
    expect(resolveTrustedAppOrigin('javascript:alert(1)')).toBe(DEFAULT_TRUSTED_APP_ORIGIN);
    expect(resolveTrustedAppOrigin('not a url')).toBe(DEFAULT_TRUSTED_APP_ORIGIN);
    expect(resolveTrustedAppOrigin('')).toBe(DEFAULT_TRUSTED_APP_ORIGIN);
    expect(resolveTrustedAppOrigin(undefined)).toBe(DEFAULT_TRUSTED_APP_ORIGIN);

    process.env.NEXT_PUBLIC_SITE_URL = 'https://portal.moremelaproperties.co.za';
    expect(resolveTrustedAppOrigin('https://attacker.example')).toBe(
      'https://portal.moremelaproperties.co.za'
    );
  });

  it('allows http://localhost:* and http://127.0.0.1:* strictly outside production', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.VERCEL_URL;

    (process.env as Record<string, string | undefined>).NODE_ENV = 'test';
    expect(resolveTrustedAppOrigin('http://localhost:3000')).toBe('http://localhost:3000');
    expect(resolveTrustedAppOrigin('http://127.0.0.1:3001')).toBe('http://127.0.0.1:3001');

    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    expect(resolveTrustedAppOrigin('http://localhost:3000')).toBe(DEFAULT_TRUSTED_APP_ORIGIN);
    expect(resolveTrustedAppOrigin('http://127.0.0.1:3001')).toBe(DEFAULT_TRUSTED_APP_ORIGIN);
  });
});
