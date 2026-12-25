import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockRpc = vi.fn();
const mockCreateClient = vi.fn((..._args: unknown[]) => ({
  rpc: mockRpc,
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));

import {
  checkPersistentRateLimit,
  resetInMemoryRateLimits,
} from '../persistentRateLimit';

describe('checkPersistentRateLimit', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimits();
    process.env = { ...originalEnv };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('calls consume_rate_limit RPC via service-role client when configured and propagates retryAfterSeconds', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-secret';

    mockRpc.mockResolvedValueOnce({
      data: [{ allowed: true, remaining: 2, retry_after_seconds: 0 }],
      error: null,
    });
    const allowedRes = await checkPersistentRateLimit({
      bucketKey: 'invite:mandate-1',
      maxRequests: 3,
      windowSeconds: 3600,
    });
    expect(allowedRes).toEqual({
      allowed: true,
      remaining: 2,
      retryAfterSeconds: 0,
      backend: 'postgres',
    });
    expect(mockCreateClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'service-role-secret',
      expect.objectContaining({
        auth: { persistSession: false, autoRefreshToken: false },
      })
    );
    expect(mockRpc).toHaveBeenCalledWith('consume_rate_limit', {
      p_bucket_key: 'invite:mandate-1',
      p_max_requests: 3,
      p_window_seconds: 3600,
    });

    // Blocked response clamps retryAfterSeconds to at least 1 even if RPC returned 0
    mockRpc.mockResolvedValueOnce({
      data: [{ allowed: false, remaining: 0, retry_after_seconds: 0 }],
      error: null,
    });
    const blockedRes = await checkPersistentRateLimit({
      bucketKey: 'invite:mandate-1',
      maxRequests: 3,
      windowSeconds: 3600,
    });
    expect(blockedRes).toEqual({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 1,
      backend: 'postgres',
    });
  });

  it('falls back to bounded in-memory sliding window when SUPABASE_SERVICE_ROLE_KEY is absent', async () => {
    const t0 = 1_700_000_000_000;
    const r1 = await checkPersistentRateLimit({ bucketKey: 'mem:1', maxRequests: 2, windowSeconds: 60, now: t0 });
    const r2 = await checkPersistentRateLimit({ bucketKey: 'mem:1', maxRequests: 2, windowSeconds: 60, now: t0 + 1000 });
    const r3 = await checkPersistentRateLimit({ bucketKey: 'mem:1', maxRequests: 2, windowSeconds: 60, now: t0 + 2000 });

    expect(r1).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0, backend: 'memory' });
    expect(r2).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0, backend: 'memory' });
    expect(r3).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 58, backend: 'memory' });
    expect(mockCreateClient).not.toHaveBeenCalled();

    // After window slides past t0, quota recovers
    const r4 = await checkPersistentRateLimit({ bucketKey: 'mem:1', maxRequests: 2, windowSeconds: 60, now: t0 + 61_000 });
    expect(r4.allowed).toBe(true);
    expect(r4.backend).toBe('memory');
  });

  it('falls back gracefully to in-memory limiter with console.warn on RPC error or thrown exception', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-secret';
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'connection reset' } });
    const errRes = await checkPersistentRateLimit({
      bucketKey: 'fallback:1',
      maxRequests: 2,
      windowSeconds: 60,
    });
    expect(errRes.allowed).toBe(true);
    expect(errRes.remaining).toBe(1);
    expect(errRes.backend).toBe('memory');
    expect(warnSpy).toHaveBeenCalled();

    mockRpc.mockRejectedValueOnce(new Error('network timeout'));
    const throwRes = await checkPersistentRateLimit({
      bucketKey: 'fallback:1',
      maxRequests: 2,
      windowSeconds: 60,
    });
    expect(throwRes.allowed).toBe(true);
    expect(throwRes.remaining).toBe(0);
    expect(throwRes.backend).toBe('memory');

    // 3rd call hits the fallback memory cap cleanly
    mockRpc.mockRejectedValueOnce(new Error('network timeout'));
    const blockedRes = await checkPersistentRateLimit({
      bucketKey: 'fallback:1',
      maxRequests: 2,
      windowSeconds: 60,
    });
    expect(blockedRes.allowed).toBe(false);
    expect(blockedRes.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(blockedRes.backend).toBe('memory');

    warnSpy.mockRestore();
  });
});
