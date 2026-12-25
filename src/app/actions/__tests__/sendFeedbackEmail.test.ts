import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  sendFeedbackEmail,
  SendFeedbackEmailPayload,
} from '../sendFeedbackEmail';
import {
  generateFeedbackEmailHtml,
  parseContactDetails,
} from '@/lib/feedback/feedbackEmailTemplate';
import { resetInMemoryRateLimits } from '@/lib/security/persistentRateLimit';

const mockSend = vi.fn();
const mockHeaders = vi.fn();

vi.mock('next/headers', () => ({
  headers: () => mockHeaders(),
}));

vi.mock('resend', () => {
  return {
    Resend: class MockResend {
      emails = {
        send: mockSend,
      };
    },
  };
});

const VALID_MP4_AUDIO = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]),
  Buffer.from('M4A fake-m4a-voice-note-bytes'),
]);
const VALID_WEBM_AUDIO = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  Buffer.from('webm-audio-bytes'),
]);
const VALID_OGG_AUDIO = Buffer.concat([
  Buffer.from([0x4f, 0x67, 0x67, 0x53]),
  Buffer.from('ogg-audio-bytes'),
]);

describe('sendFeedbackEmail Server Action', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimits();
    process.env = { ...originalEnv };
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  const validPayload: SendFeedbackEmailPayload = {
    category: 'bug',
    moduleRoute: '/rentals',
    message: 'The arrears calculation did not update after payment recording.',
    contactOptional: 'investor@example.com',
    userId: 'user-uuid-1234',
    diagnostics: {
      viewport: '1280x800 (Desktop)',
      storageMode: 'Cloud Synced (Supabase)',
      demoStatus: 'Custom User Data',
      timestamp: '2026-10-31T12:00:00.000Z',
    },
  };

  describe('1. Validation and Guardrails', () => {
    it('returns error when message is empty or whitespace only', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      const res1 = await sendFeedbackEmail({ ...validPayload, message: '' });
      expect(res1.success).toBe(false);
      expect(res1.error).toContain('Feedback message is required');

      const res2 = await sendFeedbackEmail({ ...validPayload, message: '   \n  ' });
      expect(res2.success).toBe(false);
      expect(res2.error).toContain('Feedback message is required');
      expect(mockSend).not.toHaveBeenCalled();
    });

    it('gracefully degrades when RESEND_API_KEY is not configured', async () => {
      delete process.env.RESEND_API_KEY;
      const res = await sendFeedbackEmail(validPayload);
      expect(res.success).toBe(false);
      expect(res.skipped).toBe(true);
      expect(res.error).toContain('Resend API key is not configured');
      expect(mockSend).not.toHaveBeenCalled();
    });

    it('returns error without throwing when Resend API fails', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      mockSend.mockResolvedValueOnce({
        data: null,
        error: { message: 'Domain not verified on Resend' },
      });

      const res = await sendFeedbackEmail(validPayload);
      expect(res.success).toBe(false);
      expect(res.error).toBe('Domain not verified on Resend');
    });

    it('catches unexpected thrown errors and returns clean failure', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      mockSend.mockRejectedValueOnce(new Error('Network connectivity failure'));

      const res = await sendFeedbackEmail(validPayload);
      expect(res.success).toBe(false);
      expect(res.error).toBe('Network connectivity failure');
    });
  });

  describe('2. Dispatch and Configuration', () => {
    it('sends email to default founder email when FEEDBACK_NOTIFY_EMAIL is not set', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      delete process.env.FEEDBACK_NOTIFY_EMAIL;
      delete process.env.RESEND_FROM_EMAIL;
      mockSend.mockResolvedValueOnce({ data: { id: 'msg_123' }, error: null });

      const res = await sendFeedbackEmail(validPayload);

      expect(res.success).toBe(true);
      expect(res.messageId).toBe('msg_123');
      expect(mockSend).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'morokakk@outlook.com',
          from: 'onboarding@resend.dev',
          subject: '[SA Prop Hub Feedback] Bug / Calculation Issue — /rentals',
        })
      );
    });

    it('uses custom FEEDBACK_NOTIFY_EMAIL and RESEND_FROM_EMAIL when configured', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      process.env.FEEDBACK_NOTIFY_EMAIL = 'custom-founder@domain.co.za';
      process.env.RESEND_FROM_EMAIL = 'support@domain.co.za';
      mockSend.mockResolvedValueOnce({ data: { id: 'msg_456' }, error: null });

      const res = await sendFeedbackEmail({
        ...validPayload,
        category: 'feature',
        moduleRoute: '/analyzer',
      });

      expect(res.success).toBe(true);
      expect(mockSend).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'custom-founder@domain.co.za',
          from: 'support@domain.co.za',
          subject: '[SA Prop Hub Feedback] Feature Request — /analyzer',
        })
      );
    });

    it('formats category labels properly for standard categories', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      mockSend.mockResolvedValue({ data: { id: 'msg_test' }, error: null });

      await sendFeedbackEmail({ ...validPayload, category: 'data_math', moduleRoute: '/flips' });
      expect(mockSend).toHaveBeenLastCalledWith(
        expect.objectContaining({
          subject: '[SA Prop Hub Feedback] SA Tax / Municipal Math — /flips',
        })
      );

      await sendFeedbackEmail({ ...validPayload, category: 'ux', moduleRoute: '/settings' });
      expect(mockSend).toHaveBeenLastCalledWith(
        expect.objectContaining({
          subject: '[SA Prop Hub Feedback] General UX Feedback — /settings',
        })
      );
    });
  });

  describe('3. Contact Parsing & Quick-Reply Links', () => {
    it('parses email from contact string', () => {
      const parsed = parseContactDetails('Contact me at investor@moremela.co.za please');
      expect(parsed.email).toBe('investor@moremela.co.za');
    });

    it('parses and normalizes South African 082 number to 2782 for WhatsApp', () => {
      const parsed = parseContactDetails('082 123 4567');
      expect(parsed.waDigits).toBe('27821234567');
    });

    it('parses international +27 number for WhatsApp', () => {
      const parsed = parseContactDetails('+27 83 999 0001');
      expect(parsed.waDigits).toBe('27839990001');
    });

    it('handles contact with both email and phone number', () => {
      const parsed = parseContactDetails('test@prop.co.za or call 071-234-5678');
      expect(parsed.email).toBe('test@prop.co.za');
      expect(parsed.waDigits).toBe('27712345678');
    });

    it('parses phone number formatted with brackets and spaces', () => {
      const parsed1 = parseContactDetails('(082) 123 4567');
      expect(parsed1.waDigits).toBe('27821234567');

      const parsed2 = parseContactDetails('+27 (0)82 123 4567');
      expect(parsed2.waDigits).toBe('27821234567');
    });

    it('handles empty or undefined contact strings gracefully', () => {
      expect(parseContactDetails(null)).toEqual({});
      expect(parseContactDetails(undefined)).toEqual({});
      expect(parseContactDetails('   ')).toEqual({});
    });
  });

  describe('4. HTML Email Generation & XSS Sanitization', () => {
    it('escapes user message and metadata preventing HTML/script injection', () => {
      const payload: SendFeedbackEmailPayload = {
        category: 'bug',
        moduleRoute: '<script>alert("xss")</script>',
        message: 'Hello <img src=x onerror=alert(1)> & "world"',
        contactOptional: '<b>Hacker</b> <hack@evil.com>',
        userId: '<uuid>',
        diagnostics: {
          viewport: '<1280x800>',
          storageMode: 'Cloud <b style="color:red">test</b>',
          demoStatus: 'Custom <script>',
        },
      };

      const html = generateFeedbackEmailHtml(payload);

      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<img src=x onerror=alert(1)>');
      expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
      expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;world&quot;');
      expect(html).toContain('mailto:hack%40evil.com');
      expect(html).toContain('&lt;1280x800&gt;');
    });

    it('renders diagnostics table and quick reply buttons when present', () => {
      const html = generateFeedbackEmailHtml({
        category: 'feature',
        moduleRoute: '/rentals',
        message: 'Line 1\nLine 2',
        contactOptional: '0821234567',
        userId: 'auth-user-999',
        diagnostics: {
          viewport: '390x844 (Mobile)',
          storageMode: 'Local-First (Browser)',
          demoStatus: 'Demo Dataset Loaded',
          timestamp: '2026-10-31T12:30:00.000Z',
        },
      });

      expect(html).toContain('Line 1<br/>Line 2');
      expect(html).toContain('https://wa.me/27821234567');
      expect(html).toContain('390x844 (Mobile)');
      expect(html).toContain('Local-First (Browser)');
      expect(html).toContain('Demo Dataset Loaded');
      expect(html).toContain('auth-user-999');
      expect(html).toContain('2026-10-31T12:30:00.000Z');
    });

    it('strips CRLF characters from subject and caps message & diagnostics length in sendFeedbackEmail', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      mockSend.mockResolvedValueOnce({ data: { id: 'msg_sanitized' }, error: null });

      const res = await sendFeedbackEmail({
        category: 'bug',
        moduleRoute: '/rentals\r\nBcc: attacker@evil.com',
        message: 'X'.repeat(6200),
        diagnostics: {
          viewport: 'V'.repeat(700),
          storageMode: 'Local',
        },
      });

      expect(res.success).toBe(true);
      const callArgs = mockSend.mock.calls[0][0];
      expect(callArgs.subject).not.toMatch(/[\r\n]/);
      expect(callArgs.html).toContain('X'.repeat(5000));
      expect(callArgs.html).not.toContain('X'.repeat(5001));
      expect(callArgs.html).toContain('V'.repeat(500));
      expect(callArgs.html).not.toContain('V'.repeat(501));
    });
  });

  describe('5. Voice Note Attachments', () => {
    it('attaches decoded audio Buffer to Resend and renders Voice Note Attached badge without leaking base64', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      mockSend.mockResolvedValueOnce({ data: { id: 'msg_voice_1' }, error: null });

      const rawAudio = VALID_MP4_AUDIO;
      const base64 = rawAudio.toString('base64');

      const res = await sendFeedbackEmail({
        ...validPayload,
        message: '',
        voiceAttachment: {
          base64,
          mimeType: 'audio/mp4',
          filename: '../../secret-tenant-name.m4a',
          durationSec: 24,
          sizeBytes: rawAudio.length,
        },
      });

      expect(res.success).toBe(true);
      expect(mockSend).toHaveBeenCalledTimes(1);
      const sentArgs = mockSend.mock.calls[0][0];
      expect(sentArgs.subject).toContain('[Voice Note]');
      expect(sentArgs.attachments).toHaveLength(1);
      const generatedFilename = sentArgs.attachments[0].filename as string;
      expect(generatedFilename).toMatch(/^feedback-voice-\d{8}-\d{6}-[a-z0-9]{4}\.m4a$/);
      expect(generatedFilename).not.toContain('secret-tenant-name');
      expect(sentArgs.attachments[0].contentType).toBe('audio/mp4');
      expect(Buffer.isBuffer(sentArgs.attachments[0].content)).toBe(true);
      expect(sentArgs.attachments[0].content.equals(rawAudio)).toBe(true);
      expect(sentArgs.html).toContain('Voice Note Attached');
      expect(sentArgs.html).toContain('0:24');
      expect(sentArgs.html).toContain(generatedFilename);
      expect(sentArgs.html).not.toContain('secret-tenant-name');
      expect(sentArgs.html).not.toContain(base64);
    });

    it('rejects disallowed MIME types and oversized (>750 KB) voice attachments without calling Resend', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      const smallBase64 = Buffer.from('audio-data').toString('base64');

      const badMimeRes = await sendFeedbackEmail({
        ...validPayload,
        voiceAttachment: {
          base64: smallBase64,
          mimeType: 'audio/wav',
          filename: 'clip.wav',
          durationSec: 10,
          sizeBytes: 10,
        },
      });
      expect(badMimeRes.success).toBe(false);
      expect(badMimeRes.error).toContain('Unsupported voice note format');
      expect(mockSend).not.toHaveBeenCalled();

      const oversizedBase64 = Buffer.alloc(750 * 1024 + 4, 2).toString('base64');
      const oversizedRes = await sendFeedbackEmail({
        ...validPayload,
        voiceAttachment: {
          base64: oversizedBase64,
          mimeType: 'audio/webm',
          filename: 'feedback-voice-note.webm',
          durationSec: 55,
          sizeBytes: 750 * 1024 + 4,
        },
      });
      expect(oversizedRes.success).toBe(false);
      expect(oversizedRes.error).toContain('750 KB');
      expect(mockSend).not.toHaveBeenCalled();
    });

    it('rejects spoofed magic bytes and mismatched audio headers without calling Resend', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      const spoofedHtml = Buffer.from('<html><script>alert(1)</script></html>');

      const spoofRes = await sendFeedbackEmail({
        ...validPayload,
        voiceAttachment: {
          base64: spoofedHtml.toString('base64'),
          mimeType: 'audio/mp4',
          filename: 'evil.html',
          durationSec: 12,
          sizeBytes: spoofedHtml.length,
        },
      });
      expect(spoofRes.success).toBe(false);
      expect(spoofRes.error).toContain('header does not match');
      expect(mockSend).not.toHaveBeenCalled();

      const mismatchRes = await sendFeedbackEmail({
        ...validPayload,
        voiceAttachment: {
          base64: VALID_MP4_AUDIO.toString('base64'),
          mimeType: 'audio/webm',
          filename: 'clip.webm',
          durationSec: 12,
          sizeBytes: VALID_MP4_AUDIO.length,
        },
      });
      expect(mismatchRes.success).toBe(false);
      expect(mismatchRes.error).toContain('header does not match');
      expect(mockSend).not.toHaveBeenCalled();
    });

    it('accepts valid WebM and Ogg magic-byte headers', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      mockSend.mockResolvedValue({ data: { id: 'msg_ok' }, error: null });

      const webmRes = await sendFeedbackEmail({
        ...validPayload,
        voiceAttachment: {
          base64: VALID_WEBM_AUDIO.toString('base64'),
          mimeType: 'audio/webm;codecs=opus',
          filename: 'ignored.bin',
          durationSec: 8,
          sizeBytes: VALID_WEBM_AUDIO.length,
        },
      });
      expect(webmRes.success).toBe(true);
      const webmSent = mockSend.mock.calls[0][0];
      const webmFilename = webmSent.attachments[0].filename as string;
      expect(webmFilename).toMatch(/^feedback-voice-\d{8}-\d{6}-[a-z0-9]{4}\.webm$/);
      expect(webmFilename).not.toContain('ignored');
      expect(webmSent.html).toContain(webmFilename);

      const oggRes = await sendFeedbackEmail({
        ...validPayload,
        voiceAttachment: {
          base64: VALID_OGG_AUDIO.toString('base64'),
          mimeType: 'audio/ogg',
          filename: 'ignored.exe',
          durationSec: 9,
          sizeBytes: VALID_OGG_AUDIO.length,
        },
      });
      expect(oggRes.success).toBe(true);
      const oggSent = mockSend.mock.calls[1][0];
      const oggFilename = oggSent.attachments[0].filename as string;
      expect(oggFilename).toMatch(/^feedback-voice-\d{8}-\d{6}-[a-z0-9]{4}\.ogg$/);
      expect(oggFilename).not.toContain('ignored');
      expect(oggSent.html).toContain(oggFilename);
    });
  });

  describe('6. Route Redaction, Category/UserId Coercion, mailto Encoding & Rate Limiting', () => {
    it('redacts capability tokens in moduleRoute, coerces unknown category to ux, and caps userId', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      mockSend.mockResolvedValueOnce({ data: { id: 'msg_sec' }, error: null });

      const res = await sendFeedbackEmail({
        ...validPayload,
        category: 'injected_category',
        moduleRoute: '/invite/super-secret-token-999?email=owner@example.com#frag',
        userId: `bad\r\n-${'u'.repeat(100)}`,
      });

      expect(res.success).toBe(true);
      const sent = mockSend.mock.calls[0][0];
      expect(sent.subject).toBe('[SA Prop Hub Feedback] General UX Feedback — /invite/[redacted]');
      expect(sent.html).not.toContain('super-secret-token-999');
      expect(sent.html).not.toContain('owner@example.com');
      expect(sent.html).toContain('/invite/[redacted]');
      expect(sent.html).not.toContain('u'.repeat(65));
    });

    it('rejects %-smuggled email addresses in parseContactDetails and URL-encodes mailto recipient', () => {
      expect(parseContactDetails('alice%3Fcc=evil@example.com').email).toBeUndefined();
      expect(parseContactDetails('alice+tag@example.com').email).toBe('alice+tag@example.com');

      const html = generateFeedbackEmailHtml({
        ...validPayload,
        contactOptional: 'alice+tag@example.com',
      });
      expect(html).toContain('mailto:alice%2Btag%40example.com?subject=');
    });

    it('enforces rate limiting before voice validation and applies stricter 3/15m voice quota', async () => {
      process.env.RESEND_API_KEY = 're_test_key';
      process.env.ENABLE_FEEDBACK_RATE_LIMIT_IN_TEST = 'true';
      mockSend.mockResolvedValue({ data: { id: 'msg_rl' }, error: null });

      const headerLookup = new Map([
        ['x-vercel-forwarded-for', '198.51.100.77, 10.0.0.1'],
        ['x-forwarded-for', '203.0.113.1'],
      ]);
      mockHeaders.mockResolvedValue({
        get: (name: string) => headerLookup.get(name) ?? null,
      });

      const voicePayload: SendFeedbackEmailPayload = {
        ...validPayload,
        voiceAttachment: {
          base64: VALID_MP4_AUDIO.toString('base64'),
          mimeType: 'audio/mp4',
          filename: 'feedback-voice-note.m4a',
          durationSec: 10,
          sizeBytes: VALID_MP4_AUDIO.length,
        },
      };

      expect((await sendFeedbackEmail(voicePayload)).success).toBe(true);
      expect((await sendFeedbackEmail(voicePayload)).success).toBe(true);
      expect((await sendFeedbackEmail(voicePayload)).success).toBe(true);

      // 4th voice request with INVALID base64 must hit voice rate limit BEFORE base64 validation
      const fourthRes = await sendFeedbackEmail({
        ...validPayload,
        voiceAttachment: {
          base64: '!!!invalid-base64!!!',
          mimeType: 'audio/mp4',
          filename: 'feedback-voice-note.m4a',
          durationSec: 10,
          sizeBytes: 10,
        },
      });
      expect(fourthRes.success).toBe(false);
      expect(fourthRes.error).toContain('Voice feedback rate limit exceeded');

      // Typed feedback from the same IP is still allowed until general 10/15m cap
      const textRes = await sendFeedbackEmail(validPayload);
      expect(textRes.success).toBe(true);
    });
  });
});
