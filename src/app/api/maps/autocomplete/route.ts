import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  checkMapsRateLimit,
  fetchWithTimeout,
  getClientIp,
  getGoogleMapsApiKey,
  isSameOriginRequest,
} from '@/lib/maps/mapsServer';

export const dynamic = 'force-dynamic';

const AutocompleteRequestSchema = z.object({
  input: z.string().trim().min(4).max(200),
  sessionToken: z.uuid(),
});

interface GoogleAutocompleteSuggestion {
  placePrediction?: {
    placeId?: string;
    text?: { text?: string };
    structuredFormat?: {
      mainText?: { text?: string };
      secondaryText?: { text?: string };
    };
  };
}

interface GoogleAutocompleteResponse {
  suggestions?: GoogleAutocompleteSuggestion[];
}

const AUTOCOMPLETE_FIELD_MASK =
  'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text';

export async function POST(request: Request) {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) {
    return NextResponse.json(
      { configured: false, suggestions: [] },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin requests are not allowed.' }, { status: 403 });
  }

  const clientIp = getClientIp(request);
  if (!checkMapsRateLimit('autocomplete', clientIp)) {
    return NextResponse.json(
      { error: 'Too many address lookup requests. Please wait a moment.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = AutocompleteRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Provide at least 4 address characters and a valid session token.' },
      { status: 400 }
    );
  }

  try {
    const response = await fetchWithTimeout('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': AUTOCOMPLETE_FIELD_MASK,
      },
      body: JSON.stringify({
        input: parsed.data.input,
        sessionToken: parsed.data.sessionToken,
        includedRegionCodes: ['ZA'],
        regionCode: 'ZA',
        languageCode: 'en',
      }),
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: 'Address autocomplete service is temporarily unavailable.' },
        { status: 502 }
      );
    }

    const data = (await response.json()) as GoogleAutocompleteResponse;
    const suggestions = (data.suggestions ?? [])
      .map((item) => {
        const pred = item.placePrediction;
        if (!pred?.placeId || !pred.text?.text) return null;
        return {
          placeId: pred.placeId,
          description: pred.text.text,
          mainText: pred.structuredFormat?.mainText?.text ?? pred.text.text,
          secondaryText: pred.structuredFormat?.secondaryText?.text ?? '',
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);

    return NextResponse.json(
      { configured: true, suggestions },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Address autocomplete request timed out or failed.' },
      { status: 502 }
    );
  }
}
