import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ImportAuthGateModal from '@/components/common/ImportAuthGateModal';
import LocalBackupNudgeBanner, {
  LOCAL_BACKUP_NUDGE_SESSION_KEY,
  hasSeenLocalBackupNudge,
  tryShowLocalBackupNudge,
} from '@/components/common/LocalBackupNudgeBanner';

const ROOT = path.resolve(__dirname, '../../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Soft-Gate POC Auth Rules — Imports, JSON Restore, Local Backup Nudge & Settings', () => {
  describe('1. ImportAuthGateModal rendering & returnTo sanitization', () => {
    it('returns empty markup when closed', () => {
      const html = renderToStaticMarkup(
        <ImportAuthGateModal isOpen={false} onClose={() => {}} returnTo="/rentals" />
      );
      expect(html).toBe('');
    });

    it('renders exact bulk-import copy and sanitized returnTo link when open', () => {
      const html = renderToStaticMarkup(
        <ImportAuthGateModal
          isOpen={true}
          onClose={() => {}}
          returnTo="/flips"
          mode="spreadsheet"
        />
      );
      expect(html).toContain('data-testid="import-auth-gate-modal"');
      expect(html).toContain(
        'Sign in for free to bulk-import your portfolio and back it up safely beyond this browser.'
      );
      expect(html).toContain('href="/settings?returnTo=%2Fflips&amp;action=import_portfolio"');
      expect(html).toContain('download Excel templates');
      expect(html).toContain('Sign In / Create Free Account');
    });

    it('blocks open-redirect returnTo values via sanitizeInternalReturnTo', () => {
      const html = renderToStaticMarkup(
        <ImportAuthGateModal
          isOpen={true}
          onClose={() => {}}
          returnTo="https://evil.example/phish"
          mode="json_restore"
        />
      );
      expect(html).toContain('Sign In to Restore Portfolio Backup');
      expect(html).toContain('href="/settings?returnTo=%2Fdashboard&amp;action=import_portfolio"');
      expect(html).not.toContain('evil.example');
    });
  });

  describe('2. Excel/CSV & JSON Restore gates leave PDF uploads & templates 100% ungated', () => {
    it('ImportDropdown gates Upload Spreadsheet before fileInputRef.click(), leaves Download Template and Upload PDF Statement(s) ungated', () => {
      const src = readRepoFile('src/components/common/ImportDropdown.tsx');
      expect(src).toMatch(
        /const handleTriggerUpload = \(\) => \{[\s\S]*?if \(!isAuthenticated\) \{[\s\S]*?setShowAuthGateModal\(true\);[\s\S]*?return;[\s\S]*?\}[\s\S]*?fileInputRef\.current\.click\(\)/
      );
      expect(src).not.toMatch(/handleDownloadTemplate[\s\S]{0,160}setShowAuthGateModal/);
      expect(src).not.toMatch(/handleTriggerPdfUpload[\s\S]{0,160}setShowAuthGateModal/);
    });

    it('rentals/page.tsx gates Excel/CSV upload before excelInputRef.click() and leaves Smart Document Import PDF button ungated', () => {
      const src = readRepoFile('src/app/rentals/page.tsx');
      expect(src).toMatch(
        /onTriggerImport=\{\(\) => \{[\s\S]*?if \(!isAuthenticated\) \{[\s\S]*?setShowImportAuthGate\(true\);[\s\S]*?return;[\s\S]*?\}[\s\S]*?excelInputRef\.current\?\.click\(\);/
      );
      expect(src).toMatch(
        /id="rentals-import"[\s\S]{0,160}onClick=\{\(\) => fileInputRef\.current\?\.click\(\)\}/
      );
      expect(src).toContain('<ImportAuthGateModal');
    });

    it('flips/page.tsx leaves ImportDropdown PDF handler ungated and analyzer/page.tsx leaves Batch Deal Scout ungated', () => {
      const flipsSrc = readRepoFile('src/app/flips/page.tsx');
      expect(flipsSrc).toContain("onPdfSelected={() => modals.openModal('addFlip')}");

      const analyzerSrc = readRepoFile('src/app/analyzer/page.tsx');
      expect(analyzerSrc).not.toContain('ImportAuthGateModal');
      expect(analyzerSrc).toContain('<BatchDealScoutModal');
    });

    it('TopHeader and Sidebar intercept JSON Restore clicks before opening the hidden file input', () => {
      const topHeaderSrc = readRepoFile('src/components/navigation/TopHeader.tsx');
      expect(topHeaderSrc).toMatch(
        /const handleTriggerJsonImport = \(\) => \{[\s\S]*?if \(!isAuthenticated\) \{[\s\S]*?setShowJsonImportGate\(true\);[\s\S]*?return;[\s\S]*?\}[\s\S]*?fileInputRef\.current\.click\(\)/
      );
      expect(topHeaderSrc).toContain('data-testid="top-header-import-json-btn"');
      expect(topHeaderSrc).toContain('data-testid="top-header-import-json-tablet-btn"');

      const sidebarSrc = readRepoFile('src/components/navigation/Sidebar.tsx');
      expect(sidebarSrc).toMatch(
        /const handleTriggerJsonImport = \(\) => \{[\s\S]*?if \(!isAuthenticated\) \{[\s\S]*?setIsMobileDrawerOpen\(false\);[\s\S]*?setShowJsonImportGate\(true\);[\s\S]*?return;[\s\S]*?\}[\s\S]*?fileInputRef\.current\.click\(\)/
      );
      expect(sidebarSrc).toContain('data-testid="sidebar-restore-json-btn"');
    });
  });

  describe('3. LocalBackupNudgeBanner & once-per-session sessionStorage helper', () => {
    const originalWindow = (globalThis as any).window;

    beforeEach(() => {
      const store = new Map<string, string>();
      (globalThis as any).window = {
        sessionStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => {
            store.set(k, v);
          },
          removeItem: (k: string) => {
            store.delete(k);
          },
        },
      };
    });

    afterEach(() => {
      (globalThis as any).window = originalWindow;
    });

    it('fires once per session for signed-out users and skips when authenticated', () => {
      expect(hasSeenLocalBackupNudge()).toBe(false);
      expect(tryShowLocalBackupNudge(true)).toBe(false);
      expect(hasSeenLocalBackupNudge()).toBe(false);

      expect(tryShowLocalBackupNudge(false)).toBe(true);
      expect(window.sessionStorage.getItem(LOCAL_BACKUP_NUDGE_SESSION_KEY)).toBe('1');
      expect(tryShowLocalBackupNudge(false)).toBe(false);
    });

    it('renders exact copy, sanitized Sign In link, and dismiss button when visible', () => {
      const hiddenHtml = renderToStaticMarkup(
        <LocalBackupNudgeBanner isVisible={false} returnTo="/rentals" onDismiss={() => {}} />
      );
      expect(hiddenHtml).toBe('');

      const html = renderToStaticMarkup(
        <LocalBackupNudgeBanner isVisible={true} returnTo="/rentals" onDismiss={() => {}} />
      );
      expect(html).toContain('data-testid="local-backup-nudge-banner"');
      expect(html).toContain(
        'Saved locally in this browser. Sign in for free to back up your property to the cloud and enable live tenant links.'
      );
      expect(html).toContain('href="/settings?returnTo=%2Frentals&amp;action=signin"');
      expect(html).toContain('data-testid="local-backup-nudge-dismiss-btn"');
    });

    it('mounts LocalBackupNudgeBanner across /rentals, /flips, and /developments for non-demo new saves', () => {
      for (const rel of [
        'src/app/rentals/page.tsx',
        'src/app/flips/page.tsx',
        'src/app/developments/page.tsx',
      ]) {
        const src = readRepoFile(rel);
        expect(src).toContain('<LocalBackupNudgeBanner');
        expect(src).toContain('tryShowLocalBackupNudge(isAuthenticated)');
      }
    });
  });

  describe('4. Settings import_portfolio banner & OAuth returnTo preservation', () => {
    it('expands auth card, shows contextual banner, auto-redirects safely, and preserves query params on Google OAuth', () => {
      const src = readRepoFile('src/app/settings/page.tsx');
      expect(src).toContain("actionParam === 'import_portfolio'");
      expect(src).toContain('data-testid="import-portfolio-guidance-banner"');
      expect(src).toContain("actionParam === 'signin' && Boolean(returnToParam)");
      expect(src).toContain('sanitizeInternalReturnTo(returnToParam, fallback)');
      expect(src).toContain("params.set('action', actionParam);");
      expect(src).toContain("params.set('returnTo', returnToParam);");
      expect(src).toContain('redirectTo: `${siteOrigin}/settings${searchSuffix}`');
    });
  });
});
