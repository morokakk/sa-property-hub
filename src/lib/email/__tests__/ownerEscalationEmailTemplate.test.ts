import { describe, it, expect } from 'vitest';
import {
  generateOwnerEscalationEmailHtml,
  formatEscalationCategoryLabel,
} from '../ownerEscalationEmailTemplate';

describe('generateOwnerEscalationEmailHtml', () => {
  const base = {
    ownerEntityName: 'L&M Property Investments',
    propertyTitle: 'Homp',
    managerEmail: 'agent@agency.co.za',
    category: 'maintenance_approval',
    title: 'Geyser quote',
    message: 'Quote received.\nPlease approve.',
    estimatedCostZAR: 6500,
    dashboardUrl: 'https://moremelaproperties.co.za/rentals',
  };

  it('renders category, subject, multi-line message, formatted ZAR cost, manager email, and CTA link', () => {
    const html = generateOwnerEscalationEmailHtml(base);

    expect(html).toContain('Maintenance Approval');
    expect(html).toContain('Geyser quote');
    expect(html).toContain('Quote received.<br />Please approve.');
    expect(html).toContain('R 6 500');
    expect(html).toContain('agent@agency.co.za');
    expect(html).toContain('Homp');
    expect(html).toContain('href="https://moremelaproperties.co.za/rentals"');
    expect(html).toContain('Review in MoreMela');
  });

  it('HTML-escapes every user-controlled field to prevent XSS', () => {
    const html = generateOwnerEscalationEmailHtml({
      ...base,
      ownerEntityName: '<img src=x onerror=alert(1)>',
      propertyTitle: 'Home "Sweet" <b>Home</b>',
      managerEmail: 'evil@x.co.za"><script>alert(1)</script>',
      title: '<script>alert("t")</script>',
      message: '<script>alert("m")</script>',
      dashboardUrl: 'https://x.co.za/"><script>1</script>',
    });

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;alert(&quot;t&quot;)&lt;/script&gt;');
    expect(html).toContain('Home &quot;Sweet&quot; &lt;b&gt;Home&lt;/b&gt;');
  });

  it('omits the cost row when no estimated cost is supplied and labels unknown categories as General Notice', () => {
    const html = generateOwnerEscalationEmailHtml({
      ...base,
      category: 'something_new',
      estimatedCostZAR: undefined,
    });
    expect(html).not.toContain('Estimated Cost');
    expect(html).toContain('General Notice');
    expect(formatEscalationCategoryLabel('lease_renewal')).toBe('Lease Renewal');
    expect(formatEscalationCategoryLabel('arrears_escalation')).toBe('Arrears Escalation');
    expect(formatEscalationCategoryLabel('municipal_dispute')).toBe('Municipal Dispute');
  });

  it('never includes owner financial wording (bond, equity, market value, tax)', () => {
    const html = generateOwnerEscalationEmailHtml(base).toLowerCase();
    for (const term of ['bond balance', 'equity', 'market value', 'purchase price', 'sars']) {
      expect(html).not.toContain(term);
    }
  });
});
