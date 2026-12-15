import type { Metadata } from 'next';
import { createClient } from '@supabase/supabase-js';
import type { PublicMandateInvitePreview } from '@/types/mandates';
import MandateInviteClient from '@/components/mandates/MandateInviteClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Property Management Mandate Invitation | MoreMela Property Hub',
  description: 'Review and accept a property management mandate on MoreMela Property Hub.',
  robots: {
    index: false,
    follow: false,
  },
};

async function fetchInvitePreview(token: string): Promise<PublicMandateInvitePreview | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey || !token || token.trim().length < 16) {
    return null;
  }

  try {
    const supabase = createClient(supabaseUrl, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data, error } = await supabase.rpc('get_public_mandate_invite_preview', {
      p_token: token.trim(),
    });

    if (error || !data || typeof data !== 'object') {
      return null;
    }

    return data as unknown as PublicMandateInvitePreview;
  } catch {
    return null;
  }
}

export default async function MandateInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const preview = await fetchInvitePreview(token);

  return <MandateInviteClient token={token} preview={preview} />;
}
