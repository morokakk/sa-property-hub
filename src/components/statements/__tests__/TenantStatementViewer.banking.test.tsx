import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import TenantStatementViewer from '../TenantStatementViewer';
import { PublicTenantStatementPayload } from '@/types/tenantStatement';

describe('TenantStatementViewer EFT Banking Details Component Rendering', () => {
  const basePayload: PublicTenantStatementPayload = {
    lease: {
      id: 'lease-test-1',
      unitName: 'Unit 4B',
      tenantName: 'Thabo Mokoena',
      leaseStartDate: '2026-01-01',
      leaseEndDate: '2026-12-31',
      monthlyRentZAR: 15000,
      depositHeldZAR: 30000,
    },
    property: {
      id: 'prop-test-1',
      title: 'Sandhurst Executive Suite',
      address: '100 Rivonia Road',
      city: 'Johannesburg',
    },
    landlord: {
      entity_name: 'Apex Properties Ltd',
      contact_number: '+27 11 000 0000',
      email: 'accounts@apex.co.za',
    },
    utility_statements: [],
  };

  it('renders structured EFT banking details card and copy button when account_number is present', () => {
    const payloadWithBank: PublicTenantStatementPayload = {
      ...basePayload,
      landlord: {
        ...basePayload.landlord,
        bank_name: 'First National Bank (FNB)',
        account_holder: 'Apex Properties Ltd',
        account_number: '62891044321',
        account_type: 'Cheque / Current',
        branch_code: '250655',
        swift_code: 'FIRNZAJJ',
        remittance_instructions: 'Strictly EFT payments with tenant reference.',
      },
    };

    const html = renderToString(<TenantStatementViewer statementData={payloadWithBank} />);

    expect(html).toContain('Electronic Funds Transfer (EFT) Banking Details');
    expect(html).toContain('data-testid="statement-banking-details"');
    expect(html).toContain('data-testid="copy-bank-account-btn"');
    expect(html).toContain('print-hidden-element');
    expect(html).toContain('First National Bank (FNB)');
    expect(html).toContain('Apex Properties Ltd');
    expect(html).toContain('62891044321');
    expect(html).toContain('250655');
    expect(html).toContain('Cheque / Current');
    expect(html).toContain('FIRNZAJJ');
    expect(html).toContain('Strictly EFT payments with tenant reference.');
  });

  it('gracefully omits banking details card and copy button when account_number is omitted', () => {
    const payloadWithoutBank: PublicTenantStatementPayload = {
      ...basePayload,
      landlord: {
        ...basePayload.landlord,
        account_number: undefined,
      },
    };

    const html = renderToString(<TenantStatementViewer statementData={payloadWithoutBank} />);

    expect(html).toContain('Remittance');
    expect(html).not.toContain('data-testid="statement-banking-details"');
    expect(html).not.toContain('data-testid="copy-bank-account-btn"');
    expect(html).toContain('Payment Due Date:');
    expect(html).toContain('Payment Reference:');
    expect(html).toContain('accounts@apex.co.za');
  });

  describe('Statement issuer resolution (agency_trust vs owner_direct)', () => {
    const ownerBank = {
      bank_name: 'Owner Bank',
      account_holder: 'Apex Properties Ltd',
      account_number: 'OWNERACC123',
      branch_code: '111111',
    };

    const agencyIssuer = {
      mode: 'agency_trust' as const,
      issuerName: 'Prime Agency Trust',
      issuerEmail: 'trust@primeagency.co.za',
      issuerPhone: '+27 11 555 0000',
      issuerBankDetails: {
        bankName: 'Agency Bank',
        accountHolder: 'Prime Agency Trust Account',
        accountNumber: 'AGENCYACC456',
        branchCode: '222222',
      },
      onBehalfOfOwnerName: 'Apex Properties Ltd',
    };

    it('shows the agency trust badge and the agency EFT details (never the owner\'s) when mode is agency_trust', () => {
      const html = renderToString(
        <TenantStatementViewer
          statementData={{
            ...basePayload,
            landlord: { ...basePayload.landlord, ...ownerBank },
            statementIssuer: agencyIssuer,
          }}
        />
      );

      expect(html).toContain('data-testid="statement-agency-trust-badge"');
      expect(html).toContain('Managed by Prime Agency Trust');
      expect(html).toContain('on behalf of Apex Properties Ltd');
      expect(html).toContain('(Agency Trust Collection)');
      expect(html).toContain('Agency Trust Electronic Funds Transfer (EFT) Details');
      expect(html).toContain('AGENCYACC456');
      expect(html).toContain('Agency Bank');
      expect(html).toContain('trust@primeagency.co.za');
      expect(html).not.toContain('OWNERACC123');
      expect(html).not.toContain('Owner Bank');
    });

    it('renders the exact owner layout with no badge when mode is owner_direct or statementIssuer is omitted', () => {
      const ownerPayload: PublicTenantStatementPayload = {
        ...basePayload,
        landlord: { ...basePayload.landlord, ...ownerBank },
      };

      const omitted = renderToString(<TenantStatementViewer statementData={ownerPayload} />);
      const direct = renderToString(
        <TenantStatementViewer
          statementData={{
            ...ownerPayload,
            statementIssuer: { mode: 'owner_direct', issuerName: 'Apex Properties Ltd' },
          }}
        />
      );

      for (const html of [omitted, direct]) {
        expect(html).not.toContain('data-testid="statement-agency-trust-badge"');
        expect(html).not.toContain('Agency Trust Collection');
        expect(html).toContain('Electronic Funds Transfer (EFT) Banking Details');
        expect(html).toContain('OWNERACC123');
      }
    });
  });
});
