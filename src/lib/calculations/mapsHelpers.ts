import { ALL_INVESTMENT_NODES } from '@/lib/constants/investmentNodes';
import { AmenityDistance, Province } from '@/types';

export interface GoogleAddressComponent {
  longText?: string;
  shortText?: string;
  types?: string[];
}

const EARTH_RADIUS_KM = 6371;

const SA_PROVINCE_MAP: Record<string, Province> = {
  gauteng: 'Gauteng',
  gp: 'Gauteng',
  'western cape': 'Western Cape',
  wc: 'Western Cape',
  'kwazulu natal': 'KwaZulu-Natal',
  kzn: 'KwaZulu-Natal',
  'eastern cape': 'Eastern Cape',
  ec: 'Eastern Cape',
  'free state': 'Free State',
  fs: 'Free State',
  limpopo: 'Limpopo',
  lp: 'Limpopo',
  mpumalanga: 'Mpumalanga',
  mp: 'Mpumalanga',
  'north west': 'North West',
  nw: 'North West',
  'northern cape': 'Northern Cape',
  nc: 'Northern Cape',
};

/**
 * Broad metropolitan / generic tokens that must NOT independently match a node
 * (otherwise an out-of-corridor outer suburb under e.g. "City of Johannesburg"
 * would falsely match the inner-city CBD node).
 */
const GENERIC_SKIP_TOKENS = new Set([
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
 * Extracts a canonical South African Province from Google Places addressComponents.
 */
export function extractSouthAfricanProvince(
  addressComponents: GoogleAddressComponent[]
): Province | undefined {
  if (!Array.isArray(addressComponents)) return undefined;

  for (const component of addressComponents) {
    const types = component.types ?? [];
    if (!types.includes('administrative_area_level_1')) continue;

    const longNorm = normalizeLocationToken(component.longText ?? '');
    if (longNorm && SA_PROVINCE_MAP[longNorm]) {
      return SA_PROVINCE_MAP[longNorm];
    }

    const shortNorm = normalizeLocationToken(component.shortText ?? '');
    if (shortNorm && SA_PROVINCE_MAP[shortNorm]) {
      return SA_PROVINCE_MAP[shortNorm];
    }
  }

  return undefined;
}

const AMBIGUOUS_BY_PROVINCE: Record<string, Partial<Record<Province, string>>> = {
  morningside: {
    'KwaZulu-Natal': 'morningside_berea',
    Gauteng: 'sandton_bryanston',
  },
  rosebank: {
    Gauteng: 'rosebank_parkhurst',
    'Western Cape': 'southern_suburbs',
  },
};

const EXPLICIT_TOKEN_TO_NODE_ID: Record<string, string> = {
  // 1. Gauteng — Greater Johannesburg & East/West Rand
  'johannesburg cbd': 'jhb_cbd_maboneng',
  'jhb cbd': 'jhb_cbd_maboneng',
  'johannesburg central': 'jhb_cbd_maboneng',
  maboneng: 'jhb_cbd_maboneng',
  'marshalltown': 'jhb_cbd_maboneng',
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

const NODE_TOKEN_LOOKUP: Map<string, string> = (() => {
  const map = new Map<string, string>();

  // Register full normalized node names and IDs from the canonical 35 nodes
  for (const node of ALL_INVESTMENT_NODES) {
    const normalizedName = normalizeLocationToken(node.name);
    if (normalizedName) {
      map.set(normalizedName, node.id);
    }
    const normalizedId = normalizeLocationToken(node.id);
    if (normalizedId) {
      map.set(normalizedId, node.id);
    }
  }

  // Register explicit suburb/corridor tokens (only targeting valid canonical IDs)
  for (const [rawToken, nodeId] of Object.entries(EXPLICIT_TOKEN_TO_NODE_ID)) {
    if (!CANONICAL_NODE_IDS.has(nodeId)) continue;
    const normalized = normalizeLocationToken(rawToken);
    if (normalized && !GENERIC_SKIP_TOKENS.has(normalized)) {
      map.set(normalized, nodeId);
    }
  }

  return map;
})();

/**
 * Longest-first entries for word-boundary phrase matching inside formatted addresses.
 */
const SORTED_PHRASE_ENTRIES: Array<[string, string]> = Array.from(NODE_TOKEN_LOOKUP.entries()).sort(
  (a, b) => b[0].length - a[0].length
);

function resolveNormalizedToken(normalized: string, province?: Province): string | null {
  if (!normalized || GENERIC_SKIP_TOKENS.has(normalized)) return null;

  const ambiguous = AMBIGUOUS_BY_PROVINCE[normalized];
  if (ambiguous && province && ambiguous[province]) {
    return ambiguous[province] ?? null;
  }

  return NODE_TOKEN_LOOKUP.get(normalized) ?? null;
}

function matchPhraseInSegment(normalizedSegment: string, province?: Province): string | null {
  if (!normalizedSegment || GENERIC_SKIP_TOKENS.has(normalizedSegment)) return null;

  const direct = resolveNormalizedToken(normalizedSegment, province);
  if (direct) return direct;

  const padded = ` ${normalizedSegment} `;
  for (const [phrase, nodeId] of SORTED_PHRASE_ENTRIES) {
    if (phrase.length < 4) continue;
    if (padded.includes(` ${phrase} `)) {
      const ambiguous = AMBIGUOUS_BY_PROVINCE[phrase];
      if (ambiguous && province && ambiguous[province]) {
        return ambiguous[province] ?? nodeId;
      }
      return nodeId;
    }
  }

  return null;
}

const COMPONENT_PRIORITY_GROUPS: readonly (readonly string[])[] = [
  ['sublocality_level_1', 'sublocality', 'sublocality_level_2', 'neighborhood'],
  ['locality', 'postal_town'],
  ['administrative_area_level_2'],
];

/**
 * Matches Google Places (New) addressComponents (and optional formattedAddress fallback)
 * against the 35 curated South African investment nodes in `investmentNodes.ts`.
 * Returns the canonical node ID if matched, or `null` when out-of-corridor.
 * Never auto-picks a geographically nearest node.
 */
export function matchAddressToInvestmentNode(
  addressComponents: GoogleAddressComponent[],
  formattedAddress?: string
): string | null {
  const safeComponents = Array.isArray(addressComponents) ? addressComponents : [];
  const province = extractSouthAfricanProvince(safeComponents);

  // 1. Check structured addressComponents strictly from most specific to broadest
  for (const priorityTypes of COMPONENT_PRIORITY_GROUPS) {
    for (const component of safeComponents) {
      const types = component.types ?? [];
      if (!priorityTypes.some((t) => types.includes(t))) continue;

      const longNorm = normalizeLocationToken(component.longText ?? '');
      const longMatch = resolveNormalizedToken(longNorm, province);
      if (longMatch) return longMatch;

      const shortNorm = normalizeLocationToken(component.shortText ?? '');
      if (shortNorm && shortNorm !== longNorm) {
        const shortMatch = resolveNormalizedToken(shortNorm, province);
        if (shortMatch) return shortMatch;
      }
    }
  }

  // 2. Fallback: scan comma-separated segments of formattedAddress (skipping postal codes,
  //    province-only, and country-only segments)
  if (formattedAddress && formattedAddress.trim().length > 0) {
    const segments = formattedAddress
      .split(',')
      .map((s) => normalizeLocationToken(s))
      .filter((s) => s.length > 0 && !/^\d+$/.test(s) && !GENERIC_SKIP_TOKENS.has(s));

    for (const segment of segments) {
      const exact = resolveNormalizedToken(segment, province);
      if (exact) return exact;
    }

    // Phrase match inside segments (skip first segment if it looks like a street address with leading digits)
    for (let i = 0; i < segments.length; i += 1) {
      const segment = segments[i];
      if (i === 0 && segments.length > 1 && /^\d/.test(segment)) {
        continue;
      }
      const phraseMatch = matchPhraseInSegment(segment, province);
      if (phraseMatch) return phraseMatch;
    }

    // Handle single-string normalized inputs like "  sAnDtOn / bRyAnStOn. " or "Gqeberha (Summerstrand)"
    if (segments.length === 1) {
      const phraseMatch = matchPhraseInSegment(segments[0], province);
      if (phraseMatch) return phraseMatch;
    }
  }

  return null;
}

/**
 * Pure great-circle Haversine distance in kilometers between two WGS84 coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return Number.POSITIVE_INFINITY;
  }

  if (lat1 === lat2 && lng1 === lng2) {
    return 0;
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const rLat1 = toRad(lat1);
  const rLat2 = toRad(lat2);

  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);

  const a =
    sinHalfLat * sinHalfLat +
    Math.cos(rLat1) * Math.cos(rLat2) * sinHalfLng * sinHalfLng;
  const c = 2 * Math.atan2(Math.sqrt(Math.min(1, a)), Math.sqrt(Math.max(0, 1 - a)));

  return EARTH_RADIUS_KM * c;
}

/**
 * Maps a distance in kilometers to an AmenityDistance scorecard bucket.
 * <= 5km -> '0-5km', <= 10km -> '6-10km', > 10km or null/invalid -> '10+km'.
 */
export function distanceKmToAmenityBucket(distanceKm: number | null): AmenityDistance {
  if (distanceKm === null || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return '10+km';
  }
  if (distanceKm <= 5) {
    return '0-5km';
  }
  if (distanceKm <= 10) {
    return '6-10km';
  }
  return '10+km';
}

/**
 * Builds a deterministic string key for a coordinate pair used to lock repeat Auto-Score clicks.
 */
export function formatCoordinateKey(lat: number, lng: number): string {
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

export interface PlaceSelectionInput {
  formattedAddress: string;
  matchedNodeId: string | null;
  province?: Province;
}

export interface ResolvedPlaceFormUpdate {
  address: string;
  city: string;
  province: Province;
  investmentNodeId: string | undefined;
  feedback: { status: 'matched'; nodeName: string } | { status: 'outside' };
}

/**
 * Resolves a selected Google Places (New) address into canonical form field updates
 * shared across /analyzer, /rentals, /flips, and /developments modals.
 * Leaves `city` empty ('') when out-of-corridor instead of picking a nearest node.
 */
export function resolvePlaceSelectionForForm(
  selection: PlaceSelectionInput,
  fallbackAddress: string,
  fallbackProvince: Province
): ResolvedPlaceFormUpdate {
  const nextAddress = selection.formattedAddress || fallbackAddress;

  if (selection.matchedNodeId) {
    const matchedNode = ALL_INVESTMENT_NODES.find((node) => node.id === selection.matchedNodeId);
    if (matchedNode) {
      return {
        address: nextAddress,
        city: matchedNode.name,
        province: matchedNode.province,
        investmentNodeId: matchedNode.id,
        feedback: { status: 'matched', nodeName: matchedNode.name },
      };
    }
  }

  return {
    address: nextAddress,
    city: '',
    province: selection.province ?? fallbackProvince,
    investmentNodeId: undefined,
    feedback: { status: 'outside' },
  };
}
