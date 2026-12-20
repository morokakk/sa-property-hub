import { describe, it, expect } from 'vitest';
import {
  MAX_VOICE_FEEDBACK_SECONDS,
  MAX_VOICE_FEEDBACK_BYTES,
  selectPreferredAudioMimeType,
  normalizeAudioMimeType,
  resolveVoiceFilename,
  formatRecordingDuration,
  buildVoiceNoteMessageSummary,
  validateVoiceAttachment,
} from '../voiceFeedback';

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
});
