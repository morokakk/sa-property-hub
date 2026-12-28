'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Compass } from 'lucide-react';

interface LifeGoalOption {
  id: string;
  title: string;
  humanGoal: string;
  howClearsWay: string;
  ctaLabel: string;
  ctaHref: string;
  secondaryCtaLabel?: string;
  secondaryCtaHref?: string;
}

const LIFE_GOALS: LifeGoalOption[] = [
  {
    id: 'cashflow',
    title: 'Generate Monthly Cash Flow',
    humanGoal: 'Cover school or varsity fees, supplement household income, or replace your salary.',
    howClearsWay:
      'Track single-lets or multi-let rooms, manage utility and prepaid sub-meter recoveries, monitor arrears, and generate 1-click tenant statements.',
    ctaLabel: 'Open Rental Portfolio ➔',
    ctaHref: '/rentals',
  },
  {
    id: 'flips',
    title: 'Build a Lump-Sum War Chest',
    humanGoal: 'Turn renovations, flips, and small builds into cash to pay off debt or fund your next property.',
    howClearsWay:
      'Track build and renovation budgets, contractor drawdowns, unit sales, and monthly holding costs on-site, from a single flip to a multi-unit development.',
    ctaLabel: 'Open Buy-and-Flip Manager ➔',
    ctaHref: '/flips',
    secondaryCtaLabel: 'Or open Developments →',
    secondaryCtaHref: '/developments',
  },
  {
    id: 'vetting',
    title: 'Vet a Deal Before You Sign',
    humanGoal: "Know your true Day-1 cash requirement and net return before committing your family's capital.",
    howClearsWay:
      'Before you sign an OTP or bid at an auction, check transfer duty, auctioneer commission, unpaid municipal rates, and your walk-away max bid.',
    ctaLabel: 'Open Opportunity Analyzer ➔',
    ctaHref: '/analyzer',
    secondaryCtaLabel: 'Or browse Auctions →',
    secondaryCtaHref: '/auctions',
  },
  {
    id: 'wealth',
    title: 'Compound Wealth & Pitch Partners',
    humanGoal: 'Build debt-free equity over 20 years, unlock equity to buy your next property, and raise private funding.',
    howClearsWay:
      'Track when your equity is ready to refinance and estimate your SARS tax reserves, then generate a 1-page investor PDF or WhatsApp summary ready to share.',
    ctaLabel: 'Open Proposal Generator ➔',
    ctaHref: '/proposal',
  },
];

interface HowItWorksStep {
  number: string;
  title: string;
  body: string;
}

const HOW_IT_WORKS_STEPS: HowItWorksStep[] = [
  {
    number: '01',
    title: 'Open straight into the workspace',
    body: 'No sign-up wall. Explore pre-loaded South African demo deals immediately, or clear them in one click to enter your own.',
  },
  {
    number: '02',
    title: 'Run the real South African math',
    body: 'Enter a purchase price, renovation budget, or monthly rent. Transfer duty, attorney fees, and municipal clearance arrears calculate automatically.',
  },
  {
    number: '03',
    title: 'Track the site and send the pitch',
    body: 'Log contractor draws or tenant rent from your phone, then copy a WhatsApp summary or print a 1-page PDF for partners.',
  },
];

export default function WelcomePage() {
  const [selectedGoalId, setSelectedGoalId] = useState<string>('cashflow');
  const activeGoal = LIFE_GOALS.find((g) => g.id === selectedGoalId) || LIFE_GOALS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col justify-between selection:bg-emerald-500 selection:text-white">
      {/* ========================================================================= */}
      {/* A. TOP BAR                                                               */}
      {/* ========================================================================= */}
      <header className="bg-slate-900 border-b border-slate-800 text-white sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <Link href="/" className="flex items-center gap-2 sm:gap-3 group shrink min-w-0">
            <img
              src="/moremela-logo.svg"
              alt="Moremela Properties Emblem"
              className="w-9 h-9 sm:w-11 sm:h-11 md:w-12 md:h-12 rounded-lg object-contain shrink-0 shadow-xs"
            />
            <span className="font-heading font-bold text-xs sm:text-base tracking-tight text-white group-hover:text-emerald-400 transition-colors truncate">
              Moremela Property Hub
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              href="/get-started"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white px-3 py-2 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Compass className="w-4 h-4 text-emerald-400" strokeWidth={1.75} />
              <span>Get Started Guide</span>
            </Link>

            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 text-xs font-medium text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors shrink-0 whitespace-nowrap"
            >
              <span>Open Dashboard ➔</span>
            </Link>
          </div>
        </div>
      </header>

      {/* ========================================================================= */}
      {/* MAIN CONTAINER                                                            */}
      {/* ========================================================================= */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12 sm:space-y-16">
        {/* ======================================================================= */}
        {/* B. SECTION 1: HERO & INTERACTIVE GOAL SWITCHER                          */}
        {/* ======================================================================= */}
        <section className="space-y-8 sm:space-y-10">
          {/* Hero Header */}
          <div className="text-center max-w-3xl mx-auto space-y-4">
            <div className="inline-flex items-center px-3.5 py-1 rounded-full text-xs font-semibold tracking-wide bg-emerald-50 border border-emerald-300/80 text-emerald-900 shadow-2xs">
              <span>MOREMELA — &ldquo;THE ONE WHO CLEARS THE WAY&rdquo;</span>
            </div>

            <h1 className="font-heading text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 leading-tight">
              Build Your Foundation. One Property at a Time.
            </h1>

            <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-normal">
              Vet South African deals, manage rentals, flips, and builds on desktop or mobile, and grow your
              equity without fragile spreadsheets or corporate software.
            </p>

            {/* Primary Hero CTAs */}
            <div className="pt-2">
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-5 py-2.5 rounded-xl shadow-xs transition-colors"
                >
                  <span>Open Portfolio Dashboard ➔</span>
                </Link>

                <Link
                  href="/get-started"
                  className="inline-flex items-center gap-2 bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 text-sm font-semibold px-5 py-2.5 rounded-xl transition-colors"
                >
                  <span>Follow Quick-Start Guide</span>
                </Link>
              </div>
              <p className="text-xs text-slate-500 mt-3">
                Built for South Africa (ZAR) • Desktop &amp; Mobile Web App • No Sign-Up Required
              </p>
            </div>
          </div>

          {/* Interactive Life Goal Switcher */}
          <div
            data-testid="life-goal-switcher"
            className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 shadow-xs space-y-6 max-w-3xl mx-auto"
          >
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block mb-1">
                Start With Your Goal
              </span>
              <h2 className="font-heading text-base sm:text-lg font-bold text-slate-900">
                &ldquo;What is your next property meant to do for your life?&rdquo;
              </h2>
            </div>

            {/* 4 Goal Selection Pills in 2x2 Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {LIFE_GOALS.map((goal) => {
                const isSelected = goal.id === selectedGoalId;
                return (
                  <button
                    key={goal.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedGoalId(goal.id)}
                    className={`px-4 py-3.5 text-left rounded-xl text-sm transition-colors cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 ${
                      isSelected
                        ? 'bg-emerald-50/70 border-emerald-600 shadow-[inset_0_0_0_0.5px_var(--color-emerald-600)] text-emerald-950 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 font-medium hover:border-slate-300 hover:bg-slate-50/70'
                    }`}
                  >
                    {goal.title}
                  </button>
                );
              })}
            </div>

            {/* Preview Card Linking Goal to Live Module */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="pb-3 border-b border-slate-200/80">
                <h3 className="text-base font-bold text-slate-900">{activeGoal.title}</h3>
              </div>

              <div className="space-y-3 text-xs sm:text-sm">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-0.5">
                    Goal
                  </span>
                  <p className="text-slate-800 font-medium leading-relaxed">{activeGoal.humanGoal}</p>
                </div>

                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block mb-0.5">
                    How Moremela Clears the Way
                  </span>
                  <p className="text-slate-600 leading-relaxed">{activeGoal.howClearsWay}</p>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-4">
                <Link
                  href={activeGoal.ctaHref}
                  className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold px-4 py-2 rounded-lg shadow-xs transition-colors"
                >
                  <span>{activeGoal.ctaLabel}</span>
                </Link>

                {activeGoal.secondaryCtaHref && activeGoal.secondaryCtaLabel && (
                  <Link
                    href={activeGoal.secondaryCtaHref}
                    className="text-sm font-semibold text-slate-600 hover:text-emerald-700 transition-colors"
                  >
                    {activeGoal.secondaryCtaLabel}
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ======================================================================= */}
        {/* HOW IT WORKS 3-STEP STRIP                                               */}
        {/* ======================================================================= */}
        <section data-testid="how-it-works-plan" className="space-y-6">
          <div className="text-center max-w-2xl mx-auto space-y-1.5">
            <span className="text-[11px] font-bold tracking-wider uppercase text-emerald-700">
              HOW IT WORKS
            </span>
            <h2 className="font-heading text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Start with demo deals or your own numbers.
            </h2>
          </div>

          <ol className="bg-white border border-slate-200 rounded-xl shadow-2xs grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            {HOW_IT_WORKS_STEPS.map((step) => (
              <li key={step.number} className="p-5 sm:p-6">
                <span className="block tabular-nums text-xs font-bold tracking-wider text-emerald-700">
                  {step.number}
                </span>
                <h3 className="text-sm font-bold text-slate-900 mt-1.5">{step.title}</h3>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ======================================================================= */}
        {/* C. SECTION 2: "GUARD THE KRAAL. GROW THE BAOBAB." CARD GRID             */}
        {/* ======================================================================= */}
        <section className="space-y-6">
          <div className="text-center max-w-2xl mx-auto space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Built for South Africa
            </span>
            <h2 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Guard the Kraal. Grow the Baobab.
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Engineered specifically for South African transaction friction, municipal reality, and solo operators.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Card 1 */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs">
              <h3 className="text-base font-bold text-slate-900">
                Guard Your Day-1 Cash
              </h3>
              <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
                Know your real buying costs before you sign. Calculate SARS transfer duty, attorney &amp;
                transfer fees, municipal arrears, and tax reserves automatically.
              </p>
            </div>

            {/* Card 2 */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs">
              <h3 className="text-base font-bold text-slate-900">Run Operations From Your Phone</h3>
              <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
                Manage active rentals, flips, and builds from desktop or mobile. Log contractor stage
                payments, holding costs, tenant rent, and compliance deadlines in real time.
              </p>
            </div>

            {/* Card 3 */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs">
              <h3 className="text-base font-bold text-slate-900">
                Pitch Lenders &amp; Partners Instantly
              </h3>
              <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
                Turn any analyzed deal, active flip, or rental into a structured WhatsApp summary or a
                printable 1-page investor PDF.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* ========================================================================= */}
      {/* FOOTER                                                                    */}
      {/* ========================================================================= */}
      <footer className="border-t border-slate-200 bg-white py-6 mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <img src="/moremela-logo.svg" alt="Moremela Logo" className="w-5 h-5 rounded object-contain shrink-0" />
            <span>Moremela Properties (Pty) Ltd</span>
          </div>

          <div className="flex items-center gap-4">
            <Link href="/dashboard" className="hover:text-emerald-700 transition-colors font-medium">
              Global Portfolio
            </Link>
            <Link href="/get-started" className="hover:text-emerald-700 transition-colors font-medium">
              Get Started Guide
            </Link>
            <Link href="/privacy" className="hover:text-emerald-700 transition-colors font-medium">
              Privacy &amp; POPIA
            </Link>
            <Link href="/terms" className="hover:text-emerald-700 transition-colors font-medium">
              Terms
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
