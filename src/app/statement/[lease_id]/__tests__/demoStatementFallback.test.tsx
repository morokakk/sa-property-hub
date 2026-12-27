import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import TenantStatementPage from '../page';

const mockRpc = vi.fn().mockResolvedValue({ data: null, error: null });

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    rpc: mockRpc,
  }),
}));

vi.mock('@/components/statements/TenantStatementViewer', () => ({
  default: ({ statementData, portalToken }: { statementData: any; portalToken: string }) => (
    <div data-testid="statement-viewer-stub">
      <span>{portalToken}</span>
      <span>{statementData?.lease?.unitName}</span>
      <span>{statementData?.property?.title}</span>
    </div>
  ),
}));

describe('TenantStatementPage demo fallback (P1-04)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  });

  it('renders /statement/lease-1 from INITIAL_RENTALS when get_public_tenant_statement returns null', async () => {
    const el = await TenantStatementPage({
      params: Promise.resolve({ lease_id: 'lease-1' }),
    });
    const html = renderToString(el);
    expect(mockRpc).toHaveBeenCalledWith('get_public_tenant_statement', { p_lease_id: 'lease-1' });
    expect(html).toContain('lease-1');
    expect(html).toContain('statement-viewer-stub');
  });

  it('renders /statement/lease-4a from INITIAL_RENTALS when get_public_tenant_statement returns null', async () => {
    const el = await TenantStatementPage({
      params: Promise.resolve({ lease_id: 'lease-4a' }),
    });
    const html = renderToString(el);
    expect(mockRpc).toHaveBeenCalledWith('get_public_tenant_statement', { p_lease_id: 'lease-4a' });
    expect(html).toContain('lease-4a');
    expect(html).toContain('statement-viewer-stub');
  });
});
