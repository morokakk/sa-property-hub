import { describe, it, expect } from 'vitest';
import {
  distanceKmToAmenityBucket,
  extractSouthAfricanProvince,
  formatCoordinateKey,
  GoogleAddressComponent,
  haversineDistanceKm,
  matchAddressToInvestmentNode,
  normalizeLocationToken,
} from '@/lib/calculations/mapsHelpers';
import {
  evaluateNodeBenchmarks,
  findInvestmentNode,
} from '@/lib/constants/investmentNodes';
import { getClientIp } from '@/lib/maps/mapsServer';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';

describe('mapsHelpers — normalizeLocationToken', () => {
  it('lowercases, strips diacritics, and normalizes punctuation and whitespace', () => {
    expect(normalizeLocationToken('  sAnDtOn / bRyAnStOn. ')).toBe('sandton bryanston');
    expect(normalizeLocationToken('Kempton-Park')).toBe('kempton park');
    expect(normalizeLocationToken('Gqeberha (PE — Summerstrand & Central)')).toBe(
      'gqeberha pe summerstrand central'
    );
    expect(normalizeLocationToken('Pré-toria  East')).toBe('pre toria east');
  });
});

describe('mapsHelpers — matchAddressToInvestmentNode', () => {
  it('matches exact curated SA suburbs and nodes (including Polokwane)', () => {
    expect(
      matchAddressToInvestmentNode([
        { longText: 'Sandton', types: ['locality'] },
        { longText: 'Gauteng', types: ['administrative_area_level_1'] },
      ])
    ).toBe('sandton_bryanston');

    expect(
      matchAddressToInvestmentNode([
        { longText: 'Braamfontein', types: ['sublocality_level_1', 'sublocality'] },
        { longText: 'Johannesburg', types: ['locality'] },
      ])
    ).toBe('braamfontein');

    expect(
      matchAddressToInvestmentNode([
        { longText: 'Stellenbosch', types: ['locality'] },
        { longText: 'Western Cape', types: ['administrative_area_level_1'] },
      ])
    ).toBe('stellenbosch');

    expect(
      matchAddressToInvestmentNode([
        { longText: 'Umhlanga', types: ['locality'] },
        { longText: 'KwaZulu-Natal', types: ['administrative_area_level_1'] },
      ])
    ).toBe('umhlanga_gateway');

    expect(
      matchAddressToInvestmentNode([
        { longText: 'Polokwane', types: ['locality'] },
        { longText: 'Limpopo', types: ['administrative_area_level_1'] },
      ])
    ).toBe('polokwane_bendor_central');
  });

  it('handles multi-suburb corridor labels and parenthetical node names', () => {
    expect(
      matchAddressToInvestmentNode([{ longText: 'Bryanston', types: ['sublocality'] }])
    ).toBe('sandton_bryanston');

    expect(
      matchAddressToInvestmentNode([{ longText: 'Maboneng', types: ['neighborhood'] }])
    ).toBe('jhb_cbd_maboneng');

    expect(
      matchAddressToInvestmentNode([{ longText: 'Blairgowrie', types: ['sublocality'] }])
    ).toBe('randburg_ferndale_blairgowrie');

    expect(
      matchAddressToInvestmentNode([{ longText: 'Salt Rock', types: ['locality'] }])
    ).toBe('ballito_salt_rock');

    expect(
      matchAddressToInvestmentNode([{ longText: 'Woodstock', types: ['sublocality'] }])
    ).toBe('city_bowl');

    expect(
      matchAddressToInvestmentNode([{ longText: 'Faerie Glen', types: ['sublocality'] }])
    ).toBe('pretoria_east');

    expect(
      matchAddressToInvestmentNode([{ longText: 'Parow', types: ['sublocality'] }])
    ).toBe('northern_suburbs');

    expect(
      matchAddressToInvestmentNode([{ longText: 'Beacon Bay', types: ['sublocality'] }])
    ).toBe('east_london_beacon_bay_vincent');

    expect(
      matchAddressToInvestmentNode([{ longText: 'Universitas', types: ['sublocality'] }])
    ).toBe('bloemfontein_universitas_willows');

    expect(
      matchAddressToInvestmentNode([{ longText: 'Clubview', types: ['sublocality'] }])
    ).toBe('centurion');

    expect(
      matchAddressToInvestmentNode([{ longText: 'Noordwyk', types: ['sublocality'] }])
    ).toBe('midrand_waterfall_noordwyk');

    expect(
      matchAddressToInvestmentNode([{ longText: 'Weltevreden Park', types: ['sublocality'] }])
    ).toBe('roodepoort_florida_weltevreden');

    expect(
      matchAddressToInvestmentNode([{ longText: 'Green Point', types: ['sublocality'] }])
    ).toBe('atlantic_seaboard');
  });

  it('normalizes mixed case and punctuation in formattedAddress fallback', () => {
    expect(matchAddressToInvestmentNode([], '  sAnDtOn / bRyAnStOn. ')).toBe('sandton_bryanston');
    expect(matchAddressToInvestmentNode([], '12 Main Rd, Kempton-Park, 1619, South Africa')).toBe(
      'kempton_boksburg'
    );
    expect(matchAddressToInvestmentNode([], 'Gqeberha (Summerstrand)')).toBe(
      'gqeberha_summerstrand_central'
    );
  });

  it('prioritizes sublocality over generic metro locality and disambiguates by province', () => {
    expect(
      matchAddressToInvestmentNode([
        { longText: 'Rosebank', types: ['sublocality_level_1'] },
        { longText: 'Johannesburg', types: ['locality'] },
        { longText: 'Gauteng', types: ['administrative_area_level_1'] },
      ])
    ).toBe('rosebank_parkhurst');

    expect(
      matchAddressToInvestmentNode([
        { longText: 'Rosebank', types: ['sublocality_level_1'] },
        { longText: 'Cape Town', types: ['locality'] },
        { longText: 'Western Cape', types: ['administrative_area_level_1'] },
      ])
    ).toBe('southern_suburbs');

    expect(
      matchAddressToInvestmentNode([
        { longText: 'Morningside', types: ['sublocality_level_1'] },
        { longText: 'Sandton', types: ['locality'] },
        { longText: 'Gauteng', types: ['administrative_area_level_1'] },
      ])
    ).toBe('sandton_bryanston');

    expect(
      matchAddressToInvestmentNode([
        { longText: 'Morningside', types: ['sublocality_level_1'] },
        { longText: 'Durban', types: ['locality'] },
        { longText: 'KwaZulu-Natal', types: ['administrative_area_level_1'] },
      ])
    ).toBe('morningside_berea');
  });

  it('returns null for out-of-corridor towns and outer non-curated suburbs', () => {
    const outOfCorridor: Array<{ components: GoogleAddressComponent[]; formatted: string }> = [
      {
        components: [
          { longText: 'Mbombela', types: ['locality'] },
          { longText: 'Mpumalanga', types: ['administrative_area_level_1'] },
        ],
        formatted: '10 Nel Street, Mbombela, 1200, South Africa',
      },
      {
        components: [
          { longText: 'Kimberley', types: ['locality'] },
          { longText: 'Northern Cape', types: ['administrative_area_level_1'] },
        ],
        formatted: '5 Du Toitspan Rd, Kimberley, 8301, South Africa',
      },
      {
        components: [
          { longText: 'Rustenburg', types: ['locality'] },
          { longText: 'North West', types: ['administrative_area_level_1'] },
        ],
        formatted: '14 Beyers Naude Dr, Rustenburg, 0299, South Africa',
      },
      {
        components: [
          { longText: 'Upington', types: ['locality'] },
          { longText: 'Northern Cape', types: ['administrative_area_level_1'] },
        ],
        formatted: '22 Schroder St, Upington, 8801, South Africa',
      },
      {
        components: [
          { longText: 'Knysna', types: ['locality'] },
          { longText: 'Western Cape', types: ['administrative_area_level_1'] },
        ],
        formatted: '1 Main Rd, Knysna, 6571, South Africa',
      },
      {
        components: [
          { longText: 'Krugersdorp', types: ['sublocality_level_1'] },
          { longText: 'Johannesburg', types: ['locality'] },
          { longText: 'Gauteng', types: ['administrative_area_level_1'] },
        ],
        formatted: '12 Commissioner St, Krugersdorp, Johannesburg, 1739, South Africa',
      },
    ];

    for (const item of outOfCorridor) {
      expect(matchAddressToInvestmentNode(item.components, item.formatted)).toBeNull();
    }
  });
});

describe('mapsHelpers — extractSouthAfricanProvince', () => {
  it('maps administrative_area_level_1 to canonical SA provinces', () => {
    expect(
      extractSouthAfricanProvince([{ longText: 'Mpumalanga', types: ['administrative_area_level_1'] }])
    ).toBe('Mpumalanga');
    expect(
      extractSouthAfricanProvince([{ shortText: 'WC', types: ['administrative_area_level_1'] }])
    ).toBe('Western Cape');
    expect(
      extractSouthAfricanProvince([{ longText: 'KwaZulu-Natal', types: ['administrative_area_level_1'] }])
    ).toBe('KwaZulu-Natal');
    expect(
      extractSouthAfricanProvince([{ longText: 'Gauteng', types: ['administrative_area_level_1'] }])
    ).toBe('Gauteng');
    expect(
      extractSouthAfricanProvince([{ longText: 'Limpopo', types: ['administrative_area_level_1'] }])
    ).toBe('Limpopo');
    expect(
      extractSouthAfricanProvince([{ longText: 'Atlantis', types: ['administrative_area_level_1'] }])
    ).toBeUndefined();
  });
});

describe('mapsHelpers — haversineDistanceKm & distanceKmToAmenityBucket', () => {
  it('returns 0 for identical coordinates and accurate great-circle distance for Sandton to Rosebank', () => {
    expect(haversineDistanceKm(-26.1076, 28.0567, -26.1076, 28.0567)).toBe(0);

    // Sandton City (-26.1076, 28.0567) to Rosebank Mall (-26.1462, 28.0410) is ~4.57 km
    const dist = haversineDistanceKm(-26.1076, 28.0567, -26.1462, 28.041);
    expect(dist).toBeGreaterThan(4.2);
    expect(dist).toBeLessThan(5.0);

    expect(haversineDistanceKm(Number.NaN, 28.0, -26.1, 28.0)).toBe(Number.POSITIVE_INFINITY);
  });

  it('maps boundary values strictly to AmenityDistance buckets', () => {
    expect(distanceKmToAmenityBucket(0)).toBe('0-5km');
    expect(distanceKmToAmenityBucket(5)).toBe('0-5km');
    expect(distanceKmToAmenityBucket(5.01)).toBe('6-10km');
    expect(distanceKmToAmenityBucket(10)).toBe('6-10km');
    expect(distanceKmToAmenityBucket(10.01)).toBe('10+km');
    expect(distanceKmToAmenityBucket(null)).toBe('10+km');
    expect(distanceKmToAmenityBucket(-1)).toBe('10+km');
    expect(distanceKmToAmenityBucket(Number.NaN)).toBe('10+km');
  });

  it('formats deterministic coordinate keys', () => {
    expect(formatCoordinateKey(-26.1076123, 28.0567891)).toBe('-26.10761,28.05679');
  });
});

describe('out-of-corridor city="" safety & server getClientIp precedence', () => {
  it('handles city="" cleanly in findInvestmentNode, evaluateNodeBenchmarks, and analyzerDraft', () => {
    expect(findInvestmentNode('')).toBeUndefined();
    expect(evaluateNodeBenchmarks('', { grossYield: 10, vacancyRatePercent: 5 })).toBeNull();

    const prevCity = usePortfolioStore.getState().analyzerDraft.city;
    usePortfolioStore.getState().updateAnalyzerDraft({ city: '' });
    expect(usePortfolioStore.getState().analyzerDraft.city).toBe('');
    expect(usePortfolioStore.getState().analyzerDraft.city ?? 'Johannesburg').toBe('');
    usePortfolioStore.getState().updateAnalyzerDraft({ city: prevCity });
  });

  it('prefers x-vercel-forwarded-for -> x-real-ip -> x-forwarded-for in getClientIp', () => {
    const reqVercel = new Request('https://example.com/api/maps/autocomplete', {
      headers: {
        'x-vercel-forwarded-for': '203.0.113.10, 10.0.0.1',
        'x-real-ip': '198.51.100.2',
        'x-forwarded-for': '192.0.2.5',
      },
    });
    expect(getClientIp(reqVercel)).toBe('203.0.113.10');

    const reqReal = new Request('https://example.com/api/maps/autocomplete', {
      headers: {
        'x-real-ip': '198.51.100.2',
        'x-forwarded-for': '192.0.2.5',
      },
    });
    expect(getClientIp(reqReal)).toBe('198.51.100.2');

    const reqForwarded = new Request('https://example.com/api/maps/autocomplete', {
      headers: {
        'x-forwarded-for': '192.0.2.5, 10.0.0.2',
      },
    });
    expect(getClientIp(reqForwarded)).toBe('192.0.2.5');

    const reqUnknown = new Request('https://example.com/api/maps/autocomplete');
    expect(getClientIp(reqUnknown)).toBe('unknown-client');
  });
});
