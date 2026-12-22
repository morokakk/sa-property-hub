import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  distanceKmToAmenityBucket,
  haversineDistanceKm,
} from '@/lib/calculations/mapsHelpers';
import {
  checkMapsRateLimit,
  fetchWithTimeout,
  getClientIp,
  getGoogleMapsApiKey,
  isSameOriginRequest,
} from '@/lib/maps/mapsServer';
import { AmenityDistance } from '@/types';

export const dynamic = 'force-dynamic';

const AmenitiesRequestSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
});

interface GoogleNearbySearchResponse {
  places?: Array<{
    location?: {
      latitude?: number;
      longitude?: number;
    };
  }>;
}

// Strict Nearby Search Pro SKU field mask (5,000 free calls/month; zero Enterprise fields)
const NEARBY_FIELD_MASK = 'places.location';
const SEARCH_RADIUS_METERS = 10000;

const AMENITY_QUERIES: ReadonlyArray<{
  key: 'schools' | 'policeStation' | 'medicalClinic' | 'shoppingMall';
  includedTypes: string[];
}> = [
  { key: 'schools', includedTypes: ['school', 'primary_school', 'secondary_school'] },
  { key: 'policeStation', includedTypes: ['police'] },
  { key: 'medicalClinic', includedTypes: ['hospital', 'medical_clinic'] },
  { key: 'shoppingMall', includedTypes: ['shopping_mall'] },
];

async function queryNearestAmenityBucket(
  apiKey: string,
  lat: number,
  lng: number,
  includedTypes: string[]
): Promise<{ ok: boolean; bucket: AmenityDistance }> {
  try {
    const response = await fetchWithTimeout('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': NEARBY_FIELD_MASK,
      },
      body: JSON.stringify({
        includedTypes,
        maxResultCount: 1,
        rankPreference: 'DISTANCE',
        locationRestriction: {
          circle: {
            center: { latitude: lat, longitude: lng },
            radius: SEARCH_RADIUS_METERS,
          },
        },
      }),
    });

    if (!response.ok) {
      return { ok: false, bucket: '10+km' };
    }

    const data = (await response.json()) as GoogleNearbySearchResponse;
    const firstLocation = data.places?.[0]?.location;
    if (
      typeof firstLocation?.latitude !== 'number' ||
      typeof firstLocation?.longitude !== 'number'
    ) {
      return { ok: true, bucket: '10+km' };
    }

    const distanceKm = haversineDistanceKm(
      lat,
      lng,
      firstLocation.latitude,
      firstLocation.longitude
    );
    return { ok: true, bucket: distanceKmToAmenityBucket(distanceKm) };
  } catch {
    return { ok: false, bucket: '10+km' };
  }
}

export async function POST(request: Request) {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    return NextResponse.json(
      { configured: false, error: 'Google Maps API key is not configured.' },
      { status: 503 }
    );
  }

  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin requests are not allowed.' }, { status: 403 });
  }

  const clientIp = getClientIp(request);
  if (!checkMapsRateLimit('amenities', clientIp)) {
    return NextResponse.json(
      { error: 'Too many amenity scoring requests. Please wait a minute.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = AmenitiesRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid latitude or longitude.' }, { status: 400 });
  }

  const { lat, lng } = parsed.data;
  const results = await Promise.all(
    AMENITY_QUERIES.map(async (query) => {
      const outcome = await queryNearestAmenityBucket(apiKey, lat, lng, query.includedTypes);
      return { key: query.key, ...outcome };
    })
  );

  const anySucceeded = results.some((r) => r.ok);
  if (!anySucceeded) {
    return NextResponse.json(
      { error: 'Amenity scoring service is temporarily unavailable.' },
      { status: 502 }
    );
  }

  const scorecard: Record<'schools' | 'policeStation' | 'medicalClinic' | 'shoppingMall', AmenityDistance> = {
    schools: '10+km',
    policeStation: '10+km',
    medicalClinic: '10+km',
    shoppingMall: '10+km',
  };

  for (const item of results) {
    scorecard[item.key] = item.bucket;
  }

  // ToS-compliant: return ONLY derived distance buckets (zero POI names, addresses, or coords)
  return NextResponse.json(
    { scorecard },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
