# Moremela Property Investment Hub

**Platform Version:** `v2.10.0` *(11-Slice Store, SA Auctions Directory, Property Manager Delegation, Dedicated Accountant Workbench & 4-Strategy Engine)*  
**Primary Jurisdiction:** Republic of South Africa *(SPLUMA 16 of 2013, Sectional Titles Act 95 of 1986 & STSMA 8 of 2011, Housing Consumers Protection Measures Act 95 of 1998, SARS VAT Act 89 of 1991, Income Tax Act 58 of 1962 Sec 13sex)*  
**System Baseline:** Next.js 16 (App Router), React 19, TypeScript 7.1, Tailwind CSS v4, Zustand v5

[![TypeScript](https://img.shields.io/badge/TypeScript-7.1-blue.svg)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-16.5-black.svg)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3-blue.svg)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4.3-38bdf8.svg)](https://tailwindcss.com/)
[![Zustand](https://img.shields.io/badge/Zustand-v5.1-orange.svg)](https://github.com/pmndrs/zustand)
[![Tests](https://img.shields.io/badge/Vitest-2114%20Passed%20(200%20Files)-brightgreen.svg)](https://vitest.dev/)
[![E2E](https://img.shields.io/badge/Playwright-Multi--Device-purple.svg)](https://playwright.dev/)
[![Compliance](https://img.shields.io/badge/SARS%20%2F%20LPC%20%2F%20RHA-2026%20Compliant-emerald.svg)](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/sarsTax.ts)

---

## 1. Platform Identity & Value Proposition

The **Moremela Property Investment Hub** addresses the structural complexities unique to the South African property ecosystem:
- **Statutory Municipal Realities:** Volatile municipal billing (City of Johannesburg, City of Cape Town, eThekwini, Eskom direct), Section 118 clearance arrears, advance 4–6 month municipal deposits, and municipal dispute resolution procedures.
- **South African Tax & Legal Frameworks:** Progressive SARS Transfer Duty schedules (2024–2026 tax bands), Legal Practice Council (LPC) recommended conveyancing tariffs, Section 11(a) operating deductions vs. Section 13sex 5% annual commercial residential building allowances, and Section 12(a) VAT exemptions on residential rental supplies.
- **Operational Archetypes:** Grounded in proven South African execution models:
  - **The Suburban Flipper (*Steve Baron Archetype*):** 10-trade Bill of Quantities (BOQ), retail replacement value vs. negotiated cash contractor outlays to quantify sponsor sweat-equity savings, contractor milestone draw schedules (20/30/30/20 retention), time-decay holding burn sensitivity matrices (+30/60/90/120 days), and dual exit paths (Market Disposition vs. BRRRR Equity Extraction).
  - **The High-Yield Multi-Let Scaler (*PropertyBull Archetype*):** Canonical multi-unit lease arrays (`leases[]`), cellular tower and rooftop billboard ancillary cashflow routing, prepaid sub-meter vending commission reconciliations (8–15%), and tokenized POPIA-compliant tenant statement ledgers.
  - **The Township / Infill Micro-Developer (*Witness Mdaka Archetype*):** Build-to-Rent active construction management, phased cash ("brick-by-brick") facilities, TUHF/uMaStandi DFI 15-year financing, and per-unit acquisition/rehab benchmarking.
  - **The Ground-Up & Subdivision Developer:** Pre-construction statutory paper rights tracking (SPLUMA rezoning, Surveyor-General diagram approval, municipal building plans, NHBRC enrolment, sectional title register, occupancy certificates), soft cost stacks (professional team, SPLUMA Sec 42 bulk contributions), bank pre-sales hurdles, debt wipeout breakeven math, and the **Hybrid Split-Exit Strategy** (selling units to extinguish development loans and retaining units for rental cashflow with automated SARS Section 13sex 55% tax deductions).

---

## 2. Core Module Inventory

### 2.1 Executive Dashboard (`/dashboard`)
* **Live Route:** [`src/app/dashboard/page.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/dashboard/page.tsx)
* **Global Portfolio KPIs:** Aggregates Gross Asset Value (GAV), total active bond liabilities, private syndicate debt, drawn senior development facilities, and net equity via the memoized [`usePortfolioSummary`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/store/selectors/portfolioSummarySelector.ts) selector hook.
* **Liquid Capital Reserve ("War Chest"):** Tracks total deployable capital combining unallocated liquid cash reserves, ring-fenced contractor retentions, and pre-approved private investor credit lines.
* **4-Slice Asset Allocation Donut:** Reconciles Active Rentals, Ongoing Flips, Active Developments (`developmentsValueZAR` strictly for unsold/un-graduated units), and Liquid Cash Reserve to 100.0% precision without balance-sheet double counting.
* **Automated BRRRR Equity Alerts:** Evaluates holding seasoning (`>= 6 months`) and Loan-to-Value (`LTV < 0.70`) to trigger automated capital extraction notices with maximum 80% LTV bank refinance modeling.
* **Contract & Statutory Deadlines ([`UpcomingDeadlines.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/dashboard/UpcomingDeadlines.tsx)):** Aggregates upcoming lease expiries, Body Corporate AGMs, Section 118 rates clearances, private funding maturities, and active Development statutory approval gates & urgent `Statutory Objection` alerts (automatically excluding `Completed` developments).

### 2.2 Opportunity Analyzer (`/analyzer`)
* **Live Route:** [`src/app/analyzer/page.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/analyzer/page.tsx)
* **Deal-Sourcing Triage:** Multi-channel deal ingestion supporting Auction purchases (with buyer's premium and VAT calculations), Distressed Sales (Section 118 municipal arrears isolation), iGrow developer units, private treaty agent listings, direct off-market owners, and raw land / infill parcels.
* **4-Strategy Investment Matrix:** Institutional underwriting across four distinct strategies:
  1. *Buy & Hold Rental:* Cap rate, monthly net cashflow, Cash-on-Cash ROI, DSCR, and Section 11(a) vs Section 13sex deductions.
  2. *Buy & Flip:* 10-trade BOQ, sponsor sweat-equity savings, holding burn matrices (+30/60/90/120 days), and 27% corporate tax reserves.
  3. *Hybrid BRRRR:* Post-rehab ARV refinancing, equity extraction, and capital recycling speed.
  4. *Ground-Up / Subdivision Development:* Hard build rate per $m^2$, 7.5% contingency, 8-line SPLUMA Sec 42 bulk schedule, 2-stage timeline burn (Pre-Approval vs Construction S-Curve), and debt wipeout breakeven.
* **Statutory Cost Engines ([`sarsTax.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/sarsTax.ts)):** Pure calculation engines computing 2025/2026 progressive SARS Transfer Duty ([`calculateSarsTransferDuty`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/sarsTax.ts)), Deeds Office registration tiers, LPC conveyancing legal fees, bond registration costs, statutory **High Court Rule 68 Sheriff Commission** (`calculateSheriffCommissionZAR`), private/high-street buyer commission (`calculatePrivateAuctionCommissionZAR`), 10% unknown arrears buffer, and factual reserve headroom.
* **Batch Deal Scout & Google Places API (New):** Universal ephemeral **Batch Deal Scout** modal (`14-column` template, `6-channel` Buy-Box triage engine in [`batchDealTriage.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/batchDealTriage.ts)), plus server-side `/api/maps/*` address autocomplete, corridor matching, and 1-click amenity scoring (reused via [`AddressAutocompleteInput.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/common/AddressAutocompleteInput.tsx) across `/rentals`, `/flips`, and `/developments`).
* **Bond Cancellation & Exit Legal Friction:** Models statutory conveyancing cancellation fees (default `R5,200` incl. 15% VAT based on the 1 July 2026 LSSA base cancellation tariff + Deeds Office cancellation levy + bank instruction fee) and the **National Credit Act (NCA) Section 125 90-Day Early Settlement Penalty** toggle (`Notice Given = R0` penalty vs. `No 90-Day Notice = 90 days' bond interest` or custom bank settlement quote override).
* **Closed-Form MAO Inverse Solver ([`maoSolver.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/maoSolver.ts)):** Maximum Allowable Offer solver determining maximum strike bids based on hurdle internal rates of return (IRR), desired flip ROI, target net cap rates, and PIE Act eviction risk reserves. When early termination notice is not given on a geared flip, the engine incorporates the bid-dependent 90-day penalty factor $k_{\text{penalty}} = (\text{LTV}/100) \times (\text{Rate}/100) \times (90/365)$ into the closed-form denominator in $O(1)$ without circular iteration.
* **Deterministic Deal Intelligence & 4-Strategy Verdict Engine ([`dealIntelligence.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/dealIntelligence.ts) & [`DealIntelligencePanel.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/analyzer/DealIntelligencePanel.tsx)):** Evaluates Rental, Flip, BRRRR, and Development viability against empirical benchmarks across **35 South African investment corridors** ([`investmentNodes.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/constants/investmentNodes.ts)) calibrated with 2026/27 statutory municipal tariffs. When `Development` strategy is active, evaluates against 4 development hurdles (POC $\ge 20\%$, YoC $\ge 12\%$, debt wipeout $\le 65\%$, developer equity $\le$ War Chest reserve) and surfaces 1-click deal-repair levers (Max Allowable Land Bid, 75% LTC TUHF/DFI facility, or required scheme GDV).
* **Context-Aware Municipal Zoning Rights & Bulk Envelope Engine ([`ZoningEnvelopeSubPanel.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/analyzer/ZoningEnvelopeSubPanel.tsx) & [`zoning.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/zoning.ts)):** Evaluates statutory town planning bulk (Floor Area Ratio / FAR), ground footprint coverage %, height storeys, density caps ($du/ha$), and SPLUMA Section 42 rezoning triggers. Features context-aware progressive disclosure: completely hides land-use bulk fields when analyzing Sectional Title non-developments (since individual sectional units do not control underlying erf FAR/coverage), and defaults to collapsed on standard single-unit flips with authoritative prop synchronization and 1-click parameter expansion.
* **Location Scorecard:** 4-node spatial amenity evaluation measuring accessibility to transport corridors, employment nodes, educational institutions, and retail hubs.
* **One-Click Promotion Pipeline:** Seamlessly promotes screened deals to active execution:
  - `promoteOpportunityToFlip`: Automatically transfers purchase basis, rehabilitation budgets, and initializes regional Certificate of Compliance (CoC) trackers.
  - `promoteOpportunityToRental`: Synthesizes tenant lease contracts, sets initial bank bond repayments, and integrates into monthly cashflow projections.
  - `promoteOpportunityToDevelopment`: Transfers land price, buildable bulk area ($m^2$), unit configuration, and 8-item soft cost allowance into `/developments`.

### 2.3 Buy-and-Flip Manager (`/flips`)
* **Live Route:** [`src/app/flips/page.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/flips/page.tsx)
* **10-Trade BOQ Architecture:** Bill of Quantities itemized across 10 South African construction trades (Demolition, Plumbing, Electrical, Ceilings, Kitchens, Bathrooms, Flooring, Painting, Roofing, Security/Exterior) with contractor quote reconciliation.
* **Sponsor Economics:** Dual-accounting tracking retail replacement value vs. negotiated cash contractor outlays to quantify sponsor sweat-equity savings.
* **Contractor Drawdown Milestones:** Standardized 4-phase drawdown framework:
  1. *Phase 1 (20%):* Mobilization deposit & bulk material delivery.
  2. *Phase 2 (30%):* First fix wet works, plumbing rough-in, electrical conduit.
  3. *Phase 3 (30%):* Finishes, cabinetry, tiling, sanitaryware, ceilings, and paint.
  4. *Phase 4 (20%):* Snag list resolution, Certificate of Compliance handover, and final retention release.
* **Time-Decay Holding Sensitivity:** Real-time matrix calculating financial burn under 30, 60, 90, and 120-day delays driven by Deeds Office lodgement queues and Section 118 council backlogs, identifying zero-margin collapse thresholds.
* **Region-Smart CoC Engine:** City of Cape Town / Coastal beetle & plumbing by-law compliance vs. Inland Gauteng electrical & electric fence mandates.
* **Progressive Disclosure for Municipal Zoning & Multi-Let Consent Rights ([`FlipProjectHeader.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/flips/FlipProjectHeader.tsx) & [`FlipProjectModal.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/flips/modals/FlipProjectModal.tsx)):** In the active flip project header ([`FlipProjectHeader.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/flips/FlipProjectHeader.tsx)), renders a compact zoning pill (e.g. `Residential 1 (As-of-Right)`) with contextual bulk and consent use hover tooltips for qualifying freehold, multi-unit, and build-to-rent projects. Inside the Add/Edit Flip modal ([`FlipProjectModal.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/flips/modals/FlipProjectModal.tsx)), dynamically reveals a collapsible configuration drawer with 4 South African statutory presets (`Res 1`, `Res 3`, `Res 4`, `Township Infill`) and municipal consent use checkboxes (`2nd Dwelling / Cottage`, `Backyard Micro-Units`, `Student Commune`) for `Build-to-Rent` and multi-unit setups, while strictly hiding it and scrubbing zoning payloads for Sectional Title properties.
* **Project Tasks & Auto-Synced Flip Deadlines ([`ProjectTasksModal.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/common/ProjectTasksModal.tsx) & [`taskSync.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/store/utils/taskSync.ts)):** Compact mobile-safe header trigger pill (`Tasks (N)` on `<sm`, `Tasks (N Open)` on `sm:`) opening `ProjectTasksModal` with 1-tap Priority/Recurrence/Due Date pills and `"Open in /tasks"` deep-linking. Automatically schedules Section 118 municipal clearance (Urgent on `Disputed`), Target Exit Handover (`-14d`), PIE Act eviction (`Urgent +3d`), rolled-up Pending CoCs (`-21d`), and AGM reminders with snooze/completion protection and `"Sync N Missing Reminders"` backfill.
* **Itemized Exit Friction & Refinance Accounting:** Full legal and agent fee breakdowns in [`FlipExitModal.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/flips/modals/FlipExitModal.tsx), [`calculateFlipFinancials`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/flips.ts), and [`calculateArchivedFlipFinancials`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/flips.ts). On open-market flip dispositions, estate agent commission, bond cancellation fees (`R5,200`), and NCA 90-day penalty interest are deducted from net proceeds; on Build-to-Rent / BRRRR equity extractions (`convertFlipToRental`), estate agent commission is eliminated (`R0`) while retaining statutory bond cancellation (`R5,200`) and NCA 90-day penalty interest on geared acquisitions to prevent post-conversion profit distortion.
* **Dual Exit Execution:**
  - `markFlipAsCompleted`: Records net proceeds, settles linked facilities, and credits capital to `liquidCapitalReserve`.
  - `convertFlipToRental`: Transitions flip to rental portfolio, carrying forward cumulative renovation costs into purchase price basis, re-pointing syndicate funding debt, and initializing Section 13sex tax shield tracking.

### 2.4 Developments Manager (`/developments`)
* **Live Route:** [`src/app/developments/page.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/developments/page.tsx)
* **Ground-Up & Subdivision Underwriting:** Purpose-built for South African sectional title clusters, residential subdivisions, township infill micro-units, and commercial-to-residential conversions.
* **Top 6-Card KPI Scoreboard ([`DevelopmentKpiBanner.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/developments/DevelopmentKpiBanner.tsx)):**
  1. *Total Development Cost (TDC):* Aggregates land acquisition, Section 118 municipal arrears, 8-line soft costs, active hard build BOQ, contingency reserves, and holding carrying burns (with R/m² and R/unit metrics).
  2. *Gross Development Value (GDV):* Total list prices across all units, accounting for VAT-registered developer output/input VAT claims (`gdv / 1.15`) or R0 transfer duty for private purchasers.
  3. *Profit on Cost (POC %):* Return on TDC before tax and after 27% corporate tax provision.
  4. *Hard Build Rate:* Budgeted build rate per m² vs. actual active BOQ spend pacing (defaulting to user settings baseline).
  5. *Pre-Sales Hurdle & S-Curve Debt Wipeout:* Commercial bank pre-sales threshold tracking (`preSalesHurdlePercent`) and closed-form unit sales required to extinguish senior development debt.
  6. *Hybrid Split-Exit Summary:* Split between units sold to extinguish senior debt and units retained for long-term rental cashflow.
* **6-Card Paper Rights Compliance Gatekeeper ([`DevelopmentApprovalsTab.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/developments/DevelopmentApprovalsTab.tsx)):** Visual status gatekeeper for 6 statutory milestones (SPLUMA Rezoning/Subdivision, SG Diagram Approval, Municipal Building Plans, NHBRC Enrolment, Sectional Title Register, Occupancy Certificate) with target dates, automated 14-day advance warning & `Objection / Query` tasks (`taskSync.ts`), a compact header `Tasks` pill opening `ProjectTasksModal` (locked to `readOnly` inside `/deal-room/[token]`), and `"Sync N Missing Reminders"` backfill.
* **S-Curve Senior Debt Wipeout Waterfall ([`DevelopmentFinanceTab.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/developments/DevelopmentFinanceTab.tsx)):** Models senior construction debt facilities, S-Curve monthly interest burn, drawdowns, repayments, and closed-form debt wipeout math ($\lceil \text{Facility Limit} / \text{Avg Unit Price} \rceil$).
* **Unit Inventory & Hybrid Split-Exit Table ([`DevelopmentUnitInventoryTab.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/developments/DevelopmentUnitInventoryTab.tsx)):** Unit-by-unit inventory (`Available`, `Reserved`, `Bond Approved`, `Sold & Transferred`, `Retained for Rental`), unified Add/Edit unit modal (auto-promoting `Available` units to `Reserved (OTP Signed)` when buyer/conveyancer details are saved), `"Sold & Transferred"` status-dropdown interception & post-transfer lock, atomic `sellDevelopmentUnit` debt paydown with `conveyancerRef`, and 1-click **"Graduate Retained Units to Rentals"** CTA.
* **SPLUMA Sec 42 Municipal Bulk Services & Professional Team Schedule ([`DevelopmentCostStackTab.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/developments/DevelopmentCostStackTab.tsx)):** Models professional team fees (Town Planner, Architect, Engineer, QS, NHBRC), SPLUMA Section 42 municipal bulk services contributions (water, sewer, electricity), 10-trade construction BOQ, and shared supplier book autocomplete via [`SupplierDirectoryModal.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/common/SupplierDirectoryModal.tsx).
* **Cross-Module Bridges:**
  - `promoteOpportunityToDevelopment`: Promotes screened deals from `/analyzer` directly into developments with land price, zoning rights, and build costs carried over.
  - `graduateRetainedUnitsToRental`: Auto-scaffolds a multi-unit property in `/rentals` with prepaid sub-meter leases, transfers residual debt balance, and activates SARS Section 13sex 55% tax deductions when retaining $\ge 5$ new residential units.
  - **Institutional Feasibility in `/proposal` ([`DevelopmentFeasibilitySection.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/proposal/DevelopmentFeasibilitySection.tsx)):** Dynamic development feasibility tear-sheets with capital stack visualizations, pre-sales sensitivity matrices, and statutory approval gatekeeper badges.

### 2.5 Rental Portfolio Manager (`/rentals`)
* **Live Route:** [`src/app/rentals/page.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/rentals/page.tsx)
* **Multi-Let Lease Architecture:** Canonical `leases[]` array supporting single residential units, dual-living configurations, block-of-flats, and student communes without flat-field anti-patterns, paired with conditional multi-unit municipal zoning presets and density guardrails ([`rentalZoning.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/rentalZoning.ts)).
* **Open-Day Applicant Tracker ([`RentalApplicantsModal.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/rentals/modals/RentalApplicantsModal.tsx)):** Quick-capture waitlist, viewing, applied, and vetted applicant pipeline persisted in `properties.applicants` JSONB with credit scorecard links and 1-tap `Onboard` directly into vacant unit leases.
* **RHA Turnover Clocks & Overflow Task Access ([`taskSync.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/store/utils/taskSync.ts) & [`RentalCard.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/rentals/RentalCard.tsx)):** Automatically schedules `-7d` RHA Section 5(3)(e) Joint Exit Inspection tasks (`task-rental-exit-insp-*`) on `'Notice Given'` leases and Urgent `+7d`/`+14d` RHA Section 5(3) Deposit Refund deadlines (`task-rental-deposit-*`) keyed to archived lease IDs upon `finalizeTenantMoveOut`, accessible via the overflow-only `More (...) -> Tasks` menu inside `RentalCard` (keeping card layout bloat-free).
* **8-Point Property Inspection & Deposit Deduction Engine ([`inspections.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/inspections.ts)):** Fully compliant with **Section 5(3)(e)–(k) of the South African Rental Housing Act (Act 50 of 1999)**:
  - **Onboarding ([`LeaseInspectionDrawer.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/rentals/modals/LeaseInspectionDrawer.tsx)):** 15-second mobile "Tap-Only-What's-Broken" 8-category checklist (`Walls, Paint & Ceilings`, `Floors, Tiles & Skirting`, `Doors, Locks, Keys & Remotes`, `Windows, Glass & Blinds`, `Plumbing, Taps & Geyser`, `Electrical, Lights & Plugs`, `Kitchen Stove, Oven & Cupboards`, `Meters, Exterior & Parking`), Cloud Photo Vault URL attachment, and 1-click WhatsApp inspection delivery for electronic tenant acknowledgement.
  - **Move-Out & Settlement ([`TenantNoticeModal.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/rentals/modals/TenantNoticeModal.tsx)):** Side-by-side Ingoing vs. Exit condition diffing, automated degraded-item detection (`Good`/`Fair` ingoing degraded to `Defective` exit), itemized contractor repair deductions, live `netDepositRefundableZAR` auto-sync, excess damage shortfall alerts (`excessDamageShortfallZAR`), and 5-year statutory audit trail retention on `ArchivedLease`.
  - **Public Tenant Portal ([`TenantStatementViewer.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/statements/TenantStatementViewer.tsx)):** Secure tokenized viewer with a dual-tab switcher (`Monthly Statement Ledger` | `Inspection & Condition Report` via `?tab=inspection`) featuring itemized defect photos and a 1-click **"Confirm & Agree via WhatsApp"** digital handshake for statutory compliance.
* **Lean Maintenance Ticketing & Work Order Lifecycle ([`MaintenanceModal.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/rentals/modals/MaintenanceModal.tsx)):**
  - **3-Stage Lifecycle:** Color-coded status badges (**Amber** `Open`, **Blue** `In Progress`, **Emerald** `Resolved`) with 1-click status cycling and inline cost updates via `InlineEditableAmount`.
  - **Supplier Directory Dispatch:** 1-click **"Dispatch to Contractor (WhatsApp)"** action linking to the shared mobile-first [`SupplierDirectoryModal.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/common/SupplierDirectoryModal.tsx) (`Manage Suppliers`) with clean, emoji-free work order dispatch templates.
  - **Interactive Final Resolution Flow:** Clicking **"Mark Resolved"** opens an inline input strip for **Final Invoice Amount (R)** and optional **Invoice #**, ensuring realized cash-flow only deducts actual incurred expenses.
  - **Automated Cloud & Server Check:** Opening the modal triggers `checkCloudAndTenantTickets()`, automatically syncing new tenant reports from Supabase or server memory into the landlord's Zustand store.
* **Tenant Maintenance Intake Portal & Direct Database Persistence ([`submitTenantMaintenanceTicket.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/actions/submitTenantMaintenanceTicket.ts)):**
  - **Interactive Public Intake:** Public tenant statements feature a responsive **"Report Maintenance"** action opening a structured intake dialog (Category, Urgency level, Issue Description, and Preferred Access Window), with external Photo Vault links validated via [`sanitizeSafeHttpUrl`](src/lib/utils/urlSanitizer.ts).
  - **Capability-Token & Dual-Auth Server Actions:** `submitTenantMaintenanceTicket` validates lease capability tokens (allowing `leaseId` fallback only for un-tokenized demo leases), enforces category/urgency allowlists and sliding-window rate limits, generates tracking references (e.g. `WO-4921`), and persists via targeted JSONB lookup into `properties.maintenance_history`; `getTenantReportedMaintenance` requires either an authenticated landlord Supabase JWT or a valid tenant capability token.
  - **Instant WhatsApp Bridge:** Automatically copies pre-formatted request copy to clipboard and opens WhatsApp pre-populated with the generated ticket reference.
* **Disposal & Exit Settlement Engine ([`ExitSaleModal.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/rentals/modals/ExitSaleModal.tsx) & [`calculateDisposalMetrics`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/rentals.ts)):** Reconciles gross capital gains, estate agent commission (private treaty vs. agent), bond cancellation fees (`R5,200`), NCA 90-day early termination penalties, and negative-equity settlement shortfall warnings (`shortfallToSettleZAR`) when debt and legal friction exceed realized sale value.
* **Ancillary Income Matrix:** Commercial non-lease revenue aggregation (MNO cellular towers, rooftop advertising billboards, dedicated parking bays, storage units).
* **Prepaid Sub-Metering vs. Post-Paid Ledger:** Transparent reconciliation of vending platform fees (8–15% deductions from Net Operating Income) against direct municipal utility statements.
* **Municipal Dispute State Machine:** Full lifecycle handling of inaccurate council billing (Logged -> Dispute Lodged -> In Escalation -> Credit Passed -> Ombudsman Referral) with automated formal PDF dispute letter generation.
* **SARB PMT Bond Calculator:** South African Reserve Bank amortization calculations accounting for prime lending rate movements, capital repayments, and tax-deductible interest portions.
* **Tenant Vetting & Public Statements ([`vettingEngine.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/vettingEngine.ts)):** Credit check risk grading (Grades A through D), statutory deposit multiplier recommendations (1.0x to 2.0x), and secure tokenized tenant statement portals (`/statement/[lease_id]`) with POPIA-compliant privacy redaction.
* **Portfolio Groups, Property Manager Delegation & Commission Invoicing:** Organise properties into collapsible folders (`portfolioGroups.ts`), delegate single or bulk groups via `/invite/[token]` (`DelegatePropertyModal.tsx`, dual unique-index conflict protection), manage owner-approved tenant applicants, issue single/bulk SARS-compliant commission invoices (`agencyCommission.ts`, stripping pass-through utilities & matching split-month allocations in `20261230_commission_rent_allocations_parity.sql`), and track portfolio-wide earnings in `ManagerCommissionLedgerDrawer` (`Paid` / `Approved` / `Awaiting` rollup, SA tax-year CSV register, `ITR12 (.xlsx)` shortcut, and historical post-revocation access via RLS).

### 2.6 Proposal Generator & Universal Financial Exports (`/proposal`)
* **Live Route:** [`src/app/proposal/page.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/proposal/page.tsx)
* **Deterministic Funding Structurer ([`proposalIntelligence.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/proposalIntelligence.ts)):** Recommends optimal capital stack structures (Private Lender Fixed Coupon, Syndicate JV Profit Split, Bullet Maturity, or Hybrid Bank + Mezzanine) calibrated to the deal's cashflow coverage, holding duration, and sponsor equity margin.
* **Inline Proposal Copy Editing & 2-Level Rollback ([`EditableProposalBlocks.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/proposal/EditableProposalBlocks.tsx), [`proposalCopy.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/proposalCopy.ts)):** Features a 3-state `Edit Copy` → `Done Editing` / `Save Copy` toolbar toggle (`data-testid="toggle-edit-copy-mode"`) and banner action button for inline editing of Executive Summary, consolidated Section 1 Deal Thesis Highlight Quote (`dealThesisQuote`), Sponsor Mandate, Section 1B Strengths & Mitigants, Strategy Rationale intro, and Footer Special Conditions—while keeping all KPI, capital requirement, and return numbers strictly formula-locked. Supports per-field `↺ Reset` and full-document rollback with a 5-second Undo toast, `@media print` A4 hygiene (`print:hidden` edit chrome), live WhatsApp pitch sync, and cross-device Supabase persistence via `profiles.proposal_copy_overrides`.
* **Institutional PDF Tear-Sheets:** Dynamic, client-side PDF generation producing institutional investor memorandums with executive summaries, photo vaults, return waterfalls, and capital repayment tranches. Reconciles 100.0% of exit legal friction and bond cancellation costs within the "Use of Funds" and net return schedules.
* **1-Click WhatsApp Syndication ([`whatsappFormatter.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/whatsappFormatter.ts)):** Generates concise, pre-formatted deal pitch copy and mobile WhatsApp URLs for rapid syndicate outreach, incorporating live `dealThesisQuote` / `customConditionsNote` edits plus itemized acquisition and exit legal friction.
* **Universal Accountant GL Journal CSV ([`csvExport.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/export/csvExport.ts)):** Exports general ledger journal entries pre-configured with debit/credit double-entry rows and South African VAT tags (Standard 15% vs. Exempt Residential Rent vs. `No VAT` for non-VAT agencies) for direct ingestion into Xero, Sage South Africa, and QuickBooks, with 4-tier mutually exclusive monthly commission precedence incorporating approved/paid `ownerCommissionInvoices` and an iGrow VAT-inclusive double-count guard (`resolveStatementCommissionZAR`), alongside RFC 4180 Suppliers CSV export.
* **Portfolio Workbook, SARS ITR12 & JSON Backup ([`excelExport.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/export/excelExport.ts), [`portfolioJsonBackup.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/export/portfolioJsonBackup.ts)):** Exports a 9-tab Excel portfolio workbook led by a plain-English `"Assumptions & Guide"` cover sheet (`Summary`, `Rentals` with live arrears/cashflow/multi-unit lease parity, `Buy & Flips`, `Renovation BOQ`, `Developments`, `Pipeline Deals`, `Private Funding`, `Suppliers`), annual ITR12/ITR14 income tax schedules (grouping gross revenue via `calculateRentalCashflow(r).grossRentZAR * 12`, Section 11(a) deductions, bond interest, Section 13sex allowances, and an optional `Managing Agency Income` / VAT201 sheet isolated from Rental Codes `4210`/`4211`), and unified JSON backup/restore preserving `proposalOverridesByDealId` while excluding cloud-only `useManagedRentalsStore` delegations/invoices and BYOK API keys.

### 2.7 Global Settings & Investor Profile (`/settings`)
* **Live Route:** [`src/app/settings/page.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/settings/page.tsx)
* **Investor Profile & Corporate Tax Routing:** Configures tax entity (`Company (27%)`, `Individual (45%)`, or `Pre-Tax`), VAT-exempt managing agency toggle, buy-box investment hurdle thresholds, Google OAuth cloud authentication, and LLM provider API credentials.
* **Automatic Cross-Device Supabase Sync ([`useAutoCloudSync.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/hooks/useAutoCloudSync.ts)):** Continuous multi-device synchronization engine with live navigation header status pill ([`CloudSyncStatusPill`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/navigation/TopHeader.tsx)), 1500ms debounced push protected by an `isPushing`/`pendingRepush` single-flight mutex, cross-tab `storage` + 30s-idle `visibilitychange` listeners, composite `(user_id, id)` multi-tenant primary keys across portfolio tables, `profiles.proposal_copy_overrides` sync ([`20261130_proposal_copy_overrides.sql`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/supabase/migrations/20261130_proposal_copy_overrides.sql)), fail-closed `developments` error propagation, automatic cloud hydration on session load or sign-in, `localStorage` quota protection (plus a 200 KB base64 fallback logo cap), loop suppression guard (`isHydratingFromCloud`), and `DBSYNC-02` cross-user contamination prevention.
* **Regional Node Market Benchmark Editor ([`NodeBenchmarkEditor.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/settings/NodeBenchmarkEditor.tsx)):** Interactive editor for customizing gross yield, cap rate, price-per-$m^2$, and statutory municipal tariff baselines across all 35 South African investment nodes with CSV/JSON import/export and Supabase cloud sync.
* **Conveyancing & Transfer Legal Settings:** Configures `defaultBondCancellationFeeZAR` (defaulting to `R5,200` incl. 15% VAT per 1 July 2026 LSSA tariffs + Deeds Office cancellation levy + bank instruction fee) with explicit LSSA statutory provenance tooltips, synchronizing baseline exit legal cost assumptions across `/analyzer`, `/flips`, `/rentals`, and `/proposal`.

### 2.8 Task & Compliance Calendar Engine (`/tasks`)
* **Live Route:** [`src/app/tasks/page.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/tasks/page.tsx)
* **Segmented Task Ledger vs. Calendar View:** High-ergonomics view switcher toggling between the chronological operational ledger (`Task Ledger`) and a zero-dependency responsive monthly compliance calendar (`Calendar View`) with shared multi-criteria filtering, search, 1-tap presets, clickable status KPI filter chips, `?entityType=...&entityId=...` client-side deep-linking with clearable `Project: ...` filter chips, and `+7d` overdue rollover.
* **Strict Chronological Sorting & Overdue Triage ([`taskCalendar.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/taskCalendar.ts)):** Sorts active tasks by `dueDate` ascending (breaking same-day ties by `Urgent` -> `High` -> `Medium` -> `Low` priority and pinning `Completed` items to the bottom), badging overdue items (`dueDate < todayISO`) with rose border accents and updating the `Pending Tasks` KPI overdue counter.
* **Interactive Calendar Grid & Recurring Ghost Previews ([`recurrence.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/recurrence.ts) & [`taskCalendar.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/taskCalendar.ts)):** Monday-first 7-column monthly grid projecting read-only dashed preview pills (`Scheduled {Recurrence} Preview`) for active `Weekly`, `Monthly`, `Quarterly`, and `Annually` recurring commitments (respecting `recurrenceEndDate`), paired with a Selected Date Inspector sidebar for 1-click completion and date-prefilled task creation.
* **RFC 5545 iCalendar (.ics) Export & External Calendar Deep Links ([`calendarExport.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/export/calendarExport.ts)):** Pure client-side export generating RFC 5545 `.ics` calendar payloads with CRLF line endings, exclusive all-day `DTEND` dates (`dueDate + 1 day`), native recurrence rules (`RRULE:FREQ=WEEKLY|MONTHLY|YEARLY` with `INTERVAL=3` quarterly and `UNTIL` bounds), and 9:00 AM `VALARM` display reminders. Includes bulk filtered active export (`Export .ics (N)`) and per-task quick actions for direct Google Calendar and Outlook 365 compose deep links.
* **Automated Cross-Domain Reminders & Shared Project Modal ([`taskSync.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/store/utils/taskSync.ts), [`ProjectTasksModal.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/components/common/ProjectTasksModal.tsx)):** Automatically schedules and synchronizes `-60d` lease expiry notices, `-14d` Body Corporate AGM budget reviews, `-7d` Rental RHA exit inspections, Urgent `+7d`/`+14d` RHA deposit settlement clocks, Flip Section 118 RCC / exit handover / PIE eviction / pending CoC reminders, and Development statutory approval gates & objections—all exposed inside each workspace module via `ProjectTasksModal` (`entityType: 'flip' | 'development' | 'rental'`).

### 2.9 Standalone Human-First Landing Page (`/`)
* **Live Route:** [`src/app/page.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/page.tsx) *(with [`src/app/welcome/page.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/welcome/page.tsx) redirecting to `/` via `redirect('/')` for backward compatibility)*
* **Human-Centric Deal Alignment & 3-Step Walkthrough:** A low-word-count institutional landing page styled with Plus Jakarta Sans display typography and a compact 3-step *How It Works* strip, linking an entrepreneur's core life goals directly to live underwriting and management modules:
  - **Monthly Cash Flow:** Feeds single-let/multi-let tracking, utility recovery, and 1-click statements ([`/rentals`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/rentals/page.tsx)).
  - **Build a Lump-Sum Cash War Chest:** Drives 10-trade BOQ management, stage draws, and Section 118 clearance timelines ([`/flips`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/flips/page.tsx)), with a quiet secondary link (`Or open Developments →`) to [`/developments`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/developments/page.tsx).
  - **Vet a Deal Before You Sign:** Instant SARS transfer duty, conveyancing tariffs, auctioneer commission, and MAO calculation ([`/analyzer`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/analyzer/page.tsx)), with a quiet secondary link (`Or browse Auctions →`) to [`/auctions`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/auctions/page.tsx).
  - **Long-Term Wealth & Partners:** BRRRR refinance readiness, tax reserves, and 1-page PDF/WhatsApp pitch memos ([`/proposal`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/proposal/page.tsx)).
* **Architecture Grid ("Guard the Kraal. Grow the Baobab."):** 3-column value matrix emphasizing Day-1 cash protection against South African transaction traps, mobile building-site operations, and instant lender syndication.
* **Workspace Integration:** Directly accessible from any view via the **"Welcome & Overview"** link in the navigation sidebar under *Help & Reference*.

### 2.10 Hidden Founder Story & Cultural Vision (`/about`)
* **Live Route:** [`src/app/about/page.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/about/page.tsx)
* **Cultural Roots & Tribute:** Documents the founding purpose and cultural heritage behind *Moremela* (from Setswana, Sesotho, and Sepedi *go remela* — *"the one who clears the way"* to build the homestead / *kraal*), paying tribute to **Sally Motlana**, recipient of the National **Order of the Baobab**.
* **Stealth GTM Protection:** Strict Next.js Server Component configured with `robots: { index: false, follow: false, nocache: true }` metadata, private draft notice badge, and gated navigation behind `SHOW_ABOUT_PAGE_IN_NAV === false` in `Sidebar.tsx`.

### 2.11 SA Auctions Directory (`/auctions`)
* **Live Route:** [`src/app/auctions/page.tsx`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/auctions/page.tsx)
* **Signed-In Value-Add Gate:** Preserves zero-gate access across all other workspace modules; signed-out visitors see a live upcoming count teaser via `public.get_upcoming_auction_count()` plus anonymized preview cards and a 1-click sign-in CTA (`/settings?action=unlock_auctions&returnTo=auctions`).
* **Cards | Ledger Directory:** Displays weekly South African Sheriff Sales in Execution and High-Street auctions synced from the GPW Legal B Google Sheet (`public.auction_listings`, RLS restricted to `authenticated`), with province/sheriff/channel/type/reserve/price filters, `Cards | Ledger` segmented toggle (`AuctionListingCard.tsx` / `AuctionListingLedger.tsx`), inline expandable conditions, deduplicated Pipeline bookmarking, and clean `EMPTY_ANALYZER_DRAFT` handoff into `/analyzer` with a zero-price Rule 68 commission guard.
* **Weekly Google Sheets Sync CLI:** [`scripts/syncAuctionsFromSheet.mjs`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/scripts/syncAuctionsFromSheet.mjs) (shared parsing rules in [`auctionListingMapper.ts`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/auctions/auctionListingMapper.ts)) supports CSV/JSON input, `--dry-run`, `Verified`/`Published` upsert on `dedupe_key`, `Cancelled`/`Expired`/`New` status transitions on existing rows, and SAST past-date auto-expiry.

### 2.12 Client Books / Dedicated Accountant Workbench (`/accountant` & `/invite/accountant/[token]`)
* **Live Routes:** [src/app/accountant/page.tsx](src/app/accountant/page.tsx) & [src/app/invite/accountant/[token]/page.tsx](src/app/invite/accountant/[token]/page.tsx)
* **3-Hat Single-Login Isolation:** A single login can simultaneously own a personal portfolio (`usePortfolioStore`), act as a Property Manager (`/rentals` -> `useManagedRentalsStore`), and act as an External Accountant (`/accountant` -> [src/lib/store/useAccountantWorkbenchStore.ts](src/lib/store/useAccountantWorkbenchStore.ts)). Client books are strictly in-memory (zero `localStorage` persistence), reset together on sign-out / account switch, and the `Client Books` Sidebar link stays hidden for Local-Only users and accounts with zero incoming engagements.
* **Read-Only 7-Tab Financial Workbench:** Table-first workspace covering `Overview & Tax Profile`, `Rentals & GL`, `Flips & BOQs`, `Developments`, `Funding & Debt`, `Commissions`, and `Queries`, with a Client Switcher, SA Tax Year selector (`FY2027`, `FY2026`, `FY2025`), and normalized Tax Entity Filter (`Company (27%)`, `Individual`, `Trust`, `Pre-Tax`, plus `"Portfolio / Unlinked Facilities"`).
* **POPIA-Minimized Snapshots & Server-Audited Exports:** Allow-list `SECURITY DEFINER` RPC projection strips unbought `/analyzer` pipeline drafts, BYOK API keys, private notes, `drive_vault` URLs, tenant contacts/vetting, and bank account numbers. Exports respect the owner's `Allow Accounting Exports` toggle, log every download server-side via `accountant_log_export_event`, scope `ITR12` and `GL Journal` CSV exports accurately to prior closed SA tax years, omit `Pipeline Deals` from the Master Portfolio workbook, and never offer Full JSON Backups (`.json`) or tenant statements.
* **Owner-Accountant Query Loop:** Accountants flag context-anchored financial queries (`RaiseAccountantQueryModal`, optional rate-limited email ping) transitioning `needs_owner` -> `owner_replied` -> `cleared`. Owners reply from the conditional `TopHeader` `<OwnerAccountantQueriesDrawer />` (with `Open Queries`, `Cleared`, and `Export Audit Log` tabs), push follow-ups to `/tasks` in one click (`task-acct-query-*`), and receive optional 30-day reminders when time-bound engagements expire.

---

## 3. Tech Stack Architecture

| Layer | Technology | Specification / Package |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router) | `16.5.0` (React Server Components + Client Boundaries) |
| **Runtime UI** | React | `19.3.1` |
| **Language** | TypeScript | `7.1.x` (Strict typing, modular `typescript/sync` AST API) |
| **Styling** | Tailwind CSS | `4.3.x` (Tailwind PostCSS engine, custom ZAR design tokens) |
| **Client State** | Zustand | `5.x` (11 domain slices + isolated managed & accountant stores, `persist` middleware) |
| **Schema Validation** | Zod | `4.6.x` (Utility ingestion, JSON schema assertions) |
| **Document Processing** | PDF-Lib / PDF.js | `pdf-lib ^1.17.1`, `pdfjs-dist ^6.3.289`, `html2pdf.js ^0.14.0` |
| **Database & Cloud** | Supabase | `@supabase/supabase-js ^2.117.2` (RLS, Google OAuth, persistent rate limits, cloud sync) |
| **Product Telemetry** | PostHog | `posthog-js ^1.438.24` (5 POPIA-safe POC metric groups & input masking) |
| **Unit & Integration** | Vitest | `5.1.2` (200 test files, 2,114 passing tests) |
| **End-to-End (E2E)** | Playwright | `^1.63.0` (Mobile, Tablet, Desktop responsive regression suite) |
| **Mutation Testing** | Stryker | `@stryker-mutator/core ^10.0.0` |

---

## 4. Local Development Harness

### Prerequisites
- Node.js: `>= 20.x` (LTS recommended)
- Package Manager: `npm` (v10+)
- Operating System: Windows, macOS, or Linux

### Installation
Clone the repository and install dependencies:
```bash
git clone https://github.com/your-org/sa-property-hub.git
cd "sa-property-hub"
npm install
```

### Development Server
Launch the Next.js local development server on port 3000:
```bash
npm run dev
```
Navigate to [http://localhost:3000](http://localhost:3000) in your browser.

### Verification & Testing Suite
Run the test suites and typecheck validations:

```bash
# 1. Typecheck validation (zero TypeScript compile errors)
npx tsc --noEmit
# or using package script
npm run lint

# 2. Fast Unit & Financial Calculation Test Suite (Vitest)
npm test

# 3. End-to-End Browser Automation (Playwright)
# Ensure dev server is running or allow Playwright webServer hook to spawn it
npx playwright test

# 4. Production Next.js Build
npm run build
```

> [!NOTE]
> On Windows PowerShell environments subject to script execution policies (`SecurityError`), invoke npm scripts using `cmd.exe /c "npm test"` or `cmd.exe /c "npx tsc --noEmit"`.

---

## 5. Repository Structure Map

```text
├── src/
│   ├── app/                      # Tier 1: Thin Next.js App Router Page Controllers
│   │   ├── actions/              # Next.js Server Actions (submitTenantMaintenanceTicket, sendStatementEmail, submitDevelopmentComment, sendFeedbackEmail, propertyMandates, managedPropertyWrites, commissionInvoices, accountantEngagements)
│   │   ├── api/maps/             # Server-side Google Places API (New) proxy routes (autocomplete, place-details, amenities, status)
│   │   ├── layout.tsx            # Root Layout, OpenGraph & JSON-LD Entity Schema
│   │   ├── robots.ts             # Crawler Indexing & POPIA Privacy Rules (/robots.txt)
│   │   ├── sitemap.ts            # Public Entry Route XML Sitemap (/sitemap.xml)
│   │   ├── page.tsx              # Human-First Landing Page & Goal Switcher
│   │   ├── dashboard/page.tsx    # Executive Global Portfolio Dashboard
│   │   ├── welcome/page.tsx      # Legacy Route Redirect (-> /)
│   │   ├── about/page.tsx        # Stealth Founder Story & Cultural Vision (GTM Private Draft)
│   │   ├── analyzer/page.tsx     # Opportunity Deal Sourcing, Rule 68 & Batch Deal Scout
│   │   ├── auctions/page.tsx     # Signed-In SA Auctions Directory (Cards | Ledger)
│   │   ├── accountant/page.tsx   # Read-Only 7-Tab Dedicated Accountant Workbench (Client Books)
│   │   ├── developments/page.tsx # Ground-Up Clusters, Infill & Subdivision Command Center
│   │   ├── flips/page.tsx        # Buy-and-Flip Renovation Command Center
│   │   ├── rentals/page.tsx      # Multi-Let Rental Portfolio, Groups & Delegation
│   │   ├── funding/page.tsx      # Private Investor & Bond Syndicate Facility Manager
│   │   ├── proposal/page.tsx     # Deal Memorandums & Investment Proposals
│   │   ├── settings/page.tsx     # Investor Profile, SARS Settings & AI Keys
│   │   ├── tasks/page.tsx        # Global Task Board & Compliance Calendar
│   │   ├── get-started/page.tsx  # Interactive Guided Onboarding Checklist
│   │   ├── privacy/page.tsx      # POPIA Privacy Policy & Data Governance
│   │   ├── deal-room/[token]/    # POPIA-Masked External Development Deal Room
│   │   ├── invite/[token]/       # POPIA-Minimized Property Manager Invite Portal
│   │   ├── invite/accountant/[token]/ # POPIA-Minimized External Accountant Invite Portal
│   │   └── statement/[lease_id]/ # Public Tokenized Tenant Statement Viewer
│   ├── components/               # Tier 3: Modular Component Trees & Modals
│   │   ├── dashboard/            # KPI strips, allocation graphs, tax widgets
│   │   ├── analyzer/             # Underwriting cards, BatchDealScoutModal, scorecards, input forms
│   │   ├── auctions/             # AuctionListingCard, AuctionListingLedger
│   │   ├── accountant/           # AccountantWorkbenchClient, ExportsMenu, InviteClient, AccessCard, QueriesDrawer, RaiseQueryModal & 7 tabs
│   │   ├── developments/         # KpiBanner, Inventory tab, Cost stack tab, Approvals tab, Finance tab
│   │   ├── flips/                # BOQ tables, phase checklists, delay matrix, exit modal
│   │   ├── mandates/             # CommissionInvoiceModal, BulkCommissionInvoiceModal, CommissionInvoicePrintModal, ManagerCommissionLedgerDrawer, OwnerMandateActivityDrawer, NotifyOwnerModal
│   │   ├── proposal/             # DevelopmentFeasibilitySection, EditableProposalBlocks
│   │   ├── rentals/              # Rental cards, meter modals, applicants modal, inspection drawer, maintenance modal, exit modals
│   │   └── common/               # Shared modals (SupplierDirectoryModal, ProjectTasksModal, ConfirmActionModal, AddressAutocompleteInput)
│   ├── hooks/                    # Tier 2: Headless Domain UI State Hooks
│   │   ├── useAutoCloudSync.ts   # Continuous Cross-Device Cloud Sync Engine & Reactive Sync Store
│   │   ├── useBottomSheetDragToDismiss.ts # Mobile bottom-sheet pointer swipe-to-dismiss hook
│   │   ├── useModalBackdropDismiss.ts     # Drag-safe modal backdrop dismissal hook
│   │   ├── useViewportDropdownPosition.ts # Viewport-aware 390px dropdown placement hook
│   │   ├── flips/                # useFlipCalculations, useFlipModalManager, useBoqForm
│   │   └── rentals/              # useRentalPortfolio, useRentalModalState, useDirectPdfUpload
│   ├── lib/
│   │   ├── proposalCopy.ts           # Inline proposal override sanitization, counts & defaults
│   │   ├── accountant/               # projectAccountantClientSnapshot.ts (defense-in-depth POPIA sanitizer)
│   │   ├── auctions/                 # auctionDirectory.ts & auctionListingMapper.ts (GPW Legal B feed & clean draft handoff)
│   │   ├── calculations/             # Tier 4: Pure 100% Deterministic ZAR Engines
│   │   │   ├── agencyCommission.ts   # Commission, 15% SA VAT & trust vs owner-direct split
│   │   │   ├── accountantWorkbench.ts # Accountant workbench snapshot filtering, SA tax-year & KPI helpers
│   │   │   ├── taxEntityNormalization.ts # Tax entity bucketing & unlinked facility partitioning
│   │   │   ├── batchDealTriage.ts    # 6-channel Buy-Box triage engine for Batch Deal Scout
│   │   │   ├── entityLinks.ts        # Shared cross-module funding/deal link predicates
│   │   │   ├── fundingBalances.ts    # Canonical drawn/undrawn balances & debt eligibility
│   │   │   ├── portfolioGroups.ts    # Case-insensitive folder bucketing & canonical rent sums
│   │   │   ├── propertyMetrics.ts    # Cap rates, cashflow, IRR, DSCR formulas
│   │   │   ├── developments.ts       # TDC, GDV, POC%, VAT claims, debt wipeout & hybrid split-exit math
│   │   │   ├── dealIntelligence.ts   # Multi-strategy verdict & automated deal-repair engine
│   │   │   ├── proposalIntelligence.ts # Deterministic capital stack & funding structurer
│   │   │   ├── flips.ts              # Renovation milestone draws, sponsor savings, holding & exit costs
│   │   │   ├── arrears.ts            # Dynamic monthly tenant ledger, allocation engine
│   │   │   ├── inspections.ts        # RHA Section 5 8-point checklist & deposit deduction engine
│   │   │   ├── maoSolver.ts          # Maximum Allowable Offer solver (Flip & Rental with penalty factor)
│   │   │   ├── sarsTax.ts            # SARS Transfer Duty, Deeds Office, Section 13sex
│   │   │   ├── holdingSensitivity.ts # Delay holding burn matrix (+30/60/90/120d)
│   │   │   ├── municipalTariffs.ts   # Water/power sliding municipal tariff scales
│   │   │   ├── recurrence.ts         # Recurring task cadence & deduplication engine
│   │   │   ├── taskCalendar.ts       # Chronological sorting, overdue triage & calendar ghost projections
│   │   │   ├── vettingEngine.ts      # Pre-lease tenant scoring & deposit calculator
│   │   │   ├── rentalZoning.ts       # Conditional multi-unit rental zoning & density guardrails
│   │   │   └── zoning.ts             # Statutory town planning bulk envelope (FAR, coverage, storeys, density caps & rezoning)
│   │   ├── constants/            # Regional SA investment node baselines (35 corridors)
│   │   ├── maps/                 # mapsServer.ts (Server-side Google Places API New client)
│   │   ├── navigation/           # sidebarRail.ts (Collapsible desktop rail persistence & shortcuts)
│   │   ├── security/             # persistentRateLimit.ts (Postgres sliding-window rate limiter)
│   │   ├── store/                # Tier 5: Modular Zustand Slices & Facade
│   │   │   ├── slices/           # 11 domain slices (rental, flip, development, opp, funding, etc.)
│   │   │   ├── selectors/        # Memoized selectors (usePortfolioSummary, equityAlerts)
│   │   │   ├── persistence/      # Auto-healing local-storage migrations & schema repair
│   │   │   ├── utils/            # taskSync.ts (Acyclic leaf synchronization utility)
│   │   │   ├── initialData.ts    # Refreshed Dec 2026-2027 portfolio seed fixtures (checked by initialDataIntegrity.test.ts)
│   │   │   ├── useManagedRentalsStore.ts # Isolated, non-persisted cloud-only manager store
│   │   │   ├── useAccountantWorkbenchStore.ts # Isolated, non-persisted cloud-only accountant store
│   │   │   └── usePortfolioStore.ts # Central store facade
│   │   ├── export/               # CSV, Excel, GL Journal, SARS ITR12, portfolioJsonBackup.ts & RFC 5545 .ics exporters
│   │   ├── import/               # Excel/CSV & batchDealImport.ts (14-column Batch Deal Scout template)
│   │   ├── pdf/                  # PDF generators (Dispute letters, Tenant Statements)
│   │   ├── utilities/            # Client-side CoJ, Eskom, Cape Town regex parser & Gemini fallback
│   │   └── utils/                # urlSanitizer.ts, saDate.ts (SAST UTC+2 date parsing)
│   └── types/                    # Canonical TypeScript interfaces & domain models
│       ├── index.ts              # Core system types
│       ├── accountant.ts         # Accountant engagement, query, activity & snapshot types
│       └── supabase.ts           # Generated Supabase database schema types
├── e2e/                          # Playwright end-to-end integration specifications
├── scripts/                      # syncAuctionsFromSheet.mjs & auditZeroMathAndEmojis.mjs
├── supabase/                     # PostgreSQL migrations, RLS policies & secure views
├── ARCHITECTURE.md               # Definitive System Architecture & AI Coding Guardrails
└── package.json                  # Dependencies, scripts, and engine metadata
```

---

## 6. Architecture & Contributing Guidelines

For an exhaustive technical breakdown of system internals, store lifecycle diagrams, mathematical formulas, and strict invariants governing code modifications, consult [ARCHITECTURE.md](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/ARCHITECTURE.md).

> [!IMPORTANT]
> **Strict Agent & Developer Invariant:** Zero business or tax math is permitted inside JSX components. All calculations must reside in [`src/lib/calculations/`](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/calculations/) with accompanying unit tests. Single-let properties must always be modeled with `leases.length === 1`.
