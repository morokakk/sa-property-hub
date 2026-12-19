import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createCommissionInvoice,
  bulkCreateCommissionInvoices,
  listCommissionInvoices,
  updateCommissionInvoiceStatus,
} from '../commissionInvoices';

const mockGetUser = vi.fn();
const mockRpc = vi.fn();
const mockFromCalls: Array<{ table: string; calls: Array<{ op: string; args: any[] }> }> = [];
let mockFromResult: { data: any; error: any } = { data: [], error: null };

function buildChain(table: string) {
  const record = { table, calls: [] as Array<{ op: string; args: any[] }> };
  mockFromCalls.push(record);
  const chain: any = {
    select: (...args: any[]) => {
      record.calls.push({ op: 'select', args });
      return chain;
    },
    eq: (...args: any[]) => {
      record.calls.push({ op: 'eq', args });
      return chain;
    },
    order: (...args: any[]) => {
      record.calls.push({ op: 'order', args });
      return chain;
    },
    limit: (...args: any[]) => {
      record.calls.push({ op: 'limit', args });
      return Promise.resolve(mockFromResult);
    },
  };
  return chain;
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: (...args: any[]) => mockGetUser(...args) },
    rpc: (...args: any[]) => mockRpc(...args),
    from: (table: string) => buildChain(table),
  })),
}));

const OWNER = { id: 'owner-1', email: 'owner@example.co.za' };
const MANAGER = { id: 'manager-1', email: 'agent@agency.co.za' };

const sampleInvoiceRow = {
  id: 'inv-uuid-1',
  mandate_id: 'mandate-1',
  owner_user_id: 'owner-1',
  property_id: 'prop-8957',
  actor_user_id: 'manager-1',
  kind: 'commission_invoice',
  category: 'commission_invoice',
  title: 'INV-202612-8957 — Commission Invoice (2026-12)',
  body: 'December commission',
  status: 'open',
  payload: {
    invoiceNumber: 'INV-202612-8957',
    billingMonth: '2026-12',
    propertyTitle: 'Sandton Suite',
    collectedRentZAR: 20000,
    commissionPercent: 8,
    vatApplicable: true,
    collectionModel: 'agency_trust',
    commissionExclVatZAR: 1600,
    vatAmountZAR: 240,
    totalCommissionInclVatZAR: 1840,
    netDisbursementToOwnerZAR: 18160,
    settlementDirection: 'deducted_from_trust',
    issuerSnapshot: {
      entityName: 'Apex Letting (Pty) Ltd',
      accountNumber: '62009988771',
    },
  },
  created_at: '2026-12-16T09:00:00Z',
};

describe('commissionInvoices Server Actions (Phase 3A)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFromCalls.length = 0;
    mockFromResult = { data: [], error: null };
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    mockGetUser.mockResolvedValue({ data: { user: MANAGER }, error: null });
  });

  it('rejects unauthenticated calls without touching Supabase RPCs', async () => {
    const res = await createCommissionInvoice({
      propertyId: 'prop-8957',
      billingMonth: '2026-12',
    });
    expect(res.success).toBe(false);
    expect(res.error).toContain('Authentication required');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('createCommissionInvoice validates YYYY-MM locally, calls RPC, and maps server-calculated metadata', async () => {
    const badMonth = await createCommissionInvoice({
      propertyId: 'prop-8957',
      billingMonth: '12/2026',
      accessToken: 'tok-mgr',
    });
    expect(badMonth.success).toBe(false);
    expect(badMonth.error).toContain('YYYY-MM');
    expect(mockRpc).not.toHaveBeenCalled();

    mockRpc.mockResolvedValueOnce({ data: sampleInvoiceRow, error: null });
    const ok = await createCommissionInvoice({
      propertyId: 'prop-8957',
      billingMonth: '2026-12',
      notes: 'December commission',
      accessToken: 'tok-mgr',
    });

    expect(ok.success).toBe(true);
    expect(ok.invoice?.metadata.invoiceNumber).toBe('INV-202612-8957');
    expect(ok.invoice?.metadata.totalCommissionInclVatZAR).toBe(1840);
    expect(ok.invoice?.metadata.netDisbursementToOwnerZAR).toBe(18160);
    expect(ok.invoice?.metadata.issuerSnapshot?.entityName).toBe('Apex Letting (Pty) Ltd');
    expect(mockRpc).toHaveBeenCalledWith('manager_create_commission_invoice', {
      p_property_id: 'prop-8957',
      p_billing_month: '2026-12',
      p_notes: 'December commission',
    });
  });

  it('createCommissionInvoice propagates duplicate month (23505) and ops_manager unauthorized (42501) errors cleanly', async () => {
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: '23505', message: 'Commission invoice already exists for 2026-12.' },
    });
    const dup = await createCommissionInvoice({
      propertyId: 'prop-8957',
      billingMonth: '2026-12',
      accessToken: 'tok-mgr',
    });
    expect(dup.success).toBe(false);
    expect(dup.error).toContain('already exists');

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: '42501', message: 'Unauthorized: active mandate with required access level not found.' },
    });
    const unauth = await createCommissionInvoice({
      propertyId: 'prop-8957',
      billingMonth: '2026-12',
      accessToken: 'tok-ops',
    });
    expect(unauth.success).toBe(false);
    expect(unauth.error).toContain('do not have permission');
  });

  it('listCommissionInvoices scopes cleanly by role (owner vs manager) and optional propertyId', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: OWNER }, error: null });
    mockFromResult = { data: [sampleInvoiceRow], error: null };

    const ownerRes = await listCommissionInvoices({
      role: 'owner',
      propertyId: 'prop-8957',
      accessToken: 'tok-owner',
    });
    expect(ownerRes.success).toBe(true);
    expect(ownerRes.invoices).toHaveLength(1);
    expect(mockFromCalls[0].calls).toContainEqual({ op: 'eq', args: ['kind', 'commission_invoice'] });
    expect(mockFromCalls[0].calls).toContainEqual({ op: 'eq', args: ['owner_user_id', 'owner-1'] });
    expect(mockFromCalls[0].calls).toContainEqual({ op: 'eq', args: ['property_id', 'prop-8957'] });
    expect(mockFromCalls[0].calls).toContainEqual({ op: 'limit', args: [250] });

    mockGetUser.mockResolvedValueOnce({ data: { user: MANAGER }, error: null });
    const mgrRes = await listCommissionInvoices({
      role: 'manager',
      accessToken: 'tok-mgr',
    });
    expect(mgrRes.success).toBe(true);
    expect(mockFromCalls[1].calls).toContainEqual({ op: 'eq', args: ['actor_user_id', 'manager-1'] });
    expect(mockFromCalls[1].calls).toContainEqual({ op: 'limit', args: [250] });
  });

  it('updateCommissionInvoiceStatus validates status locally and calls owner_update_commission_invoice_status', async () => {
    mockGetUser.mockResolvedValue({ data: { user: OWNER }, error: null });

    const bad = await updateCommissionInvoiceStatus({
      invoiceId: 'inv-uuid-1',
      status: 'open' as any,
      accessToken: 'tok-owner',
    });
    expect(bad.success).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();

    mockRpc.mockResolvedValueOnce({
      data: {
        ...sampleInvoiceRow,
        status: 'resolved',
        payload: {
          ...sampleInvoiceRow.payload,
          paymentReference: 'EFT-9912',
          settledAt: '2026-12-16T10:00:00Z',
        },
      },
      error: null,
    });

    const ok = await updateCommissionInvoiceStatus({
      invoiceId: 'inv-uuid-1',
      status: 'resolved',
      paymentReference: 'EFT-9912',
      accessToken: 'tok-owner',
    });
    expect(ok.success).toBe(true);
    expect(ok.invoice?.status).toBe('resolved');
    expect(ok.invoice?.metadata.paymentReference).toBe('EFT-9912');
    expect(ok.invoice?.metadata.settledAt).toBe('2026-12-16T10:00:00Z');
    expect(mockRpc).toHaveBeenCalledWith('owner_update_commission_invoice_status', {
      p_invoice_id: 'inv-uuid-1',
      p_new_status: 'resolved',
      p_payment_reference: 'EFT-9912',
    });
  });

  it('forwards p_mandate_id on single & bulk commission invoices for multi-owner shared propertyIds (P0-2)', async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ...sampleInvoiceRow, mandate_id: 'mandate-a', property_id: 'rental-1' },
      error: null,
    });
    const singleRes = await createCommissionInvoice({
      propertyId: 'rental-1',
      mandateId: 'mandate-a',
      billingMonth: '2026-12',
      accessToken: 'tok-mgr',
    });
    expect(singleRes.success).toBe(true);
    expect(mockRpc).toHaveBeenLastCalledWith('manager_create_commission_invoice', {
      p_property_id: 'rental-1',
      p_billing_month: '2026-12',
      p_notes: null,
      p_mandate_id: 'mandate-a',
    });

    mockRpc.mockImplementation(async (_name: string, args: { p_property_id: string; p_mandate_id?: string }) => ({
      data: {
        ...sampleInvoiceRow,
        id: `inv-${args.p_mandate_id}`,
        mandate_id: args.p_mandate_id,
        property_id: args.p_property_id,
      },
      error: null,
    }));

    const bulkRes = await bulkCreateCommissionInvoices({
      targets: [
        { propertyId: 'rental-1', mandateId: 'mandate-a' },
        { propertyId: 'rental-1', mandateId: 'mandate-b' },
        { propertyId: 'rental-1', mandateId: 'mandate-a' }, // duplicate mandate deduped
      ],
      billingMonth: '2026-12',
      accessToken: 'tok-mgr',
    });

    expect(bulkRes.success).toBe(true);
    expect(bulkRes.createdInvoices).toHaveLength(2);
    expect(bulkRes.createdInvoices.map((i) => i.mandateId)).toEqual(['mandate-a', 'mandate-b']);
    expect(mockRpc).toHaveBeenCalledWith('manager_create_commission_invoice', {
      p_property_id: 'rental-1',
      p_billing_month: '2026-12',
      p_notes: null,
      p_mandate_id: 'mandate-b',
    });
  });
});
