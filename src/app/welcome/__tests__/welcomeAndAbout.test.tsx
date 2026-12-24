import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import fs from 'fs';
import path from 'path';
import { usePathname, redirect } from 'next/navigation';
import WelcomePage from '../../page';
import WelcomeRedirectPage from '../page';
import AboutPage, { metadata as aboutMetadata } from '../../about/page';
import Sidebar, { SHOW_ABOUT_PAGE_IN_NAV } from '@/components/navigation/Sidebar';

vi.mock('next/navigation', () => ({
  usePathname: vi.fn(() => '/dashboard'),
  useRouter: vi.fn(() => ({ push: vi.fn(), replace: vi.fn() })),
  useSearchParams: vi.fn(() => new URLSearchParams()),
  redirect: vi.fn(),
}));

describe('Root Welcome Landing Page (/) & /welcome Redirect', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders brand header, hero copy, interactive life goal switcher, and /dashboard CTAs', () => {
    const html = renderToString(<WelcomePage />);

    // Brand and Top Bar
    expect(html).toContain('Moremela Property Hub');
    expect(html).toContain('Get Started Guide');
    expect(html).toContain('Open Dashboard ➔');

    // Hero Section
    expect(html).toContain('MOREMELA — “THE ONE WHO CLEARS THE WAY”');
    expect(html).toContain('Build Your Foundation. One Property at a Time.');
    expect(html).toContain(
      'Vet South African deals, manage rentals, flips, and builds on desktop or mobile, and grow your equity without fragile spreadsheets or corporate software.'
    );
    expect(html).toContain('Open Portfolio Dashboard ➔');
    expect(html).toContain('Follow Quick-Start Guide');
    expect(html).toContain(
      'Built for South Africa (ZAR) • Desktop &amp; Mobile Web App • No Sign-Up Required'
    );

    // All 3 dashboard entry CTAs must point to /dashboard
    expect(html).toMatch(/<a[^>]*href="\/dashboard"[^>]*>[\s\S]*?Open Dashboard ➔/);
    expect(html).toMatch(/<a[^>]*href="\/dashboard"[^>]*>[\s\S]*?Open Portfolio Dashboard ➔/);
    expect(html).toMatch(/<a[^>]*href="\/dashboard"[^>]*>Global Portfolio<\/a>/);
    expect(html.match(/href="\/dashboard"/g)).toHaveLength(3);

    // Interactive Life Goal Switcher
    expect(html).toContain('data-testid="life-goal-switcher"');
    expect(html).toContain('Start With Your Goal');
    expect(html).not.toContain('Interactive Goal Alignment');
    expect(html).toContain('“What is your next property meant to do for your life?”');
    expect(html).toContain('Generate Monthly Cash Flow');
    expect(html).toContain('Build a Lump-Sum War Chest');
    expect(html).toContain('Vet a Deal Before You Sign');
    expect(html).toContain('Compound Wealth &amp; Pitch Partners');

    // Default active goal (Generate Monthly Cash Flow)
    expect(html).toContain('Cover school or varsity fees, supplement household income, or replace your salary.');
    expect(html).toContain(
      'Track single-lets or multi-let rooms, manage utility and prepaid sub-meter recoveries, monitor arrears, and generate 1-click tenant statements.'
    );
    expect(html).toContain('Open Rental Portfolio ➔');
    expect(html).toContain('href="/rentals"');

    // Verify all 4 Life Goal Switcher tab copy entries and secondary links in page.tsx source
    const welcomeSource = fs.readFileSync(path.resolve(__dirname, '../../page.tsx'), 'utf-8');
    expect(welcomeSource).toContain(
      'Turn renovations, flips, and small builds into cash to pay off debt or fund your next property.'
    );
    expect(welcomeSource).toContain(
      'Track build and renovation budgets, contractor drawdowns, unit sales, and monthly holding costs on-site, from a single flip to a multi-unit development.'
    );
    expect(welcomeSource).toContain('Or open Developments →');
    expect(welcomeSource).toContain("secondaryCtaHref: '/developments'");
    expect(welcomeSource).toContain(
      'Before you sign an OTP or bid at an auction, check transfer duty, auctioneer commission, unpaid municipal rates, and your walk-away max bid.'
    );
    expect(welcomeSource).toContain('Or browse Auctions →');
    expect(welcomeSource).toContain("secondaryCtaHref: '/auctions'");
    expect(welcomeSource).toContain(
      'Build debt-free equity over 20 years, unlock equity to buy your next property, and raise private funding.'
    );
    expect(welcomeSource).toContain(
      'Track when your equity is ready to refinance and estimate your SARS tax reserves, then generate a 1-page investor PDF or WhatsApp summary ready to share.'
    );

    // Section 2: 3-Column Card Grid
    expect(html).toContain('Built for South Africa');
    expect(html).not.toContain('Protection &amp; Growth Architecture');
    expect(html).toContain('Guard the Kraal. Grow the Baobab.');
    expect(html).toContain('Guard Your Day-1 Cash');
    expect(html).not.toContain('Guard Your Day-1 Cash (The Kraal)');
    expect(html).toContain(
      'Know your real buying costs before you sign. Calculate SARS transfer duty, attorney &amp; transfer fees, municipal arrears, and tax reserves automatically.'
    );
    expect(html).not.toContain('LPC legal fees');
    expect(html).toContain('Run Operations From Your Phone');
    expect(html).toContain(
      'Manage active rentals, flips, and builds from desktop or mobile. Log contractor stage payments, holding costs, tenant rent, and compliance deadlines in real time.'
    );
    expect(html).toContain('Pitch Lenders &amp; Partners Instantly');
    expect(html).toContain(
      'Turn any analyzed deal, active flip, or rental into a structured WhatsApp summary or a printable 1-page investor PDF.'
    );
    expect(html).not.toContain('Pitch Lenders &amp; Partners Instantly (The Baobab)');

    // Footer
    expect(html).toContain('Global Portfolio');
    expect(html).toContain('Privacy &amp; POPIA');
    expect(html).toContain('Moremela Properties (Pty) Ltd');
    expect(html).not.toContain('2026/838397/07');

    // STRICT GUARD: Must NOT link to /about in footer or page
    expect(html).not.toContain('href="/about"');
  });

  it('renders the How It Works 3-step strip between the Goal Switcher and Built for South Africa', () => {
    const html = renderToString(<WelcomePage />);

    expect(html).toContain('data-testid="how-it-works-plan"');
    expect(html).toContain('HOW IT WORKS');
    expect(html).toContain('Start with demo deals or your own numbers.');

    // Step numbers, headings, and verbatim body copy
    expect(html).toContain('01');
    expect(html).toContain('Open straight into the workspace');
    expect(html).toContain(
      'No sign-up wall. Explore pre-loaded South African demo deals immediately, or clear them in one click to enter your own.'
    );

    expect(html).toContain('02');
    expect(html).toContain('Run the real South African math');
    expect(html).toContain(
      'Enter a purchase price, renovation budget, or monthly rent. Transfer duty, attorney fees, and municipal clearance arrears calculate automatically.'
    );

    expect(html).toContain('03');
    expect(html).toContain('Track the site and send the pitch');
    expect(html).toContain(
      'Log contractor draws or tenant rent from your phone, then copy a WhatsApp summary or print a 1-page PDF for partners.'
    );

    // Ordering check
    const switcherIdx = html.indexOf('data-testid="life-goal-switcher"');
    const howIdx = html.indexOf('data-testid="how-it-works-plan"');
    const builtForSaIdx = html.lastIndexOf('Built for South Africa');
    expect(switcherIdx).toBeGreaterThan(-1);
    expect(howIdx).toBeGreaterThan(switcherIdx);
    expect(builtForSaIdx).toBeGreaterThan(howIdx);

    // Zero em dashes inside the How It Works section
    const howSectionSlice = html.slice(howIdx, builtForSaIdx);
    expect(howSectionSlice).not.toContain('—');
  });

  it('redirects /welcome cleanly to / for backward compatibility', () => {
    WelcomeRedirectPage();
    expect(redirect).toHaveBeenCalledWith('/');
  });
});

describe('Hidden About Us & Founder Story Page (/about)', () => {
  it('exports strict no-index robots metadata for stealth GTM protection', () => {
    expect(aboutMetadata.robots).toEqual({
      index: false,
      follow: false,
      nocache: true,
    });
    expect(aboutMetadata.title).toContain('About Us & Founder Story');
  });

  it('renders private GTM draft notice pill, complete founder story, and /dashboard workspace links', () => {
    const html = renderToString(<AboutPage />);

    // Private Draft Notice Pill
    expect(html).toContain(
      'Private GTM Draft — This page (/about) is currently hidden from public navigation and search engines.'
    );

    // Header Back Link -> /dashboard
    expect(html).toContain('Back to Workspace');
    expect(html).toMatch(/<a[^>]*href="\/dashboard"[^>]*>[\s\S]*?Back to Workspace/);

    // Card Entity Header
    expect(html).toContain('Founder Story &amp; Vision');
    expect(html).not.toContain('2026/838397/07');
    expect(html).not.toContain('Reg. No:');

    // Founder Story Container
    expect(html).toContain('data-testid="about-founder-story"');
    expect(html).toContain('Build Your Family’s Legacy. Build South Africa. One Property at a Time.');

    // Historical & Cultural Narrative Details
    expect(html).toContain('Nobody buys a property because they are in love with spreadsheets or tax brackets');
    expect(html).toContain('How This Started');
    expect(html).toContain('Why We Are Called ‘Moremela’');
    expect(html).toContain('go remela');
    expect(html).toContain('“the one who clears the way”');
    expect(html).not.toContain('‘the one who clears the way’');
    expect(html).toContain('lesaka');
    expect(html).toContain('Sally Motlana');
    expect(html).toContain('Order of the Baobab');
    expect(html).not.toContain('National <strong>Order of the Baobab</strong>');
    expect(html).toContain('Our Vision');
    expect(html).toContain('The Stepped Kraal at the base is protection');
    expect(html).toContain(
      'It is the guardrail that shields your hard-earned cash from hidden municipal debt, bad deals, and runaway renovation budgets.'
    );
    expect(html).not.toContain('guardrail that protects your hard-earned cash');
    expect(html).toContain('The Baobab rising from the center is why you do the work');

    // Zero em dashes in founder story prose
    const storyHtml = html.slice(html.indexOf('data-testid="about-founder-story"'));
    expect(storyHtml).not.toContain('—');

    // Standalone closing paragraph and Founder Sign-Off before CTA
    expect(html).toContain('Kenosi Moroka');
    expect(html).toContain('Founder, Moremela Properties');
    expect(html).toMatch(
      /<\/ul>[\s\S]*Whether you are adding a cottage to your family home[\s\S]*Kenosi Moroka[\s\S]*Founder, Moremela Properties[\s\S]*Open Portfolio Workspace ➔/
    );

    // Bottom CTA -> /dashboard
    expect(html).toContain('Open Portfolio Workspace ➔');
    expect(html).toMatch(/<a[^>]*href="\/dashboard"[^>]*>[\s\S]*?Open Portfolio Workspace ➔/);
  });
});

describe('Sidebar Navigation Route Guard & GTM Feature Flag', () => {
  beforeEach(() => {
    vi.mocked(usePathname).mockReturnValue('/dashboard');
  });

  it('hides Sidebar completely on root landing page (pathname === "/")', () => {
    vi.mocked(usePathname).mockReturnValue('/');
    const html = renderToString(<Sidebar />);
    expect(html).toBe('');
  });

  it('renders Global Portfolio (/dashboard) and Welcome & Overview (/) when pathname === "/dashboard"', () => {
    vi.mocked(usePathname).mockReturnValue('/dashboard');
    const html = renderToString(<Sidebar />);
    expect(html).toContain('Global Portfolio');
    expect(html).toContain('href="/dashboard"');
    expect(html).toContain('Welcome &amp; Overview');
    expect(html).toContain('href="/"');
  });

  it('keeps SHOW_ABOUT_PAGE_IN_NAV false and omits /about links while in draft mode', () => {
    expect(SHOW_ABOUT_PAGE_IN_NAV).toBe(false);

    const html = renderToString(<Sidebar />);
    expect(html).not.toContain('href="/about"');
    expect(html).not.toContain('About &amp; Founder Story');
  });

  it('declares standalone route exclusions for /, /welcome and /about in Sidebar source code', () => {
    const sidebarSource = fs.readFileSync(
      path.resolve(__dirname, '../../../components/navigation/Sidebar.tsx'),
      'utf-8'
    );
    expect(sidebarSource).toContain("pathname === '/'");
    expect(sidebarSource).toMatch(/pathname\??\.startsWith\('\/welcome'\)/);
    expect(sidebarSource).toMatch(/pathname\??\.startsWith\('\/about'\)/);
    expect(sidebarSource).toContain('export const SHOW_ABOUT_PAGE_IN_NAV = false;');
  });
});
