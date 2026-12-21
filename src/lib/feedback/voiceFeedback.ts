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
export const MAX_VOICE_BASE64_CHARS = Math.ceil((MAX_VOICE_FEEDBACK_BYTES * 4) / 3) + 4;
export const MAX_VOICE_RAW_BASE64_CHARS = MAX_VOICE_BASE64_CHARS + 256;
export const VOICE_AUTOCUTOFF_BYTES = 660 * 1024; // Auto-stop headroom under 750 KB limit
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

const VALID_RANDOM_SUFFIX_REGEX = /^[a-z0-9]{4}$/;

/**
 * Resolves a safe file extension strictly from a normalized audio MIME type.
 */
function resolveVoiceExtension(mimeType: string): 'm4a' | 'webm' | 'ogg' {
  const normalized = normalizeAudioMimeType(mimeType);
  if (normalized === 'audio/mp4') return 'm4a';
  if (normalized === 'audio/ogg') return 'ogg';
  return 'webm';
}

function generateRandomVoiceSuffix(): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    const bytes = new Uint8Array(2);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.floor(Math.random() * 0x10000)
    .toString(16)
    .padStart(4, '0');
}

/**
 * Maps a MIME type to a clean, predictable attachment filename.
 */
export function resolveVoiceFilename(mimeType: string): string {
  return `feedback-voice-note.${resolveVoiceExtension(mimeType)}`;
}

/**
 * Generates a unique, Windows/macOS/mobile-safe, POPIA-safe voice-note filename:
 * `feedback-voice-YYYYMMDD-HHMMSS-xxxx.{m4a|webm|ogg}` (strictly UTC, zero PII).
 */
export function generateUniqueVoiceFilename(
  mimeType: string,
  now?: Date,
  randomSuffix?: string
): string {
  const ext = resolveVoiceExtension(mimeType);
  const date = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const yyyy = String(date.getUTCFullYear()).padStart(4, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const min = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');

  const candidateSuffix =
    typeof randomSuffix === 'string' ? randomSuffix.trim().toLowerCase() : '';
  const suffix = VALID_RANDOM_SUFFIX_REGEX.test(candidateSuffix)
    ? candidateSuffix
    : generateRandomVoiceSuffix();

  return `feedback-voice-${yyyy}${mm}${dd}-${hh}${min}${ss}-${suffix}.${ext}`;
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
  let padding = 0;
  if (cleanBase64.endsWith('==')) padding = 2;
  else if (cleanBase64.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((cleanBase64.length * 3) / 4) - padding);
}

/**
 * Checks container magic bytes of a decoded audio buffer against its normalized MIME type
 * to reject disguised non-audio payloads (e.g. HTML/SVG/PDF/executables).
 */
export function hasValidVoiceMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  const normalized = normalizeAudioMimeType(mimeType);
  if (normalized === 'audio/mp4') {
    // ISO BMFF / MP4 / M4A: ASCII "ftyp" at byte offsets 4..7
    return (
      bytes.length >= 8 &&
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70
    );
  }
  if (normalized === 'audio/webm') {
    // EBML header: 0x1A 0x45 0xDF 0xA3 at byte offsets 0..3
    return (
      bytes.length >= 4 &&
      bytes[0] === 0x1a &&
      bytes[1] === 0x45 &&
      bytes[2] === 0xdf &&
      bytes[3] === 0xa3
    );
  }
  if (normalized === 'audio/ogg') {
    // Ogg capture pattern: ASCII "OggS" at byte offsets 0..3
    return (
      bytes.length >= 4 &&
      bytes[0] === 0x4f &&
      bytes[1] === 0x67 &&
      bytes[2] === 0x67 &&
      bytes[3] === 0x53
    );
  }
  return false;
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

  // Pre-allocation guard before any regex replace or decode work
  if (raw.base64.length > MAX_VOICE_RAW_BASE64_CHARS) {
    return {
      valid: false,
      error: 'Voice note exceeds the maximum allowed size of 750 KB. Please record a shorter clip.',
    };
  }

  const cleanBase64 = raw.base64
    .trim()
    .replace(/^data:[^;,]+(?:;[^,]+)*;base64,/i, '')
    .replace(/\s+/g, '');

  if (cleanBase64.length > MAX_VOICE_BASE64_CHARS) {
    return {
      valid: false,
      error: 'Voice note exceeds the maximum allowed size of 750 KB. Please record a shorter clip.',
    };
  }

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
