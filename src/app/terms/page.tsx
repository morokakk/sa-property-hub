import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  FileCheck2,
  Globe,
  Mail,
  MapPin,
  RefreshCw,
  Scale,
  Server,
  ShieldCheck,
} from 'lucide-react';
import TermsPrintButton from './TermsPrintButton';

const LEGAL_ENTITY = 'Moremela Properties (Pty) Ltd';
const CIPC_REG_NUMBER = '2026/838397/07';
const PLATFORM_DOMAIN = 'https://www.moremelaproperties.co.za';
const CONTACT_EMAIL = 'morokakk@outlook.com';
const LAST_UPDATED = 'January 1, 2027';
const VERSION_LABEL = 'POC Pilot v1.0 (Living Agreement)';
const COPYRIGHT_YEAR = 2026;

export const metadata: Metadata = {
  title: 'Terms & Conditions & Acceptable Use Policy | Moremela Properties',
  description:
    'Official Terms & Conditions, Acceptable Use Policy, and Early-Access Proof of Concept (POC) living agreement for Moremela Properties (Pty) Ltd.',
  alternates: {
    canonical: '/terms',
  },
  openGraph: {
    title: 'Terms & Conditions & Acceptable Use Policy | Moremela Properties',
    description:
      'Official Terms & Conditions, Acceptable Use Policy, and Early-Access Proof of Concept (POC) living agreement for Moremela Properties (Pty) Ltd.',
    url: 'https://www.moremelaproperties.co.za/terms',
    siteName: 'Moremela Properties',
    images: [{ url: '/apple-icon.png', width: 180, height: 180, alt: 'Moremela Properties' }],
    locale: 'en_ZA',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'Terms & Conditions & Acceptable Use Policy | Moremela Properties',
    description:
      'Official Terms & Conditions, Acceptable Use Policy, and Early-Access Proof of Concept (POC) living agreement for Moremela Properties (Pty) Ltd.',
    images: ['/apple-icon.png'],
  },
};

const SUMMARY_PILLARS = [
  {
    number: '1.',
    title: 'Allowed Use',
    description:
      'Lawful South African property underwriting, rental, flip, and development management, lender proposals, and authorised manager delegation.',
  },
  {
    number: '2.',
    title: 'Strictly Prohibited',
    description:
      'Scraping or reselling /auctions GPW feeds, spamming email relays, bypassing security or RLS, or uploading unlawful tenant PII.',
  },
  {
    number: '3.',
    title: 'Software Only (Zero Trust Clearing)',
    description:
      'We never collect rent, hold deposits, or operate a PPRA trust account. Statement banking details are strictly for direct EFT remittance to the landlord or their nominated managing agency.',
  },
  {
    number: '4.',
    title: 'Your Data, Your Responsibility',
    description:
      'You own your portfolio data, act as POPIA Responsible Party for tenant records, and remain responsible for verifying figures and live auction notices with professionals before signing an OTP or bidding.',
  },
] as const;

const TOC_SECTIONS = [
  { id: 'section-1', number: '1', title: 'Acceptance, Eligibility & POC Pilot Status' },
  { id: 'section-2', number: '2', title: 'Permitted Use of the Platform' },
  { id: 'section-3', number: '3', title: 'Prohibited Conduct & Acceptable Use Policy' },
  { id: 'section-4', number: '4', title: 'Automated Modelling & Auction Feeds Only' },
  { id: 'section-5', number: '5', title: 'No Payment Processing or PPRA Trust Account' },
  { id: 'section-6', number: '6', title: 'Landlord POPIA Responsibilities & Third-Party Data' },
  { id: 'section-7', number: '7', title: 'Property Management Mandates & Delegated Access' },
  { id: 'section-8', number: '8', title: 'Local-First Storage, Cloud Sync, Backups & BYOK AI' },
  { id: 'section-9', number: '9', title: 'Intellectual Property & User Data Ownership' },
  { id: 'section-10', number: '10', title: 'Availability, Enforcement, Suspension & Termination' },
  { id: 'section-11', number: '11', title: 'Disclaimer of Warranties & Limitation of Liability' },
  { id: 'section-12', number: '12', title: 'Continual Updates, Governing Law & Contact' },
] as const;

export default function TermsAndConditionsPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 print:bg-white print:text-slate-950">
      {/* 1. HERO HEADER (Deep Institutional Navy #0B132B + Emerald #10B981) */}
      <header className="bg-[#0B132B] text-white border-b border-slate-800 print:bg-white print:text-slate-950 print:border-slate-300">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
          {/* Action Bar (print:hidden) */}
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <Link
              href="/dashboard"
              data-testid="terms-back-to-workspace"
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200 hover:text-white bg-slate-800/80 hover:bg-slate-800 border border-slate-700 px-3.5 py-2 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.75} />
              <span>Back to Workspace</span>
            </Link>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/privacy"
                data-testid="terms-privacy-link"
                className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200 hover:text-white bg-slate-800/80 hover:bg-slate-800 border border-slate-700 px-3.5 py-2 rounded-lg transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.75} />
                <span>Privacy &amp; POPIA Policy</span>
              </Link>
              <TermsPrintButton />
            </div>
          </div>

          {/* Institutional Title & Subtitle (no eyebrow pill) */}
          <div className="space-y-3">
            <h1 className="font-heading text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white print:text-slate-950">
              Terms &amp; Conditions
            </h1>

            <p className="text-xs sm:text-sm text-slate-300 font-medium print:text-slate-600">
              {LEGAL_ENTITY} (Reg. No: {CIPC_REG_NUMBER}) • {VERSION_LABEL} • Last updated: {LAST_UPDATED}
            </p>
          </div>
        </div>
      </header>

      {/* 2. MAIN CONTENT CONTAINER */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Prominent POC Pilot & Living Agreement Banner */}
        <section
          data-testid="poc-terms-disclaimer"
          aria-label="Early-Access Proof of Concept and Living Agreement Notice"
          className="rounded-2xl border-2 border-amber-300 bg-amber-50/90 p-5 sm:p-6 shadow-xs space-y-4 text-slate-800 print:border-slate-400 print:bg-white"
        >
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-amber-100 text-amber-800 border border-amber-300 shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div className="space-y-1">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                Early-Access Proof of Concept (POC) &amp; Living Agreement Notice
              </h2>
              <p className="text-xs font-semibold text-amber-900">
                Mandatory Platform Governance Disclosure: South African Real Estate Underwriting &amp; Portfolio Hub
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-amber-200/80 text-xs leading-relaxed">
            <div className="bg-white/90 rounded-xl p-4 border border-amber-200/90 space-y-1.5">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-amber-700 shrink-0" strokeWidth={1.75} />
                <span>Clause 1: POC Pilot Status &amp; Free Evaluation</span>
              </div>
              <p className="text-slate-700">
                <span className="font-mono font-semibold text-slate-900">www.moremelaproperties.co.za</span> is
                currently operating in an <strong>Early-Access Proof of Concept (POC) pilot phase</strong>. Core
                underwriting, portfolio, and operational tools are provided on an evaluation basis with zero
                subscription billing during the POC. Features, workflows, and data schemas may evolve based on pilot
                feedback; users are strongly encouraged to periodically export local JSON and Excel backups via{' '}
                <Link href="/settings" className="text-emerald-700 hover:underline font-semibold">
                  /settings
                </Link>
                .
              </p>
            </div>

            <div className="bg-white/90 rounded-xl p-4 border border-amber-200/90 space-y-1.5">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 text-amber-700 shrink-0" strokeWidth={1.75} />
                <span>Clause 2: Living Document (Continual Updates)</span>
              </div>
              <p className="text-slate-700">
                Because the platform is actively evolving from POC toward general availability and future paid tiers,
                these Terms &amp; Conditions are a <strong>living document</strong> that will be updated continually.
                The <code className="font-mono text-[11px] bg-slate-100 px-1 py-0.5 rounded">Last updated</code> date
                at the top of this page reflects the active version, and continued use of the platform constitutes
                acceptance of the current version.
              </p>
            </div>

            <div className="bg-white/90 rounded-xl p-4 border border-amber-200/90 space-y-1.5">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-amber-700 shrink-0" strokeWidth={1.75} />
                <span>Clause 3: Estimates Only (Not FAIS, SARS, or Legal Advice)</span>
              </div>
              <p className="text-slate-700">
                All calculations (SARS Transfer Duty, Section 13sex, Law Society of South Africa (LSSA) conveyancing
                and bond registration guidelines, Rule 68 Sheriff auction commissions, Section 118 municipal clearance
                buffers, IBT utility dispute math, and PIE Act eviction reserves) are automated mathematical
                approximations for modelling only, not licensed financial, tax, or legal advice.
              </p>
            </div>
          </div>
        </section>

        {/* 3. EXECUTIVE SUMMARY STRIP (Hairline-divided 4-column plain-text grid) */}
        <section aria-label="Four Platform Governance Pillars" className="space-y-3">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Executive Summary: 4 Platform Governance Pillars
          </h2>

          <div className="bg-white rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-slate-200">
            {SUMMARY_PILLARS.map((pillar, index) => (
              <div
                key={pillar.title}
                className={`p-4 sm:p-5 space-y-1.5 ${
                  index === 0 || index === 1 ? 'sm:border-b lg:border-b-0 border-slate-200' : ''
                } ${index === 0 || index === 2 ? 'sm:border-r lg:border-r-0 border-slate-200' : ''}`}
              >
                <h3 className="text-xs font-bold text-slate-900">
                  {`${pillar.number} ${pillar.title}`}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">{pillar.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 4. QUICK-JUMP TABLE OF CONTENTS (Plain wrapping text links, print:hidden) */}
        <nav
          aria-label="Terms and Conditions Table of Contents"
          className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 print:hidden"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 inline-flex items-center gap-1.5">
              <FileCheck2 className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.75} />
              <span>Sections Index</span>
            </span>
            <span className="text-[11px] text-slate-400">12 Consolidated Clauses</span>
          </div>

          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-xs">
            {TOC_SECTIONS.map((item) => (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  className="inline-flex items-baseline gap-2 text-slate-700 hover:text-emerald-800 hover:underline leading-snug transition-colors"
                >
                  <span className="font-mono text-[11px] font-semibold text-slate-400 shrink-0">
                    {item.number}.
                  </span>
                  <span>{item.title}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {/* 5. INTRODUCTORY BLOCK & 12 CONSOLIDATED TERMS SECTIONS */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-8 text-xs sm:text-sm leading-relaxed">
          {/* Introductory Block */}
          <section className="space-y-3 pb-6 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              Official Terms &amp; Conditions and Acceptable Use Policy: {LEGAL_ENTITY}
            </h2>
            <p className="text-slate-700">
              These Terms &amp; Conditions and Acceptable Use Policy (&quot;Terms&quot;) govern your access to and use
              of the software platform operated by <strong className="text-slate-900">{LEGAL_ENTITY}</strong>{' '}
              (Registration No: <strong className="font-mono text-slate-900">{CIPC_REG_NUMBER}</strong>) at{' '}
              <a
                href={PLATFORM_DOMAIN}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-700 hover:underline font-semibold"
              >
                {PLATFORM_DOMAIN}
              </a>{' '}
              (and any linked deployment domain, public statement portal, deal room, or mandate invitation link). By
              accessing or using the platform, you agree to be bound by the current version of these Terms and our{' '}
              <Link href="/privacy" className="text-emerald-700 hover:underline font-semibold">
                Privacy &amp; POPIA Policy
              </Link>
              .
            </p>
          </section>

          {/* SECTION 1 */}
          <section id="section-1" className="scroll-mt-6 space-y-2 pb-6 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              1. Acceptance, Eligibility &amp; POC Pilot Status
            </h2>
            <p className="text-slate-700">
              These Terms form a binding agreement between you and{' '}
              <strong className="text-slate-900">
                {LEGAL_ENTITY} ({CIPC_REG_NUMBER})
              </strong>
              . To use the platform, you must be at least 18 years old and legally capable of entering into binding
              contracts under South African law (or properly authorised to act on behalf of a juristic entity such as a
              company or trust).
            </p>
            <p className="text-slate-700">
              The platform is currently offered in an <strong>Early-Access Proof of Concept (POC) pilot phase</strong>.
              During the POC, access to core underwriting, portfolio, and operational tools carries zero subscription
              charges. Features, layouts, APIs, and data schemas may evolve, be modified, or be retired as we refine
              the product based on pilot feedback. We provide no uptime or Service Level Agreement (SLA) guarantees
              during the POC. Any future paid plans, billing terms, or commercial tiers will be clearly disclosed
              before activation.
            </p>
          </section>

          {/* SECTION 2 */}
          <section id="section-2" className="scroll-mt-6 space-y-3 pb-6 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              2. Permitted Use of the Platform
            </h2>
            <p className="text-slate-700">
              Subject to your ongoing compliance with these Terms, you are granted a non-exclusive, revocable,
              non-transferable licence to access and use the platform for lawful property investment and management
              activities, including:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-700">
              <li>
                Underwriting residential, multi-let, buy-and-flip, auction, and ground-up development opportunities in
                South Africa.
              </li>
              <li>
                Managing your personal property portfolio or client portfolios where you hold valid legal authority to
                do so.
              </li>
              <li>
                Generating PDF, Excel, CSV, and WhatsApp investor proposals or summaries for bona fide lenders,
                co-investors, accountants, conveyancers, or partners.
              </li>
              <li>
                Inviting authorised property managers via{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/invite/[token]</code> under a
                written or confirmed management mandate.
              </li>
              <li>
                Sharing tokenised{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/statement/[token]</code> or{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/deal-room/[token]</code> links
                strictly with their intended tenants, guarantors, or prospective co-investors.
              </li>
            </ul>
          </section>

          {/* SECTION 3 */}
          <section id="section-3" className="scroll-mt-6 space-y-3 pb-6 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              3. Prohibited Conduct &amp; Acceptable Use Policy (What Is Not Allowed)
            </h2>
            <p className="text-slate-700">
              You agree not to engage in any of the following prohibited activities, and acknowledge that breaches may
              result in immediate suspension or termination of access:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-700">
              <li>
                <strong>Scraping &amp; Feed Resale:</strong> Automated scraping, crawling, bulk harvesting, or
                commercial redistribution or resale of the{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/auctions</code> directory
                (including GPW Government Gazette Legal B Sheriff and private auction feeds).
              </li>
              <li>
                <strong>Email Relay Abuse:</strong> Abusing platform transactional email relays (tenant statement
                emails, mandate invites, or feedback submissions) for spam, harassment, phishing, or unsolicited
                marketing.
              </li>
              <li>
                <strong>Security &amp; Access Bypassing:</strong> Probing, bypassing, or attempting to defeat
                PostgreSQL Row-Level Security (RLS), IP rate limits, authentication guards, or capability tokens (
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/statement/[token]</code>,{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/deal-room/[token]</code>,{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/invite/[token]</code>).
              </li>
              <li>
                <strong>Unlawful or Malicious Data:</strong> Uploading fraudulent, defamatory, malicious, or unlawfully
                obtained personal information, including tenant credit or vetting data entered without signed POPIA
                consent.
              </li>
              <li>
                <strong>Impersonation &amp; Misrepresentation:</strong> Impersonating another landlord, managing agent,
                conveyancer, or financial institution, or representing Moremela Properties outputs as formal financial,
                tax, or legal advice.
              </li>
              <li>
                <strong>Reverse-Engineering &amp; Brokerage:</strong> Reverse-engineering, reselling platform access,
                or using the platform to build a competing scraping or data-brokerage service.
              </li>
            </ul>
          </section>

          {/* SECTION 4 */}
          <section id="section-4" className="scroll-mt-6 space-y-3 pb-6 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              4. Automated Modelling &amp; Auction Feeds Only (No FAIS, SARS, or Legal Advice)
            </h2>
            <p className="text-slate-700">
              {LEGAL_ENTITY} is a software technology provider. It is not a licensed Financial Services Provider (FSP)
              under the <strong>Financial Advisory and Intermediary Services (FAIS) Act (Act 37 of 2002)</strong>, a
              registered SARS tax practitioner, a practising conveyancing attorney, or a registered property
              practitioner. Outputs modelled by the platform (including progressive SARS Transfer Duty brackets, Income
              Tax Act Section 13sex allowances, Law Society of South Africa (LSSA) conveyancing and bond registration
              guideline scales, Municipal Systems Act Section 118 clearance buffers, Rental Housing Act (Act 50 of
              1999) timelines, Inclining Block Tariff utility dispute calculations, and PIE Act (Act 19 of 1998)
              eviction reserves) are automated estimates for informational modelling only.
            </p>
            <p className="text-slate-700">
              In addition,{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/auctions</code> listings compiled
              from GPW Government Gazette Legal B notices and public announcements are informational only because Sheriff
              and private sales are frequently cancelled, postponed, or amended at short notice. You must verify final
              figures with an appointed conveyancer, registered SARS tax practitioner, or bond originator, and verify
              live auction status, Conditions of Sale, and reserve prices directly with the appointed Sheriff or
              auctioneer before signing any Offer to Purchase (OTP), paying a registration deposit, bidding at auction,
              or lodging a municipal dispute.
            </p>
          </section>

          {/* SECTION 5 */}
          <section id="section-5" className="scroll-mt-6 space-y-2 pb-6 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              5. No Payment Processing, Rent Clearing, or PPRA Trust Account
            </h2>
            <p className="text-slate-700">
              Moremela Property Hub is strictly workflow and underwriting software. We do not collect rent, process
              tenant deposits, hold escrow funds, issue credit, handle card payments, or operate a{' '}
              <strong>Property Practitioners Regulatory Authority (PPRA)</strong> trust account. Bank account details
              displayed on generated tenant statements or notices are solely for direct Electronic Funds Transfer (EFT)
              remittance to the landlord or, where an active agency trust mandate is configured, to the nominated
              managing agency&apos;s own account.
            </p>
          </section>

          {/* SECTION 6 */}
          <section id="section-6" className="scroll-mt-6 space-y-2 pb-6 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              6. Landlord POPIA Responsibilities &amp; Third-Party Data
            </h2>
            <p className="text-slate-700">
              Our processing of personal information is detailed in our{' '}
              <Link href="/privacy" className="text-emerald-700 hover:underline font-semibold">
                Privacy &amp; POPIA Policy
              </Link>
              . Under the <strong>Protection of Personal Information Act (POPIA, Act 4 of 2013)</strong>, landlords and
              portfolio owners remain the <strong>Responsible Party</strong> for all tenant, applicant, guarantor,
              buyer, and contractor personal information entered into the platform. You must establish a lawful basis
              and obtain valid consent before entering screening or vetting records, sending transactional statement
              emails, or sharing tokenised links. {LEGAL_ENTITY} acts strictly as an <strong>Operator</strong>{' '}
              processing those records on your documented instructions.
            </p>
          </section>

          {/* SECTION 7 */}
          <section id="section-7" className="scroll-mt-6 space-y-2 pb-6 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              7. Property Management Mandates &amp; Delegated Access
            </h2>
            <p className="text-slate-700">
              Inviting an Operations Manager or Full Managing Agent via{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/invite/[token]</code> establishes
              or records a commercial mandate strictly between the property owner and the managing agent. {LEGAL_ENTITY}{' '}
              is not a party to any management agreement, fee dispute, or commission invoice between those parties.
            </p>
            <p className="text-slate-700">
              Property owners are responsible for reviewing granted scopes and revoking access promptly when a mandate
              ends or changes. Any managing agent operating under{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">agency_trust</code> rent collection
              is solely responsible for holding a valid <strong>PPRA Fidelity Fund Certificate (FFC)</strong> and
              maintaining a compliant statutory trust account in terms of the Property Practitioners Act.
            </p>
          </section>

          {/* SECTION 8 */}
          <section id="section-8" className="scroll-mt-6 space-y-2 pb-6 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              8. Local-First Storage, Cloud Sync, Backups &amp; Optional BYOK AI
            </h2>
            <p className="text-slate-700">
              Without Cloud Sync, workspace data is stored locally in your browser under{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                sa_property_portfolio_hub_v1
              </code>{' '}
              and can be cleared by browser resets or device changes. When you opt in to Cloud Sync, data is stored on
              Supabase infrastructure in Frankfurt (<code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">eu-central-1</code>)
              subject to Row-Level Security. Regardless of storage mode, you remain responsible for periodically
              exporting local JSON and Excel backups via{' '}
              <Link href="/settings" className="text-emerald-700 hover:underline font-semibold">
                /settings
              </Link>
              .
            </p>
            <p className="text-slate-700">
              Optional Bring-Your-Own-Key (BYOK) AI document parsing (using your own Anthropic or Google Gemini API
              credentials) executes under your personal API account and billing terms. Automated extraction can make
              mistakes; you must review and verify every AI-extracted figure, date, and meter reading before saving it
              to your portfolio or issuing a statement.
            </p>
          </section>

          {/* SECTION 9 */}
          <section id="section-9" className="scroll-mt-6 space-y-2 pb-6 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              9. Intellectual Property &amp; User Data Ownership
            </h2>
            <p className="text-slate-700">
              {LEGAL_ENTITY} retains all intellectual property rights in the platform software, user interface, design
              system, calculation engines, and the Moremela brand and emblem. You may not copy, resell, or redistribute
              the platform&apos;s proprietary code, brand assets, or compiled auction feeds outside the permitted uses
              in Section 2.
            </p>
            <p className="text-slate-700">
              You retain full ownership of all portfolio records, property inputs, uploaded metadata, notes, and
              exported reports that you create on the platform. You grant {LEGAL_ENTITY} only the limited, worldwide,
              royalty-free licence necessary to host, store, synchronise, back up, and render those records and outputs
              strictly at your direction. In addition, solely for cloud-synced accounts (strictly excluding Local-Only
              browser data and all tenant or personal identifiers), you grant {LEGAL_ENTITY} a narrow licence to
              compile irreversibly de-identified, aggregated regional market benchmarks from property and cost metrics,
              subject to a minimum threshold of at least 15 distinct accounts per investment node as detailed in our{' '}
              <Link href="/privacy" className="text-emerald-700 hover:underline font-semibold">
                Privacy &amp; POPIA Policy
              </Link>
              .
            </p>
          </section>

          {/* SECTION 10 */}
          <section id="section-10" className="scroll-mt-6 space-y-2 pb-6 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              10. Availability, Enforcement, Suspension &amp; Account Termination
            </h2>
            <p className="text-slate-700">
              We reserve the right to suspend, throttle, or permanently terminate access for any account or IP address
              that violates the Acceptable Use Policy (Section 3), abuses transactional email or API rate limits,
              engages in unlawful behaviour, or poses a security risk to the platform or its users.
            </p>
            <p className="text-slate-700">
              You may export your portfolio data and stop using the platform at any time. To request permanent deletion
              of a cloud-synced account and associated records, email{' '}
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="text-emerald-700 hover:underline font-semibold font-mono"
              >
                {CONTACT_EMAIL}
              </a>
              . Minimal audit logs may be retained where required by law or to prevent repeat abuse.
            </p>
          </section>

          {/* SECTION 11 */}
          <section id="section-11" className="scroll-mt-6 space-y-2 pb-6 border-b border-slate-200">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              11. Disclaimer of Warranties &amp; Limitation of Liability
            </h2>
            <p className="text-slate-700">
              During the Early-Access POC pilot, the platform and all data feeds are provided{' '}
              <strong>&quot;as is&quot;</strong> and <strong>&quot;as available&quot;</strong> without warranties of
              uninterrupted availability, error-free calculation, or fitness for a particular investment purpose.
            </p>
            <p className="text-slate-700">
              To the maximum extent permitted under South African law, including the{' '}
              <strong>Consumer Protection Act (Act 68 of 2008)</strong> and the{' '}
              <strong>Electronic Communications and Transactions Act (Act 25 of 2002)</strong>, {LEGAL_ENTITY}, its
              directors, officers, and contributors shall not be liable for any indirect, incidental, special,
              consequential, or pure economic or investment losses arising from auction bids, property acquisitions,
              renovation overruns, contractor disputes, tenant defaults, data loss where local backups were not kept,
              or reliance on automated modelling estimates. Nothing in these Terms excludes liability that cannot
              lawfully be excluded under South African legislation.
            </p>
          </section>

          {/* SECTION 12 */}
          <section id="section-12" className="scroll-mt-6 space-y-4">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              12. Continual Updates, Governing Law &amp; Contact
            </h2>
            <p className="text-slate-700">
              These Terms are a <strong>living document</strong> that will be updated continually throughout the POC
              pilot and subsequent commercial releases. Changes take effect once published with an updated{' '}
              <strong>&quot;Last updated&quot;</strong> date at the top of this page. These Terms are governed by and
              construed in accordance with the laws of the <strong>Republic of South Africa</strong>, and any dispute
              arising out of or relating to the platform falls under the non-exclusive jurisdiction of the competent
              courts in <strong>Gauteng, South Africa</strong>.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-5 rounded-2xl bg-[#0B132B] text-white border border-slate-800 print:bg-slate-50 print:text-slate-950 print:border-slate-300">
              <div className="space-y-1">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 print:text-slate-500 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.75} />
                  <span>Legal Entity</span>
                </span>
                <p className="font-bold text-sm">{LEGAL_ENTITY}</p>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 print:text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.75} />
                  <span>CIPC Registration Number</span>
                </span>
                <p className="font-mono font-bold text-sm text-[#10B981] print:text-emerald-800">
                  {CIPC_REG_NUMBER}
                </p>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 print:text-slate-500 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.75} />
                  <span>Legal &amp; Support Email</span>
                </span>
                <p className="font-mono font-semibold text-sm">
                  <a href={`mailto:${CONTACT_EMAIL}`} className="underline hover:text-[#10B981]">
                    {CONTACT_EMAIL}
                  </a>
                </p>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 print:text-slate-500 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.75} />
                  <span>Website</span>
                </span>
                <p className="font-mono font-semibold text-sm">
                  <a
                    href={PLATFORM_DOMAIN}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-[#10B981]"
                  >
                    {PLATFORM_DOMAIN}
                  </a>
                </p>
              </div>

              <div className="space-y-1 sm:col-span-2 lg:col-span-1">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 print:text-slate-500 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.75} />
                  <span>Jurisdiction</span>
                </span>
                <p className="font-semibold text-sm">Gauteng, Republic of South Africa</p>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 print:text-slate-500 flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.75} />
                  <span>Related Policy</span>
                </span>
                <p className="font-semibold text-sm">
                  <Link href="/privacy" className="underline hover:text-[#10B981]">
                    Privacy &amp; POPIA Policy
                  </Link>
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Bottom Print & Return Footer */}
        <footer className="pt-2 pb-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 border-t border-slate-200">
          <div>
            &copy; {COPYRIGHT_YEAR} <strong className="text-slate-700">{LEGAL_ENTITY}</strong> (Reg. No:{' '}
            {CIPC_REG_NUMBER}) • All Rights Reserved.
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-x-5 gap-y-2 shrink-0 print:hidden">
            <Link href="/privacy" className="text-slate-600 hover:text-slate-900 font-semibold whitespace-nowrap">
              Privacy &amp; POPIA Policy
            </Link>
            <Link href="/settings" className="text-slate-600 hover:text-slate-900 font-semibold whitespace-nowrap">
              Investor Profile &amp; Settings
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-800 font-semibold whitespace-nowrap"
            >
              <span>Return to Portfolio Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
