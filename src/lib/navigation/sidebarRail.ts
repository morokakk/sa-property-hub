/**
 * Pure helpers for the click-to-toggle collapsible desktop sidebar rail.
 * Keeps persistence, keyboard shortcut guards, and tooltip formatting free of side effects.
 */

export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'sa_prop_hub_sidebar_collapsed';
export const SIDEBAR_WIDTH_EXPANDED = '256px';
export const SIDEBAR_WIDTH_COLLAPSED = '72px';
export const DESKTOP_SIDEBAR_MIN_WIDTH = 768;

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Reads the persisted collapsed state safely; returns `false` (expanded) on SSR or error.
 */
export function readSidebarCollapsedPref(
  storage?: Pick<Storage, 'getItem'> | null
): boolean {
  if (!storage || typeof storage.getItem !== 'function') return false;
  try {
    const raw = storage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY);
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

/**
 * Persists the user's explicit desktop rail preference safely.
 */
export function writeSidebarCollapsedPref(
  collapsed: boolean,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

/**
 * Returns `true` when keyboard focus sits inside an input, textarea, select, or contentEditable element.
 */
export function isEditableKeyboardTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  if (typeof el.tagName === 'string' && EDITABLE_TAGS.has(el.tagName.toUpperCase())) {
    return true;
  }
  if (el.isContentEditable === true) return true;
  if (typeof el.getAttribute === 'function' && el.getAttribute('contenteditable') === 'true') {
    return true;
  }
  if (typeof el.closest === 'function' && el.closest('[contenteditable="true"]')) {
    return true;
  }
  return false;
}

export interface SidebarShortcutEventLike {
  key?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: EventTarget | null;
}

/**
 * Evaluates whether a keydown event should toggle the desktop sidebar rail (`Ctrl+B` / `Cmd+B`).
 */
export function shouldToggleSidebarShortcut(
  event: SidebarShortcutEventLike,
  viewportWidth = 1280
): boolean {
  if (viewportWidth < DESKTOP_SIDEBAR_MIN_WIDTH) return false;
  if (!(event.ctrlKey || event.metaKey)) return false;
  if (event.altKey || event.shiftKey) return false;
  if ((event.key || '').toLowerCase() !== 'b') return false;
  return !isEditableKeyboardTarget(event.target);
}

/**
 * Formats the floating tooltip / aria-label for a collapsed rail item, including optional counts.
 */
export function formatSidebarTooltipLabel(name: string, badge?: string | null): string {
  return badge ? `${name} (${badge})` : name;
}

/**
 * Caps compact rail corner badges at `99+`.
 */
export function formatCompactRailCount(count: number): string {
  const safe = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  return safe > 99 ? '99+' : String(safe);
}
