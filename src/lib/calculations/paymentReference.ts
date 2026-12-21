/**
 * Canonical South African tenant EFT payment reference (`UNIT1-MOKOENA`).
 * Shared across WhatsApp statements, Email statements, modal views, and the public viewer.
 */
export function buildTenantEftReference(
  unitName?: string | null,
  tenantName?: string | null
): string {
  const cleanUnit = (unitName || '').replace(/\s+/g, '').toUpperCase() || 'UNIT';
  const tenantSurname =
    (tenantName || '').trim().split(/\s+/).filter(Boolean).slice(-1)[0]?.toUpperCase() ||
    'TENANT';
  return `${cleanUnit}-${tenantSurname}`;
}
