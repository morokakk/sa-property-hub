import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  extractSouthAfricanProvince,
  GoogleAddressComponent,
  matchAddressToInvestmentNode,
} from '@/lib/calculations/mapsHelpers';
import {
  checkMapsRateLimit,
  fetchWithTimeout,
  getClientIp,
  getGoogleMapsApiKey,
  isSameOriginRequest,
} from '@/lib/maps/mapsServer';

export const dynamic = 'force-dynamic';

const PlaceDetailsRequestSchema = z.object({
  placeId: z.string().regex(/^[A-Za-z0-9_-]{10,300}$/),
  sessionToken: z.uuid().optional(),
});

interface GooglePlaceDetailsResponse {
  id?: string;
  formattedAddress?: string;
  addressComponents?: GoogleAddressComponent[];
  location?: {
    latitude?: number;
    longitude?: number;
  };
}

// Strict Place Details Essentials SKU field mask (10,000 free calls/month)
const PLACE_DETAILS_FIELD_MASK = 'id,formattedAddress,addressComponents,location';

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
  if (!checkMapsRateLimit('place-details', clientIp)) {
    return NextResponse.json(
      { error: 'Too many place detail requests. Please wait a moment.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = PlaceDetailsRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid placeId or sessionToken.' }, { status: 400 });
  }

  const params = new URLSearchParams({
    regionCode: 'ZA',
    languageCode: 'en',
  });
  if (parsed.data.sessionToken) {
    params.set('sessionToken', parsed.data.sessionToken);
  }

  const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(
    parsed.data.placeId
  )}?${params.toString()}`;

  try {
    const response = await fetchWithTimeout(url, {
      method: 'GET',
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': PLACE_DETAILS_FIELD_MASK,
      },
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: 'Unable to retrieve address details right now.' },
        { status: 502 }
      );
    }

    const data = (await response.json()) as GooglePlaceDetailsResponse;
    const lat = data.location?.latitude;
    const lng = data.location?.longitude;
    if (typeof lat !== 'number' || !Number.isFinite(lat) || typeof lng !== 'number' || !Number.isFinite(lng)) {
      return NextResponse.json(
        { error: 'Address location coordinates were unavailable.' },
        { status: 502 }
      );
    }

    const components = Array.isArray(data.addressComponents) ? data.addressComponents : [];
    const formattedAddress = data.formattedAddress ?? '';
    const matchedNodeId = matchAddressToInvestmentNode(components, formattedAddress);
    const province = extractSouthAfricanProvince(components);

    return NextResponse.json(
      {
        formattedAddress,
        location: { lat, lng },
        matchedNodeId,
        ...(province ? { province } : {}),
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Place details request timed out or failed.' },
      { status: 502 }
    );
  }
}
