'use client';

import React, { useState, useEffect } from 'react';
import { CloudDriveVault } from '@/types';
import { sanitizeSafeHttpUrl } from '@/lib/utils/urlSanitizer';
import {
  ExternalLink,
  FileSpreadsheet,
  FileCheck,
  Receipt,
  ScrollText,
  Plus,
  Pencil,
  Trash2,
  Cloud,
  Folder,
  Globe,
  Link2,
  Package,
} from 'lucide-react';

export type CloudProviderType = 'onedrive' | 'sharepoint' | 'gdrive' | 'dropbox' | 'box' | 'icloud' | 'web';

export interface CloudProviderInfo {
  type: CloudProviderType;
  name: string;
  shortLabel: string | null;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const SLATE_BADGE = {
  badgeBg: 'bg-slate-100',
  badgeText: 'text-slate-600',
  badgeBorder: 'border-slate-200',
};

export function detectCloudProvider(url?: string): CloudProviderInfo {
  if (!url) {
    return {
      type: 'web',
      name: 'Web Link',
      shortLabel: null,
      ...SLATE_BADGE,
      icon: Globe,
    };
  }

  const clean = url.toLowerCase();
  if (clean.includes('sharepoint.com')) {
    return {
      type: 'sharepoint',
      name: 'SharePoint',
      shortLabel: 'SharePoint',
      ...SLATE_BADGE,
      icon: FileSpreadsheet,
    };
  }
  if (clean.includes('onedrive') || clean.includes('1drv.ms') || clean.includes('live.com')) {
    return {
      type: 'onedrive',
      name: 'OneDrive',
      shortLabel: 'OneDrive',
      ...SLATE_BADGE,
      icon: Cloud,
    };
  }
  if (clean.includes('drive.google.com') || clean.includes('docs.google.com')) {
    return {
      type: 'gdrive',
      name: 'Google Drive',
      shortLabel: 'GDrive',
      ...SLATE_BADGE,
      icon: Folder,
    };
  }
  if (clean.includes('dropbox.com') || clean.includes('db.tt')) {
    return {
      type: 'dropbox',
      name: 'Dropbox',
      shortLabel: 'Dropbox',
      ...SLATE_BADGE,
      icon: Package,
    };
  }
  if (clean.includes('box.com')) {
    return {
      type: 'box',
      name: 'Box',
      shortLabel: null,
      ...SLATE_BADGE,
      icon: Package,
    };
  }
  if (clean.includes('icloud.com')) {
    return {
      type: 'icloud',
      name: 'iCloud',
      shortLabel: null,
      ...SLATE_BADGE,
      icon: Cloud,
    };
  }
  return {
    type: 'web',
    name: 'Web Link',
    shortLabel: null,
    ...SLATE_BADGE,
    icon: Link2,
  };
}

interface CloudDriveLinkVaultProps {
  vault?: CloudDriveVault;
  onUpdate?: (updated: CloudDriveVault) => void;
  readOnly?: boolean;
  compact?: boolean;
}

export default function CloudDriveLinkVault({
  vault = {},
  onUpdate,
  readOnly = false,
  compact = false,
}: CloudDriveLinkVaultProps) {
  const [links, setLinks] = useState<CloudDriveVault>(vault);
  const [editingKey, setEditingKey] = useState<keyof CloudDriveVault | null>(null);
  const [urlInput, setUrlInput] = useState('');

  useEffect(() => {
    setLinks(vault || {});
  }, [vault]);

  const slots: Array<{
    key: keyof CloudDriveVault;
    label: string;
    sub: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = [
    {
      key: 'masterFolderUrl',
      label: 'Cloud Deal Folder',
      sub: 'OneDrive, GDrive, Dropbox, or custom folder',
      icon: Folder,
    },
    {
      key: 'otpDocumentUrl',
      label: 'Offer to Purchase (OTP)',
      sub: 'Signed Agreement PDF / Scan Link',
      icon: FileCheck,
    },
    {
      key: 'ratesBillUrl',
      label: 'Municipal Rates & Levies',
      sub: 'City Council & BC Statement Link',
      icon: Receipt,
    },
    {
      key: 'titleDeedUrl',
      label: 'Title Deed & Plans',
      sub: 'Deeds Office / SG Diagram Link',
      icon: ScrollText,
    },
  ];

  const handleSaveUrl = (key: keyof CloudDriveVault) => {
    const raw = urlInput.trim();
    if (!raw) {
      const updated: CloudDriveVault = {
        ...links,
        [key]: undefined,
      };
      setLinks(updated);
      if (onUpdate) onUpdate(updated);
      setEditingKey(null);
      setUrlInput('');
      return;
    }

    const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw);
    const candidate = hasExplicitScheme ? raw : `https://${raw}`;
    const safeUrl = sanitizeSafeHttpUrl(candidate);
    if (!safeUrl) {
      return;
    }

    const updated: CloudDriveVault = {
      ...links,
      [key]: safeUrl,
    };
    setLinks(updated);
    if (onUpdate) onUpdate(updated);
    setEditingKey(null);
    setUrlInput('');
  };

  const handleRemoveUrl = (key: keyof CloudDriveVault) => {
    const updated: CloudDriveVault = {
      ...links,
      [key]: undefined,
    };
    setLinks(updated);
    if (onUpdate) onUpdate(updated);
  };

  const activeProvider = urlInput ? detectCloudProvider(urlInput) : null;

  return (
    <div className="bg-slate-50 rounded-xl border border-slate-200 p-3.5 sm:p-4 space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-slate-200 flex-wrap gap-1.5">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900 min-w-0">
          <Cloud className="w-4 h-4 text-slate-500 shrink-0" strokeWidth={1.75} />
          <span className="truncate">{compact ? 'Cloud Document Vault' : 'Cloud & Web Document Vault'}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {compact ? (
            <span className="text-[10px] bg-white text-slate-600 border border-slate-200 px-2 py-0.5 rounded font-semibold">
              Zero-Storage Vault
            </span>
          ) : (
            <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-slate-500">
              <span className="font-semibold text-slate-600">Zero-Storage URL Links</span>
              <span>•</span>
              <span className="bg-white px-2 py-0.5 rounded border border-slate-200 text-slate-600 font-medium">
                OneDrive • GDrive • Dropbox • Web
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {slots.map(({ key, label, sub, icon: Icon }) => {
          const hasUrl = Boolean(links[key]);
          const currentUrl = links[key];
          const isEditing = editingKey === key;
          const provider = hasUrl ? detectCloudProvider(currentUrl) : null;

          return (
            <div
              key={key}
              className="flex flex-col justify-between h-full p-3.5 rounded-xl border border-slate-200 bg-white text-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-1 min-w-0">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" strokeWidth={1.75} />
                    <span className="text-xs font-bold text-slate-900 leading-snug" title={label}>
                      {label}
                    </span>
                  </div>
                  {provider?.shortLabel && (
                    <span
                      className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200"
                      title={`Stored on ${provider.name}`}
                    >
                      {provider.shortLabel}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 truncate mb-2.5" title={sub}>{sub}</p>
              </div>

              {isEditing ? (
                <div className="space-y-1.5 pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between gap-1 text-[10px] flex-wrap">
                    <span className="text-slate-500 font-medium">Presets:</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setUrlInput('https://1drv.ms/f/s!')}
                        className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold border border-slate-200 cursor-pointer text-[10px]"
                        title="Paste OneDrive share link"
                      >
                        OneDrive
                      </button>
                      <button
                        type="button"
                        onClick={() => setUrlInput('https://drive.google.com/')}
                        className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold border border-slate-200 cursor-pointer text-[10px]"
                        title="Paste Google Drive share link"
                      >
                        GDrive
                      </button>
                      <button
                        type="button"
                        onClick={() => setUrlInput('https://www.dropbox.com/')}
                        className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold border border-slate-200 cursor-pointer text-[10px]"
                        title="Paste Dropbox share link"
                      >
                        Dropbox
                      </button>
                    </div>
                  </div>

                  <input
                    type="url"
                    placeholder="https://..."
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveUrl(key);
                      } else if (e.key === 'Escape') {
                        setEditingKey(null);
                      }
                    }}
                    autoFocus
                    className="w-full text-xs px-2 py-1.5 border rounded-md border-slate-300 focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 bg-white text-slate-900"
                  />

                  {activeProvider && (
                    <div className="text-[10px] text-slate-500 truncate">
                      Detected: <strong className="text-slate-700">{activeProvider.name}</strong>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setEditingKey(null)}
                      className="flex-1 text-xs text-slate-600 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 font-medium cursor-pointer text-center transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveUrl(key)}
                      className="flex-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-1.5 rounded-md cursor-pointer text-center transition-colors"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : hasUrl ? (
                <div className="flex items-center justify-between gap-2 mt-auto pt-2 border-t border-slate-100 min-w-0">
                  {(() => {
                    const safeUrl = sanitizeSafeHttpUrl(currentUrl);
                    if (!safeUrl) {
                      return (
                        <span className="text-xs font-medium text-rose-600 truncate min-w-0">
                          Invalid URL
                        </span>
                      );
                    }
                    return (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline truncate min-w-0"
                        title={`Open ${label} (${provider?.name || 'Link'})`}
                      >
                        <span className="truncate">Open Link</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      </a>
                    );
                  })()}

                  {!readOnly && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingKey(key);
                          setUrlInput(currentUrl || '');
                        }}
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Edit URL"
                        aria-label={`Edit ${label} URL`}
                      >
                        <Pencil className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(`Remove link for "${label}"?`)) {
                            handleRemoveUrl(key);
                          }
                        }}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Clear / Remove Link"
                        aria-label={`Remove ${label} URL`}
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                !readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingKey(key);
                      setUrlInput('');
                    }}
                    className="mt-auto inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md py-1.5 bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span>Attach Link</span>
                  </button>
                )
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
