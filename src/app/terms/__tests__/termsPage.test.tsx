import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import fs from 'fs';
import path from 'path';
import TermsAndConditionsPage, { metadata as termsMetadata } from '../page';

const EMOJI_AND_DINGBAT_REGEX =
  /[\u{1F300}-\u{1F5FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F900}-\u{1F9FF}\u{1F1E0}-\u{1F1FF}]/u;

describe('Official Terms & Conditions & Acceptable Use Policy (/terms)', () => {
  it('exports static route metadata with canonical /terms path', () => {
    expect(termsMetadata.title).toBe(
      'Terms & Conditions & Acceptable Use Policy | Moremela Properties'
    );
    expect(String(termsMetadata.description)).toContain('Early-Access Proof of Concept (POC)');
    expect(termsMetadata.alternates?.canonical).toBe('/terms');
    expect(termsMetadata.openGraph?.url).toBe('https://www.moremelaproperties.co.za/terms');
  });

  it('renders legal constants, restrained hero header, POC living agreement banner, and 4 summary pillars', () => {
    const html = renderToString(<TermsAndConditionsPage />);

    // Top-level legal constants
    expect(html).toContain('Moremela Properties (Pty) Ltd');
    expect(html).toContain('2026/838397/07');
    expect(html).toContain('https://www.moremelaproperties.co.za');
    expect(html).toContain('morokakk@outlook.com');
    expect(html).toContain('January 1, 2027');
    expect(html).toContain('POC Pilot v1.0');

    // Action bar links & print button (no eyebrow pill)
    expect(html).toContain('Terms &amp; Conditions');
    expect(html).toContain('Back to Workspace');
    expect(html).toMatch(/<a[^>]*href="\/dashboard"[^>]*>[\s\S]*?Back to Workspace/);
    expect(html).toMatch(/<a[^>]*href="\/privacy"[^>]*>[\s\S]*?Privacy &amp; POPIA Policy/);
    expect(html).toContain('data-testid="terms-print-btn"');
    expect(html).toContain('Print / Save PDF');

    // Prominent POC Pilot & Living Agreement Banner
    expect(html).toContain('data-testid="poc-terms-disclaimer"');
    expect(html).toContain('Early-Access Proof of Concept (POC) &amp; Living Agreement Notice');
    expect(html).toContain('Clause 1: POC Pilot Status &amp; Free Evaluation');
    expect(html).toContain('Clause 2: Living Document (Continual Updates)');
    expect(html).toContain('Clause 3: Estimates Only (Not FAIS, SARS, or Legal Advice)');
    expect(html).toContain('FAIS');
    expect(html).toContain('SARS Transfer Duty');
    expect(html).toContain('Section 13sex');
    expect(html).toContain('Law Society of South Africa (LSSA)');
    expect(html).toContain('Rule 68 Sheriff');
    expect(html).toContain('Section 118');
    expect(html).toContain('PIE Act');

    // 4 Executive Summary pillars
    expect(html).toContain('1. Allowed Use');
    expect(html).toContain('2. Strictly Prohibited');
    expect(html).toContain('3. Software Only (Zero Trust Clearing)');
    expect(html).toContain('4. Your Data, Your Responsibility');
  });

  it('renders all 12 consolidated Terms & Acceptable Use sections', () => {
    const html = renderToString(<TermsAndConditionsPage />);

    expect(html).toContain('1. Acceptance, Eligibility &amp; POC Pilot Status');
    expect(html).toContain('2. Permitted Use of the Platform');
    expect(html).toContain('/invite/[token]');
    expect(html).toContain('/statement/[token]');
    expect(html).toContain('/deal-room/[token]');

    expect(html).toContain('3. Prohibited Conduct &amp; Acceptable Use Policy (What Is Not Allowed)');
    expect(html).toContain('/auctions');
    expect(html).toContain('GPW Government Gazette Legal B');
    expect(html).toContain('Row-Level Security (RLS)');
    expect(html).toContain('Reverse-Engineering');

    expect(html).toContain('4. Automated Modelling &amp; Auction Feeds Only (No FAIS, SARS, or Legal Advice)');
    expect(html).toContain('Act 37 of 2002');
    expect(html).toContain('Act 50 of 1999');
    expect(html).toContain('Act 19 of 1998');
    expect(html).toContain('Conditions of Sale');

    expect(html).toContain('5. No Payment Processing, Rent Clearing, or PPRA Trust Account');
    expect(html).toContain('Property Practitioners Regulatory Authority (PPRA)');

    expect(html).toContain('6. Landlord POPIA Responsibilities &amp; Third-Party Data');
    expect(html).toContain('Responsible Party');
    expect(html).toContain('Operator');

    expect(html).toContain('7. Property Management Mandates &amp; Delegated Access');
    expect(html).toContain('agency_trust');
    expect(html).toContain('PPRA Fidelity Fund Certificate (FFC)');

    expect(html).toContain('8. Local-First Storage, Cloud Sync, Backups &amp; Optional BYOK AI');
    expect(html).toContain('sa_property_portfolio_hub_v1');
    expect(html).toContain('eu-central-1');
    expect(html).toContain('Anthropic or Google Gemini');

    expect(html).toContain('9. Intellectual Property &amp; User Data Ownership');
    expect(html).toContain('irreversibly de-identified, aggregated regional market benchmarks');
    expect(html).toContain('excluding Local-Only browser data');
    expect(html).toContain('at least 15 distinct accounts per investment node');
    expect(html).toContain('10. Availability, Enforcement, Suspension &amp; Account Termination');
    expect(html).toContain('11. Disclaimer of Warranties &amp; Limitation of Liability');
    expect(html).toContain('Consumer Protection Act (Act 68 of 2008)');
    expect(html).toContain('Electronic Communications and Transactions Act (Act 25 of 2002)');

    expect(html).toContain('12. Continual Updates, Governing Law &amp; Contact');
    expect(html).toContain('Republic of South Africa');
    expect(html).toContain('Gauteng, South Africa');
    expect(html).toContain('Gauteng, Republic of South Africa');
  });

  it('contains zero Unicode emojis, dingbats, or em dashes in /terms source and rendered HTML', () => {
    const html = renderToString(<TermsAndConditionsPage />);
    const pageSource = fs.readFileSync(path.resolve(__dirname, '../page.tsx'), 'utf-8');
    const buttonSource = fs.readFileSync(
      path.resolve(__dirname, '../TermsPrintButton.tsx'),
      'utf-8'
    );

    expect(EMOJI_AND_DINGBAT_REGEX.test(html)).toBe(false);
    expect(EMOJI_AND_DINGBAT_REGEX.test(pageSource)).toBe(false);
    expect(EMOJI_AND_DINGBAT_REGEX.test(buttonSource)).toBe(false);

    expect(html).not.toContain('—');
    expect(pageSource).not.toContain('—');
    expect(buttonSource).not.toContain('—');
  });

  it('wires /terms links and standalone route guards matching /privacy across app chrome and footers', () => {
    const sidebarSource = fs.readFileSync(
      path.resolve(__dirname, '../../../components/navigation/Sidebar.tsx'),
      'utf-8'
    );
    expect(sidebarSource).toContain("pathname?.startsWith('/terms')");
    expect(sidebarSource).toContain('data-testid="sidebar-terms-link"');
    expect(sidebarSource).toContain('data-testid="sidebar-mobile-terms-link"');
    expect(sidebarSource).toContain('title="Terms & Conditions"');
    expect(sidebarSource).toContain('aria-label="Terms & Conditions"');
    expect(sidebarSource).toContain('href="/terms"');
    expect(sidebarSource).toContain('Terms &amp; AUP');
    expect(sidebarSource).toContain('data-testid="sidebar-privacy-link"');
    expect(sidebarSource).toContain('Privacy, POPIA &amp; Legal Disclaimer');

    const topHeaderSource = fs.readFileSync(
      path.resolve(__dirname, '../../../components/navigation/TopHeader.tsx'),
      'utf-8'
    );
    expect(topHeaderSource).toContain("pathname?.startsWith('/terms')");

    const clientOnlySource = fs.readFileSync(
      path.resolve(__dirname, '../../../components/ClientOnly.tsx'),
      'utf-8'
    );
    expect(clientOnlySource).toContain("pathname?.startsWith('/terms')");

    const settingsSource = fs.readFileSync(
      path.resolve(__dirname, '../../settings/page.tsx'),
      'utf-8'
    );
    expect(settingsSource).toContain('href="/terms"');
    expect(settingsSource).toContain('Terms &amp; Conditions');

    const privacySource = fs.readFileSync(
      path.resolve(__dirname, '../../privacy/page.tsx'),
      'utf-8'
    );
    expect(privacySource).toContain('href="/terms"');

    const landingSource = fs.readFileSync(
      path.resolve(__dirname, '../../page.tsx'),
      'utf-8'
    );
    expect(landingSource).toContain('href="/terms"');

    const viewerSource = fs.readFileSync(
      path.resolve(__dirname, '../../../components/statements/TenantStatementViewer.tsx'),
      'utf-8'
    );
    expect(viewerSource).toContain('href="/terms"');

    const dealRoomSource = fs.readFileSync(
      path.resolve(__dirname, '../../../components/developments/DealRoomViewer.tsx'),
      'utf-8'
    );
    expect(dealRoomSource).toContain('href="/terms"');
  });
});
