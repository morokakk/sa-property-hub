# Changelog

All notable changes to this project will be documented in this file.

## [v2.10.1 — Accountant Workbench Hardening, Store Isolation & Soft POC Auth Gates] - 2026-12-29

### Added
- **Soft POC Sign-In Gates & Local Backup Nudge (`f132943`)**: Added reusable `ImportAuthGateModal.tsx` and `LocalBackupNudgeBanner.tsx` across `/rentals`, `/flips`, `/developments`, `/settings`, `TopHeader.tsx`, `Sidebar.tsx`, `ImportDropdown.tsx`, and `TenantStatement.tsx` / `sendStatementEmail.ts` to softly gate non-demo statement emails and bulk spreadsheet/JSON imports behind cloud sign-in while prompting Local-Only users to back up or sync.

### Security & POPIA Hardening
- **Accountant RPC `ownerEmail` Isolation, SQL Rate Limit & POPIA Stripping (`cb8fb7f`, `20270104_accountant_p0_p1_hardening.sql`)**: Removed `ownerEmail` from `public.accountant_create_query`, added `pg_advisory_xact_lock` + SQL-level 5-queries/15m rate limit per `actor_user_id`, introduced a strict `service_role`-only `public._resolve_accountant_query_email_target(uuid)` helper for server-side Resend notifications, and added a per-owner `acct_invite_owner:*` (`10`/hour) invite email cap in `src/app/actions/accountantEngagements.ts` (preserving manual `inviteUrl` generation). Stripped `inspectionRecord` from active `leases` and null-safely stripped `notes` / `loggedByEmail` from `ancillary_incomes`, `payment_records`, `arrears_write_offs`, `maintenance_history`, and `refinance_history` in both `public.get_accountant_client_portfolio(uuid)` (preserving `||` arg chunking) and `projectAccountantClientSnapshot.ts`. Applied live and verified with `get_advisors` (`security`) = 0 new warnings.

### Fixed
- **Async Reset-Epoch Isolation & Stock-Demo Task Guards (`cb8fb7f`, `2b82499`)**: Added monotonic reset epochs (`storeResetEpoch` / `clientLoadSeq` in `useAccountantWorkbenchStore.ts` and `managedResetEpoch` in `useManagedRentalsStore.ts`) across all async actions to prevent in-flight responses from resurrecting prior-user state or mutating `usePortfolioStore.tasks` after `SIGNED_OUT` / cross-user switches or rapid client switching. Made `upsertManagedTask` (`taskSync.ts`) referentially stable when unchanged and gated `syncAccountantExpiryTasks` / `syncMandateExpiryTasks` on `isAuthenticated && !isStockDemoState(portfolioState)`.
- **SA Financial Math, Tax Entity Filtering & Export Parity (`cb8fb7f`)**: Excluded `Sold` rentals from `RentalsGlTab` `Active Totals` (rendering muted `—` for live run-rate/arrears cells while preserving historical GL expansion); switched `flipRows` funding linkage to `isFundingLinkedToFlip` and completed-flip holding months to `?? 6`; added reverse `flip.linkedFundingIds` & `dev.linkedFundingSourceId` matching in `partitionFundingByTaxEntity` (`taxEntityNormalization.ts`); filtered `ownerInvoicesAll` by active tax entity; passed `viewModel.matchedFunding` into `exportPortfolioToExcel` (`AccountantExportsMenu.tsx`); and guarded `exportITR12TaxReport` (`excelExport.ts`) budget rent fallback with `r.status === 'Vacant' ? 0 : ...` while keeping actual `gross_rent` transactions intact.
- **Accountant UI Runtime Hardening (`cb8fb7f`)**: Subscribed `AccountantWorkbenchClient.tsx` to `supabase.auth.onAuthStateChange` for live token refresh past 60 minutes, added `busySubExport` locks + `try/catch/finally` error handling on flip/development sub-exports, added double-submit guards in `OwnerAccountantAccessCard.tsx` and `RaiseAccountantQueryModal.tsx`, and gated the `Client Books` Sidebar link on having at least one `active` or `pending` engagement (`resolveEffectiveAccountantStatus`).

### Verified
- `node scripts/auditZeroMathAndEmojis.mjs`: `0` math violations, `0` emoji violations.
- `npx tsc --noEmit`: Exited with code `0`.
- `npx vitest run --maxWorkers=4` + `modalBackdropDismiss.test.ts`: `202/202` test files passed (`2,145/2,145` tests passed).

## [v2.10.0 — Dedicated Accountant Workbench (Client Books)] - 2026-12-29

### Added
- **Dedicated Accountant Workbench (`/accountant` — Client Books)**: Table-first, strictly read-only 7-tab financial workspace (`Overview & Tax Profile`, `Rentals & GL`, `Flips & BOQs`, `Developments`, `Funding & Debt`, `Commissions`, `Queries`), Client Switcher, SA Tax Year selector (`FY2027`, `FY2026`, `FY2025`), and normalized Tax Entity Filter (`Company (27%)`, `Individual`, `Trust`, `Pre-Tax`, plus `"Portfolio / Unlinked Facilities"`). Conditional `Client Books` Sidebar link renders only when authenticated with incoming accountant engagements.
- **1:1 Engagement Invites, Allow-List RPC & POPIA Minimization**: Owner **Accountant Access** card in `/settings` Tab 2 (`src/components/accountant/OwnerAccountantAccessCard.tsx` with `Allow Accounting Exports` toggle and optional `Ongoing` / `90 Days` / `1 Year` expiry), dedicated `/invite/accountant/[token]` onboarding portal (`robots: { index: false, follow: false }`), standalone non-persisted `src/lib/store/useAccountantWorkbenchStore.ts` (reset across all 4 sign-out / cross-user switch hooks), and user-JWT `SECURITY DEFINER` RPC boundary (`supabase/migrations/20270102_accountant_workbench.sql` + `supabase/migrations/20270103_fix_accountant_rpc_jsonb_arg_limit.sql`) with zero direct `SELECT` RLS on core financial tables. `get_accountant_client_portfolio` and runtime sanitizer `projectAccountantClientSnapshot.ts` strip unbought `/analyzer` pipeline deals, BYOK API keys, private notes, `drive_vault` URLs, tenant contacts/vetting, and bank account numbers.
- **Prior-FY Tax & GL Journal Parity + Server-Audited Exports**: Strict SA tax-year (`1 Mar - 28/29 Feb`) scoping and overlapping `Sold` property inclusion/pro-rating in `exportITR12TaxReport` (`src/lib/export/excelExport.ts`), clamped `referenceToday` bond amortisation rollback in `buildAccountantJournalRows` (`src/lib/export/csvExport.ts`), `includePipeline: false` option on `exportPortfolioToExcel` / `buildPortfolioWorkbook`, and server-verified `accountant_log_export_event` audit logging before every client download (never offering `.json` backups or tenant statements).
- **Query Feedback Loop, Expiry Deadlines & `/privacy` POPIA Update**: Context-anchored `RaiseAccountantQueryModal.tsx` (with persistent rate-limited Resend email ping), conditional `TopHeader` dynamically loaded `<OwnerAccountantQueriesDrawer />` (`Open Queries`, `Cleared`, `Export Audit Log`), deduplicated 1-click **Add to `/tasks`** (`task-acct-query-*`, intentionally excluded from `AUTO_SYNCED_TASK_PREFIXES`), optional 30-day expiry reminders (`task-accountant-expiry-*` in `src/lib/store/utils/taskSync.ts` + `UpcomingDeadlines.tsx`), multi-segment PostHog `/invite/accountant/<token>` URL scrubbing (`src/lib/analytics/posthogClient.ts`), read-only invoice print polish (`CommissionInvoicePrintModal.tsx` `isAccountantReadOnly` + 2-decimal prime rate in `OverviewTaxProfileTab.tsx`), and External Accountant Authorized Operator POPIA disclosures in `src/app/privacy/page.tsx`.

### Fixed
- **PostgreSQL 100-Argument Limit Hotfix (`20270103_fix_accountant_rpc_jsonb_arg_limit.sql`)**: Split large `jsonb_build_object(...)` calls inside `public.get_accountant_client_portfolio` into `||`-concatenated chunks well under PostgreSQL's `FUNC_MAX_ARGS` (100-arg) cap, resolving `54023` errors on live `/accountant` loads.
- **Settings Nested-`<form>` Hydration Fix**: Replaced the nested `<form>` inside `OwnerAccountantAccessCard.tsx` (mounted inside `/settings`'s main `<form>`) with a valid container to eliminate React hydration errors.

### Verified
- `node scripts/auditZeroMathAndEmojis.mjs`: `0` math violations, `0` emoji violations.
- `npx tsc --noEmit`: Exited with code `0`.
- `npx vitest run --maxWorkers=4` + `modalBackdropDismiss.test.ts`: `200/200` test files passed (`2,114/2,114` tests passed).

## [v2.9.3 — Financial Consolidation, Security Hardening & Analyzer Parity] - 2026-12-27

### Security & Cloud Sync Hardening (Clean-Sweep Batches 1–2)
- **Strict Capability Token & Email Origin Hardening (`get_public_tenant_statement`, `sendStatementEmail.ts`, `posthogClient.ts`)**: Removed un-tokenized `id` fallback on cloud rows inside `public.get_public_tenant_statement` (preserving local fallback for un-tokenized demo leases `lease-1`..`lease-4`), minted `crypto.randomUUID()` tokens for non-demo cloud leases without breaking `isStockDemoState`, locked emailed `statementUrl` links to same-origin `/statement/` paths via `resolveTrustedAppOrigin`, upgraded rate-limit IP extraction to `extractFeedbackClientIp`, blocked backslash open redirects (`/\evil.com`) in `returnTo` sanitizers, and redacted `/invite/[token]` capability tokens in PostHog telemetry.
- **Cross-User Switch & `SIGNED_OUT` Sync Isolation (`useAutoCloudSync.ts`, `hydrateFromCloud.ts`)**: Cleared `pendingExplicitDeletes` and suppressed `mutatedBeforeHydration` during `resetToDemoData()`, reset sync state on direct cross-user account switches without `SIGNED_OUT`, bound `last_sync_user_id` on empty cloud accounts, and never skipped applying isolated snapshots on cross-user contamination.
- **Drawdown, BOQ Delete & Backup Integrity (`20261231_clean_sweep_batch1_db_fixes.sql`, `systemSlice.ts`)**: Added `public.funding_sources.drawn_amount_zar` round-trip persistence, tracked last-item `boq_items` deletions (`1 -> 0`) in `pendingExplicitDeletes` while preserving empty-array bulk-wipe protection, validated `importPortfolioJSON` structure and collection types with migration on restore, summed duplicate `periodMonth` lines in `arrears.ts`, delegated `calculateRentalHoldingCosts` to canonical `calculateRentalCashflow`, fixed `unlinkedDevelopmentLiabilities` `Bank Bond` / `linkedDealId` handling, and guarded managed "Mark Month as Paid" against double-submit duplicates.

### Consolidation Batch A — Cloud Sync & Mapper Parity (`S3-01`–`S3-03`)
- **`OpportunityDeal` JSONB-First Hydration & `TaskItem` Recurrence (`hydrateFromCloud.ts`, `migrateToCloud.ts`)**: Reversed fallback precedence so packed `costs` JSONB values override Postgres column `DEFAULT`s for 6 underwriting fields (preserving explicit `0` / `false`), and stripped/packed `recurrence`, `recurrenceEndDate`, and `recurrenceGroupId` cleanly to prevent `'None'` wipes and legacy zombie resurrection.
- **`municipalDirectory` Cloud Sync (`20270101_profiles_municipal_directory.sql`)**: Added `public.profiles.municipal_directory jsonb`, wired `'municipalDirectory'` into `SYNCED_SLICE_KEYS`, `shouldSyncProfile`, `isStockDemoState`, `mapProfile`/`unmapProfile`, `mergePortfolioState`, and `resetToDemoData`.

### Consolidation Batch B — SSOT Calculation Delegation (`S1-01`–`S1-07`, `S1-09`, `S1-10`)
- **Proposal, WhatsApp & Dashboard Parity (`b28a9f4`)**: Delegated `/proposal` flips to `calculateFlipFinancials` (preserving live builder overrides and adding the `Linked Syndicate Interest` breakdown row), `/proposal` rentals to `generateRentalLongTermProjection` and `calculateRentalCashflow` (with Freehold-only insurance guards), `whatsappFormatter.ts` to `computeOpportunityDealLiveMetrics` and `calculateFlipFinancials`, `calculateDealDscr` to Freehold-only insurance, and `/dashboard` Active Rentals to `totalGrossIncomeZAR` and `l.status !== 'Vacant'`.
- **Exports, Managed KPIs & Nullish Zero Guards (`b28a9f4`)**: Delegated `exportITR12TaxReport` agency commission to `cashflow.agencyCommissionZAR * 12` (preserving `iGrow Rentals` VAT exemption), switched BOQ CSV/Excel/Development Sheet 3 & `flipSlice` variance to `getEffectiveBoqItemCostZAR` and Rentals CSV/Excel to `effectiveLeviesZAR`, aligned `ManagedRentalSummaryKpis` and `RentalPaymentsTab` arrears pills with canonical helpers, and replaced zero-swallowing `||` fallbacks with `??` across 6 sites.

### Consolidation Batch C — Funding Balances & Cross-Module Entity Links (`S1-08`, `S2-01`–`S2-07`, `b28a9f4`)
- **Shared Pure Helpers (`fundingBalances.ts`, `entityLinks.ts`)**: Unified drawn/undrawn balances and external debt eligibility (`drawnAmountZAR` checked first, `Settled`/`Repaid` = `R 0` undrawn, `'Bank Bond'` & `'Phased Own-Cash'` excluded from external interest) across `/funding`, `flips.ts`, `FlipFundingCampaignCard.tsx`, `csvExport.ts`, and `portfolioSummarySelector.ts`, and synced `drawnAmountZAR` in `handleMatchFacilityToBoq`.
- **Graduation Debt Accounting & Bidirectional Link Sync**: Pro-rated partial multi-unit flip valuations in `portfolioSummarySelector.ts` and `FlipToRentalModal.tsx`; cleared/recomputed `graduatedUnitsCount` on `deleteRental`; prevented zombie debt on sold/paid-off graduated rentals, subtracted prior graduated bonds in `graduateRetainedUnitsToRental` (offsetting at most once per development), and transitioned senior facilities to `'Bank Bond'` on final for-sale unit settlement; guarded `Standby`/`Phased Own-Cash` against wiping/clobbering senior dev debt; synced `flips[].linkedFundingIds`, `developments[].linkedFundingSourceId`, `drawnAmountZAR`, and `Standby -> Active` transitions in `updateFunding` / `AddFundingModal`; fixed Proposal `getLinkedFundingDetails` (`Standby`/`Settled` & `linkedFundingIds`); and cleaned up `funding`/`tasks` links in `deleteOpportunity`.

### Analyzer Parity & Funding Banner Polish (`3e39779`, `a4209cf`, `138bcd6`)
- **Saved-Deal `Edit in Calculator` & Pipeline Card Parity**: Aligned saved-deal `undefined` fallbacks in `src/app/analyzer/page.tsx` (`vacancyRatePercent ?? 5.0`, optional reserves `?? 0`), switched `PipelineDealCard.tsx` to `liveDealMetrics.monthlyCashFlow`, and added Freehold guards inside `createSampleOpportunity` (`src/lib/store/initialData.ts`) — live-verified on `opp-4` (`1.17x` DSCR, `R 1 803/mo`) and `opp-3` (`0.72x` DSCR).
- **Available Buying Power Equation Pill (`src/app/funding/page.tsx`)**: Simplified the pill to a pure additive breakdown (`Cash Shortfall: -R 57 150 + Standby Credit: R 450 000 = R 392 850`), removing the redundant `Total Capital:` suffix and renaming `Standby Facilities:` to `Standby Credit:`.

### Verified
- `node scripts/auditZeroMathAndEmojis.mjs`: `0` math violations, `0` emoji violations.
- `npx tsc --noEmit`: Exited with code `0`.
- `npx vitest run --maxWorkers=4`: `193/193` test files passed (`2,056/2,056` tests passed).
- Live browser spot-checks confirmed on `https://www.moremelaproperties.co.za` (`/settings` Reset Demo, `/funding`, `/analyzer`).

## [Unreleased]

### Added / Changed
- **Manager Commission Ledger `ITR12 (.xlsx)` Shortcut & Export Copy (`4d09326`)**: Added compact `ITR12 (.xlsx)` button (`data-testid="ledger-export-itr12-btn"`) inside `ManagerCommissionLedgerDrawer.tsx` (wired in `src/app/rentals/page.tsx`) so managers with 0 owned properties can export SARS ITR12/ITR14 directly from `Managed for Clients`; updated `RentalExportDropdown.tsx` ITR12 subtitle to reflect owned rental Codes `4210`/`4211` and Managing Agency Income / VAT201 (`ITR12 / ITR14`).
- **Master Portfolio `.xlsx` Upload Guardrail (`4d09326`)**: Added `MASTER_PORTFOLIO_WORKBOOK_ERROR` in `src/lib/import/excelImport.ts` returning a single actionable `ValidationErrorModal` error when a workbook starting with `'Assumptions & Guide'` is uploaded into a module importer.
- **`/flips` BOQ Export Copy (`4d09326`)**: Added optional `exportCsvDescription` prop to `ImportDropdown.tsx` and updated `/flips` (`src/app/flips/page.tsx`) to `Export Flip BOQ (.csv)` clarifying it exports reporting-only itemized BOQ rows.

### Fixed
- **ITR12 Multi-Unit Fallback (`4d09326`)**: Aligned `exportITR12TaxReport` gross rent budget fallback (`src/lib/export/excelExport.ts`) to `calculateRentalCashflow(r).grossRentZAR * 12`.
- **Node Benchmarks CSV Round-Trip Guard (`4d09326`)**: Extracted pure `parseImportedNodeBenchmarksCsv` (`src/components/settings/NodeBenchmarkEditor.tsx`) skipping untouched `Industry Baseline` rows on CSV re-import while importing edited corridors cleanly.
- **`/rentals` Warnings & Flips Parser Hardening (`4d09326`)**: Surfaced `result.warnings[0]` in `/rentals` spreadsheet upload toasts (`src/app/rentals/page.tsx`), added `'duration'` column alias, and applied `stripCsvFormulaPrefix` to `title`, `address`, and `city` in `parseFlipsRows` (`src/lib/import/excelImport.ts`).

### Verified
- `node scripts/auditZeroMathAndEmojis.mjs`: `0` math violations, `0` emoji violations.
- `npx tsc --noEmit`: Exited with code `0`.
- `npx vitest run` + `modalBackdropDismiss.test.ts`: `187/187` test files passed (`1,990/1,990` tests passed).

## [v2.9.2 — Import/Export Drift & Accounting Parity Patch] - 2026-12-26

### Fixed
- **Unified JSON Backup & Restore (`b3102b4`)**: Extracted shared `src/lib/export/portfolioJsonBackup.ts` across `TopHeader.tsx` and `Sidebar.tsx`, preserving `proposalOverridesByDealId` on round-trip, using `formatSastDateISO()` filenames, resetting file input values after import, and clarifying exclusion of cloud-only `useManagedRentalsStore` delegations/invoices and BYOK API keys.
- **Accountant GL Journal iGrow 15% VAT Guard & Non-VAT Budget Tag (`b3102b4`)**: Added `UtilityStatement.isCommissionInclusiveOfVat` (`src/types/index.ts`), set it in `parseIgrowUtilityRegex` (`src/lib/utilities/pdfParser.ts`), added `resolveStatementCommissionZAR` (`src/lib/export/csvExport.ts`) with legacy `15/115` VAT-inclusive detection to prevent double-counting 15% VAT, and switched non-VAT agency budget fallbacks (`agencyVatApplicable === false`) to `'No VAT'` (`agent_commission_no_vat`).
- **Master Portfolio Excel `Rentals` Tab Parity (`b3102b4`)**: Aligned the `Rentals` worksheet (`src/lib/export/excelExport.ts`) with live `calculatePropertyArrears(r).effectiveArrearsZAR`, canonical `cashflow.grossRentZAR`, and active multi-unit leases via shared `summarizeRentalLeasesForExport`.

### Verified
- `187/187` test files passed (`1,985/1,985` tests passed).

## [v2.9.1 — Manager Commission Ledger, ITR12/GL Commission Parity & SEO Refresh] - 2026-12-25 to 2026-12-26

### Added
- **Manager Commission Ledger Drawer (`780d9ec`, `2751e53`)**: Added read-only slide-over drawer (`src/components/mandates/ManagerCommissionLedgerDrawer.tsx`, pure helpers in `src/lib/calculations/agencyCommission.ts`) with period-scoped `Paid` / `Approved` / `Awaiting` KPI rollups, SA tax-year and billing-month filters, UTF-8 BOM CSV register export (`buildManagerCommissionRegisterCsv` with `owner_direct` `0.00` payout guard and formula-injection escaping), stacked `CommissionInvoicePrintModal` (`z-[60]`) with `Escape` isolation, and historical invoice access after mandate revocation via RLS (`mandate_activity_actor_select`).
- **SARS ITR12 & Accountant GL Journal Commission Parity (`e67c872`, PR #11)**: Added optional `Managing Agency Income` worksheet to `exportITR12TaxReport` separating Excl. VAT taxable service revenue and 15% Output VAT from owned Rental Codes `4210`/`4211` (supporting managers with 0 owned properties); integrated approved/paid `ownerCommissionInvoices` into ITR12 deductions and Accountant GL Journal 4-tier mutually exclusive monthly precedence; hydrated `fetchOwnerActivity` and `fetchManagerCommissionInvoices` on authenticated startup in `useAutoCloudSync.ts`.
- **Technical SEO & Crawler Refresh (`a2819bf`, `2751e53`)**: Refreshed `src/app/layout.tsx` OpenGraph metadata and `SoftwareApplication` JSON-LD `featureList`, added `/auctions` to `src/app/sitemap.ts`, updated `src/app/robots.ts` (`/invite/` `noindex`), and added `src/app/__tests__/seoMetadata.test.tsx`.

### Verified
- `187/187` test files passed (`1,981/1,981` tests passed).

## [v2.9.0 — SA Auctions Directory, Rule 68 Engine, Property Manager Suite & Production Hardening] - 2026-12-15 to 2026-12-25

### Added
- **SA Auctions Directory (`/auctions`), `Cards | Ledger` Toggle & GPW Legal B Google Sheets Sync (`9fbd89e`, `c9c186a`, `06b778d`, `2d86f99`, `63ba025`)**:
  - Built signed-in `/auctions` directory (`src/app/auctions/page.tsx`, `src/components/auctions/AuctionListingCard.tsx`, `src/components/auctions/AuctionListingLedger.tsx`) with a local `Cards | Ledger` segmented toggle, 5-column `table-fixed` mobile-safe expandable ledger (`390×844` & `1280×800` zero clipping), zero competing verdicts, 4-tone palette, and signed-out teaser gate powered by `public.get_upcoming_auction_count()` redirecting through `/settings?action=unlock_auctions&returnTo=auctions`.
  - Added idempotent Supabase schema & RLS migration (`supabase/migrations/20261229_auction_listings.sql`) restricting row reads to `authenticated` (`sync_status IN ('Verified', 'Published')`) while exposing only the upcoming integer count to `anon`.
  - Added pure normalizer (`src/lib/auctions/auctionListingMapper.ts`) and CLI sync script (`scripts/syncAuctionsFromSheet.mjs`) supporting CSV/JSON payloads, `--dry-run`, `Verified`/`Published` upsert on `dedupe_key`, `Cancelled`/`Expired`/`New` status transitions on existing rows, and `Africa/Johannesburg` past-date auto-expiry.
  - Added pure directory/handoff helpers (`src/lib/auctions/auctionDirectory.ts`) with a full `EMPTY_ANALYZER_DRAFT` reset (preventing stale BRRRR/multi-unit/development leakage), zero-price commission guard (`evalPrice <= 0` → `R0`), structured Gazette/Attorney notes wired through `AnalyzerDraft.notes`, and deduplicated Pipeline bookmarking.
  - Folded Developments into Landing Page Goal Switcher Tab 2 (`Or open Developments →`) and Auctions into Tab 3 (`Or browse Auctions →`), and added the **Sheriff & Private Auctions** guide to `/get-started` (`src/lib/onboarding/getStartedContent.ts`).
- **SA Rule 68 Sheriff Commission Engine & Universal Batch Deal Scout (`270bda0`, `5afe599`, `a80e52b`, `63ba025`)**:
  - Implemented statutory High Court Rule 68(5)(c)(xiv) / Magistrates' Court Table C sliding-scale Sheriff commission (`calculateSheriffCommissionZAR`), private/high-street buyer commission (`calculatePrivateAuctionCommissionZAR`), 10% unknown arrears buffer, factual reserve headroom, and `opportunities` auction columns (`supabase/migrations/20261228_opportunities_auction_fields.sql`).
  - Added universal ephemeral **Batch Deal Scout** modal (`src/components/analyzer/BatchDealScoutModal.tsx`) with a 14-column import template (`src/lib/import/batchDealImport.ts`) and 6-channel Buy-Box triage engine (`src/lib/calculations/batchDealTriage.ts`), plus a per-project Delete Flip confirmation modal.
- **Google Places API (New) Autocomplete & 1-Click Amenity Scoring (`54804a0`, `4abc4a9`)**:
  - Added server-side proxy routes under `src/app/api/maps/` (`autocomplete`, `place-details`, `amenities`, `status`, backed by `src/lib/maps/mapsServer.ts`) for SA corridor matching and 1-click amenity scoring in `/analyzer`.
  - Hoisted reusable `AddressAutocompleteInput.tsx` to `src/components/common/` across `/rentals`, `/flips`, and `/developments` modals, and updated `/privacy` disclosure.
- **Property Manager Delegation Suite — Phases 1–4 (`8d3f34f` .. `fc048ef`)**:
  - Added **Portfolio Groups** & collapsible folders (`supabase/migrations/20261224_portfolio_groups.sql`, `src/lib/calculations/portfolioGroups.ts`) and bulk multi-property delegation with dual unique-index conflict detection & 1-click manager reuse (`DelegatePropertyModal.tsx`).
  - Added owner-approved manager applicant workflow (`supabase/migrations/20261223_manager_applicant_workflow.sql`), `get_incoming_mandates_with_property` property meta (`20261225_incoming_mandates_property_meta.sql`), `New Alert | Sent Alerts` segmented tabs in `NotifyOwnerModal`, and inline pre-lease vetting status inside the `Place Tenant` flow.
  - Added **SARS Commission Invoicing** engine (`src/lib/calculations/agencyCommission.ts`), scoped RPCs & server actions (`20261222_phase3a_commission_invoicing_rpcs.sql`, `20261227_commission_basis_support.sql`), single & bulk `CommissionInvoiceModal`, printable Tax Invoice modal, and owner Approve/Pay controls.
- **Collapsible Desktop Sidebar Rail, Voice Note Feedback & POPIA-Safe Analytics (`806cb2b`, `ce2d07e`, `2fef904`, `1f70654`, `55a8403`)**:
  - Added click-to-toggle `256px`/`72px` desktop sidebar icon rail (`Ctrl+B`/`Cmd+B`, `src/lib/navigation/sidebarRail.ts`, `--sidebar-width` sticky ribbon sync) and applied Plus Jakarta Sans (`font-heading`) across wordmarks.
  - Added optional Voice Note recorder toggle in `FeedbackModal` with Resend audio attachments and unique POPIA-safe filenames + audio privacy notice.
  - Wired 5 POPIA-safe POC PostHog metric groups across `/auctions`, `/analyzer`, `/flips`, `/developments`, `/rentals`, `/funding`, and `/proposal`, and hardened `posthogClient.ts` property redaction.

### Changed
- **TypeScript 7.1 Upgrade (`d62abdd`)**: Upgraded `typescript` to `7.1` and migrated AST consumers (`scripts/auditZeroMathAndEmojis.mjs`, `modalBackdropDismiss.test.ts`) to the modular `typescript/sync` AST API.
- **Zero Native Browser Dialogs (`a91a4a7`)**: Replaced all remaining 17 native `window.alert()` / `window.confirm()` dialogs across rentals and navigation with `<ConfirmActionModal />` and inline `role="alert"` notices (`src/lib/__tests__/p2NativeDialogsElimination.test.tsx`).

### Security & Hardening
- **Persistent Postgres Rate Limiting (`cb68553`)**: Migrated email Server Action rate limiters from in-memory Maps to atomic cross-lambda Postgres sliding-window rate limiting (`public.rate_limit_events` + `public.consume_rate_limit` via `supabase/migrations/20261231_persistent_rate_limits.sql` and `src/lib/security/persistentRateLimit.ts`).
- **Mandate & Feedback RLS Lockdown (`fc048ef`, `c9992bf`, `17ddbb4`)**: Applied `supabase/migrations/20261226_harden_mandate_rls_and_disambiguate_rpcs.sql` (6 P0 mandate RLS/sync/commission-basis fixes) and `supabase/migrations/20261228_harden_user_feedback_rls_and_constraints.sql` (split `anon`/`authenticated` insert policies + size CHECK constraints).

### Fixed
- **Commission RPC Pass-Through Utilities & Split Allocations (`cb68553`)**: Applied `supabase/migrations/20261230_commission_rent_allocations_parity.sql` stripping bundled pass-through utilities and attributing split-month allocations inside `public.manager_create_commission_invoice` identically to `sumCollectedRentForPeriod`.
- **Auctions, Batch Scout & Rentals/Flips Parity (`308da62`..`3fd8595`, `aaec99e`, `2d86f99`, `63ba025`)**: Fixed arrears buffer parity, URL sanitization, zero-arrears handling, cancelled sync transitions, `evictionDelayMonths` rounding, December `getNextMonthKey` rollover, WA phone normalization, live CSV arrears & SAST date parsing (`src/lib/utils/saDate.ts`), exact `reconcileImportedRentals` matching, `LeaseInspectionDrawer` / `ExitSaleModal` / `RefinanceModal` persistence, stale modal resets on property switch, valid zero input preservation, and `noValidate` `role="alert"` validation.

### Verified
- `node scripts/auditZeroMathAndEmojis.mjs`: `0` math violations, `0` emoji violations.
- `npx tsc --noEmit`: Exited with code `0`.
- `npx vitest run --maxWorkers=4` + `modalBackdropDismiss.test.ts`: `185/185` test files passed (`1,964/1,964` tests passed).

## [Settings Audit Close-Out — Pass 1 & Pass 2] - 2026-12-11

### Fixed
- **External Store Re-Sync, POPIA Sign-Out & Racing Sync Removal (`src/app/settings/page.tsx`)**:
  - Added `hydrateFormFromStore(profile, ai)` + external store `useEffect` and explicit re-sync on `handleSignOut` (with `markSignedOut()`), `handleRefreshFromCloud`, and `handleDiscardChanges` so private entity/banking/API key fields never linger on screen after sign-out or overwrite freshly hydrated profiles.
  - Removed the racing partial `supabase.from('profiles').update({...})` in `handleSave` in favor of `updateInvestorProfile` + `pushNow()` (`migrateToCloud` full `.upsert()`).
- **Broken Dropdowns, `isDirty`, Deep-Links & `0%` Fallbacks (`src/app/settings/page.tsx`, `src/lib/ai/modelConfig.ts`)**:
  - Fixed `"Other / Custom Bank"` (explicit `isCustomBank` state + clears stale `branchCode`) and `"Custom Model Identifier..."` (explicit `isCustomAiModel` state revealing the custom model `<input>`).
  - Added `defaultPreSalesHurdle` to `isDirty` deps, synced `accountHolder` fallback on save, computed `baselineEmail` so auto-filled auth emails don't trigger false dirty banners, routed `#settings-node-benchmarks` in `syncTabFromHash`, passed `provider` into `normalizeAiModel`, switched `0%` defaults to `??`, removed duplicate `Transmission` option, and removed the orphaned `Baseline Investment Hurdle Yield` UI field.
- **NodeBenchmarkEditor Hardening (`src/components/settings/NodeBenchmarkEditor.tsx`)**:
  - Exported `sanitizeImportedNodeBenchmarksJson` (strict plain-object, known-node, finite-number, non-inverted range validation) and `buildNodeBenchmarksCsv` (UTF-8 BOM `\uFEFF` + `escapeCSV` formula-injection neutralization); replaced `window.confirm()` with `<ConfirmActionModal tone="danger" />`; added clearable numeric draft inputs with non-inverted range clamping.
- **Copy Alignment, Safe `localStorage`, Validation & 4-Tone Palette (`src/app/settings/page.tsx`, `src/components/settings/NodeBenchmarkEditor.tsx`, `src/lib/ai/modelConfig.ts`, `src/lib/store/initialData.ts`)**:
  - Aligned logo dropzone text to `Max 1MB`, replaced hardcoded `"0 tokens used"` with `"Usage billed directly via your provider console"`, made the BYOK Privacy Guarantee dynamic (`Google Gemini` vs `Anthropic`), stripped duplicate trailing `↗` from `modelConfig.ts` labels, wrapped all `localStorage` calls in `try/catch`, added client-side required/bounds validation + `https://` website auto-prefixing in `handleSave`, and normalized all `sky-*` / `indigo-*` classes to the 4-tone semantic palette (`0` off-palette classes remaining).

### Verified
- Added [settingsPass1.test.tsx](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/app/settings/__tests__/settingsPass1.test.tsx) (`7/7` passed) and updated [modelConfig.test.ts](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/ai/__tests__/modelConfig.test.ts) (`18/18` passed).
- `npx.cmd tsc --noEmit`: Exited with code `0`.
- `npx.cmd vitest run --maxWorkers=4`: `140/140` test files passed (`1,614/1,614` tests passed, `0` failed).
- `npx.cmd next build --webpack`: Exited with code `0` (`18/18` static pages generated).
- Playwright MCP visual check on `/settings` (`1280×800` Desktop & `390×844` Mobile): `0px` horizontal overflow, `0` console errors, working Custom Bank / Custom AI Model inputs, and working `/settings#settings-node-benchmarks` deep-link.

## [Production Readiness V2 — Tier-P2 Hardening Close-Out] - 2026-12-11

### Security & Token Hardening (`SEC-09`, `SEC-V2-05`)
- **Anon-Only Public RPC Clients (`src/app/statement/[lease_id]/page.tsx`, `src/app/deal-room/[token]/page.tsx`)**: Removed the unnecessary `SUPABASE_SERVICE_ROLE_KEY` fallback; both public server routes now strictly instantiate Supabase with `NEXT_PUBLIC_SUPABASE_ANON_KEY` against anon-executable `SECURITY DEFINER` RPCs.
- **Automatic `statementToken` Minting & SA WhatsApp Normalization (`src/lib/store/slices/rentalSlice.ts`, `src/components/rentals/RentalCardHeader.tsx`)**: Auto-minted `crypto.randomUUID()` `statementToken` values on all newly created leases (preserving un-tokenized demo leases `lease-1..lease-4`), and switched agency WhatsApp links in `RentalCardHeader.tsx` to `normalizeWhatsAppPhone` (`0xx -> 27xx`).

### Cloud Sync, Hydration & Storage Hygiene (`DB-06`, `DB-07`, `LS-03`)
- **Secondary Field & Settings Sync (`src/app/settings/page.tsx`, `src/lib/db/migrateToCloud.ts`, `src/lib/db/hydrateFromCloud.ts`)**: Added `default_pre_sales_hurdle_percent` to the settings profile sync, packed/unpacked secondary fields (`defaultBondCancellationFeeZAR`, rental exit/BRRRR metadata, and flip/opportunity `commentsLedger` + bond early-termination fields) via existing JSONB bags without schema churn, and stripped `UtilityStatement.rawText` in `mapRentals`.
- **Hydration Race & Last-Item Delete Safety (`src/lib/store/slices/systemSlice.ts`, `src/hooks/useAutoCloudSync.ts`, `src/lib/db/migrateToCloud.ts`)**: Reset `completedGuideSteps: []` in `resetToDemoData()`, added `mutatedDuringHydration` + `isApplyingCloudSnapshot` guards so in-flight cloud fetches never overwrite local edits, and added single-collection `1 -> 0` explicit delete tombstones + exported `deleteCloudRecord(table, id)` while preserving the `DBSYNC-01` empty-array bulk-wipe guard.

### SQL Scale & POPIA Polish (`DB-08`, `SEC-V2-05`)
- **GIN-Indexable Lease Statement Lookup (`supabase/migrations/20261211_p2_rpc_and_schema_polish.sql`)**: Added GIN `jsonb_path_ops` indexes on `properties.leases` and `properties.archived_leases`, split `get_public_tenant_statement` into separate `@>` containment lookups (preserving `SET search_path = public, pg_temp` and token-first matching), omitted unused `registration_or_id` from `v_landlord`, and applied live via Supabase MCP.

### Bundle & Render Micro-Optimizations (`BND-02`, `BND-03`, `PERF-V2-03`)
- **Dynamic Imports (`src/app/developments/page.tsx`, `src/components/developments/DealRoomViewer.tsx`, `src/components/rentals/modals/RentalFormModal.tsx`, `src/app/funding/page.tsx`, `src/app/proposal/page.tsx`)**: Converted `exportDevelopmentProjectToExcel` to on-click dynamic imports and lazy-loaded `LeaseInspectionDrawer`, `CloudPublishModal`, and `AddFundingModal` via `next/dynamic(..., { ssr: false })`.
- **Memo & Projection Gating (`src/app/proposal/page.tsx`, `src/components/rentals/RentalForecastSection.tsx`)**: Removed `showTenantNames` from `/proposal`'s `allDeals` `useMemo` dependencies (masking at render time) and gated `RentalForecastSection`'s 20-year projection and paydown calculations on `isExpanded`.

### Verified
- Added [p2Hardening.test.tsx](file:///c:/Users/morok/OneDrive/L%20and%20M%20trading/src/lib/store/__tests__/p2Hardening.test.tsx) (`5/5` passed) and updated 4 affected test suites (`30/30` passed).
- `npx.cmd tsc --noEmit`: Exited with code `0`.
- `npx.cmd vitest run --maxWorkers=4`: `139/139` test files passed (`1,607` tests passed, `0` failed).

## [Funding & Analyzer Pass 2: Unified Edit Modal, 4-Tone Palette & Verification Polish] - 2026-12-10 to 2026-12-11

### Added
- **Unified Add & Edit Funding Modal (`src/components/funding/AddFundingModal.tsx`, `src/app/funding/page.tsx`)**:
  - Extended `AddFundingModal` with optional `editingFacility?: FundingSource | null` (preserving `/proposal` `initialValues`), controlled `emailPhone` and `securityOffered` inputs, 5-status edit selector (`Active`, `Standby`, `Accruing`, `Matured`, `Settled`), and `updateFunding(...)` persistence that leaves immutable audit/ledger fields intact; wired compact `Edit` triggers across Ledger and Cards views in `/funding`.
- **Reusable Accessible Confirmation Modal (`src/components/common/ConfirmActionModal.tsx`)**:
  - Created `ConfirmActionModal` (`role="dialog"`, `aria-modal="true"`, `Escape` and drag-safe `useModalBackdropDismiss` support, 4-tone `emerald`/`rose` styling) and replaced all remaining native `window.alert()` / `window.confirm()` calls across `/analyzer`, `PipelineDealCard.tsx`, and `/funding` (adding `role="status"` / `aria-live="polite"` to page toasts).

### Changed
- **Complete `/funding` 4-Tone Semantic Palette Normalization (`src/app/funding/page.tsx`, `src/components/funding/AddFundingModal.tsx`)**:
  - Replaced all 16 remaining `indigo-*` classes with neutral `slate` (`slate-50/100/200/700` controls, `slate-900` active presets & `Confirm Maturity Extension` CTA), `amber` (`Sync Delay` modal `<Clock>` icon, BOQ `signed_ready` tranche badge), `emerald` (`Auto-fill suggestion` link), and `rose` (`Matured` status badge in `renderStatusBadge`).
- **`flip-3` Off-Ledger Commitment Clarity (`src/components/flips/FlipFundingCampaignCard.tsx`)**:
  - Clarified empty-ledger messaging when `capitalRaisedZAR > 0 && linkedFunding.length === 0` so manual off-ledger raises (such as `flip-3` Linden's R 550,000 Friends & Family commitment) are explicitly labeled without adding extra demo debt facilities.

### Fixed
- **Analyzer Buy-Box, Scoping, Ribbon & Edit-Deal Isolation (`src/lib/calculations/propertyMetrics.ts`, `dealIntelligence.ts`, `AnalyzerLayoutCustomizer.tsx`, `AnalyzerStickyRibbon.tsx`, `ZoningEnvelopeSubPanel.tsx`, `DealIntelligencePanel.tsx`, `AnalyzerResultsGrid.tsx`, `src/app/analyzer/page.tsx`)**:
  - Excluded `minDevelopmentYoc` from `Build-to-Sell` Development Buy-Box hurdles and repair solvers; hid `vacancyAgent` and `longTermProjections` on inapplicable strategies; added itemized Development equity breakdown and `PIE Act Eviction Reserve` to `AnalyzerStickyRibbon`; isolated `analyzerDraft` during `editingDealId !== null` and wired `bondCancellationFeeZAR` / `earlyTerminationNoticeGiven` / `earlyTerminationPenaltyZAR` across edit/save/cancel; clamped `handleDepositChange` to `[0, purchasePrice]`; captured `numberOfUnits` + `floorAreaSqm` in `Undo Last Repair`; stopped `erfSizeSqm` from snapping to `1000` when cleared; updated Development `recommendationReason` fallback copy; and standardized `NET CASHFLOW (/MO)`.
- **Funding Parity, UTC-Safe Delay, Dangling Reference Cleanup & Demo Metadata (`src/app/funding/page.tsx`, `fundingSlice.ts`, `developmentSlice.ts`, `flipSlice.ts`, `initialData.ts`)**:
  - Surfaced `Facility` limit in default Ledger view, `Interest Paid` in Cards & mobile Ledger, and `Bullet Repayment` monthly exit-accrual subtitles; switched `syncFundingWithDealDelay` (and modal preview) to UTC-safe `Date.UTC` arithmetic with clearable days input; cleaned up dangling `linkedFundingSourceId` / `linkedFundingIds` / `linkedDealId` references on delete; and aligned `fund-1` / `fund-2` demo notes and `maturityDate`.

### Verified
- Static off-palette audit across `src/app/funding/` and `src/components/funding/`: `0` remaining `indigo`/`purple`/`violet`/`blue`/`sky`/`teal`/`cyan`/`orange`/`pink` classes.
- `npx.cmd tsc --noEmit`: Exited with code `0`.
- `npx.cmd vitest run --maxWorkers=4`: `138` test files passed (`1,602` tests passed, `0` failed, `0` skipped).
- `npx.cmd next build --webpack`: Exited with code `0` (`18/18` static pages generated).
- Playwright MCP visual check on `/funding`: `0px` horizontal overflow and `0` console errors at `1280×800` (Desktop Ledger, Edit modal, Cards) and `390×844` (Mobile Ledger & Cards).

## [Portfolio Math Reconciliation, Cross-Module Audits & Guardrails] - 2026-12-05 to 2026-12-08

### Added
- **Funding Capital Clocks, Task Modal & `/tasks` Deep-Links (`d5364ac`)**:
  - Added deterministic maturity (`-30d` / overdue `Urgent`), recurring coupon (`Monthly`/`Quarterly`/`Bi-Annual` capped at `maturityDate`), and in-place deal-delay (`+2d`) task sync in [`taskSync.ts`](src/lib/store/utils/taskSync.ts), skipping `Phased Own-Cash (Brick-by-Brick)`, `Standby`, and `Settled` facilities and cleaning up auto-tasks upon settlement.
  - Wired lazy-loaded [`ProjectTasksModal.tsx`](src/components/common/ProjectTasksModal.tsx) and `/tasks?entityType=funding&entityId=...` deep-links across both Ledger and Cards views in [`src/app/funding/page.tsx`](src/app/funding/page.tsx).
- **Intelligent Facility Structurer v2 (`baaef4f`)**:
  - Added dedicated `Development` funding recommendations (Senior S-Curve 60% drawdown, Mezzanine Gap, Co-Development Equity JV), dynamic prime-anchored risk spreads, BRRRR/Development guardrails, `compareFundingStructures`, extracted [`FacilityStructurerPanel.tsx`](src/components/proposal/FacilityStructurerPanel.tsx), and `facilityTermMonths`/`fundingPosition`/`drawdownMode` persistence in `proposalOverridesByDealId`.
- **Analyzer Strategy Verdict & Deal-Repair Solver Upgrade (`1a0cb74`)**:
  - Added dedicated 4-hurdle post-refi `BRRRR` Buy-Box criteria and `+3-month` Flip delay survival hurdle in [`propertyMetrics.ts`](src/lib/calculations/propertyMetrics.ts) and [`dealIntelligence.ts`](src/lib/calculations/dealIntelligence.ts), fixed LTV repair tie-breaking, ranked `Development` objectively, and added 25/30-yr bond extension, build-rate/capex levers, `+100 bps` SARB stress-repair toggle, and 1-click Undo rollback.
- **Cross-Module Portfolio Reconciliation Invariant Suite (`7f917a4`)**:
  - Added [`portfolioReconciliation.test.ts`](src/lib/calculations/__tests__/portfolioReconciliation.test.ts) asserting end-to-end mathematical parity across Rentals, Flips, Delay Sensitivity Matrices, Developments, Proposal Stress Matrices, and Funding & Capital selectors.
- **Developments & Flips Operational Parity (`9a8e72c`, `a095b9d`, `55110c3`)**:
  - Added inline BOQ item editing (`AddBOQItemModal` reused for Flips and Developments with `Qty × Unit Cost` previews and `Unallocated Scope` labels), dynamic city-derived municipality resolution, Section 118(1A) 60-day RCC validity countdowns, `calculateProRataUnitCostBases` ("Sync Cost Basis from TDC"), inline delete confirmations, editable SPLUMA approved date + `resolveSplumaStatusPill`, shared `computeOpportunityDealLiveMetrics`, and an emoji-free Development feasibility branch in [`whatsappFormatter.ts`](src/lib/whatsappFormatter.ts).
- **Mandatory Post-Feature Verification Checklist (`8304a7f`)**:
  - Documented the 3-step post-feature audit, `portfolioReconciliation.test.ts` invariant lock, and full verification checklist in [`ARCHITECTURE.md`](ARCHITECTURE.md#L653-L656).

### Changed
- **4-Tone Semantic Palette, `/mo` Unit Standard & SVG Isolation (`c26a595`, `0f7fdf9`, `341c201`, `ae72299`, `73aa956`, `9a8e72c`, `a095b9d`)**:
  - Enforced the 4-tone semantic color system (`slate`, `emerald`, `amber`, `rose`) and white-on-navy Dashboard Funding CTA across `/dashboard`, `/analyzer`, `/rentals`, `/flips`, and `/developments`.
  - Standardized monthly currency suffixes to `/mo` (keeping `/m²` and `/yr` intact), isolated [`LongTermProjectionChart.tsx`](src/components/analytics/LongTermProjectionChart.tsx) SVG gradients with `useId()`, and fixed responsive grid/row stretch issues.

### Fixed
- **Rental Cashflow, SARS Sec 11(a) Tax, YTD Actuals & Long-Term Projections (`531af96`)**:
  - Unified Rental Cards, [`portfolioSummarySelector.ts`](src/lib/store/selectors/portfolioSummarySelector.ts), and [`ActualVsBudgetKpiStrip.tsx`](src/components/dashboard/ActualVsBudgetKpiStrip.tsx) on `calculateRentalCashflow`, aligned tax reserves with interest-only `calculateRentalSec11aTax` (removing bond capital deductions), excluded utility recoveries from YTD rent collections, pro-rated mid-year budgets, and stripped duplicate agency VAT from 20-year rental projections.
- **Flips Operational Math, BOQ Retention, Sec 118 & Funding Sync (`2a87a1e`)**:
  - Passed `defaultBondCancellationFeeZAR` and active linked funding into `calculateFlipFinancials`, reconciled `holdingSensitivity.ts` `+0d` baselines 1:1 with Operational Math, added `getEffectiveBoqItemCostZAR`, aligned active-trade retentions with ring-fenced working capital, released paid Sec 118 deposits from double-deduction, and accrued interest strictly on disbursed tranches.
- **Developments Hybrid VAT, Debt Wipeout Waterfall & Facility State (`bcc7dba`)**:
  - Extracted claimable input VAT at `15/115` (excluding `nhbrcEnrolmentFeeZAR`, `councilBulkContributionsZAR`, and `planScrutinyAndSubdivisionFeesZAR`), stripped output VAT and apportioned input VAT strictly over for-sale GDV share, added sell-down carrying costs to TDC, ordered debt wipeout over unsold net-of-VAT units (`Bond Approved` -> `Reserved` -> `Available`), synced `drawnAmountZAR`, separated gross Sec 13sex deductions from tax savings, and added `vatExemptRetainedGdvZAR` parity on `/proposal`.
- **Funding & Capital Pass 1 P0 + Tier-1 P1 Guardrails (`e3a1c86`, Tier-1 P1)**:
  - Propagated `drawnAmountZAR` across `getFundingDrawnAndUndrawn`, `computePortfolioSummary`, and `csvExport.ts`; fixed `fund-3` Standby activation credit in `liquidCapitalReserve`; excluded `'Bank Bond'` facilities from `totalPrivateFundingLiability`; aligned `/funding` `Objection / Query` and `Disputed` warning badges; guarded CSV text exports against formula injection; protected Principal & Standby tranche `isDisbursed: false` defaults in [`AddFundingModal.tsx`](src/components/funding/AddFundingModal.tsx); narrowed `developmentSlice.ts` facility sync strictly to `linkedFundingSourceId` when set; and aligned `/funding` KPI and row monthly interest to include `Active`, `Accruing`, and `Matured` while zeroing `Settled` and `Standby`.
- **Analyzer Pass 1A / 1B-1 / 1B-2 + Tier-1 P1 Guardrails (`671b345`, `1046814`, `358cf70`, `55110c3`, `8304a7f`, Tier-1 P1)**:
  - Passed `strategy` to `calculateDealMetrics`; aligned Development `15/115` VAT apportionment; gated Section 13sex off for Flips and Build-to-Sell; preserved R 0 rehab/commission/holding/eviction inputs in `opportunitySlice.ts` and `developmentSlice.ts` promotions and PIE eviction MAO burn; included holding burn, refi bond registration, and conditional bond cancellation in BRRRR cash-out; drove BRRRR rate-shock/20-yr projections from `brrrrRefinanceLoanZAR` and gated `"R 0 = Infinite ROI"` on strictly positive post-refi cashflow; computed Development BTR NOI strictly from BTR inputs; unified Pipeline cards, Comparison Modal, and WhatsApp exports on `computeOpportunityDealLiveMetrics`; reset `isVatInclusiveDeveloperSale` when leaving `'iGrow Rentals'`; and prevented `analyzerDraft` resyncs from overwriting manually edited `interestRate` values.

## [Cross-Module Tasks Integration, RHA Turnover Clocks & Demo Data Refresh] - 2026-12-01 to 2026-12-05

### Added
- **Flips & Developments Tasks Integration, `ProjectTasksModal` & `/tasks` Deep-Linking (`30d8d0a`)**:
  - Built shared [`ProjectTasksModal.tsx`](src/components/common/ProjectTasksModal.tsx) (`entityType: 'flip' | 'development' | 'rental'`) with `readOnly` Deal Room parity (`DevelopmentUnitInventoryTab` / `/deal-room/[token]`), 1-tap Priority/Recurrence/Due Date (`Today/+3d/+7d/+30d`) pills via `addDaysLocalISO`, overdue rose borders, `"Sync N Missing Reminders"` backfill, and `/tasks?entityType=...&entityId=...` deep-linking with clearable `Project: ...` filter chips.
  - Added `syncFlipTasks` (`Section 118 RCC`, `-14d` Target Exit Handover, `Urgent +3d` PIE Act eviction, `-21d` rolled-up Pending CoCs, AGM `-14d`), `cleanupCompletedFlipAutoTasks`, `cleanupCompletedDevelopmentAutoTasks`, previous-vs-next snooze/completion protection, and `syncFlipReminders` / `syncDevelopmentReminders` store actions.
  - Wired Development statutory gates and urgent `Statutory Objection` alerts into Dashboard [`UpcomingDeadlines.tsx`](src/components/dashboard/UpcomingDeadlines.tsx) (excluding `Completed` developments), and hoisted inline JSX math out of `DevelopmentApprovalsTab.tsx` (`0` violations in `auditZeroMathAndEmojis.mjs`).
- **Rentals RHA Turnover Clocks & Overflow Task Access (`0c94a73`)**:
  - Added `syncRentalNoticeTasks` (`task-rental-exit-insp-*`, `High`, `vacationDate - 7d` clamped `>= today`, auto-cleared on cancel/move-out), `syncRentalDepositSettlementTask` (`task-rental-deposit-*`, `Urgent`, `+7d` no deductions vs. `+14d` itemized repair deductions under RHA Sec 5(3), keyed to archived lease ID), `cleanupSoldRentalAutoTasks` (preserving pending RHA deposit obligations after sale), `syncRentalTasks`, and `syncRentalReminders`.
  - Extended [`ProjectTasksModal.tsx`](src/components/common/ProjectTasksModal.tsx) for `'rental'` and added an overflow-only `More (...) -> Tasks` menu entry with compact count badge on `RentalCard.tsx` (zero header/tab/footer bloat).
  - Updated `syncLeaseExpiryTasks` with `+7d` snooze preservation and vacated-slot filtering while preserving `'Tenant Pending Placement'` placeholders created by `graduateRetainedUnitsToRental`.
- **Portfolio Demo Data Modernization & `DEMO_*_IDS` Integrity Suite (`ae80b6f`)**:
  - Updated [`initialData.ts`](src/lib/store/initialData.ts) across all modules: rolled stale Feb–Nov 2026 operational dates forward to Dec 2026–2027 (preserving `rental-1` Feb–Oct 2026 ledger and `flip-1` un-synced `"Sync Missing Reminders"` demo), added `rental-2` `'Notice Given'` + waitlist applicant, `rental-3` Cape Town CoCs, `rental-4` `Residential 2` zoning + 3 Cottage B Open-Day applicants + departed `archivedLeases` RHA 7-day refund clock, `flip-3` zoning, `flip-btr-tembisa` BOQ milestone phases & draw schedule, `dev-1` Senior JV partner, `dev-2` LAA deferred land + `Objection / Query` + comments ledger, `sup-7..10` covering all 9 supplier categories, `opp-5` (`Bryanston 4-Unit Luxury Cluster Infill` `Development` feasibility deal), and 19 balanced `INITIAL_TASKS`.
  - Synced `DEMO_*_IDS` in [`mergePortfolioState.ts`](src/lib/db/mergePortfolioState.ts) and added [`initialDataIntegrity.test.ts`](src/lib/store/__tests__/initialDataIntegrity.test.ts).

### Changed
- **Landing & Onboarding Copy Polish & Dependency Lockfile Sync (`ae68a01`, `41af5f4`, `741d774`, `5088fcd`, `627e5f8`, `e4ddba1`, `cfb75a8`, `02100c5`)**:
  - Decluttered the root landing page (`/`), stripped decorative icon boxes, tightened *Goal Switcher*, *Built for South Africa*, `/about`, and `/get-started` copy, and synced `package-lock.json` within semver ranges (`next 16.5.0`, `posthog-js 1.456.7`, `lucide-react 1.86.0`, `@playwright/test 1.65.2`).

### Verified
- Zero AST math or Unicode emoji violations (`node scripts/auditZeroMathAndEmojis.mjs`).
- Zero TypeScript compile errors (`npx.cmd tsc --noEmit`).
- All `136` test files (`1,526` tests) passing (`npm.cmd test`), including [`initialDataIntegrity.test.ts`](src/lib/store/__tests__/initialDataIntegrity.test.ts), [`taskSync.test.ts`](src/lib/store/__tests__/taskSync.test.ts), [`rentalTaskSync.test.ts`](src/lib/store/__tests__/rentalTaskSync.test.ts), [`ProjectTasksModal.test.tsx`](src/components/common/__tests__/ProjectTasksModal.test.tsx), and [`UpcomingDeadlines.test.tsx`](src/components/dashboard/__tests__/UpcomingDeadlines.test.tsx).
- Production webpack build (`npx.cmd next build --webpack`) passing (`18/18` static pages generated).

## [Inline Proposal Copy Editing, Mobile Bottom-Sheet UX, Excel Guide & UI Polish] - 2026-11-25 to 2026-11-30

### Added
- **Option A Inline Proposal Copy Editing, 2-Level Rollback & Cross-Device Sync ([`src/app/proposal/page.tsx`](src/app/proposal/page.tsx), [`EditableProposalBlocks.tsx`](src/components/proposal/EditableProposalBlocks.tsx), [`proposalCopy.ts`](src/lib/proposalCopy.ts)) (`931b340`, `420190c`)**:
  - Added `ProposalCopyOverrides` (including consolidated `dealThesisQuote`) and `proposalOverridesByDealId` persisted in `settingsSlice.ts`, alongside atomic actions (`setProposalCopyOverride`, `resetProposalCopyField`, `resetProposalCopyOverrides`, `restoreProposalCopyOverrides`), deal-deletion cleanup across rental/flip/opportunity/development slices, override cloning on opportunity promotions, and sign-out purge (`resetToDemoData` / `clearAllData`).
  - Added 3-state `Edit Copy` → `Done Editing` / `Save Copy` toolbar toggle (`data-testid="toggle-edit-copy-mode"`) plus matching banner completion button above the tear-sheet; removed the duplicate `Executive Deal Thesis` textarea from the top Pitch Structurer card so the Section 1 highlight quote edits directly inline and syncs live to WhatsApp pitches.
  - Enabled math-locked inline editing for Executive Summary, Deal Thesis Highlight Quote, Sponsor Mandate, Section 1B Strengths & Mitigants, Strategy Rationale intro, and Footer Special Conditions (`print:hidden` edit chrome), with per-field `↺ Reset`, full-document rollback + 5-second Undo toast, and automatic cross-device sync via `supabase/migrations/20261130_proposal_copy_overrides.sql` (`profiles.proposal_copy_overrides`), `migrateToCloud.ts`, `hydrateFromCloud.ts`, `mergePortfolioState.ts`, and `useAutoCloudSync.ts`.
- **Plain-English Excel `"Assumptions & Guide"` Cover Tab (`src/lib/export/excelExport.ts`) (`80b3eec`)**:
  - Added an introductory `"Assumptions & Guide"` cover worksheet to `buildPortfolioWorkbook` (expanding the portfolio workbook to 9 tabs), documenting SA baselines, tax rules, and formulas in plain language alongside raw numeric cells.
- **Mobile Bottom-Sheet Drag-to-Dismiss & Landing *How It Works* Strip (`5197395`, `858ebaf`, `dd5152f`, `73345c7`)**:
  - Added pointer-based drag-to-dismiss ([`useBottomSheetDragToDismiss.ts`](src/hooks/useBottomSheetDragToDismiss.ts)) and mobile viewport sizing fixes across bottom-sheet modals.
  - Added a compact 3-step *How It Works* strip on the root landing page (`/`) and integrated Plus Jakarta Sans for page-level and display headings.

### Changed
- **Semantic UI Discipline, Icon Audit & Dependency Updates (`85ad3a0`, `6a0fd82`, `23c3b1c`, `2e9256e`, `2d2047b`, `4d55fcc`, `af3bec9`)**:
  - Completed a codebase-wide icon and emoji standardization pass and enforced 4-tone semantic colour discipline across sidebar pills, `/flips`, `/developments`, and `/proposal`.
  - Removed the decorative SARS sidebar widget and decorative status dots / `animate-pulse` fake-live indicators (`noFakeStatusDots.test.ts`), and added LSSA statutory provenance in `/settings`.
  - Removed deprecated `@types/html2pdf.js` in favor of bundled types, synced `package-lock.json`, and updated dependencies via `npm update` (`@supabase/supabase-js` `2.120.0`, `posthog-js` `1.456.2`, `lucide-react` `1.84.0`, `resend` `6.41.0`, `postcss` `8.5.34`, `@types/node` `26.6.11`, `fast-check` `4.11.0`).

### Fixed
- **Tenant Statement Header Overlap & Mobile Dispute Banner (`fa6713a`, `844c2e8`)**:
  - Eliminated `Verified Portal` badge overlap in `TenantStatementViewer` headers and stacked active municipal dispute banner actions cleanly on mobile viewports.

### Verified
- Zero TypeScript compile errors (`npx tsc --noEmit`).
- All 131 test files (1,494 tests) passing with 100% success rate (`vitest run`).
- Production Next.js build (`next build`, Next.js `16.4.6` Turbopack) passing across all 19 routes (`18/18` static pages generated).

## [Developments Atomic Unit Sales, Shared Supplier Book & Full Import/Export Parity] - 2026-11-24

### Added
- **Shared Mobile-First Supplier & Contractor Book (`src/components/common/SupplierDirectoryModal.tsx`)**:
  - Hoisted `SupplierDirectoryModal` to `src/components/common/` (with a backward-compatible re-export at `src/components/flips/modals/SupplierDirectoryModal.tsx`) and standardized on the `slate-900` / `slate-50` / `emerald-600` palette (`c68b55d`, `9fdb671`, `30a53ea`).
  - Added `'Maintenance & Handyman'` and `'Professional / Consultant'` to `LocalSupplier['category']` (9 total categories), plus optional `email`, `accountNumber`, and interactive `1–5` star `rating` controls (preserved on edit).
  - Added a 2-row mobile-first sticky header (`Export CSV` + `Add Supplier` toggle collapsing inline on `sm+`), collapsible top Add/Edit form with 1-tap wrapped category chips, search input, horizontally scrollable `All` / `CoC / NHBRC` / active category filter chips, and `390px`-safe `Call` (`tel:`) and `WhatsApp` (`https://wa.me/...`) links.
  - Lazily wired `SupplierDirectoryModal` (`next/dynamic(..., { ssr: false })`) across `/flips`, `/rentals` (plus inline `"Manage Suppliers"` trigger inside `MaintenanceModal.tsx`), and `/developments` (plus `#dev-boq-supplier-list` datalist inside `DevelopmentCostStackTab.tsx`).
- **Unified Add / Edit Sectional Title Unit Modal (`DevelopmentUnitInventoryTab.tsx`)**:
  - Added an **Edit** action per unit row/card (hidden in read-only Deal Room view) supporting `buyerName`, `conveyancerRef`, and `depositHeldZAR` edits without re-triggering senior debt paydown, plus `resolveUnitStatusOnSave` to auto-promote `'Available'` units to `'Reserved (OTP Signed)'` when a buyer or conveyancer ref is saved (`a28f382`).
- **Full Import/Export & Portfolio Excel / CSV Parity (`597fc22`, `9fdb671`)**:
  - Added an 8th `Suppliers` worksheet to `buildPortfolioWorkbook` (passed from `TopHeader.tsx` and `Sidebar.tsx`) and standalone RFC 4180 + UTF-8 BOM `buildSuppliersCSV` / `exportSuppliersCSV` (`sa-property-suppliers-YYYY-MM-DD.csv`).
  - Expanded CSV/Excel templates, workbook parsers, ITR12 tax schedule, and Universal Accountant GL journal parity across Rentals, Flips/BOQ, Developments, Pipeline Deals, and Private Funding (`597fc22`), plus PostHog dependency lockfile sync (`7c82b7a`).

### Fixed
- **Developments Atomic Unit Sale & Debt-Wipeout Guardrails (`a28f382`)**:
  - Extended `sellDevelopmentUnit` with optional `conveyancerRef` and added atomic `updateDevelopmentUnit` in `developmentSlice.ts`, eliminating the stale React closure overwrite in `src/app/developments/page.tsx` when saving a Conveyancer Ref during `Mark Sold`.
  - Intercepted Status dropdown transitions into `'Sold & Transferred'` to open the pre-populated **Mark Sold** modal (closing the debt-wipeout bypass) and locked the status `<select>` post-transfer.
  - Surfaced `buyerName`, `conveyancerRef`, and `depositHeldZAR` on `'Reserved (OTP Signed)'` and `'Bond Approved / Guarantees Issued'` units with verified POPIA redaction across all committed statuses in `DealRoomViewer`.
- **Supplier Book Parity, Sync & Mobile Polish (`c68b55d`, `9fdb671`, `30a53ea`)**:
  - Added missing `'Paint & Finishes'` category, replaced `AddBOQItemModal.tsx`'s duplicated supplier `<select>` with a deduplicated free-text `<datalist>`, preserved blank `branchLocation` in `mapSuppliers`/`unmapSuppliers`, guarded legacy JSON restores in `importPortfolioJSON` against wiping `INITIAL_SUPPLIERS`, and fixed `390px` mobile modal header title truncation.

## [Portfolio-Wide UXpeak 1-Tap Presets, Compact Ledgers, Search Filters & Section 13sex Eligibility] - 2026-11-22

### Added
- **Cross-Module 1-Tap Presets, Search & Mobile-Safe Ledgers (`fcedf2f`, `233ce24`, `9fb062f`, `9803462`)**:
  - Added 1-tap presets, clickable status KPI filter chips, search bars, and compact Table/Cards view toggles across Opportunity Analyzer (`/analyzer`), Rental Portfolio (`/rentals`), Funding & Capital (`/funding`), Developments (`/developments`), and Tasks (`/tasks`, including `+7d` overdue rollover).
  - Added portfolio-wide SARS Section 13sex 5-unit eligibility aggregation (`src/lib/calculations/sarsTax.ts`).

## [Conditional Multi-Unit Municipal Zoning in Rentals & Drag-Safe Modal Backdrop Dismissal] - 2026-11-22

### Added
- **Rental Municipal Zoning & Multi-Let Consent Engine (`src/lib/calculations/rentalZoning.ts`)**:
  - Added deterministic utilities for progressive disclosure visibility (`shouldShowRentalZoningAccordion`), save-time payload sanitization (`sanitizeRentalZoningForSave`), locale comma-decimal parsing (`parseLocaleDecimal`), South African preset application preserving custom stand erf sizes (`applyRentalZoningPreset`, `isRentalZoningPresetActive`, `createDefaultRentalZoningProfile`), tiered statutory density guardrail evaluation (`evaluateRentalDensityGuardrail`), accordion status chip formatting (`formatRentalZoningAccordionChip`), and compact header badge + tooltip formatting built on `formatZoningTransitionLabel` (`formatCompactRentalZoningPill`).
- **Context-Aware Municipal Zoning Accordion in `RentalFormModal.tsx`**:
  - Placed a collapsible, collapsed-by-default **Municipal Zoning & Multi-Let Consent Rights (Optional)** accordion at the top of Section 3 (`#rental-sec-leases`), displaying a live status chip (`Not Set`, `Res 1 • Consent: 2nd Dwelling`, `Res 3 • As-of-Right`, etc.).
  - Revealed only when `propertyType !== 'Sectional Title Apartment'` and (`formLeases.length > 1` or an existing `zoningProfile` is populated); hidden on 1-unit rentals without zoning and strictly hidden on any `Sectional Title Apartment`.
  - Includes 4 South African quick presets (`Res 1`, `Res 3`, `Res 4`, `Township Infill` with `bg-slate-900 text-white border-slate-900` active highlight), a `Clear Zoning` action, `MunicipalZoningCode` dropdown, 3 multi-let consent checkboxes (`2nd Dwelling / Cottage`, `Student Commune Consent`, `Backyard Micro-Units`), comma-safe `Erf Size (m²)` and `Max Density (du/ha)` inputs, and a non-blocking amber density warning when modeled unit count exceeds the statutory density cap without tiered consent coverage.
  - Omits heavy redevelopment bulk inputs (`FAR`, `Coverage %`, `Max Height Storeys`, `Target Zoning`) while preserving inherited values on properties promoted from `/analyzer`, `/flips`, or `/developments`, and strips `zoningProfile` on save when saved as `Sectional Title Apartment` or cleared.
- **Compact Multi-Unit Zoning Pill in `RentalCardHeader.tsx`**:
  - Renders a compact amber zoning pill (`🏛️ Res 1 (As-of-Right)`, `🏛️ Res 1 ➔ Res 3`, etc.) next to `PropertyTypeBadge` when `property.zoningProfile` is defined and `property.propertyType !== 'Sectional Title Apartment'`, with 390px-safe mobile truncation and a `title` tooltip detailing full zoning transition status, Erf size, statutory density cap, and active consent uses.
- **Drag-Safe Modal Backdrop Dismissal (`src/hooks/useModalBackdropDismiss.ts`)**:
  - Added a shared pointer/click state-machine hook requiring `pointerdown`, `pointerup`, and `click` to all originate directly on the backdrop (`e.target === e.currentTarget`), preventing accidental modal closure when dragging text selections out of form inputs onto the overlay.
  - Wired across all remaining `fixed inset-0` modals in Rentals, Dashboard, Tasks, Batch Import Validation, and the public Tenant Statement portal, with `stopPropagation()` isolation on nested `MeterReadingsModal` sub-modals and in-flight async guards (`cursor-wait`).
- **Unit, AST & Component Regression Suites (`RentalZoningProgressiveDisclosure.test.tsx`, `useModalBackdropDismiss.test.ts`, `modalBackdropDismiss.test.ts`)**:
  - Added 16 rental zoning unit/SSR tests, 6 pointer state-machine unit tests, and 3 AST audit tests covering every `fixed inset-0` modal overlay.

### Fixed
- **New-Rental `zoningProfile` Persistence in `useRentalPortfolio.ts`**: Forwarded `zoningProfile: payload.zoningProfile` inside `handleAddRental` when creating a new rental property so newly onboarded multi-unit rentals persist zoning configuration to Zustand and Supabase cloud sync (`coc_checklist._zoningProfile`) without any new database columns.

### Verified
- Zero TypeScript compile errors (`tsc --noEmit`).
- All 124 test files (1,428 tests) passing with 100% success rate (`vitest run`).
- Production build compilation (`next build`) and built-in browser end-to-end verification across desktop and `390x844` mobile viewports completed with 0 console errors.

## [Production-Readiness Master Audit v2 (P0/P1 Remediation), SARS Section 11(a) Alignment & SEO Icons] - 2026-11-21

### Added
- **Production-Readiness Master Audit v2 (`PRODUCTION_READINESS_AUDIT_V2.md`)**:
  - Completed full-surface delta audit across 4 pillars (Security & POPIA, Database & Cloud Sync Integrity, Bundle & SSR Optimization, Runtime & Storage Performance) and applied all P0 and P1 remediations (`6d73630`, `cdc82cc`).
- **Database Schema Parity v2 & Composite Multi-Tenant Primary Keys (`20261121_schema_parity_v2.sql`, `20261121_composite_primary_keys.sql`)**:
  - Added idempotent SQL migrations covering all missing columns across `profiles` (4 development hurdle/build-rate columns + recreated `public.investor_profiles` view with `WITH (security_invoker = true)`), `opportunities` (37 underwriting, syndication, Section 13sex, and pass-tracking columns), and `suppliers` (4 trade account/CoC columns) (`DB-01`).
  - Migrated legacy portfolio collection tables (`properties`, `flips`, `boq_items`, `funding_sources`, `opportunities`, `tasks`, `suppliers`) to composite `(user_id, id)` primary keys (`onConflict: 'user_id,id'`) so seeded demo IDs (`rental-1`, `flip-1`, etc.) never collide across users (`DB-03`).
  - Synced `src/types/supabase.ts` with all SQL migrations to eliminate schema drift (`DB-04`).
- **Shared HTTP/HTTPS URL Sanitizer (`src/lib/utils/urlSanitizer.ts`)**:
  - Added `sanitizeSafeHttpUrl` enforcing `^https?://` scheme validation across `CloudDriveLinkVault.tsx`, `TenantStatementViewer.tsx` photo vaults, `TenantNoticeModal.tsx`, and `statementEmailTemplate.ts` to block `javascript:`/`data:` stored XSS vectors (`SEC-08`).

### Fixed
- **Pillar 1 — Security Essentials & POPIA Hardening**:
  - **Capability-Token Guarded Tenant Maintenance Intake (`SEC-V2-01`)**: Hardened `submitTenantMaintenanceTicket.ts` and `getTenantReportedMaintenance` to require either an authenticated landlord Supabase session (scoped to `.eq('user_id', user.id)`) or a verified lease capability `statementToken` (with demo fallback only when `statementToken` is unset), replaced full-table scans with targeted queries, stopped mutating `INITIAL_RENTALS` in place, added runtime `category`/`urgency` allowlists, guarded `JSON.parse` calls, and pruned rate-limit maps.
  - **Gemini BYOK Header Transport (`SEC-05`)**: Removed `?key=` query parameter from Gemini requests in `pdfParser.ts`, transmitting keys via the `x-goog-api-key` HTTP header.
  - **Schema Inspection View Hardening (`SEC-V2-02`)**: Enforced `WITH (security_invoker = true)` on `public.schema_columns_inspection` and revoked `anon` access to schema inspection views/RPCs.
  - **Server Action Payload Caps, CRLF Guards & Composite Rate Limits (`SEC-03`, `SEC-V2-03`)**: Enforced a 10 MB PDF attachment cap and email/CRLF validation in `sendStatementEmail.ts`; added message/diagnostics caps and subject CRLF stripping in `sendFeedbackEmail.ts`; keyed `submitDevelopmentComment.ts` rate limits by `${cleanToken}:${clientIp}` with bounded Map eviction across all actions.
  - **PostHog POPIA Telemetry Scrubbing (`SEC-V2-04`)**: Added `buyerName`, `buyer_name`, `propertyTitle`, `property_title`, and `title` to `SENSITIVE_PROPERTY_KEYS` in `posthogClient.ts`.
- **Pillar 2 — Cloud Sync Single-Flight Mutex & Cross-Tab Consistency (`DB-02`, `DB-05`)**:
  - Added an `isPushing` + `pendingRepush` single-flight mutex in `useAutoCloudSync.ts:pushNow()` to prevent overlapping `deleteRecordsNotInPayload` race conditions.
  - Propagated `developments` upsert/fetch errors fail-closed in `migrateToCloud.ts` and `hydrateFromCloud.ts` instead of silently reporting green `'Synced'`.
  - Added cross-tab `window` `storage` and 30s-idle `visibilitychange` rehydration listeners to prevent stale tabs from overwriting newer cloud state.
- **Pillar 3 — Public Route SSR, Sidebar Hook Isolation & Modal Code-Splitting (`SSR-01`, `SSR-02`, `BND-01`)**:
  - Updated `ClientOnly.tsx` to render public marketing/legal routes (`/`, `/welcome`, `/about`, `/privacy`) on the server alongside `/statement` and `/deal-room`.
  - Split `Sidebar.tsx` into a route-guard wrapper and inner `SidebarContent` component so hooks execute unconditionally across public-to-workspace transitions.
  - Converted `DevelopmentProjectModal` on `/developments` to `next/dynamic(..., { ssr: false })`.
- **Pillar 4 — Runtime Render Memoization & `localStorage` Quota Shield (`LS-01`, `LS-02`, `PERF-V2-01`, `PERF-V2-02`)**:
  - Wrapped `getSafeStorage()` in `portfolioMigrations.ts` (and `useAutoCloudSync.ts`) in a quota-safe `try/catch` adapter so browser `QuotaExceededError` exceptions never crash Zustand mutations, and capped fallback `logoBase64` uploads at 200 KB in `settings/page.tsx`.
  - Replaced the blanket `usePortfolioStore()` subscription on `/developments` with atomic selectors and `usePortfolioStore.getState()` action calls, memoized `calculateDevelopmentFinancials` on `/dashboard` and inside `DevelopmentFeasibilitySection.tsx`, and forwarded precomputed `developmentFinancials` in `/proposal`.
- **SARS Section 11(a) Tax Copy & ITR12/ITR14 Schedule Accuracy (`ba02beb`)**:
  - Replaced erroneous `4216` source-code references (which represent Gross Foreign Dividends) across `ConsolidatedTaxCard.tsx`, `ActualVsBudgetKpiStrip.tsx`, and `excelExport.ts` with entity-neutral Section 11(a) deductible bond interest wording, restricting official rental codes `4210` (Profit) and `4211` (Loss) to net taxable rental income/loss.
- **SEO Raster Favicons & JSON-LD Logo (`3ec644a`)**:
  - Added multi-size `.ico` and raster PNG icons (`48x48`, `96x96`, `192x192`), deduplicated `<link rel="icon">` tags in `layout.tsx`, and pointed Organization JSON-LD `logo` to raster `icon-192.png` for Google Rich Results compliance.

## [Open-Day Applicant Tracker, Funder Track Record, BOQ Tranche Sync & Developments Deal Room] - 2026-11-14 to 2026-11-20

### Added
- **Open-Day Rental Applicant & Waitlist Tracker (`a936b14`, `3b62d41`, `afd1968`)**:
  - Added `RentalApplicantsModal.tsx`, contextual turnover/waitlist banners on `RentalCard.tsx`, budget-match scoring, 1-click lease promotion, and `properties.applicants` JSONB cloud sync migration.
- **6-Month Verified Track Record & 20/30/30/20 BOQ Tranche Sync (`8496d09`)**:
  - Added 6-month verified collection track record in `/proposal` and synchronized 20/30/30/20 construction draw schedule tranches with BOQ progress in `/flips` and `/funding`.
- **Viewport-Aware Mobile Dropdown Positioning (`9a7526d`, `9dd7f5a`, `92761e7`)**:
  - Added `useViewportDropdownPosition` across Rentals, Developments, Flips, Tasks, and Analyzer dropdowns to prevent horizontal viewport clipping on 390px mobile screens.
- **Phased Multi-Unit Build-to-Rent (BTR) Graduation & Tembisa 8-Unit Seed (`86bdc02`)**:
  - Added phased unit graduation from `/flips` into active `/rentals` properties with `graduatedUnitsCount` tracking and the Tembisa 8-Unit Backroom Conversion BTR seed project.
- **Developments Public Deal Room, Comment Ledger, 5-Sheet Excel Export & Bankability Guardrails (`872b4dd`, `5ac2fc5`, `8b2da7e`, `eedb30e`)**:
  - Added South African development bankability guardrails, external capability-token `/deal-room/[token]` portal with collaborator comment ledger (`submitDevelopmentComment.ts`), 5-sheet institutional Excel feasibility workbook export, OpenGraph/JSON-LD metadata, `/robots.txt`, `/sitemap.xml`, and root `/welcome` landing route architecture.

## [Context-Aware Progressive Disclosure for Municipal Zoning & Bulk Envelopes] - 2026-11-08

### Added
- **Context-Aware Municipal Zoning Rights & Bulk Envelope Engine**:
  - **Opportunity Analyzer (`/analyzer`) Progressive Disclosure**: Hides the `MUNICIPAL ZONING RIGHTS & BULK ENVELOPE` card completely on Sectional Title non-developments (`strategy !== 'Development' && propertyType === 'Sectional Title Apartment'`), recognizing that sectional units do not hold underlying erf FAR/coverage title. Defaults to collapsed on standard freehold single-unit flips while remaining 1-click expandable, and auto-expands on multi-unit, rezoning-required, or development schemes.
  - **Authoritative Sub-Panel Expansion Synchronization**: Synchronized internal state with `defaultOpen` prop in `ZoningEnvelopeSubPanel.tsx` via `useEffect`, preventing stale expansion states during property type or strategy toggles.
  - **Buy-and-Flip Manager (`/flips`) Header Zoning Badge**: Added a compact, high-ergonomics zoning pill (`🏛️ Residential 1 (As-of-Right)`) next to the erf $m^2$ pill in `FlipProjectHeader.tsx` for qualifying freehold, multi-unit, and build-to-rent projects, complete with hover tooltips detailing FAR, coverage %, storeys, and municipal consent uses.
  - **Add/Edit Flip Modal Progressive Disclosure Drawer**: In `FlipProjectModal.tsx`, added a collapsible `"Municipal Zoning & Multi-Let Consent Rights (Optional)"` section with 4 South African presets (`Residential 1 (As-of-Right)`, `Residential 3 (Townhouses)`, `Residential 4 (High-Density)`, `Township Infill (High-Density)`) and consent use checkboxes (`2nd Dwelling / Cottage`, `Backyard Micro-Units`, `Student Commune`). Strictly hidden when Sectional Title is selected and scrubs `zoningProfile` on save.
- **Unit Test Suite Expansion (`FlipZoningProgressiveDisclosure.test.tsx`)**: Added 11 comprehensive unit tests verifying header badge visibility, modal zoning drawer conditional disclosure, preset selection, consent use toggling, and Sectional Title payload scrubbing.

### Fixed
- **React Rules of Hooks Invariant in `FlipProjectModal.tsx`**: Reordered `useEffect` hook handling the `Escape` key to execute unconditionally above early return guards (`if (!isOpen) return null`), resolving Next.js dev overlay hook count mismatch errors.

### Verified
- Zero TypeScript compile errors (`tsc --noEmit`).
- All 112 test files (1,300 tests) passing with 100% success rate (`vitest run`).

## [Dependencies Update & Framework Patch Releases] - 2026-11-07

### Updated
- Ran `npm update` upgrading runtime and dev dependencies to their latest compatible semver releases:
  - **`@supabase/supabase-js`** (`2.118.0` &rarr; `2.119.0`): Supabase client SDK minor upgrade with full subpackage synchronization across `@supabase/auth-js`, `@supabase/functions-js`, `@supabase/postgrest-js`, `@supabase/realtime-js`, and `@supabase/storage-js` (`2.118.0` &rarr; `2.119.0`).
  - **`zustand`** (`5.0.16` &rarr; `5.1.0`): Global state management minor upgrade with store subscription and selector memoization optimizations.
  - **`lucide-react`** (`1.67.0` &rarr; `1.70.0`): Icon component library update with new icons and SVG rendering improvements.
  - **`posthog-js`** (`1.445.1` &rarr; `1.447.3`): Product analytics and telemetry client update along with `@posthog/core` (`1.62.1` &rarr; `1.64.1`), `@posthog/browser-common` (`0.10.4` &rarr; `0.10.7`), and `@posthog/types` (`1.419.0` &rarr; `1.421.1`).
  - **`html2canvas-pro`** (`2.6.0` &rarr; `2.6.3`): Canvas rasterization and rendering engine patch update for high-fidelity PDF and document export capture.
  - **`tailwindcss`** & **`@tailwindcss/postcss`** (`4.3.4` &rarr; `4.3.5`): Tailwind CSS v4 compiler patch update including `@tailwindcss/node` and native `@tailwindcss/oxide` binary upgrades across all platforms.
  - **`@playwright/test`** (`1.64.1` &rarr; `1.65.0`): Browser end-to-end testing engine upgrade along with `playwright` and `playwright-core` (`1.64.1` &rarr; `1.65.0`).
  - **Build & Transitive Tooling**: `vite` (`8.3.5` &rarr; `8.3.6`), `@babel/runtime` (`7.29.10` &rarr; `7.29.13`), `caniuse-lite` (`1.0.30001820` &rarr; `1.0.30001823`), and `electron-to-chromium` (`1.5.474` &rarr; `1.5.478`).

### Verified
- Zero TypeScript compile errors (`tsc --noEmit`).
- All 109 test files (1,270 tests) passing with 100% success rate (`vitest run`).
- Production build compilation (`next build --webpack`) verified with clean static page generation across all 18 routes.

## [Dependencies Update & Framework Patch Releases] - 2026-11-03

### Updated
- Ran `npm update` upgrading runtime and dev dependencies to their latest compatible semver releases:
  - **`next`** (`16.4.3` &rarr; `16.4.5`): Framework patch update with Turbopack, App Router hydration, and compilation optimizations across `@next/env` and native platform SWC binaries.
  - **`tailwindcss`** & **`@tailwindcss/postcss`** (`4.3.3` &rarr; `4.3.4`): Tailwind CSS v4 compiler patch update including `@tailwindcss/node` and native `@tailwindcss/oxide` binary upgrades across platforms.
  - **`lucide-react`** (`1.66.0` &rarr; `1.67.0`): Icon component library update.
  - **`vitest`** (`5.0.5` &rarr; `5.1.0`): Vitest test runner minor upgrade along with `@vitest/mocker` and `@vitest/spy`.
  - **`posthog-js`** (`1.444.0` &rarr; `1.445.1`): Product analytics client update along with `@posthog/core` (`1.62.1`) and `@posthog/browser-common` (`0.10.4`).
  - **`pdfjs-dist`** (`6.4.299` &rarr; `6.5.438`): PDF parsing and rendering engine update.
  - **Build & Transitive Tooling**: `lightningcss` (`1.32.0` &rarr; `1.33.0`), `@babel/*` (`8.0.10` &rarr; `8.1.0`), `magic-string` (`0.30.21` &rarr; `1.4.5`), `enhanced-resolve` (`5.26.0` &rarr; `5.26.1`), `semver` (`7.8.5` &rarr; `7.8.6`), `baseline-browser-mapping` (`2.11.34` &rarr; `2.11.35`), and `electron-to-chromium` (`1.5.472` &rarr; `1.5.474`).

### Verified
- Zero TypeScript compile errors (`tsc --noEmit`).
- All 87 test files (897 tests) passing with 100% success rate.
- Production build compilation (`next build --webpack`) verified with clean static page generation across all 17 routes.

## [Client-Side iCalendar (.ics) Export & Deep Links] - 2026-10-31

### Added
- **RFC 5545 Calendar Export Engine (`calendarExport.ts`)**: Zero-dependency utility generating compliant iCalendar `.ics` files with CRLF line endings, exclusive all-day `DTEND` dates (`dueDate + 1 day`), priority mappings (`Urgent`=1, `High`=3, `Medium`=5, `Low`=9), RFC 5545 special character escaping, native recurrence rules (`RRULE:FREQ=WEEKLY|MONTHLY|YEARLY` with `INTERVAL=3` quarterly and `UNTIL` bounds), and 9:00 AM `VALARM` reminders.
- **Bulk `.ics` Export (`[ 📅 Export .ics (N) ]`)**: Added an export action in the `/tasks` toolbar that bulk-downloads all currently filtered active tasks into a structured `.ics` file.
- **Per-Task Calendar Quick Actions**: Added a `CalendarPlus` (`Sync`) popover menu to all task cards (in both the Task Ledger and Calendar View's Selected Date Inspector) offering one-click `.ics` download, direct Google Calendar event templates, and Microsoft Outlook 365 / Web compose deep links.
- **Get Started Guide Expansion**: Added feature `05d · Calendar View & .ics Sync` in `getStartedContent.ts` guiding users on monthly view switching, recurring ghost previews, and external calendar synchronization.

## [Task Engine Upgrade: Calendar View, Chronological Sorting & Overdue Triage] - 2026-10-30

### Added
- **Segmented View Switcher**: High-ergonomics toggle on the toolbar allowing one-click switching between `[ 📋 Task Ledger ]` (default) and `[ 📅 Calendar View ]`, with active cross-view filter dropdowns.
- **Interactive Monthly Calendar Grid (`📅 Calendar View`)**: Zero-dependency 7-column Monday-first responsive calendar grid with month navigation (`[◀ Prev]`, `[Today]`, `[Next ▶]`), color-coded priority pills (`Urgent`/`Overdue` in rose, `High` in amber, `Medium`/`Low` in slate, `Completed` in emerald), and overflow counter.
- **Recurring Ghost Projections**: Projection engine (`projectRecurringGhostTasks`) mapping active recurring commitments (Weekly, Monthly, Quarterly, Annually) onto future calendar dates with dashed styling (`border-dashed border-indigo-300`) and dedicated scheduled preview cards, respecting `recurrenceEndDate`.
- **Selected Date Inspector & In-Place Actions**: Interactive right-hand agenda panel displaying full task cards with checkbox toggle, status select, linked entity chip, delete button, quick `[+ Add Task on Selected Date]` modal launcher, and monthly agenda list.
- **Mobile Calendar Adaptations**: Compact priority dot indicators and automatic smooth-scroll to the day inspector upon tapping any calendar cell on mobile viewports (`< md`).

### Changed
- **Strict Chronological Sorting**: Sorted active tasks strictly by `dueDate` ascending (`new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()`), breaking same-day ties by priority weight (`Urgent` → `High` → `Medium` → `Low`), and pinning `Completed` tasks to the bottom of the ledger.
- **Overdue Visual Triage**: Active overdue tasks (`task.status !== 'Completed' && task.dueDate < todayISO`) receive prominent rose left border accents (`border-l-4 border-l-rose-500`) and rose badges (`⚠️ Overdue: DD MMM YYYY`).
- **KPI Card Overdue Counter**: Added a `{overdueCount} overdue` rose sub-badge inside the `Pending Tasks` KPI card when overdue tasks exist.

### Fixed
- **Safe Memory Storage Fallback in Persistence**: Added in-memory fallback storage in `portfolioMigrations.ts` to prevent Node 22+ environments without `--localstorage-file` from crashing during test runs.

### Updated
- Ran `npm update` upgrading runtime and build dependencies to their latest compatible semver releases:
  - **`html2canvas-pro`** (`2.5.2` &rarr; `2.6.0`): Canvas rendering engine minor upgrade.
  - **`lucide-react`** (`1.63.0` &rarr; `1.65.0`): Icon component library update.
  - **`posthog-js`** (`1.441.2` &rarr; `1.444.0`): Product analytics client update (`@posthog/core` `1.62.0`).
  - **`resend`** (`6.35.0` &rarr; `6.36.0`): Transactional email SDK update.
  - **Build & Transitive Tooling**: `@babel/*` (`8.0.10`), `rolldown` (`1.2.16`), `node-releases` (`2.0.62`).

## [Regional Node Benchmarks, Deal Intelligence & POPIA Telemetry] - 2026-10-28

### Added
- **Deterministic Deal Intelligence & Strategy Verdict (`dealIntelligence.ts`, `DealIntelligencePanel.tsx`)**: Multi-strategy evaluation (Rental, Flip, BRRRR) with collapsible verdict panel and automated deal-repair levers (strike bid adjustments, rent uplift targets, rehab trims) benchmarked against 35 South African investment corridors (`investmentNodes.ts`) updated with official 2026/27 statutory municipal tariffs.
- **Deterministic Funding Structurer (`proposalIntelligence.ts`)**: Automated capital-stack structuring recommendations in `/proposal` tailored to deal cashflow coverage, holding duration, and sponsor equity margin.
- **Regional Node Market Benchmark Editor (`NodeBenchmarkEditor.tsx`)**: Settings module for customizing regional yield, cap rate, price-per-$m^2$, and municipal tariff baselines across all 35 SA nodes with CSV/JSON import/export and Supabase cloud sync.
- **Google OAuth & POPIA-Compliant PostHog Telemetry**: Integrated Google OAuth cloud sign-in with query parameter preservation and PostHog client telemetry (`PostHogProvider.tsx`) with statutory POPIA input masking.

## [E2E Test Suite Stabilization & Root Cause Analysis] - 2026-10-23

### Fixed
- **Root Cause Analysis & Spec Alignment across Target Test Suites**:
  - `e2e/cloud-hydration.spec.ts`: Expanded collapsed inline auth accordion (`[data-testid="toggle-cloud-auth-btn"]`) prior to submitting credentials, resolving form input detachment timeouts.
  - `e2e/communal-guarantor-verification.spec.ts`:
    - Updated rental property edit trigger to navigate via the card's secondary actions overflow menu (`button[title="More actions"]` &rarr; `Edit Property`).
    - Aligned guarantor name placeholder selector with current form markup (`input[placeholder*="Parent Name"]`) and expanded lease guarantor accordion (`text=Guarantor / Corporate Sponsor`).
    - Handled collapsible OpEx accordion expansion (`button:has-text("View Itemized OpEx")`) before asserting `Communal / Serviced` line items on both active and pre-seeded communal cards (`rental-4`).
  - `e2e/competitor-upgrades.spec.ts`:
    - Switched to the `Underwriting, Buy Box & SARS Tax` tab in Settings to render Section 5 Buy Box Hurdles & SARS Criteria and VAT-exempt settings.
    - Switched between the `Deal Sourcing Pipeline` and `Deal Calculator` tabs in Analyzer to test deal badges and sensitivity sliders.
    - Interacted with deal card overflow menu (`button[title="More actions"]` &rarr; `Duplicate Scenario`) for scenario cloning.
    - Expanded the Dashboard 5-Card Tax Audit accordion (`button:has-text("Expand 5-Card Tax Audit")`) and targeted exact text for Section 11(a) deductible interest.
    - Opened the top-header `Data & Exports` dropdown on `/rentals` to trigger the `SARS ITR12 Tax Schedule (.xlsx)` export.
  - Zero application code regressions; strict preservation of production business logic and UI components.

## [Dependencies Update] - 2026-10-23

### Updated
- Ran `npm update` upgrading runtime dependencies to their latest compatible semver releases:
  - **`next`** (`16.4.2` &rarr; `16.4.3`): Framework patch update with Turbopack and compilation optimizations.
  - **`lucide-react`** (`1.59.0` &rarr; `1.61.0`): Icon component library update.
  - **`zustand`** (`5.0.15` &rarr; `5.0.16`): Store state management patch release.

## [E2E Workflow Live Browser Verification] - 2026-10-23

### Added
- **Multi-Module End-to-End Browser Workflow Verification**:
  - Live interactive Playwright verification of the complete real estate deal lifecycle with comprehensive audit artifact report (`workflow_verification_report.md`):
    - **Opportunity Analyzer (`/analyzer`)**: Verified modular `Customize Layout` popover drawer and `⚡ Quick Napkin Screen` preset (middle underwriting sections cleanly collapse down to Vacancy/Agent and Mortgage Financing while keeping core Valuation and Results cards pinned). Verified live real-time recalculation of Day-1 Cash outlay (`R 745,326`), Net Cap Rate (`7.1%`), and DSCR (`0.78x`) on the sticky bottom ribbon for *7th Avenue Parktown North* (R 2,400,000 purchase price, R 350,000 rehab, R 24,000/mo rent, 90% LTV bond). Confirmed pipeline save action.
    - **Deal Sourcing Pipeline Triage**: Located candidate deal in the pipeline view, validated Buy Box match badge, calculated built-in equity highlight (`+R 400,000 / +14.3%`), and promoted candidate to `Buy-and-Flip`.
    - **Executive Investor Pitch (`/proposal`)**: Verified active deal selection with strategy/source tags (`[RENTAL • Private Agent]`), configured target pitch terms (`R 600,000` facility, `15% p.a. Fixed Interest`, `Personal Suretyship + 2nd Bond`), and validated interactive `WhatsApp Pitch` generator reflecting holding burn, project outlay, and debt terms.
    - **Capital Funding Ledger (`/funding`)**: Verified `+ Add to Capital Ledger` modal auto-prefilling with exact pitch facility parameters (`R 600,000` at `15% p.a.`), locked facility under *Atlas Private Capital (Pty) Ltd*, and confirmed standby capacity tracking with exact drawn (`R 0`) and undrawn (`R 600,000`) amounts in the debt ledger.

## [Production-Readiness & Performance Overhaul (v1 Audit Remediation)] - 2026-10-19

### Added
- **Database Schema Baseline, Parity & Indexing (`20261001_initial_schema.sql`, `20261020_security_and_popia_fixes.sql`, `20261021_schema_parity.sql`)**:
  - Added B-Tree `user_id` indexes across all 8 core tables, `flip_id` index on `boq_items`, GIN indexes on `leases` and `archived_leases` JSONB columns, standardized `(select auth.uid()) = user_id` RLS policies, and added `province`, `number_of_units`, `floor_area_sqm`, and `meter_registry` columns (`DBSYNC-04`..`DBSYNC-10`).

### Fixed
- **Phase 1 — Security & POPIA Essentials (`836475c`)**:
  - Enforced `WITH (security_invoker = true)` and `REVOKE ALL FROM anon` on `public.investor_profiles` (`SEC-01`).
  - Tokenized `get_public_tenant_statement` (`statementToken` capability lookup with demo fallback), stripped internal vetting scorecards/guarantor contacts from public responses, and added `robots: { index: false, follow: false }` on `/statement/[lease_id]` (`SEC-02`, `SEC-06`, `DBSYNC-03`).
  - Added IP rate limiting (5/hr) and `%PDF-` magic-byte inspection in `sendStatementEmail.ts` (`SEC-03`), HTML escaping in `statementEmailTemplate.ts` (`SEC-07`), and `x-goog-api-key` header transport in `aiClient.ts` (`SEC-05`).
- **Phase 2 — Database & Cloud Sync Integrity (`836475c`)**:
  - Stripped raw BYOK `apiKey` values before cloud upload in `migrateToCloud.ts` (`SEC-04`), added empty-array table-wipe guards (`DBSYNC-01`) and 50-ID chunked positive-set delete reconciliation (`DBSYNC-05`), and purged local Zustand state on `SIGNED_OUT` in `AuthHydrator.tsx` (`DBSYNC-02`).
- **Phase 3 — Bundle & Asset Optimization (`1a97873`)**:
  - Converted SheetJS (`xlsx`), `pdf-lib`, and the PDF statement parser to dynamic runtime imports (`F-01`, `F-02`, `F-03`, `F-06`), code-split 19 route modals across `/rentals` and `/flips` via `next/dynamic(..., { ssr: false })` (`F-05`), and bypassed the `ClientOnly.tsx` mount gate on `/statement/[lease_id]` (`F-04`).
- **Phase 4 — Runtime Performance & Memory Shields (`9b8f783`, `91c048a`)**:
  - Replaced whole-store subscriptions on `/rentals` and `/flips` with atomic selectors and `usePortfolioStore.getState()` calls, memoized `usePortfolioSummary`, stripped `UtilityStatement.rawText` in Zustand `partialize`, and fixed password-reset recovery routing.

## [Opportunity Analyzer & Cross-Module Syndication Underwriting] - 2026-10-16

### Added
- **Multi-Unit & Syndication Underwriting Engine**:
  - Added `numberOfUnits`, `floorAreaSqm`, `isVatInclusiveDeveloperSale`, `tenantPlacementFeePercent`, `annualSpvAdminAuditFeeZAR`, and `refinanceLtvPercent` across `OpportunityDeal`, `AnalyzerDraft`, `FlipProject`, and `RentalProperty`.
  - Rate per square metre ($R/m^2$) benchmarks for bid and open market valuation with division-by-zero guards.
  - Developer off-plan VAT-inclusive toggle automatically setting SARS Transfer Duty to $R\ 0$ (auto-enabled for iGrow Rentals).
  - Monthly amortized tenant placement fee and SPV administration/audit reserves deducted from effective gross income into Net Operating Income (NOI).
  - Debt Service Coverage Ratio (`DSCR`) with cash deal exemption (`dscr: null` -> `"N/A (Cash)"`) and 5-Year Internal Rate of Return (`fiveYearIrrPercent`) with Newton-Raphson / bisection numerical solving.
  - Hybrid BRRRR Refinance Cash-Out metrics (`brrrrRefinanceLoanZAR`, `brrrrCashLeftInDealZAR`, `brrrrEquityExtractedZAR`, and `brrrrPostRefiCashflowZAR`).
- **Strategy-Aware KPI Scoreboard & Progressive Disclosure**:
  - Contextual Row 2 KPI scoreboard in `AnalyzerResultsGrid` dynamically adapting for Rental, Flip, and Hybrid BRRRR strategies.
  - Section 13sex 5-unit SARS threshold hint pill.
  - Live $R/m^2$ badges across Analyzer, Pipeline cards, Flip Project Header, and Rental Card Header.
- **Cross-Module Integration & Cloud Sync**:
  - **Rental Promotion**: Promotes multi-unit opportunities into $N$ individual unit leases, amortizes placement fees into management commission, folds SPV audit fees into maintenance reserves, and retains Section 13sex and BRRRR tags.
  - **Flip Promotion**: Carries over holding costs, municipal valuation, and multi-unit / floor area notes.
  - **Proposal & WhatsApp**: Proposal 20-year wealth projections factor in SPV/placement OpEx; WhatsApp formatter includes multi-unit / $R/m^2$ benchmarks, DSCR, 5-Yr IRR, and Phase 2 BRRRR cash-out models.
  - **Supabase Cloud Sync**: Lossless serialization/deserialization of new underwriting fields inside existing `costs` JSONB column.

## [Dependencies Update] - 2026-10-16

### Updated
- Ran `npm update` upgrading runtime and dev dependencies to their latest compatible semver releases:
  - **`@supabase/supabase-js`** (`2.117.3` &rarr; `2.118.0`): Supabase JavaScript client update and core subpackages (`@supabase/auth-js`, `@supabase/functions-js`, `@supabase/postgrest-js`, `@supabase/realtime-js`, `@supabase/storage-js`).
  - **`next`** (`16.4.1` &rarr; `16.4.2`): Framework patch update including `@next/env` and platform SWC binaries.
  - **`lucide-react`** (`1.57.0` &rarr; `1.58.0`): Icon component library update.
  - **`vitest`** (`5.0.4` &rarr; `5.0.5`): Test runner update and test utilities (`@vitest/mocker`, `@vitest/spy`).
  - **Build & Transitive Tooling**:
    - `baseline-browser-mapping`: `2.11.28` &rarr; `2.11.29`
    - `electron-to-chromium`: `1.5.456` &rarr; `1.5.458`
    - `node-releases`: `2.0.58` &rarr; `2.0.59`

## [Unreleased] - 2026-10-02

### Added
- **Mutation Testing Architecture**: Integrated Stryker Mutator (`@stryker-mutator/core`, `@stryker-mutator/vitest-runner`) configured via `stryker.config.mjs` for Vitest, achieving an 88.17% mutation score on core financial solvers.
- **Property-Based Testing**: Added `fast-check` invariant suites across `maoSolver.test.ts` and `propertyMetrics.vat.test.ts` to mathematically guarantee capital conservation ($\text{outlay} + \text{profit} = \text{exit price}$), monotonicity, and VAT OpEx differentials across arbitrary randomized inputs.
- **PublishLinkGuidanceBanner**: Extracted modular component in `src/components/rentals/PublishLinkGuidanceBanner.tsx` with secure URL path sanitization preventing protocol-relative (`//`) open redirects.

### Fixed
- **Tautological Assertion in Audit Suite**: Replaced circular local-variable calculation (`expect(salePrice - fullCostBasis).toBe(realizedNetProfit)`) in `auditFormulaConsistency.test.ts` with direct calls to `computePortfolioSummary` and dynamic holding cost sensitivity verification.
- **Loose Inequality Bounds**: Tightened wide ±R100k inequalities in `maoSolver.test.ts` (`> 1.7m`, `< 1.9m`) to exact integer assertions (`1_803_106`) and guarded `maoSolver.ts` against negative costs and outlays.
- **Dummy Component Tests**: Replaced hardcoded string comparison test in `TenantStatement.publishPrompt.test.tsx` with full DOM rendering and URL boundary tests.
- **Git Ignore**: Added `/.stryker-tmp/` and `/reports/` to `.gitignore` to prevent test sandbox artifacts from polluting the working tree.

### Updated
- Ran `npm update` updating `@types/node` and `lucide-react` to latest semver patches.
