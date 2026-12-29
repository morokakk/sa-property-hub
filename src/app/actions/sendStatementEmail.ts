'use server';

import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { generateStatementEmailHtml } from '@/lib/email/statementEmailTemplate';
import { formatMonthLabel } from '@/lib/calculations/arrears';
import { StatementBankingDetails } from '@/types';
import { checkPersistentRateLimit } from '@/lib/security/persistentRateLimit';
import { extractFeedbackClientIp } from '@/lib/feedback/sanitizeFeedbackRoute';
import { sanitizeTrustedStatementUrl } from '@/lib/url/resolveTrustedAppOrigin';
import { isDemoLeaseId, isDemoRentalProperty } from '@/lib/db/mergePortfolioState';

export interface SendStatementEmailPayload {
  to: string;
  tenantName?: string;
  propertyName: string;
  unitName?: string;
  billingPeriod: string;
  totalAmountDueFormatted: string;
  statementUrl: string;
  pdfBase64: string;
  landlordName?: string;
  remainingLeaseTerm?: string;
  bankingDetails?: StatementBankingDetails;
  propertyId?: string;
  leaseId?: string;
  accessToken?: string;
}

export interface SendStatementEmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
  errorCode?: 'AUTH_REQUIRED';
}

function extractStatementPathToken(trustedUrl: string): string | null {
  try {
    const pathname = new URL(trustedUrl).pathname.replace(/\/+$/, '');
    const match = pathname.match(/^\/statement\/([^/]+)$/i);
    if (!match?.[1]) return null;
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

const RATE_LIMIT_WINDOW_SECONDS = 60 * 60; // 1 hour
const MAX_REQUESTS_PER_WINDOW = 5;
const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
const EMAIL_REGEX = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/**
 * Server Action for sending tenant statements via Resend with PDF attachment.
 */
export async function sendStatementEmail(
  payload: SendStatementEmailPayload
): Promise<SendStatementEmailResult> {
  try {
    const {
      to,
      tenantName,
      propertyName,
      unitName,
      billingPeriod,
      totalAmountDueFormatted,
      statementUrl,
      pdfBase64,
      landlordName,
      remainingLeaseTerm,
      bankingDetails,
    } = payload;

    const shouldEnforceRateLimit =
      process.env.NODE_ENV !== 'test' || process.env.ENABLE_STATEMENT_RATE_LIMIT_IN_TEST === 'true';

    if (shouldEnforceRateLimit) {
      let clientIp = 'unknown-client';
      try {
        const { headers } = await import('next/headers');
        const headerList = await headers();
        clientIp = extractFeedbackClientIp((name) => headerList.get(name));
      } catch {
        // Fallback when headers context is unavailable
      }

      const rateLimit = await checkPersistentRateLimit({
        bucketKey: `statement:${clientIp}`,
        maxRequests: MAX_REQUESTS_PER_WINDOW,
        windowSeconds: RATE_LIMIT_WINDOW_SECONDS,
      });

      if (!rateLimit.allowed) {
        return {
          success: false,
          error: 'Rate limit exceeded or invalid PDF format',
        };
      }
    }

    if (!to || !to.trim()) {
      return {
        success: false,
        error: 'Tenant email address is required.',
      };
    }

    const trimmedTo = to.trim();
    if (/[\r\n]/.test(to) || !EMAIL_REGEX.test(trimmedTo)) {
      return {
        success: false,
        error: 'Invalid tenant email address format.',
      };
    }

    if (billingPeriod && /[\r\n]/.test(billingPeriod)) {
      return {
        success: false,
        error: 'Invalid billing period format.',
      };
    }

    if (!pdfBase64 || !pdfBase64.trim()) {
      return {
        success: false,
        error: 'Statement PDF payload is missing or empty.',
      };
    }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      return {
        success: false,
        error:
          'Resend API key is not configured. Please set RESEND_API_KEY in your environment variables.',
      };
    }

    const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
    const displayPeriod = /^\d{4}-\d{2}$/.test((billingPeriod || '').trim())
      ? formatMonthLabel(billingPeriod.trim())
      : (billingPeriod || 'Statement').trim();

    const sanitizedPeriod = displayPeriod
      .replace(/\s+/g, '_')
      .replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `Statement_${sanitizedPeriod}.pdf`;

    // Strip data URI scheme prefix if present
    const cleanBase64 = pdfBase64
      .replace(/^data:application\/pdf;[^,]*,/, '')
      .replace(/\s+/g, '');

    if (cleanBase64.length > Math.ceil((MAX_PDF_BYTES * 4) / 3) + 16) {
      return {
        success: false,
        error: 'Statement PDF exceeds the maximum allowed size of 10 MB.',
      };
    }

    const pdfBuffer = Buffer.from(cleanBase64, 'base64');

    if (pdfBuffer.length === 0) {
      return {
        success: false,
        error: 'Statement PDF payload is invalid or empty.',
      };
    }

    if (pdfBuffer.length > MAX_PDF_BYTES) {
      return {
        success: false,
        error: 'Statement PDF exceeds the maximum allowed size of 10 MB.',
      };
    }

    // Enforce PDF format validation: verify %PDF- magic bytes
    if (pdfBuffer.length < 5 || !pdfBuffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
      return {
        success: false,
        error: 'Rate limit exceeded or invalid PDF format',
      };
    }

    let trustedStatementUrl = '';
    if (statementUrl && statementUrl.trim()) {
      const sanitized = sanitizeTrustedStatementUrl(statementUrl);
      if (!sanitized) {
        return {
          success: false,
          error: 'Invalid statement URL. Must be a trusted same-origin /statement/ link.',
        };
      }
      trustedStatementUrl = sanitized;
    }

    const pathToken = trustedStatementUrl ? extractStatementPathToken(trustedStatementUrl) : null;
    const isStockDemoStatement =
      Boolean(pathToken && isDemoLeaseId(pathToken)) &&
      (!payload.propertyId || isDemoRentalProperty(payload.propertyId)) &&
      (!payload.leaseId || isDemoLeaseId(payload.leaseId));

    if (!isStockDemoStatement) {
      const token = typeof payload.accessToken === 'string' ? payload.accessToken.trim() : '';
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

      if (!token || !supabaseUrl || !anonKey) {
        return {
          success: false,
          errorCode: 'AUTH_REQUIRED',
          error: 'Sign in is required to email statements for non-demo properties.',
        };
      }

      const supabase = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: userData, error: userError } = await supabase.auth.getUser(token);
      if (userError || !userData?.user) {
        return {
          success: false,
          errorCode: 'AUTH_REQUIRED',
          error: 'Sign in is required to email statements for non-demo properties.',
        };
      }
    }

    const subject = `Your Monthly Rental & Utility Statement - ${displayPeriod}`.replace(/[\r\n]+/g, ' ').trim();

    const html = generateStatementEmailHtml({
      tenantName,
      propertyName,
      unitName,
      billingPeriod: displayPeriod,
      totalAmountDueFormatted,
      statementUrl: trustedStatementUrl,
      landlordName,
      filename,
      remainingLeaseTerm,
      bankingDetails,
    });

    const resend = new Resend(apiKey);
    const { data, error } = await resend.emails.send({
      from: fromEmail,
      to: trimmedTo,
      subject,
      html,
      attachments: [
        {
          filename,
          content: pdfBuffer,
        },
      ],
    });

    if (error) {
      return {
        success: false,
        error: error.message || 'Failed to send statement email.',
      };
    }

    return {
      success: true,
      messageId: data?.id,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'An unexpected error occurred while sending email.',
    };
  }
}
