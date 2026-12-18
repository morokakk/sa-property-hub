'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { RentalProperty } from '@/types';
import type {
  MandateAccessLevel,
  MandateCollectionModel,
  MandateCommissionBasis,
  PropertyMandate,
} from '@/types/mandates';
import { supabase } from '@/lib/supabaseClient';
import {
  bulkCreatePropertyMandates,
  createPropertyMandate,
  resendPropertyMandateInvite,
  updateOrRevokeMandate,
  updatePropertyMandateAccessLevel,
} from '@/app/actions/propertyMandates';
import {
  extractPortfolioGroups,
  normalizePortfolioGroupName,
} from '@/lib/calculations/portfolioGroups';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { migrateToCloud } from '@/lib/db/migrateToCloud';
import { useCloudSyncStore, pushNow } from '@/hooks/useAutoCloudSync';
import { useModalBackdropDismiss } from '@/hooks/useModalBackdropDismiss';
import { formatDate, formatZAR } from '@/lib/formatters';
import {
  X,
  UserPlus,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  Calendar,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  Copy,
  MessageCircle,
  Mail,
  ArrowUpRight,
  ArrowDownRight,
  ChevronDown,
  ChevronUp,
  Folder,
} from 'lucide-react';

export const UPGRADE_ROLE_GUARDRAIL_COPY =
  'Upgrading to Full Managing Agent grants read access to operating expenses (levies, municipal rates, building insurance), agency commission, ancillary income, and utility disbursement lines. Your bond, market value, equity, and SARS tax data remain strictly hidden.';

export function getInitialMandateCommissionDefaults(property: RentalProperty | null): {
  commissionPercent: number;
  vatApplicable: boolean;
  prefilledFromProperty: boolean;
} {
  if (property?.managementType === 'Agency') {
    const pct =
      typeof property.agencyCommissionPercent === 'number' && property.agencyCommissionPercent > 0
        ? property.agencyCommissionPercent
        : 8;
    return {
      commissionPercent: pct,
      vatApplicable: property.agencyVatApplicable ?? true,
      prefilledFromProperty: true,
    };
  }
  return {
    commissionPercent: 8,
    vatApplicable: true,
    prefilledFromProperty: false,
  };
}

export interface DelegatePropertyModalProps {
  isOpen: boolean;
  property: RentalProperty | null;
  initialPropertyIds?: string[];
  allOwnerRentals?: RentalProperty[];
  bulkHeaderLabel?: string;
  initialManagerEmail?: string;
  initialCollectionModel?: MandateCollectionModel;
  onClose: () => void;
  onShowToast?: (message: string) => void;
  initialConfirmUpgradeId?: string | null;
}

function getDefaultExpiryDate(baseIso?: string): string {
  const base = baseIso ? new Date(`${baseIso}T00:00:00Z`) : new Date();
  const today = new Date();
  const start = base > today ? base : today;
  start.setUTCFullYear(start.getUTCFullYear() + 1);
  return start.toISOString().slice(0, 10);
}

export function DelegatePropertyModal({
  isOpen,
  property,
  initialPropertyIds,
  allOwnerRentals,
  bulkHeaderLabel,
  initialManagerEmail = '',
  initialCollectionModel = 'owner_direct',
  onClose,
  onShowToast,
  initialConfirmUpgradeId = null,
}: DelegatePropertyModalProps) {
  const storeOwnerMandates = useManagedRentalsStore((s) => s.ownerMandates);
  const ownerMandates =
    typeof window === 'undefined'
      ? useManagedRentalsStore.getState().ownerMandates
      : storeOwnerMandates;
  const fetchOwnerMandates = useManagedRentalsStore((s) => s.fetchOwnerMandates);

  const ownerRentalPool = useMemo(() => {
    if (allOwnerRentals && allOwnerRentals.length > 0) {
      return allOwnerRentals.filter((r) => r.status !== 'Sold');
    }
    return property ? [property] : [];
  }, [allOwnerRentals, property]);

  const computeInitialSelectedIds = (): string[] => {
    if (initialPropertyIds && initialPropertyIds.length > 0) {
      return Array.from(new Set(initialPropertyIds.map((id) => id.trim()).filter(Boolean)));
    }
    return property ? [property.id] : [];
  };

  const initialSelectedKey = (initialPropertyIds || []).join(',');
  const [selectedPropertyIds, setSelectedPropertyIds] = useState<string[]>(computeInitialSelectedIds);
  const [isPropertyPickerExpanded, setIsPropertyPickerExpanded] = useState<boolean>(
    () => (initialPropertyIds?.length || 0) > 1
  );

  const initialDefaults = getInitialMandateCommissionDefaults(property);
  const [managerEmail, setManagerEmail] = useState(initialManagerEmail);
  const [accessLevel, setAccessLevel] = useState<MandateAccessLevel>('ops_manager');
  const [collectionModel, setCollectionModel] = useState<MandateCollectionModel>(initialCollectionModel);
  const [commissionBasis, setCommissionBasis] = useState<MandateCommissionBasis>('collected_rent');
  const [commissionPercent, setCommissionPercent] = useState<number>(initialDefaults.commissionPercent);
  const [fixedMonthlyFeeZAR, setFixedMonthlyFeeZAR] = useState<string>('');
  const [vatApplicable, setVatApplicable] = useState<boolean>(initialDefaults.vatApplicable);
  const [prefilledFromProperty, setPrefilledFromProperty] = useState<boolean>(
    initialDefaults.prefilledFromProperty
  );
  const [expiresAt, setExpiresAt] = useState<string>(() => getDefaultExpiryDate());

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [needsCloudSync, setNeedsCloudSync] = useState(false);

  const [renewingMandateId, setRenewingMandateId] = useState<string | null>(null);
  const [renewDate, setRenewDate] = useState<string>('');
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [confirmUpgradeId, setConfirmUpgradeId] = useState<string | null>(initialConfirmUpgradeId);
  const [busyMandateId, setBusyMandateId] = useState<string | null>(null);

  const backdropProps = useModalBackdropDismiss(
    onClose,
    isSubmitting || Boolean(busyMandateId)
  );

  useEffect(() => {
    if (!isOpen || !property) return;
    const nextIds =
      initialPropertyIds && initialPropertyIds.length > 0
        ? Array.from(new Set(initialPropertyIds.map((id) => id.trim()).filter(Boolean)))
        : [property.id];
    setSelectedPropertyIds(nextIds);
    setIsPropertyPickerExpanded(nextIds.length > 1 || Boolean(bulkHeaderLabel));

    const firstSelectedProp =
      ownerRentalPool.find((r) => r.id === nextIds[0]) || property;
    const defaults = getInitialMandateCommissionDefaults(firstSelectedProp);
    setCommissionPercent(defaults.commissionPercent);
    setVatApplicable(defaults.vatApplicable);
    setPrefilledFromProperty(defaults.prefilledFromProperty);
    setErrorMessage(null);
    setNeedsCloudSync(false);
    setRenewingMandateId(null);
    setConfirmRevokeId(null);
    setConfirmUpgradeId(initialConfirmUpgradeId);
    setExpiresAt(getDefaultExpiryDate());

    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (token && !cancelled) {
          await fetchOwnerMandates(token);
        }
      } catch {
        // Non-blocking
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, property, initialSelectedKey, bulkHeaderLabel, fetchOwnerMandates]);

  const availableGroups = useMemo(
    () => extractPortfolioGroups(ownerRentalPool),
    [ownerRentalPool]
  );

  const activeSingleProperty = useMemo(() => {
    if (selectedPropertyIds.length !== 1) return null;
    const targetId = selectedPropertyIds[0];
    return ownerRentalPool.find((r) => r.id === targetId) || property;
  }, [selectedPropertyIds, ownerRentalPool, property]);

  const propertyMandates = useMemo(() => {
    if (!activeSingleProperty) return [];
    return ownerMandates.filter((m) => m.propertyId === activeSingleProperty.id);
  }, [ownerMandates, activeSingleProperty]);

  // Index active/pending mandates per property for conflict visibility & reuse
  const activePendingMandatesByPropId = useMemo(() => {
    const map = new Map<string, PropertyMandate[]>();
    for (const m of ownerMandates) {
      if (m.status !== 'active' && m.status !== 'pending') continue;
      const existing = map.get(m.propertyId);
      if (existing) {
        existing.push(m);
      } else {
        map.set(m.propertyId, [m]);
      }
    }
    return map;
  }, [ownerMandates]);

  const ownerRentalById = useMemo(() => {
    const map = new Map<string, RentalProperty>();
    for (const r of ownerRentalPool) {
      map.set(r.id, r);
    }
    return map;
  }, [ownerRentalPool]);

  // Distinct existing managers across selected properties (shown when mixing delegated + undelegated)
  const existingManagerPrompt = useMemo(() => {
    if (selectedPropertyIds.length <= 1) return null;
    const delegatedPropNames: string[] = [];
    const byEmail = new Map<
      string,
      { mandate: PropertyMandate; remainingCount: number }
    >();
    let undelegatedCount = 0;

    for (const pid of selectedPropertyIds) {
      const list = activePendingMandatesByPropId.get(pid) || [];
      if (list.length === 0) {
        undelegatedCount += 1;
      } else {
        const title = ownerRentalById.get(pid)?.title || pid;
        delegatedPropNames.push(title);
        for (const m of list) {
          const emailKey = m.managerEmail.trim().toLowerCase();
          if (emailKey && !byEmail.has(emailKey)) {
            byEmail.set(emailKey, { mandate: m, remainingCount: 0 });
          }
        }
      }
    }

    if (byEmail.size === 0 || undelegatedCount === 0) return null;

    // For each distinct existing manager, count selected properties they are NOT yet delegated on
    const suggestions = Array.from(byEmail.values())
      .map(({ mandate }) => {
        const emailKey = mandate.managerEmail.trim().toLowerCase();
        const remainingCount = selectedPropertyIds.filter((pid) => {
          const list = activePendingMandatesByPropId.get(pid) || [];
          return !list.some((m) => m.managerEmail.trim().toLowerCase() === emailKey);
        }).length;
        return { mandate, remainingCount };
      })
      .filter((s) => s.remainingCount > 0)
      .slice(0, 3);

    if (suggestions.length === 0) return null;

    const firstExisting = suggestions[0].mandate;
    const firstRoleLabel =
      firstExisting.accessLevel === 'full_agent' ? 'Full Managing Agent' : 'Operations Manager';

    return {
      delegatedPropNames,
      firstEmail: firstExisting.managerEmail,
      firstRoleLabel,
      suggestions,
    };
  }, [selectedPropertyIds, activePendingMandatesByPropId, ownerRentalById]);

  // Live non-overwrite conflict summary mirroring bulkCreatePropertyMandates dual constraints
  const liveConflictSummary = useMemo(() => {
    const emailKey = managerEmail.trim().toLowerCase();
    const checkEmail = emailKey.length > 0;
    const checkAgencyTrust = collectionModel === 'agency_trust';

    if (selectedPropertyIds.length === 0 || (!checkEmail && !checkAgencyTrust)) {
      return {
        conflictingProps: [] as Array<{ id: string; title: string; reason: 'same_email' | 'agency_trust' }>,
        eligibleCount: selectedPropertyIds.length,
        isAllConflicted: false,
        allSameEmail: false,
      };
    }

    const conflictingProps: Array<{
      id: string;
      title: string;
      reason: 'same_email' | 'agency_trust';
    }> = [];

    for (const pid of selectedPropertyIds) {
      const list = activePendingMandatesByPropId.get(pid) || [];
      const hasSameEmail =
        checkEmail && list.some((m) => m.managerEmail.trim().toLowerCase() === emailKey);
      const hasAgencyTrust =
        checkAgencyTrust && list.some((m) => m.collectionModel === 'agency_trust');

      if (hasSameEmail) {
        conflictingProps.push({
          id: pid,
          title: ownerRentalById.get(pid)?.title || pid,
          reason: 'same_email',
        });
      } else if (hasAgencyTrust) {
        conflictingProps.push({
          id: pid,
          title: ownerRentalById.get(pid)?.title || pid,
          reason: 'agency_trust',
        });
      }
    }

    const eligibleCount = Math.max(0, selectedPropertyIds.length - conflictingProps.length);
    const isAllConflicted = conflictingProps.length > 0 && eligibleCount === 0;
    const allSameEmail =
      conflictingProps.length > 0 &&
      conflictingProps.every((c) => c.reason === 'same_email');

    return { conflictingProps, eligibleCount, isAllConflicted, allSameEmail };
  }, [managerEmail, collectionModel, selectedPropertyIds, activePendingMandatesByPropId, ownerRentalById]);

  if (!isOpen || !property) return null;

  const applyExistingManagerTerms = (m: PropertyMandate) => {
    setManagerEmail(m.managerEmail);
    setAccessLevel(m.accessLevel);
    setCollectionModel(m.collectionModel);
    setCommissionBasis(m.commissionBasis);
    setCommissionPercent(m.commissionPercent);
    setFixedMonthlyFeeZAR(
      m.fixedMonthlyFeeZAR !== null && m.fixedMonthlyFeeZAR !== undefined
        ? String(m.fixedMonthlyFeeZAR)
        : ''
    );
    setVatApplicable(m.vatApplicable);
  };

  const togglePropertyId = (id: string) => {
    setSelectedPropertyIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectGroupProperties = (groupName: string) => {
    const folded = groupName.toLowerCase();
    const matchingIds = ownerRentalPool
      .filter((r) => normalizePortfolioGroupName(r.portfolioGroup)?.toLowerCase() === folded)
      .map((r) => r.id);
    if (matchingIds.length === 0) return;
    setSelectedPropertyIds((prev) => Array.from(new Set([...prev, ...matchingIds])));
    setIsPropertyPickerExpanded(true);
  };

  const getAccessToken = async (): Promise<string | null> => {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setNeedsCloudSync(false);

    if (selectedPropertyIds.length === 0) {
      setErrorMessage('Select at least one property to delegate.');
      return;
    }

    const trimmedEmail = managerEmail.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Please enter a valid manager email address.');
      return;
    }

    setIsSubmitting(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        setErrorMessage('Please sign in to Cloud Sync before delegating property access.');
        return;
      }

      // Auto-flush any pending cloud sync before creating mandate FK rows
      if (useCloudSyncStore.getState().status === 'syncing') {
        await pushNow();
      }

      const appOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;

      if (selectedPropertyIds.length > 1) {
        const res = await bulkCreatePropertyMandates(token, {
          propertyIds: selectedPropertyIds,
          managerEmail: trimmedEmail,
          accessLevel,
          collectionModel,
          commissionBasis,
          commissionPercent: commissionBasis === 'fixed_fee' ? 0 : commissionPercent,
          fixedMonthlyFeeZAR:
            commissionBasis === 'fixed_fee' ? Number(fixedMonthlyFeeZAR || 0) : null,
          vatApplicable,
          expiresAt,
          appOrigin,
        });

        if (!res.success) {
          const errText = res.error || 'Failed to send bulk mandate invitations.';
          setErrorMessage(errText);
          if (
            res.needsCloudSync ||
            errText.toLowerCase().includes('sync first') ||
            errText.toLowerCase().includes('not found in your cloud portfolio')
          ) {
            setNeedsCloudSync(true);
          }
          return;
        }

        await fetchOwnerMandates(token);
        const createdCount = res.createdMandates.length;
        const skippedCount = res.skippedPropertyIds.length;
        const missingCount = res.failedCount || 0;

        if (missingCount > 0) {
          setNeedsCloudSync(true);
          setErrorMessage(
            `${missingCount} selected ${
              missingCount === 1 ? 'property was' : 'properties were'
            } not yet synced to your cloud portfolio. Sync now to delegate ${
              missingCount === 1 ? 'it' : 'them'
            }.`
          );
        }

        if (createdCount > 0) {
          setManagerEmail('');
        }

        const parts: string[] = [];
        if (createdCount > 0) {
          parts.push(`Delegated ${createdCount} ${createdCount === 1 ? 'property' : 'properties'}`);
        } else {
          parts.push('No new mandates created');
        }
        if (skippedCount > 0) {
          parts.push(`${skippedCount} already active skipped`);
        }
        if (missingCount > 0) {
          parts.push(`${missingCount} not synced`);
        }
        onShowToast?.(parts.join(' · '));
        return;
      }

      // Single-property path (uses selectedPropertyIds[0], NOT hardcoded property.id)
      const targetPropertyId = selectedPropertyIds[0];
      const res = await createPropertyMandate(token, {
        propertyId: targetPropertyId,
        managerEmail: trimmedEmail,
        accessLevel,
        collectionModel,
        commissionBasis,
        commissionPercent: commissionBasis === 'fixed_fee' ? 0 : commissionPercent,
        fixedMonthlyFeeZAR:
          commissionBasis === 'fixed_fee' ? Number(fixedMonthlyFeeZAR || 0) : null,
        vatApplicable,
        expiresAt,
        appOrigin,
      });

      if (!res.success) {
        const errText = res.error || 'Failed to send mandate invitation.';
        setErrorMessage(errText);
        if (
          errText.toLowerCase().includes('sync first') ||
          errText.toLowerCase().includes('not found in your cloud portfolio')
        ) {
          setNeedsCloudSync(true);
        }
        return;
      }

      setManagerEmail('');
      await fetchOwnerMandates(token);
      if (res.emailSent) {
        onShowToast?.(`Invite emailed to ${trimmedEmail}.`);
      } else {
        onShowToast?.(
          `Mandate created for ${trimmedEmail}. Copy the invite link or share via WhatsApp below.`
        );
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unexpected error creating mandate.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSyncNowAndClear = async () => {
    setIsSyncingCloud(true);
    try {
      const syncRes = await migrateToCloud({ state: usePortfolioStore.getState() });
      if (!syncRes.success) {
        setErrorMessage(syncRes.error || 'Cloud sync failed. Please try again.');
        return;
      }
      setNeedsCloudSync(false);
      setErrorMessage(null);
      onShowToast?.('Portfolio synced to cloud. You can now send the mandate invite.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Cloud sync failed. Please try again.');
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleRenewMandate = async (mandate: PropertyMandate) => {
    if (!renewDate) return;
    setBusyMandateId(mandate.id);
    setErrorMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setErrorMessage('Session expired. Please sign in again.');
        return;
      }
      const res = await updateOrRevokeMandate(token, mandate.id, { expiresAt: renewDate });
      if (!res.success) {
        setErrorMessage(res.error || 'Failed to renew mandate.');
        return;
      }
      setRenewingMandateId(null);
      await fetchOwnerMandates(token);
      onShowToast?.(`Mandate renewed through ${formatDate(renewDate)}.`);
    } finally {
      setBusyMandateId(null);
    }
  };

  const handleRevokeMandate = async (mandate: PropertyMandate) => {
    setBusyMandateId(mandate.id);
    setErrorMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setErrorMessage('Session expired. Please sign in again.');
        return;
      }
      const res = await updateOrRevokeMandate(token, mandate.id, { revoke: true });
      if (!res.success) {
        setErrorMessage(res.error || 'Failed to revoke mandate.');
        return;
      }
      setConfirmRevokeId(null);
      await fetchOwnerMandates(token);
      onShowToast?.(
        mandate.status === 'pending'
          ? `Invitation cancelled for ${mandate.managerEmail}.`
          : `Access revoked for ${mandate.managerEmail}.`
      );
    } finally {
      setBusyMandateId(null);
    }
  };

  const getInviteUrl = (inviteToken: string): string => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://moremelaproperties.co.za';
    return `${origin.replace(/\/+$/, '')}/invite/${encodeURIComponent(inviteToken)}`;
  };

  const handleCopyInviteLink = async (mandate: PropertyMandate) => {
    if (!mandate.inviteToken) return;
    const url = getInviteUrl(mandate.inviteToken);
    try {
      await navigator.clipboard.writeText(url);
      onShowToast?.('Invite link copied to clipboard.');
    } catch {
      onShowToast?.(`Invite link: ${url}`);
    }
  };

  const handleShareWhatsApp = (mandate: PropertyMandate) => {
    if (!mandate.inviteToken) return;
    const url = getInviteUrl(mandate.inviteToken);
    const roleLabel =
      mandate.accessLevel === 'full_agent' ? 'Full Managing Agent' : 'Operations Manager';
    const text = `Hi, I've invited you to manage ${property.title} (${property.city}) as ${roleLabel} on MoreMela Property Hub. Review & accept the mandate here (no existing account required): ${url}`;
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleResendInviteEmail = async (mandate: PropertyMandate) => {
    setBusyMandateId(mandate.id);
    setErrorMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setErrorMessage('Session expired. Please sign in again.');
        return;
      }
      const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
      const res = await resendPropertyMandateInvite(token, mandate.id, origin);
      if (res.emailSent) {
        onShowToast?.(`Invite email resent to ${mandate.managerEmail}.`);
      } else {
        setErrorMessage(
          res.error || 'Could not resend email. Use Copy Link or WhatsApp instead.'
        );
      }
    } finally {
      setBusyMandateId(null);
    }
  };

  const handleChangeAccessLevel = async (
    mandate: PropertyMandate,
    nextLevel: MandateAccessLevel
  ) => {
    setBusyMandateId(mandate.id);
    setErrorMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setErrorMessage('Session expired. Please sign in again.');
        return;
      }
      const res = await updatePropertyMandateAccessLevel({
        mandateId: mandate.id,
        accessLevel: nextLevel,
        accessToken: token,
      });
      if (!res.success) {
        setErrorMessage(res.error || 'Failed to update manager access level.');
        return;
      }
      setConfirmUpgradeId(null);
      await fetchOwnerMandates(token);
      const roleLabel =
        nextLevel === 'full_agent' ? 'Full Managing Agent' : 'Operations Manager';
      if (mandate.status === 'pending') {
        onShowToast?.(
          `Role updated to ${roleLabel} for ${mandate.managerEmail}. The invite link already reflects this role.`
        );
      } else {
        onShowToast?.(`Role updated to ${roleLabel} for ${mandate.managerEmail}.`);
      }
    } finally {
      setBusyMandateId(null);
    }
  };

  const statusBadge = (status: PropertyMandate['status']) => {
    switch (status) {
      case 'active':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'pending':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'expired':
        return 'bg-rose-50 text-rose-800 border-rose-200';
      default:
        return 'bg-slate-100 text-slate-600 border-slate-200';
    }
  };

  const statusLabel = (status: PropertyMandate['status']) => {
    switch (status) {
      case 'active':
        return 'Active';
      case 'pending':
        return 'Pending Invite';
      case 'expired':
        return 'Expired';
      default:
        return 'Revoked';
    }
  };

  return (
    <div
      data-testid="delegate-property-modal"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      {...backdropProps}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delegate-modal-title"
        className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-xl"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 sticky top-0 bg-white z-10">
          <div>
            <h2
              id="delegate-modal-title"
              className="text-base font-bold text-slate-900 flex items-center gap-2"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Manage Access / Delegate</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {selectedPropertyIds.length > 1
                ? `${bulkHeaderLabel ? `${bulkHeaderLabel} • ` : ''}${selectedPropertyIds.length} properties selected`
                : activeSingleProperty
                  ? `${activeSingleProperty.title} • ${activeSingleProperty.address}`
                  : `${property.title} • ${property.address}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-xs">
          {/* Error Banner */}
          {errorMessage && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="font-medium leading-relaxed">{errorMessage}</span>
              </div>
              {needsCloudSync && (
                <button
                  type="button"
                  onClick={handleSyncNowAndClear}
                  disabled={isSyncingCloud}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {isSyncingCloud ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Sync Portfolio Now</span>
                </button>
              )}
            </div>
          )}

          {/* Existing Mandates List (shown only in single-property view) */}
          {selectedPropertyIds.length === 1 && (
          <div className="space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Current &amp; Past Mandates ({propertyMandates.length})
            </h3>
            {propertyMandates.length === 0 ? (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-500 text-center">
                No property managers delegated yet. Invite a manager below to grant scoped operational access.
              </div>
            ) : (
              <div className="space-y-2">
                {propertyMandates.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{m.managerEmail}</div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-slate-600">
                          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-medium">
                            {m.accessLevel === 'full_agent'
                              ? 'Full Managing Agent'
                              : 'Operations Manager'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200">
                            {m.collectionModel === 'agency_trust' ? 'Agency Trust' : 'Owner Direct'}
                          </span>
                          <span>
                            {m.commissionBasis === 'fixed_fee'
                              ? `${formatZAR(m.fixedMonthlyFeeZAR || 0)}/mo`
                              : `${m.commissionPercent}% ${
                                  m.commissionBasis === 'collected_rent' ? 'Collected' : 'Contractual'
                                }${m.vatApplicable ? ' + VAT' : ''}`}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${statusBadge(
                          m.status
                        )}`}
                      >
                        {statusLabel(m.status)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        <span>Expires {formatDate(m.expiresAt)}</span>
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {m.status === 'pending' && m.inviteToken && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCopyInviteLink(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy Link</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleShareWhatsApp(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold cursor-pointer"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>WhatsApp</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyMandateId === m.id}
                              onClick={() => handleResendInviteEmail(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <Mail className="w-3 h-3" />
                              <span>Resend Email</span>
                            </button>
                          </>
                        )}

                        {(m.status === 'active' || m.status === 'pending') && (
                          m.accessLevel === 'ops_manager' ? (
                            <button
                              type="button"
                              data-testid={`upgrade-role-btn-${m.id}`}
                              disabled={busyMandateId === m.id}
                              onClick={() => {
                                setConfirmUpgradeId(confirmUpgradeId === m.id ? null : m.id);
                                setRenewingMandateId(null);
                                setConfirmRevokeId(null);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <ArrowUpRight className="w-3 h-3 shrink-0" />
                              <span>Upgrade to Full Agent</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-testid={`downgrade-role-btn-${m.id}`}
                              disabled={busyMandateId === m.id}
                              onClick={() => handleChangeAccessLevel(m, 'ops_manager')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <ArrowDownRight className="w-3 h-3 shrink-0" />
                              <span>Switch to Ops Manager</span>
                            </button>
                          )
                        )}

                        {(m.status === 'active' || m.status === 'expired') && (
                          <button
                            type="button"
                            disabled={busyMandateId === m.id}
                            onClick={() => {
                              setRenewingMandateId(renewingMandateId === m.id ? null : m.id);
                              setRenewDate(getDefaultExpiryDate(m.expiresAt));
                              setConfirmRevokeId(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold cursor-pointer"
                          >
                            <Clock className="w-3 h-3" />
                            <span>Renew</span>
                          </button>
                        )}

                        {m.status !== 'revoked' && (
                          confirmRevokeId === m.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busyMandateId === m.id}
                                onClick={() => handleRevokeMandate(m)}
                                className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeId(null)}
                                className="px-2 py-1 rounded-md bg-white border border-slate-200 text-slate-600 font-medium cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={busyMandateId === m.id}
                              onClick={() => {
                                setConfirmRevokeId(m.id);
                                setRenewingMandateId(null);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-semibold cursor-pointer"
                            >
                              <Ban className="w-3 h-3" />
                              <span>{m.status === 'pending' ? 'Cancel Invite' : 'Revoke Access'}</span>
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* Inline Upgrade Confirmation Guardrail */}
                    {confirmUpgradeId === m.id && (
                      <div
                        data-testid={`confirm-upgrade-banner-${m.id}`}
                        className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-950 space-y-2"
                      >
                        <p className="leading-snug">{UPGRADE_ROLE_GUARDRAIL_COPY}</p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            data-testid={`confirm-upgrade-submit-${m.id}`}
                            disabled={busyMandateId === m.id}
                            onClick={() => handleChangeAccessLevel(m, 'full_agent')}
                            className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Confirm Upgrade
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmUpgradeId(null)}
                            className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Inline Renew Row */}
                    {renewingMandateId === m.id && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                        <label className="text-[11px] font-semibold text-slate-700">
                          New End Date:
                        </label>
                        <input
                          type="date"
                          value={renewDate}
                          onChange={(e) => setRenewDate(e.target.value)}
                          className="px-2 py-1 rounded-md border border-slate-300 bg-white text-xs text-slate-800"
                        />
                        <button
                          type="button"
                          disabled={busyMandateId === m.id || !renewDate}
                          onClick={() => handleRenewMandate(m)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Save Renewal</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          )}

          {/* Invite Manager Form */}
          <form
            onSubmit={handleInviteSubmit}
            className={`space-y-3.5 ${selectedPropertyIds.length === 1 ? 'pt-4 border-t border-slate-200' : ''}`}
          >
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {selectedPropertyIds.length > 1
                  ? 'Bulk Delegate Properties'
                  : 'Invite Property Manager'}
              </span>
            </h3>

            {/* Multi-Property Selection Picker */}
            {ownerRentalPool.length >= 2 && (
              <div
                data-testid="delegate-properties-picker"
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-slate-800">
                    Properties Included ({selectedPropertyIds.length} selected)
                  </span>
                  <button
                    type="button"
                    data-testid="delegate-toggle-property-picker"
                    onClick={() => setIsPropertyPickerExpanded((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                  >
                    {isPropertyPickerExpanded ? (
                      <>
                        <span>Hide list</span>
                        <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </>
                    ) : (
                      <>
                        <span>
                          {selectedPropertyIds.length === 1
                            ? 'Add more properties'
                            : 'Edit selection'}
                        </span>
                        <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </>
                    )}
                  </button>
                </div>

                {!isPropertyPickerExpanded ? (
                  <p className="text-[11px] text-slate-500">
                    {selectedPropertyIds.length === 0
                      ? 'No properties selected.'
                      : `${selectedPropertyIds.length} ${
                          selectedPropertyIds.length === 1 ? 'property' : 'properties'
                        } selected${
                          selectedPropertyIds.length === 1 && activeSingleProperty
                            ? ` (${activeSingleProperty.title})`
                            : ''
                        }`}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {availableGroups.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {availableGroups.map((group) => {
                          const count = ownerRentalPool.filter(
                            (r) =>
                              normalizePortfolioGroupName(r.portfolioGroup)?.toLowerCase() ===
                              group.toLowerCase()
                          ).length;
                          return (
                            <button
                              key={group}
                              type="button"
                              data-testid={`delegate-quick-group-${group}`}
                              onClick={() => selectGroupProperties(group)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700 cursor-pointer transition-colors"
                            >
                              <Folder className="w-2.5 h-2.5 text-slate-400" strokeWidth={1.75} />
                              <span>
                                + {group} ({count})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span>Select active properties to delegate</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedPropertyIds(ownerRentalPool.map((r) => r.id))}
                          className="font-semibold text-slate-700 hover:text-emerald-700 cursor-pointer"
                        >
                          Select All
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedPropertyIds([])}
                          className="font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                      {ownerRentalPool.map((r) => {
                        const checked = selectedPropertyIds.includes(r.id);
                        const grp = normalizePortfolioGroupName(r.portfolioGroup);
                        const propMandates = activePendingMandatesByPropId.get(r.id) || [];
                        return (
                          <label
                            key={r.id}
                            className="flex flex-col gap-1 px-2.5 py-2 hover:bg-slate-50 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePropertyId(r.id)}
                                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-[11px] font-semibold text-slate-800 truncate">
                                    {r.title}
                                  </div>
                                  <div className="text-[10px] text-slate-500 truncate">
                                    {r.city}
                                  </div>
                                </div>
                              </div>
                              {grp && (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                                  {grp}
                                </span>
                              )}
                            </div>
                            {propMandates.length > 0 && (
                              <div className="flex flex-wrap gap-1 pl-6">
                                {propMandates.map((pm) => {
                                  const statusPrefix =
                                    pm.status === 'active' ? 'Active' : 'Pending';
                                  const roleShort =
                                    pm.accessLevel === 'full_agent' ? 'Full Agent' : 'Ops';
                                  return (
                                    <span
                                      key={pm.id}
                                      data-testid={`delegate-row-mandate-badge-${r.id}`}
                                      className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 truncate max-w-full"
                                    >
                                      {statusPrefix}: {pm.managerEmail} • {roleShort}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Smart "Match Existing Group Manager" Card */}
            {existingManagerPrompt && (
              <div
                data-testid="match-existing-manager-card"
                className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2"
              >
                <p className="text-[11px] text-slate-700 leading-snug">
                  <strong className="text-slate-900">
                    {existingManagerPrompt.delegatedPropNames.join(', ')}
                  </strong>{' '}
                  {existingManagerPrompt.delegatedPropNames.length === 1 ? 'is' : 'are'} already
                  delegated to{' '}
                  <strong className="text-slate-900">{existingManagerPrompt.firstEmail}</strong> (
                  {existingManagerPrompt.firstRoleLabel}). Existing mandates will not be
                  overwritten.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {existingManagerPrompt.suggestions.map((suggestion, idx) => {
                    const roleLabel =
                      suggestion.mandate.accessLevel === 'full_agent'
                        ? 'Full Agent'
                        : 'Ops Manager';
                    return (
                      <button
                        key={suggestion.mandate.managerEmail}
                        type="button"
                        data-testid={
                          idx === 0
                            ? 'reuse-existing-manager-btn'
                            : `reuse-existing-manager-btn-${idx}`
                        }
                        onClick={() => applyExistingManagerTerms(suggestion.mandate)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-50 border border-slate-300 hover:border-emerald-300 text-[11px] font-semibold text-slate-800 hover:text-emerald-900 cursor-pointer transition-colors"
                      >
                        <span>
                          Use {suggestion.mandate.managerEmail} ({roleLabel}) for remaining (
                          {suggestion.remainingCount})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="delegate-manager-email"
                className="block font-semibold text-slate-700 mb-1"
              >
                Manager Email *
              </label>
              <input
                id="delegate-manager-email"
                type="email"
                required
                value={managerEmail}
                onChange={(e) => setManagerEmail(e.target.value)}
                placeholder="agent@agency.co.za"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* Access Level */}
            <div>
              <span className="block font-semibold text-slate-700 mb-1.5">Access Level</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAccessLevel('ops_manager')}
                  className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    accessLevel === 'ops_manager'
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-bold text-xs">Operations Manager</div>
                  <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                    Leases, tenants, rent ledger, arrears, meters &amp; maintenance. No owner financials.
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setAccessLevel('full_agent')}
                  className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    accessLevel === 'full_agent'
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-bold text-xs">Full Managing Agent</div>
                  <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                    Includes levies, municipal rates, insurance &amp; commission. No bond, equity or tax.
                  </div>
                </button>
              </div>
            </div>

            {/* Rent Collection & Commission Basis */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="delegate-collection-model"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Rent Collection
                </label>
                <select
                  id="delegate-collection-model"
                  value={collectionModel}
                  onChange={(e) => setCollectionModel(e.target.value as MandateCollectionModel)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                >
                  <option value="owner_direct">Owner Direct (Tenant pays Owner)</option>
                  <option value="agency_trust">Agency Trust (Agent collects &amp; disburses)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="delegate-commission-basis"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Commission Basis
                </label>
                <select
                  id="delegate-commission-basis"
                  value={commissionBasis}
                  onChange={(e) => setCommissionBasis(e.target.value as MandateCommissionBasis)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
                >
                  <option value="collected_rent">Collected Rent (%)</option>
                  <option value="contractual_rent">Contractual Rent (%)</option>
                  <option value="fixed_fee">Fixed Monthly Fee (ZAR)</option>
                </select>
              </div>
            </div>

            {/* Commission Rate / Fee + Expiry */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {commissionBasis === 'fixed_fee' ? (
                <div>
                  <label
                    htmlFor="delegate-fixed-fee"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Fixed Monthly Fee (ZAR)
                  </label>
                  <input
                    id="delegate-fixed-fee"
                    type="number"
                    min={0}
                    step={50}
                    value={fixedMonthlyFeeZAR}
                    onChange={(e) => setFixedMonthlyFeeZAR(e.target.value)}
                    placeholder="1500"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 tabular-nums"
                  />
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="delegate-commission-pct"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Commission %
                  </label>
                  <input
                    id="delegate-commission-pct"
                    type="number"
                    min={0}
                    max={50}
                    step={0.5}
                    value={commissionPercent}
                    onChange={(e) => setCommissionPercent(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 tabular-nums"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="delegate-expires-at"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Mandate End Date *
                </label>
                <input
                  id="delegate-expires-at"
                  type="date"
                  required
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={vatApplicable}
                onChange={(e) => setVatApplicable(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>VAT Registered (+15% VAT on management commission)</span>
            </label>

            {prefilledFromProperty && commissionBasis !== 'fixed_fee' && (
              <p
                data-testid="delegate-commission-prefill-note"
                className="text-[11px] text-slate-500 leading-snug"
              >
                Pre-filled from your property&apos;s P&amp;L agency settings — editing here only
                applies to this mandate and won&apos;t alter your P&amp;L cashflow.
              </p>
            )}

            <p className="text-[11px] text-slate-500 leading-relaxed">
              We automatically email a secure invitation link (no existing account required). You
              can also <strong className="text-slate-700">Copy Link</strong> or share via{' '}
              <strong className="text-slate-700">WhatsApp</strong> from the pending mandate above.
            </p>

            {/* Live Non-Overwrite Skip Summary / Conflict Blocking */}
            {liveConflictSummary.conflictingProps.length > 0 && (
              liveConflictSummary.isAllConflicted ? (
                <div
                  data-testid="delegate-all-conflicted-notice"
                  className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-900 leading-snug"
                >
                  {liveConflictSummary.allSameEmail
                    ? 'All selected properties are already delegated to this manager.'
                    : 'All selected properties already have an active or pending Agency Trust collector.'}
                </div>
              ) : (
                <div
                  data-testid="delegate-conflict-summary"
                  className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 text-[11px] text-amber-950 leading-snug"
                >
                  <strong>{liveConflictSummary.conflictingProps.length}</strong> already delegated (
                  {liveConflictSummary.conflictingProps.map((c) => c.title).join(', ')}) will keep
                  their current access and be skipped. Invites will be sent for the remaining{' '}
                  <strong>{liveConflictSummary.eligibleCount}</strong>{' '}
                  {liveConflictSummary.eligibleCount === 1 ? 'property' : 'properties'}.
                </div>
              )
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                data-testid="delegate-submit-btn"
                disabled={
                  isSubmitting ||
                  selectedPropertyIds.length === 0 ||
                  liveConflictSummary.isAllConflicted
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shadow-2xs"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {selectedPropertyIds.length > 1
                    ? liveConflictSummary.conflictingProps.length > 0 &&
                      !liveConflictSummary.isAllConflicted
                      ? `Send Bulk Invite (${liveConflictSummary.eligibleCount} Remaining)`
                      : `Send Bulk Invite (${selectedPropertyIds.length} Properties)`
                    : 'Send Mandate Invite'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default DelegatePropertyModal;
