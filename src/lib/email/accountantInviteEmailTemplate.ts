export interface AccountantInviteEmailParams {
  ownerEntityName: string;
  firmLabel?: string | null;
  allowExports: boolean;
  expiresAt?: string | null;
  inviteUrl: string;
}

export interface AccountantQueryEmailParams {
  ownerEntityName: string;
  accountantEmail: string;
  firmLabel?: string | null;
  entityLabel?: string | null;
  taxYear?: string | null;
  title: string;
  body: string;
  settingsUrl: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a POPIA-minimized HTML invitation email for an external Accountant.
 * Intentionally omits all property addresses, tenant names, and financial figures.
 */
export function generateAccountantInviteEmailHtml(params: AccountantInviteEmailParams): string {
  const ownerEntity = escapeHtml(params.ownerEntityName || 'Property Owner');
  const firmRow = params.firmLabel?.trim()
    ? `<tr>
        <td style="padding:12px 16px;border-bottom:1px solid #e2e8f0;">
          <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Engagement Label</span>
          <span style="display:block;margin-top:2px;font-size:14px;font-weight:600;color:#0f172a;">${escapeHtml(params.firmLabel.trim())}</span>
        </td>
      </tr>`
    : '';
  const exportsLabel = params.allowExports
    ? 'Enabled (Excel, ITR12, GL Journal &amp; CSV only — no JSON backups)'
    : 'Disabled (View-only workbench)';
  const validityLabel = params.expiresAt ? escapeHtml(params.expiresAt) : 'Ongoing until revoked';
  const safeUrl = escapeHtml(params.inviteUrl);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Accountant Workbench Invitation</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:#0f172a;padding:24px 28px;">
              <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#34d399;">MoreMela Property Hub</p>
              <h1 style="margin:8px 0 0 0;font-size:20px;line-height:1.3;font-weight:700;color:#ffffff;">You've been invited as a Read-Only Accountant</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#334155;">
                <strong style="color:#0f172a;">${ownerEntity}</strong> has invited you to access their read-only financial books on the MoreMela Accountant Workbench.
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin:0 0 24px 0;">
                ${firmRow}
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid #e2e8f0;">
                    <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Access Level</span>
                    <span style="display:block;margin-top:2px;font-size:14px;font-weight:700;color:#0f172a;">Read-Only Financial Workbench &amp; Query Loop</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid #e2e8f0;">
                    <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Curated Tax &amp; GL Exports</span>
                    <span style="display:block;margin-top:2px;font-size:14px;font-weight:600;color:#0f172a;">${exportsLabel}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;">
                    <span style="display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">Engagement Validity</span>
                    <span style="display:block;margin-top:2px;font-size:14px;font-weight:600;color:#0f172a;">${validityLabel}</span>
                  </td>
                </tr>
              </table>

              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 20px 0;">
                <tr>
                  <td style="border-radius:8px;background-color:#059669;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                      Review &amp; Accept Engagement
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 12px 0;font-size:13px;line-height:1.5;color:#475569;">
                <strong>No existing account required:</strong> Create a free account or sign in with Google using this email address to accept.
              </p>

              <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;word-break:break-all;">
                Direct link:<br />
                <a href="${safeUrl}" style="color:#059669;text-decoration:underline;">${safeUrl}</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 28px;">
              <p style="margin:0;font-size:11px;line-height:1.5;color:#64748b;">
                In accordance with POPIA, financial schedules are only accessible after you sign in and accept this engagement. Private notes, unbought pipeline deals, tenant contact details, vetting scorecards, and API keys remain strictly redacted.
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

/**
 * Generates an HTML email notification to the Owner when an Accountant flags a query.
 */
export function generateAccountantQueryEmailHtml(params: AccountantQueryEmailParams): string {
  const ownerEntity = escapeHtml(params.ownerEntityName || 'Property Owner');
  const accountantLabel = escapeHtml(
    params.firmLabel?.trim()
      ? `${params.firmLabel.trim()} (${params.accountantEmail})`
      : params.accountantEmail
  );
  const title = escapeHtml(params.title);
  const body = escapeHtml(params.body).replace(/\r?\n/g, '<br />');
  const contextParts: string[] = [];
  if (params.entityLabel?.trim()) contextParts.push(escapeHtml(params.entityLabel.trim()));
  if (params.taxYear?.trim()) contextParts.push(escapeHtml(params.taxYear.trim()));
  const contextRow = contextParts.length > 0
    ? `<p style="margin:0 0 12px 0;font-size:12px;font-weight:600;color:#475569;">Context: ${contextParts.join(' &middot; ')}</p>`
    : '';
  const safeUrl = escapeHtml(params.settingsUrl);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>New Accountant Query</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:#0f172a;padding:24px 28px;">
              <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#34d399;">MoreMela Property Hub</p>
              <h1 style="margin:8px 0 0 0;font-size:20px;line-height:1.3;font-weight:700;color:#ffffff;">Accountant Query Raised</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
                Hello <strong style="color:#0f172a;">${ownerEntity}</strong>, <strong style="color:#0f172a;">${accountantLabel}</strong> has flagged a financial query for your review:
              </p>
              ${contextRow}
              <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;margin:0 0 20px 0;">
                <p style="margin:0 0 6px 0;font-size:14px;font-weight:700;color:#0f172a;">${title}</p>
                <p style="margin:0;font-size:13px;line-height:1.5;color:#334155;">${body}</p>
              </div>
              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="border-radius:8px;background-color:#059669;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                      Reply in App
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
