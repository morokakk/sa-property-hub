import { describe, it, expect } from 'vitest';
import { generateMandateInviteEmailHtml } from '../mandateInviteEmailTemplate';

describe('generateMandateInviteEmailHtml', () => {
  it('renders role, collection model, CTA, and escapes HTML/XSS safely', () => {
    const html = generateMandateInviteEmailHtml({
      ownerEntityName: 'MoreMela <script>alert(1)</script> Holdings',
      propertyTitle: 'Sandhurst "Executive" Suite & Loft',
      propertyCity: 'Sandton',
      accessLevel: 'ops_manager',
      collectionModel: 'owner_direct',
      expiresAt: '2027-12-31',
      inviteUrl: 'https://moremelaproperties.co.za/invite/abc1234567890def',
    });

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Sandhurst &quot;Executive&quot; Suite &amp; Loft');
    expect(html).toContain('Sandton');
    expect(html).toContain('Operations Manager');
    expect(html).toContain('Owner Direct (Tenant pays Owner)');
    expect(html).toContain('Review &amp; Accept Mandate');
    expect(html).toContain('https://moremelaproperties.co.za/invite/abc1234567890def');
    expect(html).toContain('No existing account required');
  });

  it('renders Full Managing Agent and Agency Trust Account labels cleanly', () => {
    const html = generateMandateInviteEmailHtml({
      ownerEntityName: 'KZN Coastal Trust',
      propertyTitle: 'Umhlanga Ridge Vista',
      propertyCity: 'Umhlanga',
      accessLevel: 'full_agent',
      collectionModel: 'agency_trust',
      expiresAt: '2027-06-30',
      inviteUrl: 'https://moremelaproperties.co.za/invite/xyz9876543210fed',
    });

    expect(html).toContain('Full Managing Agent');
    expect(html).toContain('Agency Trust Account');
    expect(html).toContain('2027-06-30');
    expect(html).toContain('POPIA');
  });
});
