# Dedicated Accountant Workbench (`/accountant`) — Strictly Read-Only Codebase Audit

**Audit Date:** 2026-12-29  
**Repository:** `c:/Users/morok/OneDrive/L and M trading`  
**Mode:** Strictly Read-Only Audit (only deliverable created: `ACCOUNTANT_WORKBENCH_AUDIT.md`)  
**Architecture Verdict:** **GO — with 6 targeted mitigations** before enabling live accountant access.

---

## Locked V1 Product Boundaries & Resolved Design Decisions

1. **Dedicated Workbench Route (`/accountant`):** Table-first, strictly **read-only** financial workspace. No edit-locked flags retrofitted across `/rentals`, `/flips`, `/developments`, or `/funding`.
2. **Entire Financial Portfolio Shared in V1:** Rentals financials, Flips & BOQs, Developments, Funding & Debt, Tax Profile, and Owner/Manager Commission Invoices. Module-scoped invites deferred to V2 (POST-28).
3. **Single Export Toggle:** Engagement-level `allow_exports boolean DEFAULT true`. Accountants can **never** download Full JSON Backups (`.json`) or trigger tenant statements/emails.
4. **No Organisation / Firm RBAC:** Strictly 1:1 `owner_user_id ↔ accountant_user_id` link.
5. **Clean Multi-Hat Separation:** Single login may simultaneously act as Owner (`usePortfolioStore`), Property Manager (`/rentals` → `useManagedRentalsStore`), and Accountant (`/accountant` → `useAccountantWorkbenchStore`), with zero `localStorage` persistence for client books.
6. **No Accountant Edits (Query Feedback Loop Only):** Context-anchored financial queries (`needs_owner` → `owner_replied` → `cleared`) with optional 1-click push to `/tasks`.
7. **Zero Local-Only Regression:** Unauthenticated / Local-Only users and signed-in users with 0 accountant engagements see zero extra sidebar links, header buttons, or settings clutter.
8. **Resolved via `/grill-me` Design Alignment:**
   - **Prior Closed SA Tax-Year Parity:** Full prior-FY parity in `exportITR12TaxReport` and `buildAccountantJournalRows` (strict FY scoping of `transactions[]` / `arrearsWriteOffs[]`, include `Sold` properties overlapping `fyKey`, pro-rate budget fallbacks to months owned in `fyKey`, roll bond amortisation back from today rather than `asOf`).
   - **Tax Entity Filter Normalization:** Pure UI/selector normalization with zero DB schema churn (`All Entities`, `Company (27%)`, `Individual` grouping `'Individual (45%)'` + `'Individual'`, `Trust`, `Pre-Tax`; inherit `investorProfile.defaultTaxEntityType`; display unlinked `FundingSource` rows under a labelled `"Portfolio / Unlinked Facilities"` group).
   - **POPIA Minimization Posture:** Keep `leases[].tenantName` (rent roll / arrears / bad-debt schedules) and `profiles.registration_or_id` (ITR12/ITR14 entity header); strip tenant phone/email, `archived_leases` contact/vetting/token fields, `properties.applicants[]`, `drive_vault` URLs, `developments.comments_ledger`, `developments.share_token`, `developments.units[].conveyancerRef`, funder contact notes/phones, and owner bank `account_number`.
   - **Invite Route & PostHog Scrubbing:** Dedicated `/invite/accountant/[token]` route + dedicated `get_public_accountant_invite_preview(p_token)` RPC + `robots: { index: false, follow: false }` + harden `INVITE_ROUTE_REGEX` in `src/lib/analytics/posthogClient.ts:17`.
   - **Owner UI Placement:** **"Accountant Access"** card in `/settings` Tab 2 (`Underwriting, Buy Box & SARS Tax`), rendered only when signed in; **"Accountant Queries & Export Audit"** drawer trigger + unread badge in `TopHeader.tsx` (strictly conditional on `ownerAccountantEngagements.length > 0 || unreadAccountantQueryCount > 0`) and inside the `/settings` card.
   - **Optional Expiry & Query Email Pings:** Nullable `expires_at date DEFAULT NULL` (ongoing until revoked; presets: `Ongoing` / `90 Days (Tax Season)` / `1 Year`), 30-day alerts in `taskSync.ts` & `UpcomingDeadlines.tsx` when `expires_at IS NOT NULL`, optional rate-limited Resend email pings (5 / 15 min via `public.consume_rate_limit`), and server-logged export audit events via `SECURITY DEFINER` RPC.

---

## 1. Executive Summary & Go/No-Go Risks

The codebase already has a battle-tested delegation architecture in the Property Manager suite (`property_mandates`, `mandate_activity_and_notifications`, allow-list `SECURITY DEFINER` RPCs, composite `(user_id, id)` primary keys, non-persisted `useManagedRentalsStore`, and Postgres sliding-window rate limiting). The core calculation and CSV/Excel engines are **almost entirely pure**. However, **6 Go/No-Go risks** must be mitigated in V1:

| # | Severity | Risk | Evidence (`file:line`) | Clean V1 Mitigation |
|---|---|---|---|---|
| 1 | **P0 (Tax Accuracy)** | **Prior-FY Tax & GL Journal Leakage:** `exportITR12TaxReport` sums **all-time** `transactions[]` and `arrearsWriteOffs[]` (ignoring `taxYear`) and excludes `status === 'Sold'` rentals. `buildAccountantJournalRows` rolls bond amortisation back from `asOf` instead of today, misstating historical interest vs. principal splits for closed years (e.g., `FY2026`). | `src/lib/export/excelExport.ts:1243, 1250, 1286`<br>`src/lib/export/csvExport.ts:754-774, 936-940` | Add strict `fyKey` date scoping, include `Sold` properties overlapping `fyKey`, pro-rate budget fallbacks to months owned in `fyKey`, and accept `referenceToday?: Date` (default `new Date()`) for bond rollback. |
| 2 | **P0 (Security / POPIA)** | **PostHog Multi-Segment Invite Token Leak:** `INVITE_ROUTE_REGEX` currently matches only a single segment after `/invite/`. On `/invite/accountant/<token>`, it would replace `"accountant"` with `[redacted_token]` and **leak the raw invitation token** to PostHog EU Cloud. | `src/lib/analytics/posthogClient.ts:17, 75-80, 103-112, 124-143` | Update regex to `/(\/invite\/(?:accountant\/)?)([^/?#]+)/gi` and extend `isInvitePathname` + unit tests before shipping `/invite/accountant/[token]`. |
| 3 | **P0 (POPIA / Secrets)** | **Internal JSONB Packing & Over-Exposure:** Multiple domain fields are packed inside JSONB columns (`_zoningProfile` & `_exitMeta` inside `properties.coc_checklist` / `flips.coc_checklist` / `developments.approvals`, `_commentsLedger` inside `flips.coc_checklist`, `_defaultBondCancellationFeeZAR` inside `profiles.analyzer_draft`). A naive column copy in SQL would expose secrets, `analyzer_draft`, `comments_ledger`, or tenant PII. | `src/lib/db/migrateToCloud.ts:467-477, 562-571, 646-655, 719`<br>`src/lib/db/hydrateFromCloud.ts:104-105, 169, 306-310, 387`<br>`supabase/migrations/20261219_fix_get_managed_properties_zoning_profile.sql:55-64` | Project every table inside `get_accountant_client_portfolio()` using explicit allow-list `jsonb_build_object(...)` + strip internal `_` keys, `ai_settings`, `analyzer_draft` (extracting only `_defaultBondCancellationFeeZAR`), banking `account_number`, contact fields, `notes`, and `drive_vault`. |
| 4 | **P1 (Scope Leak)** | **Unbought Deal Pipeline Leakage in Master Excel Export:** `buildPortfolioWorkbook` and `buildAssumptionsAndGuideSheet` unconditionally emit the **`Pipeline Deals`** sheet and mention `opportunities` metadata. | `src/lib/export/excelExport.ts:182-184, 292, 345, 990, 1121` | Add `includePipeline?: boolean` (default `true`) to `ExportPortfolioData`; when `false`, omit the `Pipeline Deals` sheet, cover-sheet row, and tab-guide entry, and pass `opportunities: []` from `/accountant`. |
| 5 | **P1 (UX / Reporting)** | **Tax Entity Enum Drift:** `InvestorProfile`, `RentalProperty`, and `FlipProject` use `'Company (27%)' \| 'Individual (45%)' \| 'Pre-Tax'`, whereas `DevelopmentProject` uses `'Company (27%)' \| 'Individual' \| 'Trust'`, and `FundingSource` has no tax entity field. | `src/types/index.ts:484, 843, 1140, 1389, 1437` | Normalize in a pure selector helper for V1 (zero DB churn). Group `'Individual (45%)'` + `'Individual'` under `Individual`; inherit `investorProfile.defaultTaxEntityType`; show unlinked `FundingSource` rows separately. |
| 6 | **P1 (Isolation)** | **Multi-Hat `localStorage` & Session-Switch Contamination:** Client financial books must never enter `sa_property_portfolio_hub_v1` or linger across sign-out / account switch (note `resetManagedPortfolio()` is currently wired in **4** places across 3 files). | `src/hooks/useAutoCloudSync.ts:356-368, 570-585, 625-628`<br>`src/app/settings/page.tsx:657-660`<br>`src/lib/db/hydrateFromCloud.ts:867, 934`<br>`src/lib/store/useManagedRentalsStore.ts:92` | Mirror `useManagedRentalsStore` with a standalone non-persisted `useAccountantWorkbenchStore` and call `resetAccountantWorkbench()` at all 4 reset hooks alongside `resetManagedPortfolio()`. |

---

## 2. Supabase Schema & RPC Blueprint (Pillar A)

### 2.1 Core Financial Table Inventory (Verified Composite PKs & FKs)

Per `supabase/migrations/20261121_composite_primary_keys.sql:10-37` and `src/types/supabase.ts`:

| Table | Primary Key | Relevant Foreign Keys / Notes | Include in V1 RPC? |
|---|---|---|---|
| `public.properties` | `(user_id, id)` | Referenced by `property_mandates(owner_user_id, property_id) ON DELETE CASCADE`. Packs `_zoningProfile` and `_exitMeta` inside `coc_checklist` (`migrateToCloud.ts:562-571`). | **Yes** (allow-listed; includes `status = 'Sold'` for prior-FY ITR12) |
| `public.flips` | `(user_id, id)` | Parent of `boq_items`. Packs `_zoningProfile`, `_graduatedUnitsCount`, `_linkedRentalPropertyId`, `_exitMeta`, and `_commentsLedger` inside `coc_checklist` (`migrateToCloud.ts:646-655`). | **Yes** (allow-listed; strip `_commentsLedger`) |
| `public.boq_items` | `(user_id, id)` | Composite FK `(user_id, flip_id) REFERENCES public.flips(user_id, id) ON DELETE CASCADE`. Nested back into each projected flip's `boq[]` inside the RPC. | **Yes** (allow-listed) |
| `public.developments` | `(user_id, id)` | Packs `_zoningProfile` inside `approvals` (`migrateToCloud.ts:719`). Stores `boq_items`, `soft_costs`, `units`, `comments_ledger`, `share_token` as JSONB/text. | **Yes** (allow-listed; strip `comments_ledger`, `share_token`, `conveyancerRef`) |
| `public.funding_sources` | `(user_id, id)` | No FK to `properties`/`flips` (`linked_deal_id` is soft text). Includes `drawn_amount_zar` (`20261231_clean_sweep_batch1_db_fixes.sql`). | **Yes** (allow-listed; strip contact PII & `notes`) |
| `public.profiles` | `id` (`user_id` = `auth.uid()`) | View `public.investor_profiles` mirrors it. Stores `ai_settings` and `analyzer_draft` (packing `_defaultBondCancellationFeeZAR`). | **Yes** (tax & entity header only) |
| `public.mandate_activity_and_notifications` | `id uuid` | FK `mandate_id REFERENCES public.property_mandates(id) ON DELETE CASCADE`. Stores `kind = 'commission_invoice'` JSONB `payload`. | **Yes** — **both** roles (see below) |
| `public.opportunities` | `(user_id, id)` | Unbought `/analyzer` deal pipeline. | **NO — MUST EXCLUDE** |
| `public.tasks` / `public.suppliers` / `public.auction_listings` / `public.user_feedback` | `(user_id, id)` / `id` | Operational / non-financial / pipeline data. | **NO — EXCLUDE** |

#### Commission Invoices Verification (Owner Expense vs. Manager Income)
Verified via `src/app/actions/commissionInvoices.ts:211-238` and `src/lib/export/excelExport.ts:1382-1399`:
- **`ownerCommissionInvoices` (deductible property expenses):**
  ```sql
  WHERE kind = 'commission_invoice'
    AND owner_user_id = v_owner_id
    AND status IN ('acknowledged', 'resolved')
  ```
  *(Matches `excelExport.ts` / `csvExport.ts` precedence: only approved or paid invoices count as deductible expenses.)*
- **`managerCommissionInvoices` (taxable agency income when the client is also a Property Manager):**
  ```sql
  WHERE kind = 'commission_invoice'
    AND actor_user_id = v_owner_id
  ```
  *(Returns all statuses `open` / `acknowledged` / `resolved` so the Tax & Commission summary can show accrual vs. cash/payments basis identically to `summarizeManagerCommissionLedger` in `excelExport.ts:1383-1399`.)*
- **Redaction on projected commission invoice `payload`:** Strip `issuerSnapshot.accountNumber`, `issuerSnapshot.branchCode`, `issuerSnapshot.swiftCode`, `issuerSnapshot.bankName`, `issuerSnapshot.accountHolder`, `issuerSnapshot.remittanceInstructions`, and `managerEmail` if not required on the read-only tax table; keep `invoiceNumber`, `billingMonth`, `propertyTitle`, `commissionBasis`, `commissionPercent`, `fixedMonthlyFeeZAR`, `commissionBaseZAR`, `collectedRentZAR`, `vatApplicable`, `collectionModel`, `commissionExclVatZAR`, `vatAmountZAR`, `totalCommissionInclVatZAR`, `netDisbursementToOwnerZAR`, `settlementDirection`, `paymentReference`, `acknowledgedAt`, `settledAt`, and `issuerSnapshot.{entityName, tradingAs, registrationOrId, physicalAddress, email, contactNumber}` so `CommissionInvoicePrintModal` can render clean read-only Tax Invoices (`TAX INVOICE` / `COMMISSION INVOICE`).

### 2.2 PostgreSQL DDL Blueprint (New Migration: `supabase/migrations/20270102_accountant_workbench.sql`)

Follows `20261216_property_mandates_and_rpc.sql` and `20261226_harden_mandate_rls_and_disambiguate_rpcs.sql` conventions verbatim:

```sql
-- 1. public.accountant_engagements (1:1 Owner <-> Accountant link)
CREATE TABLE IF NOT EXISTS public.accountant_engagements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  accountant_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  accountant_email text NOT NULL CHECK (
    accountant_email = lower(trim(accountant_email))
    AND length(trim(accountant_email)) > 3
  ),
  firm_label text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'expired', 'revoked')),
  allow_exports boolean NOT NULL DEFAULT true,
  expires_at date DEFAULT NULL, -- NULL = ongoing until revoked (optional expiry)
  revoked_at timestamptz,
  invite_token text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_acct_not_self CHECK (accountant_user_id IS NULL OR accountant_user_id <> owner_user_id)
);

-- At most 1 pending/active engagement per (owner, accountant_email)
CREATE UNIQUE INDEX IF NOT EXISTS idx_acct_engagements_unique_active_email
  ON public.accountant_engagements (owner_user_id, lower(accountant_email))
  WHERE status IN ('pending', 'active');

CREATE INDEX IF NOT EXISTS idx_acct_engagements_owner ON public.accountant_engagements (owner_user_id, status);
CREATE INDEX IF NOT EXISTS idx_acct_engagements_acct_status ON public.accountant_engagements (accountant_user_id, status);
CREATE INDEX IF NOT EXISTS idx_acct_engagements_email_status ON public.accountant_engagements (lower(accountant_email), status);

ALTER TABLE public.accountant_engagements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.accountant_engagements FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accountant_engagements TO authenticated;

-- Owner full CRUD on own engagements; Accountant SELECT on assigned or matching pending email
CREATE POLICY acct_engagements_owner_all ON public.accountant_engagements
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = owner_user_id)
  WITH CHECK ((SELECT auth.uid()) = owner_user_id);

CREATE POLICY acct_engagements_accountant_select ON public.accountant_engagements
  FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = accountant_user_id
    OR (
      status = 'pending'
      AND lower(accountant_email) = lower(coalesce((SELECT auth.jwt() ->> 'email'), ''))
    )
  );

-- 2. public.accountant_queries_and_activity (Queries + Server-Logged Export Audit)
CREATE TABLE IF NOT EXISTS public.accountant_queries_and_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id uuid NOT NULL REFERENCES public.accountant_engagements(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('query', 'export_audit', 'engagement_audit')),
  entity_type text CHECK (
    entity_type IS NULL OR entity_type IN ('portfolio', 'rental', 'flip', 'development', 'funding', 'commission_invoice', 'tax')
  ),
  entity_id text,
  entity_label text,
  tax_year text, -- e.g. 'FY2026'
  title text NOT NULL,
  body text,
  owner_reply text,
  owner_replied_at timestamptz,
  cleared_at timestamptz,
  status text NOT NULL DEFAULT 'needs_owner' CHECK (status IN ('needs_owner', 'owner_replied', 'cleared', 'logged')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_acct_activity_owner_kind_status
  ON public.accountant_queries_and_activity (owner_user_id, kind, status);
CREATE INDEX IF NOT EXISTS idx_acct_activity_engagement_created
  ON public.accountant_queries_and_activity (engagement_id, created_at DESC);

ALTER TABLE public.accountant_queries_and_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.accountant_queries_and_activity FROM anon;
-- Mirror 20261226 hardening: NO direct INSERT/UPDATE for accountants; writes strictly via SECURITY DEFINER RPCs
GRANT SELECT ON public.accountant_queries_and_activity TO authenticated;

CREATE POLICY acct_activity_owner_select ON public.accountant_queries_and_activity
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = owner_user_id);

CREATE POLICY acct_activity_accountant_select ON public.accountant_queries_and_activity
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.accountant_engagements e
      WHERE e.id = accountant_queries_and_activity.engagement_id
        AND e.accountant_user_id = (SELECT auth.uid())
        AND e.status = 'active'
        AND (e.expires_at IS NULL OR e.expires_at >= CURRENT_DATE)
    )
  );
```

> **Delete Cascade Check:** Deleting an `auth.users` Owner cascades to `accountant_engagements` and `accountant_queries_and_activity` (clean POPIA erasure). Deleting an `auth.users` Accountant sets `accountant_user_id = NULL` on the engagement (preserving the Owner's historical audit/export trail — matching `property_mandates` at `20261216_property_mandates_and_rpc.sql:12`). Because `accountant_engagements` grants **portfolio-wide** read-only access (no single `property_id`), it has no FK to `public.properties`.

### 2.3 Security-Definer RPC Surface (Zero Direct `SELECT` RLS on Core Tables)

All RPCs declare `SECURITY DEFINER SET search_path = public, pg_temp`, revoke from `PUBLIC, anon` (except the public preview RPC), and enforce active engagement + `(expires_at IS NULL OR expires_at >= CURRENT_DATE)`:

| RPC | Execute Grant | Purpose |
|---|---|---|
| `get_public_accountant_invite_preview(p_token text)` | `anon, authenticated` | Mirrors `20261218_public_mandate_invite_preview_rpc.sql`. Returns only `{ engagementId, status, ownerEntityName, firmLabel, allowExports, expiresAt, maskedAccountantEmail }`. **Zero financial/property PII.** |
| `respond_to_accountant_engagement(p_engagement_id uuid, p_decision text, p_invite_token text DEFAULT NULL)` | `authenticated` | Mirrors `20261217_mandate_rls_and_respond_rpc.sql`. Verifies verified JWT email matches `accountant_email`, blocks expired/revoked rows, transitions `pending → active` or `revoked`, clears/retains audit row (`kind='engagement_audit'`). |
| `list_incoming_accountant_engagements()` | `authenticated` | Lightweight startup call returning engagement metadata + `ownerEntityName` + `ownerTaxEntityType` + open query counts (no portfolio rows). |
| `get_accountant_client_portfolio(p_engagement_id uuid)` | `authenticated` | Single allow-list JSONB snapshot returning `{ engagement, investorProfile, rentals, flips, developments, funding, ownerCommissionInvoices, managerCommissionInvoices }`. Zero direct `SELECT` RLS granted on any core table. |
| `accountant_create_query(p_engagement_id uuid, p_entity_type text, p_entity_id text, p_entity_label text, p_tax_year text, p_title text, p_body text)` | `authenticated` | Inserts `kind='query'`, `status='needs_owner'`. Returns sanitized query + server-only `ownerEmail`/`ownerEntityName` for optional Resend ping (never returned to client). |
| `owner_reply_accountant_query(p_query_id uuid, p_reply text)` | `authenticated` | Owner-only (`owner_user_id = auth.uid()`). Sets `owner_reply`, `owner_replied_at`, `status='owner_replied'`. |
| `accountant_clear_query(p_query_id uuid)` | `authenticated` | Verifies active engagement. Sets `cleared_at`, `status='cleared'`. |
| `accountant_log_export_event(p_engagement_id uuid, p_export_type text, p_tax_year text, p_entity_filter text)` | `authenticated` | Re-checks `e.allow_exports = true` server-side before logging `kind='export_audit'`, `status='logged'`. Never trusts client-side export toggle alone. |

### 2.4 Explicit Allow-List vs. Redaction Matrix

| Table / JSONB Scope | Allow-Listed (Returned in Snapshot) | Explicitly Stripped / Redacted |
|---|---|---|
| `public.profiles` | `entity_name`, `trading_as`, `registration_or_id` *(for ITR12/ITR14 header)*, `default_tax_entity_type`, `marginal_tax_rate_percent`, `default_prime_rate_percent`, `default_agent_commission_percent`, `vat_exempt_agent`, `default_vat_registered_developer`, `liquid_capital_reserve_zar`, and `(_defaultBondCancellationFeeZAR)` extracted from `analyzer_draft`. | `ai_settings` (BYOK API keys), rest of `analyzer_draft`, `proposal_copy_overrides`, `custom_node_benchmarks`, `municipal_directory`, `bank_name`, `account_holder`, **`account_number`**, `account_type`, `branch_code`, `swift_code`, `remittance_instructions`, `logo_base64`, `bio_summary`, `contact_number`, `email`, `website`, `physical_address`, buy-box hurdles. |
| `public.properties` | `id`, `title`, `address`, `city`, `province`, `portfolio_group`, `property_type`, `number_of_units`, `floor_area_sqm`, `status`, `purchase_date`, `purchase_price_zar`, `market_value_zar`, `sold_date`, `actual_sale_price_zar`, `net_cash_proceeds_zar`, `outstanding_bond_balance_zar`, `bond_interest_rate_percent`, `loan_term_years`, `monthly_bond_payment_zar`, `extra_monthly_payment_zar`, `bond_payment_effective_date`, `management_type`, `agency_name`, `agency_commission_percent`, `agency_vat_applicable`, `monthly_gross_rent_zar`, `monthly_levies_zar`, `monthly_rates_taxes_zar`, `monthly_agent_fee_zar`, `monthly_maintenance_reserve_zar`, `monthly_communal_services_zar`, `monthly_prepaid_vending_fee_zar`, `annual_building_insurance_zar`, `ancillary_incomes`, `payment_records`, `arrears_opening_balance_zar`, `arrears_write_offs`, `unpaid_utility_arrears_zar`, `transactions`, `maintenance_history`, `refinance_history`, `converted_from_flip_id`, `is_brrrr_property`, `total_equity_extracted_zar`, `tax_entity_type_override`, `section_13sex_annual_shield_zar`, `utility_type`, `prepaid_vendor_name`, `coc_checklist` *(minus `_zoningProfile`, `_exitMeta`)*, `zoningProfile` *(from `_zoningProfile`)*, and exit fee numeric fields from `_exitMeta`. | **`notes`**, `exit_notes`, **`applicants[]`**, **`drive_vault`**, `primary_funder_name`, **`primary_funder_contact`**, `primary_funder_type`, **`co_funders_notes`**, `security_offered`, `agency_contact`, `meter_readings`, `meter_registry`, `agm_date`, `bond_revision_note`. |
| `properties.leases[]` | `id`, `unitName`, **`tenantName`** *(approved via `/grill-me`)*, `leaseStartDate`, `leaseEndDate`, `monthlyRentZAR`, `depositHeldZAR`, `annualEscalationPercent`, `status`, `arrearsOpeningBalanceZAR`, `unpaidUtilityArrearsZAR`, `roomType`, `vacationDate`, `utilityType`. | **`vettingScorecard`**, **`guarantorContact`**, **`deedOfSuretyshipRef`**, **`statementToken`**, **`tenantPhone`**, **`tenantEmail`**, `guarantorName`, `noticeNotes`. |
| `properties.archived_leases[]` | `id`, `unitName`, `tenantName`, `leaseStartDate`, `leaseEndDate`, `monthlyRentZAR`, `depositHeldZAR`, `depositRefundedZAR`, `vacationDate`, `departureReason`, `archivedAt`. | **`tenantPhone`**, **`tenantEmail`**, **`statementToken`**, `forwardingNotes`, `inspectionRecord`. |
| `properties.utility_statements[]` | All numeric charge columns (`statementDate`, `billingPeriod`, `accountNumber`, `provider`, `billingType`, `bundledUtilitiesZAR`, `electricityZAR`, `waterZAR`, `refuseZAR`, `sewerageZAR`, `propertyRatesZAR`, `municipalVatZAR`, `totalDueZAR`, `bodyCorporateLeviesZAR`, `agencyCommissionZAR`, `agencyCommissionVatZAR`, `isCommissionInclusiveOfVat`, `netDisbursementZAR`, `tenantRentBilledZAR`, `depositHeldZAR`, `municipalValuationZAR`). | **`rawText`**, `extractedMeterReadings`, `tenantName` (optional redundant PII). |
| `public.flips` + `public.boq_items` | Financial & project columns (`id`, `title`, `address`, `city`, `province`, `property_type`, `number_of_units`, `floor_area_sqm`, `strategy`, `project_strategy`, `purchase_date`, `purchase_price_zar`, `acquisition_costs_zar`, `baseline_renovation_budget_zar`, `estimated_duration_months`, `monthly_holding_cost_zar`, `monthly_bond_payment_zar`, `monthly_levies_zar`, `monthly_rates_taxes_zar`, `monthly_other_holding_cost_zar`, `municipal_valuation_zar`, `target_exit_price_zar`, `exit_commission_percent`, `target_completion_date`, `current_phase`, `linked_funding_ids`, `status`, `actual_sale_price_zar`, `net_cash_proceeds_zar`, `sold_date`, `exit_strategy`, `converted_to_rental_id`, `tax_entity_type`, `municipal_clearance` *(minus `disputeNotes`)*, `draw_schedule`, `_graduatedUnitsCount`, `_linkedRentalPropertyId`, `_exitMeta`), plus `boq_items` financial columns (including `invoice_ref`, `supplier_or_contractor`, `retention_percent`, sponsorship fields). | **`notes`**, `exit_notes`, **`drive_vault`**, **`coc_checklist._commentsLedger`**, **`primary_funder_contact`**, **`co_funders_notes`**, `occupant_risk` legal notes, `security_offered`, `agm_date`. |
| `public.developments` | `id`, `title`, `address`, `city`, `province`, `development_type`, `is_vat_registered_developer`, `tax_entity_type`, `current_phase`, timeline months, `land_purchase_price_zar`, `is_deferred_land_payment_laa`, `acquisition_costs_zar`, `sec118_arrears_zar`, `soft_costs`, `total_buildable_area_sqm`, `budgeted_hard_cost_per_sqm_zar`, `contingency_percent`, `boq_items`, holding burns, facility limit/drawn/repaid, `pre_sales_hurdle_percent`, `linked_funding_source_id`, `zoningProfile` *(from `approvals._zoningProfile`)*, `units[]` *(financial & status fields only)*. | **`notes`**, **`drive_vault`**, **`comments_ledger`**, **`share_token`**, **`units[].conveyancerRef`**, `units[].buyerName` (keep `depositHeldZAR`, `status`, `listPriceVatInclZAR`, `allocatedCostBasisZAR`, `soldDate`). |
| `public.funding_sources` | `id`, `lender_name`, `funding_type`, `capital_amount_zar`, `drawn_amount_zar`, `disbursement_date`, `maturity_date`, `return_terms_type`, `return_rate_percent`, `payment_schedule`, `linked_deal_id`, `linked_deal_name`, `total_repaid_zar`, `total_interest_paid_zar`, `status`, `tranches`, `delay_extension_days`, `original_maturity_date`, `last_payment_reference`. | **`notes`**, `delay_notes`, **`email_phone`**, **`contact_person`**, `entity_or_contact` *(redact if personal phone/email)*, `security_offered`. |
| `public.mandate_activity_and_notifications` | `kind = 'commission_invoice'` rows for both `owner_user_id = v_owner_id AND status IN ('acknowledged','resolved')` (deductible expenses) AND `actor_user_id = v_owner_id` (taxable agency income). | All `owner_alert` / `audit` rows; bank account numbers inside `issuerSnapshot`. |
| `public.opportunities` | *(None)* | **100% excluded** (`/analyzer` unbought pipeline). |

### 2.5 Invite Token Flow (`/invite/accountant/[token]`)
- Create `src/app/invite/accountant/[token]/page.tsx` mirroring `src/app/invite/[token]/page.tsx:1-56` (`export const dynamic = 'force-dynamic'`, `robots: { index: false, follow: false }`).
- Create `src/components/accountant/AccountantInviteClient.tsx` mirroring `src/components/mandates/MandateInviteClient.tsx` (signup / signin / Google OAuth, masked email check, sign-out switch on mismatch, Accept → `router.push('/accountant')`, Decline → confirmation state).
- Generate `invite_token` with `crypto.randomBytes(24).toString('hex')` matching `src/app/actions/propertyMandates.ts` (`createPropertyMandate`).
- **Sidebar suppression:** Add `pathname?.startsWith('/invite')` (already covers `/invite/accountant/...` at `Sidebar.tsx:63-71`) and check `TopHeader.tsx:90-94` (already unused on invite pages).

---

## 3. Store Isolation, Multi-Hat Safety & Calculation/Export Purity Matrix (Pillars B & C)

### 3.1 Store Isolation & Multi-Hat Architecture

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Single Authenticated Supabase Session (auth.uid())                         │
├────────────────────┬─────────────────────────┬─────────────────────────────┤
│ Hat 1: Owner       │ Hat 2: Property Manager │ Hat 3: Accountant           │
│ usePortfolioStore  │ useManagedRentalsStore  │ useAccountantWorkbenchStore │
│ PERSISTED          │ NON-PERSISTED (memory)  │ NON-PERSISTED (memory)      │
│ sa_property_       │                         │                             │
│ portfolio_hub_v1   │ /rentals?scope=managed  │ /accountant                 │
└────────────────────┴─────────────────────────┴─────────────────────────────┘
```

- **Zero `localStorage` writes:** `useAccountantWorkbenchStore` MUST NOT use Zustand `persist(...)` middleware, mirroring `useManagedRentalsStore` (`src/lib/store/useManagedRentalsStore.ts:92`).
- **Guaranteed Reset Hooks (4 Exact Sites):** Add `useAccountantWorkbenchStore.getState().resetAccountantWorkbench()` immediately beside every existing `resetManagedPortfolio()` call:
  1. `src/hooks/useAutoCloudSync.ts:368` (`markSignedOut()`)
  2. `src/hooks/useAutoCloudSync.ts:585` (`isCrossUserSwitch`)
  3. `src/app/settings/page.tsx:659` (`handleSignOut()`)
  4. `src/lib/db/hydrateFromCloud.ts:867, 934` (cross-user purge / reset paths)
- **Lightweight Startup Hydration (`src/hooks/useAutoCloudSync.ts:625-628`):** Add two tiny metadata calls to the existing `Promise.all`:
  - `accountantStore.fetchIncomingEngagements(session.access_token)` (drives conditional **Client Books** link in `Sidebar.tsx`)
  - `accountantStore.fetchOwnerAccountantSummary(session.access_token)` (drives conditional **Accountant Queries** badge in `TopHeader.tsx` and `/settings` Tab 2 card)
  - **Never** fetch `get_accountant_client_portfolio()` at startup — load lazily only when the user opens `/accountant` and selects a client engagement.
- **Same-Owner Manager + Accountant Edge Case:** Zero table, RPC, store, or cache key collisions:
  - Manager uses `public.property_mandates` → `useManagedRentalsStore` → `/rentals?scope=managed` (operational read/write).
  - Accountant uses `public.accountant_engagements` → `useAccountantWorkbenchStore` → `/accountant` (portfolio-wide read-only financial snapshot + query loop).
  - Distinct Zustand stores, distinct URLs, distinct RPC names, distinct task prefixes (`task-mandate-expiry-` vs. `task-accountant-expiry-`).

### 3.2 Calculation & Export Engine Purity Matrix

| Engine / Export Function | File:Line | Pure Snapshot Ready? | Prior Tax-Year Safe? | Required Surgical Delta |
|---|---|---|---|---|
| `computePortfolioSummary` | `src/lib/store/selectors/portfolioSummarySelector.ts:47` | **Yes** (takes `PortfolioSummaryInput`; only hook `usePortfolioSummary` reads store) | N/A (point-in-time balance sheet) | None — pass client snapshot slices `{ rentals, flips, funding, developments, liquidCapitalReserve, investorProfile, opportunities: [] }`. |
| `calculateRentalCashflow` / `calculateRentalSec11aTax` / `calculateRentalTaxProvision` | `src/lib/calculations/rentals.ts:40, 353` | **Yes** | Partial (uses annualised current fields) | None for snapshot cards; prior-FY actuals belong in `exportITR12TaxReport`. |
| `calculateFlipFinancials` / `calculateArchivedFlipFinancials` | `src/lib/calculations/flips.ts:154, 419` | **Yes** | N/A (project-level) | None — pass client `defaultBondCancellationFeeZAR` and linked `funding`. |
| `calculateDevelopmentFinancials` | `src/lib/calculations/developments.ts:251` | **Yes** | N/A (project-level) | None — pass client `DevelopmentProject` and `sponsorEntityName`. |
| `computeFundingFacilityBalances` | `src/lib/calculations/fundingBalances.ts:31` | **Yes** | N/A (point-in-time) | None. |
| `buildAccountantJournalRows` / `buildAccountantJournalCSV` / `exportAccountantJournalCSV` | `src/lib/export/csvExport.ts:754-774, 936, 997, 1020` | **Yes** (explicit `rentals`, `asOf`, `options`) | **Needs Fix** — bond rollback starts at `asOf` (`openingBalances[asOfIdx] = B0`, lines 756-764) instead of today's balance | Add `options.referenceToday?: Date` (default `new Date()`). When `asOf` is in a prior closed FY, roll bond amortisation back from `referenceToday` to the target `months` window. |
| `exportITR12TaxReport` | `src/lib/export/excelExport.ts:1177, 1243, 1250, 1286, 1382-1399` | **Yes** (explicit `rentals`, `taxYear`, `options`) | **NO — CRITICAL FIX** — `getTxAmount` (line 1250) & `arrearsWriteOffs` (line 1286) sum **all-time** records; line 1243 drops `status === 'Sold'`; budget fallbacks aren't pro-rated | 1. Filter `r.transactions[]` and `r.arrearsWriteOffs[]` strictly to `fyKey` (`1 Mar – 28/29 Feb`).<br>2. Include `status === 'Sold'` rentals whose `[purchaseDate, soldDate]` overlaps `fyKey`.<br>3. Pro-rate fallback budgets (`* 12`) to exact `monthsOwnedInFy`.<br>4. Add optional `returnBlob` / callback or keep direct browser download + audit log call. |
| `exportPortfolioToExcel` / `buildPortfolioWorkbook` / `buildAssumptionsAndGuideSheet` | `src/lib/export/excelExport.ts:82, 182-184, 292, 345, 990, 1121` | **Yes** | N/A | Add `includePipeline?: boolean` (default `true`) on `ExportPortfolioData`. When `false`: skip `Pipeline Deals` tab (`:990`), cover snapshot row (`:182-184`), and tab guide row (`:292`). Pass `suppliers: []`, `opportunities: []` on `/accountant`. |
| `exportDevelopmentProjectToExcel` / `buildDevelopmentProjectWorkbook` | `src/lib/export/excelExport.ts:1562, 2026` | **Yes** | N/A | Pass `commentsLedger: []` (already stripped by RPC) and `sponsorEntityName` from client profile. |
| `exportFlipBOQCSV` / `exportDevelopmentBOQCSV` / `buildBOQCSV` | `src/lib/export/csvExport.ts:257, 312, 325` | **Yes** | N/A | None. |
| `exportRentalsCSV` / `buildRentalsCSV` | `src/lib/export/csvExport.ts:144, 248` | **Yes** | N/A | None (RPC already scrubs phone/email/tokens, so blank columns are safe; optionally add `includeContacts?: boolean` for cleaner accountant output). |
| `exportFundingCSV` / `buildFundingCSV` | `src/lib/export/csvExport.ts:447, 506` | **Yes** | N/A | None (RPC already strips `email_phone`, `contact_person`, `notes`). |
| `buildManagerCommissionRegisterCsv` | `src/lib/calculations/agencyCommission.ts` | **Yes** | Yes (caller filters by FY via `summarizeManagerCommissionLedger`) | None — reuse directly for clients who are also Property Managers. |
| `CommissionInvoicePrintModal` | `src/components/mandates/CommissionInvoicePrintModal.tsx` | **Yes** (pure props: `invoice`, `isOpen`, `onClose`) | Yes (renders single immutable invoice snapshot) | Reuse directly for read-only PDF/print of both `ownerCommissionInvoices` and `managerCommissionInvoices`. Already carries `data-sensitive="true"`. |

### 3.3 Tax Entity Filter Canonical Normalization (Zero DB Schema Churn)

Existing enum values verified in `src/types/index.ts`:
- `FlipProject.taxEntityType` (`:484`), `RentalProperty.taxEntityTypeOverride` (`:843`), `InvestorProfile.defaultTaxEntityType` (`:1140`): `'Company (27%)' | 'Individual (45%)' | 'Pre-Tax'`
- `DevelopmentProject.taxEntityType` (`:1437`, type at `:1389`): `'Company (27%)' | 'Individual' | 'Trust'`
- `FundingSource`: no tax entity field (linked via `linkedDealId`).

**Proposed pure normalizer (`normalizeTaxEntityBucket`):**
- `'Company (27%)'` → **`Company (27%)`**
- `'Individual (45%)'` or `'Individual'` → **`Individual`**
- `'Trust'` → **`Trust`**
- `'Pre-Tax'` → **`Pre-Tax`**
- Unset asset override → inherits `normalizeTaxEntityBucket(investorProfile.defaultTaxEntityType ?? 'Company (27%)')`.
- **Funding rows when entity filter ≠ `'All Entities'`:** Match `linkedDealId` to its parent rental/flip/development bucket; display any unlinked facilities (general liquidity / standby lines) in a clearly labelled **`"Portfolio / Unlinked Facilities"`** group so total debt never silently vanishes.

---

## 4. UI Touchpoints, Reuse Map, Query Loop & POPIA/Bundle Safety (Pillars D & E)

### 4.1 Exact UI Touchpoints & Component Reuse Map

| Surface | Existing File(s) | Exact Placement & Conditional Visibility | Reuse |
|---|---|---|---|
| **Owner "Accountant Access" Card** | `src/app/settings/page.tsx:1670-1684, 2135, 2234` | Inside **Tab 2 (`Underwriting, Buy Box & SARS Tax`)**, directly below the SARS Income Tax Treatment card. Rendered **only when `currentUser` is authenticated** (zero Local-Only clutter). Includes: Invite form (email, firm label, `allow_exports` toggle default `true`, optional expiry presets: `Ongoing` / `90 Days` / `1 Year`), active/pending engagements table (toggle exports, revoke, resend invite, copy link), and **"Queries & Export Log"** trigger button. | Visual styling mirrors Settings cards & mandate invite controls. |
| **Owner Queries & Export Audit Drawer** | `TopHeader.tsx:272` + new `src/components/accountant/OwnerAccountantQueriesDrawer.tsx` | Trigger pill + unread `needs_owner` badge in `TopHeader.tsx` **strictly conditional** on `isAuthenticated && (ownerAccountantEngagements.length > 0 || unreadAccountantQueryCount > 0)` (zero clutter for non-users). Tabs: `Open Queries`, `Resolved`, `Export Audit Log`. Includes Owner reply textarea + 1-click **"Add to `/tasks`"** button. | Reuse drawer shell, backdrop dismiss, filter tabs, and status badges from `OwnerMandateActivityDrawer.tsx`, `NotifyOwnerModal.tsx`, and `ProjectCommentsLedgerModal.tsx`. |
| **Sidebar Conditional Link** | `src/components/navigation/Sidebar.tsx:63, 318, 881` | Add **"Client Books"** (`/accountant`, `Briefcase` or `FileSpreadsheet` icon) in desktop rail, expanded sidebar, and mobile drawer **strictly when** `isAuthenticated && incomingAccountantEngagements.length > 0` (zero extra links for Local-Only or non-accountants). | Existing `navItems` + collapsed tooltip rail (`Sidebar.tsx:318`). |
| **Dedicated `/accountant` Workbench** | New `src/app/accountant/page.tsx` + `src/components/accountant/*` | Table-first, strictly read-only workspace wrapped in `data-sensitive="true"`:<br>• Top bar: Client Switcher, **Tax Year Selector** (`FY2027`, `FY2026`, etc.), **Tax Entity Filter** (`All`, `Company (27%)`, `Individual`, `Trust`, `Pre-Tax`), **Raise Query** button, **Exports** menu (hidden/disabled when `allow_exports === false`; **never** offers `.json` backup or tenant statements).<br>• **6 Tabs:**<br>  1. `Overview & Tax Profile` (Net Equity, GAV, Debt, Cashflow, Tax Reserve, entity metadata)<br>  2. `Rentals & GL` (Rent roll, arrears, bad debts, Sec 11(a) bond interest, utility charges, transactions)<br>  3. `Flips & BOQs` (Active/completed flips, cost basis, Sec 118, BOQ baseline vs actual vs retention)<br>  4. `Developments` (TDC/GDV, VAT, LAA, unit inventory, senior debt wipeout, hard build BOQ)<br>  5. `Funding & Debt` (Facilities, drawn/undrawn, interest serviced, maturities + `"Portfolio / Unlinked Facilities"` group)<br>  6. `Commissions & Queries` (Read-only `ownerCommissionInvoices` expenses + `managerCommissionInvoices` income w/ `CommissionInvoicePrintModal`, plus Query Thread list) | `CommissionInvoicePrintModal.tsx`, `portfolioSummarySelector.ts`, `csvExport.ts`, `excelExport.ts`, `agencyCommission.ts`. |
| **Accountant Invite Onboarding** | New `src/app/invite/accountant/[token]/page.tsx` + `src/components/accountant/AccountantInviteClient.tsx` | Public capability-link route with `robots: { index: false, follow: false }`, zero financial PII preview. | Mirror `src/app/invite/[token]/page.tsx:1-56` & `MandateInviteClient.tsx`. |
| **Expiry Deadlines** | `src/components/dashboard/UpcomingDeadlines.tsx:217` + `src/lib/store/utils/taskSync.ts:39, 1091` | Show expiring accountant engagements (within 30 days) only when `expires_at IS NOT NULL`. | Mirror `ownerMandates.forEach` (`UpcomingDeadlines.tsx:217`) & `syncMandateExpiryTasks` (`taskSync.ts:1091`). |

### 4.2 1-Click "Add Query to `/tasks`" & Cloud Deletion Safety (Pillar D.2)

- **Deterministic ID:** `task-acct-query-${query.id}` (mirrors `buildProjectCommentTaskId` at `src/lib/calculations/commentsLedger.ts:205`).
- **CRITICAL — Exclude from `AUTO_SYNCED_TASK_PREFIXES`:** `taskSync.ts:39-53` lists auto-pruned prefixes. By **NOT** adding `task-acct-query-` to `AUTO_SYNCED_TASK_PREFIXES`, user-created tasks converted from accountant queries are treated as durable manual tasks and **will never be wiped** by cleanup helpers or `migrateToCloud.ts` Step 4.9 deletion reconciliation (`src/lib/db/migrateToCloud.ts:1439-1499`).
- **Optional Expiry Alert Prefix:** `task-accountant-expiry-` **should** be added to `AUTO_SYNCED_TASK_PREFIXES` (`taskSync.ts:39-53`) so `syncAccountantExpiryTasks` can safely prune stale alerts when an engagement is revoked, extended beyond 30 days, or set to `Ongoing` (`expires_at = NULL`).

### 4.3 Resend Email Rate Limiting (Pillar D.3)

Reuse `checkPersistentRateLimit` (`src/lib/security/persistentRateLimit.ts`) backed by `public.consume_rate_limit` (`supabase/migrations/20261231_persistent_rate_limits.sql`):
- **Invite emails:** `bucketKey = acct_invite:${engagementId}`, max **3 / hour** (matches `propertyMandates.ts`).
- **Accountant query pings:** `bucketKey = acct_query:${userId}:${engagementId}`, max **5 / 15 min** (mirrors `src/lib/mandates/escalationRateLimit.ts:12-35`).
- All Resend templates escape dynamic HTML strings and link strictly to `resolveTrustedAppOrigin(appOrigin)` + `/settings` or `/accountant`.

### 4.4 POPIA, PostHog Masking & Bundle Safety (Pillar E)

1. **`src/app/privacy/page.tsx` Exact Sections to Update (concise Owner ↔ External Accountant Authorized Operator disclosure):**
   - Executive Summary Pillars 3 & 4 (`:202, 213`): mention **External Accountants** alongside Managing Agents under allow-list read-only RPCs.
   - Section 1A (`:306`): note Accountant engagements require Cloud Sync and client books are never cached in `localStorage`.
   - Section 1B (`:329`): add Accountant Engagement Metadata (email, firm label, `allow_exports`, optional expiry, query threads, export audit log).
   - Section 1E (`:394`): extend Tri-Party Roles to include **External Accountant / Tax Practitioner** as an **Authorized Operator** (Sections 20–21 POPIA) with read-only financial access and redacted `opportunities`, BYOK keys, private `notes`, vetting scorecards, tenant contacts, and owner bank account numbers.
   - Section 2 (`:455`): add read-only financial reporting, query resolution, and export audit logging.
   - Section 3 (`:496`): mention Owner-initiated Accountant engagements alongside Property Management Mandates.
   - Section 4 (`:585`): confirm ephemeral in-memory isolation for `/accountant` client books.
   - Section 5 (`:625`): note 5-year SARS Tax Administration Act retention applies to accountant query/export audit logs.
   - Section 6 (`:653`): note zero direct `SELECT` RLS on core tables for accountants + `SECURITY DEFINER` allow-list projection.
   - Section 8 (`:735`): note immediate access termination on Accountant engagement revocation/expiry while Owner records remain intact.
2. **PostHog Masking (`src/components/analytics/PostHogProvider.tsx:44-45` & `src/lib/analytics/posthogClient.ts:17-143`):**
   - `maskAllInputs: true` and `maskTextSelector: '[data-sensitive="true"], .ph-no-capture'` are already active globally.
   - Wrap the entire `/accountant` workbench root, `<OwnerAccountantQueriesDrawer />`, and `/settings` Accountant Access table in `data-sensitive="true"`.
   - **Mandatory Fix:** Change `INVITE_ROUTE_REGEX` (`posthogClient.ts:17`) to `/(\/invite\/(?:accountant\/)?)([^/?#]+)/gi`, update `isInvitePathname` (`:103`) to cover `/invite/accountant/`, and scrub `$title` to `'Accountant Invitation Portal (Redacted)'`.
3. **Dynamic Import / Bundle Safety:**
   - Keep `xlsx` dynamically imported via `await import('@/lib/export/excelExport')` inside click handlers (matches `Sidebar.tsx` and `TopHeader.tsx` pattern — zero static top-level `import * as XLSX` in `/accountant`).
   - Load `CommissionInvoicePrintModal` and `<OwnerAccountantQueriesDrawer />` with `next/dynamic` (`{ ssr: false }`) so non-accountant routes pay zero JS bundle cost.

---

## 5. Phased V1 Implementation Plan & Out-of-Scope Guardrails

### Phase 1A — Backend Schema, RPCs, Server Actions, Store & Pure Export Deltas
- Create `supabase/migrations/20270102_accountant_workbench.sql` (`accountant_engagements`, `accountant_queries_and_activity`, strict RLS, all 8 `SECURITY DEFINER` RPCs).
- Regenerate/update `src/types/supabase.ts` and add `src/types/accountant.ts`.
- Create `src/app/actions/accountantEngagements.ts` (user-JWT Server Actions + Resend invite dispatch + persistent rate limiting) and `src/lib/email/accountantInviteEmailTemplate.ts`.
- Create non-persisted `src/lib/store/useAccountantWorkbenchStore.ts` + wire resets into `useAutoCloudSync.ts:368, 585`, `settings/page.tsx:659`, `hydrateFromCloud.ts:867, 934` + lightweight metadata fetches in `useAutoCloudSync.ts:625-628`.
- Apply surgical export deltas:
  - `excelExport.ts`: `includePipeline?: boolean` + full prior-FY scoping in `exportITR12TaxReport`.
  - `csvExport.ts`: `options.referenceToday?: Date` bond rollback fix in `buildAccountantJournalRows`.
  - Pure `normalizeTaxEntityBucket` helper for cross-module Tax Entity filtering.
- Fix `INVITE_ROUTE_REGEX` in `src/lib/analytics/posthogClient.ts:17`.
- Add unit tests covering redaction projection, prior-FY scoping, bond rollback, `includePipeline: false`, tax entity normalization, store isolation, and PostHog `/invite/accountant/<token>` scrubbing.

### Phase 1B — Owner Invite UI, Onboarding & Read-Only `/accountant` Workbench
- Add conditional **"Accountant Access"** card to `/settings` Tab 2 (`src/app/settings/page.tsx`, authenticated only).
- Build `/invite/accountant/[token]` (`page.tsx` + `AccountantInviteClient.tsx`, `robots: noindex/nofollow`).
- Add conditional **"Client Books"** link in `Sidebar.tsx` (hidden when unauthenticated or 0 engagements).
- Build table-first, read-only `/accountant` 6-tab Workbench with `data-sensitive="true"`, Client Switcher, Tax Year Selector, Tax Entity Filter, `CommissionInvoicePrintModal` reuse, and gated curated exports (`.xlsx` w/o pipeline, ITR12 `.xlsx`, GL Journal `.csv`, Commission Register `.csv`, Rentals/BOQ/Funding `.csv` — **no `.json` backup, no tenant statements**).

### Phase 2 — Query Feedback Loop, Export Audit Log, Expiry Alerts & POPIA Update
- Build accountant **"Raise Query"** modal (context-anchored to entity + tax year) + rate-limited optional Resend email ping.
- Build `<OwnerAccountantQueriesDrawer />` + conditional `TopHeader.tsx` trigger/badge + Owner reply & accountant clear transitions.
- Wire 1-click **"Add Query to `/tasks`"** (`task-acct-query-${id}`, excluded from `AUTO_SYNCED_TASK_PREFIXES`).
- Wire `accountant_log_export_event` server RPC on every export click from `/accountant` (enforcing `allow_exports = true` server-side) and surface log in Owner drawer.
- Add `syncAccountantExpiryTasks` (`task-accountant-expiry-` prefix) + `UpcomingDeadlines.tsx` 30-day alert when `expires_at IS NOT NULL`.
- Update `src/app/privacy/page.tsx` clauses listed in Section 4.4.

### Out of Scope for V1 (Explicit Guardrails — Deferred to V2 / POST-28)
- Module-scoped / property-scoped accountant invites (V1 shares entire financial portfolio).
- Organisation / multi-seat accounting firm RBAC (V1 is strictly 1:1 Owner ↔ Accountant).
- Accountant edits or mutations on any owner record (strictly read-only + query loop).
- Retrofitting edit-locked banners/flags across `/rentals`, `/flips`, `/developments`, or `/funding`.
- Full JSON Backup (`.json`) exports or tenant statement/email triggers for accountants.
- DB schema migration adding `'Trust'` to `RentalProperty`, `FlipProject`, or `InvestorProfile`.
- External file vault proxying (`drive_vault` URLs stay redacted in V1).
