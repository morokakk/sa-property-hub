import type { Metadata } from 'next';
import { createClient } from '@supabase/supabase-js';
import type { PublicAccountantInvitePreview } from '@/types/accountant';
import AccountantInviteClient from '@/components/accountant/AccountantInviteClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Accountant Workbench Invitation | Moremela Property Hub',
    description:
      'Review and accept read-only Accountant Workbench access on Moremela Property Hub.',
    robots: {
      index: false,
      follow: false,
    },
  };
}

async function fetchAccountantInvitePreview(
  token: string
): Promise<PublicAccountantInvitePreview | null> {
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

    const { data, error } = await supabase.rpc('get_public_accountant_invite_preview', {
      p_token: token.trim(),
    });

    if (error || !data || typeof data !== 'object') {
      return null;
    }

    return data as unknown as PublicAccountantInvitePreview;
  } catch {
    return null;
  }
}

export default async function AccountantInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const preview = await fetchAccountantInvitePreview(token);

  return <AccountantInviteClient token={token} preview={preview} />;
}
