/**
 * Pure voice-note feedback helpers, constants, and validation.
 * Works identically in browser and Node.js server environments with zero dependencies.
 */

export interface FeedbackVoiceAttachment {
  base64: string; // Raw base64 without `data:...;base64,` prefix
  mimeType: string; // Normalized base MIME (`audio/mp4` | `audio/webm` | `audio/ogg`)
  filename: string; // `feedback-voice-note.m4a` | `.webm` | `.ogg`
  durationSec: number; // Integer seconds (1..60)
  sizeBytes: number; // Decoded raw binary size in bytes
}

export interface FeedbackVoiceAttachmentMeta {
  filename: string;
  durationSec: number;
  mimeType: string;
  sizeBytes: number;
}

export const MAX_VOICE_FEEDBACK_SECONDS = 60;
export const MAX_VOICE_FEEDBACK_BYTES = 750 * 1024; // 750 KB binary cap
export const ALLOWED_VOICE_MIME_TYPES = ['audio/mp4', 'audio/webm', 'audio/ogg'] as const;

export type AllowedVoiceMimeType = (typeof ALLOWED_VOICE_MIME_TYPES)[number];

const PREFERRED_MIME_CANDIDATES = [
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/ogg',
] as const;

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_VOICE_MIME_TYPES);
const BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Selects the best supported MediaRecorder audio MIME type, preferring `audio/mp4`
 * first for broadest iOS Safari and desktop Outlook compatibility.
 */
export function selectPreferredAudioMimeType(
  isTypeSupported?: (mime: string) => boolean
): string {
  if (typeof isTypeSupported !== 'function') return '';
  for (const candidate of PREFERRED_MIME_CANDIDATES) {
    try {
      if (isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore runtime errors from strict browsers and continue checking fallbacks
    }
  }
  return '';
}

/**
 * Strips codec/parameters and normalizes common audio aliases to base MIME types.
 */
export function normalizeAudioMimeType(rawMime?: string | null): string {
  if (!rawMime || typeof rawMime !== 'string') return '';
  const base = rawMime.split(';')[0]?.trim().toLowerCase() || '';
  if (base === 'audio/x-m4a' || base === 'audio/m4a' || base === 'video/mp4') {
    return 'audio/mp4';
  }
  return base;
}

/**
 * Maps a MIME type to a clean, predictable attachment filename.
 */
export function resolveVoiceFilename(mimeType: string): string {
  const normalized = normalizeAudioMimeType(mimeType);
  if (normalized === 'audio/mp4') return 'feedback-voice-note.m4a';
  if (normalized === 'audio/ogg') return 'feedback-voice-note.ogg';
  return 'feedback-voice-note.webm';
}

/**
 * Formats integer recording seconds as `m:ss` (e.g., `0:24`, `1:00`).
 */
export function formatRecordingDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Builds the non-binary text summary stored in localStorage / Supabase / WhatsApp.
 */
export function buildVoiceNoteMessageSummary(
  typedMessage: string,
  durationSec: number
): string {
  const trimmed = (typedMessage || '').trim();
  const tag = `[Voice note attached — ${formatRecordingDuration(durationSec)}]`;
  return trimmed ? `${trimmed}\n\n${tag}` : tag;
}

function getDecodedBase64ByteLength(cleanBase64: string): number {
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return Buffer.from(cleanBase64, 'base64').length;
  }
  let padding = 0;
  if (cleanBase64.endsWith('==')) padding = 2;
  else if (cleanBase64.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((cleanBase64.length * 3) / 4) - padding);
}

/**
 * Strictly validates a voice-note attachment payload on both client and server.
 * Strips optional `data:...;base64,` URI prefixes and rejects disallowed MIME types,
 * corrupt/empty base64, invalid durations, or payloads exceeding `MAX_VOICE_FEEDBACK_BYTES`.
 */
export function validateVoiceAttachment(
  attachment: unknown
): { valid: true; normalized: FeedbackVoiceAttachment } | { valid: false; error: string } {
  if (!attachment || typeof attachment !== 'object' || Array.isArray(attachment)) {
    return { valid: false, error: 'Invalid voice note attachment payload.' };
  }

  const raw = attachment as Record<string, unknown>;
  const normalizedMime = normalizeAudioMimeType(
    typeof raw.mimeType === 'string' ? raw.mimeType : ''
  );

  if (!ALLOWED_MIME_SET.has(normalizedMime)) {
    return {
      valid: false,
      error: `Unsupported voice note format. Allowed types: ${ALLOWED_VOICE_MIME_TYPES.join(', ')}.`,
    };
  }

  const rawDuration = Number(raw.durationSec);
  if (!Number.isFinite(rawDuration) || rawDuration <= 0) {
    return {
      valid: false,
      error: 'Voice note duration must be greater than 0 seconds.',
    };
  }
  const roundedDuration = Math.round(rawDuration);
  if (roundedDuration <= 0 || roundedDuration > MAX_VOICE_FEEDBACK_SECONDS) {
    return {
      valid: false,
      error: `Voice note must be between 1 and ${MAX_VOICE_FEEDBACK_SECONDS} seconds.`,
    };
  }

  if (typeof raw.base64 !== 'string' || !raw.base64.trim()) {
    return { valid: false, error: 'Voice note audio payload is empty.' };
  }

  const cleanBase64 = raw.base64
    .trim()
    .replace(/^data:[^;,]+(?:;[^,]+)*;base64,/i, '')
    .replace(/\s+/g, '');

  if (!cleanBase64 || cleanBase64.length % 4 !== 0 || !BASE64_REGEX.test(cleanBase64)) {
    return { valid: false, error: 'Voice note audio data is corrupted or invalid base64.' };
  }

  const decodedBytes = getDecodedBase64ByteLength(cleanBase64);
  if (decodedBytes <= 0) {
    return { valid: false, error: 'Voice note audio payload is empty.' };
  }
  if (decodedBytes > MAX_VOICE_FEEDBACK_BYTES) {
    return {
      valid: false,
      error: 'Voice note exceeds the maximum allowed size of 750 KB. Please record a shorter clip.',
    };
  }

  return {
    valid: true,
    normalized: {
      base64: cleanBase64,
      mimeType: normalizedMime,
      filename: resolveVoiceFilename(normalizedMime),
      durationSec: roundedDuration,
      sizeBytes: decodedBytes,
    },
  };
}
