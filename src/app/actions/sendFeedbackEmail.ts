'use server';

import { Resend } from 'resend';
import {
  generateFeedbackEmailHtml,
  FEEDBACK_CATEGORY_LABELS,
  SendFeedbackEmailPayload,
} from '@/lib/feedback/feedbackEmailTemplate';
import {
  MAX_VOICE_FEEDBACK_BYTES,
  buildVoiceNoteMessageSummary,
  generateUniqueVoiceFilename,
  hasValidVoiceMagicBytes,
  validateVoiceAttachment,
  type FeedbackVoiceAttachment,
  type FeedbackVoiceAttachmentMeta,
} from '@/lib/feedback/voiceFeedback';
import {
  coerceFeedbackCategory,
  extractFeedbackClientIp,
  sanitizeFeedbackRoute,
  sanitizeFeedbackUserId,
} from '@/lib/feedback/sanitizeFeedbackRoute';

export type {
  FeedbackDiagnosticsPayload,
  SendFeedbackEmailPayload,
} from '@/lib/feedback/feedbackEmailTemplate';

export interface SendFeedbackEmailResult {
  success: boolean;
  skipped?: boolean;
  messageId?: string;
  error?: string;
}

// In-memory rate limiting maps (IP/client -> timestamp array)
const rateLimitMap = new Map<string, number[]>();
const voiceRateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_REQUESTS_PER_WINDOW = 10;
const MAX_VOICE_REQUESTS_PER_WINDOW = 3;
const MAX_RATE_LIMIT_KEYS = 500;
const MAX_MESSAGE_LENGTH = 5000;
const MAX_DIAGNOSTIC_VALUE_LENGTH = 500;
const MAX_DIAGNOSTICS_KEYS = 10;

function pruneRateLimitMap(map: Map<string, number[]>, now: number): void {
  for (const [key, timestamps] of map.entries()) {
    const valid = timestamps.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
    if (valid.length === 0) {
      map.delete(key);
    } else if (valid.length !== timestamps.length) {
      map.set(key, valid);
    }
  }
  while (map.size >= MAX_RATE_LIMIT_KEYS) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

function sanitizeDiagnostics(
  diagnostics?: SendFeedbackEmailPayload['diagnostics']
): SendFeedbackEmailPayload['diagnostics'] {
  if (!diagnostics || typeof diagnostics !== 'object') return undefined;
  const clean: Record<string, unknown> = {};
  let count = 0;
  for (const [key, value] of Object.entries(diagnostics)) {
    if (count >= MAX_DIAGNOSTICS_KEYS) break;
    if (typeof value === 'string') {
      clean[key] = value.slice(0, MAX_DIAGNOSTIC_VALUE_LENGTH);
    } else if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
      clean[key] = value;
    }
    count += 1;
  }
  return clean as SendFeedbackEmailPayload['diagnostics'];
}

/**
 * Server action to dispatch instant transactional feedback email via Resend.
 * Fails gracefully (never crashes client) if Resend API key is unconfigured.
 */
export async function sendFeedbackEmail(
  payload: SendFeedbackEmailPayload
): Promise<SendFeedbackEmailResult> {
  try {
    const { category, moduleRoute, message } = payload;
    const hasVoiceAttachment =
      payload.voiceAttachment !== undefined && payload.voiceAttachment !== null;

    // Rate limiting guard runs FIRST before any base64 validation or Buffer allocation
    const shouldEnforceRateLimit =
      process.env.NODE_ENV !== 'test' || process.env.ENABLE_FEEDBACK_RATE_LIMIT_IN_TEST === 'true';

    if (shouldEnforceRateLimit) {
      let clientIp = 'unknown-client';
      try {
        const { headers } = await import('next/headers');
        const headerList = await headers();
        clientIp = extractFeedbackClientIp((name) => headerList.get(name));
      } catch {
        // Fallback when headers context is unavailable
      }

      const now = Date.now();
      pruneRateLimitMap(rateLimitMap, now);
      pruneRateLimitMap(voiceRateLimitMap, now);

      const timestamps = (rateLimitMap.get(clientIp) || []).filter(
        (ts) => now - ts < RATE_LIMIT_WINDOW_MS
      );

      if (timestamps.length >= MAX_REQUESTS_PER_WINDOW) {
        return {
          success: false,
          error: 'Rate limit exceeded. Please wait a few minutes before submitting additional feedback.',
        };
      }

      const voiceTimestamps = hasVoiceAttachment
        ? (voiceRateLimitMap.get(clientIp) || []).filter(
            (ts) => now - ts < RATE_LIMIT_WINDOW_MS
          )
        : [];

      if (hasVoiceAttachment && voiceTimestamps.length >= MAX_VOICE_REQUESTS_PER_WINDOW) {
        return {
          success: false,
          error: 'Voice feedback rate limit exceeded. Please wait a few minutes or submit typed feedback instead.',
        };
      }

      timestamps.push(now);
      rateLimitMap.set(clientIp, timestamps);
      if (hasVoiceAttachment) {
        voiceTimestamps.push(now);
        voiceRateLimitMap.set(clientIp, voiceTimestamps);
      }
    }

    let validatedVoice: FeedbackVoiceAttachment | null = null;
    let decodedVoiceBuffer: Buffer | null = null;
    if (hasVoiceAttachment) {
      const voiceCheck = validateVoiceAttachment(payload.voiceAttachment);
      if (!voiceCheck.valid) {
        return {
          success: false,
          error: voiceCheck.error,
        };
      }
      validatedVoice = voiceCheck.normalized;

      // Single server-side base64 decode + container magic-byte verification
      decodedVoiceBuffer = Buffer.from(validatedVoice.base64, 'base64');
      if (
        decodedVoiceBuffer.length <= 0 ||
        decodedVoiceBuffer.length > MAX_VOICE_FEEDBACK_BYTES
      ) {
        return {
          success: false,
          error: 'Voice note exceeds the maximum allowed size of 750 KB. Please record a shorter clip.',
        };
      }
      if (!hasValidVoiceMagicBytes(decodedVoiceBuffer, validatedVoice.mimeType)) {
        return {
          success: false,
          error: 'Voice note audio header does not match its declared format.',
        };
      }
    }

    const trimmedMessage = typeof message === 'string' ? message.trim() : '';
    if (!trimmedMessage && !validatedVoice) {
      return {
        success: false,
        error: 'Feedback message is required.',
      };
    }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      // Gracefully skip when RESEND_API_KEY is absent
      return {
        success: false,
        skipped: true,
        error: 'Resend API key is not configured. Feedback recorded without email alert.',
      };
    }

    const recipient = process.env.FEEDBACK_NOTIFY_EMAIL || 'morokakk@outlook.com';
    const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
    const safeCategory = coerceFeedbackCategory(category);
    const safeCategoryLabel = FEEDBACK_CATEGORY_LABELS[safeCategory];
    const safeRoute = sanitizeFeedbackRoute(moduleRoute);
    const safeUserId = sanitizeFeedbackUserId(payload.userId);
    const voiceSubjectTag = validatedVoice ? ' [Voice Note]' : '';
    const subject = `[SA Prop Hub Feedback]${voiceSubjectTag} ${safeCategoryLabel} — ${safeRoute}`.replace(/[\r\n]+/g, ' ').trim();

    const effectiveMessage =
      validatedVoice && !trimmedMessage
        ? buildVoiceNoteMessageSummary('', validatedVoice.durationSec)
        : trimmedMessage;

    const uniqueVoiceFilename =
      validatedVoice && decodedVoiceBuffer
        ? generateUniqueVoiceFilename(validatedVoice.mimeType)
        : null;

    const voiceAttachmentMeta: FeedbackVoiceAttachmentMeta | null =
      validatedVoice && uniqueVoiceFilename
        ? {
            filename: uniqueVoiceFilename,
            durationSec: validatedVoice.durationSec,
            mimeType: validatedVoice.mimeType,
            sizeBytes: decodedVoiceBuffer?.length ?? validatedVoice.sizeBytes,
          }
        : null;

    const sanitizedPayload: SendFeedbackEmailPayload = {
      ...payload,
      category: safeCategory,
      moduleRoute: safeRoute,
      userId: safeUserId,
      message: effectiveMessage.slice(0, MAX_MESSAGE_LENGTH),
      contactOptional:
        typeof payload.contactOptional === 'string'
          ? payload.contactOptional.slice(0, 300)
          : payload.contactOptional,
      diagnostics: sanitizeDiagnostics(payload.diagnostics),
      voiceAttachment: null,
      voiceAttachmentMeta,
    };

    const html = generateFeedbackEmailHtml(sanitizedPayload);

    const resend = new Resend(apiKey);
    const { data, error } = await resend.emails.send({
      from: fromEmail,
      to: recipient.trim(),
      subject,
      html,
      ...(validatedVoice && decodedVoiceBuffer && uniqueVoiceFilename
        ? {
            attachments: [
              {
                filename: uniqueVoiceFilename,
                content: decodedVoiceBuffer,
                contentType: validatedVoice.mimeType,
              },
            ],
          }
        : {}),
    });

    if (error) {
      return {
        success: false,
        error: error.message || 'Failed to dispatch feedback notification email.',
      };
    }

    return {
      success: true,
      messageId: data?.id,
    };
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : 'Unexpected feedback email error';
    return {
      success: false,
      error: errorMessage,
    };
  }
}
