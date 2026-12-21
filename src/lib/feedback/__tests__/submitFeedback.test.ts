import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  submitFeedback,
  collectClientDiagnostics,
  formatFeedbackForWhatsApp,
  buildFeedbackWhatsAppUrl,
  FeedbackSubmissionPayload,
} from '../submitFeedback';
import { supabase } from '@/lib/supabaseClient';
import { sendFeedbackEmail } from '@/app/actions/sendFeedbackEmail';

vi.mock('@/lib/supabaseClient', () => {
  const insertMock = vi.fn();
  return {
    supabase: {
      from: vi.fn(() => ({
        insert: insertMock,
      })),
      auth: {
        getSession: vi.fn(),
      },
    },
  };
});

vi.mock('@/app/actions/sendFeedbackEmail', () => ({
  sendFeedbackEmail: vi.fn(),
}));

describe('submitFeedback Service & Formatter', () => {
  const originalEnv = process.env;
  let mockInsert: ReturnType<typeof vi.fn>;
  let storage: Record<string, string> = {};

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    storage = {};

    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => storage[key] ?? null),
      setItem: vi.fn((key: string, val: string) => {
        storage[key] = val;
      }),
      removeItem: vi.fn((key: string) => {
        delete storage[key];
      }),
      clear: vi.fn(() => {
        storage = {};
      }),
    });

    vi.stubGlobal('window', {
      innerWidth: 1280,
      innerHeight: 800,
    });

    const fromMock = vi.mocked(supabase.from);
    mockInsert = vi.fn().mockResolvedValue({ data: null, error: null });
    fromMock.mockReturnValue({ insert: mockInsert } as any);

    vi.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: null },
      error: null,
    } as any);

    vi.mocked(sendFeedbackEmail).mockResolvedValue({
      success: true,
      messageId: 'msg_test_123',
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.unstubAllGlobals();
  });

  const samplePayload: FeedbackSubmissionPayload = {
    category: 'data_math',
    moduleRoute: '/rentals',
    message: 'Municipal rates calculation is missing indigent rebate support.',
    contactOptional: 'investor@moremela.co.za',
    diagnostics: {
      viewport: '1280x800 (Desktop)',
      storageMode: 'Local-First (Browser)',
      demoStatus: 'Demo Dataset Loaded',
      timestamp: '2026-10-31T12:00:00.000Z',
    },
  };

  describe('1. 3-Layer Resilience Dispatch', () => {
    it('persists feedback to localStorage fallback log', async () => {
      const result = await submitFeedback(samplePayload);

      expect(result.success).toBe(true);
      expect(result.savedLocally).toBe(true);
      expect(result.entryId).toBeTruthy();

      const stored = localStorage.getItem('sa_prop_hub_feedback_log');
      expect(stored).toBeTruthy();
      const parsed = JSON.parse(stored!);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].id).toBe(result.entryId);
      expect(parsed[0].category).toBe('data_math');
      expect(parsed[0].message).toBe(samplePayload.message);
    });

    it('caps localStorage log at 50 entries to prevent memory bloat', async () => {
      const dummyEntries = Array.from({ length: 55 }, (_, i) => ({
        id: `dummy-${i}`,
        message: `msg ${i}`,
      }));
      localStorage.setItem('sa_prop_hub_feedback_log', JSON.stringify(dummyEntries));

      await submitFeedback(samplePayload);

      const stored = JSON.parse(localStorage.getItem('sa_prop_hub_feedback_log')!);
      expect(stored).toHaveLength(50);
      expect(stored[0].message).toBe(samplePayload.message);
    });

    it('inserts record into Supabase user_feedback table with active session UUID user_id', async () => {
      const validUuid = '11111111-2222-4333-8444-555555555555';
      vi.mocked(supabase.auth.getSession).mockResolvedValueOnce({
        data: {
          session: {
            user: { id: validUuid },
          } as any,
        },
        error: null,
      });

      const result = await submitFeedback(samplePayload);

      expect(result.savedToSupabase).toBe(true);
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: validUuid,
          category: 'data_math',
          module_route: '/rentals',
          message: samplePayload.message,
          contact_optional: 'investor@moremela.co.za',
        })
      );
    });

    it('inserts user_id as null into Supabase when session userId is not a valid UUID', async () => {
      vi.mocked(supabase.auth.getSession).mockResolvedValueOnce({
        data: {
          session: {
            user: { id: 'auth-user-abc' },
          } as any,
        },
        error: null,
      });

      const result = await submitFeedback(samplePayload);

      expect(result.savedToSupabase).toBe(true);
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: null,
        })
      );
    });

    it('redacts sensitive capability tokens in moduleRoute across all layers and WhatsApp', async () => {
      const tokenPayload: FeedbackSubmissionPayload = {
        ...samplePayload,
        moduleRoute: '/invite/tok-secret-999?email=test@example.com#hash',
      };

      const result = await submitFeedback(tokenPayload);
      expect(result.success).toBe(true);

      const stored = JSON.parse(localStorage.getItem('sa_prop_hub_feedback_log')!);
      expect(stored[0].moduleRoute).toBe('/invite/[redacted]');
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          module_route: '/invite/[redacted]',
        })
      );
      expect(sendFeedbackEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          moduleRoute: '/invite/[redacted]',
        })
      );
      const wa = formatFeedbackForWhatsApp(tokenPayload);
      expect(wa).toContain('*Module:* /invite/[redacted]');
      expect(wa).not.toContain('tok-secret-999');
    });

    it('survives Supabase downtime or network failure without throwing', async () => {
      mockInsert.mockRejectedValueOnce(new Error('Supabase network offline'));

      const result = await submitFeedback(samplePayload);

      expect(result.savedToSupabase).toBe(false);
      expect(result.savedLocally).toBe(true);
      expect(result.emailDispatched).toBe(true);
      expect(result.success).toBe(true);
    });

    it('dispatches email via sendFeedbackEmail server action', async () => {
      const result = await submitFeedback(samplePayload);

      expect(result.emailDispatched).toBe(true);
      expect(sendFeedbackEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          category: 'data_math',
          moduleRoute: '/rentals',
          message: samplePayload.message,
        })
      );
    });

    it('survives email failure without failing the entire submission', async () => {
      vi.mocked(sendFeedbackEmail).mockResolvedValueOnce({
        success: false,
        skipped: true,
        error: 'No API key',
      });

      const result = await submitFeedback(samplePayload);

      expect(result.emailDispatched).toBe(false);
      expect(result.savedLocally).toBe(true);
      expect(result.savedToSupabase).toBe(true);
      expect(result.success).toBe(true);
    });

    it('generates a valid RFC 4122 v4 UUID when crypto.randomUUID is undefined', async () => {
      // Emulate older browser or non-secure context where crypto.randomUUID is absent
      const originalCrypto = globalThis.crypto;
      // @ts-expect-error mutating global crypto for test
      delete globalThis.crypto;

      try {
        const result = await submitFeedback(samplePayload);
        expect(result.entryId).toMatch(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
        );
      } finally {
        globalThis.crypto = originalCrypto;
      }
    });

    it('returns failure with descriptive error when all 3 layers fail', async () => {
      // Layer 1 fail: localStorage throws
      vi.stubGlobal('localStorage', {
        getItem: vi.fn(),
        setItem: vi.fn(() => {
          throw new Error('QuotaExceededError');
        }),
      });

      // Layer 2 fail: Supabase throws
      mockInsert.mockRejectedValueOnce(new Error('Supabase network unreachable'));

      // Layer 3 fail: Resend email fails
      vi.mocked(sendFeedbackEmail).mockResolvedValueOnce({
        success: false,
        error: 'Network connectivity failure',
      });

      const result = await submitFeedback(samplePayload);

      expect(result.success).toBe(false);
      expect(result.savedLocally).toBe(false);
      expect(result.savedToSupabase).toBe(false);
      expect(result.emailDispatched).toBe(false);
      expect(result.error).toContain('Failed to record feedback');
    });
  });

  describe('2. Diagnostics Collection', () => {
    it('collects viewport, storage mode, and demo status in browser environment', () => {
      const diag = collectClientDiagnostics();

      expect(diag.viewport).toBe('1280x800 (Desktop)');
      expect(diag.storageMode).toBe('Local-First (Browser)');
      expect(diag.demoStatus).toBeDefined();
      expect(diag.timestamp).toBeDefined();
    });

    it('detects cloud sync storage mode when localStorage flag is set', () => {
      localStorage.setItem('cloud_sync_completed', 'true');
      const diag = collectClientDiagnostics();
      expect(diag.storageMode).toBe('Cloud Synced (Supabase)');
    });
  });

  describe('3. WhatsApp Formatting & URL Builder', () => {
    it('formats clean structured WhatsApp message', () => {
      const formatted = formatFeedbackForWhatsApp(samplePayload);

      expect(formatted).toContain('*SA PROP HUB — USER FEEDBACK*');
      expect(formatted).toContain('*Category:* SA Tax / Municipal Math');
      expect(formatted).toContain('*Module:* /rentals');
      expect(formatted).toContain('Municipal rates calculation is missing indigent rebate support.');
      expect(formatted).toContain('investor@moremela.co.za');
      expect(formatted).toContain('*Diagnostics:* 1280x800 (Desktop) | Local-First (Browser) | Demo Dataset Loaded');
    });

    it('builds universal WhatsApp link when founder number is unconfigured', () => {
      delete process.env.NEXT_PUBLIC_FOUNDER_WHATSAPP;
      const url = buildFeedbackWhatsAppUrl(samplePayload);

      expect(url.startsWith('https://wa.me/?text=')).toBe(true);
      expect(url).toContain(encodeURIComponent('SA PROP HUB — USER FEEDBACK'));
    });

    it('normalizes local South African number (082...) to international E.164 digits', () => {
      process.env.NEXT_PUBLIC_FOUNDER_WHATSAPP = '082 123 4567';
      const url = buildFeedbackWhatsAppUrl(samplePayload);

      expect(url.startsWith('https://wa.me/27821234567?text=')).toBe(true);
    });

    it('normalizes +27 international number to clean digits', () => {
      process.env.NEXT_PUBLIC_FOUNDER_WHATSAPP = '+27 83 999 1234';
      const url = buildFeedbackWhatsAppUrl(samplePayload);

      expect(url.startsWith('https://wa.me/27839991234?text=')).toBe(true);
    });

    it('normalizes numbers with parentheses and country code format +27 (0)82 123 4567', () => {
      process.env.NEXT_PUBLIC_FOUNDER_WHATSAPP = '+27 (0)82 123 4567';
      const url = buildFeedbackWhatsAppUrl(samplePayload);

      expect(url.startsWith('https://wa.me/27821234567?text=')).toBe(true);
    });

    it('normalizes numbers with parentheses format +27 (82) 123-4567', () => {
      process.env.NEXT_PUBLIC_FOUNDER_WHATSAPP = '+27 (82) 123-4567';
      const url = buildFeedbackWhatsAppUrl(samplePayload);

      expect(url.startsWith('https://wa.me/27821234567?text=')).toBe(true);
    });
  });

  describe('4. Voice Note Zero-Persistence Plumbing', () => {
    it('forwards voiceAttachment only to sendFeedbackEmail and never writes base64 to localStorage or Supabase', async () => {
      const sampleBase64 = Buffer.from('secret-audio-bytes-never-persisted').toString('base64');
      const voicePayload: FeedbackSubmissionPayload = {
        ...samplePayload,
        message: '',
        voiceAttachment: {
          base64: sampleBase64,
          mimeType: 'audio/mp4',
          filename: 'feedback-voice-note.m4a',
          durationSec: 24,
          sizeBytes: 34,
        },
      };

      const res = await submitFeedback(voicePayload);
      expect(res.success).toBe(true);

      // Layer 1: localStorage stores summary + metadata ONLY
      const rawLocal = localStorage.getItem('sa_prop_hub_feedback_log') || '';
      expect(rawLocal).not.toContain(sampleBase64);
      expect(rawLocal).not.toContain('voiceAttachment');
      const localEntry = JSON.parse(rawLocal)[0];
      expect(localEntry.message).toBe('[Voice note attached — 0:24]');
      expect(localEntry.diagnostics.inputMode).toBe('voice');
      expect(localEntry.diagnostics.voiceDurationSec).toBe(24);

      // Layer 2: Supabase insert stores summary + metadata ONLY
      expect(mockInsert).toHaveBeenCalledTimes(1);
      const inserted = mockInsert.mock.calls[0][0];
      expect(JSON.stringify(inserted)).not.toContain(sampleBase64);
      expect(inserted.message).toBe('[Voice note attached — 0:24]');
      expect(inserted.diagnostics.inputMode).toBe('voice');
      expect(inserted.diagnostics.voiceDurationSec).toBe(24);

      // Layer 3: sendFeedbackEmail DOES receive voiceAttachment
      expect(sendFeedbackEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          message: '[Voice note attached — 0:24]',
          voiceAttachment: voicePayload.voiceAttachment,
        })
      );

      // WhatsApp formatter emits summary text only (no base64)
      const waText = formatFeedbackForWhatsApp(voicePayload);
      expect(waText).toContain('[Voice note attached — 0:24]');
      expect(waText).not.toContain(sampleBase64);
    });

    it('returns honest failure without writing phantom rows when voice-note email fails or throws', async () => {
      const sampleBase64 = Buffer.from('secret-audio-bytes').toString('base64');
      const voicePayload: FeedbackSubmissionPayload = {
        ...samplePayload,
        message: '',
        voiceAttachment: {
          base64: sampleBase64,
          mimeType: 'audio/mp4',
          filename: 'feedback-voice-note.m4a',
          durationSec: 18,
          sizeBytes: 18,
        },
      };

      vi.mocked(sendFeedbackEmail).mockResolvedValueOnce({
        success: false,
        error: 'Voice feedback rate limit exceeded.',
      });

      const failRes = await submitFeedback(voicePayload);
      expect(failRes.success).toBe(false);
      expect(failRes.emailDispatched).toBe(false);
      expect(failRes.savedLocally).toBe(false);
      expect(failRes.savedToSupabase).toBe(false);
      expect(failRes.error).toBe('Voice feedback rate limit exceeded.');
      expect(localStorage.getItem('sa_prop_hub_feedback_log')).toBeNull();
      expect(mockInsert).not.toHaveBeenCalled();

      vi.mocked(sendFeedbackEmail).mockRejectedValueOnce(new Error('Network offline'));
      const throwRes = await submitFeedback(voicePayload);
      expect(throwRes.success).toBe(false);
      expect(throwRes.error).toBe('Network offline');
      expect(localStorage.getItem('sa_prop_hub_feedback_log')).toBeNull();
      expect(mockInsert).not.toHaveBeenCalled();
    });
  });
});
