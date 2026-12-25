import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ConfirmActionModal from '@/components/common/ConfirmActionModal';

const ROOT = process.cwd();

function collectSourceFiles(dirRel: string): string[] {
  const fullDir = resolve(ROOT, dirRel);
  const results: string[] = [];
  for (const entry of readdirSync(fullDir)) {
    if (entry === '__tests__') continue;
    const fullPath = join(fullDir, entry);
    const st = statSync(fullPath);
    if (st.isDirectory()) {
      results.push(...collectSourceFiles(join(dirRel, entry)));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      results.push(join(dirRel, entry));
    }
  }
  return results;
}

function readSrc(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), 'utf8');
}

describe('P2 Polish Pass — Native alert() / confirm() Elimination', () => {
  it('contains zero native alert() or confirm() calls in /rentals, rental components, TopHeader, and Sidebar', () => {
    const files = [
      ...collectSourceFiles('src/app/rentals'),
      ...collectSourceFiles('src/components/rentals'),
      'src/components/navigation/TopHeader.tsx',
      'src/components/navigation/Sidebar.tsx',
    ];

    const violations: string[] = [];
    for (const rel of files) {
      const lines = readSrc(rel).split(/\r?\n/);
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
        if (/\b(window\.)?(alert|confirm)\(/.test(line)) {
          violations.push(`${rel}:${idx + 1}: ${trimmed}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it('mounts ConfirmActionModal in all 10 confirm-migrated files and inline role="alert" in all 4 alert-migrated files', () => {
    const confirmFiles = [
      'src/app/rentals/page.tsx',
      'src/components/rentals/RentalCard.tsx',
      'src/components/rentals/RentalSoldCard.tsx',
      'src/components/rentals/RentalPaymentsTab.tsx',
      'src/components/rentals/modals/MaintenanceModal.tsx',
      'src/components/rentals/modals/TenantNoticeModal.tsx',
      'src/components/rentals/MeterReadingsModal.tsx',
      'src/components/rentals/MunicipalDirectoryModal.tsx',
      'src/components/rentals/PropertyMeterRegistryModal.tsx',
      'src/components/rentals/TenantStatement.tsx',
    ];

    for (const rel of confirmFiles) {
      expect(readSrc(rel), `${rel} should mount <ConfirmActionModal`).toContain('<ConfirmActionModal');
    }

    expect(readSrc('src/components/rentals/modals/PaymentModal.tsx')).toContain('setAllocationError(');
    expect(readSrc('src/components/rentals/DisputeLetterModal.tsx')).toContain('setPdfError(');
    expect(readSrc('src/components/rentals/DisputeLetterModal.tsx')).toContain('role="alert"');
    expect(readSrc('src/components/navigation/TopHeader.tsx')).toContain("role={notification.isError ? 'alert' : 'status'}");
    expect(readSrc('src/components/navigation/Sidebar.tsx')).toContain("role={drawerNotice.isError ? 'alert' : 'status'}");
  });

  it('isolates nested Escape handling in capture phase with stopImmediatePropagation inside ConfirmActionModal', () => {
    const src = readSrc('src/components/common/ConfirmActionModal.tsx');
    expect(src).toContain("window.addEventListener('keydown', handleKeyDown, true)");
    expect(src).toContain("window.removeEventListener('keydown', handleKeyDown, true)");
    expect(src).toContain('e.stopImmediatePropagation()');
  });

  it('renders ConfirmActionModal with default z-[70], dialog ARIA attrs, tone styling, and custom zIndexClass override', () => {
    const dangerHtml = renderToStaticMarkup(
      <ConfirmActionModal
        isOpen={true}
        title="Delete Meter Reading"
        message="Remove this reading?"
        confirmLabel="Delete Reading"
        tone="danger"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(dangerHtml).toContain('z-[70]');
    expect(dangerHtml).toContain('role="dialog"');
    expect(dangerHtml).toContain('aria-modal="true"');
    expect(dangerHtml).toContain('bg-rose-600');
    expect(dangerHtml).toContain('Delete Reading');

    const primaryHtml = renderToStaticMarkup(
      <ConfirmActionModal
        isOpen={true}
        title="Cancel Tenant Notice"
        message="Return to Occupied?"
        confirmLabel="Cancel Notice"
        tone="primary"
        zIndexClass="z-[80]"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(primaryHtml).toContain('z-[80]');
    expect(primaryHtml).toContain('bg-emerald-600');
    expect(primaryHtml).toContain('Cancel Notice');
  });
});
