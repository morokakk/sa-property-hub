# Property Manager Delegation & Commission Invoicing — Read-Only Architecture Audit

**Audit Scope:** Strictly read-only inspection of Supabase migrations/RLS, Cloud Sync, Zustand store & selectors, `/rentals` UI & modals, Tenant Statements, Commission/VAT calculations, Accountant Exports, Task Sync, and POPIA disclosures.  
**Design Goal:** Support multi-owner Property Managers (who may also own personal properties) with a lean schema, minimal UI bloat, strict owner financial privacy, and **zero regression** to Local-Only users.

---

## 1. Executive Summary & Go/No-Go Risks

**Verdict: Conditional GO** — the existing codebase has strong primitives (`composite PK (user_id, id)` on all core tables, pure prop-driven `/rentals` cards, `PaymentModal`/`TenantNoticeModal`/`ComplianceChecklist`, `generateTenantStatementPdf`, and `upsertManagedTask` deterministic reminders), **provided three architectural hazards are eliminated by design before writing any delegation code**:

### Top 3 Go/No-Go Risks & Clean Mitigations

1. **GO/NO-GO RISK #1 — Silent Data Destruction via Whole-Row Cloud Sync Collisions (`useAutoCloudSync` + `migrateToCloud`)**
   - **Evidence:** `src/hooks/useAutoCloudSync.ts:32-46, 243-272` triggers `migrateToCloud()` (`src/lib/db/migrateToCloud.ts:969-1068`) 1.5s after *any* slice mutates (even an unrelated flip or analyzer draft). `migrateToCloud()` has **no dirty tracking and no `updated_at`/version check**; it runs unconditional whole-row `UPSERT`s on all 9 tables, overwriting all 14 JSONB arrays on `public.properties` (`migrateToCloud.ts:339-431, 1000-1002`). Worse, Step 4.9 Deletion Reconciliation (`migrateToCloud.ts:1070-1170`) **hard-deletes** any cloud rows in `public.tasks` or `public.properties` absent from the owner's stale browser tab.
   - **Failure Mode:** Manager B logs a rent payment, maintenance ticket, or "Notify Owner" task. Owner A edits an unrelated flip in a stale browser tab → 1.5s later, Owner A's tab silently wipes Manager B's JSONB payment/ticket AND hard-deletes Manager B's task.
   - **Clean Mitigation:**
     - Manager writes **never** go through `migrateToCloud()`. All manager writes execute via **authenticated Server Actions / Postgres `SECURITY DEFINER` RPCs** performing narrow, atomic JSONB merges (not whole-row replaces) and appending to a dedicated `property_mandate_events` / `owner_notifications` table exempt from `migrateToCloud` Step 4.9 deletion reconciliation.
     - Add a Postgres `BEFORE UPDATE` trigger (or `row_version bigint` / per-JSONB-domain timestamp) + a lightweight `properties` dirty-tracking / merge-before-upsert guard in `migrateToCloud.ts` for mandated properties so an owner's unrelated flip edit cannot clobber `payment_records`, `maintenance_history`, `meter_readings`, `utility_statements`, or `leases` updated by a manager since the owner's last hydration.

2. **GO/NO-GO RISK #2 — Portfolio Contamination & Cross-Client PII Leakage (`usePortfolioStore` + `sa_property_portfolio_hub_v1`)**
   - **Evidence:** `state.rentals` is consumed directly by **18+ non-test files**, including `portfolioSummarySelector.ts:40-56, 181-197` (Net Equity, Gross Asset Value, Bond Debt, SARS Provisional Tax Reserve), `equityAlertsSelector.ts:11-39`, `ActualVsBudgetKpiStrip.tsx:27, 65`, `ConsolidatedTaxCard.tsx:16-25`, `EquityExtractionCard.tsx:25-44`, `proposal/page.tsx:501`, `Sidebar.tsx` / `TopHeader.tsx` exports, and `useRentalPortfolio.ts:40`. Furthermore, `portfolioMigrations.ts:323-342` persists all root slices to a single global `localStorage` key (`sa_property_portfolio_hub_v1`), and `useAutoCloudSync.ts:275-287` rehydrates tabs on `storage` events.
   - **Incidental Existing Bug Found:** In `src/lib/db/hydrateFromCloud.ts:784-786`, `if (!hasRecords) return` exits **before** the `DBSYNC-02` `last_sync_user_id !== user.id` check (`:814-836`). If User A's session expires without `SIGNED_OUT` and a brand-new empty User B logs in, User A's local portfolio leaks into User B's session. (Also `sa_prop_hub_feedback_log` at `submitFeedback.ts:151-167` is not cleared on sign-out.)
   - **Clean Mitigation:** Keep delegated client properties in a **separate, cloud-only, non-persisted store** (`useManagedRentalsStore`, or a `managedRentals: ManagedRentalProperty[]` slice explicitly omitted from `partialize` in `portfolioMigrations.ts:323` and `SYNCED_SLICE_KEYS` in `useAutoCloudSync.ts:32`). Zero selectors, zero tax/equity KPIs, and zero local-only users are affected, and client tenant PII never touches `localStorage`. Fix the `hydrateFromCloud.ts:784` ordering bug concurrently.

3. **GO/NO-GO RISK #3 — Owner Financial Privacy Leak & Statement Payee Confusion**
   - **Evidence:** Raw `public.properties` rows contain **35+ owner-private wealth fields** (`marketValueZAR`, `purchasePriceZAR`, `outstandingBondBalanceZAR`, `bondInterestRatePercent`, `monthlyBondPaymentZAR`, `refinanceHistory`, `taxEntityTypeOverride`, `fundingRequiredZAR`, `primaryFunderName`, `driveVault.otpDocumentUrl`, `notes`, etc.). Simultaneously, all 4 tenant statement surfaces (`TenantStatement.tsx:82, 733-744`, `sendStatementEmail.ts`, `whatsappFormatter.ts:879-1235`, and `get_public_tenant_statement` RPC `20261211:100-141`) assume a single user owns and manages the unit — either leaking the manager's personal bank account (`TenantStatement.tsx`) or routing `full_agent` tenant WhatsApp/EFT payments to the owner (`TenantStatementViewer.tsx:169, 265, 1795-1845`).
   - **Incidental Existing Bug Found:** `20261211_p2_rpc_and_schema_polish.sql:109-143` accidentally dropped the `20261020` POPIA scrubbing of `vettingScorecard`, `guarantorContact`, `deedOfSuretyshipRef`, and `statementToken` from `get_public_tenant_statement` and returns unfiltered `payment_records`/`arrears_write_offs`. Also `submitTenantMaintenanceTicket.ts:216` updates `.eq('id', matchingProp.id)` without `.eq('user_id', matchingProp.user_id)`, which is unsafe under the `20261121` composite PK.
   - **Clean Mitigation:** Never grant managers direct `SELECT` on `public.properties`. Expose delegated properties strictly through a **server-side allow-list RPC** (`get_managed_properties()`) returning a strongly typed `ManagedRentalProperty` DTO with all owner financial fields stripped by SQL projection, and resolve a canonical `StatementIssuerProfile` server-side per mandate (`owner_direct` vs. `agency_trust`).

---

## 2. Database & Sync Architecture Recommendation

### 2.1 Existing Schema Baseline (Verified across 24 Migrations)
- `public.properties` (`20261001`, `20261121_composite_primary_keys`): Composite PK `(user_id, id)`. Strict RLS: `(SELECT auth.uid()) = user_id` on SELECT/INSERT/UPDATE/DELETE. Contains 14 JSONB arrays/objects (`leases`, `archived_leases`, `applicants`, `arrears_write_offs`, `payment_records`, `transactions`, `maintenance_history`, `coc_checklist`, `drive_vault`, `refinance_history`, `utility_statements`, `meter_readings`, `meter_registry`, `ancillary_incomes`) + scalar agency columns (`management_type`, `agency_name`, `agency_commission_percent`, `agency_vat_applicable`, `agency_contact`). **Zero DB triggers exist.**
- `public.profiles` (`20261001`, `20261121_schema_parity_v2`): PK `id uuid DEFAULT auth.uid()`, `user_id uuid NOT NULL`. View `public.investor_profiles` uses `security_invoker = true`. Missing `vat_number`, `is_vat_registered`, and `agency_trust_bank_*` fields needed for SARS Tax Invoices.
- `public.tasks` (`20261001`, `20261121_composite_primary_keys`): Composite PK `(user_id, id)`, strict `user_id = auth.uid()` RLS, synced via whole-table upsert + deletion reconciliation.
- Auth pattern: Client uses `@supabase/supabase-js` (`src/lib/supabaseClient.ts:1-11`, `localStorage` session; no `@supabase/ssr`). Server Actions (`src/app/actions/submitTenantMaintenanceTicket.ts:307-373`) verify `supabase.auth.getUser(accessToken)` passed from client, using `SUPABASE_SERVICE_ROLE_KEY` with `persistSession: false`.

### 2.2 Lean New Schema (2 Tables + 1 Profile Extension — Zero Bloat)

1. **`public.property_mandates`** (Authoritative delegation & billing contract)
   ```sql
   CREATE TABLE public.property_mandates (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
     property_id text NOT NULL,
     manager_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL, -- NULL while invite pending
     manager_email text NOT NULL,
     access_level text NOT NULL CHECK (access_level IN ('ops_manager', 'full_agent')),
     status text NOT NULL CHECK (status IN ('pending', 'active', 'expired', 'revoked')),
     -- Billing & Statement Payee Config
     collection_model text NOT NULL DEFAULT 'owner_direct'
       CHECK (collection_model IN ('owner_direct', 'agency_trust')),
     commission_basis text NOT NULL DEFAULT 'collected_rent'
       CHECK (commission_basis IN ('collected_rent', 'contractual_rent', 'fixed_fee')),
     commission_percent numeric(5,2) NOT NULL DEFAULT 8.00,
     fixed_monthly_fee_zar numeric(12,2),
     vat_applicable boolean NOT NULL DEFAULT true,
     -- Mandate Lifecycle
     starts_at date NOT NULL DEFAULT CURRENT_DATE,
     expires_at date NOT NULL,
     revoked_at timestamptz,
     invite_token text UNIQUE,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now(),
     FOREIGN KEY (owner_user_id, property_id)
       REFERENCES public.properties(user_id, id) ON DELETE CASCADE
   );
   -- Partial unique index: at most 1 active/pending mandate per (owner_user_id, property_id, manager_email)
   ```
   - **RLS on `property_mandates`:**
     - Owner (`(SELECT auth.uid()) = owner_user_id`): full CRUD (create, renew, revoke, adjust scope/terms).
     - Manager (`(SELECT auth.uid()) = manager_user_id`): `SELECT` own mandates + scoped `UPDATE` only via RPC to accept/decline pending invite (matching authenticated `auth.jwt() ->> 'email'`).

2. **`public.mandate_activity_and_notifications`** (Combined Audit Trail + "Notify Owner" Queue — replaces direct writes to `public.tasks`)
   - Columns: `id uuid PK`, `mandate_id uuid FK`, `owner_user_id uuid`, `property_id text`, `actor_user_id uuid`, `kind text CHECK (kind IN ('audit', 'owner_alert', 'commission_invoice'))`, `category text` (e.g., `'payment_logged'`, `'maintenance_escalation'`, `'lease_notice'`, `'mandate_expiring'`), `title text`, `body text`, `payload jsonb`, `status text CHECK (status IN ('open', 'acknowledged', 'resolved'))`, `created_at timestamptz`.
   - **Why a separate table:** Completely bypasses `migrateToCloud.ts:1162-1165` deletion reconciliation on `public.tasks`, gives POPIA Sec 19 immutable audit logging for free, and lets the Owner's client hydrate open `owner_alert` rows into UI notifications or non-destructive tasks (`task-mandate-notify-${id}`).

3. **`public.commission_invoices`** (Phase 3 — Lean Monthly Billing & Owner Disbursement Ledger)
   - Columns: `id uuid PK`, `mandate_id uuid FK`, `owner_user_id uuid`, `manager_user_id uuid`, `property_id text`, `period_month text` (`YYYY-MM`), `invoice_number text UNIQUE` (`INV-YYYYMM-NNN`), `issue_date date`, `collected_rent_zar numeric(12,2)`, `commission_excl_vat_zar numeric(12,2)`, `vat_amount_zar numeric(12,2)`, `total_incl_vat_zar numeric(12,2)`, `disbursements_json jsonb`, `net_owner_payout_zar numeric(12,2)`, `supplier_snapshot jsonb` (name, address, VAT no, bank), `recipient_snapshot jsonb`, `status text CHECK (status IN ('draft', 'issued', 'settled'))`, `created_at timestamptz`.
   - Snapshot columns freeze SARS Sec 20(4) supplier/recipient details at issue time so later profile edits never mutate historic tax invoices.

4. **Minimal `public.profiles` Extension (Phase 3):**
   - Add `is_vat_registered boolean DEFAULT false`, `vat_number text`, and optional `trust_bank_details jsonb` (only needed when an agency collects into a PPRA trust account separate from its operating account).

### 2.3 Redacted Read Path & Collision-Safe Write Path

| Operation | Mechanism | How It Prevents Leaks & Collisions |
|---|---|---|
| **Manager Read (`get_managed_properties`)** | `SECURITY DEFINER` Postgres RPC (`SET search_path = public, pg_temp`) called by authenticated Manager (`auth.uid()`). Joins `property_mandates` where `manager_user_id = auth.uid() AND status = 'active' AND expires_at >= CURRENT_DATE`. | **Never grants Manager `SELECT` RLS on `public.properties`.** Projects an explicit JSONB allow-list (Section 3.1 below) — strips all 35+ owner wealth/bond/tax/funder/note columns and strips `rawText` from `utility_statements`. Resolves `statementIssuerProfile` (Owner vs. Agency Trust) inside the RPC. |
| **Manager Write (`managerMutateProperty` Server Action → Postgres RPCs)** | Authenticated Next.js Server Action verifies `supabase.auth.getUser(accessToken)`, checks active non-expired mandate + `access_level` scope, then calls targeted Postgres RPCs: `mandate_upsert_payment(...)`, `mandate_upsert_maintenance(...)`, `mandate_upsert_meter_reading(...)`, `mandate_upsert_utility_statement(...)`, `mandate_update_lease(...)`, `mandate_notify_owner(...)`. | **Atomic JSONB-key-level mutation** (`jsonb_set` / array element upsert by `id` inside a row-level `SELECT ... FOR UPDATE` lock on `(owner_user_id, property_id)`), stamping `updated_at = now()` and appending an immutable audit entry. Never accepts or touches owner-financial columns. |
| **Owner Cloud Sync Collision Guard (`migrateToCloud.ts`)** | For properties that have an **active mandate** (or globally): (1) track dirty slices in `useAutoCloudSync.ts` so editing a flip/analyzer draft does **not** re-upsert `public.properties`; (2) before upserting a mandated property in `migrateToCloud.ts`, fetch current cloud `updated_at` (or pass `expected_updated_at`) and, if cloud is newer, **merge operational JSONB arrays by item `id` (union + newer-timestamp wins)** instead of overwriting Manager B's rows; (3) exempt `task-mandate-*` from Step 4.9 deletion reconciliation (`migrateToCloud.ts:1162`). | Eliminates the Owner-stale-tab clobber bug with **zero impact** on Local-Only users and minimal diff to `migrateToCloud.ts`. |
| **Sign-Out & Session Isolation** | `useManagedRentalsStore` is non-persisted (in-memory only) and cleared in `useAutoCloudSync.ts:365-380` (`SIGNED_OUT`) and `settings/page.tsx:635`. Also move the `DBSYNC-02` `last_sync_user_id !== user.id` check in `hydrateFromCloud.ts:814` **above** the `!hasRecords` early return at `:784`. | Zero client tenant PII ever written to `sa_property_portfolio_hub_v1`; cross-tab `storage` listener cannot leak Client A into Tab 2 or Manager's own account. |

---

## 3. Component & Slice Reuse Matrix

### 3.1 Server-Side Field Redaction Allow-List (`src/types/index.ts:747-843`)

- **MUST STRIP SERVER-SIDE (Never sent to any Property Manager):**
  - **Valuation, Cost & Debt:** `source` (`:754`), `marketValueZAR` (`:758`), `purchasePriceZAR` (`:759`), `purchaseDate` (`:760`), `outstandingBondBalanceZAR` (`:761`), `bondInterestRatePercent` (`:762`), `loanTermYears` (`:763`), `monthlyBondPaymentZAR` (`:764`), `bondCancellationFeeZAR` (`:765`), `earlyTerminationNoticeGiven` (`:766`), `earlyTerminationPenaltyZAR` (`:767`), `exitCommissionPercent` (`:768`), `extraMonthlyPaymentZAR` (`:769`), `bondPaymentEffectiveDate` (`:770`), `bondRevisionNote` (`:771`).
  - **Exit, BRRRR & Tax:** `actualSalePriceZAR` (`:802`), `netCashProceedsZAR` (`:803`), `soldDate` (`:804`), `exitNotes` (`:805`), `convertedFromFlipId` (`:807`), `convertedFromDevelopmentId` (`:808`), `section13SexEligible` (`:809`), `isBrrrrProperty` (`:810`), `totalEquityExtractedZAR` (`:811`), `totalCapitalDeployedZAR` (`:812`), `refinanceHistory` (`:813`), `taxEntityTypeOverride` (`:820`), `section13sexAnnualShieldZAR` (`:821`), `transactions` (`:831` — contains `bond_interest`/`bond_capital` GL entries).
  - **Private Capital / JV:** `fundingRequiredZAR`..`securityOffered` (`:833-842`).
  - **Private Docs & Free-Text Notes:** `driveVault.masterFolderUrl`, `driveVault.otpDocumentUrl`, `driveVault.titleDeedUrl` (`:89-92, 798`), `notes` (`:800`), `utilityStatements[].rawText` & `municipalValuationZAR` (`:982-983`).
- **OPERATIONAL ALLOW-LIST (`ops_manager` & `full_agent`):**
  - `id`, `title`, `address`, `city`, `province`, `propertyType`, `numberOfUnits`, `floorAreaSqm`, `agmDate`, `leases` (all 24 fields at `:585-611` are tenancy-operational; note `vettingScorecard` is tenant PII covered by POPIA mandate), `archivedLeases`, `applicants`, `managementType`, `agencyName`, `agencyContact`, `monthlyGrossRentZAR`, `paymentRecords`, `arrearsWriteOffs` (read-only), `arrearsOpeningBalanceZAR`, `unpaidUtilityArrearsZAR`, `maintenanceHistory`, `status` (active only; never `'Sold'`), `cocChecklist`, `zoningProfile` (read-only), `utilityStatements` (scrubbed of `rawText` & for `ops_manager` scrubbed of owner levies/disbursement fields `:975-982`), `meterReadings`, `meterRegistry`, `utilityType`, `prepaidVendorName`, `driveVault.ratesBillUrl`.
- **ROLE-GATED (`full_agent` only; stripped for `ops_manager`):**
  - `monthlyLeviesZAR`, `monthlyRatesTaxesZAR`, `annualBuildingInsuranceZAR`, `agencyCommissionPercent`, `agencyVatApplicable`, `monthlyAgentFeeZAR`, `monthlyMaintenanceReserveZAR`, `monthlyCommunalServicesZAR`, `monthlyPrepaidVendingFeeZAR`, `ancillaryIncomes` (if mandate includes commercial billing).

### 3.2 Component & Slice Reuse Matrix

| Component / Module | Reuse Strategy (Prop / Wrapper / New) | Owner-Only Fields/Actions to Gate | Complexity (Low/Med/High) |
|---|---|---|---|
| **Store: `useManagedRentalsStore.ts`** (or non-persisted slice) | **New** (cloud-only, excluded from `partialize` & `SYNCED_SLICE_KEYS`) | Isolates all client properties from `portfolioSummarySelector`, `equityAlertsSelector`, `ActualVsBudgetKpiStrip`, `ConsolidatedTaxCard`, `EquityExtractionCard`, `proposal`, `funding`, `Sidebar`/`TopHeader` exports | **Low** |
| **`src/app/rentals/page.tsx`** | **Wrapper / Segmented Switcher** (`My Portfolio \| Managed for Clients` shown only when authenticated user has ≥1 active mandate) | Hide `ActualVsBudgetKpiStrip`, `Add Rental Property`, `Sold Archive`, `SARS ITR12`, `GL Journal`, `Bulk Import` in Managed view | **Med** |
| **`RentalSummaryKpis.tsx`** → `ManagedRentalSummaryKpis.tsx` | **New** (4 of 5 existing cards are owner-only asset/bond/tax/cashflow) | Replace with: Managed Units, Gross Rent Roll, Occupancy %, Total Arrears, Open Maintenance Tickets | **Low** |
| **`RentalCard.tsx`** (pure props) | **Prop** (`accessMode?: 'owner' \| 'ops_manager' \| 'full_agent'`) | Skip `RentalForecastSection` (`:423`); hide `Refinance (BRRRR)`, `Mark as Sold`, `Delete Property` in overflow menu (`:547-582`); hide/scope `Cloud Vault` tab (`:342`); add `Notify Owner` action | **Low** |
| **`RentalCardHeader.tsx`** (pure props) | **Prop** (`accessMode`) | Hide `BRRRR Asset`, `Refinance Ready (LTV)`, `Equity Recycled`, `purchasePerSqm`/`valuationPerSqm` tooltip (`:96-137, 197-262`); replace Hero Net Cashflow / Market Value / Gross Yield (`:310-358`) with Operational Strip (Gross Rent Roll, Occupancy, Arrears; + Net Operating Disbursement for `full_agent`) | **Med** |
| **`RentalFinancialsTab.tsx`** (pure props) | **Prop** (`accessMode`) | Keep Leases, Notice/Exit, Deposits, Escalations (`:101-282`) & Archived Leases (`:599-676`). For `ops_manager`: hide Cashflow & Tax accordion (`:285-597`). For `full_agent`: show Rent + OpEx disbursements only; strip Bond (`:492-525`), SARS Tax (`:527-561`), and Post-Tax Cashflow (`:563-594`) | **Med** |
| **`RentalPaymentsTab.tsx`** (pure props) | **Prop** (`accessMode`, `issuerProfile`) | Hide `Write Off` (`:424-437`) & `Delete write-off` (`:677-695`) unless owner (impacts SARS bad-debt deduction); pass resolved `issuerProfile` to WhatsApp Statement/Receipt (`:464, 591`) | **Low** |
| **`PaymentModal.tsx`**, **`TenantNoticeModal.tsx`**, **`LeaseInspectionDrawer.tsx`**, **`TenantVettingDrawer.tsx`**, **`ComplianceChecklist.tsx`** | **Direct Reuse** (100% pure props today) | None — simply wire callbacks (`onSave`, `onMarkNotice`, `onFinalizeMoveOut`, `onUpdate`) to scoped Manager Server Actions | **Low** |
| **`MaintenanceModal.tsx`**, **`RentalApplicantsModal.tsx`**, **`MeterReadingsModal.tsx`**, **`PropertyMeterRegistryModal.tsx`** | **Prop / Callback Injection** (currently read `state.rentals.find` & call `usePortfolioStore` mutations directly) | Accept optional `property`, `senderProfile`, and mutation callbacks defaulting to `usePortfolioStore` in owner mode; inject Manager Server Action callbacks in managed mode | **Med** |
| **`TenantStatement.tsx`** & **`TenantStatementViewer.tsx`** (`/statement/[lease_id]`) | **Prop / Callback Injection + RPC Update** (`TenantStatement.tsx:79-89, 595, 685` reads personal `investorProfile` & calls `migrateToCloud` directly!) | Inject `property`, resolved `issuerProfile` (Owner vs. Agency Trust banking/logo/WhatsApp), and `onPublish`/`onAddUtilityStatement` callbacks (never call `migrateToCloud`!). Update `get_public_tenant_statement` RPC (`20261211:100-141`) to resolve active mandate `collection_model` + restore `20261020` POPIA scrubbing | **High** |
| **`RentalFormModal.tsx`** | **New (`ManagedLeaseFormModal.tsx`)** (recommended over gating) | `RentalFormModal.tsx:223-225` initializes default `marketValueZAR: 1800000`, `purchasePriceZAR: 1650000`, `bondBalance: 1100000` into `onSave` — gating risks overwriting owner wealth data. A lean `ManagedLeaseFormModal` reuses `LeaseInspectionDrawer` + `TenantVettingDrawer` cleanly | **Med** |
| **`UnifiedPdfVerificationModal.tsx`** / **`StatementUploadModal.tsx`** | **Wrapper (Utility-Only Mode)** | Hide `'agent'` payout mode, `__NEW__` property creation, and market value/bond fields; pass `targetRentals = managedRentals` + `onAddUtilityStatement` | **Med** |
| **`ProjectTasksModal.tsx`** | **Wrapper / Adapter** | Route managed-property tasks & "Notify Owner" escalations to `mandate_activity_and_notifications` instead of mutating manager's personal `state.tasks` | **Med** |
| **`ExitSaleModal`**, **`RefinanceModal`**, **`RefinanceAuditModal`**, **`SarbPmtModal`**, **`RentalForecastSection`**, **`RentalSoldCard`**, **`StatementReviewModal`**, **`RentalExportDropdown`** (GL/ITR12) | **Do Not Mount** (`accessMode === 'owner'` only) | 100% owner equity, bond, BRRRR, disposal, or SARS tax surfaces | **Low** |

### 3.3 Statement Issuer Resolution Rule (`StatementIssuerProfile`)
Resolve server-side in `get_managed_properties()` and `get_public_tenant_statement(p_lease_id)` based on active mandate `collection_model`:
- **`owner_direct` (typical `ops_manager`):** EFT banking & legal entity = **Owner's `profiles` row**; operational contact/WhatsApp (maintenance/inspection routing at `TenantStatementViewer.tsx:169, 265`) = **Managing Agent's contact** (with owner fallback); email/PDF header attributes `"Managed by {Agency Name} on behalf of {Owner Entity}"`.
- **`agency_trust` (typical `full_agent`):** EFT banking = **Agency Trust Account**; logo, contact & WhatsApp = **Managing Agent's profile**; header attributes `"{Agency Name} (Managing Agent for {Owner Entity})"`. Also align default bank fallback (`'Standard Bank'` in `whatsappFormatter.ts` vs. `'First National Bank (FNB)'` in `TenantStatement.tsx:736, 2373`).

---

## 4. Commission Invoicing & Accounting Integration Map

### 4.1 Current `monthlyAgentFeeZAR` & VAT Flow (and Key Gaps)
- **Precedence (`src/lib/calculations/propertyMetrics.ts:1502-1513`):**
  1. If `managementType !== 'Agency'` → `0`.
  2. Else if `monthlyAgentFeeZAR > 0` → uses static `Math.round(monthlyAgentFeeZAR)` directly.
  3. Else → `Math.round(totalGrossIncomeZAR * (agencyCommissionPercent / 100) * vatMultiplier)` (`1.15` if `agencyVatApplicable !== false` and not `'igrow rentals'`, else `1.0`).
- **Static vs. Collection-Linked:** `monthlyAgentFeeZAR` is **100% static** (computed from contractual gross rent on save/onboarding/move-out via `reconcileMonthlyAgentFeeZAR` at `rentalSlice.ts:30-44`). Neither `src/lib/calculations/arrears.ts` nor `calculatePortfolioActualsVsBudgetYtd()` (`rentals.ts:830-891`) ties commission to actual collected `paymentRecords`. On an arrears month (R 0 collected), Actuals YTD and GL Journal CSV still deduct full budgeted contractual commission.
- **Actuals YTD & `transactions[]` Hook (`rentals.ts:733-794`):** `calculatePortfolioActualsVsBudgetYtd()` already supports `r.transactions` rows with `category === 'agent_commission'`, **but zero UI components currently call `addTransaction()` (`tenantAccountingSlice.ts:291-304`)**. **Caveat:** `rentals.ts:787-794` drops all budgeted fixed OpEx (levies, rates, insurance) for a property if *any* single expense row exists in `r.transactions`! Therefore, posting a settled commission invoice into `r.transactions` requires refining `rentals.ts:787-794` to blend per-category (actuals where logged, budget fallback per missing category) instead of all-or-nothing.

### 4.2 Existing VAT Guardrails & Bugs to Fix Before Invoicing
- **Keep Existing Guardrails:**
  - `generateRentalLongTermProjection()` (`propertyMetrics.ts:1893-1923`) passes `agencyVatApplicable: false` when deriving effective % from already-inclusive `cf.agencyCommissionZAR`.
  - `reconcileImportedRentals()` (`rentalSlice.ts:163-197`) & `UnifiedPdfVerificationModal.tsx:439, 465-467` back-calculate ex-VAT base commission (`* 0.15 / 1.15`) so inclusive iGrow statements are not marked up twice.
- **Bugs Discovered During Audit (Fix in Phase 3):**
  1. **VAT Double-Count in GL Journal CSV (`src/lib/export/csvExport.ts:736`):** `pdfParser.ts:783-805` extracts `agencyCommissionZAR` *already VAT-inclusive* plus embedded `agencyCommissionVatZAR`; `csvExport.ts:736` sums both (`agencyCommissionZAR + agencyCommissionVatZAR`), double-charging 15% VAT.
  2. **Hardcoded GL Tax Type (`csvExport.ts:511`):** `agent_commission` always emits `Tax Type = 'Standard (15%)'`, ignoring `agencyVatApplicable === false` (non-VAT-registered agencies should emit `'No VAT'`).
  3. **Missing Guards in Secondary Consumers:** `computeRentalPropertyMetrics()` (`propertyMetrics.ts:1599-1604`) omits `managementType === 'Agency'` & iGrow guards; `exportITR12TaxReport()` (`excelExport.ts:1202-1211`) omits the `taxYear` filter on `r.transactions` and omits active-lease gross rent; `proposalMetrics.ts:22` skips `managementType` check.

### 4.3 Reusable Print/PDF Engine & SARS Section 20(4) Invoice Gaps
- **Do NOT add a 4th mode into `TenantStatement.tsx` (2,486 lines).** Instead, extract a lean, prop-driven **`CommissionInvoiceModal.tsx`** reusing:
  1. `@media print` A4 isolation CSS (`TenantStatement.tsx:806-865`) and `generateTenantStatementPdf(elementId)` (`src/lib/pdf/generateTenantStatementPdf.ts:427-551` — handles Tailwind v4 `oklch`/`lab` sanitization and returns PDF base64 + data URI).
  2. Structured letterhead, 2-column metadata grid, 4-column schedule table, and EFT banking card (`TenantStatement.tsx:1254-1355, 1533-1600, 2342-2405`).
- **SARS VAT Act Section 20(4) Mandatory Fixes for Commission Invoices (> R 5,000):**
  1. Prominent **"TAX INVOICE"** header (or **"INVOICE"** when manager `isVatRegistered === false`).
  2. **Supplier (Agency) Legal Name, Physical Address & 10-digit VAT Number** (`profiles.vat_number` + rendering `physical_address`, which exists on `InvestorProfile:1104` but is currently omitted in `TenantStatement.tsx`).
  3. **Recipient (Owner) Legal Name, Physical Address & VAT Number** (if VAT-registered).
  4. **Serialized Unique Invoice Number** (`INV-YYYYMM-NNN` from `commission_invoices`) + explicit **Date of Issue**.
  5. **Cent-accurate VAT math:** Use `Math.round(val * 100) / 100` (fixing the integer `Math.round(baseRent * 0.15)` truncation at `TenantStatement.tsx:336`).
  6. **Two-Part Statement Layout (for `agency_trust`):** Part A = **Tax Invoice** (Collected Rent × Commission % + 15% VAT + optional Placement/Admin fee); Part B = **Owner Disbursement Reconciliation** (`Gross Rent Collected − Commission Incl. VAT − Approved Disbursements [Levies/Rates/Repairs] = Net EFT Payout to Owner`).

### 4.4 Accounting Export Hooks (Owner vs. Manager Books)
- **Owner Books (Existing):**
  - `buildAccountantJournalRows()` (`csvExport.ts:488-869`): Hook settled `commission_invoices` (for the Owner) directly as `ACT` `Agent Commission Expense` (DR) with `Tax Type = invoice.vatApplicable ? 'Standard (15%)' : 'No VAT'`, avoiding the `r.transactions` fixed-OpEx wipeout.
  - `exportITR12TaxReport()` (`excelExport.ts:1131-1312`): Sum settled `commission_invoices` within the selected `taxYear` into `Agent Commission / Management Fees` (falling back to contractual budget only for uninvoiced months).
- **Manager Books (Phase 3 Add-On — Separate CSV Export on Managed View):**
  - Optional `Manager Commission Register CSV`: exports `Invoice No`, `Issue Date`, `Owner`, `Property`, `Period`, `Collected Rent`, `Commission (Excl. VAT)`, `Output VAT (15%)`, `Total (Incl. VAT)`, `Net Owner Payout`, `Status` — cleanly separated from the user's personal landlord GL Journal.

---

## 5. Pillar E — Mandate Expiry, Tasks & POPIA Checklist

- **30-Day Mandate Expiry Alerts (`taskSync.ts` & `UpcomingDeadlines.tsx`):**
  - Add `'task-mandate-expiry-'` to `AUTO_SYNCED_TASK_PREFIXES` (`src/lib/store/utils/taskSync.ts:38-51`) and add `syncMandateExpiryTasks(tasks, mandates)` using `upsertManagedTask()` (`:376-447`, preserving snoozes & completion audit history) with deterministic ID `task-mandate-expiry-${mandate.id}`, `dueDate = clampToToday(shiftIsoDate(expiresAt, -30))`, `priority: daysLeft <= 7 ? 'Urgent' : 'High'`, `linkedEntity: { type: 'rental', id: propertyId, name: propertyTitle }`.
  - Add `'mandate'` to `DeadlineItem['type']` in `src/components/dashboard/UpcomingDeadlines.tsx:33` and surface mandates expiring within `<= 30` days (`isUrgentDispute: daysLeft <= 7` so critical expiries surface in the top-3 card).
- **"Notify Owner" Escalation Tasks:**
  - Manager submits via `mandate_notify_owner` Server Action → inserts into `public.mandate_activity_and_notifications` (`kind = 'owner_alert'`) + optional Resend email alert. Owner's dashboard/tasks view renders open alerts and (if converted to a tracked task) uses prefix `task-mandate-notify-${id}` exempt from `migrateToCloud.ts:1162` deletion reconciliation.
- **Required POPIA Updates (`src/app/privacy/page.tsx`):**
  - Update `LAST_UPDATED` (`:35`), Pillars 3–4 (`:210-233`), Section 1A (`:316-334` — clarify mandatory Cloud Sync for delegated properties & zero `localStorage` caching of client PII), Section 1B (`:336-368` — Managing Agent & mandate metadata), **Section 1E (`:395-426` — tri-party POPIA framing: Owner = Responsible Party, Managing Agent = Authorized Operator under Owner's mandate, Moremela = Sub-Operator)**, Section 2 (`:449-482`), Section 3 (`:485-557` — Owner-initiated mandate sharing & Resend mandate/owner alerts), Section 4 (`:560-591`), Section 5 (`:594-618` — 5-year PPRA/TAA audit & invoice retention), Section 6 (`:621-652` — mandate-scoped RLS replacing single-user-only claim), and Section 8 (`:669-706` — mandate revocation preserves Owner data).

---

## 6. Refined Phased V1 Requirements

### Phase 0 — Prerequisite Hardening (Small, Zero-UI-Risk Prep)
- Fix `hydrateFromCloud.ts:784` (`DBSYNC-02` cross-user guard before `!hasRecords` return).
- Fix `submitTenantMaintenanceTicket.ts:216` (include `.eq('user_id', matchingProp.user_id)` on update).
- Restore `20261020` POPIA scrubbing of `vettingScorecard`/`guarantorContact`/`statementToken` in `get_public_tenant_statement` (`20261211` regression).
- Add slice-level dirty tracking in `useAutoCloudSync.ts` so non-rental edits never re-upsert `public.properties`.

### Phase 1 — Mandates + Redacted Read/Ops View + Expiry & POPIA
- **Database:** Migration adding `public.property_mandates`, `public.mandate_activity_and_notifications`, and `get_managed_properties()` `SECURITY DEFINER` allow-list RPC.
- **Owner UI:** Compact **"Delegate / Managing Agent"** modal on `/rentals` card overflow menu (invite by email, choose `ops_manager` vs. `full_agent`, `owner_direct` vs. `agency_trust`, commission % / VAT, expiry date; view active/pending mandates; 1-click Revoke/Renew).
- **Manager UI:** Non-persisted `useManagedRentalsStore`, `My Portfolio | Managed for Clients` switcher on `/rentals` (hidden if 0 mandates — zero clutter for non-managers), `ManagedRentalSummaryKpis`, and `accessMode` gating on `RentalCard`, `RentalCardHeader`, `RentalFinancialsTab`, and `RentalPaymentsTab`.
- **Deadlines & Compliance:** 30-day Expiring Mandate alerts in `taskSync.ts` + `UpcomingDeadlines.tsx`, and updated tri-party POPIA disclosures in `src/app/privacy/page.tsx`.

### Phase 2 — Scoped Manager Writes + Statement Issuer Resolution + "Notify Owner"
- **Safe Write RPCs & Server Actions:** Scoped atomic JSONB RPCs for Payment Logging (`PaymentModal`), Maintenance Tickets (`MaintenanceModal`), Meter Readings (`MeterReadingsModal` / `PropertyMeterRegistryModal`), Compliance CoCs (`ComplianceChecklist`), Utility Statement Upload (utility-only mode), Tenant Notice/Move-Out (`TenantNoticeModal`), Applicants (`RentalApplicantsModal`), and a clean `ManagedLeaseFormModal`.
- **Sync Collision Safety:** Merge-before-upsert guard in `migrateToCloud.ts` for properties with an active mandate (union operational JSONB arrays by item `id` when cloud `updated_at` > last hydrated timestamp).
- **Statement Issuer Resolution:** Resolve `StatementIssuerProfile` (`owner_direct` vs. `agency_trust`) across `TenantStatement.tsx` (removing its direct `migrateToCloud` calls), `sendStatementEmail.ts`, `whatsappFormatter.ts`, and `get_public_tenant_statement` / `TenantStatementViewer.tsx`.
- **Notify Owner:** Manager escalation button on managed cards/modals writing to `mandate_activity_and_notifications` (with Owner inbox badge & 1-click Resolve).

### Phase 3 — Monthly Commission Invoicing, Owner Disbursement & Accounting Hooks
- **Schema & Profile:** Add `is_vat_registered`, `vat_number`, `trust_bank_details` to `public.profiles` + Settings UI; add `public.commission_invoices` with serialized `INV-YYYYMM-NNN` numbering.
- **Collection-Linked Calculator & Print Modal:** Pure helper computing monthly commission from actual `paymentRecords` collected in `periodMonth` (with `contractual_rent` / `fixed_fee` options) and cent-accurate 15% VAT; standalone `CommissionInvoiceModal.tsx` reusing `generateTenantStatementPdf` and SARS Sec 20(4) Tax Invoice + Owner Disbursement Statement layout.
- **Accounting Fixes & Hooks:** Fix `csvExport.ts:736` (iGrow VAT double-count) and `csvExport.ts:511` (respect `agencyVatApplicable`), fix `excelExport.ts:1202` (`taxYear` filtering), wire settled `commission_invoices` into Owner GL CSV / ITR12 & `ActualVsBudgetKpiStrip` (with per-category fallback), and add a separate Manager Commission Register CSV export.

### Explicit "Out of Scope for V1" Boundaries
- **No full multi-user agency workspaces / RBAC teams** (e.g., agency admins assigning sub-agents/bookkeepers); V1 models 1:1 Owner ↔ Managing Agent user mandates.
- **No automated bank feeds, Debit Order / PayShap / DebiCheck collection, or Trust Account double-entry ERP** (PPRA Section 54 trust audit ledgers remain in dedicated agency accounting software; V1 exports clean CSVs + PDFs).
- **No Supabase Realtime live cursors/CRDTs** (scoped RPCs + refresh-on-focus + merge-before-upsert cover concurrent edits cleanly without Realtime infrastructure complexity).
- **No delegation of Flips, Developments, Funding, Analyzer, or Proposal Pitch Decks** (strictly scoped to active Rental operations).
- **No automated e-signature PDF mandate contracts** (digital acceptance with timestamped audit trail in `property_mandates` is sufficient for V1; formal PPRA written mandates remain uploaded/stored externally).
- **Zero Local-Only regression:** Local-Only users see zero new UI chrome, zero mandatory sign-up prompts, and zero changes to `sa_property_portfolio_hub_v1`.
