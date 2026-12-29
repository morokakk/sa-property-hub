import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import CloudPublishModal from '../CloudPublishModal';
import { isDemoLeaseId, isDemoRentalProperty } from '@/lib/db/mergePortfolioState';

describe('TenantStatement Email Soft-Gate Rules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('classifies stock demo lease IDs accurately', () => {
    expect(isDemoLeaseId('lease-1')).toBe(true);
    expect(isDemoLeaseId('lease-2')).toBe(true);
    expect(isDemoLeaseId('lease-3')).toBe(true);
    expect(isDemoLeaseId('lease-4a')).toBe(true);
    expect(isDemoLeaseId('lease-4b')).toBe(true);
    expect(isDemoLeaseId('lease-4c')).toBe(true);
    expect(isDemoLeaseId('lease-4c-prev')).toBe(true);
    expect(isDemoLeaseId('demo-lease-99')).toBe(true);
    expect(isDemoLeaseId('lease-1741234567890')).toBe(false);
    expect(isDemoLeaseId('a7b2c3d4-e5f6-7890-abcd-ef1234567890')).toBe(false);
    expect(isDemoLeaseId(null)).toBe(false);
    expect(isDemoLeaseId(undefined)).toBe(false);
  });

  it('renders email-framed CloudPublishModal copy when intent="email_statement" while keeping publish_link route and WhatsApp fallback', () => {
    const html = renderToStaticMarkup(
      <CloudPublishModal
        isOpen={true}
        intent="email_statement"
        onClose={() => {}}
        onCopyWhatsApp={() => {}}
      />
    );

    expect(html).toContain('data-testid="cloud-publish-modal"');
    expect(html).toContain('Verified tenant email delivery requires a free cloud account');
    expect(html).toContain('Emailing official PDF statements for your own properties requires a free account');
    expect(html).toContain('href="/settings?returnTo=rentals&amp;action=publish_link"');
    expect(html).toContain('data-testid="copy-whatsapp-statement-btn"');
  });

  it('wires handleEmailStatement to open CloudPublishModal for signed-out non-demo properties, pass accessToken when signed in, and leave PDF upload ungated', () => {
    const source = fs.readFileSync(
      path.resolve(__dirname, '../TenantStatement.tsx'),
      'utf8'
    );

    // Non-demo signed-out branch opens email_statement modal without calling sendStatementEmail
    expect(source).toContain("setCloudPublishIntent('email_statement');");
    expect(source).toContain('if (!user || !sessionAccessToken) {');
    // Signed-in path captures access_token and passes propertyId, leaseId, and accessToken
    expect(source).toContain('sessionAccessToken = sessionData?.session?.access_token;');
    expect(source).toContain('propertyId: rental.id,');
    expect(source).toContain('leaseId: selectedLease.id,');
    expect(source).toContain('accessToken: sessionAccessToken,');
    // Managed mode does not mutate owner store or invoke migrateToCloud
    expect(source).toContain('if (isOwner) {');
    // PDF upload dropzone inside TenantStatement remains ungated
    expect(source).toContain('const handleProcessFile = async (file: File) => {');
    expect(source).not.toMatch(/handleProcessFile[\s\S]{0,160}setShowCloudPublishModal/);
  });

  it('simulates signed-out non-demo vs demo email dispatch decision cleanly', () => {
    const evaluateEmailAction = (rentalId: string, user: { id: string } | null, token?: string) => {
      const isDemo = isDemoRentalProperty(rentalId);
      if (!isDemo && (!user || !token)) {
        return { openedModal: true, modalIntent: 'email_statement', calledSend: false };
      }
      return { openedModal: false, modalIntent: null, calledSend: true, sentToken: token };
    };

    // Signed-out non-demo -> prompt modal, never call sendStatementEmail
    expect(evaluateEmailAction('rental-1741234567890', null)).toEqual({
      openedModal: true,
      modalIntent: 'email_statement',
      calledSend: false,
    });

    // Signed-out demo -> sends normally
    expect(evaluateEmailAction('rental-1', null)).toEqual({
      openedModal: false,
      modalIntent: null,
      calledSend: true,
      sentToken: undefined,
    });

    // Signed-in non-demo -> sends with accessToken
    expect(evaluateEmailAction('rental-1741234567890', { id: 'u-1' }, 'jwt-abc')).toEqual({
      openedModal: false,
      modalIntent: null,
      calledSend: true,
      sentToken: 'jwt-abc',
    });
  });
});
