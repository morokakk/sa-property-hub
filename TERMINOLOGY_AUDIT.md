# Terminology & Plain-Language Consistency Audit

**Scope:** Strictly read-only audit of user-facing UI copy across the SA Property Portfolio Hub (`c:/Users/morok/OneDrive/L and M trading`), prioritizing unaudited pages, global shell, modals/drawers, and outbound/demo copy following the plain-language passes across `/welcome`, `/dashboard`, `/rentals`, `/flips`, `/developments`, `/analyzer`, `/funding`, `/settings`, and `/get-started`.

---

## 1. Executive Summary

| Tier | Surface Scope | Actionable Findings | Worth Changing? | Honest Assessment |
| --- | --- | :---: | :---: | --- |
| **Tier 1** | Unaudited pages, global shell, and missed strings on audited pages | **14** | **Yes (High ROI)** | High-visibility leaks remain in **Settings** (`POC Zero-Gate Experience`, `BYOK`), **Proposal builder chrome** (`tear-sheet`), **Funding banner** (`Gross War Chest`), **Dashboard modal/subheadings** (`Adjust Liquid Seed Capital`, `Total Provisional Tax Reserve`, `BOQ contractor lines`), **Analyzer Development results & sticky ribbon** (`Total Dev Cost (TDC)`, `Completed Scheme GDV`, `Debt Wipeout`), and **`/get-started`** prose. Global shell (`Sidebar`, `TopHeader`), `/tasks`, and `/about` are completely clean. |
| **Tier 2** | Modals, drawers & sub-tabs across Rentals, Flips, Developments, Funding & Common | **15** | **Selective (Medium ROI)** | The biggest pattern is legacy **"Seed Capital"** copy across 6 exit/refinance modals and sold-asset archive views (`ExitSaleModal`, `RefinanceModal`, `FlipExitModal`, `FlipToRentalModal`, `RentalSoldCard`, `FlipSoldArchiveView`), plus `BYOK AI` in `TenantStatement.tsx` and legacy `TDC`/`GDV`/`Debt Wipeout`/`Paper Rights` strings inside Development tabs/modals. Worth a clean second pass; note that 4 Development tab strings have coupled unit tests. |
| **Tier 3** | Outbound tenant/WhatsApp copy & demo data (`initialData.ts`) | **3** | **Optional (Low ROI)** | **Tenant-facing surfaces (`TenantStatementViewer.tsx`, `statementEmailTemplate.ts`) are 100% clean.** Only `whatsappFormatter.ts` (`BOQ Renovation Spend`, `Debt Wipeout Breakeven`) and 1 demo task title in `initialData.ts` carry superseded labels; WhatsApp outputs have tightly coupled formula/formatter tests, so only update if you want strict parity with the UI. |
| **Total** | **All 3 Tiers** | **32** | — | **15 surfaces audited had 0 actionable findings** (`Sidebar`, `TopHeader`, `/tasks`, `/about`, `TenantStatementViewer`, `statementEmailTemplate`, `AddFundingModal`, `ConfirmActionModal`, `DelayMatrixModal`, `FlipFundingModal`, `AddBOQItemModal`, `RentalFormModal`, `TenantNoticeModal`, `MaintenanceModal`, `MeterReadingsModal`, `StatementUploadModal`, `UnifiedPdfVerificationModal`). |

---

## 2. Findings Table

| Tier | File & Line | Current Visible Copy | Recommended Plain-Language Replacement | Coupled Unit/E2E Tests (if any) | Risk |
| --- | --- | --- | --- | --- | --- |
| **Tier 1** | `src/app/settings/page.tsx:1009, 1356` | `POC Zero-Gate Experience: Securely backup...` / `POC Zero-Gate Experience: Sign in is strictly optional.` | `Local-First Backup: Securely backup...` / `Optional Cloud Sync: Sign in is strictly optional.` | `e2e/cloud-migration-bridge.spec.ts:55` (`toContainText('POC Zero-Gate Experience')`) | **Med** |
| **Tier 1** | `src/app/settings/page.tsx:2500` | `AI Integration & Statement Extraction (BYOK)` | `Optional AI Statement Extraction` (keep "Bring Your Own Key" in muted subtitle) | None | **Low** |
| **Tier 1** | `src/components/ai/AiApiKeyGuardrailBanner.tsx:111` | Badge pill `BYOK` next to `No AI API Key Configured` | `Optional` | None | **Low** |
| **Tier 1** | `src/app/proposal/page.tsx:1546, 1643` | `one-page executive tear-sheet` / `executive pitch tear-sheet` (builder header & selector chrome) | `1-page investor PDF` / `investor pitch pack` | None | **Low** |
| **Tier 1** | `src/app/funding/page.tsx:797` | `Gross War Chest:` (inline pill inside dark `Available Buying Power` banner) | `Total Capital:` (or `Total Capacity:`) | None (comments only in `portfolioSummaryTax.test.ts`) | **Low** |
| **Tier 1** | `src/app/dashboard/page.tsx:804` | Modal title `Adjust Liquid Seed Capital` | `Adjust Liquid Cash Reserve` | None | **Low** |
| **Tier 1** | `src/app/dashboard/page.tsx:297` | `Manage BOQ contractor lines, holding carrying burn, and target exit profit.` | `Manage renovation budgets, monthly holding costs, and target sale profit.` | None | **Low** |
| **Tier 1** | `src/components/dashboard/ConsolidatedTaxCard.tsx:46` | `Total Provisional Tax Reserve` (heading directly under `Estimated Tax Reserve` eyebrow) | `Estimated Annual Tax Reserve` | `e2e/competitor-upgrades.spec.ts:295` (`h3:has-text("Total Provisional Tax Reserve")`) | **Med** |
| **Tier 1** | `src/components/analyzer/AnalyzerResultsGrid.tsx:143, 156, 180, 213` | `Total Dev Cost (TDC)` / `Completed Scheme GDV` / `Net Profit ÷ Total TDC` / `Debt Wipeout Breakeven` | `Total Build Cost` / `Target Sale Value` / `Net Profit ÷ Build Cost` / `Debt Payoff Breakeven` (keep `TDC`/`GDV` in `title` tooltips) | None | **Low** |
| **Tier 1** | `src/components/analyzer/AnalyzerStickyRibbon.tsx:138, 142, 160` | `Total Dev Cost (TDC)` / `Completed GDV` / `Debt Wipeout / Tax` | `Total Build Cost` / `Target Sale Value` / `Debt Payoff / Tax` | None | **Low** |
| **Tier 1** | `src/app/analyzer/page.tsx:2335, 2720, 2809, 2815, 5661, 5686, 5702, 5722, 5724, 6134` | `Total TDC`, `Development Exit Mode & Debt Wipeout Matrix`, `Senior Debt Wipeout`, `TDC Cost / Unit`, `Completed Scheme GDV (ZAR...)`, `Net Realizable GDV`, `Development Spread (GDV vs. TDC)`, `TDC:` / `/m² TDC` | `Total Build Cost`, `Exit Plan & Debt Payoff`, `Debt Payoff Breakeven`, `Build Cost / Unit`, `Target Sale Value (ZAR...)`, `Net Sale Value`, `Project Margin (Sale Value vs. Build Cost)`, `Build Cost:` / `/m² Build` (preserve `TDC`/`GDV` in tooltips) | None | **Low** |
| **Tier 1** | `src/app/analyzer/page.tsx:1509` | Toast: `Applied Target Exit Valuation: ...` | `Applied Target Sale Price: ...` | None | **Low** |
| **Tier 1** | `src/app/analyzer/page.tsx:3992` | `Bank Pre-Sales Hurdle (% GDV)` | `Bank Pre-Sales Target (% of Sale Value)` | None | **Low** |
| **Tier 1** | `src/lib/onboarding/getStartedContent.ts:181, 186, 263, 266, 267, 389, 403, 407, 413, 458, 522, 545, 546, 548, 585, 611` | `LSSA legal fees`, `Gross War Chest − Ring-Fenced`, `Statutory Approvals & Paper Rights`, `Debt Wipeout`, `BYOK AI key`, `Tear-Sheet`, `Seed Capital banner`, `Total SARS Provisional Tax Reserve` | Align guide prose to `attorney fees`, `Available Buying Power`, `Approvals & Zoning`, `Debt Payoff`, `optional AI key`, `1-page investor PDF`, `Available Buying Power banner`, `Estimated Tax Reserve` | `src/lib/onboarding/__tests__/getStartedContent.test.ts:152` (asserts `optionally add a BYOK AI key`) | **Med** |
| **Tier 2** | `src/components/rentals/modals/ExitSaleModal.tsx:243` | `...directly into your Liquid Cash Reserve / Seed Capital.` | `...directly into your Liquid Cash Reserve.` | None | **Low** |
| **Tier 2** | `src/components/rentals/modals/RefinanceModal.tsx:199, 270, 350` | `Liquid Capital Reserve (Seed Capital pool)` / `+ Deposited directly to Seed Capital` / `Seed Capital pool:` | `Liquid Cash Reserve` / `+ Deposited to Liquid Cash Reserve` / `Liquid Cash Reserve:` | None | **Low** |
| **Tier 2** | `src/app/rentals/page.tsx:257` | Banner: `Equity Pulled Out & Deposited into Seed Capital!` | `Equity Pulled Out & Added to Liquid Cash Reserve!` | None | **Low** |
| **Tier 2** | `src/components/rentals/RentalSoldCard.tsx:78` & `src/components/flips/FlipSoldArchiveView.tsx:48, 212` | `Liquid Cash Released to Seed Capital` / `net profits returned to seed capital.` | `Cash Returned to Liquid Reserve` / `net profits returned to your cash reserve.` | None | **Low** |
| **Tier 2** | `src/components/flips/modals/FlipExitModal.tsx:237` | `...directly into your Liquid Cash Reserve / Seed Capital for your next deal.` | `...directly into your Liquid Cash Reserve for your next deal.` | None | **Low** |
| **Tier 2** | `src/components/flips/modals/FlipToRentalModal.tsx:304, 579` | `Target exit valuation from flip analysis` / `into your Seed Capital reserve` | `Target sale price from flip analysis` / `into your Liquid Cash Reserve` | None | **Low** |
| **Tier 2** | `src/components/rentals/modals/SarbPmtModal.tsx:149` | `SARB Repo Rate Bond Recalculator` | `Bond Repayment Calculator (SARB Prime)` | None | **Low** |
| **Tier 2** | `src/components/rentals/TenantStatement.tsx:427, 2459` | `via BYOK AI` / `Auto-selects BYOK AI pipeline if configured; otherwise uses instant client-side Regex fallback.` | `via AI extraction` / `Uses your optional AI key if configured; otherwise parses locally.` | None | **Low** |
| **Tier 2** | `src/components/flips/modals/FlipProjectModal.tsx:1208, 1240, 1248` | `Tax Entity & Provisional Tax Structure` / `Section 118 Municipal Arrears & Clearance (RCC)` / `Sec 118(1) Arrears (ZAR)` | `Tax Entity & Tax Rate` / `Municipal Rates Clearance & Arrears` / `Municipal Arrears (ZAR)` (keep `Sec 118(1)` in helper/tooltip) | None | **Low** |
| **Tier 2** | `src/components/developments/DevelopmentProjectModal.tsx:889, 1054` | `Sec 118 Arrears (ZAR)` / `Pre-Sales Hurdle (% of GDV)` | `Municipal Arrears (ZAR)` / `Pre-Sales Target (% of Sale Value)` | None | **Low** |
| **Tier 2** | `src/components/developments/DevelopmentApprovalsTab.tsx:265, 270` | `Stage 1 Ring-Fenced: Wet Works Draws Locked` / `6-Card Statutory "Paper Rights" Compliance Tracker` | `Stage 1 On Hold: Construction Draws Locked` / `6-Stage Statutory Approvals & Zoning Tracker` | `src/components/developments/__tests__/developmentsUI.test.tsx:673` | **Med** |
| **Tier 2** | `src/components/developments/DevelopmentFinanceTab.tsx:237, 274, 297, 323` | `Current Pre-Sold GDV:` / `Bank construction draws ring-fenced.` / `Units for 100% Debt Wipeout:` / `unencumbered sponsor profit` | `Current Pre-Sold Value:` / `Bank construction draws on hold.` / `Units to Pay Off Debt:` / `debt-free profit` | `developmentsUI.test.tsx:722, 727`, `developmentsUI.challenge.test.tsx:261, 378` | **Med** |
| **Tier 2** | `src/components/developments/DevelopmentCostStackTab.tsx:126, 439` | `{pct} of Total TDC` / `Paper rights & zoning timeline` | `{pct} of Total Build Cost` / `Approvals & zoning timeline` | None (note: keep `Sec 118 Arrears:` on line 111 or update 3 tests in `developmentsUI.challenge/math.test.tsx`) | **Low** |
| **Tier 2** | `src/app/developments/page.tsx:300` | Toast: `Unit Cost Basis synced to TDC (...)` | `Unit costs synced to Total Build Cost (...)` | None | **Low** |
| **Tier 2** | `src/components/developments/DevelopmentUnitInventoryTab.tsx:471` | `Manage sectional title units, pre-sales contracts, OTP debt wipeout, and graduate retained units...` | `Manage units, pre-sales contracts, debt payoff progress, and move retained units...` | None | **Low** |
| **Tier 3** | `src/lib/whatsappFormatter.ts:494` | `• BOQ Renovation Spend: *...*` | `• Renovation Spend: *...*` | `src/lib/__tests__/auditFormulaConsistency.test.ts:196, 737` | **Med** |
| **Tier 3** | `src/lib/whatsappFormatter.ts:174, 178` & `src/app/developments/page.tsx:476` | `*GDV, PROFIT ON COST & DEBT WIPEOUT*` / `Debt Wipeout Breakeven:` | `*SALE VALUE, MARGIN & DEBT PAYOFF*` / `Debt Payoff Breakeven:` | `src/lib/__tests__/whatsappFormatter.test.ts:1316, 1319` | **Med** |
| **Tier 3** | `src/lib/store/initialData.ts:3022` | Demo task title: `Section 118 Rates Clearance (Paid & Awaiting Certificate): Waterkloof Diplomatic Fixer` | `Municipal Rates Clearance (Paid & Awaiting Certificate): Waterkloof Diplomatic Fixer` | None | **Low** |

---

## 3. Explicit "Keep As-Is" List (Intentionally Technical / Out of Bounds)

The following flagged hits were inspected and **must remain untouched**:

1. **Printable `/proposal` Lender Pack Body (`src/app/proposal/page.tsx:2074–3702`):**
   - `TOTAL DEV COST (TDC)`, `COMPLETED GDV`, `BOQ Renovation`, `Section 118 Rates Clearance`, `Ring-Fenced Escrow`, `Total Development Cost (TDC)`.
   - *Reason:* Formal South African lender/credit-committee pitch output where banks and JV investors expect standard underwriting terminology.
2. **POPIA Privacy & Security Disclosures (`src/app/privacy/page.tsx:155, 204, 372, 439, 467, 539, 643`):**
   - `Law Society of South Africa (LSSA)`, `Section 118`, `Bring-Your-Own-Key (BYOK)` definitions.
   - *Reason:* Legal & compliance disclosures require precise statutory and technical terminology.
3. **Statutory Schedule Provenance & Official SARS / LSSA Citations:**
   - `src/app/settings/page.tsx:2151, 2246` (`LSSA Conveyancing Guideline`, explicitly guarded by `statutoryProvenance.test.tsx`).
   - `src/components/rentals/RentalExportDropdown.tsx:221` & `RentalViewTabs.tsx:161` (`SARS ITR12 Tax Schedule (.xlsx)` / `SARS ITR12 Export` — exact SARS form code expected by tax practitioners).
   - `src/components/flips/FlipRatesClearanceCard.tsx:113, 147, 202, 300, 344` (`Municipal Systems Act Section 118(1)` / `Section 118(1A) 60-Day Validity Expired` — statutory legal basis inside the Municipal Rates Clearance tracker).
   - `src/app/analyzer/page.tsx:3211, 3365, 4696`, `ExitSaleModal.tsx:335`, `FlipExitModal.tsx:327`, `FeedbackModal.tsx:63` (`LSSA guideline (July 2026)` / `LSSA tariff` statutory fee attribution footnotes).
4. **Hover `title="..."` Tooltips (All Audited Modules):**
   - `ActualVsBudgetKpiStrip.tsx:179` (`SARS Code 4210`), `ConsolidatedTaxCard.tsx:42` (`SARS Provisional & ITR12 Reserve`), `EquityExtractionCard.tsx:61` (`BRRRR Refinance Opportunities`), `UpcomingDeadlines.tsx:57, 73` (`Sec 118 RCC`), `DevelopmentKpiBanner.tsx:64, 90`, `DevelopmentFinanceTab.tsx:289`, `DevelopmentUnitInventoryTab.tsx:514`, `FlipMetricsCards.tsx:59, 212`, `FlipFundingCampaignCard.tsx:135`, `FlipOperationalMathBanner.tsx:199`, `PipelineDealCard.tsx:544`, `src/app/dashboard/page.tsx:155, 182, 352, 723, 727`, `src/app/funding/page.tsx:495, 781`.
   - *Reason:* Hover tooltips intentionally preserve institutional/SARS terms for power users and accountants without cluttering the visible UI.
5. **Persisted Union/Enum Values & Canonical Keys:**
   - `'Land & Paper Rights'` (`DevelopmentPhase` union in `src/app/developments/page.tsx:95` & `DevelopmentProjectModal.tsx:46`).
   - `sectionTag: 'Paper Rights & Approvals'` (`ProjectComment` persisted tag in `initialData.ts:1612, 1693, 2524, 2683` and `commentsLedger` tests).
   - `DevelopmentCostStackTab.tsx:111` (`Sec 118 Arrears:` — directly asserted in `developmentsUI.challenge.test.tsx:808, 832` and `developmentsUI.math.test.tsx:315`) and `PipelineDealCard.tsx:693, 732` (`Sec 118 Arrears:` compact risk chip).
6. **Intentional Brand / Underwriting Copy:**
   - `src/app/page.tsx:28`: `Build a Lump-Sum War Chest` (explicitly kept in `/welcome` Goal Switcher).
   - `src/components/rentals/modals/TenantVettingDrawer.tsx:148, 474`: `Grade D (Decline) • High Default Risk` (credit-scoring risk grade, distinct from the removed `Tenant Default Risk: Arrears Accruing` arrears banner).
   - `src/lib/whatsappFormatter.ts:170, 175, 334, 498` & `src/app/developments/page.tsx:467–468`: Investor/lender WhatsApp pitch lines (`Total Development Cost (TDC)`, `Gross Development Value (GDV)`, `PHASE 2 BRRRR REFINANCE MODEL`) — appropriate for outbound investor summaries.

---

## 4. Recommended Execution Plan (2 Bite-Sized Prompts for Standard Mode)

> **Skip Tier 3 (`whatsappFormatter.ts`)** unless you specifically want outbound investor WhatsApp messages changed — its `TDC`/`GDV`/`BOQ` terms are standard for lender/partner messages and carry 4 coupled test assertions for minimal UX gain.

### Prompt 1 — High-Visibility UI Chrome & Analyzer Development Labels (10 files, 2 E2E updates)
- **Settings & AI Guardrail:** Replace `POC Zero-Gate Experience:` → `Local-First Backup:` / `Optional Cloud Sync:` (`src/app/settings/page.tsx:1009, 1356`, update `e2e/cloud-migration-bridge.spec.ts:55`); rename `AI Integration & Statement Extraction (BYOK)` → `Optional AI Statement Extraction` (`src/app/settings/page.tsx:2500`); change `BYOK` badge → `Optional` (`AiApiKeyGuardrailBanner.tsx:111`).
- **Proposal Builder Chrome, Funding & Dashboard:** Replace `executive tear-sheet` → `1-page investor PDF` (`src/app/proposal/page.tsx:1546, 1643`); `Gross War Chest:` → `Total Capital:` (`src/app/funding/page.tsx:797`); `Adjust Liquid Seed Capital` → `Adjust Liquid Cash Reserve` and `BOQ contractor lines` copy (`src/app/dashboard/page.tsx:297, 804`); `Total Provisional Tax Reserve` → `Estimated Annual Tax Reserve` (`ConsolidatedTaxCard.tsx:46`, update `e2e/competitor-upgrades.spec.ts:295`).
- **Analyzer Development Results & Sticky Ribbon:** Align `Total Dev Cost (TDC)`, `Completed Scheme GDV` / `Completed GDV`, `Debt Wipeout Breakeven` / `Debt Wipeout / Tax`, and `Total TDC` in `AnalyzerResultsGrid.tsx`, `AnalyzerStickyRibbon.tsx`, and `src/app/analyzer/page.tsx` to `Total Build Cost`, `Target Sale Value`, and `Debt Payoff Breakeven` (keeping `TDC`/`GDV` in `title` tooltips).
- **Verification:** `npx.cmd tsc --noEmit` + `npx.cmd vitest run`.

### Prompt 2 — Modals, Archive Views, Development Sub-Labels & `/get-started` Prose Polish (13 files, 3 test updates)
- **Replace Remaining `Seed Capital` → `Liquid Cash Reserve`:** `ExitSaleModal.tsx`, `RefinanceModal.tsx`, `FlipExitModal.tsx`, `FlipToRentalModal.tsx`, `RentalSoldCard.tsx`, `FlipSoldArchiveView.tsx`, and `src/app/rentals/page.tsx:257`.
- **Modals & Sub-Labels:** Update `SarbPmtModal.tsx:149`, `TenantStatement.tsx:427, 2459`, `FlipProjectModal.tsx:1208, 1240, 1248`, `DevelopmentProjectModal.tsx:889, 1054`, `DevelopmentApprovalsTab.tsx:265, 270`, `DevelopmentFinanceTab.tsx:237, 274, 297, 323`, `DevelopmentCostStackTab.tsx:126, 439`, `DevelopmentUnitInventoryTab.tsx:471`, `src/app/developments/page.tsx:300`, and demo task title in `src/lib/store/initialData.ts:3022`.
- **`/get-started` Prose Sync:** Update remaining legacy prose references in `src/lib/onboarding/getStartedContent.ts` (`Gross War Chest − Ring-Fenced`, `Paper Rights`, `Debt Wipeout`, `Tear-Sheet`, `Seed Capital banner`, `BYOK AI key`).
- **Coupled Test Updates:** `developmentsUI.test.tsx`, `developmentsUI.challenge.test.tsx`, and `getStartedContent.test.ts:152`.
- **Verification:** `npx.cmd tsc --noEmit` + `npx.cmd vitest run`.
