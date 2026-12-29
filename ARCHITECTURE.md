# Moremela Property Investment Hub: System Architecture & AI Context Blueprint

> **Status:** Institutional Reference & Definitive Architectural Standard  
> **Target Audience:** Principal Systems Architects, Full-Stack Engineers, and Autonomous AI Coding Agents  
> **System Baseline:** v2.10.0 • Next.js 16 (App Router), React 19, TypeScript 7.1, Tailwind CSS v4, Zustand v5 (11 Slices + Isolated Managed & Accountant Stores)  
> **Primary Jurisdiction:** Republic of South Africa (ZAR Institutional Real Estate Suite)

---

## 1. Architectural Philosophy: The 5-Tier Separation of Concerns (SoC)

The Moremela Property Investment Hub adheres to a rigid 5-tier unidirectional dependency architecture. To maintain long-term maintainability, eliminate circular references, and prevent logic fragmentation, code must never cross tier boundaries in an unauthorized direction.

```mermaid
flowchart TD
  subgraph Tier1["Tier 1: Thin View Controllers"]
    P1["src/app/dashboard/page.tsx (Dashboard)"]
    P2["src/app/analyzer/page.tsx (Underwriting)"]
    P3["src/app/flips/page.tsx (Buy & Flip)"]
    P4["src/app/developments/page.tsx (Developments)"]
    P5["src/app/rentals/page.tsx (Rentals)"]
    P6["src/app/funding/page.tsx (Facilities)"]
    P7["src/app/proposal/page.tsx (Proposals & Tear-Sheets)"]
    P8["src/app/tasks/page.tsx (Task Ledger & Calendar)"]
    P9["src/app/page.tsx (Landing Page)"]
    P10["src/app/about/page.tsx (Founder Story)"]
    P11["src/app/invite/[token]/page.tsx (Manager Invite Portal)"]
    P12["src/app/auctions/page.tsx (SA Auctions Directory)"]
    P13["src/app/accountant/page.tsx (Accountant Workbench)"]
    P14["src/app/invite/accountant/[token]/page.tsx (Accountant Invite Portal)"]
    API1["src/app/api/maps/* (Google Places Proxy)"]
  end

  subgraph Tier2["Tier 2: Headless Domain UI Hooks"]
    H1["src/hooks/rentals/ (useRentalPortfolio, useRentalModalState)"]
    H2["src/hooks/flips/ (useFlipCalculations, useFlipModalManager)"]
    H3["src/hooks/rentals/useDirectPdfUpload.ts"]
  end

  subgraph Tier3["Tier 3: Modular Components & Modals"]
    C1["src/components/dashboard/ (KPI Strips, Tax Cards)"]
    C2["src/components/flips/ (BOQTable, DelayMatrix, FlipExitModal)"]
    C3["src/components/developments/ (KpiBanner, Tabs, ProjectModal)"]
    C4["src/components/proposal/ (DevelopmentFeasibilitySection, EditableProposalBlocks)"]
    C5["src/components/rentals/ (RentalCard, TenantStatement, LeaseInspectionDrawer, TenantNoticeModal, ExitSaleModal)"]
    C6["src/components/rentals/UnifiedPdfVerificationModal.tsx"]
    C7["src/components/analyzer/ (DealIntelligencePanel, ZoningEnvelopeSubPanel)"]
    C8["src/components/settings/NodeBenchmarkEditor.tsx"]
    C9["src/components/mandates/ (CommissionInvoice, CommissionLedger, ActivityDrawer, NotifyOwner)"]
    C10["src/components/auctions/ (AuctionListingCard, AuctionListingLedger)"]
    C11["src/components/common/ (ConfirmActionModal, AddressAutocompleteInput)"]
    C12["src/components/accountant/ (Workbench, ExportsMenu, InviteClient, AccessCard, QueriesDrawer, RaiseQueryModal, 7 Tabs)"]
  end

  subgraph Tier4["Tier 4: Pure Calculation Engines"]
    CALC1["src/lib/calculations/propertyMetrics.ts"]
    CALC2["src/lib/calculations/flips.ts"]
    CALC3["src/lib/calculations/developments.ts"]
    CALC4["src/lib/calculations/arrears.ts"]
    CALC5["src/lib/calculations/maoSolver.ts"]
    CALC6["src/lib/calculations/sarsTax.ts"]
    CALC7["src/lib/calculations/holdingSensitivity.ts"]
    CALC8["src/lib/calculations/inspections.ts"]
    CALC9["src/lib/calculations/dealIntelligence.ts & proposalIntelligence.ts"]
    CALC10["src/lib/calculations/recurrence.ts & taskCalendar.ts"]
    CALC11["src/lib/calculations/zoning.ts (FAR, Coverage, Bulk & Rezoning)"]
    CALC12["src/lib/calculations/agencyCommission.ts (Commission, 15% VAT & Trust Split)"]
    CALC13["src/lib/calculations/portfolioGroups.ts (Case-Insensitive Group Buckets)"]
    CALC14["src/lib/calculations/batchDealTriage.ts (6-Channel Buy-Box Triage)"]
    CALC15["src/lib/calculations/fundingBalances.ts (Drawn/Undrawn & Debt Eligibility)"]
    CALC16["src/lib/calculations/entityLinks.ts (Cross-Module Entity Link Predicates)"]
    CALC17["src/lib/calculations/accountantWorkbench.ts & taxEntityNormalization.ts"]
    ACCT1["src/lib/accountant/projectAccountantClientSnapshot.ts"]
    AUC1["src/lib/auctions/ (auctionDirectory, auctionListingMapper)"]
    UTIL1["src/lib/utils/saDate.ts & src/lib/navigation/sidebarRail.ts"]
  end

  subgraph Tier5["Tier 5: Modular Zustand State Store"]
    STORE["usePortfolioStore.ts (Persist Facade)"]
    MANAGED_STORE["useManagedRentalsStore.ts (Non-Persisted, Cloud-Only)"]
    ACCT_STORE["useAccountantWorkbenchStore.ts (Non-Persisted, Cloud-Only)"]
    SLICES["11 Domain Slices (rentalSlice, flipSlice, developmentSlice, etc.)"]
    SYNC["src/lib/store/utils/taskSync.ts (Leaf Synchronizer)"]
    SELECT["src/lib/store/selectors/ (portfolioSummarySelector)"]
  end

  Tier1 --> Tier2
  Tier1 --> Tier3
  Tier2 --> Tier4
  Tier2 --> Tier5
  Tier3 --> Tier4
  Tier3 -.->|"Dispatches actions via facade"| Tier5
  Tier5 --> SYNC
  SELECT --> CALC1
  SELECT --> CALC2
  SELECT --> CALC3
  SELECT --> CALC6
```

### 1.1 Tier 1: Thin View Controllers & Server Actions (`src/app/*/page.tsx`, `src/app/actions/`)
- **Role:** Pure layout orchestration, client boundary mounting, and secure server actions.
- **Constraints:**
  - Strictly declarative. No inline calculations (no raw tax math, yield division, or compound interest formulas).
  - Maximum file size target: `< 250 LOC`.
  - Responsible only for connecting Tier 2 domain hooks to Tier 3 visual components and passing action callbacks to the store facade.
- **Key Server Actions & Standalone Controllers:**
  - [`submitTenantMaintenanceTicket.ts`](./src/app/actions/submitTenantMaintenanceTicket.ts): Capability-token validated public intake for tenant work orders (allowing `leaseId` fallback strictly for un-tokenized demo leases) with targeted JSONB containment lookup (zero full-table scans or in-place `INITIAL_RENTALS` mutations), `MaintenanceLog['category']` and urgency allowlists, sliding-window rate limiting, bounded in-memory Maps, tracking reference generation (e.g. `WO-4921`), and Supabase service-role persistence into `properties.maintenance_history`. Companion `getTenantReportedMaintenance` enforces dual authorization: either an authenticated landlord Supabase JWT (scoped strictly to `.eq('user_id', user.id)`) or a valid tenant capability token scoped to a single lease.
  - [`sendStatementEmail.ts`](./src/app/actions/sendStatementEmail.ts), [`submitDevelopmentComment.ts`](./src/app/actions/submitDevelopmentComment.ts), and [`sendFeedbackEmail.ts`](./src/app/actions/sendFeedbackEmail.ts): Harden public/external actions with a 10 MB PDF attachment cap, email/CRLF header injection checks, external link sanitization via [`sanitizeSafeHttpUrl`](./src/lib/utils/urlSanitizer.ts), persistent Postgres sliding-window rate limiting (`public.rate_limit_events` + `public.consume_rate_limit` via [`persistentRateLimit.ts`](./src/lib/security/persistentRateLimit.ts) & [`20261231_persistent_rate_limits.sql`](./supabase/migrations/20261231_persistent_rate_limits.sql)), hardened `user_feedback` RLS & size constraints ([`20261228_harden_user_feedback_rls_and_constraints.sql`](./supabase/migrations/20261228_harden_user_feedback_rls_and_constraints.sql)), and payload/diagnostics truncation.
  - **Google Places API (New) Route Handlers ([`src/app/api/maps/`](./src/app/api/maps/status/route.ts)):** Server-side proxy routes (`autocomplete`, `place-details`, `amenities`, `status`) backed by [`mapsServer.ts`](./src/lib/maps/mapsServer.ts) powering corridor matching and 1-click amenity scoring in `/analyzer` plus reusable [`AddressAutocompleteInput.tsx`](./src/components/common/AddressAutocompleteInput.tsx) across `/rentals`, `/flips`, and `/developments`.
  - **SA Auctions Directory ([`src/app/auctions/page.tsx`](./src/app/auctions/page.tsx)):** Signed-in directory surfacing weekly GPW Legal B Sheriff Sales in Execution and High-Street auctions (`Cards | Ledger` segmented toggle, zero competing verdicts, live teaser count for signed-out visitors via `public.get_upcoming_auction_count()`).
  - [`propertyMandates.ts`](./src/app/actions/propertyMandates.ts), [`managedPropertyWrites.ts`](./src/app/actions/managedPropertyWrites.ts), and [`commissionInvoices.ts`](./src/app/actions/commissionInvoices.ts): Authenticated user-JWT Server Actions powering the Property Manager delegation suite — single and bulk mandate creation (`createPropertyMandate`, `bulkCreatePropertyMandates` with dual unique-index skipping & 1 consolidated POPIA-safe Resend email), incoming mandate resolution (`listIncomingMandates` via `get_incoming_mandates_with_property`), scoped operational writes (`managerLogMaintenance`, `managerLogMeterReading`, `managerRecordPayment`, `managerUpsertApplicant`, `createOwnerEscalation`, `listManagerSentEscalations`, `listOwnerMandateActivity`, `markMandateNotificationsRead`), and commission billing (`createCommissionInvoice`, `listCommissionInvoices`, `updateCommissionInvoiceStatus`).
  - **Manager Invite Portal ([`src/app/invite/[token]/page.tsx`](./src/app/invite/[token]/page.tsx)):** Standalone POPIA-minimized onboarding route powered by `get_public_mandate_invite_preview(p_token)` allowing new or existing managers to review property title/city and mandate terms (zero street address, tenant PII, or owner financials) before signing in to accept or decline.
  - **Accountant Workbench & Invite Portal ([`src/app/actions/accountantEngagements.ts`](./src/app/actions/accountantEngagements.ts), [`src/app/accountant/page.tsx`](./src/app/accountant/page.tsx), [`src/app/invite/accountant/[token]/page.tsx`](./src/app/invite/accountant/[token]/page.tsx)):** Authenticated user-JWT Server Actions powering 1:1 owner-accountant engagements, allow-list snapshot reads (`get_accountant_client_portfolio`), query feedback threads, and server-verified export audit logging (zero `SUPABASE_SERVICE_ROLE_KEY` requirement). Both `/invite/[token]` and `/invite/accountant/[token]` carry `robots: { index: false, follow: false }` and are covered by `/invite/` in [`src/app/robots.ts`](./src/app/robots.ts).
  - **Developments Thin Controller ([`src/app/developments/page.tsx`](./src/app/developments/page.tsx)):** Declarative orchestrator for ground-up developments, sectional title clusters, and township infill schemes, routing between 4 operational tabs (`units`, `costs`, `approvals`, `finance`) with reactive URL hash synchronization for deep links.
  - **Standalone Layout, SSR Boundaries & Hook-Order Isolation:** Standard operational routes (including the primary workspace dashboard at [`/dashboard`](./src/app/dashboard/page.tsx)) render within the shared desktop navigation sidebar and mobile bottom tab bar ([`Sidebar.tsx`](src/components/navigation/Sidebar.tsx)), which splits a thin route-guard `Sidebar` wrapper from an inner `SidebarContent` holding all hooks unconditionally so public-to-workspace navigation never triggers React hook-order mismatches. [`ClientOnly.tsx`](src/components/ClientOnly.tsx) enforces a 3-tier boundary: (1) standalone public portals ([`/statement/[lease_id]`](./src/app/statement/[lease_id]/page.tsx), `/deal-room/*`) render immediately with zero landlord `<AuthHydrator />` or `<HashScroller />`, (2) public marketing & legal routes ([`/`](./src/app/page.tsx), [`/about`](./src/app/about/page.tsx), [`/privacy`](./src/app/privacy/page.tsx)) bypass the client mount spinner for full first-paint SSR while keeping `<AuthHydrator />` + `<HashScroller />` mounted for Supabase password-recovery redirects, and (3) authenticated/workspace routes keep the client mount gate active.
  - **Server Component Stealth & Crawler Privacy Invariant ([`/about`](./src/app/about/page.tsx), [`/statement/[lease_id]`](./src/app/statement/[lease_id]/page.tsx), [`/deal-room/[token]`](./src/app/deal-room/[token]/page.tsx), [`/invite/[token]`](./src/app/invite/[token]/page.tsx)):** Two-layer indexing protection combines route-level metadata (`robots: { index: false, follow: false }` evaluated natively on React Server Components, omitting `'use client'`) with global crawler rules in [`src/app/robots.ts`](./src/app/robots.ts) (`allow: ['/', '/analyzer', '/auctions', '/privacy', '/get-started']`, `disallow: ['/dashboard', '/settings', '/funding', '/tasks', '/statement/', '/deal-room/', '/invite/', '/about']`) and [`src/app/sitemap.ts`](./src/app/sitemap.ts). Root metadata and `SoftwareApplication` JSON-LD entity schema live in [`src/app/layout.tsx`](./src/app/layout.tsx) using `metadataBase` (`https://www.moremelaproperties.co.za`) and PNG OpenGraph/Twitter image references (`/apple-icon.png`) for WhatsApp compatibility.

### 1.2 Tier 2: Headless Domain UI Hooks (`src/hooks/`)
- **Role:** Coordinates form state, UI filter machines, modal visibility orchestration, and asynchronous client events.
- **Key Modules:**
  - [`useAutoCloudSync.ts`](./src/hooks/useAutoCloudSync.ts): Continuous multi-tenant Supabase synchronization engine with 1500ms debounced outbound mutations, `isPushing`/`pendingRepush` single-flight mutex, cross-tab `storage` and 30s-idle `visibilitychange` sync listeners, auto-hydration on session load/sign-in (plus non-blocking `fetchOwnerActivity` and `fetchManagerCommissionInvoices` startup hydration), fail-closed `developments` error propagation, hydration loop suppression (`isHydratingFromCloud`), and reactive sync status store (`useCloudSyncStore`).
  - [`useRentalPortfolio.ts`](./src/hooks/rentals/useRentalPortfolio.ts): Assembles active vs. archived rental portfolios, executes CSV/Excel exports, handles optimistic write-offs and monthly rent marks.
  - [`useRentalModalState.ts`](./src/hooks/rentals/useRentalModalState.ts): Centralized modal open/close state machine for 11 rental dialogs (including `RentalApplicantsModal` and `ProjectTasksModal`).
  - [`useFlipCalculations.ts`](./src/hooks/flips/useFlipCalculations.ts): Bridges active flip project state into pure calculation results (`financials`, `fundingSummary`).
  - [`useFlipModalManager.ts`](./src/hooks/flips/useFlipModalManager.ts): Centralized modal dispatcher for flips.
  - [`useDirectPdfUpload.ts`](./src/hooks/rentals/useDirectPdfUpload.ts): Manages background OCR extraction and modal review triggers.
  - [`useModalBackdropDismiss.ts`](./src/hooks/useModalBackdropDismiss.ts): Drag-safe, async-guardable pointer/click backdrop dismissal state machine shared across all `fixed inset-0` modals.
  - [`useBottomSheetDragToDismiss.ts`](./src/hooks/useBottomSheetDragToDismiss.ts): Pointer-based downward swipe drag-to-dismiss hook for mobile bottom-sheet modals.
  - [`useViewportDropdownPosition.ts`](./src/hooks/useViewportDropdownPosition.ts): Viewport-aware horizontal/vertical alignment hook preventing dropdown clipping on `390px` mobile viewports.

### 1.3 Tier 3: Modular Component Trees & Isolated Modals (`src/components/`)
- **Role:** Pure prop-driven visual presentation, tables, cards, and user interaction modals.
- **Constraints:**
  - Components receive formatted data or computed metrics via props.
  - Modals must be dynamically imported with `next/dynamic` (`{ ssr: false }`) in parent pages to eliminate code-bloat on initial SSR paint.
  - Must preserve standard `data-testid` attributes to support Playwright regression testing.
- **Key Modules & Isolated Modals:**
  - [`MaintenanceModal.tsx`](./src/components/rentals/modals/MaintenanceModal.tsx): Lean maintenance work order lifecycle modal tracking 3 distinct ticket states (`Open`, `In Progress`, `Resolved`), inline final invoice resolution, contractor WhatsApp dispatch, saved-supplier `<datalist>` suggestions with direct `"Manage Suppliers"` modal access, and automated cloud sync checking on dialog open.
  - [`SupplierDirectoryModal.tsx`](./src/components/common/SupplierDirectoryModal.tsx): Shared mobile-first SA Supplier & Contractor Book (9 trade categories, `CoC / NHBRC` accreditation, `1–5` ratings, search/chip filtering, `390px`-safe `Call` & `WhatsApp` actions, and RFC 4180 CSV export), lazily mounted across `/flips`, `/rentals`, and `/developments`.
  - [`ProjectTasksModal.tsx`](./src/components/common/ProjectTasksModal.tsx): Shared project-scoped tasks & reminders modal (`entityType: 'flip' | 'development' | 'rental'`) with `readOnly` Deal Room mode, 1-tap Priority/Recurrence/Due Date pills (`Today/+3d/+7d/+30d`), `Sync N Missing Reminders` backfill button, and `/tasks?entityType=...&entityId=...` deep-linking. Mounted via header `Tasks` pills on `/flips` & `/developments` and strictly via `More (...) -> Tasks` overflow on `RentalCard`.
  - [`RentalApplicantsModal.tsx`](./src/components/rentals/modals/RentalApplicantsModal.tsx): Open-day applicant capture and vetting drawer (`Viewing` -> `Applied` -> `Vetted` -> `Declined`) with 1-tap `Onboard` into vacant unit leases.
  - [`LeaseInspectionDrawer.tsx`](./src/components/rentals/modals/LeaseInspectionDrawer.tsx): 15-second mobile "Tap-Only-What's-Broken" 8-category joint inspection drawer with Cloud Photo Vault integration and 1-click WhatsApp electronic delivery.
  - [`TenantNoticeModal.tsx`](./src/components/rentals/modals/TenantNoticeModal.tsx): Tenant vacation modal providing side-by-side Ingoing vs. Exit condition diffing, automated degraded-item detection, contractor repair deductions, and live deposit refund auto-sync.
  - [`ExitSaleModal.tsx`](./src/components/rentals/modals/ExitSaleModal.tsx): Rental disposal modal with itemized estate agent commission, conveyancer bond cancellation fee (`R5,200`), NCA Section 125 90-day early settlement penalty, and negative-equity shortfall warnings (`shortfallToSettleZAR`).
  - [`FlipExitModal.tsx`](./src/components/flips/modals/FlipExitModal.tsx): Buy-and-flip exit modal reconciling sales commission, bond cancellation fees, and early settlement penalties against realized profit and capital recycling.
  - **Developments Modular Workstream Components ([`src/components/developments/`](./src/components/developments/)):** [`DevelopmentKpiBanner.tsx`](./src/components/developments/DevelopmentKpiBanner.tsx) (TDC, GDV, POC%, hard build pacing, pre-sales hurdle, hybrid split summary), [`DevelopmentUnitInventoryTab.tsx`](./src/components/developments/DevelopmentUnitInventoryTab.tsx) (unit inventory with Table/Cards toggle, unified Add/Edit unit modal with `Available` -> `Reserved (OTP Signed)` auto-promotion, `'Sold & Transferred'` dropdown interception & post-transfer lock, atomic `sellDevelopmentUnit` debt paydown with `conveyancerRef`, Buyer/Ref/Deposit visibility on `Reserved` & `Bond Approved` units with POPIA Deal Room masking, and rental graduation), [`DevelopmentCostStackTab.tsx`](./src/components/developments/DevelopmentCostStackTab.tsx) (soft professional fees, SPLUMA Sec 42 bulk contributions, hard BOQ, and store supplier `<datalist>`), [`DevelopmentApprovalsTab.tsx`](./src/components/developments/DevelopmentApprovalsTab.tsx) (6-milestone statutory gatekeeper), [`DevelopmentFinanceTab.tsx`](./src/components/developments/DevelopmentFinanceTab.tsx) (facility drawdowns & pre-sales debt wipeout), and [`DevelopmentProjectModal.tsx`](./src/components/developments/DevelopmentProjectModal.tsx).
  - [`DevelopmentFeasibilitySection.tsx`](./src/components/proposal/DevelopmentFeasibilitySection.tsx): Institutional proposal section with capital stack waterfall, pre-sales sensitivity matrices, and statutory approval status rings.
  - [`EditableProposalBlocks.tsx`](./src/components/proposal/EditableProposalBlocks.tsx): Option A inline proposal narrative components (`AutoResizeTextarea`, `EditableNarrativeBlock`, `EditableBulletListEditor`) providing `print:hidden` edit chrome and per-field reset controls while preserving strictly formula-driven KPI/capital/return tables, paired with pure helpers in [`proposalCopy.ts`](./src/lib/proposalCopy.ts).
  - [`DealIntelligencePanel.tsx`](./src/components/analyzer/DealIntelligencePanel.tsx): Collapsible multi-strategy verdict and automated deal-repair engine panel comparing underwriting metrics against 35 SA regional investment node baselines.
  - [`ZoningEnvelopeSubPanel.tsx`](./src/components/analyzer/ZoningEnvelopeSubPanel.tsx): Context-aware municipal zoning rights and bulk envelope evaluator calculating Floor Area Ratio (FAR), footprint coverage %, height storeys, density caps ($du/ha$), and SPLUMA Section 42 rezoning triggers. Implements responsive disclosure (auto-collapses on standard freehold flips with authoritative prop synchronization, and hides completely on Sectional Title non-developments).
  - [`FlipProjectHeader.tsx`](./src/components/flips/FlipProjectHeader.tsx): Active flip project header featuring a context-aware municipal zoning badge pill with interactive hover tooltips (FAR, coverage %, storeys, and consent rights) for qualifying freehold, multi-unit, and build-to-rent projects.
  - [`NodeBenchmarkEditor.tsx`](./src/components/settings/NodeBenchmarkEditor.tsx): Regional node benchmark override manager with CSV/JSON import/export (including pure `parseImportedNodeBenchmarksCsv` baseline round-trip guard) and remote Supabase synchronization.
  - **Property Manager & Delegation Suite ([`./src/components/mandates/`](./src/components/mandates/)):** [`CommissionInvoiceModal.tsx`](./src/components/mandates/CommissionInvoiceModal.tsx) (segmented `Generate Invoice | Issued Invoices` workflow for `full_agent` mandates), [`BulkCommissionInvoiceModal.tsx`](./src/components/mandates/BulkCommissionInvoiceModal.tsx) (batch monthly invoicing across 2+ `full_agent` mandates), [`CommissionInvoicePrintModal.tsx`](./src/components/mandates/CommissionInvoicePrintModal.tsx) (printable SARS-compliant Tax Invoice with immutable issuer snapshot at `z-[60]` and `Escape` dismissal), [`ManagerCommissionLedgerDrawer.tsx`](./src/components/mandates/ManagerCommissionLedgerDrawer.tsx) (portfolio `Paid` / `Approved` / `Awaiting` rollup, SA tax-year CSV register, `ITR12 (.xlsx)` shortcut, `Escape` isolation over print preview, and historical RLS access after mandate revocation), [`OwnerMandateActivityDrawer.tsx`](./src/components/mandates/OwnerMandateActivityDrawer.tsx) (owner inbox for `Escalations`, `Commission Invoices` with `Approve`/`Mark Paid`, and `All Activity`), [`NotifyOwnerModal.tsx`](./src/components/mandates/NotifyOwnerModal.tsx) (`New Alert | Sent Alerts` manager escalation modal), and [`DelegatePropertyModal.tsx`](./src/components/rentals/modals/DelegatePropertyModal.tsx) (single + multi-select bulk delegation, per-row active/pending mandate pills, 1-click reuse for up to 3 distinct managers, and live dual-constraint conflict detection).
  - **Managed-Mode Support in Shared Rental Modals:** [`RentalApplicantsModal.tsx`](./src/components/rentals/modals/RentalApplicantsModal.tsx) (buffered vetting with explicit `Save Vetting`, `Submit for Owner Approval` → `Sent to Owner`, `Logged by Manager`/`Manager Recommended` badges, owner-only `Place Tenant`/`Delete`/`Send Approval` hiding), [`MaintenanceModal.tsx`](./src/components/rentals/modals/MaintenanceModal.tsx), [`MeterReadingsModal.tsx`](./src/components/rentals/MeterReadingsModal.tsx), and [`TenantStatement.tsx`](./src/components/rentals/TenantStatement.tsx) accept `accessMode` / `propertyOverride` callbacks to route strictly through `useManagedRentalsStore` + scoped RPCs without touching `usePortfolioStore`.
  - **Dedicated Accountant Workbench Suite ([`./src/components/accountant/`](./src/components/accountant/)):** [`AccountantWorkbenchClient.tsx`](./src/components/accountant/AccountantWorkbenchClient.tsx) (7-tab read-only Client Books shell), [`AccountantExportsMenu.tsx`](./src/components/accountant/AccountantExportsMenu.tsx) (server-audited tax/GL/workbook exports respecting `allowExports`), [`AccountantInviteClient.tsx`](./src/components/accountant/AccountantInviteClient.tsx), [`OwnerAccountantAccessCard.tsx`](./src/components/accountant/OwnerAccountantAccessCard.tsx) (`/settings` Tab 2), [`OwnerAccountantQueriesDrawer.tsx`](./src/components/accountant/OwnerAccountantQueriesDrawer.tsx) (dynamically loaded from `TopHeader.tsx`), [`RaiseAccountantQueryModal.tsx`](./src/components/accountant/RaiseAccountantQueryModal.tsx), and 7 table-first tabs under `tabs/` (`OverviewTaxProfileTab`, `RentalsGlTab`, `FlipsBoqTab`, `DevelopmentsTab`, `FundingDebtTab`, `CommissionsTab`, `QueriesTab`).

### 1.4 Tier 4: Pure Calculation Engines (`src/lib/calculations/`)
- **Role:** 100% deterministic, side-effect-free financial, tax, and engineering mathematics.
- **Constraints:**
  - Zero imports from React, Next.js, or Zustand store slices.
  - Operates exclusively on plain TypeScript primitives and domain types from [`src/types/index.ts`](./src/types/index.ts).
  - Zero division-by-zero vulnerabilities: every denominator must be guarded with `Math.max(1, ...)` or ternary checks.
  - Covered by comprehensive Vitest unit tests in `__tests__/`.
- **Key Calculation Engines:**
  - [`inspections.ts`](./src/lib/calculations/inspections.ts) (Tested in [`__tests__/inspections.test.ts`](./src/lib/calculations/__tests__/inspections.test.ts)): Pure 8-point RHA Section 5 inspection engine, `calculateInspectionDepositSummary`, `ensureInspectionItems`, and phone number normalization.
  - [`propertyMetrics.ts`](./src/lib/calculations/propertyMetrics.ts): Cap rates, cashflow, IRR, DSCR, and Year-5 terminal exit disposal modeling.
  - [`dealIntelligence.ts`](./src/lib/calculations/dealIntelligence.ts) & [`proposalIntelligence.ts`](./src/lib/calculations/proposalIntelligence.ts): Deterministic multi-strategy deal scoring, automated deal-repair levers, and capital-stack funding structurer calibrated against [`investmentNodes.ts`](./src/lib/constants/investmentNodes.ts).
  - [`flips.ts`](./src/lib/calculations/flips.ts): Renovation milestone draws, sponsor sweat-equity savings, and holding/exit friction (`calculateFlipFinancials`, `calculateArchivedFlipFinancials`).
  - [`developments.ts`](./src/lib/calculations/developments.ts) (Tested in [`__tests__/developments.test.ts`](./src/lib/calculations/__tests__/developments.test.ts)): Pure ground-up development engine (`calculateDevelopmentFinancials`, `calculateDevelopmentSoftCostsTotal`): Total Development Cost (TDC), GDV, Profit on Cost (POC %), 27% corporate tax provision, claimable input VAT on professional/hard build costs for VAT-registered developers, bank pre-sales hurdles, closed-form debt wipeout unit sales breakeven, and hybrid split-exit free-carry metrics with SARS Section 13sex 55% tax shield eligibility.
  - [`rentals.ts`](./src/lib/calculations/rentals.ts): `calculateDisposalMetrics`, Section 11(a) tax provisions, and time-weighted occupancy YTD.
  - [`maoSolver.ts`](./src/lib/calculations/maoSolver.ts): Maximum Allowable Offer closed-form inverse solver with $O(1)$ bid-dependent 90-day early settlement penalty factor $k_{\text{penalty}}$.
  - [`recurrence.ts`](./src/lib/calculations/recurrence.ts) & [`taskCalendar.ts`](./src/lib/calculations/taskCalendar.ts): Recurring task cadence engine (`Weekly`, `Monthly`, `Quarterly`, `Annually`), strict chronological sorting, overdue triage (`isTaskOverdue`), Monday-first 7-column calendar grid builder (`buildCalendarMonthGrid`), and future recurring ghost projections (`projectRecurringGhostTasks`).
  - [`zoning.ts`](./src/lib/calculations/zoning.ts) (Tested in [`__tests__/zoning.test.ts`](./src/lib/calculations/__tests__/zoning.test.ts)): Pure statutory town planning bulk engine (`calculateZoningEnvelope`, `formatZoningTransitionLabel`, `ZONING_PRESETS`): Evaluates Floor Area Ratio (FAR), maximum permissible gross build area $m^2$, building footprint coverage %, allowable height storeys, dwelling unit density caps ($du/ha$), and statutory rezoning requirements under the Spatial Planning and Land Use Management Act (SPLUMA Section 42).
  - [`rentalZoning.ts`](./src/lib/calculations/rentalZoning.ts): Context-aware multi-unit rental zoning progressive disclosure (`shouldShowRentalZoningAccordion`), save sanitization (`sanitizeRentalZoningForSave`), locale-safe decimal parsing, and tiered density guardrail evaluation.
  - [`agencyCommission.ts`](./src/lib/calculations/agencyCommission.ts): Pure ZAR commission & 15% SA VAT engine (`calculateAgencyCommission`, `sumCollectedRentForPeriod`, `summarizeManagerCommissionLedger`, `buildManagerCommissionRegisterCsv`) distinguishing `agency_trust` (`deducted_from_trust` / `Net Disbursement`) from `owner_direct` (`invoice_owner` / `Collected Rent`).
  - [`portfolioGroups.ts`](./src/lib/calculations/portfolioGroups.ts): Deterministic portfolio folder grouping (`normalizePortfolioGroupName`, `extractPortfolioGroups`, `groupRentalsByPortfolio`) with whitespace normalization, case-insensitive folding (preserving first-seen casing), `Ungrouped` sorted last, and canonical monthly rent aggregation via `calculateRentalCashflow(r).totalGrossIncomeZAR`.
  - [`fundingBalances.ts`](./src/lib/calculations/fundingBalances.ts): Single source of truth for funding facility drawn/undrawn balances and external debt eligibility (`computeFundingFacilityBalances`, `isActiveSeniorDevFacility`).
  - [`entityLinks.ts`](./src/lib/calculations/entityLinks.ts): Shared cross-module entity link predicates (`isFundingLinkedToFlip`, `isFundingLinkedToDevelopment`, `isUnallocatedLiquidityFacility`).
  - [`accountantWorkbench.ts`](./src/lib/calculations/accountantWorkbench.ts), [`taxEntityNormalization.ts`](./src/lib/calculations/taxEntityNormalization.ts), and [`projectAccountantClientSnapshot.ts`](./src/lib/accountant/projectAccountantClientSnapshot.ts): Pure accountant snapshot filtering, SA tax-year windows, effective expiry checks, normalized tax-entity bucketing (`Company (27%)`, `Individual`, `Trust`, `Pre-Tax`) with `"Portfolio / Unlinked Facilities"` funding partitioning, and defense-in-depth runtime POPIA field stripping.

### 1.5 Tier 5: Modular Zustand State Store (`src/lib/store/`)
- **Role:** Single source of truth for local-first reactive state, persistence, and cross-domain events.
- **Constraints:**
  - Slices are split into domain boundaries (`src/lib/store/slices/`).
  - Cross-domain task mutations must route through pure leaf utilities (`src/lib/store/utils/taskSync.ts`) to maintain an acyclic graph.
  - Persistence auto-heals outdated schema versions in `onRehydrateStorage` via [`portfolioMigrations.ts`](./src/lib/store/persistence/portfolioMigrations.ts), which wraps `globalThis.localStorage` inside `getSafeStorage()` (`try/catch` protection against `QuotaExceededError` and storage security exceptions so in-memory Zustand state never crashes).
  - **Isolated Managed Store ([`useManagedRentalsStore.ts`](./src/lib/store/useManagedRentalsStore.ts)):** Strictly non-persisted, cloud-only Zustand store holding `managedRentals`, `incomingMandates`, `ownerMandates`, `ownerActivity`, `managerCommissionInvoices`, `ownerCommissionInvoices`, and `unreadEscalationCount`. Never writes client tenant PII to `localStorage`, never triggers `useAutoCloudSync`, and never contaminates owner Net Equity, Tax, or BRRRR selectors.
  - **Isolated Accountant Store ([`useAccountantWorkbenchStore.ts`](./src/lib/store/useAccountantWorkbenchStore.ts)):** Strictly non-persisted, cloud-only Zustand store holding `incomingEngagements`, `ownerEngagements`, `ownerActivity`, `unreadQueryCount`, `activeEngagementId`, `clientSnapshot`, `clientQueries`, `isLoading`, and `error`. Never writes client financial books to `localStorage` (`sa_property_portfolio_hub_v1`), never joins `SYNCED_SLICE_KEYS`, and resets cleanly via `resetAccountantWorkbench()` on sign-out and cross-user switches.

---

## 2. Zustand 11-Slice State Topology & Acyclic DAG

The application's reactive state is segmented across 11 modular slices assembled into a single store instance via the facade [`usePortfolioStore.ts`](./src/lib/store/usePortfolioStore.ts).

### 2.1 Domain Slice Inventory

| Slice File | Managed State Fields | Key Actions & Business Handlers | Cross-Domain Side Effects |
| :--- | :--- | :--- | :--- |
| [`rentalSlice.ts`](./src/lib/store/slices/rentalSlice.ts) | `rentals: RentalProperty[]` | `addRental`, `bulkAddRentals`, `reconcileImportedRentals`, `updateRental`, `setRentalsPortfolioGroup`, `deleteRental`, `markRentalAsSold`, `reopenRental`, `refinanceRental`, `markTenantNotice`, `cancelTenantNotice`, `finalizeTenantMoveOut`, `addApplicant`, `updateApplicant`, `deleteApplicant`, `onboardApplicantToVacantUnit`, `syncRentalReminders`, `addMaintenanceLog`, `updateMaintenanceLog`, `deleteMaintenanceLog` | - Modifies `liquidCapitalReserve` on property sale<br>- Invokes `syncRentalTasks`, `syncRentalNoticeTasks` (`-7d` RHA Exit Inspection), `syncRentalDepositSettlementTask` (`+7d`/`+14d` RHA Sec 5(3) deposit refund keyed to archived lease ID), and `cleanupSoldRentalAutoTasks` (preserving pending RHA deposit obligations on sale while removing operational auto-tasks)<br>- `deleteRental` removes all linked tasks (`linkedEntity.id === id`) and cleans up `proposalOverridesByDealId`<br>- `finalizeTenantMoveOut`: Persists `inspectionRecord` and `depositRefundedZAR` onto `ArchivedLease` (5-year statutory audit trail per RHA Section 5) while scrubbing departing tenant inspection state when a unit transitions to vacant/replacement<br>- Maintenance log mutations preserve work order lifecycle (`Open` -> `In Progress` -> `Resolved`) and sync with cloud storage |
| [`flipSlice.ts`](./src/lib/store/slices/flipSlice.ts) | `flips: FlipProject[]` | `addFlip`, `bulkAddFlips`, `updateFlip`, `deleteFlip`, `addBOQItem`, `updateBOQItem`, `deleteBOQItem`, `markFlipAsCompleted`, `reopenFlip`, `convertFlipToRental`, `syncFlipReminders` | - Invokes `syncFlipTasks` (AGM `-14d`, Sec 118 RCC, Exit `-14d`, PIE Act eviction `Urgent +3d`, rolled-up Pending CoCs `-21d`) with snooze/completion protection and `cleanupCompletedFlipAutoTasks` on exit<br>- `markFlipAsCompleted`: Injects `netCashProceeds` into `liquidCapitalReserve`<br>- `deleteFlip`: Removes all linked tasks and cleans up matching key from `proposalOverridesByDealId`<br>- `reopenFlip`: Deducts previous proceeds from `liquidCapitalReserve`, removes converted rental, and re-syncs flip tasks<br>- `convertFlipToRental`: Constructs `RentalProperty`, transfers cost basis, repoints `funding[]` debt facilities, syncs AGM tasks |
| [`developmentSlice.ts`](./src/lib/store/slices/developmentSlice.ts) | `developments: DevelopmentProject[]` | `addDevelopment`, `updateDevelopment`, `deleteDevelopment`, `updateDevelopmentUnit`, `addDevelopmentBOQItem`, `updateDevelopmentBOQItem`, `deleteDevelopmentBOQItem`, `sellDevelopmentUnit`, `graduateRetainedUnitsToRental`, `promoteOpportunityToDevelopment`, `syncDevelopmentReminders` | - `addDevelopment` / `updateDevelopment`: Invokes `syncDevelopmentApprovalTasks` in `taskSync.ts` (14 days prior warning on statutory target dates & `Objection / Query` alerts; auto-clears pending tasks via `cleanupCompletedDevelopmentAutoTasks` on `Completed`)<br>- `deleteDevelopment`: Removes all linked tasks and cleans up matching key from `proposalOverridesByDealId`<br>- `sellDevelopmentUnit`: Atomically marks unit `'Sold & Transferred'` with `buyerName` and `conveyancerRef`, applies net proceeds to pay down `developmentFacilityRepaidZAR`, updates linked `fundingSource` in `fundingSlice`, and credits surplus cash to `liquidCapitalReserve`<br>- `updateDevelopmentUnit`: Atomically updates unit metadata from fresh store state without re-triggering debt paydown<br>- `graduateRetainedUnitsToRental`: Scaffolds multi-unit `RentalProperty` in `/rentals` with `leases[]`, transfers residual facility debt, and activates SARS Section 13sex 55% tax deductions when retaining $\ge 5$ units<br>- `promoteOpportunityToDevelopment`: Ingests analyzed deal from `/analyzer` mapping land price, buildable area $m^2$, and unit inventory, and clones `proposalOverridesByDealId` |
| [`opportunitySlice.ts`](./src/lib/store/slices/opportunitySlice.ts) | `opportunities: OpportunityDeal[]` | `addOpportunity`, `bulkAddOpportunities`, `updateOpportunity`, `deleteOpportunity`, `duplicateOpportunity`, `passOpportunity`, `reactivateOpportunity`, `advanceOpportunityStage`, `promoteOpportunityToFlip`, `promoteOpportunityToRental` | - `deleteOpportunity`: Cleans up matching key from `proposalOverridesByDealId`<br>- `promoteOpportunityToFlip`: Creates new `FlipProject`, calculates transfer duty & legal costs, applies regional CoC defaults, spawns AGM reminder, and clones `proposalOverridesByDealId`<br>- `promoteOpportunityToRental`: Creates new `RentalProperty`, synthesizes unit `leases[]`, calculates bond repayments, and clones `proposalOverridesByDealId` |
| [`fundingSlice.ts`](./src/lib/store/slices/fundingSlice.ts) | `funding: FundingSource[]` | `addFunding`, `updateFunding`, `deleteFunding`, `syncFundingWithDealDelay` | - Modifies total private funding liabilities and drawn liquidity in portfolio summary |
| [`utilitiesSlice.ts`](./src/lib/store/slices/utilitiesSlice.ts) | Stateless actions operating on `RentalProperty` | `addUtilityStatement`, `deleteUtilityStatement`, `setStatementTenantBillingMethod`, `addMeterReading`, `deleteMeterReading`, `updateMeterReadingDispute`, `addPropertyMeter`, `updatePropertyMeter`, `deletePropertyMeter` | - Re-indexes `utilityStatements[]` and `meterReadings[]`<br>- Automatically triggers `calculatePropertyArrears` and updates `unpaidUtilityArrearsZAR` |
| [`tenantAccountingSlice.ts`](./src/lib/store/slices/tenantAccountingSlice.ts) | Stateless actions operating on `RentalProperty` | `recordTenantPayment`, `updateTenantPayment`, `deleteTenantPayment`, `recordArrearsWriteOff`, `deleteArrearsWriteOff`, `updateArrearsOpeningBalance`, `addTransaction`, `deleteTransaction` | - Re-runs FIFO arrears allocation engine<br>- Synchronizes property `unpaidUtilityArrearsZAR` and tenant ledger balances |
| [`taskSlice.ts`](./src/lib/store/slices/taskSlice.ts) | `tasks: TaskItem[]` | `addTask`, `toggleTaskStatus`, `updateTask`, `deleteTask` | - Spawns next recurring task cycle via [`handleTaskCompletionRecurrence`](./src/lib/calculations/recurrence.ts) upon completion |
| [`directorySlice.ts`](./src/lib/store/slices/directorySlice.ts) | `suppliers: LocalSupplier[]`, `municipalDirectory: MunicipalContact[]` | `addSupplier`, `updateSupplier`, `deleteSupplier`, `addMunicipalContact`, `updateMunicipalContact`, `deleteMunicipalContact`, `resetMunicipalDirectory` | - Provides phone/email/CoC contractor contacts across `/flips`, `/rentals`, and `/developments` and municipal council escalation contacts |
| [`settingsSlice.ts`](./src/lib/store/slices/settingsSlice.ts) | `liquidCapitalReserve`, `investorProfile` (including `defaultBondCancellationFeeZAR`), `analyzerDraft`, `aiSettings`, `rentalForecastView`, `completedGuideSteps`, `proposalOverridesByDealId` | `updateLiquidReserve`, `updateInvestorProfile`, `updateAiSettings`, `updateAnalyzerDraft`, `setRentalForecastView`, `toggleGuideStep`, `resetGuideProgress`, `setProposalCopyOverride`, `resetProposalCopyField`, `resetProposalCopyOverrides`, `restoreProposalCopyOverrides` | - Drives global portfolio summary war chest calculations, conveyancing bond cancellation defaults (R5,200), tax entity routing (CIT 27% vs. PIT 45%), and per-deal inline proposal copy overrides synced via `profiles.proposal_copy_overrides` |
| [`systemSlice.ts`](./src/lib/store/slices/systemSlice.ts) | System-level maintenance actions | `getSummary`, `hydrateFromCloudState`, `resetToDemoData`, `clearAllData`, `importPortfolioJSON` | - Coordinates cloud merge synchronization (`proposalOverridesByDealId` included), unified JSON backup/restore via [`portfolioJsonBackup.ts`](./src/lib/export/portfolioJsonBackup.ts) (preserving `proposalOverridesByDealId` and `INITIAL_SUPPLIERS` on legacy imports while excluding cloud-only `useManagedRentalsStore` and `aiSettings`), and purges `proposalOverridesByDealId` on `resetToDemoData` (`SIGNED_OUT`) / `clearAllData` |

---

### 2.2 Acyclic Task Synchronization DAG

To eliminate circular dependency chains between `rentalSlice`, `flipSlice`, `opportunitySlice`, and `taskSlice`, task mutation logic is decoupled into a pure leaf utility module: [`src/lib/store/utils/taskSync.ts`](./src/lib/store/utils/taskSync.ts).

```mermaid
flowchart TD
  subgraph DomainSlices["State Slices (Mutators)"]
    RS["rentalSlice.ts"]
    FS["flipSlice.ts"]
    DS["developmentSlice.ts"]
    OS["opportunitySlice.ts"]
    TS["taskSlice.ts"]
  end

  subgraph LeafSync["Pure Leaf Utility (Acyclic Boundary)"]
    SYNC_RENTAL["taskSync.ts: syncRentalTasks(), syncRentalNoticeTasks(), syncRentalDepositSettlementTask()"]
    SYNC_FLIP["taskSync.ts: syncFlipTasks(), countMissingFlipReminders()"]
    SYNC_DEV["taskSync.ts: syncDevelopmentApprovalTasks(), countMissingDevelopmentReminders()"]
  end

  subgraph RootFacade["Root Store Facade"]
    STORE["usePortfolioStore.ts"]
    PERSIST["persistence/portfolioMigrations.ts"]
  end

  RS -->|"Calls (Lease -60d, AGM -14d, RHA -7d Exit & +7d/+14d Deposit)"| SYNC_RENTAL
  FS -->|"Calls (AGM, Sec 118 RCC, Exit, Eviction, CoCs)"| SYNC_FLIP
  DS -->|"Calls (14d Statutory Gates & Urgent Objections)"| SYNC_DEV
  OS -->|"Calls (Promote to Deal / AGM)"| SYNC_FLIP

  SYNC_RENTAL -.->|"Returns TaskItem[] to"| RS
  SYNC_FLIP -.->|"Returns TaskItem[] to"| FS
  SYNC_DEV -.->|"Returns TaskItem[] to"| DS
  SYNC_FLIP -.->|"Returns TaskItem[] to"| OS

  RS --> STORE
  FS --> STORE
  DS --> STORE
  OS --> STORE
  TS --> STORE
  STORE --> PERSIST
```

**Architectural Law:** Slices must never import from each other. Cross-slice state reads are achieved via the Zustand `get()` accessor inside actions, and cross-slice task synchronization must strictly call `taskSync.ts` pure transform functions that accept `tasks: TaskItem[]` and return a new `TaskItem[]`. On entity updates, slices pass previous vs. next state (`prevFlip`, `prevApprovals`, `prevLeases`) so user `Completed` checkboxes and `+7d` snoozes are never overwritten unless underlying source dates or statuses change. `ProjectTasksModal` backfills un-synced items via explicit `syncFlipReminders`, `syncDevelopmentReminders`, and `syncRentalReminders` actions while leaving stock `INITIAL_TASKS` untouched.

---

## 3. Core System Data Flows

### 3.1 Deal Lifecycle & Exit Waterfall (Flow 1)

Illustrates the end-to-end progression from deal underwriting through execution, capital recovery, and dual-exit mechanics, incorporating statutory legal fees and National Credit Act early settlement penalties.

```mermaid
sequenceDiagram
  autonumber
  actor User as Property Dealmaker
  participant Opp as opportunitySlice
  participant Flip as flipSlice
  participant Rental as rentalSlice
  participant Calc as Pure Calc (maoSolver / flips / rentals / sarsTax)
  participant Store as Root Store (usePortfolioStore)

  User->>Opp: Create OpportunityDeal (Screening -> Offer -> Due Diligence)
  Opp->>Calc: calculateDealMetrics(), calculateSarsTransferDuty(), calculateFlipMao()
  Note over Calc: Incorporates R5,200 Bond Cancellation & 90-Day NCA Penalty factor (k_penalty) in O(1)
  Calc-->>Opp: Deal metrics, Conveyancing friction, SARS Duty, MAO strike bid

  alt Option A: Promote to Buy-and-Flip
    User->>Opp: promoteOpportunityToFlip(oppId)
    Opp->>Flip: addFlip(newFlipProject) with BOQ baseline & regional CoCs
    Note over Flip: Execution Phase (20/30/30/20 Drawdown & BOQ Tracking)

    alt Sub-path A1: Open-Market Flip Disposition
      User->>Flip: FlipExitModal -> markFlipAsCompleted(actualSalePrice, netCashProceeds)
      Flip->>Calc: calculateFlipFinancials(flip, defaultBondCancellationFeeZAR)
      Note over Calc: Deducts Agent Comm + R5,200 Bond Cancellation + NCA 90-Day Penalty Interest
      Flip->>Store: Injects netCashProceeds into liquidCapitalReserve
      Note over Store: Realized capital recycled into War Chest for next deal
    else Sub-path A2: BRRRR Refinance Extraction (Hold as Rental)
      User->>Flip: convertFlipToRental(conversionParams)
      Flip->>Calc: calculateArchivedFlipFinancials(flip, salePrice, isBrrrr=true)
      Note over Calc: Zeros out Agent Comm (R0) while retaining R5,200 Bond Cancellation in full cost basis
      Flip->>Rental: addRental(newRental) carrying forward cost basis as purchasePrice
      Flip->>Store: Repoints linked funding sources to newRentalId
      Note over Rental: Property marked as isBrrrrProperty=true (brrrrEquityCreatedZAR calculated)
    end

  else Option B: Promote Direct to Rental
    User->>Opp: promoteOpportunityToRental(oppId)
    Opp->>Rental: addRental(newRental) with synthesized multi-let leases[]
    Note over Rental: Active Multi-Let Tenancy Operations (Arrears, Utilities, Inspections)

    alt Sub-path B1: Long-Term Terminal Wealth & Year-5 IRR
      Rental->>Calc: generateLongTermProjection(rental, 5)
      Note over Calc: Simulates Year-5 disposal deducting projected agent comm, R5,200 bond cancel, & remaining debt
    else Sub-path B2: Rental Disposal & Exit Sale
      User->>Rental: ExitSaleModal -> markRentalAsSold(propertyId, actualSalePrice, netCashProceeds)
      Rental->>Calc: calculateDisposalMetrics(actualSalePrice, purchasePrice, bondBalance, options)
      Note over Calc: Itemizes Comm + R5,200 Bond Cancellation + NCA 90-Day Early Termination Penalty
      alt Negative Equity Shortfall Detected (rawNetProceeds < 0)
        Calc-->>User: Flag shortfallToSettleZAR warning (Landlord capital injection required to settle debt)
      else Positive Cash Proceeds (rawNetProceeds >= 0)
        Rental->>Store: Injects netCashProceedsZAR into liquidCapitalReserve
      end
    end
  end

  opt Rollback / Mistake Resolution
    User->>Flip: reopenFlip(flipId)
    Flip->>Store: Deducts netCashProceeds from liquidCapitalReserve
    Flip->>Rental: Removes auto-generated BRRRR rental if converted
  end
```

---

### 3.2 Smart Utility & Meter Ingestion Pipeline

Illustrates automated municipal and managing agent PDF parsing, client-side regex processing, fallback AI extraction, human verification, and atomic store ledger updates.

```mermaid
flowchart TD
  PDF["User Uploads PDF Statement (CoJ / Eskom / Cape Town / iGrow)"] --> WORKER["Client-Side Text Extractor (pdfjs-dist)"]
  WORKER --> PARSER{"detectDocumentType(rawText)"}

  PARSER -->|"CoJ / Eskom / Cape Town"| REGEX["pdfParser.ts: parseUtilityWithRegex()"]
  PARSER -->|"Unknown / Scanned OCR"| AI_CHECK{"AI Enabled & BYOK Key Present?"}

  AI_CHECK -->|"Yes"| AI_VISION["anthropicParser.ts (Claude Vision API)"]
  AI_CHECK -->|"No"| REJECT["Flag Parsing Error / Manual Entry Prompt"]

  REGEX --> ZOD_CHECK{"Strict Zod Validation (UtilityStatementSchema)"}
  AI_VISION --> ZOD_CHECK

  ZOD_CHECK -->|"Valid"| VARIANCE_GUARD{"NOI Variance Guardrail (>30% divergence?)"}
  ZOD_CHECK -->|"Invalid"| MODAL_ERR["Surface Validation Errors to User"]

  VARIANCE_GUARD -->|"Flagged or Standard"| MODAL["UnifiedPdfVerificationModal.tsx (Human-in-the-Loop Review)"]

  MODAL -->|"User Confirms & Approves"| DISPATCH["Atomic Store Dispatch"]

  subgraph StoreUpdate["Dual-State Store Mutations"]
    DISPATCH --> S1["utilitiesSlice: addUtilityStatement() into utilityStatements[]"]
    DISPATCH --> S2["utilitiesSlice: addMeterReading() tagged 'pdf-extracted'"]
    DISPATCH --> S3["tenantAccountingSlice: Recalculate Arrears (allocateOldestFirst)"]
    S3 --> S4["Update RentalProperty.unpaidUtilityArrearsZAR"]
  end
```

---

### 3.3 Multi-Let & Ancillary Cashflow Aggregation to SARS Tax Reserve

Illustrates how multi-tenant revenues, commercial ancillary streams, prepaid vending commissions, and debt obligations resolve into Net Operating Income and SARS provisional tax reserves.

```mermaid
flowchart TD
  subgraph GrossRevenues["Gross Portfolio Inflows"]
    L1["leases[].monthlyRentZAR (Filtering out 'Vacant' status)"]
    A1["ancillaryIncomes[] (Cell Towers, Rooftop Billboards, Parking Bays)"]
  end

  subgraph OperationalDeductions["Property Operating Outflows"]
    E1["Municipal Rates & Taxes"]
    E2["Sectional Title Levies (R0 for Freehold)"]
    E3["Building Insurance (Math.round(annual / 12) for Freehold)"]
    E4["Managing Agency Commission (8-10% + 15% VAT if applicable)"]
    E5["Prepaid Sub-Meter Vending Fees (8-15% commission deduction)"]
    E6["Maintenance Reserve (Default R500/mo)"]
    E7["Unpaid Utility Arrears (unpaidUtilityArrearsZAR)"]
  end

  subgraph DebtService["Debt Financing Costs"]
    D1["SARB Bond Payment (Capital + Prime-linked Interest)"]
    D2["Private Syndicate Debt Coupon"]
  end

  GrossRevenues --> TOTAL_GROSS["Total Monthly Gross Inflow"]
  TOTAL_GROSS --> NET_CALC["calculateRentalSec11aTax() / propertyMetrics.ts"]
  OperationalDeductions --> NET_CALC
  DebtService --> NET_CALC

  NET_CALC --> NOI["Net Operating Income (NOI)"]
  NET_CALC --> TAXABLE["Net Taxable Rental Income (Excluding Bond Capital Repayment)"]

  subgraph TaxRouting["SARS Tax Engine (sarsTax.ts)"]
    TAXABLE --> ENTITY_ROUTING{"Entity Type Selection"}
    ENTITY_ROUTING -->|"Company"| CIT["27% Corporate Income Tax (CIT)"]
    ENTITY_ROUTING -->|"Individual"| PIT["Marginal PIT Rate (Up to 45%)"]
    ENTITY_ROUTING -->|"Pre-Tax"| ZERO["0% Tax Provision"]

    CIT --> SEC13["Apply Section 13sex Building Allowance (-5% annual base)"]
    PIT --> SEC13
  end

  SEC13 --> PROV_RES["Property SARS Tax Provision"]
  PROV_RES --> GLOBAL_TAX["portfolioSummarySelector: totalSarsProvisionalTaxReserve"]
```

---

### 3.4 Local-First Persistence & Automatic Cross-Device Cloud Sync Architecture (Flow 4)

Illustrates the local-first storage hierarchy, client-side exports, and continuous multi-device Supabase cloud sync powered by `useAutoCloudSync.ts`.

```mermaid
flowchart TD
  subgraph ClientRuntime["Browser Client Runtime"]
    ZUSTAND["Zustand Store Engine"]
    LOCAL["localStorage + getSafeStorage() Quota Shield ('sa_property_portfolio_hub_v1')"]
    AUTO_HEAL["hydrationHelpers.ts (migratePersistedRental)"]
    SYNC_HOOK["useAutoCloudSync.ts (Debounce 1500ms + Single-Flight Mutex + Multi-Tab)"]
    PILL["TopHeader.tsx (CloudSyncStatusPill: Synced / Syncing / Local Only)"]
  end

  subgraph ExportEngine["Offline File Exports"]
    CSV_EXP["csvExport.ts (GL Journal w/ ownerCommissionInvoices & resolveStatementCommissionZAR, Suppliers CSV)"]
    EXCEL_EXP["excelExport.ts (ITR12/ITR14 w/ Managing Agency Income & 9-Tab Portfolio Workbook)"]
    ICS_EXP["calendarExport.ts (RFC 5545 .ics & Calendar Deep Links)"]
    JSON_SNAP["portfolioJsonBackup.ts (Owned Portfolio + Proposal Overrides; excl. cloud mandates & BYOK keys)"]
  end

  subgraph CloudSync["Supabase Multi-Tenant Cloud Sync"]
    AUTH["Supabase Auth (user_id session)"]
    RLS["Row-Level Security: auth.uid() = user_id"]
    SANITIZE["migrateToCloud.ts: Strip BYOK Keys + Upsert (user_id, id)"]
    TABLES["PostgreSQL Composite PKs (user_id, id): properties, flips, boq_items, funding_sources, opportunities, tasks, suppliers, developments, profiles"]
  end

  ZUSTAND <-->|"persist middleware"| LOCAL
  LOCAL -->|"On Rehydrate"| AUTO_HEAL
  AUTO_HEAL -->|"Auto-healed State"| ZUSTAND

  ZUSTAND --> ExportEngine

  ZUSTAND -->|"Mutations Subscribe"| SYNC_HOOK
  SYNC_HOOK -->|"Debounced Single-Flight Push (1500ms)"| SANITIZE
  SYNC_HOOK -.->|"Sync Status Reactive State"| PILL
  SANITIZE -->|"Sanitized JSON Payload"| AUTH
  AUTH --> RLS
  RLS --> TABLES
  TABLES -->|"hydrateFromCloud.ts (On Load / Sign In)"| ZUSTAND
```

**Key Cloud Sync Guarantees:**
1. **Loop Suppression & Single-Flight Concurrency Mutex:** Outbound debounce listener checks `isHydratingFromCloud.current` so inbound hydration never triggers an echo push, and `pushNow()` enforces an `isPushing` / `pendingRepush` single-flight mutex in [`useAutoCloudSync.ts`](src/hooks/useAutoCloudSync.ts) so overlapping edits queue at most one trailing push rather than racing on `deleteRecordsNotInPayload`.
2. **Multi-Tab Sync & Quota Shield:** `startMultiTabSyncListeners()` listens for cross-tab `storage` events and 30s-idle `visibilitychange` triggers to re-hydrate stale tabs; [`getSafeStorage()`](src/lib/store/persistence/portfolioMigrations.ts) wraps `localStorage` calls in `try/catch` (`QuotaExceededError`-safe), and [`settings/page.tsx`](src/app/settings/page.tsx) enforces a 200 KB (`200 * 1024`) base64 cap on `FileReader` logo fallbacks.
3. **Session Teardown & Cross-User Switch (`DBSYNC-02`):** On `SIGNED_OUT` or direct cross-user account switch without an intervening `SIGNED_OUT`, [`useAutoCloudSync.ts`](./src/hooks/useAutoCloudSync.ts) cancels pending pushes, clears `pendingDirtySlices` and `pendingExplicitDeletes`, resets `mutatedBeforeHydration` / `hasHydratedThisSession`, suppresses dirty tracking while resetting to stock demo (`isApplyingCloudSnapshot`), clears both `useManagedRentalsStore` and `useAccountantWorkbenchStore` (`resetAccountantWorkbench()` across all 4 reset hooks: `useAutoCloudSync.ts` `markSignedOut()` & cross-user switch, `settings/page.tsx` `handleSignOut()`, and `hydrateFromCloud.ts`), and purges local sync identifiers (`last_sync_user_id`, `cloud_sync_completed`). On sign-in, `useAutoCloudSync.ts` runs lightweight startup metadata hydration (`fetchIncomingEngagements`, `fetchOwnerAccountantSummary`) without eagerly loading client financial snapshots. Empty cloud accounts still bind `last_sync_user_id = user.id`, and [`hydrateFromCloud.ts`](./src/lib/db/hydrateFromCloud.ts) never skips applying an isolated snapshot on cross-user contamination.
4. **Fail-Closed `developments` Error Propagation:** [`migrateToCloud.ts`](src/lib/db/migrateToCloud.ts) and [`hydrateFromCloud.ts`](src/lib/db/hydrateFromCloud.ts) throw explicitly on Supabase `developments` write/read errors so transient fetch failures never hydrate `[]`, mask failures as `'Synced'`, or wipe remote records.
5. **Composite Multi-Tenant Primary Keys & Security-Invoker Views:** All 8 synced portfolio tables (`properties`, `flips`, `boq_items`, `funding_sources`, `opportunities`, `tasks`, `suppliers`, `developments`) enforce `PRIMARY KEY (user_id, id)` (plus composite `boq_items_flip_id_fkey` and `.upsert(..., { onConflict: 'user_id,id' })`) via [`20261121_composite_primary_keys.sql`](supabase/migrations/20261121_composite_primary_keys.sql), while [`20261121_schema_parity_v2.sql`](supabase/migrations/20261121_schema_parity_v2.sql) aligns column parity, sets `WITH (security_invoker = true)` on `investor_profiles` and `schema_columns_inspection`, and revokes `PUBLIC`/`anon` privileges on `schema_columns_inspection` and `get_schema_columns(text)`.
6. **Reactive UI Header Pill:** [`CloudSyncStatusPill`](./src/components/navigation/TopHeader.tsx) observes `useCloudSyncStore` to render immediate visual feedback (`Synced`, `Syncing...`, `Local Only`, or `Sync Error`).
7. **Investor Profile Settings Persistence:** User-configured development underwriting hurdles (`min_dev_poc_percent`, `min_dev_yoc_percent`, `default_hard_build_rate_per_sqm_zar`, `default_vat_registered_developer`) persist directly to `public.profiles` and hydrate seamlessly into local Zustand storage upon authentication.
8. **Proposal Copy Overrides Sync ([`20261130_proposal_copy_overrides.sql`](supabase/migrations/20261130_proposal_copy_overrides.sql)):** Per-deal narrative customizations (`proposalOverridesByDealId`) persist to `public.profiles.proposal_copy_overrides jsonb DEFAULT '{}'::jsonb`, are included in `SYNCED_SLICE_KEYS` in [`useAutoCloudSync.ts`](src/hooks/useAutoCloudSync.ts), mark state non-stock in `isStockDemoState()` ([`migrateToCloud.ts`](src/lib/db/migrateToCloud.ts)), sanitize null/non-object payloads on read ([`hydrateFromCloud.ts`](src/lib/db/hydrateFromCloud.ts)), and merge at the `dealId` key level in [`mergePortfolioState.ts`](src/lib/db/mergePortfolioState.ts) (`cloudOverrides` wins on same `dealId`; local-only `dealId` overrides flag `hasNewLocalItems = true`).
9. **Schema & Mapper Parity — Drawdowns, Municipal Directory, Opportunities & Tasks:**
   - `public.funding_sources.drawn_amount_zar` persists partial drawdowns (`0`, partial positive, or `null`) via [`20261231_clean_sweep_batch1_db_fixes.sql`](./supabase/migrations/20261231_clean_sweep_batch1_db_fixes.sql).
   - `public.profiles.municipal_directory` syncs custom municipal revenue/escalation contacts across devices via [`20270101_profiles_municipal_directory.sql`](./supabase/migrations/20270101_profiles_municipal_directory.sql) (`SYNCED_SLICE_KEYS`, `shouldSyncProfile`, `isStockDemoState`, `mergePortfolioState`, and `resetToDemoData`).
   - `OpportunityDeal` hydration (`unmapOpportunities` in [`hydrateFromCloud.ts`](./src/lib/db/hydrateFromCloud.ts)) gives packed `costs` JSONB precedence over Postgres column `DEFAULT`s for `monthlyMaintenanceReserveZAR`, `monthlyPrepaidVendingFeeZAR`, `numberOfUnits`, `floorAreaSqm`, `isVatInclusiveDeveloperSale`, and `tenantPlacementFeePercent` (using nullish checks so explicit `0` and `false` survive round-trips).
   - `TaskItem` mappers strip packed `recurrence`, `recurrenceEndDate`, and `recurrenceGroupId` keys from `linkedEntity` in both directions and prefer active packed values over Postgres-defaulted `'None'` columns, preventing silent wipes and legacy zombie resurrection.
   - Last-item `boq_items` deletions (`1 -> 0` transitions) record into `pendingExplicitDeletes['boq_items']` so explicitly removed items delete cleanly without weakening empty-array bulk-wipe protection.
10. **Public Statement, Email & Telemetry Security Hardening:**
    - `public.get_public_tenant_statement(text)` matches cloud rows strictly on `statementToken` (with un-tokenized demo ID fallback preserved client-side for `INITIAL_RENTALS` demo links), and [`migrateToCloud.ts`](./src/lib/db/migrateToCloud.ts) mints `crypto.randomUUID()` tokens on non-demo cloud leases without mutating `isStockDemoState`.
    - [`sendStatementEmail.ts`](./src/app/actions/sendStatementEmail.ts) locks emailed `statementUrl` links to same-origin `/statement/` paths validated via `resolveTrustedAppOrigin` and extracts client IPs via `extractFeedbackClientIp` (`x-vercel-forwarded-for` → `x-real-ip` → `x-forwarded-for`) for persistent rate limiting.
    - Internal `returnTo` sanitizers reject backslash (`/\evil.com`), whitespace, control-character, protocol-scheme, and leading double-slash open redirects.
    - [`posthogClient.ts`](./src/lib/analytics/posthogClient.ts) redacts both `/invite/<token>` and `/invite/accountant/<token>` capability tokens via `INVITE_ROUTE_REGEX` across `$current_url`, `$pathname`, `$referrer`, and `$title`.

---

### 3.5 RHA Section 5 Joint Inspection & Deposit Settlement Lifecycle (Flow 5)

Illustrates the end-to-end statutory inspection lifecycle governed under **Section 5(3)(e)–(k) of the South African Rental Housing Act (Act 50 of 1999)**, tracking joint ingoing inspection handshakes, automated degraded-condition detection, contractor repair deductions, and 5-year statutory audit archiving.

```mermaid
flowchart TD
  START["Lease Onboarding"] --> INIT["LeaseInspectionDrawer.tsx: 1-Tap Good Initialization"]
  INIT --> PHOTO["Attach Photographic Evidence Vault (Cloud URL)"]
  PHOTO --> WA_OUT["formatInspectionForWhatsApp('ingoing') + /statement/[lease_id]?tab=inspection"]
  WA_OUT --> TENANT_AGREE["Tenant 1-Click WhatsApp Confirmation: 'AGREED'"]
  TENANT_AGREE --> COMPLIANCE_GATE["isRhaCompliantForDeductions = true (ingoingDate + ingoingTenantAgreed)"]
  COMPLIANCE_GATE --> TENANCY["Active Tenancy & Tokenized Public Portal Monitoring"]
  TENANCY --> NOTICE_LODGED["Move-Out Notice Lodged (TenantNoticeModal.tsx)"]
  NOTICE_LODGED --> EXIT_DIFF["Exit Joint Inspection: Ingoing vs. Exit Side-by-Side Diff"]
  EXIT_DIFF --> DEGRADED{"Degraded Condition? (Good/Fair -> Defective)"}
  DEGRADED -->|"Yes"| CONTRACTOR["Itemized Contractor Repair Deductions (repairDeductionZAR)"]
  DEGRADED -->|"No"| ZERO_DEDUCT["Zero Deductions (R0 Fair Wear & Tear)"]
  CONTRACTOR --> CALC_SUMMARY["calculateInspectionDepositSummary(depositHeldZAR, record)"]
  ZERO_DEDUCT --> CALC_SUMMARY
  CALC_SUMMARY --> STATUTORY_CHECK{"isRhaCompliantForDeductions?"}
  STATUTORY_CHECK -->|"True"| DEDUCT_APPLIED["Auto-sync netDepositRefundableZAR & excessDamageShortfallZAR"]
  STATUTORY_CHECK -->|"False (RHA Sec 5(3)(g) Bar)"| BARRED["Landlord Statutorily Barred: Full Deposit Refund Required"]
  DEDUCT_APPLIED --> FINALIZE_ACTION["rentalSlice: finalizeTenantMoveOut(propertyId, leaseId, params)"]
  BARRED --> FINALIZE_ACTION
  FINALIZE_ACTION --> ARCHIVED_LEASE["ArchivedLease: 5-Year Statutory Audit Retention (RHA Sec 5(3)(h))"]
  FINALIZE_ACTION --> SCRUB_STATE["Active Unit State Cleared: Ready for Vacant or Replacement Tenant"]
```

**Lifecycle Phases & Domain Rules:**
1. **Onboarding & 1-Tap Initialization:** The landlord initializes the 8 standard categories (`DEFAULT_INSPECTION_CATEGORIES`) set to `"Good"` in [`LeaseInspectionDrawer.tsx`](./src/components/rentals/modals/LeaseInspectionDrawer.tsx). The landlord adjusts any existing defects in seconds and attaches Cloud Photo Vault evidence.
2. **Delivery & Electronic Tenant Handshake:** Ingoing report is transmitted via WhatsApp ([`formatInspectionForWhatsApp`](./src/lib/whatsappFormatter.ts)) alongside deep links to [`/statement/[lease_id]?tab=inspection`](./src/app/statement/[lease_id]/page.tsx). Tenant reviews and clicks 1-tap WhatsApp confirmation ("AGREED").
3. **Statutory Deduction Gate (RHA Section 5(3)(g)):** `isRhaCompliantForDeductions` requires both `ingoingDate` and `ingoingTenantAgreed === true`. If the landlord neglects the joint ingoing inspection, Section 5(3)(g) of Act 50 of 1999 legally deems the property received in good order and bars repair deductions upon vacation.
4. **Exit Inspection & Degraded-Item Diffing:** Upon notice, [`TenantNoticeModal.tsx`](./src/components/rentals/modals/TenantNoticeModal.tsx) performs side-by-side comparison against the ingoing baseline. Items that were `Good` or `Fair` but degraded to `Defective` are surfaced for itemized contractor repair costing (`repairDeductionZAR`).
5. **Deposit Settlement Auto-Sync & Archival:** [`calculateInspectionDepositSummary`](./src/lib/calculations/inspections.ts) dynamically computes `netDepositRefundableZAR` and flags `excessDamageShortfallZAR`. Calling `finalizeTenantMoveOut` commits the full audit trail to `ArchivedLease` (statutorily preserved for 5 years per Section 5(3)(h)) and scrubs `inspectionRecord` from active unit state.

---

### 3.6 Lean Maintenance Ticketing & Tenant Intake Lifecycle (Flow 6)

Illustrates the end-to-end work order lifecycle spanning public tenant reporting, secure server action intake, automated landlord store hydration, contractor dispatch, and final invoice reconciliation.

```mermaid
flowchart TD
  T_VIEW["Tenant Views Statement (/statement/[lease_id])"] --> T_BTN["Clicks 'Report Maintenance'"]
  T_BTN --> T_MODAL["Intake Modal: Category, Description, Urgency, Access Window"]
  T_MODAL --> SA_ACTION["Server Action: submitTenantMaintenanceTicket(token, leaseId, payload)"]
  SA_ACTION --> TOKEN_CHECK{"Capability Token & Allowlist Check + Sliding Rate Limit"}
  TOKEN_CHECK -->|"Invalid Token / Denied / Exceeded"| RATE_ERR["Reject Invalid Request or Return Friendly Notice"]
  TOKEN_CHECK -->|"Permitted"| WO_GEN["Targeted JSONB Lookup + Generate Ref: WO-XXXX (costZAR: 0, status: Open)"]
  WO_GEN --> DB_WRITE["Supabase properties.maintenance_history & Bounded In-Memory Store"]
  DB_WRITE --> WA_OUT["Bridge to WhatsApp: Pre-filled with Ticket Ref (Strictly Emoji-Free)"]

  LL_DASH["Landlord Visits /rentals Dashboard"] --> LL_MODAL["Opens MaintenanceModal.tsx"]
  LL_MODAL --> AUTO_CHECK["Auto-triggers checkCloudAndTenantTickets()"]
  AUTO_CHECK --> GET_TICKETS["getTenantReportedMaintenance(landlord JWT or capability token) + hydrateNow()"]
  GET_TICKETS --> MERGE_STORE["Zustand store: addMaintenanceLog with 'Tenant Reported' Badge"]

  MERGE_STORE --> DISPATCH["1-Click Contractor WhatsApp Dispatch (Local Suppliers Directory)"]
  DISPATCH --> ADVANCE["Advance Status: Open -> In Progress"]
  ADVANCE --> RESOLVE_CLICK["Click 'Mark Resolved'"]
  RESOLVE_CLICK --> RESOLVE_STRIP["Inline Input: Final Invoice Amount (R) & Invoice #"]
  RESOLVE_STRIP --> CONFIRM["Confirm: status = 'Resolved' & costZAR = Final Incurred Cost"]
```

**Work Order Domain Invariants:**
1. **Zero Cash-Flow Deduction on Open Tickets:** Open or in-progress tickets start with `costZAR: 0` (or estimated quotes) and do not reduce realized cash flow or net operating income until transitioned to `Resolved`.
2. **Capability-Token & Dual-Auth Server Ingestion:** Public tenants submit tickets through [`submitTenantMaintenanceTicket.ts`](./src/app/actions/submitTenantMaintenanceTicket.ts), which validates the lease's capability `token` (allowing `leaseId` fallback strictly for un-tokenized demo leases), queries via targeted JSONB containment (no full-table scan or `INITIAL_RENTALS` mutation), validates category/urgency allowlists, and persists via Supabase `service_role`. Reads via `getTenantReportedMaintenance` are strictly gated behind dual authorization: either an authenticated landlord Supabase session/JWT scoped to `.eq('user_id', user.id)` or a valid lease capability token.
3. **Interactive Final Resolution Flow:** Clicking **"Mark Resolved"** in [`MaintenanceModal.tsx`](./src/components/rentals/modals/MaintenanceModal.tsx) presents the landlord with a dedicated final invoice input strip, capturing the true contractor cost before closing.

---

### 3.7 Property Manager Delegation, Scoped RPC Boundary & Commission Billing (Flow 7)

Illustrates the multi-owner delegation, portfolio grouping, scoped write RPC boundary, applicant approval handoff, and SARS commission invoicing lifecycle.

```mermaid
flowchart TD
  OWNER["Owner (/rentals: Single or Bulk Group Delegate)"] -->|"propertyIds[], terms"| BULK["bulkCreatePropertyMandates (Dual Unique-Index Skip + 1 Consolidated POPIA-Safe Resend Email)"]
  BULK --> DB_MANDATES["public.property_mandates (active_email & agency_trust unique indexes)"]
  BULK -->|"Invite Link"| MGR_INV["Manager (/invite/[token] -> get_public_mandate_invite_preview)"]
  MGR_INV -->|"Accept Mandate"| MGR_STORE["useManagedRentalsStore (Isolated, Non-Persisted Workspace)"]
  MGR_STORE -->|"User JWT"| RPC_WRITE["Scoped SECURITY DEFINER RPC Writes (Maintenance / Meters / Payments / Applicants / Commission Invoices)"]
  RPC_WRITE --> GUARD["_assert_active_mandate(property_id, allowed_levels)"]
  GUARD --> ACTIVITY["public.mandate_activity_and_notifications (audit / owner_alert / commission_invoice)"]
  ACTIVITY --> INBOX["Owner Manager Activity Drawer (Approve / Mark Paid / Place Tenant)"]
```

**Database Schema & Dual Partial Unique Indexes:**
- `public.property_mandates`: Stores `owner_user_id`, `property_id` (composite FK to `public.properties(user_id, id)`), `manager_user_id`, lowercased `manager_email`, `access_level` (`'ops_manager' | 'full_agent'`), `status` (`'pending' | 'active' | 'expired' | 'revoked'`), `collection_model` (`'owner_direct' | 'agency_trust'`), `commission_basis`, `commission_percent`, `fixed_monthly_fee_zar`, `vat_applicable`, `starts_at`, `expires_at`, and unique `invite_token`. Enforces **two** partial unique indexes:
  - `idx_property_mandates_unique_active_email`: `(owner_user_id, property_id, lower(manager_email)) WHERE status IN ('pending', 'active')`
  - `idx_property_mandates_unique_agency_trust`: `(owner_user_id, property_id) WHERE status IN ('pending', 'active') AND collection_model = 'agency_trust'`
- `public.mandate_activity_and_notifications`: Unified feed storing `kind` (`'audit' | 'owner_alert' | 'commission_invoice'`), `category`, `title`, `body`, `payload jsonb`, and `status` (`'open' | 'acknowledged' | 'resolved'`, with commission invoice lifecycle states).
- `public.properties.portfolio_group`: Optional nullable `text` column ([`20261224_portfolio_groups.sql`](./supabase/migrations/20261224_portfolio_groups.sql)) omitted from `get_public_tenant_statement`.

**JWT-Authenticated `SECURITY DEFINER` RPC Security Boundary (Zero Direct `SELECT`/`UPDATE` RLS on `public.properties` for Managers):**

| Postgres RPC (`SET search_path = public, pg_temp`) | Purpose & POPIA Allow-List Guarantee | Server Action Wrapper |
| :--- | :--- | :--- |
| `_assert_active_mandate(text, text[])` | Internal guard verifying `auth.uid()` holds an active, unexpired mandate with required `access_level` (`42501` otherwise). | Called internally by scoped RPCs |
| `get_managed_properties()` | Returns strictly allow-listed operational fields (redacting bond, equity, purchase price, and tax) plus `full_agent`-only opex/commission fields and resolved `statementIssuerProfile`. | `fetchManagedProperties` (`propertyMandates.ts`) |
| `get_incoming_mandates_with_property()` | Returns caller's incoming mandates joined with **only** `property_title` and `property_city` (no address, tenants, or financials). | `listIncomingMandates` (`propertyMandates.ts`) |
| `get_public_mandate_invite_preview(text)` | Public pre-login preview returning owner entity, title, city, mandate terms, and masked email hint for `/invite/[token]`. | `/invite/[token]` SSR loader |
| `respond_to_property_mandate(...)` | Validates invited email match and binds `manager_user_id` on `accept` / marks `declined` or `revoked`. | `respondToMandateInvite` (`propertyMandates.ts`) |
| `manager_add_maintenance_log(text, jsonb)` | Appends validated maintenance ticket with server-stamped manager metadata (`ops_manager`, `full_agent`). | `managerLogMaintenance` (`managedPropertyWrites.ts`) |
| `manager_add_meter_reading(text, jsonb)` | Appends validated meter reading with server-stamped manager metadata (`ops_manager`, `full_agent`). | `managerLogMeterReading` (`managedPropertyWrites.ts`) |
| `manager_record_tenant_payment(text, jsonb)` | Records rent payment strictly for `full_agent` mandates; logs audit entry. | `managerRecordPayment` (`managedPropertyWrites.ts`) |
| `manager_create_owner_escalation(...)` | Inserts `owner_alert` escalation for owner review. | `createOwnerEscalation` (`managedPropertyWrites.ts`) |
| `manager_upsert_applicant(text, jsonb, boolean)` | Upserts lead into `properties.applicants`, stamps `loggedByManager`, rejects `'Placed'` input & locks already-`'Placed'` records (`SQLSTATE 22023`), and prevents duplicate `applicant_approval` alerts. | `managerUpsertApplicant` (`managedPropertyWrites.ts`) |
| `manager_create_commission_invoice(...)` | Issues `commission_invoice` row with immutable issuer snapshot, 15% VAT math, pass-through utility stripping & split-month allocation parity (`20261230_commission_rent_allocations_parity.sql`), and trust/owner-direct settlement metadata (`full_agent` only). | `createCommissionInvoice` (`commissionInvoices.ts`) |
| `owner_update_commission_invoice_status(...)` | Owner-only transition (`approved` / `paid` with EFT reference). | `updateCommissionInvoiceStatus` (`commissionInvoices.ts`) |

All manager RPCs revoke execute permissions from `PUBLIC` and `anon`, grant strictly to `authenticated`, and require Server Actions to propagate the caller's own Supabase JWT rather than relying on `SUPABASE_SERVICE_ROLE_KEY`.

---

### 3.8 SA Auctions Directory & Google Sheets Sync Pipeline (Flow 8)

Illustrates the weekly South African Government Gazette (GPW Legal B) auction feed syncing from Google Sheets into Supabase, enforcing a signed-in value-add gate while preserving 100% open zero-gate access across all other modules.

```mermaid
flowchart TD
  SHEET["Google Sheet: Moremela SA Auctions Master Feed (Auction_Listings tab)"] --> MAPPER["auctionListingMapper.ts & scripts/syncAuctionsFromSheet.mjs"]
  MAPPER -->|"Verified / Published upsert on dedupe_key"| DB[("Supabase: public.auction_listings")]
  MAPPER -->|"Cancelled / Expired / New status updates on existing rows"| DB
  MAPPER -->|"SAST past-date auto-expire (Africa/Johannesburg)"| DB
  DB -->|"RPC: get_upcoming_auction_count() (anon + authenticated)"| GATE["/auctions Signed-Out Preview (Live Count + Redacted Cards)"]
  GATE -->|"/settings?action=unlock_auctions&returnTo=auctions"| AUTH["Email/Password or Google OAuth (Auto-Redirect)"]
  AUTH -->|"RLS SELECT Verified/Published"| DIR["/auctions Live Directory (Cards | Ledger Toggle)"]
  DB -->|"authenticated only"| DIR
  DIR -->|"Analyze (EMPTY_ANALYZER_DRAFT reset + Rule 68 guard)"| ANALYZER["/analyzer"]
  DIR -->|"Save (deduplicated Screening Opportunity)"| STORE["usePortfolioStore"]
```

**Auctions Architectural Guarantees:**
1. **Least-Privilege Access ([`20261229_auction_listings.sql`](./supabase/migrations/20261229_auction_listings.sql)):** `public.auction_listings` enables RLS with `REVOKE ALL` from `PUBLIC, anon, authenticated` and grants `SELECT` strictly to `authenticated` (`sync_status IN ('Verified', 'Published')`). Anonymous visitors see only the integer count via `public.get_upcoming_auction_count()` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`).
2. **Sync Lifecycle ([`scripts/syncAuctionsFromSheet.mjs`](./scripts/syncAuctionsFromSheet.mjs) & [`auctionListingMapper.ts`](./src/lib/auctions/auctionListingMapper.ts)):** Normalizes South African formatted currency/extent strings (`"R500,000"`, `"1,414"`, blank optional numerics → `null`), upserts `Verified`/`Published` rows on `dedupe_key`, updates existing matching rows on `Cancelled`/`Expired`/`New` transitions without inserting unverified drafts, and expires past `auction_date` rows against `Africa/Johannesburg`.
3. **Zero Stale Draft Leakage & Zero-Price Commission Guard ([`auctionDirectory.ts`](./src/lib/auctions/auctionDirectory.ts)):** `buildAnalyzerDraftFromAuctionListing` overlays auction fields onto a full `EMPTY_ANALYZER_DRAFT` reset so prior BRRRR/multi-unit/development fields never leak into newly loaded lots, and guards `evalPrice <= 0` so `Undisclosed` / `No Reserve` lots without Est. OMV yield `R 0` commission (never applying the Rule 68 `R 3,450` minimum floor).

---

### 3.9 Dedicated Accountant Workbench, Allow-List RPC Boundary & Query Loop (Flow 9)

Illustrates the 1:1 owner-accountant read-only engagement model, allow-list `SECURITY DEFINER` RPC projection, server-audited exports, and context-anchored query loop.

**Database Schema & RLS (`supabase/migrations/20270102_accountant_workbench.sql`, `supabase/migrations/20270103_fix_accountant_rpc_jsonb_arg_limit.sql`):**
- `public.accountant_engagements`: Stores `owner_user_id`, `accountant_user_id`, lowercased `accountant_email`, optional `firm_label`, `status` (`'pending' | 'active' | 'expired' | 'revoked'`), `allow_exports boolean NOT NULL DEFAULT true`, nullable `expires_at` (`NULL` = ongoing), and unique `invite_token`. Enforces `chk_acct_not_self` and a partial unique index on active/pending `(owner_user_id, lower(accountant_email))`.
- `public.accountant_queries_and_activity`: Unified feed storing `kind` (`'query' | 'export_audit' | 'engagement_audit'`), `entity_scope`, `tax_year`, `category`, `title`, `body`, `payload jsonb`, `status` (`'needs_owner' | 'owner_replied' | 'cleared' | 'logged'`). `SELECT` is granted strictly to `authenticated` (all writes route exclusively through `SECURITY DEFINER` RPCs).
- **Zero Direct Core-Table RLS for Accountants:** No core financial table (`properties`, `flips`, `boq_items`, `developments`, `funding_sources`, `profiles`, `mandate_activity_and_notifications`) grants direct `SELECT` RLS to external accountants.

**JWT-Authenticated `SECURITY DEFINER` RPCs (`SET search_path = public, pg_temp`):**

| Postgres RPC | Purpose & Security Guarantee | Server Action Wrapper |
| :--- | :--- | :--- |
| `get_public_accountant_invite_preview(p_token text)` | Public pre-login preview (`anon`, `authenticated`) returning only owner entity name, firm label, export flag, expiry, and masked email hint (zero financial/property PII). | `/invite/accountant/[token]` SSR loader |
| `respond_to_accountant_engagement(p_engagement_id uuid, p_decision text, p_invite_token text DEFAULT NULL)` | Verifies JWT email match, blocks self/expired/revoked accepts, transitions `pending -> active` or `revoked`, logs `engagement_audit`. | `respondToAccountantEngagement` (`accountantEngagements.ts`) |
| `owner_log_accountant_engagement_audit(p_engagement_id uuid, p_title text, p_body text DEFAULT NULL, p_payload jsonb DEFAULT '{}'::jsonb)` | Owner-only audit logger removing any need for direct `INSERT` grants or `SUPABASE_SERVICE_ROLE_KEY`. | `createAccountantEngagement` / `updateOrRevokeAccountantEngagement` / `resendAccountantInviteEmail` |
| `list_incoming_accountant_engagements()` | Lightweight metadata list (`ownerEntityName`, `ownerTaxEntityType`, `allowExports`, `expiresAt`, `status`, open query counts) for conditional Sidebar display. | `listIncomingAccountantEngagements` (`accountantEngagements.ts`) |
| `get_accountant_client_portfolio(p_engagement_id uuid)` | Verifies `accountant_user_id = auth.uid()`, `status = 'active'`, and unexpired `expires_at`. Returns explicit allow-listed JSONB snapshot (stripping `opportunities`, `ai_settings`, `notes`, `drive_vault`, `applicants[]`, tenant contacts/vetting, `rawText`, and bank account numbers). | `fetchAccountantClientPortfolio` (`accountantEngagements.ts`) |
| `accountant_create_query(...)` | Inserts a context-anchored financial query (`needs_owner`) and resolves `ownerEmail` internally for optional rate-limited Resend dispatch (strictly stripped before returning to client). | `createAccountantQuery` (`accountantEngagements.ts`) |
| `owner_reply_accountant_query(...)` | Owner-only reply transitioning `needs_owner -> owner_replied`. | `replyToAccountantQuery` (`accountantEngagements.ts`) |
| `accountant_clear_query(p_query_id uuid)` | Accountant-only transition closing a query thread to `cleared`. | `clearAccountantQuery` (`accountantEngagements.ts`) |
| `accountant_log_export_event(...)` | Re-verifies `allow_exports = true` server-side before recording `kind = 'export_audit'` prior to client-side file download. | `logAccountantExportEvent` (`accountantEngagements.ts`) |

**PostgreSQL 100-Argument (`FUNC_MAX_ARGS`) `jsonb_build_object` Chunking Rule:** Because PostgreSQL enforces a hard 100-argument cap per function call, any `jsonb_build_object(...)` projection exceeding 30 keys (60 arguments) inside `public.get_accountant_client_portfolio` MUST be split into multiple `jsonb_build_object(...)` blocks joined with `||` (enforced by [`supabase/migrations/20270103_fix_accountant_rpc_jsonb_arg_limit.sql`](./supabase/migrations/20270103_fix_accountant_rpc_jsonb_arg_limit.sql)).

---

## 4. South African Domain Invariants ("Laws of the Codebase")

Any engineer or autonomous AI agent modifying this codebase must adhere strictly to these non-negotiable domain rules:

### 4.1 Currency & Precision Invariants
1. **ZAR Primitives:** All monetary amounts are denominated in South African Rand (ZAR) as floating-point `number` primitives. No multi-currency abstractions exist.
2. **Defensive Denominators:** Yield and ROI calculations must never divide by zero. All calculations must guard against zero or undefined values:
   ```typescript
   // CANONICAL PATTERN:
   const grossYield = marketValueZAR > 0 ? (annualRentZAR / marketValueZAR) * 100 : 0;
   ```
3. **Integer Cent Rounding:** Final ledger exports and tax figures must be rounded to whole integers or standard currency decimals via [`src/lib/formatters.ts`](./src/lib/formatters.ts).

### 4.2 Multi-Let Canonical Structure
1. **The `leases[]` Array is Mandatory:** Every `RentalProperty` stores tenants inside `leases: Lease[]`.
2. **No Flat Tenant Fields:** Single-let properties are modeled as `leases.length === 1`. Never introduce `tenantName`, `monthlyRent`, or `leaseEndDate` directly onto the root `RentalProperty` interface.
3. **Multi-Unit Vacancy Isolation:** When calculating rental gross inflows, inactive or vacant units must be excluded:
   ```typescript
   // CANONICAL PATTERN:
   const activeGross = r.leases
     ?.filter((l) => l.status !== 'Vacant')
     .reduce((sum, l) => sum + (l.monthlyRentZAR || 0), 0) || 0;
   ```

### 4.3 Utility Regimes & Dispute Mechanics
1. **Regime Types:** Properties operate under one of three regimes: `'postpaid' | 'prepaid_submeter' | 'hybrid'`.
2. **Prepaid Sub-Metering NOI Deductions:** Prepaid sub-meter vending fees (typically 8–15%) deduct from monthly NOI as an operational fee, but do **not** affect base lease rent.
3. **Dispute State Isolation:** Disputed municipal readings (`MeterDisputeStatus !== 'None'`) freeze collection escalation on that meter while preserving normal monthly base rent collection from tenants.

### 4.4 BRRRR Equity Extraction Invariants
An automated Equity Extraction Alert is triggered if and only if two simultaneous criteria are met:
1. **Stabilization Seasoning:** Property holding duration since purchase is `>= 6 months`.
2. **LTV Threshold:** Current Loan-to-Value is strictly less than 70% (`ltv < 0.70`).
3. **Extraction Limit:** Refinance capacity is calculated strictly up to 80% of current market valuation minus outstanding bond liabilities:
   ```typescript
   // CANONICAL PATTERN:
   const extractableEquityZAR = Math.max(0, (marketValueZAR * 0.80) - outstandingBondBalanceZAR);
   ```

### 4.5 South African Statutory & Tax Standards
1. **Progressive SARS Transfer Duty:** Calculations must strictly evaluate 2025/2026 National Budget SARS tax bands (`src/lib/calculations/sarsTax.ts`):
   - R0 to R1,210,000: 0%
   - R1,210,001 to R1,663,800: 3% of value above R1,210,000
   - R1,663,801 to R2,329,300: R13,614 + 6% of value above R1,663,800
   - R2,329,301 to R2,994,800: R53,544 + 8% of value above R2,329,300
   - R2,994,801 to R13,310,000: R106,784 + 11% of value above R2,994,800
   - R13,310,001 and above: R1,241,456 + 13% of value above R13,310,000
2. **Section 118(1) Clearance Debt Isolation:** In distressed auction underwriting, Section 118 municipal arrears (historical 2-year council debt) must be isolated into `sec118ArrearsZAR` and treated as an acquisition cost reducing the maximum allowable bid.
3. **Section 13sex Tax Shield:** Allows a 5% annual depreciation allowance on the cost base of new and unused residential units acquired by a taxpayer owning at least 5 residential units in South Africa used solely for trade.
4. **VAT Treatment:**
   - Residential tenant rent is an **exempt supply** under Section 12(a) of the South African VAT Act (no VAT charged on rent).
   - Commercial managing agent commission and cellular mast leases attract standard **15% VAT**.
5. **RHA Section 5 Statutory Deduction Gate (Act 50 of 1999):** Under Section 5(3)(e)–(g) of the South African Rental Housing Act, `isRhaCompliantForDeductions` requires both `ingoingDate` and `ingoingTenantAgreed === true`. If either is false or missing, the landlord is statutorily presumed to have accepted the dwelling in good order and is legally barred from claiming damages or deducting contractor repair costs from the tenant's security deposit upon vacation.
6. **NCA Section 125 90-Day Early Settlement Penalty:** Under Section 125 of the National Credit Act (Act 34 of 2005), credit providers are entitled to charge up to 90 days of interest when a consumer settles a credit facility without providing 90 calendar days' written notice. In geared property disposals where notice was not given, this penalty is modeled as `3 * monthlyBondPaymentZAR` or `Math.round(bondBalance * (interestRate / 100) * (90 / 365))`, or overridden by an explicit bank settlement quote.
7. **LSSA Conveyancing Bond Cancellation Tariff:** Conveyancer bond cancellation legal fees default to `R5,200` incl. 15% VAT, reflecting the Legal Practice Council / Law Society of South Africa (LSSA) recommended base cancellation tariff, Deeds Office cancellation levy, and bank cancellation instruction fee.
8. **Development VAT Registration & Section 13sex Tax Shield Invariants:**
   - **VAT Treatment:** When `isVatRegisteredDeveloper === true`, 15% output VAT is stripped from gross sales prices (`gdv / 1.15`), and claimable input VAT on professional fees and hard construction costs is modeled against tax liabilities (`(totalSoftCosts + activeHardBuildCost) * (0.15 / 1.15)`). When not registered, full gross build outlays form part of TDC with zero input claims.
   - **Closed-Form Debt Wipeout Breakeven:**
     $$\text{unitsRequired} = \left\lceil \frac{\max(0, \text{drawn} - \text{repaid})}{\text{avgUnitPrice}} \right\rceil$$
   - **Hybrid Split-Exit Free-Carry & Section 13sex:** Net proceeds from sold units extinguish 100% of the senior development loan first. Any remaining units retained for rental receive zero carrying debt ("free-carry") and automatically qualify for SARS Section 13sex 55% tax deductions (5% annually over 20 years) if holding $\ge 5$ new residential units.

9. **Development Asset & Liability Parity Invariant ([`portfolioSummarySelector.ts`](./src/lib/store/selectors/portfolioSummarySelector.ts)):**
   - **Asset Valuation Parity:** When computing the active portfolio asset value contribution of developments (`developmentsValueZAR`), sum `listPriceVatInclZAR` strictly for units still owned by the developer (`unit.status !== 'Sold & Transferred'` and `!unit.graduatedRentalId`). Units sold or already graduated into `/rentals` must NEVER be included to prevent balance-sheet double-counting.
   - **Senior Debt Liability Parity:** Drawn senior development facilities (`totalDevelopmentDebtLiability = developments.reduce((sum, dev) => sum + Math.max(0, (dev.developmentFacilityDrawnZAR || 0) - (dev.developmentFacilityRepaidZAR || 0)), 0)`) must be strictly included in `totalLiabilities`. Consequently, net equity ($\text{GAV} - \text{totalLiabilities}$) and portfolio gearing ($\text{LTV} = \frac{\text{totalLiabilities}}{\text{totalGrossAssetValue}} \times 100$) accurately incorporate senior development facilities without distortion.

10. **Statutory Sheriff Commission (High Court Rule 68(5)(c)(xiv) & Magistrates' Court Annexure 2 Table C Item 2(d)(xvi)):**
    - Sliding scale on purchase price: `6%` on the first `R100,000`, `3.5%` on `R100,001–R400,000`, and `1.5%` on the balance above `R400,000`.
    - Minimum base commission: `R3,000` ex VAT (`R3,450` incl. 15% VAT); maximum cap: `R40,000` ex VAT (`R46,000` incl. 15% VAT, reached at `R1,966,666.67`).
    - Zero-price guard: When `evalPrice <= 0` (`Undisclosed` or `No Reserve` lot without Est. OMV), `calculateSheriffCommissionZAR`, `computeListingCommissionPreviewZAR`, and `buildAnalyzerDraftFromAuctionListing` strictly return `R0` (never the `R3,450` minimum floor).

### 4.6 Architectural & AI Coding Agent Guardrails
1. **Zero Inline Math in JSX:** Never embed mathematical calculations or business rules inside component render blocks. Delegate strictly to [`src/lib/calculations/`](./src/lib/calculations/).
2. **Playwright E2E Stability:** Never delete or alter `data-testid` attributes on interactive inputs, tables, or buttons.
3. **Security, Rate Limiting & POPIA Hygiene:** Never transmit or store raw BYOK API keys (OpenAI, Anthropic, Gemini) in remote Supabase tables — cloud migration mappers must explicitly strip API keys (`apiKey: ''`), and Gemini requests in [`pdfParser.ts`](src/lib/utilities/pdfParser.ts) must pass keys exclusively via the `x-goog-api-key` header (never `?key=` URL query strings). External links rendered from user/tenant data or embedded in emails must pass through [`sanitizeSafeHttpUrl`](src/lib/utils/urlSanitizer.ts) (`http:`/`https:` protocols only). Email Server Actions enforce persistent cross-lambda sliding-window rate limiting via Postgres (`public.rate_limit_events` + `public.consume_rate_limit` in [`20261231_persistent_rate_limits.sql`](supabase/migrations/20261231_persistent_rate_limits.sql)). Analytics telemetry in [`posthogClient.ts`](src/lib/analytics/posthogClient.ts) tracks 5 POPIA-safe POC metric groups and redacts `SENSITIVE_PROPERTY_KEYS` plus substring patterns matching prices, rents, emails, phones, addresses, names, tokens, and secrets.
4. **Acyclic Synchronization:** Never import state slices into other state slices. Use `taskSync.ts` for all inter-domain task workflows.
5. **Strict Zero-Override Nullish Guard (`??` / `!== undefined && !== null`):** Numeric and boolean fields where explicit `0` or `false` is valid (`bondCancellationFeeZAR`, `earlyTerminationPenaltyZAR`, `repairDeductionZAR`, `bondInterestRatePercent`, `fundingRequiredZAR`, `promisedReturnRatePercent`, `returnRatePercent`, `monthlyHoldingCostZAR`, `capitalRaisedZAR`, `drawnAmountZAR`, `actualCostZAR`, `knownArrearsZAR`, `isVatInclusiveDeveloperSale`) must NEVER use truthy `||` fallbacks. A user-entered `0` (e.g., a negotiated bank fee waiver, a `0%` DFI grant, a self-funded deal, a 100%-sponsored BOQ item, or a zero-deduction repair) is a valid, intentional value that `||` would silently overwrite:
   ```typescript
   // CANONICAL PATTERN:
   const bondCancellationFeeZAR = !hasBond
     ? 0
     : (flip.bondCancellationFeeZAR !== undefined && flip.bondCancellationFeeZAR !== null
         ? flip.bondCancellationFeeZAR
         : defaultBondCancellationFeeZAR);
   ```
6. **Closed-Form MAO Penalty Synchronization:** When `earlyTerminationNoticeGiven === false` on a geared flip (`bondLtvPercent > 0`), `calculateFlipMao` incorporates the bid-dependent early settlement penalty into the closed-form algebraic denominator:
   $$k_{\text{penalty}} = \left(\frac{\text{LTV}}{100}\right) \times \left(\frac{\text{Rate}}{100}\right) \times \left(\frac{90}{365}\right)$$
   $$\text{MAO} = \frac{\text{Net Allowable Outlay}}{1 + \text{acqRate} + k_{\text{eviction}} + k_{\text{penalty}}}$$
   This guarantees exact $O(1)$ evaluation without circular numerical loops or iterative convergence drift.
7. **Strict ASCII / Emoji-Free WhatsApp Formatting:** All `whatsappFormatter.ts` templates (including `formatInspectionForWhatsApp`, syndicate pitch copy, and payment receipts) must remain strictly free of Unicode emojis, utilizing clean ASCII brackets (e.g. `[Good]`, `[Defective]`, `[Tenant Agreed]`), bullets (`•`), and standard typography to ensure complete test compliance with `whatsappFormatter.test.ts` and cross-platform compatibility across all mobile SMS/WhatsApp gateways.
8. **Realized Cash Flow & Maintenance Incurred Cost Guard:** Open or in-progress work orders (`status !== 'Resolved'`) carry `costZAR: 0` or estimated contractor quotes and must NEVER be deducted from realized cash flow or net operating income. Only work orders marked `status: 'Resolved'` with a verified final invoice amount represent incurred deductible expenses.
9. **GTM Stealth, Crawler Privacy & OpenGraph Invariants:**
   - **Two-Layer Crawler & POPIA Guardrail:** Private GTM drafts (`/about`) and tokenized external routes (`/statement/[lease_id]`, `/deal-room/[token]`, `/invite/[token]`) must enforce route-level `robots: { index: false, follow: false }` alongside global `robots.ts` (`allow: ['/', '/analyzer', '/auctions', '/privacy', '/get-started']`, `disallow: ['/dashboard', '/settings', '/funding', '/tasks', '/statement/', '/deal-room/', '/invite/', '/about']`) and `sitemap.ts`, plus navigation feature flags (e.g., `SHOW_ABOUT_PAGE_IN_NAV = false` in `Sidebar.tsx`).
   - **WhatsApp OpenGraph & JSON-LD Invariant ([`src/app/layout.tsx`](./src/app/layout.tsx)):** Because WhatsApp ignores `.svg` files in `og:image`, `openGraph.images` and `twitter.images` must reference a raster PNG (`/apple-icon.png`), resolved via `metadataBase: new URL('https://www.moremelaproperties.co.za')`, and `RootLayout` emits the `SoftwareApplication` JSON-LD schema for `Moremela Properties (Pty) Ltd` (`2026/838397/07`).
   - **Standalone Route Isolation & Hook-Order Safety:** Standalone routes that bypass app Chrome must be guarded in a thin `Sidebar` wrapper (rendering `SidebarContent` cleanly so hooks run unconditionally across `/` -> `/dashboard` navigation), paired with the 3-tier [`ClientOnly.tsx`](src/components/ClientOnly.tsx) boundary (standalone `/statement` and `/deal-room` with zero landlord hydration; public `/`, `/about`, `/privacy` immediate SSR with `<AuthHydrator />` + `<HashScroller />` preserved; workspace routes client-gated):
   ```typescript
   export function Sidebar() {
     const pathname = usePathname();
     if (
       pathname === '/' ||
       pathname.startsWith('/welcome') ||
       pathname.startsWith('/statement') ||
       pathname.startsWith('/privacy') ||
       pathname.startsWith('/about') ||
       pathname.startsWith('/deal-room')
     ) {
       return null;
     }
     return <SidebarContent />;
   }
   ```
10. **Development Cross-Module Bridge Invariants:**
    - Selling a development unit via `sellDevelopmentUnit` must apply net proceeds to `developmentFacilityRepaidZAR` first before crediting surplus cash to `liquidCapitalReserve`. If linked to a `FundingSource`, the corresponding funding record's `drawnAmountZAR` is paid down synchronously.
    - Graduating retained units via `graduateRetainedUnitsToRental` must scaffold multi-unit `RentalProperty` records with `leases[]` pre-populated, carrying over unextinguished debt, and setting `section13SexEligible: true` if $\ge 5$ units are retained.
    - Statutory approval target dates on `approvals` must sync to `tasks` using pure `syncDevelopmentApprovalTasks` in `taskSync.ts`, creating 14-day advance notice tasks with duplicate prevention.
11. **Multi-Tenant Composite Primary Key & View Security Invariant ([`20261121_composite_primary_keys.sql`](supabase/migrations/20261121_composite_primary_keys.sql), [`20261121_schema_parity_v2.sql`](supabase/migrations/20261121_schema_parity_v2.sql)):**
    - Every user-owned synced portfolio table in Supabase (`properties`, `flips`, `boq_items`, `funding_sources`, `opportunities`, `tasks`, `suppliers`, and `developments`) MUST enforce a composite `PRIMARY KEY (user_id, id)` (alongside composite foreign keys such as `boq_items_flip_id_fkey (user_id, flip_id)`) so multi-tenant syncs of seeded demo IDs never collide across users.
    - All Supabase cloud upserts in [`migrateToCloud.ts`](src/lib/db/migrateToCloud.ts) MUST target `.upsert(..., { onConflict: 'user_id,id' })`.
    - Public PostgreSQL views (`investor_profiles`, `schema_columns_inspection`) MUST be declared `WITH (security_invoker = true)`, and internal schema inspection helpers (`schema_columns_inspection`, `get_schema_columns(text)`) MUST have `PUBLIC` and `anon` grants revoked.
12. **Math-Locked Proposal Copy Editing & Print Hygiene ([`EditableProposalBlocks.tsx`](./src/components/proposal/EditableProposalBlocks.tsx), [`proposalCopy.ts`](./src/lib/proposalCopy.ts)):**
    - `ProposalCopyOverrides` (`executiveSummary`, `dealThesisQuote`, `sponsorMandate`, `strategyIntro`, `customStrengths`, `customMitigants`, `customConditionsNote`) is strictly limited to narrative copy. KPI cards, Rent Roll figures, Capital Requirements tables, Return Structure waterfalls, sensitivity matrices, and DSCR schedules must remain strictly formula-driven and read-only.
    - All inline editing chrome (`Edit Copy` → `Done Editing` / `Save Copy` toggle, dashed highlight borders, per-field `↺ Reset` buttons, and the customization banner) MUST carry `no-print print:hidden` so `@media print` A4 tear-sheets stay spotless.
    - Private pitch overrides MUST be scrubbed on deal deletion (`omitDealOverride`), cloned on opportunity promotions (`cloneDealOverride`), and purged on `resetToDemoData()` (`SIGNED_OUT`) / `clearAllData()`.
13. **4-Tone Semantic Colour Discipline & Zero Fake Status Indicators (`src/components/__tests__/noFakeStatusDots.test.ts`):**
    - UI badges, navigation pills, and section headers follow the 4-tone semantic colour discipline paired with Plus Jakarta Sans display headings.
    - Decorative status dots, `animate-ping`, `animate-pulse`, and colored neon glow shadows are strictly banned across non-test `src/` files and guarded automatically by `noFakeStatusDots.test.ts`.
14. **Demo Seed & `DEMO_*_IDS` Lockstep Invariant ([`initialData.ts`](./src/lib/store/initialData.ts), [`mergePortfolioState.ts`](./src/lib/db/mergePortfolioState.ts), [`initialDataIntegrity.test.ts`](./src/lib/store/__tests__/initialDataIntegrity.test.ts)):**
    - Every demo record ID (and nested Flip BOQ ID) in `initialData.ts` MUST be registered in its corresponding `DEMO_*_IDS` Set in `mergePortfolioState.ts` and validated by `initialDataIntegrity.test.ts` so `isStockDemoState()` returns `true` cleanly on stock resets and Supabase cloud merges never inject stock demo items into returning user portfolios. (Note: `FlipProject.commentsLedger` currently persists in client `localStorage` only; Supabase `comments_ledger` column is scoped to `developments`.)
15. **Zero Native Browser Dialogs Invariant ([`ConfirmActionModal.tsx`](./src/components/common/ConfirmActionModal.tsx), [`p2NativeDialogsElimination.test.tsx`](./src/lib/__tests__/p2NativeDialogsElimination.test.tsx)):**
    - All destructive confirmations and validation/error notices across workspace and navigation components MUST use `<ConfirmActionModal />` and inline `role="alert"` banners — zero native `window.alert()` or `window.confirm()` calls.
16. **Static AST Zero-Math & Zero-Emoji Gate ([`scripts/auditZeroMathAndEmojis.mjs`](./scripts/auditZeroMathAndEmojis.mjs)):**
    - Powered by the TypeScript 7.1 modular AST API (`typescript/sync`), audits Development and SA Auctions JSX files for zero inline arithmetic operators inside JSX expressions and zero raw Unicode emojis/dingbats across audited components and domain helpers.
17. **SSOT Calculation Delegation:**
    - Secondary surfaces ([`/proposal`](./src/app/proposal/page.tsx), [`whatsappFormatter.ts`](./src/lib/whatsappFormatter.ts), [`/dashboard`](./src/app/dashboard/page.tsx), [`PipelineDealCard.tsx`](./src/components/analyzer/PipelineDealCard.tsx), [`excelExport.ts`](./src/lib/export/excelExport.ts), [`csvExport.ts`](./src/lib/export/csvExport.ts), [`ManagedRentalSummaryKpis.tsx`](./src/components/rentals/ManagedRentalSummaryKpis.tsx), and [`RentalPaymentsTab.tsx`](./src/components/rentals/RentalPaymentsTab.tsx)) must delegate to canonical engines (`calculateRentalCashflow`, `generateRentalLongTermProjection`, `calculateFlipFinancials`, `computeOpportunityDealLiveMetrics`, `getEffectiveBoqItemCostZAR`, `calculatePropertyArrears`) rather than hand-rolling parallel formulas.
    - Saved-deal `Edit in Calculator` loads in [`src/app/analyzer/page.tsx`](./src/app/analyzer/page.tsx) must use the same defaults as `computeOpportunityDealLiveMetrics` / `calculateDealDscr` (`vacancyRatePercent ?? 5.0`, `monthlyMaintenanceReserveZAR ?? 0`, `monthlyPrepaidVendingFeeZAR ?? 0`, `monthlyCommunalServicesZAR ?? 0`).
18. **Funding Balances & Cross-Module Graduation Accounting:**
    - [`computeFundingFacilityBalances`](./src/lib/calculations/fundingBalances.ts) checks explicit `drawnAmountZAR` first (preserving manual drawdown updates on tranched lines), falling back to the sum of disbursed `tranches`, then `capitalAmountZAR`; `Settled`/`Repaid` lines carry `R 0` drawn and `R 0` undrawn capacity; `'Bank Bond'` and `'Phased Own-Cash (Brick-by-Brick)'` are excluded from external interest (`isInterestBearingExternalDebt: false`).
    - Cross-module link matching uses [`entityLinks.ts`](./src/lib/calculations/entityLinks.ts) (`isFundingLinkedToFlip`, `isFundingLinkedToDevelopment`, `isUnallocatedLiquidityFacility`). `updateFunding`, `deleteOpportunity`, and `deleteRental` maintain bidirectional back-links (`flips[].linkedFundingIds`, `developments[].linkedFundingSourceId`, `flips[].graduatedUnitsCount`, `funding[].linkedDealId`) and keep `drawnAmountZAR` synced on tranche/status/principal updates.
    - Partial/hybrid graduations pro-rate remaining multi-unit flip valuations, subtract prior graduated rental bonds (offsetting active graduated bonds at most once per development in [`portfolioSummarySelector.ts`](./src/lib/store/selectors/portfolioSummarySelector.ts)), transition the linked senior facility to `'Bank Bond'` when the final for-sale unit settles after partial graduation, guard against `Standby`/`Phased Own-Cash` wiping or overwriting senior development debt, and never resurrect settled development debt when graduated rentals are sold or paid off.

### 4.7 Context-Aware Progressive Disclosure & Statutory Zoning Rights Invariants
1. **Sectional Title Land-Use Bulk Exclusion (Act 95 of 1986 & STSMA 8 of 2011):** Individual Sectional Title units (apartments, flats, and sectional scheme units) own an undivided share in common property governed by the body corporate, and do NOT possess independent unilateral title to the underlying cadastral erf. An individual sectional buyer cannot rezone, increase municipal Floor Area Ratio (FAR), expand building footprint coverage, or build independent backyard cottages. Consequently:
   - **In `/analyzer` ([`page.tsx`](./src/app/analyzer/page.tsx)):** When `strategy !== 'Development' && propertyType === 'Sectional Title Apartment'`, the `MUNICIPAL ZONING RIGHTS & BULK ENVELOPE` sub-panel (`ZoningEnvelopeSubPanel.tsx`) must be **completely hidden** from DOM rendering to prevent polluting cosmetic apartment flips with inapplicable land-use controls.
   - **In `/flips` ([`FlipProjectModal.tsx`](./src/components/flips/modals/FlipProjectModal.tsx)):** When `propertyType === 'Sectional Title Apartment'`, the municipal zoning and consent rights configuration section must be strictly hidden from the modal form. Upon submission, `zoningProfile` must be scrubbed (`zoningProfile: undefined`) to prevent stale zoning payloads from persisting to storage.
2. **Progressive Disclosure on Flips vs. Multi-Unit & Build-to-Rent:**
   - **In `/analyzer`:** For standard freehold single-unit flips (`strategy === 'Flip' && propertyType !== 'Sectional Title Apartment'`), `ZoningEnvelopeSubPanel` defaults to collapsed unless `numberOfUnits > 1` or `zoningProfile?.requiresRezoning === true`. Users can expand the full bulk envelope with a single click. For `Development` strategy or multi-unit schemes, it defaults to expanded.
   - **In `/flips` Modal:** The collapsible `"Municipal Zoning & Multi-Let Consent Rights (Optional)"` section renders with the 4 South African statutory presets (`Residential 1 (As-of-Right)`, `Residential 3 (Townhouses)`, `Residential 4 (High-Density)`, `Township Infill (High-Density)`) and consent use checkboxes (`2nd Dwelling / Cottage`, `Backyard Micro-Units`, `Student Commune`) ONLY when `projectStrategy === 'build_to_rent'` OR `(numberOfUnits > 1 && propertyType !== 'Sectional Title Apartment')`.
3. **Flip Project Header Zoning Badge Invariant ([`FlipProjectHeader.tsx`](./src/components/flips/FlipProjectHeader.tsx)):**
   - The compact zoning badge pill (e.g. `Residential 1 (As-of-Right)`) must render next to the `m²` pill if and only if `flip.zoningProfile` is defined AND `(flip.projectStrategy === 'build_to_rent' || (flip.numberOfUnits ?? 1) > 1 || flip.propertyType !== 'Sectional Title Apartment')`.
   - The badge must include contextual hover tooltips displaying statutory FAR, ground coverage %, max storeys, and active municipal consent uses.
4. **Authoritative Sub-Panel Expansion Synchronization:**
   - Sub-panels accepting a `defaultOpen` prop driven by parent view state (such as `ZoningEnvelopeSubPanel`) must synchronize local expansion state via `useEffect([defaultOpen])`:
     ```typescript
     // CANONICAL SYNCHRONIZATION PATTERN:
     const [isOpen, setIsOpen] = useState(defaultOpen);
     useEffect(() => {
       setIsOpen(defaultOpen);
     }, [defaultOpen]);
     ```
   - This ensures immediate auto-collapse when switching property types or strategies without requiring unmounting or page reloads.

### 4.8 Property Manager Delegation, Groups & Billing Invariants
1. **Strict Managed Store Isolation:** [`useManagedRentalsStore.ts`](./src/lib/store/useManagedRentalsStore.ts) is strictly in-memory (never persisted to `localStorage` or synced via `useAutoCloudSync`). Managed views must **never** read or mutate `usePortfolioStore` so client tenant PII and owner wealth data remain hermetically isolated.
2. **Owner-Only Execution Gates:** `Place Tenant`, `Assign as Replacement`, `Send Approval` WhatsApp templates, and hard applicant `Delete` actions are strictly owner-only. `public.manager_upsert_applicant` rejects `'Placed'` status input and raises `SQLSTATE 22023` if a manager attempts to modify an applicant whose stored status is already `'Placed'`. Managed vetting edits buffer locally and persist only via explicit **Save Vetting** / **Apply Recommended Deposit** / **Submit for Owner Approval** clicks (preventing per-keystroke RPC spam), and `submittedForOwnerApprovalAt` replaces the submit button with **Sent to Owner** to block duplicate alerts.
3. **Non-Overwrite Bulk Delegation & Dual-Index Parity:** Both `bulkCreatePropertyMandates` ([`propertyMandates.ts`](./src/app/actions/propertyMandates.ts)) and [`DelegatePropertyModal.tsx`](./src/components/rentals/modals/DelegatePropertyModal.tsx) pre-check **both** `idx_property_mandates_unique_active_email` and `idx_property_mandates_unique_agency_trust`. Conflicting properties are visibly flagged, keep their existing access, and are skipped without failing the batch, while `missingPropertyIds` reports any unsynced properties explicitly.
4. **SARS Commission Invoice Accounting:** Commission invoices lock in an immutable `issuerSnapshot` and 15% SA VAT calculation at issue time via [`agencyCommission.ts`](./src/lib/calculations/agencyCommission.ts). Cards, previews, and WhatsApp summaries distinguish **`Net Disbursement`** (`agency_trust` / `deducted_from_trust`) from **`Collected Rent`** (`owner_direct` / `invoiced_to_owner`, with no disbursement line).
5. **4-Tone UI Palette & Mobile Parity:** Operational chrome adheres strictly to the 4-tone semantic palette (`slate`, `emerald`, `amber`, `rose`) with zero legacy indigo/purple accents on updated modals, `tabular-nums` on all ZAR figures, inline non-clipping controls (e.g. full-width mobile `Assign Group` panel inside `rentals-bulk-action-bar`), and zero horizontal overflow at `390×844`.

### 4.9 Dedicated Accountant Workbench Invariants
1. **3-Hat Store Isolation:** `usePortfolioStore` (persisted Owner), `useManagedRentalsStore` (in-memory Property Manager), and `useAccountantWorkbenchStore` (in-memory Accountant) are strictly decoupled. Client financial books never write into `localStorage` (`sa_property_portfolio_hub_v1`) or `SYNCED_SLICE_KEYS`, and all client stores reset together on `SIGNED_OUT` and cross-user switches across all 4 reset hooks (`useAutoCloudSync.ts` `markSignedOut()` & cross-user switch, `settings/page.tsx` `handleSignOut()`, and `hydrateFromCloud.ts`).
2. **Durable Query Tasks vs. Auto-Synced Expiry Alerts:** Owner 1-click **"Add to `/tasks`"** creates durable manual tasks prefixed `task-acct-query-*`, which are intentionally **excluded** from `AUTO_SYNCED_TASK_PREFIXES` in [`taskSync.ts`](./src/lib/store/utils/taskSync.ts) so cloud sync reconciliation never prunes them. By contrast, time-bound engagement expiry alerts use `task-accountant-expiry-*` inside `AUTO_SYNCED_TASK_PREFIXES`, syncing a 30-day reminder only when `status === 'active' && expiresAt != null` and auto-pruning when `expires_at` is `NULL` (`Ongoing`) or revoked.
3. **Multi-Segment Invite Token Scrubbing:** `INVITE_ROUTE_REGEX` (`/(\/invite\/(?:accountant\/)?)([^/?#]+)/gi`) in [`posthogClient.ts`](./src/lib/analytics/posthogClient.ts) scrubs capability tokens for both `/invite/<token>` and `/invite/accountant/<token>` across `$current_url`, `$pathname`, `$referrer`, and `$title` (never redacting the literal `"accountant"` path segment).
4. **Zero Direct Core-Table RLS & `jsonb_build_object` Chunking:** External accountants read client books exclusively through `public.get_accountant_client_portfolio(p_engagement_id)` (chunked with `||` well below PostgreSQL's 100-argument cap) backed by defense-in-depth runtime stripping in [`projectAccountantClientSnapshot.ts`](./src/lib/accountant/projectAccountantClientSnapshot.ts).

---

## Post-Feature Verification Checklist (Mandatory Before Merge)
1. **Fresh Read-Only Audit:** After implementing any multi-file feature or calculation change, open a fresh read-only session to audit cross-module parity (`/dashboard`, `/rentals`, `/flips`, `/developments`, `/funding`, `/analyzer`, `/proposal`, and WhatsApp/CSV exports) before writing fixes.
2. **Cross-Module Invariant Lock:** Add or update at least one deterministic parity assertion in `src/lib/calculations/__tests__/portfolioReconciliation.test.ts` covering any new balance-sheet, VAT, tax-shield, or promotion math.
3. **Targeted → Full Verification:** Run `npx.cmd tsc --noEmit`, `npx.cmd vitest run --changed`, full `npx.cmd vitest run`, and `npx.cmd next build --webpack` before committing.
