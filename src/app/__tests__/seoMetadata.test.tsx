import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/font/google', () => ({
  Plus_Jakarta_Sans: () => ({ variable: '--font-jakarta' }),
}));

vi.mock('../globals.css', () => ({}));

vi.mock('@/components/navigation/Sidebar', () => ({
  default: () => null,
}));

vi.mock('@/components/ClientOnly', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('@/components/analytics/PostHogProvider', () => ({
  PostHogProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('@/components/mandates/MandateInviteClient', () => ({
  default: () => null,
}));

import RootLayout, { metadata as rootMetadata } from '../layout';
import robots from '../robots';
import sitemap from '../sitemap';
import { metadata as inviteMetadata } from '../invite/[token]/page';

const EXPECTED_DESCRIPTION =
  'South African property underwriting for Sheriff & private auctions, rentals, flips, developments, and manager mandates in ZAR.';

describe('Technical SEO, OpenGraph, JSON-LD & Crawler Rules', () => {
  it('configures aligned root, OpenGraph, and Twitter metadata with PNG previews', () => {
    expect(rootMetadata.metadataBase?.toString()).toBe('https://www.moremelaproperties.co.za/');
    expect(rootMetadata.description).toBe(EXPECTED_DESCRIPTION);
    expect(rootMetadata.openGraph?.description).toBe(EXPECTED_DESCRIPTION);
    expect(rootMetadata.twitter?.description).toBe(EXPECTED_DESCRIPTION);
    expect(EXPECTED_DESCRIPTION.length).toBeLessThanOrEqual(155);

    expect(rootMetadata.openGraph?.images).toEqual([
      { url: '/apple-icon.png', width: 180, height: 180, alt: 'Moremela Properties' },
    ]);
    expect(rootMetadata.twitter?.images).toEqual(['/apple-icon.png']);
  });

  it('emits valid SoftwareApplication JSON-LD with publisher identity and featureList', () => {
    const html = renderToStaticMarkup(
      <RootLayout>
        <div>child</div>
      </RootLayout>
    );

    const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(match).not.toBeNull();

    const jsonLd = JSON.parse(match![1]);
    expect(jsonLd['@context']).toBe('https://schema.org');
    expect(jsonLd['@type']).toBe('SoftwareApplication');
    expect(jsonLd.name).toBe('Moremela Property Hub');
    expect(jsonLd.publisher).toEqual({
      '@type': 'Organization',
      name: 'Moremela Properties (Pty) Ltd',
      identifier: '2026/838397/07',
      logo: 'https://www.moremelaproperties.co.za/icon-192.png',
    });

    expect(jsonLd.description).toContain('SARS transfer duty');
    expect(jsonLd.description).toContain('LSSA conveyancing tariffs');
    expect(jsonLd.description).toContain('Rule 68 Sheriff auction');
    expect(jsonLd.description).toContain('managing-agent commission invoicing');
    expect(jsonLd.description).toContain('buy-and-flip BOQ');
    expect(jsonLd.description).toContain('property development feasibility');

    expect(Array.isArray(jsonLd.featureList)).toBe(true);
    expect(jsonLd.featureList).toHaveLength(5);
    expect(jsonLd.featureList.every((item: unknown) => typeof item === 'string')).toBe(true);
  });

  it('exposes accurate robots.txt allow/disallow rules without /welcome and blocking /invite/', () => {
    const config = robots();
    const rule = Array.isArray(config.rules) ? config.rules[0] : config.rules;

    expect(rule.userAgent).toBe('*');
    expect(rule.allow).toEqual(['/', '/analyzer', '/auctions', '/privacy', '/terms', '/get-started']);
    expect(rule.allow).not.toContain('/welcome');
    expect(rule.disallow).toEqual([
      '/dashboard',
      '/settings',
      '/funding',
      '/tasks',
      '/statement/',
      '/deal-room/',
      '/invite/',
      '/about',
    ]);
    expect(config.sitemap).toBe('https://www.moremelaproperties.co.za/sitemap.xml');
  });

  it('lists public entry routes including /auctions and excluding /welcome in sitemap.xml', () => {
    const entries = sitemap();
    expect(entries.map((entry) => entry.url)).toEqual([
      'https://www.moremelaproperties.co.za',
      'https://www.moremelaproperties.co.za/analyzer',
      'https://www.moremelaproperties.co.za/auctions',
      'https://www.moremelaproperties.co.za/privacy',
      'https://www.moremelaproperties.co.za/terms',
      'https://www.moremelaproperties.co.za/get-started',
    ]);
  });

  it('marks /invite/[token] as noindex/nofollow with normalized Moremela casing', () => {
    expect(inviteMetadata.robots).toEqual({
      index: false,
      follow: false,
    });
    expect(inviteMetadata.title).toContain('Moremela Property Hub');
    expect(inviteMetadata.title).not.toContain('MoreMela');
    expect(inviteMetadata.description).toContain('Moremela Property Hub');
    expect(inviteMetadata.description).not.toContain('MoreMela');
  });
});
