import type { ManagerEscalationCategory } from '@/types/mandates';

export interface OwnerEscalationEmailParams {
  ownerEntityName: string;
  propertyTitle: string;
  managerEmail: string;
  category: ManagerEscalationCategory | string;
  title: string;
  message: string;
  estimatedCostZAR?: number | null;
  dashboardUrl: string;
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatEscalationCategoryLabel(category: ManagerEscalationCategory | string): string {
  switch (category) {
    case 'maintenance_approval':
      return 'Maintenance Approval';
    case 'arrears_escalation':
      return 'Arrears Escalation';
    case 'lease_renewal':
      return 'Lease Renewal';
    case 'municipal_dispute':
      return 'Municipal Dispute';
    default:
      return 'General Notice';
  }
}

function formatZar(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  const [whole, cents] = rounded.toFixed(2).split('.');
  const spaced = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return cents === '00' ? `R ${spaced}` : `R ${spaced}.${cents}`;
}

/** Category colour tone (strict 4-tone palette: Rose = urgent, Amber = needs approval, Slate = neutral). */
function categoryTone(category: string): { bg: string; fg: string; border: string } {
  if (category === 'arrears_escalation' || category === 'municipal_dispute') {
    return { bg: '#fff1f2', fg: '#9f1239', border: '#fecdd3' };
  }
  if (category === 'maintenance_approval' || category === 'lease_renewal') {
    return { bg: '#fffbeb', fg: '#92400e', border: '#fde68a' };
  }
  return { bg: '#f1f5f9', fg: '#334155', border: '#e2e8f0' };
}

/** HTML-escaped owner escalation alert email. Contains no owner financials. */
export function generateOwnerEscalationEmailHtml(params: OwnerEscalationEmailParams): string {
  const tone = categoryTone(String(params.category));
  const owner = escapeHtml(params.ownerEntityName || 'Property Owner');
  const property = escapeHtml(params.propertyTitle || 'Rental Property');
  const manager = escapeHtml(params.managerEmail || 'your property manager');
  const categoryLabel = escapeHtml(formatEscalationCategoryLabel(params.category));
  const title = escapeHtml(params.title);
  const message = escapeHtml(params.message).replace(/\r?\n/g, '<br />');
  const url = escapeHtml(params.dashboardUrl);
  const costRow =
    typeof params.estimatedCostZAR === 'number' && params.estimatedCostZAR > 0
      ? `<tr><td style="padding:14px 16px;border-top:1px solid #e2e8f0;">
           <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Estimated Cost</span>
           <span style="display:block;margin-top:2px;font-size:14px;font-weight:700;color:#0f172a;">${escapeHtml(formatZar(params.estimatedCostZAR))}</span>
         </td></tr>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Property Manager Alert</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
        <tr><td style="background-color:#0f172a;padding:22px 28px;">
          <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#34d399;">MoreMela Property Hub</p>
          <h1 style="margin:8px 0 0 0;font-size:19px;line-height:1.3;font-weight:700;color:#ffffff;">Your property manager needs your attention</h1>
        </td></tr>
        <tr><td style="padding:26px 28px;">
          <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#334155;">
            Hi ${owner}, <strong style="color:#0f172a;">${manager}</strong> has flagged an item on <strong style="color:#0f172a;">${property}</strong>.
          </p>
          <span style="display:inline-block;margin:0 0 12px 0;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:700;background-color:${tone.bg};color:${tone.fg};border:1px solid ${tone.border};">${categoryLabel}</span>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin:0 0 22px 0;">
            <tr><td style="padding:14px 16px;">
              <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Subject</span>
              <span style="display:block;margin-top:2px;font-size:14px;font-weight:700;color:#0f172a;">${title}</span>
            </td></tr>
            <tr><td style="padding:14px 16px;border-top:1px solid #e2e8f0;">
              <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Message</span>
              <span style="display:block;margin-top:2px;font-size:14px;line-height:1.55;color:#0f172a;">${message}</span>
            </td></tr>
            ${costRow}
          </table>
          <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 18px 0;">
            <tr><td style="border-radius:8px;background-color:#059669;">
              <a href="${url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">Review in MoreMela</a>
            </td></tr>
          </table>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">Open <strong>Rentals</strong> to review the manager's activity feed and respond. You can reply to your manager directly at ${manager}.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
