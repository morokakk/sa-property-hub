import type { MandateAccessLevel, MandateCollectionModel } from '@/types/mandates';

export interface MandateInviteEmailParams {
  ownerEntityName: string;
  propertyTitle: string;
  propertyCity: string;
  accessLevel: MandateAccessLevel;
  collectionModel: MandateCollectionModel;
  expiresAt: string;
  inviteUrl: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRoleLabel(accessLevel: MandateAccessLevel): string {
  return accessLevel === 'full_agent' ? 'Full Managing Agent' : 'Operations Manager';
}

function formatCollectionLabel(collectionModel: MandateCollectionModel): string {
  return collectionModel === 'agency_trust'
    ? 'Agency Trust Account'
    : 'Owner Direct (Tenant pays Owner)';
}

/**
 * Generates a POPIA-minimized HTML invitation email for a delegated property manager.
 * Intentionally omits street address, tenant names, and owner financial figures.
 */
export interface BulkMandateInvitePropertyItem {
  title: string;
  city: string;
  inviteUrl: string;
}

export interface BulkMandateInviteEmailParams {
  ownerEntityName: string;
  properties: BulkMandateInvitePropertyItem[];
  accessLevel: MandateAccessLevel;
  collectionModel: MandateCollectionModel;
  expiresAt: string;
  primaryUrl: string;
}

/**
 * Generates a consolidated, POPIA-minimized HTML invitation email listing multiple
 * newly delegated properties in a single message (instead of N separate emails).
 * Omits street addresses, tenant names, and owner financial figures.
 */
export function generateBulkMandateInviteEmailHtml(params: BulkMandateInviteEmailParams): string {
  const ownerEntity = escapeHtml(params.ownerEntityName || 'Property Owner');
  const roleLabel = escapeHtml(formatRoleLabel(params.accessLevel));
  const collectionLabel = escapeHtml(formatCollectionLabel(params.collectionModel));
  const expiresAt = escapeHtml(params.expiresAt);
  const safePrimaryUrl = escapeHtml(params.primaryUrl);
  const count = params.properties.length;

  const propertyRows = params.properties
    .map((p) => {
      const title = escapeHtml(p.title || 'Rental Property');
      const city = escapeHtml(p.city || 'South Africa');
      const url = escapeHtml(p.inviteUrl);
      return `<tr>
        <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;">
          <strong>${title}</strong>
          <span style="color:#64748b;font-weight:400;"> &middot; ${city}</span>
        </td>
        <td align="right" style="padding:10px 14px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">
          <a href="${url}" target="_blank" rel="noopener noreferrer" style="font-size:12px;font-weight:700;color:#059669;text-decoration:none;">Review &rarr;</a>
        </td>
      </tr>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Property Management Mandate Invitations</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:#0f172a;padding:24px 28px;">
              <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#34d399;">MoreMela Property Hub</p>
              <h1 style="margin:8px 0 0 0;font-size:20px;line-height:1.3;font-weight:700;color:#ffffff;">You've been invited to manage ${count} ${count === 1 ? 'property' : 'properties'}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#334155;">
                <strong style="color:#0f172a;">${ownerEntity}</strong> has invited you to manage the following ${count} ${count === 1 ? 'property' : 'properties'} on MoreMela Property Hub:
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#ffffff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;margin:0 0 20px 0;">
                ${propertyRows}
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin:0 0 24px 0;">
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid #e2e8f0;">
                    <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Access Role</span>
                    <span style="display:block;margin-top:2px;font-size:14px;font-weight:700;color:#0f172a;">${roleLabel}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid #e2e8f0;">
                    <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Rent Collection Model</span>
                    <span style="display:block;margin-top:2px;font-size:14px;font-weight:600;color:#0f172a;">${collectionLabel}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;">
                    <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Mandate Valid Until</span>
                    <span style="display:block;margin-top:2px;font-size:14px;font-weight:600;color:#0f172a;">${expiresAt}</span>
                  </td>
                </tr>
              </table>

              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 20px 0;">
                <tr>
                  <td style="border-radius:8px;background-color:#059669;">
                    <a href="${safePrimaryUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                      Review &amp; Accept Mandates
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0;font-size:13px;line-height:1.5;color:#475569;">
                <strong>No existing account required:</strong> Create a free account or sign in with Google using this email address to accept each mandate.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 28px;">
              <p style="margin:0;font-size:11px;line-height:1.5;color:#64748b;">
                In accordance with POPIA, full property addresses, tenant records, and operational details are only shared after you sign in and accept each mandate. If you were not expecting this invitation, you may safely ignore this email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function generateMandateInviteEmailHtml(params: MandateInviteEmailParams): string {
  const ownerEntity = escapeHtml(params.ownerEntityName || 'Property Owner');
  const propertyTitle = escapeHtml(params.propertyTitle || 'Rental Property');
  const propertyCity = escapeHtml(params.propertyCity || 'South Africa');
  const roleLabel = escapeHtml(formatRoleLabel(params.accessLevel));
  const collectionLabel = escapeHtml(formatCollectionLabel(params.collectionModel));
  const expiresAt = escapeHtml(params.expiresAt);
  const safeUrl = escapeHtml(params.inviteUrl);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Property Management Mandate Invitation</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:#0f172a;padding:24px 28px;">
              <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#34d399;">MoreMela Property Hub</p>
              <h1 style="margin:8px 0 0 0;font-size:20px;line-height:1.3;font-weight:700;color:#ffffff;">You've been invited to manage a property</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#334155;">
                <strong style="color:#0f172a;">${ownerEntity}</strong> has invited you to manage <strong style="color:#0f172a;">${propertyTitle}</strong> (${propertyCity}) on MoreMela Property Hub.
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin:0 0 24px 0;">
                <tr>
                  <td style="padding:14px 16px;border-bottom:1px solid #e2e8f0;">
                    <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Access Role</span>
                    <span style="display:block;margin-top:2px;font-size:14px;font-weight:700;color:#0f172a;">${roleLabel}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 16px;border-bottom:1px solid #e2e8f0;">
                    <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Rent Collection Model</span>
                    <span style="display:block;margin-top:2px;font-size:14px;font-weight:600;color:#0f172a;">${collectionLabel}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 16px;">
                    <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Mandate Valid Until</span>
                    <span style="display:block;margin-top:2px;font-size:14px;font-weight:600;color:#0f172a;">${expiresAt}</span>
                  </td>
                </tr>
              </table>

              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 20px 0;">
                <tr>
                  <td style="border-radius:8px;background-color:#059669;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                      Review &amp; Accept Mandate
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 12px 0;font-size:13px;line-height:1.5;color:#475569;">
                <strong>No existing account required:</strong> You can create a free account or sign in with Google directly on the invitation page using this email address.
              </p>

              <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;word-break:break-all;">
                If the button does not work, copy and paste this link into your browser:<br />
                <a href="${safeUrl}" style="color:#059669;text-decoration:underline;">${safeUrl}</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 28px;">
              <p style="margin:0;font-size:11px;line-height:1.5;color:#64748b;">
                In accordance with POPIA, full property address, tenant records, and operational details are only shared after you sign in and accept this mandate. If you were not expecting this invitation, you may safely ignore this email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
