import { NextResponse } from 'next/server';
import { getGoogleMapsApiKey } from '@/lib/maps/mapsServer';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    { configured: Boolean(getGoogleMapsApiKey()) },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
