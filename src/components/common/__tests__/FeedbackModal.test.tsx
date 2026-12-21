import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import fs from 'fs';
import path from 'path';
import { renderToString } from 'react-dom/server';
import FeedbackModal from '../FeedbackModal';

vi.mock('next/navigation', () => ({
  usePathname: () => '/rentals',
}));

describe('FeedbackModal Component Rendering', () => {
  it('returns null when isOpen is false', () => {
    const html = renderToString(
      <FeedbackModal isOpen={false} onClose={() => {}} />
    );
    expect(html).toBe('');
  });

  it('renders modal dialog and responsive container when isOpen is true', () => {
    const html = renderToString(
      <FeedbackModal isOpen={true} onClose={() => {}} />
    );

    // Accessibility and container attributes
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('data-testid="feedback-modal-container"');

    // Title and branding
    expect(html).toContain('Feedback &amp; Ideas');
    expect(html).toContain('Help improve South African property investing workflows.');

    // 4 standard categories
    expect(html).toContain('Bug / Issue');
    expect(html).toContain('Feature Request');
    expect(html).toContain('SA Tax / Math');
    expect(html).toContain('General UX');

    // Controls
    expect(html).toContain('data-testid="feedback-message-textarea"');
    expect(html).toContain('data-testid="feedback-submit-button"');
    expect(html).toContain('data-testid="feedback-whatsapp-button"');

    // Diagnostics indicator
    expect(html).toContain('Auto Diagnostics Attached');
    expect(html).toContain('POPIA Safe');
  });

  it('pre-selects current module route from pathname', () => {
    const html = renderToString(
      <FeedbackModal isOpen={true} onClose={() => {}} />
    );
    expect(html).toContain('Rental Portfolio (/rentals)');
  });

  it('respects initialCategory and initialModuleRoute overrides', () => {
    const html = renderToString(
      <FeedbackModal
        isOpen={true}
        onClose={() => {}}
        initialCategory="data_math"
        initialModuleRoute="/flips"
      />
    );
    expect(html).toContain('Buy-and-Flip BoQ (/flips)');
    // Active category card receives highlighted style
    expect(html).toContain('bg-emerald-950/60');
  });

  it('renders Type | Voice Note segmented toggle on the feedback message row', () => {
    const html = renderToString(
      <FeedbackModal isOpen={true} onClose={() => {}} />
    );
    expect(html).toContain('data-testid="feedback-mode-text"');
    expect(html).toContain('data-testid="feedback-mode-voice"');
    expect(html).toContain('Type');
    expect(html).toContain('Voice Note');
  });

  it('renders Voice Note idle state, unsupported Amber fallback notice, and recorded preview state', () => {
    const idleHtml = renderToString(
      <FeedbackModal
        isOpen={true}
        onClose={() => {}}
        initialInputMode="voice"
      />
    );
    expect(idleHtml).toContain('data-testid="feedback-record-btn"');
    expect(idleHtml).toContain('Record Voice Note');
    expect(idleHtml).toContain('Up to 60 seconds');
    expect(idleHtml).toContain('Attached to your feedback email');
    expect(idleHtml).toContain('data-testid="feedback-voice-privacy-notice"');
    expect(idleHtml).toContain(
      'Audio is emailed only to our team to review your feedback — please avoid sharing sensitive tenant or client details.'
    );

    const unsupportedHtml = renderToString(
      <FeedbackModal
        isOpen={true}
        onClose={() => {}}
        initialInputMode="voice"
        initialVoiceUnsupported={true}
      />
    );
    expect(unsupportedHtml).toContain('data-testid="feedback-voice-unsupported"');
    expect(unsupportedHtml).toContain('data-testid="feedback-switch-to-typing-btn"');
    expect(unsupportedHtml).toContain('Switch to Typing');

    const previewHtml = renderToString(
      <FeedbackModal
        isOpen={true}
        onClose={() => {}}
        initialInputMode="voice"
        initialVoiceAttachment={{
          base64: Buffer.from('mock-audio').toString('base64'),
          mimeType: 'audio/mp4',
          filename: 'feedback-voice-note.m4a',
          durationSec: 24,
          sizeBytes: 10,
        }}
      />
    );
    expect(previewHtml).toContain('data-testid="feedback-voice-preview"');
    expect(previewHtml).toContain('Voice Note Ready');
    expect(previewHtml).toContain('0:24');
    expect(previewHtml).toContain('<audio');
    expect(previewHtml).toContain('data-testid="feedback-rerecord-btn"');
    expect(previewHtml).toContain('data-testid="feedback-delete-voice-btn"');
    // Submit button is enabled without typed text when voice note is attached
    expect(previewHtml).toMatch(/<button[^>]*data-testid="feedback-submit-button"[^>]*>/);
    expect(previewHtml).not.toMatch(/<button[^>]*disabled=""[^>]*data-testid="feedback-submit-button"/);
    // WhatsApp button remains disabled in voice-only mode
    expect(previewHtml).toMatch(/<button[^>]*disabled=""[^>]*data-testid="feedback-whatsapp-button"/);
    expect(previewHtml).toContain('WhatsApp supports typed feedback only');
    expect(previewHtml).toContain('data-testid="feedback-voice-privacy-notice"');

    // Voice privacy notice is absent in Text mode
    const textHtml = renderToString(<FeedbackModal isOpen={true} onClose={() => {}} />);
    expect(textHtml).not.toContain('data-testid="feedback-voice-privacy-notice"');
  });

  it('redacts sensitive capability tokens passed via initialModuleRoute', () => {
    const html = renderToString(
      <FeedbackModal
        isOpen={true}
        onClose={() => {}}
        initialModuleRoute="/invite/super-secret-token-xyz?email=owner@example.com"
      />
    );
    expect(html).toContain('/invite/[redacted]');
    expect(html).not.toContain('super-secret-token-xyz');
    expect(html).not.toContain('owner@example.com');
  });

  it('wires async dismiss guards, double-submit lock, 660 KB cutoff, voice retry banner, and Browser diagnostics row', () => {
    const modalSource = fs.readFileSync(
      path.resolve(__dirname, '../FeedbackModal.tsx'),
      'utf-8'
    );

    expect(modalSource).toContain('useModalBackdropDismiss(handleClose, isSubmitting)');
    expect(modalSource).toContain('isSubmittingRef');
    expect(modalSource).toContain('isOpenRef');
    expect(modalSource).toContain('recordingSessionIdRef');
    expect(modalSource).toContain('accumulatedBytesRef');
    expect(modalSource).toContain('VOICE_AUTOCUTOFF_BYTES');
    expect(modalSource).toContain('recorder.start(1000)');
    expect(modalSource).toContain('data-testid="feedback-error-banner"');
    expect(modalSource).toContain('data-testid="feedback-error-retry-voice-btn"');
    expect(modalSource).toContain('data-testid="feedback-error-switch-to-typing-btn"');
    expect(modalSource).toContain('formatConciseBrowserLabel(diagnostics.userAgent)');
    expect(modalSource).toContain('Browser:');
    expect(modalSource).toContain('[isOpen, handleClose]');
  });
});
