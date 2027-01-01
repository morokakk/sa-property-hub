export type PropertyType = 'rental' | 'flip' | 'opportunity' | 'development';
export type DealStrategy = 'Flip' | 'Rental' | 'BRRRR' | 'Development';
export type DevelopmentExitMode = 'Build-to-Sell' | 'Split-Exit Hybrid' | 'Build-to-Rent Hold';

export type DealSource =
  | 'iGrow Rentals'
  | 'Sheriff Auction'
  | 'High-Street Auction'
  | 'Distressed Sale / Repo'
  | 'Private Agent'
  | 'Direct Owner';

export type FundingType =
  | 'Proposal-backed'
  | 'Ad-hoc Friends & Family'
  | 'Private Lender'
  | 'Equity Partner'
  | 'Bank Bond'
  | 'Phased Own-Cash (Brick-by-Brick)'
  | 'Stokvel / Micro-Syndicate'
  | 'DFI / Commercial Facility';

export type ReturnTermType = 'Fixed Interest' | 'Monthly Coupon' | 'Equity Profit Split' | 'Bullet Repayment' | 'Zero Interest';

export type TaskPriority = 'Urgent' | 'High' | 'Medium' | 'Low';
export type TaskStatus = 'Pending' | 'In Progress' | 'Completed';
export type TaskRecurrence = 'None' | 'Weekly' | 'Monthly' | 'Quarterly' | 'Annually';

export interface LinkedEntity {
  type: 'rental' | 'flip' | 'opportunity' | 'development' | 'funding' | 'general';
  id?: string;
  name: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description?: string;
  dueDate: string; // ISO date string YYYY-MM-DD
  priority: TaskPriority;
  status: TaskStatus;
  linkedEntity: LinkedEntity;
  createdAt: string;
  recurrence?: TaskRecurrence;
  recurrenceEndDate?: string; // Optional ISO date string YYYY-MM-DD
  recurrenceGroupId?: string; // Unique ID linking instances in a recurring series
}

// SARS Tax & Acquisition Costs
export interface AcquisitionCostBreakdown {
  purchasePrice: number;
  transferDuty: number;
  conveyancingFee: number;
  bondRegistrationFee: number;
  deedsOfficeFee: number;
  ficaSundries: number;
  totalAcquisitionCost: number;
  isTransferDutyOverridden?: boolean;
  isConveyancingOverridden?: boolean;
  isBondRegOverridden?: boolean;
}

// SARS Section 13sex Tax Shield Model (Off-plan / New Developer Units)
export interface Section13sexCalculation {
  isEligible: boolean;
  buildingDeductionBaseZAR: number; // 55% of acquisition cost
  annualAllowanceZAR: number; // 5% of deduction base = 2.75% of purchase price
  taxRatePercent: number; // e.g. 27% (Corporate), 31% (Individual mid), 45% (Individual top)
  annualTaxSavingsZAR: number; // annualAllowance * (taxRate / 100)
  twentyYearCumulativeSavingsZAR: number; // annualTaxSavings * 20
}

// Mandatory South African Compliance Certificates (CoC)
export type CoCStatus = 'Not Applicable' | 'Pending Inspection' | 'Certified / Valid';

export interface CoCItem {
  type: 'Electrical' | 'Gas' | 'Electric Fence' | 'Plumbing (Cape Town)' | 'Beetle' | 'Approved SG Plans';
  status: CoCStatus;
  certificateNumber?: string;
  issueDate?: string;
  inspectorOrContractor?: string;
}

export interface ComplianceCertificates {
  electrical: CoCItem;
  gas: CoCItem;
  electricFence: CoCItem;
  plumbing?: CoCItem;
  beetle?: CoCItem;
  approvedPlansSG?: CoCItem;
}

// Cloud Drive Link Vault (Google Drive, Dropbox, OTP, Rates Bills)
export interface CloudDriveVault {
  masterFolderUrl?: string; // Google Drive / Dropbox deal folder
  otpDocumentUrl?: string; // Signed Offer to Purchase (OTP)
  ratesBillUrl?: string; // City municipal rates & taxes / levies bill
  titleDeedUrl?: string; // Title deed / SG Diagram / building plans
}

// Qualitative Location & Amenity Scorecard
export type AmenityDistance = '0-5km' | '6-10km' | '10+km';

export interface AmenityScorecard {
  schools: AmenityDistance;
  policeStation: AmenityDistance;
  medicalClinic: AmenityDistance;
  shoppingMall: AmenityDistance;
  compositeGrade: 'A-Grade (Prime Hub)' | 'B-Grade (Accessible)' | 'C-Grade (Outlying)';
  compositeScore: number; // 4 to 12 points
}

export type PropertyTitleType =
  | 'Sectional Title Apartment'
  | 'Freehold House'
  | 'Townhouse / Cluster'
  | 'Multi-unit Commercial';

// Municipal Land Use Schemes & Town Planning Zoning
export type MunicipalZoningCode =
  | 'Residential 1'
  | 'Residential 2'
  | 'Residential 3'
  | 'Residential 4'
  | 'Business 1'
  | 'Business 2'
  | 'Mixed Use'
  | 'Industrial 1'
  | 'Special'
  | 'Agricultural'
  | 'Unzoned / Township Scheme';

export interface ConsentUseFlags {
  secondDwellingPermitted: boolean;
  studentCommuneConsent: boolean;
  backyardMicroUnitsPermitted: boolean;
  homeEnterprisePermitted: boolean;
}

export interface ZoningProfile {
  currentZoning: MunicipalZoningCode;
  targetZoning?: MunicipalZoningCode;
  erfSizeSqm: number;
  farRatio: number; // e.g. 0.5, 1.2
  coveragePercent: number; // e.g. 50, 60
  maxHeightStoreys: number; // e.g. 2, 3, 4
  maxDensityDuPerHa?: number; // e.g. 20, 60, 80
  requiresRezoning: boolean;
  consentUses: ConsentUseFlags;
}

export type PassReason =
  | 'Yield Too Low'
  | 'High Arrears / Municipal Risk'
  | 'Seller Countered Above MAO'
  | 'Title Deed Issues'
  | 'Structural / Damp Report Failed'
  | 'Funding Not Secured'
  | 'Other';

// Opportunity Analyzer Modular Section Layout Customizer
export type AnalyzerSectionId =
  | 'capexRehabStack'
  | 'scorecard'
  | 'holdingExit'
  | 'vacancyAgent'
  | 'opexReserves'
  | 'auctionDistressed'
  | 'pieActRisk'
  | 'mortgageEngine'
  | 'longTermProjections'
  | 'stressTaxOverrides';

export type AnalyzerLayoutPreset = 'full' | 'napkin';

// Occupancy & PIE Act Eviction Risk Profile
export type OccupancyStatus = 'vacant' | 'tenanted_verified' | 'unlawful_occupant';
export type EvictionJurisdiction = 'none' | 'magistrates_court' | 'high_court';

export interface OccupantRiskProfile {
  occupancyStatus: OccupancyStatus;
  evictionRequired: boolean;
  evictionJurisdiction: EvictionJurisdiction;
  estimatedEvictionDelayDays: number; // Default: 0 for vacant/tenanted; 120 days for Magistrate's Court; 240 days for High Court
  budgetedLegalEvictionCostZAR: number; // Default: R 0 for vacant; R 40,000 for Magistrate's Court; R 85,000 for High Court
  monthlySiteSecurityZAR: number; // Default: R 0; editable armed guarding/patrol fee to prevent secondary unlawful occupation
  totalEvictionCarryingCostZAR: number; // Sum of legal litigation fees + compounded interim holding burn across the eviction delay
  possessionObtainedDate?: string; // ISO date string YYYY-MM-DD when physical possession is officially secured
}

export type SouthAfricanProvince =
  | 'Gauteng'
  | 'Western Cape'
  | 'KwaZulu-Natal'
  | 'Eastern Cape'
  | 'Free State'
  | 'Limpopo'
  | 'Mpumalanga'
  | 'North West'
  | 'Northern Cape'
  | 'Other';

export type Province = SouthAfricanProvince;

// Opportunity Analyzer Model
export interface OpportunityDeal {
  id: string;
  title: string;
  address: string;
  city: string;
  province: Province;
  investmentNodeId?: string;
  propertyType?: PropertyTitleType;
  agmDate?: string; // Body Corporate AGM Date (Sectional Title / Cluster)
  source: DealSource;
  openMarketValueZAR: number; // Professional valuation / Lightstone report value
  purchasePrice: number; // Target Purchase Price / Max Bid
  builtInEquityZAR: number; // openMarketValueZAR - purchasePrice
  builtInEquityPercent: number; // (builtInEquityZAR / openMarketValueZAR) * 100
  amenityScorecard?: AmenityScorecard;
  estimatedRehabCost: number;
  monthlyRentalEstimate: number;
  monthlyLevies: number;
  monthlyRatesTaxes: number;
  annualInsurance: number;
  managementFeePercent: number; // e.g. 8%
  agencyVatApplicable?: boolean; // Whether 15% VAT is added on top of agency commission (defaults to true)
  vacancyRatePercent: number; // e.g. 5%
  targetExitPrice: number; // For flip exit
  exitCommissionPercent?: number; // e.g. 5.75% default or 0% override
  bondCancellationFeeZAR?: number; // Conveyancer fee to cancel active bond (defaults to 5200 if bonded)
  earlyTerminationNoticeGiven?: boolean; // Defaults to true (0 penalty); if false, 90 days bank penalty applies
  earlyTerminationPenaltyZAR?: number; // Optional custom bank quote or auto-calculated 90-day interest
  vatExemptAgent?: boolean;
  holdingPeriodMonths: number;
  strategy?: DealStrategy; // 'Flip' | 'Rental' | 'BRRRR' | 'Development'
  // Development Strategy Underwriting Extensions
  developmentType?: DevelopmentType;
  isVatRegisteredDeveloper?: boolean;
  developmentExitMode?: DevelopmentExitMode;
  unitsRetainedCount?: number;
  hardCostPerSqmZAR?: number;
  contingencyPercent?: number;
  softCostAllowancePercent?: number;
  useCustomSoftCosts?: boolean;
  softCosts?: DevelopmentSoftCosts;
  preApprovalMonths?: number;
  constructionMonths?: number;
  monthlyPreApprovalBurnZAR?: number;
  monthlyConstructionBurnZAR?: number;
  seniorDebtLtcPercent?: number;
  sCurveUtilizationPercent?: number;
  preSalesHurdlePercent?: number;
  projectedDevTdcZAR?: number;
  projectedDevGdvZAR?: number;
  projectedDevNetProfitZAR?: number;
  projectedDevPocPercent?: number;
  interestRateMargin?: number; // deal interest rate margin / spread vs Prime (e.g. +0.50% or -0.50%)
  monthlyHoldingCostZAR?: number;
  monthlyBondPaymentZAR?: number;
  monthlyOtherHoldingCostZAR?: number;
  monthlyMaintenanceReserveZAR?: number; // e.g. R 800
  monthlyPrepaidVendingFeeZAR?: number; // e.g. R 150
  monthlyCommunalServicesZAR?: number; // e.g. R 2500 (Wi-Fi, cleaning, security)
  // Multi-Unit, Syndication & BRRRR Underwriting Extensions
  numberOfUnits?: number; // Default: 1 — Quantity of residential/sectional title units in the acquisition
  floorAreaSqm?: number; // Default: 0 — Total combined floor area in square metres (m²)
  isVatInclusiveDeveloperSale?: boolean; // Default: false — Developer/off-plan purchase where VAT is included and SARS Transfer Duty is R 0
  tenantPlacementFeePercent?: number; // Default: 0 — Tenant procurement fee (% of gross rent) amortized monthly into OpEx
  annualSpvAdminAuditFeeZAR?: number; // Default: 0 — Annual SPV accounting, audit, or platform admin fee amortized monthly (annualSpvAdminAuditFeeZAR / 12)
  refinanceLtvPercent?: number; // Default: 75 — Post-rehab refinance LTV percentage for BRRRR strategy underwriting
  // Financing
  loanToValuePercent: number; // e.g. 80% or 0% for cash
  bondLTV: number; // e.g. 100% or 80%
  depositZAR: number; // e.g. R 0 or R 200,000
  interestRatePercent: number; // SA Prime ~11.75%
  loanTermYears: number; // e.g. 20
  extraMonthlyPaymentZAR?: number; // Optional voluntary extra capital repayment on the bond (ZAR/month). Principal only. Default 0.
  // Long-Term Projections & Escalation Assumptions
  annualCapitalGrowthPercent?: number; // e.g. 5%
  annualRentalEscalationPercent?: number; // e.g. 6%
  annualExpenseInflationPercent?: number; // e.g. 6%
  bondTermYears?: number; // e.g. 20 or 30
  // Overrides
  customTransferDuty?: number;
  customConveyancing?: number;
  customBondReg?: number;
  // Auction Outlays & Distressed Arrears
  auctioneerCommissionZAR?: number;
  municipalArrearsZAR?: number;
  auctionReservePriceZAR?: number;
  isNoReserveAuction?: boolean;
  sheriffVatRegistered?: boolean;
  privateAuctionCommissionPercent?: number;
  useUnknownArrearsBuffer?: boolean;
  sheriffOffice?: string;
  auctionDate?: string; // ISO YYYY-MM-DD
  auctionRegistrationFeeZAR?: number;
  // Occupancy & PIE Act Eviction Risk Profile
  occupantRisk?: OccupantRiskProfile;
  // Section 13sex Tax Incentive
  section13sex?: Section13sexCalculation;
  // Cloud Drive Link Vault
  driveVault?: CloudDriveVault;
  // Municipal Zoning & Town Planning Envelope
  zoningProfile?: ZoningProfile;
  // P4: Ancillary Income Array
  ancillaryIncomes?: AncillaryIncome[];
  // Calculated outputs
  costs: AcquisitionCostBreakdown;
  grossYield: number; // %
  capRate: number; // Net Initial Yield %
  netRoi: number; // %
  monthlyCashFlow: number; // ZAR
  initialCapitalRequired?: number; // ZAR: Deposit + duty + legal + capex
  projectedFlipNetProfit: number; // ZAR
  projectedFlipRoi: number; // %
  // Funding Campaign & Investor Terms
  fundingRequiredZAR?: number;
  capitalRaisedZAR?: number;
  primaryFunderName?: string;
  primaryFunderContact?: string;
  primaryFunderType?: 'Private Lender' | 'Syndicate JV Partner' | 'Friends & Family' | 'Equity Partner';
  coFundersNotes?: string;
  promisedReturnType?: ReturnTermType;
  promisedReturnRatePercent?: number;
  promisedPayoutSchedule?: 'Monthly Interest' | 'Quarterly' | 'At Exit (Maturity)' | 'Bi-Annual';
  securityOffered?: string;
  status: 'Screening' | 'Offer Submitted' | 'Due Diligence' | 'Promoted to Flip' | 'Promoted to Rental' | 'Promoted to Development' | 'Passed';
  passReason?: PassReason;
  passNotes?: string;
  passedAt?: string;
  notes?: string;
  commentsLedger?: ProjectComment[];
  createdAt: string;
}

// Funding Tranche for Phased Milestone Disbursements
export interface FundingTranche {
  id: string;
  name: string; // e.g., "Tranche 1: Acquisition", "Tranche 2: First Fix"
  amountZAR: number;
  disbursedDate?: string;
  isDisbursed: boolean;
  linkedMilestonePhase?: 'Deposit' | 'First Fix / Wet Works' | 'Finishes' | 'Retention';
  verifiedPhysicalProgress?: boolean;
}

// Funding & Capital Tracker
export interface FundingSource {
  id: string;
  lenderName: string;
  entityOrContact: string;
  emailPhone: string;
  fundingType: FundingType;
  capitalAmountZAR: number; // Principal / Total Facility
  drawnAmountZAR?: number; // Cumulative drawn balance for revolving / construction facilities
  disbursementDate: string; // YYYY-MM-DD
  maturityDate: string; // YYYY-MM-DD
  returnTermsType: ReturnTermType;
  returnRatePercent: number; // e.g. 14% p.a. or 30% profit split
  paymentSchedule: 'Monthly Interest' | 'Quarterly' | 'At Exit (Maturity)' | 'Bi-Annual';
  linkedDealId?: string; // Links to flip or rental
  linkedDealName?: string;
  totalRepaidZAR: number;
  totalInterestPaidZAR?: number; // Total monthly coupon / interest paid (separate from principal repayment)
  status: 'Active' | 'Accruing' | 'Standby' | 'Matured' | 'Settled';
  contactPerson?: string;
  securityOffered?: string;
  notes?: string;
  tranches?: FundingTranche[];
  delayExtensionDays?: number; // Days extended due to linked deal delays
  originalMaturityDate?: string;
  delayNotes?: string;
  lastPaymentReference?: string;
}

// Bill of Quantities (BOQ) Item
export interface BOQItem {
  id: string;
  category: 'Demolition & Prep' | 'Plumbing & Wet Works' | 'Electrical & Lighting' | 'Ceilings & Drywall' | 'Kitchen & Cabinetry' | 'Bathrooms' | 'Flooring & Tiling' | 'Painting & Finishes' | 'Roofing & Structural' | 'Security & Exterior';
  itemDescription: string;
  unit: string; // e.g., "m2", "linear m", "units", "lump sum"
  quantity: number;
  baselineUnitCostZAR: number;
  baselineTotalZAR: number;
  actualCostZAR: number;
  varianceZAR: number; // actual - baseline
  supplierOrContractor: string;
  status: 'Not Started' | 'Quoted' | 'In Progress' | 'Completed';
  invoiceRef?: string;
  milestonePhase?: 'Deposit' | 'First Fix / Wet Works' | 'Finishes' | 'Retention';
  retentionPercent?: number; // e.g. 10% or 20% held until practical completion
  isSponsoredOrBarter?: boolean;
  commercialRetailValueZAR?: number; // Market value if purchased at retail
  actualCashOutflowZAR?: number; // Actual cash paid out after discounts/sponsorships
}

// Local Supplier & Contractor Directory
export interface LocalSupplier {
  id: string;
  name: string;
  category:
    | 'Hardware & Timber'
    | 'Plumbing Supplies'
    | 'Electrical Supplies'
    | 'Tiles & Sanitary'
    | 'Paint & Finishes'
    | 'General Building Merchant'
    | 'Specialist Contractor'
    | 'Maintenance & Handyman'
    | 'Professional / Consultant';
  branchLocation: string; // e.g., Sandton, Cape Town Foreshore, Umhlanga, Menlyn
  contactPerson?: string;
  phone: string;
  email?: string;
  accountNumber?: string;
  discountTerms?: string; // e.g., "5% Trade Account Net 30"
  hasCoC?: boolean; // Certificate of Compliance (Electrician / Plumber)
  rating: number; // 1-5
}

// Buy-and-Flip Project
export interface FlipProject {
  id: string;
  title: string;
  address: string;
  city: string;
  province?: Province;
  investmentNodeId?: string;
  propertyType?: PropertyTitleType;
  agmDate?: string;
  purchaseDate: string;
  purchasePriceZAR: number;
  acquisitionCostsZAR: number; // Transfer + legal
  baselineRenovationBudgetZAR: number;
  strategy?: DealStrategy; // Defaults to 'Flip'
  projectStrategy?: 'flip_for_sale' | 'build_to_rent'; // 'flip_for_sale' (default) vs 'build_to_rent' (hold for multi-let rental)
  source?: DealSource;
  numberOfUnits?: number; // e.g. 1 or multi-unit block
  floorAreaSqm?: number; // Total floor area in square metres (m²)
  // Holding Period Carrying Costs
  estimatedDurationMonths?: number;
  monthlyHoldingCostZAR?: number; // Total monthly holding cost
  monthlyBondPaymentZAR?: number; // Interim bond interest / repayment
  monthlyLeviesZAR?: number; // HOA / Body corporate levies (strictly R0 for Freehold)
  monthlyRatesTaxesZAR?: number; // City municipal rates & taxes
  monthlyOtherHoldingCostZAR?: number; // Site security, builder risk insurance, standing utilities
  municipalValuationZAR?: number; // Official municipal property valuation from CoJ bill
  bondPaymentEffectiveDate?: string; // e.g. '2026-04'
  targetExitPriceZAR: number;
  exitCommissionPercent?: number; // Defaults to 5.75% (5% + 15% VAT). Set 0 for direct/off-market private sales
  bondCancellationFeeZAR?: number; // Legal fee for bond cancellation (defaults to 5200 if bonded, 0 if cash)
  earlyTerminationNoticeGiven?: boolean; // Defaults to true; if false, 90 days bank penalty applies
  earlyTerminationPenaltyZAR?: number; // 90-day early settlement penalty
  targetCompletionDate: string;
  currentPhase: 'Acquisition & Conveyancing' | 'Strip & Demolition' | 'First Fix (Plumbing/Elec)' | 'Finishes & Tiling' | 'Snagging' | 'Staging & Marketing' | 'Sold / Awaiting Transfer';
  boq: BOQItem[];
  linkedFundingIds: string[];
  status: 'Active' | 'Completed' | 'Delayed';
  notes?: string;
  cocChecklist?: ComplianceCertificates;
  driveVault?: CloudDriveVault;
  zoningProfile?: ZoningProfile;
  // Funding Campaign & Investor Terms
  fundingRequiredZAR?: number;
  capitalRaisedZAR?: number;
  primaryFunderName?: string;
  primaryFunderContact?: string;
  primaryFunderType?: 'Private Lender' | 'Syndicate JV Partner' | 'Friends & Family' | 'Equity Partner';
  coFundersNotes?: string;
  promisedReturnType?: ReturnTermType;
  promisedReturnRatePercent?: number;
  promisedPayoutSchedule?: 'Monthly Interest' | 'Quarterly' | 'At Exit (Maturity)' | 'Bi-Annual';
  securityOffered?: string;
  // Realized Sale / Exit Fields
  actualSalePriceZAR?: number;
  netCashProceedsZAR?: number;
  soldDate?: string;
  exitNotes?: string;
  exitStrategy?: 'Sold' | 'BRRRR';
  convertedToRentalId?: string;
  graduatedUnitsCount?: number; // Number of units already handed over to /rentals (default 0)
  linkedRentalPropertyId?: string; // ID of the target RentalProperty created during Phase 1 handover so subsequent graduations merge into the same title deed
  // Professional SA Flipping Extensions (Archetype Alignment)
  taxEntityType?: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax';
  municipalClearance?: {
    sec118ArrearsZAR: number;
    advanceCouncilDepositZAR: number; // 4-6 months rates in advance
    rccApplicationDate?: string;
    rccIssueDate?: string; // ISO date YYYY-MM-DD when RCC was issued (triggers SA Sec 118(1A) 60-day validity window)
    councilRefNumber?: string; // Municipal clearance application / certificate reference number
    rccStatus: 'Pending Application' | 'Figures Issued' | 'Paid & Awaiting Certificate' | 'Disputed' | 'Certificate Issued';
    disputeNotes?: string;
  };
  drawSchedule?: {
    depositPaid: boolean;
    firstFixApproved: boolean;
    finishesApproved: boolean;
    retentionReleased: boolean;
  };
  occupantRisk?: OccupantRiskProfile;
  commentsLedger?: ProjectComment[];
}

// Maintenance Log Item
export interface MaintenanceLog {
  id: string;
  dateLogged: string;
  issueDescription: string;
  category: 'Plumbing' | 'Electrical' | 'Appliance' | 'Structural' | 'General Wear';
  contractorName: string;
  costZAR: number; // May be 0 while status is 'Open' or 'In Progress' (awaiting quote / final invoice)
  status: 'Open' | 'In Progress' | 'Resolved';
  reportedByTenant?: boolean;
  invoiceRef?: string;
  loggedByRole?: 'owner' | 'manager';
  loggedByEmail?: string;
}

// Pre-Lease Tenant Vetting & PIE Act Risk Assessment
export type TenantRiskGrade =
  | 'Grade A (Low Risk)'
  | 'Grade B (Moderate Risk)'
  | 'Grade C (High Risk)'
  | 'Grade D (Decline)';

export type DepositMultiplier = 0 | 1 | 1.5 | 2;

export interface TenantVettingScorecardInputs {
  assessmentDate: string; // YYYY-MM-DD
  popiaConsentRecorded: boolean;
  bureauCreditScore: number; // 0–999
  verifiedNetMonthlyIncomeZAR: number;
  monthlyCpaDebtCommitmentsZAR: number;
  hasOpenJudgmentsOrDefaults: boolean;
  unpaidDebitOrderCount: number;
}

export interface TenantVettingScorecardOutputs {
  rentToIncomePercent: number;
  totalDebtToIncomePercent: number;
  creditScorePoints: number; // 0..35
  rentToIncomePoints: number; // 0..25
  debtToIncomePoints: number; // 0..20
  adverseHistoryPoints: number; // 0..10
  bankingStabilityPoints: number; // 0..10
  compositeScore: number; // 0..100
  riskGrade: TenantRiskGrade;
  recommendedDepositMultiplier: DepositMultiplier;
  isHardFailure: boolean;
  hardFailureReasons?: string[];
  isPendingInputs?: boolean;
}

export interface TenantVettingScorecard extends TenantVettingScorecardInputs, TenantVettingScorecardOutputs {}

// 8-Point Property Inspection & Deposit Deduction Engine (SA Rental Housing Act Section 5)
export type InspectionCondition = 'Good' | 'Fair' | 'Defective' | 'N/A';

export type InspectionCategory =
  | 'Walls, Paint & Ceilings'
  | 'Floors, Tiles & Skirting'
  | 'Doors, Locks, Keys & Remotes'
  | 'Windows, Glass & Blinds'
  | 'Plumbing, Taps & Geyser'
  | 'Electrical, Lights & Plugs'
  | 'Kitchen Stove, Oven & Cupboards'
  | 'Meters, Exterior & Parking';

export interface InspectionItem {
  category: InspectionCategory;
  ingoingCondition: InspectionCondition;
  ingoingNotes?: string;
  exitCondition?: InspectionCondition;
  exitNotes?: string;
  repairDeductionZAR?: number; // Deducted from deposit on Exit
}

export interface LeaseInspectionRecord {
  ingoingDate?: string; // YYYY-MM-DD
  ingoingTenantAgreed?: boolean;
  ingoingTenantAgreedDate?: string; // YYYY-MM-DD
  ingoingPhotoVaultUrl?: string;
  exitDate?: string; // YYYY-MM-DD
  exitTenantAgreed?: boolean;
  exitTenantAgreedDate?: string; // YYYY-MM-DD
  exitPhotoVaultUrl?: string;
  items: InspectionItem[];
}

export type TenantDepartureReason =
  | 'Relocating / work transfer'
  | 'Lease expired / non-renewal'
  | 'Purchased own home'
  | 'Rent affordability / downsizing'
  | 'Upsizing / larger property'
  | 'Eviction / breach of lease'
  | 'Notice by landlord'
  | 'Other';

// Active Lease
export interface Lease {
  id: string;
  unitName: string;
  tenantName: string;
  tenantPhone?: string;
  tenantEmail?: string;
  leaseStartDate: string;
  leaseEndDate: string;
  monthlyRentZAR: number;
  depositHeldZAR: number;
  annualEscalationPercent: number;
  status: 'Occupied' | 'Vacant' | 'Notice Given';
  arrearsOpeningBalanceZAR?: number;
  unpaidUtilityArrearsZAR?: number;
  guarantorName?: string; // e.g. Parent/Guardian Deed of Suretyship, or Corporate Sponsor
  guarantorContact?: string; // phone or corporate AP email
  deedOfSuretyshipRef?: string; // Reference to signed Deed of Suretyship doc / vault link
  vettingScorecard?: TenantVettingScorecard;
  inspectionRecord?: LeaseInspectionRecord;
  roomType?: string; // e.g. Executive Suite, En-Suite Single, Shared Room, Garden Cottage
  noticeGivenDate?: string; // 'YYYY-MM-DD'
  vacationDate?: string; // 'YYYY-MM-DD' (intended or target move-out date)
  noticeReason?: TenantDepartureReason | string;
  noticeNotes?: string;
  statementToken?: string; // 128-bit unguessable UUID token for public tenant statement portal
  utilityType?: 'postpaid' | 'prepaid_submeter' | 'hybrid';
}

// Archived / Past Tenant Lease Record
export interface ArchivedLease {
  id: string;
  unitName: string;
  tenantName: string;
  tenantPhone?: string;
  tenantEmail?: string;
  leaseStartDate: string;
  leaseEndDate: string;
  monthlyRentZAR: number;
  depositHeldZAR: number;
  depositRefundedZAR?: number; // Actual net deposit refunded to departing tenant
  annualEscalationPercent?: number;
  roomType?: string;
  noticeGivenDate?: string;
  vacationDate: string; // actual date vacated
  departureReason: TenantDepartureReason | string;
  forwardingNotes?: string;
  archivedAt: string; // ISO timestamp
  statementToken?: string;
  inspectionRecord?: LeaseInspectionRecord;
}

export type RentalApplicantStatus = 'Viewing' | 'Applied' | 'Vetted' | 'Declined';
export type RentalApplicantSource = 'Walk-In' | 'WhatsApp' | 'Property24' | 'Facebook' | 'Referral';

export interface RentalApplicant {
  id: string;
  unitName: string; // Specific unitName from leases[] or 'Any / Waitlist'
  fullName: string;
  phone: string;
  monthlyBudgetZAR: number;
  status: RentalApplicantStatus;
  source?: RentalApplicantSource;
  desiredMoveInDate?: string;
  statedNetIncomeZAR?: number;
  notes?: string;
  vettingScorecard?: TenantVettingScorecard;
  recommendedDepositZAR?: number;
  loggedByManager?: boolean;
  loggedByManagerName?: string;
  loggedByUserId?: string;
  submittedForOwnerApprovalAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AncillaryIncome {
  id: string;
  type: 'cell_tower' | 'billboard' | 'parking' | 'storage' | 'other';
  tenantName: string;
  monthlyRentZAR: number;
  annualEscalationPercent: number;
  contractStartDate: string;
  contractEndDate: string;
  vatApplicable: boolean;
  notes?: string;
}

// Tenant Payment Ledger Record
export type PaymentMethod =
  | 'EFT'
  | 'Cash Deposit'
  | 'Debit Order'
  | 'Instant EFT / Card'
  | 'Deposit Applied'
  | 'Other';

/** Portion of a payment / write-off applied to a specific billing month. */
export interface PaymentAllocation {
  periodMonth: string; // 'YYYY-MM'
  amountZAR: number;
}

export interface TenantPaymentRecord {
  id: string;
  propertyId: string;
  leaseId?: string;
  periodMonth: string; // e.g. '2026-04' (primary / first allocated month)
  paymentDate: string; // 'YYYY-MM-DD'
  amountReceivedZAR: number;
  paymentMethod: PaymentMethod;
  reference?: string;
  notes?: string;
  createdAt: string;
  /**
   * Optional split of a single payment across billing months (must sum to amountReceivedZAR).
   * Legacy payments without allocations count fully toward periodMonth (or month of paymentDate).
   */
  allocations?: PaymentAllocation[];
  loggedByRole?: 'owner' | 'manager';
  loggedByEmail?: string;
}

export type ArrearsWriteOffReason =
  | 'Tenant absconded'
  | 'Settlement / discount agreed'
  | 'Uncollectable / bad debt'
  | 'Absconded'
  | 'Negotiated Settlement'
  | 'Prescribed / Statute Barred'
  | 'Uncollectable'
  | 'Dispute Concession'
  | 'Other';

/** Audited write-off of tenant arrears (bad debt — tax-deductible loss, not income). */
export interface ArrearsWriteOff {
  id: string;
  leaseId?: string;
  date: string; // 'YYYY-MM-DD'
  amountZAR: number;
  reason: ArrearsWriteOffReason;
  notes?: string;
  allocations: PaymentAllocation[];
  createdAt: string;
}

// SARS Section 11(a) Property Transaction Ledger Record
export type TransactionCategory =
  | 'gross_rent'
  | 'rates_taxes'
  | 'levies'
  | 'bond_interest'
  | 'bond_capital'
  | 'agent_commission'
  | 'repairs_maintenance'
  | 'insurance'
  | 'other';

export interface Transaction {
  id: string;
  propertyId: string;
  date: string; // YYYY-MM-DD
  category: TransactionCategory;
  amountZAR: number;
  invoiceRef?: string;
  description?: string;
}

// Active Rental Property
export interface RentalProperty {
  id: string;
  title: string;
  address: string;
  city: string;
  province?: Province;
  investmentNodeId?: string;
  portfolioGroup?: string;
  propertyType: PropertyTitleType;
  source?: DealSource;
  numberOfUnits?: number; // e.g. 1 or multi-unit block
  floorAreaSqm?: number; // Total floor area in square metres (m²)
  agmDate?: string;
  marketValueZAR: number;
  purchasePriceZAR: number;
  purchaseDate: string;
  outstandingBondBalanceZAR: number;
  bondInterestRatePercent: number; // e.g. 11.5%
  loanTermYears?: number; // e.g. 20 (Retail), 15 (DFI / uMaStandi / TUHF), 10 (Commercial)
  monthlyBondPaymentZAR: number;
  bondCancellationFeeZAR?: number; // Conveyancer fee to cancel active bond upon disposal (defaults to 5200 if bonded)
  earlyTerminationNoticeGiven?: boolean; // Defaults to true; if false, 90 days bank penalty applies
  earlyTerminationPenaltyZAR?: number; // 90-day bank early settlement penalty
  exitCommissionPercent?: number; // Defaults to profile default (e.g. 5.75%), 0% for private sale
  extraMonthlyPaymentZAR?: number; // Optional voluntary extra capital repayment on the bond (ZAR/month). Principal only. Default 0.
  bondPaymentEffectiveDate?: string; // e.g. '2026-04' (upcoming forward-only month)
  bondRevisionNote?: string; // e.g. 'SARB 25bps repo rate cut'
  // Tenant & Lease details
  leases: Lease[];
  // Agency & Property Management
  managementType?: 'Self-Managed' | 'Agency';
  agencyName?: string;
  agencyCommissionPercent?: number;
  agencyVatApplicable?: boolean;
  agencyContact?: string;
  // Monthly Cash Flow Ledger
  monthlyGrossRentZAR: number;
  monthlyLeviesZAR: number;
  monthlyRatesTaxesZAR: number;
  monthlyAgentFeeZAR: number;
  monthlyMaintenanceReserveZAR: number;
  monthlyCommunalServicesZAR?: number; // consolidated monthly OpEx for uncapped Wi-Fi, domestic cleaner, security armed response, and garden care
  annualBuildingInsuranceZAR?: number; // Homeowner structural insurance for Freehold properties
  // Tenant Payments & Calculated Arrears Ledger
  paymentRecords?: TenantPaymentRecord[];
  arrearsWriteOffs?: ArrearsWriteOff[];
  arrearsOpeningBalanceZAR?: number;
  unpaidUtilityArrearsZAR?: number; // kept synchronized with calculated arrears for backward compatibility
  maintenanceHistory: MaintenanceLog[];
  status: 'Occupied' | 'Vacant' | 'Notice Given' | 'Partially Vacant' | 'Sold';
  archivedLeases?: ArchivedLease[];
  applicants?: RentalApplicant[];
  cocChecklist?: ComplianceCertificates;
  driveVault?: CloudDriveVault;
  zoningProfile?: ZoningProfile;
  notes?: string;
  // Realized Sale / Exit Fields
  actualSalePriceZAR?: number;
  netCashProceedsZAR?: number;
  soldDate?: string;
  exitNotes?: string;
  // BRRRR & Development Lifecycle Fields
  convertedFromFlipId?: string;
  convertedFromDevelopmentId?: string;
  section13SexEligible?: boolean;
  isBrrrrProperty?: boolean;
  totalEquityExtractedZAR?: number;
  totalCapitalDeployedZAR?: number; // Reconciled full accumulated cost basis across phased graduations
  refinanceHistory?: RentalRefinanceRecord[];
  // Historical Utility Statements & Variance Ledger
  utilityStatements?: UtilityStatement[];
  // Physical & Municipal Meter Readings
  meterReadings?: MeterReading[];
  
  // P1: Rental Tax Reserve
  taxEntityTypeOverride?: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax';
  section13sexAnnualShieldZAR?: number;
  // P2: Utility Type Attribute
  utilityType?: 'postpaid' | 'prepaid_submeter' | 'hybrid';
  prepaidVendorName?: string;
  monthlyPrepaidVendingFeeZAR?: number;
  // P4: Ancillary Income Array
  ancillaryIncomes?: AncillaryIncome[];
  // Property Meter Registry (Multiple meters per property, multi-tenant units, council mains)
  meterRegistry?: PropertyMeter[];
  // SARS ITR12 Property Actual Transactions
  transactions?: Transaction[];
  // Funding Campaign Fields
  fundingRequiredZAR?: number;
  capitalRaisedZAR?: number;
  primaryFunderName?: string;
  primaryFunderContact?: string;
  primaryFunderType?: 'Private Lender' | 'Syndicate JV Partner' | 'Friends & Family' | 'Equity Partner';
  coFundersNotes?: string;
  promisedReturnType?: ReturnTermType;
  promisedReturnRatePercent?: number;
  promisedPayoutSchedule?: 'Monthly Interest' | 'Quarterly' | 'At Exit (Maturity)' | 'Bi-Annual';
  securityOffered?: string;
}

// Property Meter Registry Record
export interface PropertyMeter {
  id: string;
  meterNumber: string; // Serial Number found on physical meter
  utilityType: 'water' | 'electricity';
  meterType: 'council_main' | 'sub_meter';
  unitName?: string; // e.g. "Main House", "Cottage A", or unit reference
  tenantId?: string; // Optional linked lease / tenant id
  location?: string; // e.g. "Front boundary wall", "Under kitchen sink"
  notes?: string;
  createdAt: string;
}

// Municipal Revenue Office Contact (Central Directory)
export interface MunicipalContact {
  id: string;
  municipalityName: string; // e.g. "City of Johannesburg (CoJ)"
  shortCode: string; // e.g. "COJ", "CPT", "ETH", "TSH", "EKU", "PLK", "MAN", "NMB"
  revenueEmail: string; // Primary email to lodge billing dispute
  escalationEmail?: string; // Secondary / ombudsman / regional email
  phone?: string;
  website?: string;
  notes?: string;
  isCustom?: boolean;
}

// Municipal Dispute Letter & PDF Export Parameters
export interface DisputeLetterData {
  propertyTitle: string;
  propertyAddress: string;
  municipalityName: string;
  municipalityEmail: string;
  date: string; // YYYY-MM-DD
  accountNumber: string;
  billDate: string; // YYYY-MM-DD
  utilityType: 'water' | 'electricity';
  municipalReading: number;
  physicalReading: number;
  meterNumber: string;
  photoDate: string; // YYYY-MM-DD
  photoFilename?: string;
  photoBase64?: string; // Downscaled JPEG data URL
  photoBytes?: Uint8Array; // Raw JPEG bytes for pdf-lib
  discrepancyUnits?: number;
  effectiveTariff?: number;
  estimatedOverchargeZAR?: number;
  referenceNumber?: string;
  senderName: string;
  senderPhone: string;
  senderEmail: string;
}

// Municipal Meter Dispute Status & Reason Types
export type MeterDisputeStatus =
  | 'Open / Lodged'
  | 'Under Investigation'
  | 'Credit Note Pending'
  | 'Resolved';

export type MeterDisputeReason =
  | 'council_over_estimate'
  | 'meter_fault'
  | 'incorrect_meter_number'
  | 'dials_reversed'
  | 'unexplained_spike'
  | 'other';

// Physical & Municipal Meter Reading Record
export interface MeterReading {
  id: string;
  date: string; // YYYY-MM-DD
  utilityType: 'electricity' | 'water';
  readingValue: number;
  previousReadingValue?: number;
  consumption?: number; // KL for water, kWh for electricity
  meterNumber?: string;
  readingType?: 'Actual' | 'Estimated';
  source: 'pdf-extracted' | 'manual';
  photoUrl?: string;
  notes?: string;
  createdAt: string;
  loggedByRole?: 'owner' | 'manager';
  loggedByEmail?: string;

  // Municipal Dispute Extension
  isDisputed?: boolean;
  disputeStatus?: MeterDisputeStatus;
  disputeReason?: MeterDisputeReason;
  disputeReferenceNumber?: string; // Council ticket / C-Ref (e.g. "ETH-2026-88192" or "CoJ 80019284")
  disputedStatementId?: string; // ID of the contested UtilityStatement
  disputedMunicipalReadingValue?: number; // What the municipality claimed on their statement
  disputeDifferenceConsumption?: number; // Municipal - Independent (positive = council over-billed)
  disputeEffectiveTariffPerUnit?: number; // Derived or overridden rate (ZAR / kWh or ZAR / KL)
  disputeEstimatedRandImpactZAR?: number; // Estimated financial impact of the discrepancy
  disputeLodgedDate?: string;
  disputeResolutionNotes?: string;

  // Municipal Dispute Resolution Extension
  disputeResolutionOutcome?: MeterDisputeResolutionOutcome;
  disputeResolutionDate?: string; // YYYY-MM-DD
  disputeAgreedReadingValue?: number; // Final agreed dial reading
  disputeAgreedConsumption?: number; // Final agreed consumption (units)
  disputeSettledCreditZAR?: number; // Final credited amount in Rand (0 if rejected)
  disputeCreditNoteNumber?: string; // Council credit note invoice / reversal #
}

export type MeterDisputeResolutionOutcome =
  | 'accepted_actuals'
  | 'credit_note_issued'
  | 'compromise_reading'
  | 'dispute_rejected';

// Municipal / Eskom Utility Statement Record
export interface UtilityStatement {
  id: string;
  statementDate: string; // YYYY-MM-DD (e.g. '2025-04-03')
  billingPeriod?: string; // e.g. 'April 2025' or '10 Aug 2026 - 09 Sep 2026'
  accountNumber?: string;
  provider: 'City of Johannesburg' | 'City of Cape Town' | 'Eskom' | 'City Power' | 'iGrow Rentals' | 'Other' | string;
  billingType?: 'itemized' | 'bundled'; // 'bundled' for iGrow / Body Corporate single recovery
  bundledUtilitiesZAR?: number; // e.g. 477.07 for "Water, Sewerage, Refuse & Common"
  bundledUtilityLabel?: string; // default: "Water, Sewerage, Refuse & Common"
  electricityZAR: number;
  waterZAR: number;
  refuseZAR: number;
  sewerageZAR: number;
  propertyRatesZAR?: number;
  municipalVatZAR?: number;
  totalDueZAR: number; // Current charges (rates + utilities)
  // Managing agent statement metadata & sync
  propertyName?: string; // Scheme or complex title extracted from statement (e.g. "Clearwater Village 128", "The Blyde 402")
  propertyAddress?: string;
  bodyCorporateLeviesZAR?: number;
  agencyCommissionZAR?: number;
  agencyCommissionVatZAR?: number;
  isCommissionInclusiveOfVat?: boolean;
  netDisbursementZAR?: number;
  tenantRentBilledZAR?: number;
  depositHeldZAR?: number;
  tenantName?: string;
  municipalValuationZAR?: number; // Extracted municipal property valuation (e.g. CoJ "Market Value R 3,180,000.00")
  rawText?: string;
  parsedVia: 'byok-llm' | 'regex-fallback' | 'manual';
  extractedMeterReadings?: Omit<MeterReading, 'id' | 'createdAt'>[];
  tenantBillingMethod?: 'municipal_statement' | 'independent_actuals';
  createdAt: string;
}

// Rental Refinance Audit Record
export interface RentalRefinanceRecord {
  id: string;
  refinanceDate: string;
  newBankValuationZAR: number;
  newMonthlyBondPaymentZAR: number;
  cashEquityPulledOutZAR: number;
  newBondBalanceZAR: number;
  notes?: string;
}

// Parameters for converting an active Flip to a Rental (BRRRR)
export interface FlipToRentalConversionParams {
  flipId: string;
  initialGrossRentZAR: number;
  marketValuationZAR?: number;
  numberOfUnits?: number;
  unitsToGraduateNow?: number; // Number of units graduating in the current handover phase
  loanTermYears?: number;
  bondInterestRatePercent?: number;
  tenantName?: string;
  tenantPhone?: string;
  tenantEmail?: string;
  leaseStartDate?: string;
  leaseEndDate?: string;
  depositHeldZAR?: number;
  managementType?: 'Self-Managed' | 'Agency';
  agencyName?: string;
  agencyCommissionPercent?: number;
  notes?: string;
}

// Parameters for refinancing a Rental property (BRRRR)
export interface RentalRefinanceParams {
  rentalId: string;
  newBankValuationZAR: number;
  newMonthlyBondPaymentZAR: number;
  cashEquityPulledOutZAR: number;
  newBondBalanceZAR: number;
  refinanceDate?: string;
  newLoanTermYears?: number;
  newInterestRatePercent?: number;
  notes?: string;
}

export interface EquityExtractionAlert {
  propertyId: string;
  propertyTitle: string;
  currentLTV: number;
  extractableEquityZAR: number;
  monthsStabilized: number;
  isRipe: boolean;
}

// Global Portfolio Aggregates
export interface PortfolioSummary {
  totalGrossAssetValue: number;
  totalRentalValue: number;
  totalFlipValue: number;
  liquidCapitalReserve: number;
  ringFencedWorkingCapital: number; // Retentions + Committed Pending Milestones + Council Deposits
  freeUnallocatedCash: number; // liquidCapitalReserve - ringFencedWorkingCapital
  unallocatedFundingReserve: number;
  deployableWarChest: number; // liquidCapitalReserve + unallocatedFundingReserve (Gross cash + pre-approved credit lines)
  totalAvailablePurchasingPower: number;
  totalFundingLiabilities: number;
  totalPrivateFundingLiability: number;
  totalBondLiabilities: number;
  netEquity: number;
  monthlyNetRentalCashflow: number;
  totalProjectedFlipProfits: number; // Backward-compatible alias for totalGrossProjectedFlipProfits
  totalGrossProjectedFlipProfits: number; // Pre-tax pipeline profit
  totalSarsFlipTaxReserve: number; // SARS corporate tax on flips (27% Company / 45% Individual)
  totalSarsRentalTaxReserve: number; // SARS annual rental cash flow tax liability
  totalSarsProvisionalTaxReserve: number; // Total SARS provisional tax liability (Flip tax + Rental tax)
  totalNetProjectedFlipProfits: number; // Net realizable equity after flip tax
  totalRealizedFlipProfits: number;
  activeRentalsCount: number;
  soldRentalsCount: number;
  activeFlipsCount: number;
  completedFlipsCount: number;
  pendingOpportunitiesCount: number;
  annualRentalTaxReserve: number;
  monthlyRentalTaxReserve: number;
  equityAlerts: EquityExtractionAlert[];
  totalDevelopmentValue?: number;
  developmentsValueZAR?: number;
  developmentsAllocationPercent?: number;
  activeDevelopmentsCount?: number;
  totalDevelopmentLiabilities?: number;
  totalDevelopmentDebtLiability?: number;
}

// Regional Investment Node Custom Benchmark Overrides
export interface CustomNodeBenchmarkOverride {
  grossYieldRangePercent?: [number, number];
  typicalVacancyPercent?: number;
  typicalCapitalGrowthPercent?: number;
  pricePerSqmRangeZAR?: [number, number];
  typicalMonthlyRatesPercentOfVal?: number;
  centsInRandAnnual?: number;
  source?: string;
  asOfDate?: string;
  updatedAt?: string;
}

export type CustomNodeBenchmarksMap = Record<string, CustomNodeBenchmarkOverride>;

// Investor Profile & Platform Settings
export interface InvestorProfile {
  entityName: string;
  tradingAs?: string;
  registrationOrId: string;
  contactNumber: string;
  email: string;
  website?: string;
  physicalAddress?: string;
  logoBase64?: string;
  bioSummary: string;
  // Default Acquisition & Investment Hurdles
  defaultPrimeRatePercent: number; // e.g. 10.75%
  baselineHurdleYieldPercent: number; // e.g. 10.0%
  defaultAgentCommissionPercent: number; // e.g. 5.0%
  defaultBondCancellationFeeZAR?: number; // e.g. 5200 ZAR
  defaultTaxEntityType?: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax';
  // Strategy-Aware Buy Box Hurdles & SARS Settings
  minNetYieldPercent?: number; // default 8.0%
  minMonthlyCashflowZAR?: number; // default 1500 ZAR
  minNetRoiPercent?: number; // default 8.0%
  minFlipRoiPercent?: number; // default 18.0%
  minDevPocPercent?: number; // default 20.0% — Minimum Profit on Cost % hurdle for developments
  minDevelopmentPocPercent?: number; // backward-compatible alias for minDevPocPercent
  minDevYocPercent?: number; // default 12.0% — Minimum Build-to-Rent Yield on Cost % hurdle
  defaultPreSalesHurdlePercent?: number; // default 40.0% — Minimum pre-sold GDV % required before senior construction debt drawdowns
  defaultHardBuildRatePerSqmZAR?: number; // default 9800 — Baseline SA hard construction cost R/m²
  defaultVatRegisteredDeveloper?: boolean; // default true — Seeds isVatRegisteredDeveloper in /analyzer and /developments
  maxDay1CashZAR?: number; // default 500000 ZAR
  minDscr?: number; // default 1.20
  vatExemptAgent?: boolean; // default false
  marginalTaxRatePercent?: number; // default 31.0%
  // Regional Node Market Benchmarks (35 Corridors Overrides)
  customNodeBenchmarks?: CustomNodeBenchmarksMap;
  // Remittance & Banking Details for Statements
  bankName?: string;
  accountHolder?: string;
  accountNumber?: string;
  accountType?: 'Cheque / Current' | 'Savings' | 'Transmission' | string;
  branchCode?: string;
  swiftCode?: string;
  remittanceInstructions?: string;
  settingsSavedAt?: string;
}

export interface StatementBankingDetails {
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  accountType?: string;
  branchCode: string;
  swiftCode?: string;
  paymentReference?: string;
  remittanceInstructions?: string;
}

// Long-Term Financial & Wealth Projection Yearly Snapshot
export interface LongTermProjectionYear {
  year: number;
  rent: number;
  costs: number;
  bondPayment: number;
  netCashflow: number;
  propertyValue: number;
  outstandingBond: number;
  netEquity: number;
  /** Voluntary extra principal repaid this year (emitted only when > 0). Not a deductible expense. */
  extraPrincipalPaid?: number;
  /** Interest portion of bond payments this year (emitted only when an extra payment is active). */
  interestPaid?: number;
}

// Deal Sourcing Calculator Scratchpad State
export interface AnalyzerDraft {
  title?: string;
  address?: string;
  city?: string;
  province?: Province;
  investmentNodeId?: string;
  propertyType?: PropertyTitleType;
  agmDate?: string;
  openMarketValue: number;
  purchasePrice: number;
  rehabCost: number;
  monthlyRent: number;
  monthlyLevies: number;
  monthlyRates: number;
  targetExitPrice: number;
  exitCommissionPercent?: number;
  bondCancellationFeeZAR?: number;
  earlyTerminationNoticeGiven?: boolean;
  earlyTerminationPenaltyZAR?: number;
  auctioneerCommission: number;
  municipalArrears: number;
  auctionReservePriceZAR?: number;
  isNoReserveAuction?: boolean;
  sheriffVatRegistered?: boolean;
  privateAuctionCommissionPercent?: number;
  useUnknownArrearsBuffer?: boolean;
  sheriffOffice?: string;
  auctionDate?: string; // ISO YYYY-MM-DD
  auctionRegistrationFeeZAR?: number;
  depositZAR: number;
  loanToValue: number;
  extraMonthlyPaymentZAR?: number;
  annualCapitalGrowthPercent?: number;
  annualRentalEscalationPercent?: number;
  annualExpenseInflationPercent?: number;
  bondTermYears?: number;
  strategy?: DealStrategy;
  annualInsurance?: number;
  source?: DealSource;
  vacancyRatePercent?: number;
  managementFeePercent?: number;
  agencyVatApplicable?: boolean;
  monthlyMaintenanceReserveZAR?: number;
  monthlyPrepaidVendingFeeZAR?: number;
  monthlyCommunalServicesZAR?: number;
  interestRateMargin?: number;
  vatExemptAgent?: boolean;
  holdingPeriodMonths?: number;
  occupantRisk?: OccupantRiskProfile;
  numberOfUnits?: number;
  floorAreaSqm?: number;
  isVatInclusiveDeveloperSale?: boolean;
  tenantPlacementFeePercent?: number;
  annualSpvAdminAuditFeeZAR?: number;
  refinanceLtvPercent?: number;
  // Development Strategy Draft State
  developmentType?: DevelopmentType;
  isVatRegisteredDeveloper?: boolean;
  developmentExitMode?: DevelopmentExitMode;
  unitsRetainedCount?: number;
  hardCostPerSqmZAR?: number;
  contingencyPercent?: number;
  softCostAllowancePercent?: number;
  useCustomSoftCosts?: boolean;
  softCosts?: DevelopmentSoftCosts;
  preApprovalMonths?: number;
  constructionMonths?: number;
  monthlyPreApprovalBurnZAR?: number;
  monthlyConstructionBurnZAR?: number;
  seniorDebtLtcPercent?: number;
  sCurveUtilizationPercent?: number;
  preSalesHurdlePercent?: number;
  zoningProfile?: ZoningProfile;
  notes?: string;
}

// Client-side BYOK AI Integration Settings
export interface AiSettings {
  provider: 'anthropic' | 'google';
  apiKey: string;
  model: string; // e.g. 'claude-sonnet-5'
}

// Extracted Rental Unit from Visual Statement Parser
export interface ExtractedRentalUnit {
  propertyName: string; // e.g. "Clearwater Village 128"
  unitName?: string; // Optional specific unit identifier for multi-unit properties
  unitLabel?: string; // Alias for unitName
  address?: string;
  propertyAddress?: string;
  tenantName?: string; // e.g. "Bongani June Mwale"
  leaseExpiryDate?: string; // YYYY-MM-DD
  leaseEndDate?: string; // alias for leaseExpiryDate
  grossRentZAR: number; // e.g. 6900
  leviesZAR?: number; // e.g. 477.07
  municipalRatesZAR?: number; // e.g. 1021.00
  agencyCommissionZAR?: number; // e.g. 850.54
  agencyCommissionVatZAR?: number; // e.g. 110.94 (15% SARS VAT)
  isCommissionInclusiveOfVat?: boolean; // true if agencyCommissionZAR already includes VAT
  estimatedMarketValueZAR?: number; // e.g. 828000
  purchasePriceZAR?: number; // e.g. 759000
  monthlyBondPaymentZAR?: number; // Owner direct debit order (not on agent statement)
  bondPaymentEffectiveDate?: string; // e.g. '2026-04'
  depositHeldZAR?: number; // e.g. 6965.17
  netOperatingIncomeZAR?: number; // e.g. 5525.03
  netPayoutZAR?: number; // alias for netOperatingIncomeZAR
  managingAgent?: string;
  statementDate?: string;
  propertyType?: PropertyTitleType;
}

// ==========================================
// Phase 1A: Development Module Domain Contracts
// ==========================================

export type ApprovalStatus =
  | 'Not Started'
  | 'Submitted'
  | 'Objection / Query'
  | 'Approved'
  | 'N/A';

export type DevelopmentApprovalStatus = ApprovalStatus;

export interface PreConstructionApprovalItem {
  status: ApprovalStatus;
  submittedDate?: string;
  targetApprovalDate?: string;
  referenceNo?: string;
  approvedDate?: string;
  notes?: string;
}

export type ApprovalItem = PreConstructionApprovalItem;

export interface PreConstructionApprovals {
  splumaRezoningSubdivision: PreConstructionApprovalItem;
  sgDiagramApproval: PreConstructionApprovalItem;
  municipalBuildingPlans: PreConstructionApprovalItem;
  nhbrcEnrolment: PreConstructionApprovalItem;
  sectionalTitleRegister: PreConstructionApprovalItem;
  occupancyCertificate: PreConstructionApprovalItem;
}

export interface DevelopmentSoftCosts {
  townPlannerZAR: number;
  architectZAR: number;
  structuralCivilEngineerZAR: number;
  quantitySurveyorZAR: number;
  nhbrcEnrolmentFeeZAR: number;
  councilBulkContributionsZAR: number; // SPLUMA Sec 42
  planScrutinyAndSubdivisionFeesZAR: number;
  marketingAndShowUnitZAR: number;
}

export type DevUnitStatus =
  | 'Available'
  | 'Reserved (OTP Signed)'
  | 'Bond Approved / Guarantees Issued'
  | 'Sold & Transferred'
  | 'Retained for Rental';

export interface DevelopmentUnit {
  id: string;
  unitNumber: string;
  configuration: string; // e.g. '2 Bed 1 Bath' or 'Studio'
  floorAreaSqm: number;
  allocatedCostBasisZAR: number;
  listPriceVatInclZAR: number;
  estimatedMonthlyRentZAR: number;
  status: DevUnitStatus;
  buyerName?: string;
  depositHeldZAR?: number;
  conveyancerRef?: string;
  soldDate?: string;
  graduatedRentalId?: string;
}

export type DevelopmentType =
  | 'Subdivision & Cluster'
  | 'Sectional Title Apartments'
  | 'Township Micro-Units (Infill)'
  | 'Commercial-to-Residential Conversion';

export type DevelopmentPhase =
  | 'Feasibility'
  | 'Land & Paper Rights'
  | 'Earthworks & Services'
  | 'Superstructure'
  | 'Finishes & Practical Completion'
  | 'Sell-Down / Handover'
  | 'Completed';

export type DevelopmentTaxEntityType = 'Company (27%)' | 'Individual' | 'Trust';

export type DriveVaultLinks = CloudDriveVault;

// ==========================================
// Tier 1 Project Collaboration: Comment & Action Ledger
// ==========================================

export type ProjectCommentStatus = 'Pending' | 'In Progress' | 'Resolved';

export type ProjectCollaboratorRole =
  | 'Lead Sponsor'
  | 'Co-Developer / JV'
  | 'Quantity Surveyor (QS)'
  | 'Town Planner'
  | 'Architect / Engineer'
  | 'Lender / Funder'
  | 'Sales Agent'
  | 'External Team';

export type ProjectCommentSectionTag =
  | 'General'
  | 'Unit Schedule'
  | 'BOQ & Cost Stack'
  | 'Paper Rights & Approvals'
  | 'Finance & Pre-Sales';

export interface ProjectComment {
  id: string;
  authorName: string;
  authorRole: ProjectCollaboratorRole;
  sectionTag?: ProjectCommentSectionTag;
  message: string;
  status: ProjectCommentStatus;
  createdAt: string;
  resolvedAt?: string;
}

export interface DevelopmentProject {
  // Identity & Node
  id: string;
  title: string;
  address: string;
  city: string;
  province?: Province;
  investmentNodeId?: string;
  developmentType: DevelopmentType;
  isVatRegisteredDeveloper: boolean;
  taxEntityType?: DevelopmentTaxEntityType;
  seniorJvPartnerName?: string; // Optional Senior Co-Developer / JV Partner name for bank track-record credibility

  // Timeline
  currentPhase: DevelopmentPhase;
  preApprovalMonths: number;
  constructionMonths: number;
  sellDownMonths: number;

  // Cost Stack
  landPurchasePriceZAR: number;
  isDeferredLandPaymentLAA?: boolean; // Land Availability Agreement / Land JV where land is paid at unit transfer rather than Day-1 cash
  acquisitionCostsZAR: number;
  sec118ArrearsZAR: number;
  softCosts: DevelopmentSoftCosts;
  totalBuildableAreaSqm: number;
  budgetedHardCostPerSqmZAR: number;
  contingencyPercent: number;
  boqItems: BOQItem[];

  // Carrying & Finance
  monthlyPreApprovalHoldingBurnZAR: number;
  monthlyConstructionHoldingBurnZAR: number;
  monthlySellDownHoldingBurnZAR?: number; // Optional standing burn during sell-down/transfer (defaults to pre-approval burn)
  developmentFacilityLimitZAR: number;
  developmentFacilityDrawnZAR: number;
  developmentFacilityRepaidZAR: number;
  preSalesHurdlePercent: number;
  linkedFundingSourceId?: string;

  // Inventory & Compliance
  approvals: PreConstructionApprovals;
  units: DevelopmentUnit[];
  compliance?: ComplianceCertificates;
  driveVault?: DriveVaultLinks;
  zoningProfile?: ZoningProfile;
  occupantRisk?: OccupantRiskProfile;

  // Collaboration & Action Ledger
  commentsLedger?: ProjectComment[];
  shareToken?: string;

  // General Metadata
  notes?: string;
  createdAt?: string;
}

export type ProposalStrategyKey = 'flip' | 'rental' | 'brrrr' | 'development';

export interface ProposalCopyOverrides {
  executiveSummary?: string;
  dealThesisQuote?: string;
  sponsorMandate?: string;
  strategyIntro?: Partial<Record<ProposalStrategyKey, string>>;
  customStrengths?: string[];
  customMitigants?: string[];
  customConditionsNote?: string;
  facilityTermMonths?: number;
  fundingPosition?: 'first_charge' | 'second_charge';
  drawdownMode?: 'lump_sum' | 'phased_scurve';
  updatedAt?: string;
}

// ==========================================
// P2: SA Auctions Directory (GPW Legal B Feed)
// ==========================================

export type AuctionChannel = 'Sheriff Auction' | 'High-Street Auction';
export type AuctionReserveStatus = 'Reserve Set' | 'No Reserve' | 'Undisclosed';
export type AuctionSyncStatus = 'New' | 'Verified' | 'Published' | 'Expired' | 'Cancelled';

export interface AuctionListing {
  id: string;
  dedupeKey: string;
  gazetteNumber: string;
  gazettePubDate?: string | null;
  gazettePdfName?: string | null;
  auctionChannel: AuctionChannel;
  caseOrMasterRef?: string | null;
  auctionDate: string; // ISO YYYY-MM-DD
  auctionTime?: string | null;
  province: string;
  citySuburb: string;
  physicalAddress: string;
  erfOrSchemeDesc?: string | null;
  propertyType: string;
  extentSqm: number;
  improvementsSummary?: string | null;
  sheriffOrAuctioneer: string;
  auctionVenue?: string | null;
  reservePriceZAR: number;
  reserveStatus: AuctionReserveStatus;
  registrationFeeZAR: number;
  guaranteeDays: number;
  knownArrearsZAR: number;
  estOmvZAR?: number | null;
  estMonthlyRentZAR?: number | null;
  attorneyContact?: string | null;
  syncStatus: AuctionSyncStatus;
  createdAt?: string;
  updatedAt?: string;
}
