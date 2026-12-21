import { describe, it, expect } from 'vitest';
import {
  MAX_VOICE_FEEDBACK_SECONDS,
  MAX_VOICE_FEEDBACK_BYTES,
  MAX_VOICE_BASE64_CHARS,
  MAX_VOICE_RAW_BASE64_CHARS,
  VOICE_AUTOCUTOFF_BYTES,
  selectPreferredAudioMimeType,
  normalizeAudioMimeType,
  resolveVoiceFilename,
  generateUniqueVoiceFilename,
  formatRecordingDuration,
  buildVoiceNoteMessageSummary,
  hasValidVoiceMagicBytes,
  validateVoiceAttachment,
} from '../voiceFeedback';
import {
  coerceFeedbackCategory,
  extractFeedbackClientIp,
  formatConciseBrowserLabel,
  sanitizeFeedbackRoute,
  sanitizeFeedbackUserId,
} from '../sanitizeFeedbackRoute';

describe('voiceFeedback pure helper & validation', () => {
  it('selectPreferredAudioMimeType prefers audio/mp4 first then webm/ogg fallbacks', () => {
    expect(selectPreferredAudioMimeType(() => true)).toBe('audio/mp4');
    expect(
      selectPreferredAudioMimeType((mime) => mime !== 'audio/mp4')
    ).toBe('audio/webm;codecs=opus');
    expect(
      selectPreferredAudioMimeType((mime) => mime === 'audio/webm')
    ).toBe('audio/webm');
    expect(
      selectPreferredAudioMimeType((mime) => mime === 'audio/ogg;codecs=opus')
    ).toBe('audio/ogg;codecs=opus');
    expect(
      selectPreferredAudioMimeType((mime) => mime === 'audio/ogg')
    ).toBe('audio/ogg');
    expect(selectPreferredAudioMimeType(() => false)).toBe('');
    expect(selectPreferredAudioMimeType(undefined)).toBe('');
  });

  it('normalizes MIME types and maps clean attachment filenames', () => {
    expect(normalizeAudioMimeType('audio/webm;codecs=opus')).toBe('audio/webm');
    expect(normalizeAudioMimeType('audio/x-m4a')).toBe('audio/mp4');
    expect(normalizeAudioMimeType('AUDIO/OGG;codecs=opus')).toBe('audio/ogg');
    expect(normalizeAudioMimeType('')).toBe('');

    expect(resolveVoiceFilename('audio/mp4')).toBe('feedback-voice-note.m4a');
    expect(resolveVoiceFilename('audio/webm;codecs=opus')).toBe('feedback-voice-note.webm');
    expect(resolveVoiceFilename('audio/ogg')).toBe('feedback-voice-note.ogg');
  });

  it('generateUniqueVoiceFilename produces UTC, Windows-safe, unique, zero-PII filenames', () => {
    const fixedDate = new Date('2026-12-21T17:22:04.999Z');

    const mp4 = generateUniqueVoiceFilename('audio/mp4', fixedDate, '9c4b');
    expect(mp4).toBe('feedback-voice-20261221-172204-9c4b.m4a');
    expect(generateUniqueVoiceFilename('audio/x-m4a;codecs=mp4a.40.2', fixedDate, '9C4B')).toBe(
      'feedback-voice-20261221-172204-9c4b.m4a'
    );
    expect(generateUniqueVoiceFilename('audio/webm;codecs=opus', fixedDate, 'ab12')).toBe(
      'feedback-voice-20261221-172204-ab12.webm'
    );
    expect(generateUniqueVoiceFilename('audio/ogg', fixedDate, 'z9y0')).toBe(
      'feedback-voice-20261221-172204-z9y0.ogg'
    );

    // Invalid suffix falls back cleanly to a generated 4-char lowercase hex/alphanumeric suffix
    const fallbackName = generateUniqueVoiceFilename('audio/mp4', fixedDate, 'BAD!');
    expect(fallbackName).toMatch(/^feedback-voice-20261221-172204-[a-z0-9]{4}\.m4a$/);
    expect(fallbackName).not.toMatch(/[:\s/\\]/);

    // Generated filenames stay unique across calls and match strict POPIA-safe pattern
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const name = generateUniqueVoiceFilename('audio/mp4', fixedDate);
      expect(name).toMatch(/^feedback-voice-20261221-172204-[a-z0-9]{4}\.m4a$/);
      seen.add(name);
    }
    expect(seen.size).toBeGreaterThan(15);
  });

  it('formats durations as m:ss and builds clean text summaries', () => {
    expect(formatRecordingDuration(0)).toBe('0:00');
    expect(formatRecordingDuration(5)).toBe('0:05');
    expect(formatRecordingDuration(24)).toBe('0:24');
    expect(formatRecordingDuration(60)).toBe('1:00');
    expect(formatRecordingDuration(-10)).toBe('0:00');

    expect(buildVoiceNoteMessageSummary('', 24)).toBe('[Voice note attached — 0:24]');
    expect(buildVoiceNoteMessageSummary('Bond math looks off', 12)).toBe(
      'Bond math looks off\n\n[Voice note attached — 0:12]'
    );
  });

  it('validateVoiceAttachment accepts valid payloads and strips optional data URI prefix', () => {
    const sampleBytes = Buffer.from('mock-audio-payload-content');
    const res = validateVoiceAttachment({
      base64: `data:audio/mp4;base64,${sampleBytes.toString('base64')}`,
      mimeType: 'audio/mp4;codecs=mp4a.40.2',
      filename: 'ignored.bin',
      durationSec: 24,
      sizeBytes: sampleBytes.length,
    });

    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.normalized.mimeType).toBe('audio/mp4');
      expect(res.normalized.filename).toBe('feedback-voice-note.m4a');
      expect(res.normalized.durationSec).toBe(24);
      expect(res.normalized.sizeBytes).toBe(sampleBytes.length);
      expect(res.normalized.base64).toBe(sampleBytes.toString('base64'));
    }
  });

  it('validateVoiceAttachment rejects disallowed MIME types, bad duration, corrupt base64, and >750 KB payloads', () => {
    const smallBase64 = Buffer.from('audio-bytes').toString('base64');

    const badMime = validateVoiceAttachment({
      base64: smallBase64,
      mimeType: 'audio/wav',
      filename: 'clip.wav',
      durationSec: 10,
      sizeBytes: 11,
    });
    expect(badMime.valid).toBe(false);

    const pdfMime = validateVoiceAttachment({
      base64: smallBase64,
      mimeType: 'application/pdf',
      filename: 'doc.pdf',
      durationSec: 10,
      sizeBytes: 11,
    });
    expect(pdfMime.valid).toBe(false);

    const zeroDuration = validateVoiceAttachment({
      base64: smallBase64,
      mimeType: 'audio/webm',
      filename: 'clip.webm',
      durationSec: 0,
      sizeBytes: 11,
    });
    expect(zeroDuration.valid).toBe(false);

    const longDuration = validateVoiceAttachment({
      base64: smallBase64,
      mimeType: 'audio/webm',
      filename: 'clip.webm',
      durationSec: MAX_VOICE_FEEDBACK_SECONDS + 1,
      sizeBytes: 11,
    });
    expect(longDuration.valid).toBe(false);

    const badBase64 = validateVoiceAttachment({
      base64: 'not-valid-base64!!!',
      mimeType: 'audio/webm',
      filename: 'clip.webm',
      durationSec: 5,
      sizeBytes: 10,
    });
    expect(badBase64.valid).toBe(false);

    const oversized = Buffer.alloc(MAX_VOICE_FEEDBACK_BYTES + 1, 1).toString('base64');
    const tooLarge = validateVoiceAttachment({
      base64: oversized,
      mimeType: 'audio/mp4',
      filename: 'feedback-voice-note.m4a',
      durationSec: 60,
      sizeBytes: MAX_VOICE_FEEDBACK_BYTES + 1,
    });
    expect(tooLarge.valid).toBe(false);
    if (!tooLarge.valid) {
      expect(tooLarge.error).toContain('750 KB');
    }
  });

  it('rejects oversized raw/clean base64 strings before regex or buffer allocation', () => {
    expect(VOICE_AUTOCUTOFF_BYTES).toBe(660 * 1024);
    expect(VOICE_AUTOCUTOFF_BYTES).toBeLessThan(MAX_VOICE_FEEDBACK_BYTES);

    const rawTooLong = `data:audio/mp4;base64,${'A'.repeat(MAX_VOICE_RAW_BASE64_CHARS)}`;
    const resRaw = validateVoiceAttachment({
      base64: rawTooLong,
      mimeType: 'audio/mp4',
      filename: 'clip.m4a',
      durationSec: 15,
      sizeBytes: 100,
    });
    expect(resRaw.valid).toBe(false);
    if (!resRaw.valid) {
      expect(resRaw.error).toContain('750 KB');
    }

    const cleanTooLong = 'A'.repeat(MAX_VOICE_BASE64_CHARS + 4);
    const resClean = validateVoiceAttachment({
      base64: cleanTooLong,
      mimeType: 'audio/webm',
      filename: 'clip.webm',
      durationSec: 15,
      sizeBytes: 100,
    });
    expect(resClean.valid).toBe(false);
    if (!resClean.valid) {
      expect(resClean.error).toContain('750 KB');
    }
  });

  it('hasValidVoiceMagicBytes verifies MP4, WebM, and Ogg signatures and rejects spoofs', () => {
    const mp4Bytes = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);
    const webmBytes = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00]);
    const oggBytes = Buffer.from([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02, 0x00, 0x00]);
    const htmlBytes = Buffer.from('<html><script>alert(1)</script></html>');
    const pdfBytes = Buffer.from('%PDF-1.7 fake payload');

    expect(hasValidVoiceMagicBytes(mp4Bytes, 'audio/mp4')).toBe(true);
    expect(hasValidVoiceMagicBytes(mp4Bytes, 'audio/x-m4a;codecs=mp4a.40.2')).toBe(true);
    expect(hasValidVoiceMagicBytes(webmBytes, 'audio/webm;codecs=opus')).toBe(true);
    expect(hasValidVoiceMagicBytes(oggBytes, 'audio/ogg')).toBe(true);

    // Mismatched MIME / container headers
    expect(hasValidVoiceMagicBytes(mp4Bytes, 'audio/webm')).toBe(false);
    expect(hasValidVoiceMagicBytes(webmBytes, 'audio/ogg')).toBe(false);
    expect(hasValidVoiceMagicBytes(oggBytes, 'audio/mp4')).toBe(false);

    // Spoofed non-audio headers
    expect(hasValidVoiceMagicBytes(htmlBytes, 'audio/mp4')).toBe(false);
    expect(hasValidVoiceMagicBytes(htmlBytes, 'audio/webm')).toBe(false);
    expect(hasValidVoiceMagicBytes(pdfBytes, 'audio/ogg')).toBe(false);
    expect(hasValidVoiceMagicBytes(Buffer.from('short'), 'audio/mp4')).toBe(false);
    expect(hasValidVoiceMagicBytes(mp4Bytes, 'audio/wav')).toBe(false);
  });
});

describe('sanitizeFeedbackRoute & feedback security helpers', () => {
  it('preserves static routes while stripping query strings, hashes, and CRLF', () => {
    expect(sanitizeFeedbackRoute('/')).toBe('/');
    expect(sanitizeFeedbackRoute('')).toBe('/');
    expect(sanitizeFeedbackRoute(null)).toBe('/');
    expect(sanitizeFeedbackRoute('/rentals')).toBe('/rentals');
    expect(sanitizeFeedbackRoute('/statement')).toBe('/statement');
    expect(sanitizeFeedbackRoute('/developments?tab=finance#section-2')).toBe('/developments');
    expect(sanitizeFeedbackRoute('/rentals\r\nBcc: attacker@evil.com')).toBe('/rentals Bcc: attacker@evil.com');
    expect(sanitizeFeedbackRoute('https://moremelaproperties.co.za/flips?secret=123#top')).toBe('/flips');
  });

  it('redacts capability-token path segments, UUIDs, hex, and opaque base64url tokens', () => {
    expect(sanitizeFeedbackRoute('/invite/super-secret-token-12345')).toBe('/invite/[redacted]');
    expect(sanitizeFeedbackRoute('/invite/abc?token=xyz')).toBe('/invite/[redacted]');
    expect(sanitizeFeedbackRoute('/statement/lease-abc-123')).toBe('/statement/[redacted]');
    expect(sanitizeFeedbackRoute('/deal-room/my-room-token/subpage')).toBe('/deal-room/[redacted]/[redacted]');
    expect(
      sanitizeFeedbackRoute('/rentals/11111111-2222-4333-8444-555555555555/edit')
    ).toBe('/rentals/[redacted]/edit');
    expect(sanitizeFeedbackRoute('/share/0123456789abcdef0123456789abcdef')).toBe('/share/[redacted]');
    expect(sanitizeFeedbackRoute('/verify/AbCdEfGhIjKlMnOpQrStUvWxYz')).toBe('/verify/[redacted]');
    expect(sanitizeFeedbackRoute(`/rentals/${'a'.repeat(260)}`).length).toBeLessThanOrEqual(200);
  });

  it('coerces categories, sanitizes userId, extracts IP precedence, and labels browsers concisely', () => {
    expect(coerceFeedbackCategory('bug')).toBe('bug');
    expect(coerceFeedbackCategory('feature')).toBe('feature');
    expect(coerceFeedbackCategory('data_math')).toBe('data_math');
    expect(coerceFeedbackCategory('ux')).toBe('ux');
    expect(coerceFeedbackCategory('__proto__')).toBe('ux');
    expect(coerceFeedbackCategory('arbitrary_category')).toBe('ux');
    expect(coerceFeedbackCategory(null)).toBe('ux');

    expect(sanitizeFeedbackUserId('11111111-2222-4333-8444-555555555555')).toBe(
      '11111111-2222-4333-8444-555555555555'
    );
    expect(sanitizeFeedbackUserId(`user\r\n-${'x'.repeat(100)}`)?.length).toBe(64);
    expect(sanitizeFeedbackUserId('   ')).toBeNull();

    const headerMap = (obj: Record<string, string>) => (name: string) => obj[name] ?? null;
    expect(
      extractFeedbackClientIp(
        headerMap({
          'x-vercel-forwarded-for': '203.0.113.10, 10.0.0.1',
          'x-real-ip': '198.51.100.2',
          'x-forwarded-for': '192.0.2.5',
        })
      )
    ).toBe('203.0.113.10');
    expect(
      extractFeedbackClientIp(
        headerMap({
          'x-real-ip': '198.51.100.2',
          'x-forwarded-for': '192.0.2.5',
        })
      )
    ).toBe('198.51.100.2');
    expect(
      extractFeedbackClientIp(headerMap({ 'x-forwarded-for': '192.0.2.5, 10.0.0.2' }))
    ).toBe('192.0.2.5');
    expect(extractFeedbackClientIp(headerMap({}))).toBe('unknown-client');

    expect(
      formatConciseBrowserLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36')
    ).toBe('Chrome · Windows');
    expect(
      formatConciseBrowserLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1')
    ).toBe('Safari · iOS');
    expect(
      formatConciseBrowserLabel('Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0')
    ).toBe('Firefox · Linux');
  });
});
