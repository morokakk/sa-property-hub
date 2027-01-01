import { Province, DealStrategy, ComplianceCertificates, CustomNodeBenchmarkOverride } from '@/types';

export interface NodeMarketBenchmarks {
  grossYieldRangePercent: [number, number];
  typicalVacancyPercent: number;
  typicalCapitalGrowthPercent: number;
  pricePerSqmRangeZAR: [number, number];
  typicalMonthlyRatesPercentOfVal: number;
  centsInRandAnnual?: number;
  source?: string;
  asOfDate?: string;
}

export interface EffectiveNodeBenchmarks extends NodeMarketBenchmarks {
  nodeId: string;
  nodeName: string;
  centsInRandAnnual: number;
  provenance: 'custom_verified' | 'indicative_unverified';
  source?: string;
  asOfDate?: string;
  updatedAt?: string;
  isOverridden: boolean;
}

export interface NodeBenchmarkAuditItem {
  metric: 'grossYield' | 'vacancyRate' | 'capitalGrowth' | 'pricePerSqm' | 'monthlyRates';
  label: string;
  status: 'optimistic' | 'conservative' | 'aligned';
  message: string;
  benchmarkLabel: string;
}

export interface NodeBenchmarkAuditResult {
  node: InvestmentNode;
  effectiveBenchmarks: EffectiveNodeBenchmarks;
  items: NodeBenchmarkAuditItem[];
  optimisticCount: number;
  alignedStrategy: boolean;
}

export interface InvestmentNode {
  id: string;
  name: string;
  regionGroup: string;
  regionGroupId: string;
  province: Province;
  complianceZone: 'inland' | 'coastal' | 'western_cape';
  primaryInvestmentProfile: string;
  recommendedStrategies: DealStrategy[];
  complianceNotes: string;
  benchmarks: NodeMarketBenchmarks;
}

export interface InvestmentRegionGroup {
  id: string;
  title: string;
  nodes: InvestmentNode[];
}

export const INVESTMENT_REGION_GROUPS: InvestmentRegionGroup[] = [
  {
    id: 'gauteng_jhb',
    title: '1. Gauteng — Greater Johannesburg & East/West Rand',
    nodes: [
      {
        id: 'jhb_cbd_maboneng',
        name: 'Johannesburg CBD & Maboneng',
        regionGroup: 'Gauteng — Greater Johannesburg & East/West Rand',
        regionGroupId: 'gauteng_jhb',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'High-density multi-let, student housing, micro-apartments.',
        recommendedStrategies: ['Rental', 'BRRRR'],
        complianceNotes: 'Inland: Standard OHS Electrical, Gas & Electric Fence. Section 118 municipal rates clearance required.',
        benchmarks: {
          grossYieldRangePercent: [12.0, 16.5],
          typicalVacancyPercent: 12.0,
          typicalCapitalGrowthPercent: 2.0,
          pricePerSqmRangeZAR: [6500, 12500],
          typicalMonthlyRatesPercentOfVal: 0.082408,
          centsInRandAnnual: 0.9889,
          source: 'CoJ 2026/27 Tariff + TPN/PayProp Inner-City Norm',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'braamfontein',
        name: 'Braamfontein',
        regionGroup: 'Gauteng — Greater Johannesburg & East/West Rand',
        regionGroupId: 'gauteng_jhb',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'Dedicated student accommodation (Wits/UJ student commune yields).',
        recommendedStrategies: ['Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical & Gas. Student fire/safety regulations apply.',
        benchmarks: {
          grossYieldRangePercent: [11.5, 15.5],
          typicalVacancyPercent: 8.5,
          typicalCapitalGrowthPercent: 3.0,
          pricePerSqmRangeZAR: [10500, 18500],
          typicalMonthlyRatesPercentOfVal: 0.082408,
          centsInRandAnnual: 0.9889,
          source: 'CoJ 2026/27 Tariff + Student Housing Corridor Norm',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'rosebank_parkhurst',
        name: 'Rosebank & Parkhurst',
        regionGroup: 'Gauteng — Greater Johannesburg & East/West Rand',
        regionGroupId: 'gauteng_jhb',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'High-end flips, young professional corporate rentals.',
        recommendedStrategies: ['Flip', 'Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical, Electric Fence & Gas CoCs.',
        benchmarks: {
          grossYieldRangePercent: [7.5, 10.0],
          typicalVacancyPercent: 5.5,
          typicalCapitalGrowthPercent: 4.5,
          pricePerSqmRangeZAR: [24000, 42000],
          typicalMonthlyRatesPercentOfVal: 0.082408,
          centsInRandAnnual: 0.9889,
          source: 'CoJ 2026/27 Tariff + EasyProperties/FNB JHB North',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'sandton_bryanston',
        name: 'Sandton & Bryanston',
        regionGroup: 'Gauteng — Greater Johannesburg & East/West Rand',
        regionGroupId: 'gauteng_jhb',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'Executive rentals, high-end townhouse flips, sectional title buy-to-lets.',
        recommendedStrategies: ['Flip', 'Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical, Electric Fence & Gas. Sectional title body corporate AGM review.',
        benchmarks: {
          grossYieldRangePercent: [7.5, 10.2],
          typicalVacancyPercent: 6.5,
          typicalCapitalGrowthPercent: 4.0,
          pricePerSqmRangeZAR: [20000, 38000],
          typicalMonthlyRatesPercentOfVal: 0.082408,
          centsInRandAnnual: 0.9889,
          source: 'CoJ 2026/27 Tariff + TPN/PayProp JHB North',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'fourways_lonehill',
        name: 'Fourways & Lonehill',
        regionGroup: 'Gauteng — Greater Johannesburg & East/West Rand',
        regionGroupId: 'gauteng_jhb',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'Young family rentals, sectional schemes, consistent tenant demand.',
        recommendedStrategies: ['Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical & Gas. Secure complex conduct rules apply.',
        benchmarks: {
          grossYieldRangePercent: [8.5, 11.0],
          typicalVacancyPercent: 6.5,
          typicalCapitalGrowthPercent: 3.8,
          pricePerSqmRangeZAR: [14500, 24000],
          typicalMonthlyRatesPercentOfVal: 0.082408,
          centsInRandAnnual: 0.9889,
          source: 'CoJ 2026/27 Tariff + PayProp Gauteng Suburban',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'randburg_ferndale_blairgowrie',
        name: 'Randburg (Ferndale & Blairgowrie)',
        regionGroup: 'Gauteng — Greater Johannesburg & East/West Rand',
        regionGroupId: 'gauteng_jhb',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'Prime buy-and-flip node, large erfs suitable for cottage/multi-let conversions.',
        recommendedStrategies: ['Flip', 'BRRRR'],
        complianceNotes: 'Inland: Standard OHS Electrical, Electric Fence & Surveyor-General (SG) approved plans for cottage additions.',
        benchmarks: {
          grossYieldRangePercent: [9.5, 13.0],
          typicalVacancyPercent: 6.0,
          typicalCapitalGrowthPercent: 4.0,
          pricePerSqmRangeZAR: [11500, 19500],
          typicalMonthlyRatesPercentOfVal: 0.082408,
          centsInRandAnnual: 0.9889,
          source: 'CoJ 2026/27 Tariff + PayProp Gauteng Suburban',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'midrand_waterfall_noordwyk',
        name: 'Midrand (Waterfall & Noordwyk)',
        regionGroup: 'Gauteng — Greater Johannesburg & East/West Rand',
        regionGroupId: 'gauteng_jhb',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'Off-plan sectional titles, logistics corridor worker rentals.',
        recommendedStrategies: ['Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical & Gas CoC. NHBRC warranty on newer sectional schemes.',
        benchmarks: {
          grossYieldRangePercent: [8.8, 11.5],
          typicalVacancyPercent: 6.0,
          typicalCapitalGrowthPercent: 4.2,
          pricePerSqmRangeZAR: [13500, 25000],
          typicalMonthlyRatesPercentOfVal: 0.082408,
          centsInRandAnnual: 0.9889,
          source: 'CoJ 2026/27 Tariff + TPN Gautrain Corridor',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'roodepoort_florida_weltevreden',
        name: 'Roodepoort (Florida & Weltevreden Park)',
        regionGroup: 'Gauteng — Greater Johannesburg & East/West Rand',
        regionGroupId: 'gauteng_jhb',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'Affordable entry, high rental yields, cash-flow flips.',
        recommendedStrategies: ['Flip', 'Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical & Gas. Check municipal debt on older sectional blocks.',
        benchmarks: {
          grossYieldRangePercent: [9.8, 13.2],
          typicalVacancyPercent: 6.5,
          typicalCapitalGrowthPercent: 3.5,
          pricePerSqmRangeZAR: [9500, 16500],
          typicalMonthlyRatesPercentOfVal: 0.082408,
          centsInRandAnnual: 0.9889,
          source: 'CoJ 2026/27 Tariff + PayProp West Rand',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'bedfordview_edenvale',
        name: 'Bedfordview & Edenvale',
        regionGroup: 'Gauteng — Greater Johannesburg & East/West Rand',
        regionGroupId: 'gauteng_jhb',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'Established suburban flips, secure cluster developments.',
        recommendedStrategies: ['Flip', 'Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical, Electric Fence & Gas CoCs.',
        benchmarks: {
          grossYieldRangePercent: [8.5, 11.2],
          typicalVacancyPercent: 6.0,
          typicalCapitalGrowthPercent: 3.8,
          pricePerSqmRangeZAR: [13000, 23000],
          typicalMonthlyRatesPercentOfVal: 0.097417,
          centsInRandAnnual: 1.1690,
          source: 'Ekurhuleni 2026/27 Schedule 1 + PayProp East Rand',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'kempton_boksburg',
        name: 'Kempton Park & Boksburg',
        regionGroup: 'Gauteng — Greater Johannesburg & East/West Rand',
        regionGroupId: 'gauteng_jhb',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'Airport logistics worker housing, affordable multi-unit rentals.',
        recommendedStrategies: ['Rental', 'BRRRR'],
        complianceNotes: 'Inland: Standard OHS Electrical & Gas CoC. Ekurhuleni municipal rates clearance.',
        benchmarks: {
          grossYieldRangePercent: [9.8, 13.5],
          typicalVacancyPercent: 6.5,
          typicalCapitalGrowthPercent: 3.6,
          pricePerSqmRangeZAR: [9500, 16500],
          typicalMonthlyRatesPercentOfVal: 0.097417,
          centsInRandAnnual: 1.1690,
          source: 'Ekurhuleni 2026/27 Schedule 1 + PayProp East Rand',
          asOfDate: '2026-07',
        },
      },
    ],
  },
  {
    id: 'gauteng_tshwane',
    title: '2. Gauteng — City of Tshwane / Pretoria',
    nodes: [
      {
        id: 'pretoria_central_sunnyside',
        name: 'Pretoria Central & Sunnyside',
        regionGroup: 'Gauteng — City of Tshwane / Pretoria',
        regionGroupId: 'gauteng_tshwane',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'High-density student and government worker multi-lets.',
        recommendedStrategies: ['Rental', 'BRRRR'],
        complianceNotes: 'Inland: Standard OHS Electrical & Gas CoC. Tshwane municipal utility sub-metering check.',
        benchmarks: {
          grossYieldRangePercent: [11.5, 16.0],
          typicalVacancyPercent: 10.5,
          typicalCapitalGrowthPercent: 2.5,
          pricePerSqmRangeZAR: [7000, 13000],
          typicalMonthlyRatesPercentOfVal: 0.088525,
          centsInRandAnnual: 1.0623,
          source: 'Tshwane 2026/27 MTREF + TPN Inner-City Norm',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'hatfield_brooklyn',
        name: 'Hatfield & Brooklyn',
        regionGroup: 'Gauteng — City of Tshwane / Pretoria',
        regionGroupId: 'gauteng_tshwane',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'High-yield student communes (TUKS / UP feeder node).',
        recommendedStrategies: ['Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical & Gas. UP accreditation compliance & student commune zoning.',
        benchmarks: {
          grossYieldRangePercent: [9.5, 13.5],
          typicalVacancyPercent: 5.5,
          typicalCapitalGrowthPercent: 4.6,
          pricePerSqmRangeZAR: [15500, 28000],
          typicalMonthlyRatesPercentOfVal: 0.088525,
          centsInRandAnnual: 1.0623,
          source: 'Tshwane 2026/27 MTREF + PayProp Tshwane',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'pretoria_east',
        name: 'Pretoria East (Menlyn, Garsfontein, Faerie Glen)',
        regionGroup: 'Gauteng — City of Tshwane / Pretoria',
        regionGroupId: 'gauteng_tshwane',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'High capital growth, flips, modern security estate rentals.',
        recommendedStrategies: ['Flip', 'Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical, Electric Fence & Gas CoCs.',
        benchmarks: {
          grossYieldRangePercent: [8.2, 10.8],
          typicalVacancyPercent: 5.5,
          typicalCapitalGrowthPercent: 4.8,
          pricePerSqmRangeZAR: [15000, 27000],
          typicalMonthlyRatesPercentOfVal: 0.088525,
          centsInRandAnnual: 1.0623,
          source: 'Tshwane 2026/27 MTREF + PayProp Tshwane',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'centurion',
        name: 'Centurion (Die Hoewes & Clubview)',
        regionGroup: 'Gauteng — City of Tshwane / Pretoria',
        regionGroupId: 'gauteng_tshwane',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'Gautrain commuter belt, mid-tier sectional title rentals.',
        recommendedStrategies: ['Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical & Gas. Dolomite stability certificates where applicable.',
        benchmarks: {
          grossYieldRangePercent: [8.8, 11.5],
          typicalVacancyPercent: 6.0,
          typicalCapitalGrowthPercent: 4.2,
          pricePerSqmRangeZAR: [12500, 20500],
          typicalMonthlyRatesPercentOfVal: 0.088525,
          centsInRandAnnual: 1.0623,
          source: 'Tshwane 2026/27 MTREF + PayProp Tshwane',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'akasia_pretoria_north',
        name: 'Akasia & Pretoria North',
        regionGroup: 'Gauteng — City of Tshwane / Pretoria',
        regionGroupId: 'gauteng_tshwane',
        province: 'Gauteng',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'Affordable residential flips, high-demand starter family lets.',
        recommendedStrategies: ['Flip', 'Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical & Gas CoCs.',
        benchmarks: {
          grossYieldRangePercent: [9.8, 13.0],
          typicalVacancyPercent: 6.5,
          typicalCapitalGrowthPercent: 3.8,
          pricePerSqmRangeZAR: [9500, 15500],
          typicalMonthlyRatesPercentOfVal: 0.088525,
          centsInRandAnnual: 1.0623,
          source: 'Tshwane 2026/27 MTREF + PayProp Tshwane',
          asOfDate: '2026-07',
        },
      },
    ],
  },
  {
    id: 'western_cape',
    title: '3. Western Cape — Cape Metro & Winelands',
    nodes: [
      {
        id: 'cpt_cbd_foreshore',
        name: 'Cape Town CBD & Foreshore',
        regionGroup: 'Western Cape — Cape Metro & Winelands',
        regionGroupId: 'western_cape',
        province: 'Western Cape',
        complianceZone: 'western_cape',
        primaryInvestmentProfile: 'Short-term/Airbnb lets, sectional title studio rentals.',
        recommendedStrategies: ['Rental'],
        complianceNotes: 'Western Cape Mandate: City of Cape Town Plumbing By-Law & Beetle Clearance certificates mandatory.',
        benchmarks: {
          grossYieldRangePercent: [7.5, 10.5],
          typicalVacancyPercent: 4.0,
          typicalCapitalGrowthPercent: 7.0,
          pricePerSqmRangeZAR: [36000, 62000],
          typicalMonthlyRatesPercentOfVal: 0.058417,
          centsInRandAnnual: 0.7010,
          source: 'CoCT 2026/27 Budget Ann. 2 + TPN/PayProp WC',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'atlantic_seaboard',
        name: 'Atlantic Seaboard (Sea Point & Green Point)',
        regionGroup: 'Western Cape — Cape Metro & Winelands',
        regionGroupId: 'western_cape',
        province: 'Western Cape',
        complianceZone: 'western_cape',
        primaryInvestmentProfile: 'Luxury flips, high-liquidity capital growth.',
        recommendedStrategies: ['Flip', 'Rental'],
        complianceNotes: 'Western Cape Mandate: City of Cape Town Plumbing By-Law & Beetle Clearance certificates mandatory.',
        benchmarks: {
          grossYieldRangePercent: [6.0, 8.5],
          typicalVacancyPercent: 4.5,
          typicalCapitalGrowthPercent: 7.5,
          pricePerSqmRangeZAR: [48000, 90000],
          typicalMonthlyRatesPercentOfVal: 0.058417,
          centsInRandAnnual: 0.7010,
          source: 'CoCT 2026/27 Budget Ann. 2 + TPN/PayProp WC',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'city_bowl',
        name: 'City Bowl (Gardens, Tamboerskloof, Woodstock)',
        regionGroup: 'Western Cape — Cape Metro & Winelands',
        regionGroupId: 'western_cape',
        province: 'Western Cape',
        complianceZone: 'western_cape',
        primaryInvestmentProfile: 'Urban flips, tech worker multi-lets.',
        recommendedStrategies: ['Flip', 'Rental', 'BRRRR'],
        complianceNotes: 'Western Cape Mandate: City of Cape Town Plumbing By-Law & Beetle Clearance certificates mandatory.',
        benchmarks: {
          grossYieldRangePercent: [7.0, 9.8],
          typicalVacancyPercent: 3.8,
          typicalCapitalGrowthPercent: 7.2,
          pricePerSqmRangeZAR: [32000, 56000],
          typicalMonthlyRatesPercentOfVal: 0.058417,
          centsInRandAnnual: 0.7010,
          source: 'CoCT 2026/27 Budget Ann. 2 + TPN/PayProp WC',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'southern_suburbs',
        name: 'Southern Suburbs (Claremont, Rondebosch, Kenilworth)',
        regionGroup: 'Western Cape — Cape Metro & Winelands',
        regionGroupId: 'western_cape',
        province: 'Western Cape',
        complianceZone: 'western_cape',
        primaryInvestmentProfile: 'UCT student accommodation, high-demand stable rentals.',
        recommendedStrategies: ['Rental'],
        complianceNotes: 'Western Cape Mandate: City of Cape Town Plumbing By-Law & Beetle Clearance certificates mandatory.',
        benchmarks: {
          grossYieldRangePercent: [7.2, 9.8],
          typicalVacancyPercent: 3.5,
          typicalCapitalGrowthPercent: 7.0,
          pricePerSqmRangeZAR: [26000, 45000],
          typicalMonthlyRatesPercentOfVal: 0.058417,
          centsInRandAnnual: 0.7010,
          source: 'CoCT 2026/27 Budget Ann. 2 + TPN/PayProp WC',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'blouberg_table_view',
        name: 'Blouberg & Table View',
        regionGroup: 'Western Cape — Cape Metro & Winelands',
        regionGroupId: 'western_cape',
        province: 'Western Cape',
        complianceZone: 'western_cape',
        primaryInvestmentProfile: 'Coastal lifestyle rentals, holiday letting, buy-and-hold townhouses.',
        recommendedStrategies: ['Rental', 'Flip'],
        complianceNotes: 'Western Cape Mandate: City of Cape Town Plumbing By-Law & Beetle Clearance certificates mandatory.',
        benchmarks: {
          grossYieldRangePercent: [7.5, 10.2],
          typicalVacancyPercent: 4.5,
          typicalCapitalGrowthPercent: 6.8,
          pricePerSqmRangeZAR: [22000, 36000],
          typicalMonthlyRatesPercentOfVal: 0.058417,
          centsInRandAnnual: 0.7010,
          source: 'CoCT 2026/27 Budget Ann. 2 + TPN/PayProp WC',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'northern_suburbs',
        name: 'Northern Suburbs (Bellville, Durbanville, Parow)',
        regionGroup: 'Western Cape — Cape Metro & Winelands',
        regionGroupId: 'western_cape',
        province: 'Western Cape',
        complianceZone: 'western_cape',
        primaryInvestmentProfile: 'Flips, UWC/CPUT student lets, solid gross yields.',
        recommendedStrategies: ['Flip', 'Rental'],
        complianceNotes: 'Western Cape Mandate: City of Cape Town Plumbing By-Law & Beetle Clearance certificates mandatory.',
        benchmarks: {
          grossYieldRangePercent: [8.2, 11.2],
          typicalVacancyPercent: 4.0,
          typicalCapitalGrowthPercent: 6.5,
          pricePerSqmRangeZAR: [16500, 28000],
          typicalMonthlyRatesPercentOfVal: 0.058417,
          centsInRandAnnual: 0.7010,
          source: 'CoCT 2026/27 Budget Ann. 2 + TPN/PayProp WC',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'milnerton_century_city',
        name: 'Milnerton & Century City',
        regionGroup: 'Western Cape — Cape Metro & Winelands',
        regionGroupId: 'western_cape',
        province: 'Western Cape',
        complianceZone: 'western_cape',
        primaryInvestmentProfile: 'Secure precinct rentals, corporate tenants.',
        recommendedStrategies: ['Rental'],
        complianceNotes: 'Western Cape Mandate: City of Cape Town Plumbing By-Law & Beetle Clearance certificates mandatory.',
        benchmarks: {
          grossYieldRangePercent: [7.5, 10.0],
          typicalVacancyPercent: 4.2,
          typicalCapitalGrowthPercent: 6.8,
          pricePerSqmRangeZAR: [25000, 42000],
          typicalMonthlyRatesPercentOfVal: 0.058417,
          centsInRandAnnual: 0.7010,
          source: 'CoCT 2026/27 Budget Ann. 2 + TPN/PayProp WC',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'stellenbosch',
        name: 'Stellenbosch',
        regionGroup: 'Western Cape — Cape Metro & Winelands',
        regionGroupId: 'western_cape',
        province: 'Western Cape',
        complianceZone: 'western_cape',
        primaryInvestmentProfile: 'Premium student co-living, resilient capital appreciation.',
        recommendedStrategies: ['Rental'],
        complianceNotes: 'Western Cape Mandate: Stellenbosch Municipal Water & Coastal Beetle Clearance certificates mandatory.',
        benchmarks: {
          grossYieldRangePercent: [6.8, 9.5],
          typicalVacancyPercent: 3.5,
          typicalCapitalGrowthPercent: 7.5,
          pricePerSqmRangeZAR: [30000, 55000],
          typicalMonthlyRatesPercentOfVal: 0.048333,
          centsInRandAnnual: 0.5800,
          source: 'Stellenbosch 2026/27 MTREF + PayProp WC',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'somerset_west_strand',
        name: 'Somerset West & Strand',
        regionGroup: 'Western Cape — Cape Metro & Winelands',
        regionGroupId: 'western_cape',
        province: 'Western Cape',
        complianceZone: 'western_cape',
        primaryInvestmentProfile: 'Semigration family housing, retirement and buy-to-let flips.',
        recommendedStrategies: ['Flip', 'Rental'],
        complianceNotes: 'Western Cape Mandate: City of Cape Town Plumbing By-Law & Coastal Beetle Clearance certificates mandatory.',
        benchmarks: {
          grossYieldRangePercent: [7.5, 10.2],
          typicalVacancyPercent: 4.5,
          typicalCapitalGrowthPercent: 6.8,
          pricePerSqmRangeZAR: [19000, 33000],
          typicalMonthlyRatesPercentOfVal: 0.058417,
          centsInRandAnnual: 0.7010,
          source: 'CoCT 2026/27 Budget Ann. 2 + TPN/PayProp WC',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'paarl_wellington',
        name: 'Paarl & Wellington',
        regionGroup: 'Western Cape — Cape Metro & Winelands',
        regionGroupId: 'western_cape',
        province: 'Western Cape',
        complianceZone: 'western_cape',
        primaryInvestmentProfile: 'School-feeder family properties, semigration development corridor.',
        recommendedStrategies: ['Rental', 'Flip'],
        complianceNotes: 'Western Cape Mandate: Drakenstein Municipal Water & Coastal Beetle Clearance certificates required.',
        benchmarks: {
          grossYieldRangePercent: [7.5, 10.5],
          typicalVacancyPercent: 4.5,
          typicalCapitalGrowthPercent: 6.8,
          pricePerSqmRangeZAR: [17500, 31000],
          typicalMonthlyRatesPercentOfVal: 0.051667,
          centsInRandAnnual: 0.6200,
          source: 'Drakenstein 2026/27 Tariff Book + PayProp WC',
          asOfDate: '2026-07',
        },
      },
    ],
  },
  {
    id: 'kzn',
    title: '4. KwaZulu-Natal — eThekwini Metro & North Coast',
    nodes: [
      {
        id: 'durban_central_south_beach',
        name: 'Durban Central & South Beach',
        regionGroup: 'KwaZulu-Natal — eThekwini Metro & North Coast',
        regionGroupId: 'kzn',
        province: 'KwaZulu-Natal',
        complianceZone: 'coastal',
        primaryInvestmentProfile: 'High-yield micro-units, student accommodation, auction turnarounds.',
        recommendedStrategies: ['Rental', 'BRRRR', 'Flip'],
        complianceNotes: 'Coastal Mandate: Coastal Woodborer Beetle clearance strongly recommended. eThekwini rates clearance required.',
        benchmarks: {
          grossYieldRangePercent: [11.5, 16.0],
          typicalVacancyPercent: 12.5,
          typicalCapitalGrowthPercent: 2.2,
          pricePerSqmRangeZAR: [6500, 12500],
          typicalMonthlyRatesPercentOfVal: 0.053217,
          centsInRandAnnual: 0.6386,
          source: 'eThekwini 2026/27 Tariff Book + TPN KZN CBD',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'morningside_berea',
        name: 'Morningside & Berea',
        regionGroup: 'KwaZulu-Natal — eThekwini Metro & North Coast',
        regionGroupId: 'kzn',
        province: 'KwaZulu-Natal',
        complianceZone: 'coastal',
        primaryInvestmentProfile: 'Victorian freehold flips, student commune conversions.',
        recommendedStrategies: ['Flip', 'BRRRR'],
        complianceNotes: 'Coastal Mandate: Coastal Beetle clearance on older timber structures. Standard electrical & gas CoCs.',
        benchmarks: {
          grossYieldRangePercent: [9.2, 12.5],
          typicalVacancyPercent: 7.0,
          typicalCapitalGrowthPercent: 3.8,
          pricePerSqmRangeZAR: [11500, 19500],
          typicalMonthlyRatesPercentOfVal: 0.053217,
          centsInRandAnnual: 0.6386,
          source: 'eThekwini 2026/27 Tariff Book + PayProp KZN',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'umhlanga_gateway',
        name: 'Umhlanga & Gateway',
        regionGroup: 'KwaZulu-Natal — eThekwini Metro & North Coast',
        regionGroupId: 'kzn',
        province: 'KwaZulu-Natal',
        complianceZone: 'coastal',
        primaryInvestmentProfile: 'High-end corporate rentals, prime commercial and sectional nodes.',
        recommendedStrategies: ['Rental', 'Flip'],
        complianceNotes: 'Coastal Mandate: Coastal Beetle clearance customary; standard OHS Electrical & Gas CoCs.',
        benchmarks: {
          grossYieldRangePercent: [7.8, 10.5],
          typicalVacancyPercent: 5.8,
          typicalCapitalGrowthPercent: 5.2,
          pricePerSqmRangeZAR: [24000, 42000],
          typicalMonthlyRatesPercentOfVal: 0.053217,
          centsInRandAnnual: 0.6386,
          source: 'eThekwini 2026/27 Tariff Book + PayProp KZN',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'ballito_salt_rock',
        name: 'Ballito & Salt Rock (North Coast)',
        regionGroup: 'KwaZulu-Natal — eThekwini Metro & North Coast',
        regionGroupId: 'kzn',
        province: 'KwaZulu-Natal',
        complianceZone: 'coastal',
        primaryInvestmentProfile: 'Rapidly growing semigration node, gated estate flips.',
        recommendedStrategies: ['Flip', 'Rental'],
        complianceNotes: 'Coastal Mandate: Coastal Beetle clearance; estate architectural/fence compliance.',
        benchmarks: {
          grossYieldRangePercent: [7.8, 10.5],
          typicalVacancyPercent: 6.0,
          typicalCapitalGrowthPercent: 5.8,
          pricePerSqmRangeZAR: [22000, 38000],
          typicalMonthlyRatesPercentOfVal: 0.065000,
          centsInRandAnnual: 0.7800,
          source: 'KwaDukuza 2026/27 Tariff + PayProp KZN North Coast',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'pinetown_westville',
        name: 'Pinetown & Westville',
        regionGroup: 'KwaZulu-Natal — eThekwini Metro & North Coast',
        regionGroupId: 'kzn',
        province: 'KwaZulu-Natal',
        complianceZone: 'coastal',
        primaryInvestmentProfile: 'Affordable light-industrial worker housing, student commune hubs.',
        recommendedStrategies: ['Rental', 'BRRRR'],
        complianceNotes: 'Coastal Mandate: Coastal Beetle clearance; eThekwini municipal clearance and electrical CoC.',
        benchmarks: {
          grossYieldRangePercent: [9.5, 12.8],
          typicalVacancyPercent: 6.8,
          typicalCapitalGrowthPercent: 3.8,
          pricePerSqmRangeZAR: [10500, 17500],
          typicalMonthlyRatesPercentOfVal: 0.053217,
          centsInRandAnnual: 0.6386,
          source: 'eThekwini 2026/27 Tariff Book + PayProp KZN',
          asOfDate: '2026-07',
        },
      },
    ],
  },
  {
    id: 'coastal_emerging',
    title: '5. Coastal & Emerging Growth Corridors',
    nodes: [
      {
        id: 'gqeberha_summerstrand_central',
        name: 'Gqeberha (PE — Summerstrand & Central)',
        regionGroup: 'Coastal & Emerging Growth Corridors',
        regionGroupId: 'coastal_emerging',
        province: 'Eastern Cape',
        complianceZone: 'coastal',
        primaryInvestmentProfile: 'Affordable coastal multi-lets, NMU student accommodation.',
        recommendedStrategies: ['Rental', 'BRRRR'],
        complianceNotes: 'Coastal Mandate: Coastal Beetle Clearance customary; Nelson Mandela Bay municipal rates clearance.',
        benchmarks: {
          grossYieldRangePercent: [9.0, 12.5],
          typicalVacancyPercent: 6.5,
          typicalCapitalGrowthPercent: 4.2,
          pricePerSqmRangeZAR: [11000, 21000],
          typicalMonthlyRatesPercentOfVal: 0.093333,
          centsInRandAnnual: 1.1200,
          source: 'NMBM 2026/27 MTREF + PayProp Eastern Cape',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'east_london_beacon_bay_vincent',
        name: 'East London (Beacon Bay & Vincent)',
        regionGroup: 'Coastal & Emerging Growth Corridors',
        regionGroupId: 'coastal_emerging',
        province: 'Eastern Cape',
        complianceZone: 'coastal',
        primaryInvestmentProfile: 'High gross yields, municipal and automotive worker rentals.',
        recommendedStrategies: ['Rental'],
        complianceNotes: 'Coastal Mandate: Coastal Beetle Clearance customary; Buffalo City municipal clearance.',
        benchmarks: {
          grossYieldRangePercent: [9.2, 12.8],
          typicalVacancyPercent: 6.5,
          typicalCapitalGrowthPercent: 4.2,
          pricePerSqmRangeZAR: [10500, 19000],
          typicalMonthlyRatesPercentOfVal: 0.098333,
          centsInRandAnnual: 1.1800,
          source: 'BCMM 2026/27 MTREF + PayProp Eastern Cape',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'bloemfontein_universitas_willows',
        name: 'Bloemfontein (Universitas & Willows)',
        regionGroup: 'Coastal & Emerging Growth Corridors',
        regionGroupId: 'coastal_emerging',
        province: 'Free State',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'UFS student communes, strong medical node rentals.',
        recommendedStrategies: ['Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical, Electric Fence & Gas CoCs. Mangaung municipal clearance.',
        benchmarks: {
          grossYieldRangePercent: [9.8, 13.8],
          typicalVacancyPercent: 6.5,
          typicalCapitalGrowthPercent: 4.5,
          pricePerSqmRangeZAR: [10000, 17500],
          typicalMonthlyRatesPercentOfVal: 0.080000,
          centsInRandAnnual: 0.9600,
          source: 'Mangaung 2026/27 Tariff + PayProp Free State',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'george_mossel_bay',
        name: 'George & Mossel Bay (Garden Route)',
        regionGroup: 'Coastal & Emerging Growth Corridors',
        regionGroupId: 'coastal_emerging',
        province: 'Western Cape',
        complianceZone: 'western_cape',
        primaryInvestmentProfile: 'Top-tier semigration market, estate flips, lifestyle rentals.',
        recommendedStrategies: ['Flip', 'Rental'],
        complianceNotes: 'Western Cape Mandate: Garden Route Municipal Water & Coastal Beetle Clearance certificates required.',
        benchmarks: {
          grossYieldRangePercent: [7.2, 9.8],
          typicalVacancyPercent: 4.5,
          typicalCapitalGrowthPercent: 7.0,
          pricePerSqmRangeZAR: [21000, 36000],
          typicalMonthlyRatesPercentOfVal: 0.055000,
          centsInRandAnnual: 0.6600,
          source: 'George 2026/27 Budget + PayProp WC Semigration',
          asOfDate: '2026-07',
        },
      },
      {
        id: 'polokwane_bendor_central',
        name: 'Polokwane (Bendor & Central)',
        regionGroup: 'Coastal & Emerging Growth Corridors',
        regionGroupId: 'coastal_emerging',
        province: 'Limpopo',
        complianceZone: 'inland',
        primaryInvestmentProfile: 'High gross rental yields, provincial commercial hub demand.',
        recommendedStrategies: ['Rental'],
        complianceNotes: 'Inland: Standard OHS Electrical, Electric Fence & Gas CoCs. Polokwane municipal rates clearance.',
        benchmarks: {
          grossYieldRangePercent: [9.5, 13.0],
          typicalVacancyPercent: 6.0,
          typicalCapitalGrowthPercent: 4.5,
          pricePerSqmRangeZAR: [10500, 18500],
          typicalMonthlyRatesPercentOfVal: 0.059000,
          centsInRandAnnual: 0.7080,
          source: 'Polokwane 2026/27 Budget + PayProp Limpopo',
          asOfDate: '2026-07',
        },
      },
    ],
  },
];

// Flat array of all 35 nodes
export const ALL_INVESTMENT_NODES: InvestmentNode[] = INVESTMENT_REGION_GROUPS.flatMap((g) => g.nodes);

/**
 * Normalizes a location label or address component token for deterministic matching:
 * lowercase, strips diacritics, replaces punctuation with spaces, collapses whitespace.
 */
export function normalizeLocationToken(raw: string): string {
  if (!raw) return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[&\-_()/,.—–'"`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Broad metropolitan / generic tokens that must NOT independently match a node
 * (otherwise an out-of-corridor outer suburb under e.g. "City of Johannesburg"
 * would falsely match the inner-city CBD node).
 */
export const STRICT_GENERIC_SKIP_TOKENS = new Set([
  'johannesburg',
  'city of johannesburg',
  'city of johannesburg metropolitan municipality',
  'jhb',
  'joburg',
  'cape town',
  'city of cape town',
  'city of cape town metropolitan municipality',
  'cpt',
  'durban',
  'ethekwini',
  'ethekwini metropolitan municipality',
  'pretoria',
  'tshwane',
  'city of tshwane',
  'city of tshwane metropolitan municipality',
  'ekurhuleni',
  'city of ekurhuleni',
  'city of ekurhuleni metropolitan municipality',
  'south africa',
  'za',
  'gauteng',
  'western cape',
  'kwazulu natal',
  'eastern cape',
  'free state',
  'limpopo',
  'mpumalanga',
  'north west',
  'northern cape',
  'central',
  'pe',
  'north coast',
  'garden route',
]);

export const AMBIGUOUS_SUBURB_BY_PROVINCE: Record<string, Partial<Record<Province, string>>> = {
  morningside: {
    'KwaZulu-Natal': 'morningside_berea',
    Gauteng: 'sandton_bryanston',
  },
  rosebank: {
    Gauteng: 'rosebank_parkhurst',
    'Western Cape': 'southern_suburbs',
  },
};

export const STRICT_SUBURB_TOKEN_TO_NODE_ID: Record<string, string> = {
  // 1. Gauteng — Greater Johannesburg & East/West Rand
  'johannesburg cbd': 'jhb_cbd_maboneng',
  'jhb cbd': 'jhb_cbd_maboneng',
  'johannesburg central': 'jhb_cbd_maboneng',
  maboneng: 'jhb_cbd_maboneng',
  marshalltown: 'jhb_cbd_maboneng',
  braamfontein: 'braamfontein',
  rosebank: 'rosebank_parkhurst',
  parkhurst: 'rosebank_parkhurst',
  sandton: 'sandton_bryanston',
  bryanston: 'sandton_bryanston',
  fourways: 'fourways_lonehill',
  lonehill: 'fourways_lonehill',
  randburg: 'randburg_ferndale_blairgowrie',
  ferndale: 'randburg_ferndale_blairgowrie',
  blairgowrie: 'randburg_ferndale_blairgowrie',
  midrand: 'midrand_waterfall_noordwyk',
  waterfall: 'midrand_waterfall_noordwyk',
  'waterfall city': 'midrand_waterfall_noordwyk',
  noordwyk: 'midrand_waterfall_noordwyk',
  roodepoort: 'roodepoort_florida_weltevreden',
  florida: 'roodepoort_florida_weltevreden',
  'weltevreden park': 'roodepoort_florida_weltevreden',
  weltevredenpark: 'roodepoort_florida_weltevreden',
  bedfordview: 'bedfordview_edenvale',
  edenvale: 'bedfordview_edenvale',
  'kempton park': 'kempton_boksburg',
  boksburg: 'kempton_boksburg',

  // 2. Gauteng — City of Tshwane / Pretoria
  'pretoria central': 'pretoria_central_sunnyside',
  'pretoria cbd': 'pretoria_central_sunnyside',
  sunnyside: 'pretoria_central_sunnyside',
  hatfield: 'hatfield_brooklyn',
  brooklyn: 'hatfield_brooklyn',
  'pretoria east': 'pretoria_east',
  menlyn: 'pretoria_east',
  garsfontein: 'pretoria_east',
  'faerie glen': 'pretoria_east',
  centurion: 'centurion',
  'die hoewes': 'centurion',
  clubview: 'centurion',
  akasia: 'akasia_pretoria_north',
  'pretoria north': 'akasia_pretoria_north',

  // 3. Western Cape — Cape Metro & Winelands
  'cape town cbd': 'cpt_cbd_foreshore',
  'cape town city centre': 'cpt_cbd_foreshore',
  'cape town city center': 'cpt_cbd_foreshore',
  foreshore: 'cpt_cbd_foreshore',
  'atlantic seaboard': 'atlantic_seaboard',
  'sea point': 'atlantic_seaboard',
  'green point': 'atlantic_seaboard',
  'city bowl': 'city_bowl',
  gardens: 'city_bowl',
  tamboerskloof: 'city_bowl',
  woodstock: 'city_bowl',
  'southern suburbs': 'southern_suburbs',
  claremont: 'southern_suburbs',
  rondebosch: 'southern_suburbs',
  kenilworth: 'southern_suburbs',
  blouberg: 'blouberg_table_view',
  bloubergstrand: 'blouberg_table_view',
  'table view': 'blouberg_table_view',
  'northern suburbs': 'northern_suburbs',
  bellville: 'northern_suburbs',
  durbanville: 'northern_suburbs',
  parow: 'northern_suburbs',
  milnerton: 'milnerton_century_city',
  'century city': 'milnerton_century_city',
  stellenbosch: 'stellenbosch',
  'somerset west': 'somerset_west_strand',
  strand: 'somerset_west_strand',
  paarl: 'paarl_wellington',
  wellington: 'paarl_wellington',

  // 4. KwaZulu-Natal — eThekwini Metro & North Coast
  'durban central': 'durban_central_south_beach',
  'durban cbd': 'durban_central_south_beach',
  'south beach': 'durban_central_south_beach',
  morningside: 'morningside_berea',
  berea: 'morningside_berea',
  umhlanga: 'umhlanga_gateway',
  'umhlanga rocks': 'umhlanga_gateway',
  'umhlanga ridge': 'umhlanga_gateway',
  gateway: 'umhlanga_gateway',
  ballito: 'ballito_salt_rock',
  'salt rock': 'ballito_salt_rock',
  pinetown: 'pinetown_westville',
  westville: 'pinetown_westville',

  // 5. Coastal & Emerging Growth Corridors
  gqeberha: 'gqeberha_summerstrand_central',
  'port elizabeth': 'gqeberha_summerstrand_central',
  summerstrand: 'gqeberha_summerstrand_central',
  'east london': 'east_london_beacon_bay_vincent',
  'beacon bay': 'east_london_beacon_bay_vincent',
  vincent: 'east_london_beacon_bay_vincent',
  bloemfontein: 'bloemfontein_universitas_willows',
  universitas: 'bloemfontein_universitas_willows',
  willows: 'bloemfontein_universitas_willows',
  george: 'george_mossel_bay',
  'mossel bay': 'george_mossel_bay',
  polokwane: 'polokwane_bendor_central',
  bendor: 'polokwane_bendor_central',
};

const CANONICAL_NODE_IDS = new Set(ALL_INVESTMENT_NODES.map((n) => n.id));

const STRICT_NODE_TOKEN_LOOKUP: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const node of ALL_INVESTMENT_NODES) {
    const normalizedName = normalizeLocationToken(node.name);
    if (normalizedName) map.set(normalizedName, node.id);
    const normalizedId = normalizeLocationToken(node.id);
    if (normalizedId) map.set(normalizedId, node.id);
  }
  for (const [rawToken, nodeId] of Object.entries(STRICT_SUBURB_TOKEN_TO_NODE_ID)) {
    if (!CANONICAL_NODE_IDS.has(nodeId)) continue;
    const normalized = normalizeLocationToken(rawToken);
    if (normalized && !STRICT_GENERIC_SKIP_TOKENS.has(normalized)) {
      map.set(normalized, nodeId);
    }
  }
  return map;
})();

const STRICT_SORTED_PHRASE_ENTRIES: Array<[string, string]> = Array.from(
  STRICT_NODE_TOKEN_LOOKUP.entries()
).sort((a, b) => b[0].length - a[0].length);

function resolveStrictNormalizedToken(
  normalized: string,
  province?: Province
): string | undefined {
  if (!normalized || STRICT_GENERIC_SKIP_TOKENS.has(normalized)) return undefined;

  const ambiguous = AMBIGUOUS_SUBURB_BY_PROVINCE[normalized];
  if (ambiguous) {
    return province ? ambiguous[province] : undefined;
  }

  return STRICT_NODE_TOKEN_LOOKUP.get(normalized);
}

/**
 * Strictly resolves a location string to a canonical InvestmentNode id for persistence/benchmarking.
 * Never guesses CBD fallbacks for bare metros ("Johannesburg", "Cape Town", "Durban", "Pretoria"),
 * provinces, out-of-corridor towns, or ambiguous suburbs without a disambiguating province.
 */
export function resolveStrictInvestmentNodeId(
  input?: string | null,
  province?: Province
): string | undefined {
  if (!input) return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  // 1. Direct canonical node id or exact node name match
  const lower = trimmed.toLowerCase();
  const exactNode = ALL_INVESTMENT_NODES.find(
    (n) => n.id.toLowerCase() === lower || n.name.toLowerCase() === lower
  );
  if (exactNode) return exactNode.id;

  // 2. Direct normalized token match (strict: rejects broad metros & provinces)
  const normalized = normalizeLocationToken(trimmed);
  if (!normalized || STRICT_GENERIC_SKIP_TOKENS.has(normalized)) return undefined;

  const direct = resolveStrictNormalizedToken(normalized, province);
  if (direct) return direct;

  // 3. Composite / comma-separated address or label fallback (longest-first phrase matching)
  const segments = trimmed
    .split(',')
    .map((s) => normalizeLocationToken(s))
    .filter((s) => s.length > 0 && !/^\d+$/.test(s) && !STRICT_GENERIC_SKIP_TOKENS.has(s));

  for (const segment of segments) {
    const exactSeg = resolveStrictNormalizedToken(segment, province);
    if (exactSeg) return exactSeg;
  }

  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    if (i === 0 && segments.length > 1 && /^\d/.test(segment)) {
      continue;
    }
    const padded = ` ${segment} `;
    for (const [phrase, nodeId] of STRICT_SORTED_PHRASE_ENTRIES) {
      if (phrase.length < 4) continue;
      if (padded.includes(` ${phrase} `)) {
        const ambiguous = AMBIGUOUS_SUBURB_BY_PROVINCE[phrase];
        if (ambiguous) {
          return province ? ambiguous[province] : undefined;
        }
        return nodeId;
      }
    }
  }

  return undefined;
}

/**
 * Finds an InvestmentNode matching an exact name or legacy city string
 */
export function findInvestmentNode(nameOrCity?: string): InvestmentNode | undefined {
  if (!nameOrCity) return undefined;
  const target = nameOrCity.trim().toLowerCase();

  // 1. Exact or starts-with match
  const exact = ALL_INVESTMENT_NODES.find(
    (n) => n.name.toLowerCase() === target || n.id.toLowerCase() === target
  );
  if (exact) return exact;

  // 1b. Normalized hyphen/underscore and short code aliases
  const normalizedTarget = target.replace(/_/g, '-');
  const ALIAS_MAP: Record<string, string> = {
    'jhb-cbd': 'jhb_cbd_maboneng',
    'rosebank': 'rosebank_parkhurst',
    'sandton': 'sandton_bryanston',
    'fourways': 'fourways_lonehill',
    'randburg': 'randburg_ferndale_blairgowrie',
    'ferndale': 'randburg_ferndale_blairgowrie',
    'blairgowrie': 'randburg_ferndale_blairgowrie',
    'randburg-ferndale': 'randburg_ferndale_blairgowrie',
    'randburg_ferndale': 'randburg_ferndale_blairgowrie',
    'midrand': 'midrand_waterfall_noordwyk',
    'roodepoort': 'roodepoort_florida_weltevreden',
    'bedfordview-edenvale': 'bedfordview_edenvale',
    'east-rand': 'kempton_boksburg',
    'kempton': 'kempton_boksburg',
    'kempton-park': 'kempton_boksburg',
    'kempton_park': 'kempton_boksburg',
    'kempton_park_cbd': 'kempton_boksburg',
    'boksburg': 'kempton_boksburg',
    'pta-central': 'pretoria_central_sunnyside',
    'hatfield-brooklyn': 'hatfield_brooklyn',
    'pta-east': 'pretoria_east',
    'centurion': 'centurion',
    'pta-north': 'akasia_pretoria_north',
    'cpt-cbd': 'cpt_cbd_foreshore',
    'atlantic-seaboard': 'atlantic_seaboard',
    'city-bowl': 'city_bowl',
    'southern-suburbs': 'southern_suburbs',
    'blouberg': 'blouberg_table_view',
    'northern-suburbs': 'northern_suburbs',
    'century-city': 'milnerton_century_city',
    'helderberg': 'somerset_west_strand',
    'paarl-wellington': 'paarl_wellington',
    'dbn-central': 'durban_central_south_beach',
    'morningside-berea': 'morningside_berea',
    'umhlanga': 'umhlanga_gateway',
    'ballito': 'ballito_salt_rock',
    'pinetown-westville': 'pinetown_westville',
    'gqeberha': 'gqeberha_summerstrand_central',
    'east-london': 'east_london_beacon_bay_vincent',
    'bloemfontein': 'bloemfontein_universitas_willows',
    'garden-route': 'george_mossel_bay',
    'polokwane': 'polokwane_bendor_central',
  };
  if (ALIAS_MAP[target] || ALIAS_MAP[normalizedTarget]) {
    const canonicalId = ALIAS_MAP[target] || ALIAS_MAP[normalizedTarget];
    const aliasMatch = ALL_INVESTMENT_NODES.find((n) => n.id === canonicalId);
    if (aliasMatch) return aliasMatch;
  }

  // 1c. Suburb keyword tokenization for composite strings (e.g., "422 York Avenue, Ferndale, Johannesburg")
  // Prioritizes specific suburb aliases over generic metro city fallbacks.
  const tokens = target
    .toLowerCase()
    .split(/[^a-z0-9_-]+/)
    .filter((t) => t.length > 2);

  // Check 2-word sliding window first (e.g. "kempton-park", "salt-rock")
  for (let i = 0; i < tokens.length - 1; i++) {
    const pair = `${tokens[i]}-${tokens[i + 1]}`;
    if (ALIAS_MAP[pair]) {
      const match = ALL_INVESTMENT_NODES.find((n) => n.id === ALIAS_MAP[pair]);
      if (match) return match;
    }
  }

  // Check single tokens against ALIAS_MAP (excluding broad metro names)
  const METRO_GENERIC_TOKENS = new Set([
    'johannesburg',
    'joburg',
    'jhb',
    'pretoria',
    'durban',
    'cape',
    'town',
    'gauteng',
    'park',
    'avenue',
    'street',
    'road',
  ]);
  for (const token of tokens) {
    if (!METRO_GENERIC_TOKENS.has(token) && ALIAS_MAP[token]) {
      const match = ALL_INVESTMENT_NODES.find((n) => n.id === ALIAS_MAP[token]);
      if (match) return match;
    }
  }

  // 2. Direct metro aliases for legacy/default city names
  if (target === 'johannesburg' || target === 'jhb' || target === 'joburg') {
    return ALL_INVESTMENT_NODES.find((n) => n.id === 'jhb_cbd_maboneng');
  }
  if (target === 'cape town' || target === 'cpt') {
    return ALL_INVESTMENT_NODES.find((n) => n.id === 'cpt_cbd_foreshore');
  }
  if (target === 'durban' || target === 'ethekwini') {
    return ALL_INVESTMENT_NODES.find((n) => n.id === 'durban_central_south_beach');
  }
  if (target === 'pretoria' || target === 'tshwane') {
    return ALL_INVESTMENT_NODES.find((n) => n.id === 'pretoria_central_sunnyside');
  }
  if (target === 'gqeberha' || target === 'port elizabeth' || target === 'pe') {
    return ALL_INVESTMENT_NODES.find((n) => n.id === 'gqeberha_summerstrand_central');
  }
  if (target === 'stellenbosch') {
    return ALL_INVESTMENT_NODES.find((n) => n.id === 'stellenbosch');
  }
  if (target === 'polokwane') {
    return ALL_INVESTMENT_NODES.find((n) => n.id === 'polokwane_bendor_central');
  }
  if (target === 'bloemfontein') {
    return ALL_INVESTMENT_NODES.find((n) => n.id === 'bloemfontein_universitas_willows');
  }

  // 3. Suburb / keyword inclusion
  const partial = ALL_INVESTMENT_NODES.find((n) => {
    const nLower = n.name.toLowerCase();
    return nLower.includes(target) || target.includes(nLower);
  });
  if (partial) return partial;

  return undefined;
}

/**
 * Resolves effective market benchmarks for a given node, seamlessly merging
 * user-customized overrides (from /settings or CSV/JSON import) with industry baselines.
 * 
 * Enforces Guardrail 2 (Round-Trip Precision):
 * - Stores & reads exact centsInRandAnnual with fallback to Number((typicalMonthlyRatesPercentOfVal * 12).toFixed(4)).
 * 
 * Enforces Guardrail 3 (Canonical Node ID Keying):
 * - Keys must match canonical node.id.
 * - Only flips provenance to 'custom_verified' when an actual non-empty override exists.
 */
export function getEffectiveNodeBenchmarks(
  nodeOrCity: InvestmentNode | string | undefined,
  customOverrides?: Record<string, CustomNodeBenchmarkOverride>
): EffectiveNodeBenchmarks | null {
  const node = typeof nodeOrCity === 'string' ? findInvestmentNode(nodeOrCity) : nodeOrCity;
  if (!node || !node.benchmarks) return null;

  // Canonical node.id lookup, with fallback to node.name if legacy data exists
  const override = customOverrides ? (customOverrides[node.id] ?? customOverrides[node.name]) : undefined;

  const isOverridden = Boolean(
    override && (
      (override.grossYieldRangePercent && override.grossYieldRangePercent.length === 2) ||
      typeof override.typicalVacancyPercent === 'number' ||
      typeof override.typicalCapitalGrowthPercent === 'number' ||
      (override.pricePerSqmRangeZAR && override.pricePerSqmRangeZAR.length === 2) ||
      typeof override.typicalMonthlyRatesPercentOfVal === 'number' ||
      typeof override.centsInRandAnnual === 'number' ||
      (typeof override.source === 'string' && override.source.trim().length > 0) ||
      (typeof override.asOfDate === 'string' && override.asOfDate.trim().length > 0)
    )
  );

  const grossYieldRangePercent: [number, number] = override?.grossYieldRangePercent
    ? [override.grossYieldRangePercent[0], override.grossYieldRangePercent[1]]
    : [node.benchmarks.grossYieldRangePercent[0], node.benchmarks.grossYieldRangePercent[1]];

  const typicalVacancyPercent: number =
    typeof override?.typicalVacancyPercent === 'number'
      ? override.typicalVacancyPercent
      : node.benchmarks.typicalVacancyPercent;

  const typicalCapitalGrowthPercent: number =
    typeof override?.typicalCapitalGrowthPercent === 'number'
      ? override.typicalCapitalGrowthPercent
      : node.benchmarks.typicalCapitalGrowthPercent;

  const pricePerSqmRangeZAR: [number, number] = override?.pricePerSqmRangeZAR
    ? [override.pricePerSqmRangeZAR[0], override.pricePerSqmRangeZAR[1]]
    : [node.benchmarks.pricePerSqmRangeZAR[0], node.benchmarks.pricePerSqmRangeZAR[1]];

  // Municipal rates & cents in the Rand round-trip precision
  let typicalMonthlyRatesPercentOfVal = node.benchmarks.typicalMonthlyRatesPercentOfVal;
  if (typeof override?.typicalMonthlyRatesPercentOfVal === 'number') {
    typicalMonthlyRatesPercentOfVal = override.typicalMonthlyRatesPercentOfVal;
  } else if (typeof override?.centsInRandAnnual === 'number') {
    typicalMonthlyRatesPercentOfVal = Number((override.centsInRandAnnual / 12).toFixed(6));
  }

  const centsInRandAnnual =
    typeof override?.centsInRandAnnual === 'number'
      ? override.centsInRandAnnual
      : typeof node.benchmarks.centsInRandAnnual === 'number'
      ? node.benchmarks.centsInRandAnnual
      : Number((typicalMonthlyRatesPercentOfVal * 12).toFixed(4));

  const provenance: 'custom_verified' | 'indicative_unverified' = isOverridden
    ? 'custom_verified'
    : 'indicative_unverified';

  return {
    nodeId: node.id,
    nodeName: node.name,
    grossYieldRangePercent,
    typicalVacancyPercent,
    typicalCapitalGrowthPercent,
    pricePerSqmRangeZAR,
    typicalMonthlyRatesPercentOfVal,
    centsInRandAnnual,
    provenance,
    source: override?.source ?? node.benchmarks.source,
    asOfDate: override?.asOfDate ?? node.benchmarks.asOfDate,
    updatedAt: override?.updatedAt,
    isOverridden,
  };
}

/**
 * Evaluates user underwriting inputs against the selected SA Investment Node's quantitative benchmarks.
 * Enforces Guardrail: evaluates grossYield, vacancyRate, annualCapitalGrowth, and monthlyRates unconditionally,
 * and ONLY triggers the pricePerSqmRangeZAR outlier badge when purchasePricePerSqm > 0.
 */
export function evaluateNodeBenchmarks(
  nodeOrCity: InvestmentNode | string | undefined,
  inputs: {
    strategy?: DealStrategy;
    purchasePrice?: number;
    openMarketValue?: number;
    grossYield?: number;
    vacancyRatePercent?: number;
    annualCapitalGrowthPercent?: number;
    monthlyRatesZAR?: number;
    purchasePricePerSqm?: number;
  },
  customOverrides?: Record<string, CustomNodeBenchmarkOverride>
): NodeBenchmarkAuditResult | null {
  const node = typeof nodeOrCity === 'string' ? findInvestmentNode(nodeOrCity) : nodeOrCity;
  if (!node || !node.benchmarks) return null;

  const effective = getEffectiveNodeBenchmarks(node, customOverrides) ?? {
    nodeId: node.id,
    nodeName: node.name,
    ...node.benchmarks,
    centsInRandAnnual: Number((node.benchmarks.typicalMonthlyRatesPercentOfVal * 12).toFixed(4)),
    provenance: 'indicative_unverified' as const,
    isOverridden: false,
  };

  const {
    grossYieldRangePercent: [minYield, maxYield],
    typicalVacancyPercent,
    typicalCapitalGrowthPercent,
    pricePerSqmRangeZAR: [minSqm, maxSqm],
    typicalMonthlyRatesPercentOfVal,
  } = effective;

  const items: NodeBenchmarkAuditItem[] = [];

  // 1. Gross Yield Check (Unconditional when grossYield is provided)
  if (typeof inputs.grossYield === 'number' && inputs.grossYield > 0) {
    const gy = Number(inputs.grossYield.toFixed(1));
    if (gy > maxYield + 1.0) {
      items.push({
        metric: 'grossYield',
        label: 'Gross Yield',
        status: 'optimistic',
        message: `${gy}% exceeds ${node.name} typical ceiling (${minYield}–${maxYield}%)`,
        benchmarkLabel: `${minYield}–${maxYield}%`,
      });
    } else if (gy < minYield - 1.0) {
      items.push({
        metric: 'grossYield',
        label: 'Gross Yield',
        status: 'conservative',
        message: `${gy}% is below ${node.name} typical range (${minYield}–${maxYield}%)`,
        benchmarkLabel: `${minYield}–${maxYield}%`,
      });
    } else {
      items.push({
        metric: 'grossYield',
        label: 'Gross Yield',
        status: 'aligned',
        message: `${gy}% aligns with ${node.name} range (${minYield}–${maxYield}%)`,
        benchmarkLabel: `${minYield}–${maxYield}%`,
      });
    }
  }

  // 2. Vacancy Rate Check (Unconditional)
  if (typeof inputs.vacancyRatePercent === 'number') {
    const vac = Number(inputs.vacancyRatePercent.toFixed(1));
    if (vac < typicalVacancyPercent - 1.5) {
      items.push({
        metric: 'vacancyRate',
        label: 'Vacancy Buffer',
        status: 'optimistic',
        message: `${vac}% is optimistic vs. ${node.name} norm (${typicalVacancyPercent}%)`,
        benchmarkLabel: `${typicalVacancyPercent}%`,
      });
    } else if (vac > typicalVacancyPercent + 2.5) {
      items.push({
        metric: 'vacancyRate',
        label: 'Vacancy Buffer',
        status: 'conservative',
        message: `${vac}% is conservative vs. ${node.name} norm (${typicalVacancyPercent}%)`,
        benchmarkLabel: `${typicalVacancyPercent}%`,
      });
    } else {
      items.push({
        metric: 'vacancyRate',
        label: 'Vacancy Buffer',
        status: 'aligned',
        message: `${vac}% matches ${node.name} norm (${typicalVacancyPercent}%)`,
        benchmarkLabel: `${typicalVacancyPercent}%`,
      });
    }
  }

  // 3. Capital Growth Check (Unconditional)
  if (typeof inputs.annualCapitalGrowthPercent === 'number') {
    const cg = Number(inputs.annualCapitalGrowthPercent.toFixed(1));
    if (cg > typicalCapitalGrowthPercent + 1.5) {
      items.push({
        metric: 'capitalGrowth',
        label: 'Capital Growth',
        status: 'optimistic',
        message: `${cg}% p.a. is aggressive vs. ${node.name} norm (${typicalCapitalGrowthPercent}% p.a.)`,
        benchmarkLabel: `${typicalCapitalGrowthPercent}% p.a.`,
      });
    } else if (cg < typicalCapitalGrowthPercent - 1.5) {
      items.push({
        metric: 'capitalGrowth',
        label: 'Capital Growth',
        status: 'conservative',
        message: `${cg}% p.a. is conservative vs. ${node.name} norm (${typicalCapitalGrowthPercent}% p.a.)`,
        benchmarkLabel: `${typicalCapitalGrowthPercent}% p.a.`,
      });
    } else {
      items.push({
        metric: 'capitalGrowth',
        label: 'Capital Growth',
        status: 'aligned',
        message: `${cg}% p.a. aligns with ${node.name} norm (${typicalCapitalGrowthPercent}% p.a.)`,
        benchmarkLabel: `${typicalCapitalGrowthPercent}% p.a.`,
      });
    }
  }

  // 4. Municipal Rates Check (Unconditional when valuation/price > 0)
  const valBasis = (inputs.openMarketValue && inputs.openMarketValue > 0)
    ? inputs.openMarketValue
    : (inputs.purchasePrice || 0);
  if (valBasis > 0 && typeof inputs.monthlyRatesZAR === 'number') {
    const expectedRates = Math.round(valBasis * (typicalMonthlyRatesPercentOfVal / 100));
    const actualRates = Math.round(inputs.monthlyRatesZAR);
    if (expectedRates > 0 && actualRates < expectedRates * 0.55) {
      items.push({
        metric: 'monthlyRates',
        label: 'Municipal Rates',
        status: 'optimistic',
        message: `R${actualRates.toLocaleString('en-ZA')}/mo is low vs. ~R${expectedRates.toLocaleString('en-ZA')}/mo node estimate`,
        benchmarkLabel: `~R${expectedRates.toLocaleString('en-ZA')}/mo`,
      });
    } else {
      items.push({
        metric: 'monthlyRates',
        label: 'Municipal Rates',
        status: 'aligned',
        message: `R${actualRates.toLocaleString('en-ZA')}/mo aligns with ~R${expectedRates.toLocaleString('en-ZA')}/mo node estimate`,
        benchmarkLabel: `~R${expectedRates.toLocaleString('en-ZA')}/mo`,
      });
    }
  }

  // 5. Price per m² Check — STRICT GUARDRAIL: Only trigger when purchasePricePerSqm > 0
  if (typeof inputs.purchasePricePerSqm === 'number' && inputs.purchasePricePerSqm > 0) {
    const sqmPrice = Math.round(inputs.purchasePricePerSqm);
    const rangeLabel = `R${minSqm.toLocaleString('en-ZA')}–R${maxSqm.toLocaleString('en-ZA')}/m²`;
    if (sqmPrice > maxSqm * 1.1) {
      items.push({
        metric: 'pricePerSqm',
        label: 'Bid Rate / m²',
        status: 'optimistic',
        message: `R${sqmPrice.toLocaleString('en-ZA')}/m² is above ${node.name} ceiling (${rangeLabel})`,
        benchmarkLabel: rangeLabel,
      });
    } else if (sqmPrice < minSqm * 0.9) {
      items.push({
        metric: 'pricePerSqm',
        label: 'Bid Rate / m²',
        status: 'conservative',
        message: `R${sqmPrice.toLocaleString('en-ZA')}/m² is a deep discount below ${node.name} range (${rangeLabel})`,
        benchmarkLabel: rangeLabel,
      });
    } else {
      items.push({
        metric: 'pricePerSqm',
        label: 'Bid Rate / m²',
        status: 'aligned',
        message: `R${sqmPrice.toLocaleString('en-ZA')}/m² is within ${node.name} benchmark (${rangeLabel})`,
        benchmarkLabel: rangeLabel,
      });
    }
  }

  const optimisticCount = items.filter((i) => i.status === 'optimistic').length;
  const alignedStrategy = inputs.strategy
    ? node.recommendedStrategies.includes(inputs.strategy)
    : true;

  return {
    node,
    effectiveBenchmarks: effective,
    items,
    optimisticCount,
    alignedStrategy,
  };
}

/**
 * Derives compliance defaults and advisory information for any city/region & province
 */
export function getNodeComplianceProfile(city?: string, province?: string): {
  zone: 'western_cape' | 'coastal' | 'inland';
  badgeLabel: string;
  badgeTone: 'emerald' | 'cyan' | 'blue';
  notes: string;
  defaultCertificates: ComplianceCertificates;
} {
  const node = findInvestmentNode(city);
  const prov = province || node?.province;

  let zone: 'western_cape' | 'coastal' | 'inland' = 'inland';

  if (node) {
    zone = node.complianceZone;
  } else if (prov === 'Western Cape' || (city && (city.toLowerCase().includes('cape') || city.toLowerCase().includes('stellenbosch')))) {
    zone = 'western_cape';
  } else if (
    prov === 'KwaZulu-Natal' ||
    prov === 'Eastern Cape' ||
    (city && (city.toLowerCase().includes('durban') || city.toLowerCase().includes('ballito') || city.toLowerCase().includes('gqeberha')))
  ) {
    zone = 'coastal';
  }

  if (zone === 'western_cape') {
    return {
      zone: 'western_cape',
      badgeLabel: 'Western Cape Compliance: Plumbing By-Law & Beetle Required',
      badgeTone: 'cyan',
      notes: node?.complianceNotes || 'Western Cape Mandate: City of Cape Town / Municipal Plumbing By-Law and Beetle Clearance certificates mandatory.',
      defaultCertificates: {
        electrical: { type: 'Electrical', status: 'Pending Inspection' },
        plumbing: { type: 'Plumbing (Cape Town)', status: 'Pending Inspection' },
        beetle: { type: 'Beetle', status: 'Pending Inspection' },
        gas: { type: 'Gas', status: 'Not Applicable' },
        electricFence: { type: 'Electric Fence', status: 'Not Applicable' },
        approvedPlansSG: { type: 'Approved SG Plans', status: 'Pending Inspection' },
      },
    };
  }

  if (zone === 'coastal') {
    return {
      zone: 'coastal',
      badgeLabel: 'Coastal Compliance: Coastal Beetle Clearance Recommended',
      badgeTone: 'blue',
      notes: node?.complianceNotes || 'Coastal Mandate: Coastal Woodborer Beetle clearance customary. Standard OHS Electrical & Gas CoCs.',
      defaultCertificates: {
        electrical: { type: 'Electrical', status: 'Pending Inspection' },
        beetle: { type: 'Beetle', status: 'Pending Inspection' },
        gas: { type: 'Gas', status: 'Not Applicable' },
        electricFence: { type: 'Electric Fence', status: 'Not Applicable' },
        approvedPlansSG: { type: 'Approved SG Plans', status: 'Pending Inspection' },
        plumbing: { type: 'Plumbing (Cape Town)', status: 'Not Applicable' },
      },
    };
  }

  return {
    zone: 'inland',
    badgeLabel: 'Inland Compliance: Standard OHS & Municipal Clearance',
    badgeTone: 'emerald',
    notes: node?.complianceNotes || 'Inland Standard: Electrical CoC, Electric Fence & Gas. No coastal plumbing or beetle clearance prerequisites.',
    defaultCertificates: {
      electrical: { type: 'Electrical', status: 'Pending Inspection' },
      electricFence: { type: 'Electric Fence', status: 'Not Applicable' },
      gas: { type: 'Gas', status: 'Not Applicable' },
      approvedPlansSG: { type: 'Approved SG Plans', status: 'Pending Inspection' },
      plumbing: { type: 'Plumbing (Cape Town)', status: 'Not Applicable' },
      beetle: { type: 'Beetle', status: 'Not Applicable' },
    },
  };
}
