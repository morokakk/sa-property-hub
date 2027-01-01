'use client';

import React, { useState, useRef, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import TopHeader from '@/components/navigation/TopHeader';
import PublishLinkGuidanceBanner from '@/components/rentals/PublishLinkGuidanceBanner';
import { usePortfolioStore } from '@/lib/store/usePortfolioStore';
import { useManagedRentalsStore } from '@/lib/store/useManagedRentalsStore';
import { useAccountantWorkbenchStore } from '@/lib/store/useAccountantWorkbenchStore';
import { downscaleImage } from '@/lib/utils/imageDownscale';
import {
  Settings,
  Building2,
  Upload,
  Trash2,
  Save,
  CheckCircle2,
  FileText,
  Percent,
  Coins,
  Shield,
  Phone,
  Mail,
  MapPin,
  Globe,
  Info,
  Sparkles,
  Eye,
  EyeOff,
  Key,
  ShieldCheck,
  Scale,
  Cloud,
  Database as DbIcon,
  RefreshCw,
  AlertCircle,
  LogIn,
  LogOut,
  UserCheck,
  UserPlus,
  Lock,
  ArrowLeft,
  Target,
  CreditCard,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  BookOpen,
  ExternalLink,
  Gavel,
} from 'lucide-react';
import Link from 'next/link';
import { supabase } from '@/lib/supabaseClient';
import { migrateToCloud, MigrationResult } from '@/lib/db/migrateToCloud';
import { hydrateFromCloud } from '@/lib/db/hydrateFromCloud';
import { SOUTH_AFRICAN_BANKS, ACCOUNT_TYPES } from '@/lib/constants/banks';
import {
  DEFAULT_ANTHROPIC_MODEL,
  SUPPORTED_ANTHROPIC_MODELS,
  DEFAULT_GOOGLE_MODEL,
  SUPPORTED_GOOGLE_MODELS,
  getProviderConfig,
  validateApiKeyFormat,
  normalizeAiModel,
} from '@/lib/ai/modelConfig';
import { formatZAR, formatPercent } from '@/lib/formatters';
import NodeBenchmarkEditor, {
  diffCommittedNodeBenchmarkOverrides,
} from '@/components/settings/NodeBenchmarkEditor';
import OwnerAccountantAccessCard from '@/components/accountant/OwnerAccountantAccessCard';
import { CustomNodeBenchmarkOverride, InvestorProfile, AiSettings } from '@/types';
import {
  pushNow,
  markSignedOut,
  flushPendingPushThenHydrate,
  resetPortfolioToDemoSilently,
} from '@/hooks/useAutoCloudSync';
import { sanitizeInternalReturnTo } from '@/lib/utils/urlSanitizer';
import {
  resetAnalyticsSession,
  syncAnalyticsStorageMode,
  trackPrivacySafeEvent,
  captureSanitizedError,
  identifyAnalyticsUser,
} from '@/lib/analytics/posthogClient';
import { LSSA_FEE_GUIDELINE_2026_07 } from '@/lib/calculations/sarsTax';
import { DEFAULT_BOND_CANCELLATION_FEE_ZAR } from '@/lib/calculations/sarsTax';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function formatEffectiveMonthYear(isoDate: string): string {
  const [year, monthStr] = isoDate.split('-');
  const monthIdx = Number(monthStr) - 1;
  const shortMonth = SHORT_MONTHS[monthIdx];
  return shortMonth && year ? `${shortMonth} ${year}` : isoDate;
}

const ACTIVE_LSSA_GUIDELINE_LABEL = formatEffectiveMonthYear(LSSA_FEE_GUIDELINE_2026_07.effectiveFrom);

type SettingsTab = 'entity' | 'underwriting' | 'ai';

function SettingsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const actionParam = searchParams.get('action');
  const returnToParam = searchParams.get('returnTo');
  const hasRedirectedAfterAuthRef = useRef(false);

  const investorProfile = usePortfolioStore((state) => state.investorProfile);
  const updateInvestorProfile = usePortfolioStore((state) => state.updateInvestorProfile);
  const aiSettings = usePortfolioStore((state) => state.aiSettings);
  const updateAiSettings = usePortfolioStore((state) => state.updateAiSettings);

  // Active Tab & View Mode State
  const [activeTab, setActiveTab] = useState<SettingsTab>('entity');
  const [showAllSections, setShowAllSections] = useState<boolean>(false);
  const [isAuthExpanded, setIsAuthExpanded] = useState<boolean>(false);
  const [expandNodeBenchmarks, setExpandNodeBenchmarks] = useState<boolean>(false);

  // Form state initialized from Zustand
  const [entityName, setEntityName] = useState(investorProfile.entityName || '');
  const [tradingAs, setTradingAs] = useState(investorProfile.tradingAs || '');
  const [registrationOrId, setRegistrationOrId] = useState(investorProfile.registrationOrId || '');
  const [contactNumber, setContactNumber] = useState(investorProfile.contactNumber || '');
  const [email, setEmail] = useState(investorProfile.email || '');
  const [website, setWebsite] = useState(investorProfile.website || '');
  const [physicalAddress, setPhysicalAddress] = useState(investorProfile.physicalAddress || '');
  const [bioSummary, setBioSummary] = useState(investorProfile.bioSummary || '');
  const [logoBase64, setLogoBase64] = useState<string>(investorProfile.logoBase64 || '');
  const [bankName, setBankName] = useState(investorProfile.bankName || '');
  const [isCustomBank, setIsCustomBank] = useState<boolean>(
    Boolean(
      investorProfile.bankName &&
        !SOUTH_AFRICAN_BANKS.some((b) => b.name === investorProfile.bankName)
    )
  );
  const [accountHolder, setAccountHolder] = useState(investorProfile.accountHolder || '');
  const [accountNumber, setAccountNumber] = useState(investorProfile.accountNumber || '');
  const [accountType, setAccountType] = useState<string>(investorProfile.accountType || 'Cheque / Current');
  const [branchCode, setBranchCode] = useState(investorProfile.branchCode || '');
  const [swiftCode, setSwiftCode] = useState(investorProfile.swiftCode || '');
  const [remittanceInstructions, setRemittanceInstructions] = useState(investorProfile.remittanceInstructions || '');

  // Default acquisition metrics
  const [defaultPrimeRate, setDefaultPrimeRate] = useState<number>(
    investorProfile.defaultPrimeRatePercent ?? 10.75
  );
  const [defaultCommission, setDefaultCommission] = useState<number>(
    investorProfile.defaultAgentCommissionPercent ?? 5.0
  );
  const [defaultBondCancellationFee, setDefaultBondCancellationFee] = useState<number>(
    investorProfile.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR
  );
  const [defaultTaxEntity, setDefaultTaxEntity] = useState<'Company (27%)' | 'Individual (45%)' | 'Pre-Tax' | undefined>(
    investorProfile.defaultTaxEntityType
  );
  const [vatExemptAgent, setVatExemptAgent] = useState<boolean>(
    investorProfile.vatExemptAgent ?? false
  );
  const [minNetYield, setMinNetYield] = useState<number>(
    investorProfile.minNetYieldPercent ?? 8.0
  );
  const [minMonthlyCashflow, setMinMonthlyCashflow] = useState<number>(
    investorProfile.minMonthlyCashflowZAR ?? 1500
  );
  const [minNetRoi, setMinNetRoi] = useState<number>(
    investorProfile.minNetRoiPercent ?? 8.0
  );
  const [minFlipRoi, setMinFlipRoi] = useState<number>(
    investorProfile.minFlipRoiPercent ?? 18.0
  );
  const [minDevPoc, setMinDevPoc] = useState<number>(
    investorProfile.minDevPocPercent ?? investorProfile.minDevelopmentPocPercent ?? 20.0
  );
  const [minDevYoc, setMinDevYoc] = useState<number>(
    investorProfile.minDevYocPercent ?? 12.0
  );
  const [defaultPreSalesHurdle, setDefaultPreSalesHurdle] = useState<number>(
    investorProfile.defaultPreSalesHurdlePercent ?? 40.0
  );
  const [defaultHardBuildRatePerSqm, setDefaultHardBuildRatePerSqm] = useState<number>(
    investorProfile.defaultHardBuildRatePerSqmZAR ?? 9800
  );
  const [defaultVatRegisteredDeveloper, setDefaultVatRegisteredDeveloper] = useState<boolean>(
    investorProfile.defaultVatRegisteredDeveloper ?? true
  );
  const [maxDay1Cash, setMaxDay1Cash] = useState<number>(
    investorProfile.maxDay1CashZAR ?? 500000
  );
  const [minDscr, setMinDscr] = useState<number>(
    investorProfile.minDscr ?? 1.20
  );
  const [marginalTaxRate, setMarginalTaxRate] = useState<number>(
    investorProfile.marginalTaxRatePercent ?? 31.0
  );
  const [customNodeBenchmarks, setCustomNodeBenchmarks] = useState<Record<string, CustomNodeBenchmarkOverride>>(
    investorProfile.customNodeBenchmarks || {}
  );

  // Client-Side BYOK AI Settings
  const initialAiProvider = aiSettings?.provider || 'anthropic';
  const initialAiModel = normalizeAiModel(aiSettings?.model, initialAiProvider);
  const [aiProvider, setAiProvider] = useState<'anthropic' | 'google'>(initialAiProvider);
  const [aiApiKey, setAiApiKey] = useState<string>(aiSettings?.apiKey || '');
  const [aiModel, setAiModel] = useState<string>(initialAiModel);
  const [isCustomAiModel, setIsCustomAiModel] = useState<boolean>(
    !(getProviderConfig(initialAiProvider).supportedModels as readonly string[]).includes(initialAiModel)
  );
  const [showApiKey, setShowApiKey] = useState(false);

  const hasHydratedFormRef = useRef(false);

  const hydrateFormFromStore = useCallback(
    (profile: InvestorProfile, ai: AiSettings | undefined) => {
      const nextProvider = ai?.provider || 'anthropic';
      const nextModel = normalizeAiModel(ai?.model, nextProvider);
      const nextBank = profile.bankName || '';
      setEntityName(profile.entityName || '');
      setTradingAs(profile.tradingAs || '');
      setRegistrationOrId(profile.registrationOrId || '');
      setContactNumber(profile.contactNumber || '');
      setEmail(profile.email || '');
      setWebsite(profile.website || '');
      setPhysicalAddress(profile.physicalAddress || '');
      setBioSummary(profile.bioSummary || '');
      setLogoBase64(profile.logoBase64 || '');
      setBankName(nextBank);
      setIsCustomBank(
        Boolean(nextBank && !SOUTH_AFRICAN_BANKS.some((b) => b.name === nextBank))
      );
      setAccountHolder(profile.accountHolder || '');
      setAccountNumber(profile.accountNumber || '');
      setAccountType(profile.accountType || 'Cheque / Current');
      setBranchCode(profile.branchCode || '');
      setSwiftCode(profile.swiftCode || '');
      setRemittanceInstructions(profile.remittanceInstructions || '');
      setDefaultPrimeRate(profile.defaultPrimeRatePercent ?? 10.75);
      setDefaultCommission(profile.defaultAgentCommissionPercent ?? 5.0);
      setDefaultBondCancellationFee(profile.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR);
      setDefaultTaxEntity(profile.defaultTaxEntityType);
      setVatExemptAgent(profile.vatExemptAgent ?? false);
      setMinNetYield(profile.minNetYieldPercent ?? 8.0);
      setMinMonthlyCashflow(profile.minMonthlyCashflowZAR ?? 1500);
      setMinNetRoi(profile.minNetRoiPercent ?? 8.0);
      setMinFlipRoi(profile.minFlipRoiPercent ?? 18.0);
      setMinDevPoc(profile.minDevPocPercent ?? profile.minDevelopmentPocPercent ?? 20.0);
      setMinDevYoc(profile.minDevYocPercent ?? 12.0);
      setDefaultPreSalesHurdle(profile.defaultPreSalesHurdlePercent ?? 40.0);
      setDefaultHardBuildRatePerSqm(profile.defaultHardBuildRatePerSqmZAR ?? 9800);
      setDefaultVatRegisteredDeveloper(profile.defaultVatRegisteredDeveloper ?? true);
      setMaxDay1Cash(profile.maxDay1CashZAR ?? 500000);
      setMinDscr(profile.minDscr ?? 1.20);
      setMarginalTaxRate(profile.marginalTaxRatePercent ?? 31.0);
      setCustomNodeBenchmarks(profile.customNodeBenchmarks || {});
      setAiProvider(nextProvider);
      setAiApiKey(ai?.apiKey || '');
      setAiModel(nextModel);
      setIsCustomAiModel(
        !(getProviderConfig(nextProvider).supportedModels as readonly string[]).includes(nextModel)
      );
      setLogoError(null);
      setValidationError(null);
    },
    []
  );

  // Re-sync local form state whenever Zustand updates externally (Refresh from Cloud, Reset Demo, Import JSON, Sign Out)
  useEffect(() => {
    if (!hasHydratedFormRef.current) {
      hasHydratedFormRef.current = true;
      return;
    }
    hydrateFormFromStore(investorProfile, aiSettings);
  }, [investorProfile, aiSettings, hydrateFormFromStore]);

  const [savedSuccess, setSavedSuccess] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Cloud Database Synchronization & Supabase Auth State
  const [currentUser, setCurrentUser] = useState<{ id: string; email?: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'forgot_password' | 'update_password'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [oauthSubmitting, setOauthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);

  // Sync execution state
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<MigrationResult | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);

  // Cloud hydration execution state
  const [isHydrating, setIsHydrating] = useState(false);
  const [hydrateFeedback, setHydrateFeedback] = useState<string | null>(null);
  const [hydrateError, setHydrateError] = useState<string | null>(null);

  // Synchronize active tab based on URL deep-link anchor
  const syncTabFromHash = () => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash.toLowerCase();
    let targetTab: SettingsTab | null = null;
    let targetElementId: string | null = null;

    if (hash.includes('settings-entity')) {
      targetTab = 'entity';
      targetElementId = 'settings-entity';
    } else if (hash.includes('settings-branding')) {
      targetTab = 'entity';
      targetElementId = 'settings-branding';
    } else if (hash.includes('settings-banking')) {
      targetTab = 'entity';
      targetElementId = 'settings-banking';
    } else if (hash.includes('settings-finance')) {
      targetTab = 'underwriting';
      targetElementId = 'settings-finance';
    } else if (hash.includes('settings-accountant')) {
      targetTab = 'underwriting';
      targetElementId = 'settings-accountant';
    } else if (hash.includes('settings-buybox')) {
      targetTab = 'underwriting';
      targetElementId = 'settings-buybox';
    } else if (hash.includes('settings-node-benchmarks')) {
      targetTab = 'underwriting';
      targetElementId = 'settings-node-benchmarks';
      setExpandNodeBenchmarks(true);
    } else if (hash.includes('settings-ai')) {
      targetTab = 'ai';
      targetElementId = 'settings-ai';
    }

    if (targetTab) {
      setActiveTab(targetTab);
      if (targetElementId) {
        setTimeout(() => {
          const el = document.getElementById(targetElementId!);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 100);
      }
    }
  };

  useEffect(() => {
    syncTabFromHash();
    window.addEventListener('hashchange', syncTabFromHash);
    return () => window.removeEventListener('hashchange', syncTabFromHash);
  }, []);

  useEffect(() => {
    // Check initial auth state
    supabase.auth.getUser().then(({ data: { user } }) => {
      setCurrentUser(user ? { id: user.id, email: user.email } : null);
      if (user?.email) {
        setEmail((prev) => (!prev || prev === 'invest@lmtrading.co.za' ? user.email! : prev));
      }
      setAuthLoading(false);
    });

    // Check for password recovery hash / parameters on mount and hashchange
    const checkRecoveryHash = () => {
      if (typeof window !== 'undefined') {
        const hash = window.location.hash || '';
        const search = window.location.search || '';
        if (
          hash.includes('type=recovery') ||
          hash.includes('recovery') ||
          (hash.includes('access_token') && hash.includes('type=recovery')) ||
          search.includes('reset_password=true') ||
          search.includes('type=recovery')
        ) {
          setAuthMode('update_password');
          setIsAuthExpanded(true);
          setAuthInfo('Password recovery session detected. Please enter your new password below.');
        } else if (
          actionParam === 'signin' ||
          actionParam === 'cloud' ||
          actionParam === 'publish_link' ||
          actionParam === 'unlock_auctions' ||
          actionParam === 'import_portfolio'
        ) {
          setIsAuthExpanded(true);
        }
      }
    };

    checkRecoveryHash();
    window.addEventListener('hashchange', checkRecoveryHash);

    // Subscribe to auth state updates
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setAuthMode('update_password');
        setIsAuthExpanded(true);
        setAuthError(null);
        setAuthInfo('Please set your new password below.');
      }
      setCurrentUser(session?.user ? { id: session.user.id, email: session.user.email } : null);
      if (session?.user?.email) {
        setEmail((prev) => (!prev || prev === 'invest@lmtrading.co.za' ? session.user.email! : prev));
      }
    });

    if (typeof localStorage !== 'undefined') {
      try {
        const ts = localStorage.getItem('cloud_sync_timestamp');
        if (ts) setLastSyncTime(ts);
      } catch {
        // Ignore storage access errors in restricted browsing contexts
      }
    }

    return () => {
      window.removeEventListener('hashchange', checkRecoveryHash);
      subscription.unsubscribe();
    };
  }, [actionParam]);

  // Auto-redirect signed-in users returning from gated actions
  // (works identically for Email/Password sign-in and Google OAuth callbacks).
  useEffect(() => {
    if (authLoading || !currentUser) return;
    const shouldAutoRedirect =
      actionParam === 'unlock_auctions' ||
      actionParam === 'import_portfolio' ||
      (actionParam === 'signin' && Boolean(returnToParam));
    if (!shouldAutoRedirect) return;
    if (hasRedirectedAfterAuthRef.current) return;
    hasRedirectedAfterAuthRef.current = true;
    const fallback = actionParam === 'unlock_auctions' ? '/auctions' : '/dashboard';
    const safeTarget = sanitizeInternalReturnTo(returnToParam, fallback);
    router.replace(safeTarget);
  }, [authLoading, currentUser, actionParam, returnToParam, router]);

  // Compute dirty changes state
  const isDirty = useMemo(() => {
    const baselineEmail =
      (!investorProfile.email || investorProfile.email === 'invest@lmtrading.co.za') &&
      currentUser?.email
        ? currentUser.email
        : investorProfile.email || '';
    const baselineAiProvider = aiSettings?.provider || 'anthropic';
    return (
      entityName !== (investorProfile.entityName || '') ||
      tradingAs !== (investorProfile.tradingAs || '') ||
      registrationOrId !== (investorProfile.registrationOrId || '') ||
      contactNumber !== (investorProfile.contactNumber || '') ||
      email !== baselineEmail ||
      website !== (investorProfile.website || '') ||
      physicalAddress !== (investorProfile.physicalAddress || '') ||
      bioSummary !== (investorProfile.bioSummary || '') ||
      logoBase64 !== (investorProfile.logoBase64 || '') ||
      bankName !== (investorProfile.bankName || '') ||
      accountHolder !== (investorProfile.accountHolder || '') ||
      accountNumber !== (investorProfile.accountNumber || '') ||
      accountType !== (investorProfile.accountType || 'Cheque / Current') ||
      branchCode !== (investorProfile.branchCode || '') ||
      swiftCode !== (investorProfile.swiftCode || '') ||
      remittanceInstructions !== (investorProfile.remittanceInstructions || '') ||
      defaultPrimeRate !== (investorProfile.defaultPrimeRatePercent ?? 10.75) ||
      defaultCommission !== (investorProfile.defaultAgentCommissionPercent ?? 5.0) ||
      defaultBondCancellationFee !== (investorProfile.defaultBondCancellationFeeZAR ?? DEFAULT_BOND_CANCELLATION_FEE_ZAR) ||
      defaultTaxEntity !== investorProfile.defaultTaxEntityType ||
      vatExemptAgent !== (investorProfile.vatExemptAgent ?? false) ||
      minNetYield !== (investorProfile.minNetYieldPercent ?? 8.0) ||
      minMonthlyCashflow !== (investorProfile.minMonthlyCashflowZAR ?? 1500) ||
      minNetRoi !== (investorProfile.minNetRoiPercent ?? 8.0) ||
      minFlipRoi !== (investorProfile.minFlipRoiPercent ?? 18.0) ||
      minDevPoc !== (investorProfile.minDevPocPercent ?? investorProfile.minDevelopmentPocPercent ?? 20.0) ||
      minDevYoc !== (investorProfile.minDevYocPercent ?? 12.0) ||
      defaultPreSalesHurdle !== (investorProfile.defaultPreSalesHurdlePercent ?? 40.0) ||
      defaultHardBuildRatePerSqm !== (investorProfile.defaultHardBuildRatePerSqmZAR ?? 9800) ||
      defaultVatRegisteredDeveloper !== (investorProfile.defaultVatRegisteredDeveloper ?? true) ||
      maxDay1Cash !== (investorProfile.maxDay1CashZAR ?? 500000) ||
      minDscr !== (investorProfile.minDscr ?? 1.20) ||
      marginalTaxRate !== (investorProfile.marginalTaxRatePercent ?? 31.0) ||
      JSON.stringify(customNodeBenchmarks) !== JSON.stringify(investorProfile.customNodeBenchmarks || {}) ||
      aiProvider !== baselineAiProvider ||
      aiApiKey !== (aiSettings?.apiKey || '') ||
      aiModel !== normalizeAiModel(aiSettings?.model, baselineAiProvider)
    );
  }, [
    investorProfile,
    aiSettings,
    currentUser,
    entityName,
    tradingAs,
    registrationOrId,
    contactNumber,
    email,
    website,
    physicalAddress,
    bioSummary,
    logoBase64,
    bankName,
    accountHolder,
    accountNumber,
    accountType,
    branchCode,
    swiftCode,
    remittanceInstructions,
    defaultPrimeRate,
    defaultCommission,
    defaultBondCancellationFee,
    defaultTaxEntity,
    vatExemptAgent,
    minNetYield,
    minMonthlyCashflow,
    minNetRoi,
    minFlipRoi,
    minDevPoc,
    minDevYoc,
    defaultPreSalesHurdle,
    defaultHardBuildRatePerSqm,
    defaultVatRegisteredDeveloper,
    maxDay1Cash,
    minDscr,
    marginalTaxRate,
    customNodeBenchmarks,
    aiProvider,
    aiApiKey,
    aiModel,
  ]);

  const handleDiscardChanges = () => {
    hydrateFormFromStore(investorProfile, aiSettings);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    setAuthSubmitting(true);
    try {
      if (authMode === 'signin') {
        if (authPassword.length < 8) {
          throw new Error('Password must be at least 8 characters.');
        }
        const { data, error } = await supabase.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (error) throw error;
        trackPrivacySafeEvent('user_signed_in', { method: 'email' });
        if (data.user?.id) {
          identifyAnalyticsUser(data.user.id);
        }
        setCurrentUser(data.user ? { id: data.user.id, email: data.user.email } : null);
        setAuthEmail('');
        setAuthPassword('');
      } else if (authMode === 'signup') {
        if (authPassword.length < 8) {
          throw new Error('Password must be at least 8 characters.');
        }
        const { data, error } = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
        });
        if (error) throw error;
        if (data.user) {
          trackPrivacySafeEvent('account_created', {
            method: 'email',
            requires_verification: !data.session,
          });
          if (typeof localStorage !== 'undefined' && data.user.id) {
            try {
              localStorage.setItem(`ph_signup_tracked_${data.user.id}`, 'true');
            } catch {
              // Ignore quota or restricted storage errors
            }
          }
          if (data.user.id) {
            identifyAnalyticsUser(data.user.id);
          }
        }
        if (data.user && !data.session) {
          setAuthInfo('Account created! If confirmation is enabled, please verify your email before syncing.');
          setCurrentUser(null);
        } else {
          setCurrentUser(data.user ? { id: data.user.id, email: data.user.email } : null);
        }
        setAuthEmail('');
        setAuthPassword('');
      } else if (authMode === 'forgot_password') {
        if (!authEmail.trim()) {
          throw new Error('Please enter your email address.');
        }
        const siteOrigin =
          process.env.NEXT_PUBLIC_SITE_URL ||
          (typeof window !== 'undefined' ? window.location.origin : '');
        const { error } = await supabase.auth.resetPasswordForEmail(authEmail.trim(), {
          redirectTo: `${siteOrigin}/settings#recovery`,
        });
        if (error) throw error;
        setAuthInfo(
          `Password reset link sent to "${authEmail.trim()}". Check your inbox (and spam folder) for instructions.`
        );
      } else if (authMode === 'update_password') {
        if (newPassword.length < 8) {
          throw new Error('New password must be at least 8 characters.');
        }
        if (newPassword !== confirmNewPassword) {
          throw new Error('Passwords do not match. Please verify both fields.');
        }
        const { data, error } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (error) throw error;
        setCurrentUser(data.user ? { id: data.user.id, email: data.user.email } : null);
        setAuthInfo('Password successfully updated! You are now signed in.');
        setAuthMode('signin');
        setNewPassword('');
        setConfirmNewPassword('');
        if (typeof window !== 'undefined' && window.location.hash) {
          window.history.replaceState(null, '', window.location.pathname);
        }
      }
    } catch (err: any) {
      if (
        err?.code === 'email_address_invalid' ||
        (err?.message?.toLowerCase().includes('email') && err?.message?.toLowerCase().includes('invalid'))
      ) {
        setAuthError(
          `Supabase's default mailer flagged "${authEmail}" (addresses containing words like "audit", "sponsor", or "admin" are treated as role accounts). Try using a standard personal email, or disable "Confirm email" in Supabase Auth settings.`
        );
      } else {
        setAuthError(err.message || 'Authentication failed');
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthInfo(null);
    setOauthSubmitting(true);
    try {
      const siteOrigin =
        process.env.NEXT_PUBLIC_SITE_URL ||
        (typeof window !== 'undefined' ? window.location.origin : '');
      let searchSuffix =
        typeof window !== 'undefined' && window.location.search ? window.location.search : '';
      if (!searchSuffix && (actionParam || returnToParam)) {
        const params = new URLSearchParams();
        if (actionParam) params.set('action', actionParam);
        if (returnToParam) params.set('returnTo', returnToParam);
        const encoded = params.toString();
        if (encoded) searchSuffix = `?${encoded}`;
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${siteOrigin}/settings${searchSuffix}`,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });
      if (error) throw error;
    } catch (err: any) {
      setAuthError(err?.message || 'Google Sign-In failed. Please try again.');
      setOauthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    markSignedOut();
    useManagedRentalsStore.getState().resetManagedPortfolio();
    useAccountantWorkbenchStore.getState().resetAccountantWorkbench();
    await supabase.auth.signOut();
    resetAnalyticsSession();
    syncAnalyticsStorageMode('local_only');
    resetPortfolioToDemoSilently();
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem('last_sync_user_id');
        localStorage.removeItem('cloud_sync_completed');
        localStorage.removeItem('cloud_sync_timestamp');
        localStorage.removeItem('sa_prop_hub_feedback_log');
      } catch {
        // Ignore storage errors on sign-out cleanup
      }
    }
    const freshState = usePortfolioStore.getState();
    hydrateFormFromStore(freshState.investorProfile, freshState.aiSettings);
    setCurrentUser(null);
    setLastSyncTime(null);
    setSyncResult(null);
    setSyncError(null);
    setHydrateFeedback(null);
    setHydrateError(null);
  };

  const handleRefreshFromCloud = async () => {
    setIsHydrating(true);
    setHydrateError(null);
    setHydrateFeedback(null);
    try {
      const result = await flushPendingPushThenHydrate();
      if (result.success) {
        if (result.hydrated) {
          const freshState = usePortfolioStore.getState();
          hydrateFormFromStore(freshState.investorProfile, freshState.aiSettings);
          setHydrateFeedback(
            result.hasNewLocalItems
              ? 'Portfolio hydrated from cloud & new local items synchronized!'
              : 'Portfolio successfully refreshed from cloud!'
          );
        } else {
          setHydrateFeedback('No cloud portfolio found for this account.');
        }
        if (typeof localStorage !== 'undefined') {
          try {
            const ts = localStorage.getItem('cloud_sync_timestamp');
            if (ts) setLastSyncTime(ts);
          } catch {
            // Ignore storage access errors
          }
        }
      } else {
        setHydrateError(result.error || 'Failed to refresh from cloud');
      }
    } catch (err: any) {
      setHydrateError(err?.message || 'An unexpected error occurred during cloud refresh');
    } finally {
      setIsHydrating(false);
    }
  };

  const handleSyncToCloud = async () => {
    setIsSyncing(true);
    setSyncError(null);
    setSyncResult(null);
    try {
      const result = await migrateToCloud({
        state: usePortfolioStore.getState(),
      });
      if (result.success) {
        setSyncResult(result);
        trackPrivacySafeEvent('cloud_sync_triggered', { status: 'synced' });
        if (typeof localStorage !== 'undefined') {
          try {
            const ts = localStorage.getItem('cloud_sync_timestamp');
            if (ts) setLastSyncTime(ts);
          } catch {
            // Ignore storage access errors
          }
        }
      } else {
        setSyncError(result.error || 'Failed to sync data to cloud');
        trackPrivacySafeEvent('cloud_sync_triggered', { status: 'error' });
        captureSanitizedError('CLOUD_SYNC_FAILED', { operation: 'manual_push' });
      }
    } catch (err: any) {
      setSyncError(err.message || 'An unexpected error occurred during sync');
      trackPrivacySafeEvent('cloud_sync_triggered', { status: 'error' });
      captureSanitizedError('CLOUD_SYNC_EXCEPTION', { operation: 'manual_push' });
    } finally {
      setIsSyncing(false);
    }
  };

  // Handle Logo Upload as Base64 with Canvas Downscaling Protection (PERF-04)
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setLogoError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setLogoError('Please upload an image file (PNG, JPG, SVG, or WEBP).');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > 1 * 1024 * 1024) {
      const fileSizeMB = (file.size / (1024 * 1024)).toFixed(2);
      setLogoError(`File size (${fileSizeMB}MB) exceeds the 1MB limit. Please upload a smaller image.`);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    try {
      const downscaled = await downscaleImage(file, 360, 100, 0.85);
      setLogoBase64(downscaled.dataUrl);
      setLogoError(null);
    } catch {
      // Fallback for vector formats or environments without canvas
      const reader = new FileReader();
      reader.onload = (event) => {
        const result = event.target?.result as string;
        const MAX_FALLBACK_LOGO_BASE64_LENGTH = 200 * 1024;
        if (!result || result.length > MAX_FALLBACK_LOGO_BASE64_LENGTH) {
          setLogoError(
            'Logo image exceeds the safe 200KB encoded storage limit. Please upload a smaller image or simplified SVG.'
          );
          if (fileInputRef.current) fileInputRef.current.value = '';
          return;
        }
        setLogoBase64(result);
        setLogoError(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveLogo = () => {
    setLogoBase64('');
    setLogoError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleBankSelect = (selectedBank: string) => {
    setBankName(selectedBank);
    const preset = SOUTH_AFRICAN_BANKS.find((b) => b.name === selectedBank);
    if (preset) {
      setBranchCode(preset.universalBranchCode);
    }
  };

  // Universal Save handler: validates, updates Zustand store, stamps settingsSavedAt, and flushes via auto-sync
  const handleSave = (e?: React.FormEvent) => {
    if (e && e.preventDefault) {
      e.preventDefault();
    }

    setValidationError(null);
    const trimmedEntity = entityName.trim();
    const trimmedReg = registrationOrId.trim();
    const trimmedPhone = contactNumber.trim();
    const trimmedEmail = email.trim();

    if (!trimmedEntity) {
      setValidationError('Please enter your Sole Proprietor / Legal Entity Name before saving.');
      return;
    }
    if (!trimmedReg) {
      setValidationError('Please enter your CIPC Company Registration or SA National ID before saving.');
      return;
    }
    if (!trimmedPhone) {
      setValidationError('Please enter your Contact Phone Number before saving.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setValidationError('Please enter a valid Official Email Address before saving.');
      return;
    }
    if (!Number.isFinite(defaultPrimeRate) || defaultPrimeRate < 0 || defaultPrimeRate > 40) {
      setValidationError('Default SA Prime Lending Rate must be between 0% and 40%.');
      return;
    }
    if (!Number.isFinite(defaultCommission) || defaultCommission < 0 || defaultCommission > 25) {
      setValidationError('Default Exit Agent Sales Commission must be between 0% and 25%.');
      return;
    }
    if (!Number.isFinite(marginalTaxRate) || marginalTaxRate < 0 || marginalTaxRate > 60) {
      setValidationError('Marginal Tax Rate must be between 0% and 60%.');
      return;
    }
    if (!Number.isFinite(minDscr) || minDscr < 0) {
      setValidationError('Minimum DSCR must be 0 or greater.');
      return;
    }

    const trimmedWebsite = website.trim();
    const normalizedWebsite =
      trimmedWebsite && !/^https?:\/\//i.test(trimmedWebsite)
        ? `https://${trimmedWebsite}`
        : trimmedWebsite;
    if (normalizedWebsite !== website) {
      setWebsite(normalizedWebsite);
    }

    const nowIso = new Date().toISOString();
    const resolvedAccountHolder = accountHolder || trimmedEntity;
    if (resolvedAccountHolder !== accountHolder) {
      setAccountHolder(resolvedAccountHolder);
    }

    const overrideSignals = diffCommittedNodeBenchmarkOverrides(
      investorProfile.customNodeBenchmarks,
      customNodeBenchmarks
    );

    updateInvestorProfile({
      entityName: trimmedEntity,
      tradingAs,
      registrationOrId: trimmedReg,
      contactNumber: trimmedPhone,
      email: trimmedEmail,
      website: normalizedWebsite,
      physicalAddress,
      logoBase64,
      bioSummary,
      bankName,
      accountHolder: resolvedAccountHolder,
      accountNumber,
      accountType,
      branchCode,
      swiftCode,
      remittanceInstructions,
      defaultPrimeRatePercent: defaultPrimeRate,
      defaultAgentCommissionPercent: defaultCommission,
      defaultBondCancellationFeeZAR: defaultBondCancellationFee,
      defaultTaxEntityType: defaultTaxEntity,
      vatExemptAgent,
      minNetYieldPercent: minNetYield,
      minMonthlyCashflowZAR: minMonthlyCashflow,
      minNetRoiPercent: minNetRoi,
      minFlipRoiPercent: minFlipRoi,
      minDevPocPercent: minDevPoc,
      minDevelopmentPocPercent: minDevPoc,
      minDevYocPercent: minDevYoc,
      defaultPreSalesHurdlePercent: defaultPreSalesHurdle,
      defaultHardBuildRatePerSqmZAR: defaultHardBuildRatePerSqm,
      defaultVatRegisteredDeveloper,
      maxDay1CashZAR: maxDay1Cash,
      minDscr: minDscr,
      marginalTaxRatePercent: marginalTaxRate,
      customNodeBenchmarks,
      settingsSavedAt: nowIso,
    });

    for (const signal of overrideSignals) {
      trackPrivacySafeEvent('node_benchmark_overridden', {
        nodeId: signal.nodeId,
        field: signal.field,
        direction: signal.direction,
      });
    }

    updateAiSettings({
      provider: aiProvider,
      apiKey: aiApiKey.trim(),
      model: aiModel,
    });

    // Auto-complete Step 0 onboarding checklist items
    const store = usePortfolioStore.getState();
    const completedGuideSteps = store.completedGuideSteps;
    const toggleGuideStep = store.toggleGuideStep;
    ['settings-entity-branding', 'settings-finance-defaults', 'settings-buy-box', 'settings-node-benchmarks'].forEach((stepId) => {
      if (!completedGuideSteps.includes(stepId)) {
        toggleGuideStep(stepId);
      }
    });

    if (currentUser?.id) {
      void pushNow();
    }

    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3500);
  };

  // AI Provider & Key Configuration
  const currentProviderConfig = useMemo(() => {
    return getProviderConfig(aiProvider);
  }, [aiProvider]);

  // AI API Key validation check
  const apiKeyValidationState = useMemo(() => {
    return validateApiKeyFormat(aiProvider, aiApiKey);
  }, [aiProvider, aiApiKey]);

  const handleProviderChange = (newProvider: 'anthropic' | 'google') => {
    setAiProvider(newProvider);
    const newConfig = getProviderConfig(newProvider);
    if (!(newConfig.supportedModels as readonly string[]).includes(aiModel)) {
      setAiModel(newConfig.defaultModel);
      setIsCustomAiModel(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <TopHeader
        title="Investor Profile & Settings"
        subtitle="Manage entity details, custom branding logo, and acquisition baseline parameters"
        actionButton={
          <button
            onClick={handleSave}
            className="relative inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-2 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Profile &amp; Settings</span>
            {isDirty && (
              <span
                className="w-2 h-2 rounded-full bg-amber-400 ml-0.5"
                title="Unsaved changes pending"
              />
            )}
          </button>
        }
      />

      <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-5xl w-full mx-auto">
        {/* Validation Error Alert */}
        {validationError && (
          <div
            role="alert"
            data-testid="settings-validation-error"
            className="bg-rose-50 border border-rose-200 text-rose-900 px-4 py-3 rounded-xl shadow-xs flex items-center justify-between gap-3 text-xs font-medium animate-in fade-in"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{validationError}</span>
            </div>
            <button
              type="button"
              onClick={() => setValidationError(null)}
              className="text-rose-600 hover:text-rose-800 font-bold cursor-pointer"
              aria-label="Dismiss validation error"
            >
              &times;
            </button>
          </div>
        )}

        {/* Saved Toast Alert */}
        {savedSuccess && (
          <div className="bg-emerald-900 text-white px-4 py-3 rounded-xl shadow-md flex items-center justify-between text-xs font-medium animate-in fade-in">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Investor profile and default metrics saved successfully! Pitch proposals will now reflect this branding.</span>
            </div>
            <Link
              href="/proposal"
              className="text-emerald-200 underline hover:text-white font-semibold"
            >
              View Updated Proposal Deck
            </Link>
          </div>
        )}

        {/* Publish Link Guidance Banner */}
        <PublishLinkGuidanceBanner
          action={actionParam}
          returnTo={returnToParam}
          currentUser={currentUser}
        />

        {/* SA Auctions Unlock Guidance Banner */}
        {actionParam === 'unlock_auctions' && !currentUser && (
          <div
            data-testid="unlock-auctions-guidance-banner"
            className="bg-amber-50 border border-amber-200 rounded-xl p-4 sm:p-5 text-xs text-slate-900 flex items-start sm:items-center gap-3 animate-in fade-in"
          >
            <div className="p-2 bg-amber-100 text-amber-800 rounded-lg shrink-0">
              <Gavel className="w-5 h-5" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <h3 className="font-bold text-sm text-slate-900">
                Unlock SA Auctions Directory
              </h3>
              <p className="text-amber-900">
                Sign in or continue with Google below to view live weekly South African Sheriff Sales in Execution and Public Auctions. You will be redirected straight back to SA Auctions after signing in.
              </p>
            </div>
          </div>
        )}

        {/* Portfolio Import Guidance Banner */}
        {actionParam === 'import_portfolio' && !currentUser && (
          <div
            data-testid="import-portfolio-guidance-banner"
            className="bg-amber-50 border border-amber-200 rounded-xl p-4 sm:p-5 text-xs text-slate-900 flex items-start sm:items-center gap-3 animate-in fade-in"
          >
            <div className="p-2 bg-amber-100 text-amber-800 rounded-lg shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <h3 className="font-bold text-sm text-slate-900">
                Sign In to Import &amp; Back Up Your Portfolio
              </h3>
              <p className="text-amber-900">
                Sign in or continue with Google below to unlock bulk spreadsheet imports and JSON restores backed up safely in the cloud. You will be redirected straight back after signing in.
              </p>
            </div>
          </div>
        )}

        {/* Compact Cloud Database Synchronization Bar */}
        <div
          data-testid="cloud-sync-card"
          className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 bg-sky-50 rounded-lg text-sky-600 shrink-0">
                <Cloud className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    Cloud Database Synchronization
                  </h2>
                  <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 px-2 py-0.5 rounded border border-sky-200">
                    Multi-Device Sync
                  </span>
                </div>
                <p className="text-xs text-slate-500 truncate">
                  Back up and sync your portfolio across desktop and mobile.{' '}
                  <Link
                    href="/privacy"
                    className="text-emerald-700 hover:text-emerald-800 underline font-semibold"
                  >
                    Privacy &amp; POPIA Policy
                  </Link>
                  {' • '}
                  <Link
                    href="/terms"
                    className="text-emerald-700 hover:text-emerald-800 underline font-semibold"
                  >
                    Terms &amp; Conditions
                  </Link>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {authMode === 'update_password' ? (
                <span
                  data-testid="recovery-mode-badge"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200"
                >
                  <Key className="w-3.5 h-3.5 text-amber-600" />
                  Password Recovery Mode
                </span>
              ) : currentUser ? (
                <span
                  data-testid="cloud-status-badge"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Cloud Connected
                </span>
              ) : (
                <>
                  <span
                    data-testid="local-mode-badge"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200"
                  >
                    <DbIcon className="w-3.5 h-3.5" />
                    Local Storage Only
                  </span>
                  <button
                    type="button"
                    data-testid="google-oauth-header-btn"
                    onClick={handleGoogleSignIn}
                    disabled={oauthSubmitting || authSubmitting}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60 text-slate-800 border border-slate-300 shadow-2xs transition-colors cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    <span>{oauthSubmitting ? 'Redirecting...' : 'Continue with Google'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="toggle-cloud-auth-btn"
                    onClick={() => setIsAuthExpanded(!isAuthExpanded)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 transition-colors cursor-pointer"
                  >
                    <span>{isAuthExpanded ? 'Collapse Form' : 'Sign In / Enable Cloud Sync'}</span>
                    {isAuthExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Sync Success Feedback Banner */}
          {syncResult && (
            <div
              data-testid="sync-success-banner"
              className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-4 text-xs space-y-2 animate-in fade-in"
            >
              <div className="flex items-center gap-2 font-bold text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Cloud Portfolio Migration Complete!</span>
              </div>
              <p className="text-emerald-700">
                All local portfolio records were successfully backed up and synchronized to your private cloud database schema.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-emerald-200/60 font-medium text-emerald-800 text-[11px]">
                <div>• Profile: {syncResult.counts.profile}</div>
                <div>• Rentals: {syncResult.counts.properties}</div>
                <div>• Flips: {syncResult.counts.flips}</div>
                <div>• Developments: {syncResult.counts.developments}</div>
                <div>• BOQ Items: {syncResult.counts.boqItems}</div>
                <div>• Funding: {syncResult.counts.fundingSources}</div>
                <div>• Opportunities: {syncResult.counts.opportunities}</div>
                <div>• Tasks: {syncResult.counts.tasks}</div>
                <div>• Suppliers: {syncResult.counts.suppliers}</div>
              </div>
            </div>
          )}

          {/* Sync Error Feedback Banner */}
          {syncError && (
            <div
              data-testid="sync-error-banner"
              className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl p-4 text-xs flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">Synchronization Failed</span>
                <span className="text-rose-700">{syncError}</span>
              </div>
            </div>
          )}

          {/* Hydrate Feedback Banners */}
          {hydrateFeedback && (
            <div
              data-testid="hydrate-success-banner"
              className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-4 text-xs flex items-start gap-2.5 animate-in fade-in"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">Cloud Refresh Complete</span>
                <span className="text-emerald-700">{hydrateFeedback}</span>
              </div>
            </div>
          )}

          {hydrateError && (
            <div
              data-testid="hydrate-error-banner"
              className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl p-4 text-xs flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">Cloud Refresh Failed</span>
                <span className="text-rose-700">{hydrateError}</span>
              </div>
            </div>
          )}

          {/* Auth Feedback Banners */}
          {authError && (
            <div
              data-testid="auth-error-banner"
              className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl p-4 text-xs flex items-start gap-2.5 animate-in fade-in"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">Authentication Notice</span>
                <span className="text-rose-700">{authError}</span>
              </div>
            </div>
          )}

          {authInfo && (
            <div
              data-testid="auth-info-banner"
              className="bg-slate-50 border border-slate-200 text-slate-900 rounded-xl p-4 text-xs flex items-start gap-2.5 animate-in fade-in"
            >
              <Info className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">Authentication Notice</span>
                <span className="text-slate-700">{authInfo}</span>
              </div>
            </div>
          )}

          {authMode === 'update_password' ? (
            /* Set New Password View (Active Recovery Session / Direct Change) */
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Key className="w-4 h-4 text-emerald-600" />
                  <div>
                    <h3 className="font-bold text-slate-900 text-xs">Set New Password</h3>
                    <p className="text-[11px] text-slate-500">
                      {currentUser?.email
                        ? `Enter a new secure password (minimum 8 characters) for ${currentUser.email}.`
                        : 'Enter a new secure password (minimum 8 characters).'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    {currentUser ? 'Active Recovery Session' : 'Password Recovery'}
                  </span>
                  {currentUser && (
                    <button
                      type="button"
                      data-testid="cancel-update-password-btn"
                      onClick={() => {
                        setAuthMode('signin');
                        setAuthError(null);
                        setAuthInfo(null);
                        setNewPassword('');
                        setConfirmNewPassword('');
                        if (typeof window !== 'undefined' && window.location.hash) {
                          window.history.replaceState(null, '', window.location.pathname);
                        }
                      }}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
                    >
                      <ArrowLeft className="w-3 h-3" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">New Password</label>
                      <span className="text-[10px] text-slate-400 font-normal">Min. 8 characters</span>
                    </div>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="password"
                        required
                        minLength={8}
                        data-testid="new-password-input"
                        placeholder="Min. 8 characters"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:ring-1 focus:ring-emerald-500 font-medium bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">Confirm New Password</label>
                      <span className="text-[10px] text-slate-400 font-normal">Must match</span>
                    </div>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="password"
                        required
                        minLength={8}
                        data-testid="confirm-new-password-input"
                        placeholder="Re-enter new password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:ring-1 focus:ring-emerald-500 font-medium bg-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-slate-100">
                  <p className="text-[11px] text-slate-500">
                    Must be at least 8 characters. You will remain signed in upon saving.
                  </p>

                  <button
                    type="submit"
                    data-testid="save-new-password-btn"
                    disabled={authSubmitting}
                    className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-slate-300 text-white font-bold py-2 px-5 rounded-lg shadow-sm text-xs transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{authSubmitting ? 'Saving Password...' : 'Save New Password & Sign In'}</span>
                  </button>
                </div>
              </form>
            </div>
          ) : currentUser ? (
            /* Authenticated View */
            <div className="pt-2 border-t border-slate-100">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-emerald-600" />
                    <span>Logged in as: <strong className="text-slate-900 font-bold">{currentUser.email}</strong></span>
                  </div>
                  <div className="text-slate-500 text-[11px] mt-0.5">
                    Last Cloud Sync:{' '}
                    {lastSyncTime ? (
                      <span className="font-semibold text-slate-700">{new Date(lastSyncTime).toLocaleString('en-ZA')}</span>
                    ) : (
                      <span className="italic">Not synced yet</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    data-testid="change-password-btn"
                    onClick={() => {
                      setAuthMode('update_password');
                      setAuthError(null);
                      setAuthInfo(null);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold text-xs transition-colors cursor-pointer"
                  >
                    <Key className="w-3.5 h-3.5 text-slate-500" />
                    Change Password
                  </button>

                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 font-semibold text-xs transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>

                  <button
                    type="button"
                    data-testid="refresh-cloud-btn"
                    onClick={handleRefreshFromCloud}
                    disabled={isHydrating || isSyncing}
                    className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 disabled:bg-slate-300 text-white font-bold px-4 py-2 rounded-lg shadow-sm text-xs transition-colors cursor-pointer"
                  >
                    <Cloud className={`w-3.5 h-3.5 ${isHydrating ? 'animate-spin' : ''}`} />
                    {isHydrating ? 'Refreshing...' : 'Refresh from Cloud'}
                  </button>

                  <button
                    type="button"
                    data-testid="sync-cloud-btn"
                    onClick={handleSyncToCloud}
                    disabled={isSyncing || isHydrating}
                    className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-slate-300 text-white font-bold px-4 py-2 rounded-lg shadow-sm text-xs transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    {isSyncing ? 'Syncing...' : 'Sync Local Data to Cloud'}
                  </button>
                </div>
              </div>
            </div>
          ) : isAuthExpanded ? (
            /* Unauthenticated Expanded View (Inline Auth Controls) */
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-slate-800">
                  Optional Cloud Sync: Sign in is strictly optional.
                </p>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Your property portfolios, deals, and finances operate completely offline in your browser&apos;s Local Storage without requiring an account. To enable multi-tenant cloud storage, backup, or team sharing, sign in or register below.
                </p>
              </div>

              {/* Mode Switcher for Sign In / Sign Up */}
              {(authMode === 'signin' || authMode === 'signup') && (
                <div className="bg-slate-100 p-1 rounded-lg inline-flex gap-1 text-xs font-semibold">
                  <button
                    type="button"
                    data-testid="auth-mode-signin"
                    onClick={() => { setAuthMode('signin'); setAuthError(null); }}
                    className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                      authMode === 'signin' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    data-testid="auth-mode-signup"
                    onClick={() => { setAuthMode('signup'); setAuthError(null); }}
                    className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                      authMode === 'signup' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Create Account
                  </button>
                </div>
              )}

              {/* Forgot Password Header */}
              {authMode === 'forgot_password' && (
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Key className="w-4 h-4 text-emerald-600" />
                    <div>
                      <h3 className="font-bold text-slate-900 text-xs">Reset Your Password</h3>
                      <p className="text-[11px] text-slate-500">
                        Enter your email address to receive a secure recovery link.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="back-to-signin-btn"
                    onClick={() => {
                      setAuthMode('signin');
                      setAuthError(null);
                      setAuthInfo(null);
                    }}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Sign In</span>
                  </button>
                </div>
              )}

              {/* Inline Auth Form: Sign In / Create Account */}
              {(authMode === 'signin' || authMode === 'signup') && (
                <div className="space-y-4">
                  {/* Primary Single Sign-On: Continue with Google */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      data-testid="google-oauth-btn"
                      onClick={handleGoogleSignIn}
                      disabled={oauthSubmitting || authSubmitting}
                      className="w-full inline-flex items-center justify-center gap-2.5 bg-white hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60 text-slate-800 font-bold py-2.5 px-4 rounded-xl border border-slate-300 shadow-2xs text-xs transition-colors cursor-pointer"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                      <span>{oauthSubmitting ? 'Redirecting to Google...' : 'Continue with Google'}</span>
                    </button>

                    <div className="relative flex items-center py-1">
                      <div className="grow border-t border-slate-200" />
                      <span className="shrink-0 mx-3 text-[11px] font-medium text-slate-400">
                        or continue with email &amp; password
                      </span>
                      <div className="grow border-t border-slate-200" />
                    </div>
                  </div>

                  <form onSubmit={handleAuthSubmit} className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Email Address</label>
                      <div className="relative">
                        <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="email"
                          required
                          placeholder="investor@example.co.za"
                          value={authEmail}
                          onChange={(e) => setAuthEmail(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:ring-1 focus:ring-emerald-500 font-medium bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">Password</label>
                        <span className="text-[10px] text-slate-400 font-normal">Min. 8 characters</span>
                      </div>
                      <div className="relative">
                        <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="password"
                          required
                          minLength={8}
                          data-testid="auth-password-input"
                          placeholder="Min. 8 characters"
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:ring-1 focus:ring-emerald-500 font-medium bg-white"
                        />
                      </div>
                      {authMode === 'signin' && (
                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            data-testid="forgot-password-link"
                            onClick={() => {
                              setAuthMode('forgot_password');
                              setAuthError(null);
                              setAuthInfo(null);
                            }}
                            className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                          >
                            Forgot password?
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <p className="text-[11px] text-slate-500">
                      {authMode === 'signin'
                        ? 'Sign in to access your Supabase multi-tenant cloud portfolio.'
                        : 'Creates your private Supabase user account to begin syncing.'}
                    </p>

                    <button
                      type="submit"
                      disabled={authSubmitting}
                      className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-slate-300 text-white font-bold py-2 px-5 rounded-lg shadow-sm text-xs transition-colors cursor-pointer"
                    >
                      {authMode === 'signin' ? (
                        <>
                          <LogIn className="w-4 h-4" />
                          <span>{authSubmitting ? 'Signing In...' : 'Sign In'}</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-4 h-4" />
                          <span>{authSubmitting ? 'Creating Account...' : 'Create Account'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
                </div>
              )}

              {/* Inline Auth Form: Forgot Password */}
              {authMode === 'forgot_password' && (
                <form onSubmit={handleAuthSubmit} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Account Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="email"
                        required
                        data-testid="forgot-password-email-input"
                        placeholder="investor@example.co.za"
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:ring-1 focus:ring-emerald-500 font-medium bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <p className="text-[11px] text-slate-500">
                      We will email you a password recovery link.
                    </p>

                    <button
                      type="submit"
                      data-testid="send-reset-link-btn"
                      disabled={authSubmitting}
                      className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-slate-300 text-white font-bold py-2 px-5 rounded-lg shadow-sm text-xs transition-colors cursor-pointer"
                    >
                      <Key className="w-4 h-4" />
                      <span>{authSubmitting ? 'Sending...' : 'Send Recovery Link'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : null}
        </div>

        {/* 3-Tab Foundation Workspace Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="inline-flex p-1 bg-slate-100 rounded-xl gap-1 text-xs font-semibold overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => {
                setActiveTab('entity');
                setShowAllSections(false);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                !showAllSections && activeTab === 'entity'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Entity, Banking &amp; Branding</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('underwriting');
                setShowAllSections(false);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                !showAllSections && activeTab === 'underwriting'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Target className="w-3.5 h-3.5 text-indigo-600" />
              <span>Underwriting, Buy Box &amp; SARS Tax</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('ai');
                setShowAllSections(false);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                !showAllSections && activeTab === 'ai'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>AI Extraction (Optional)</span>
            </button>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              data-testid="view-mode-toggle"
              onClick={() => setShowAllSections(!showAllSections)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                showAllSections
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {showAllSections ? '✓ Showing All Sections' : 'Show All Sections'}
            </button>
          </div>
        </div>

        <form onSubmit={handleSave} noValidate className="space-y-6">
          {/* TAB 1: Entity, Banking & Branding */}
          {(showAllSections || activeTab === 'entity') && (
            <div className="space-y-6 animate-in fade-in duration-150">
              {/* Section 1: Entity & Legal Representation */}
              <div
                id="settings-entity"
                data-sensitive="true"
                className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-emerald-50 rounded-lg text-emerald-700">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Entity &amp; Legal Representation</h2>
                      <p className="text-xs text-slate-500">
                        Used across generated lender proposals, contracts, and confidentiality memorandums.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 self-start sm:self-auto">
                    Powers ➔ Proposal Generator
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Sole Proprietor / Legal Entity Name *
                    </label>
                    <input
                      type="text"
                      name="organization"
                      autoComplete="organization"
                      required
                      placeholder="e.g. L&M Property Investments (Pty) Ltd"
                      value={entityName}
                      onChange={(e) => setEntityName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-medium text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Trading Name / Brand (Optional)
                    </label>
                    <input
                      type="text"
                      name="tradingAs"
                      autoComplete="organization"
                      placeholder="e.g. L&M Trading & Capital"
                      value={tradingAs}
                      onChange={(e) => setTradingAs(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      CIPC Company Reg / SA National ID *
                    </label>
                    <input
                      type="text"
                      name="cipcOrId"
                      autoComplete="off"
                      required
                      placeholder="e.g. 2022/498211/07 or 8501015021088"
                      value={registrationOrId}
                      onChange={(e) => setRegistrationOrId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-mono text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Contact Phone Number *
                    </label>
                    <input
                      type="tel"
                      name="tel"
                      autoComplete="tel"
                      required
                      placeholder="e.g. +27 82 890 4321"
                      value={contactNumber}
                      onChange={(e) => setContactNumber(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Official Email Address *
                    </label>
                    <input
                      type="email"
                      name="email"
                      autoComplete="email"
                      required
                      placeholder="e.g. invest@lmtrading.co.za"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Website / Investor Portal URL
                    </label>
                    <input
                      type="url"
                      name="url"
                      autoComplete="url"
                      placeholder="e.g. https://www.lmtrading.co.za"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Physical / Office Address (South Africa)
                  </label>
                  <input
                    type="text"
                    name="street-address"
                    autoComplete="street-address"
                    placeholder="e.g. Suite 402, The Boulevard Office Park, Searle St, Woodstock, Cape Town"
                    value={physicalAddress}
                    onChange={(e) => setPhysicalAddress(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 text-slate-900"
                  />
                </div>
              </div>

              {/* Section 2: Logo Upload & Bio Summary */}
              <div id="settings-branding" className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-slate-100 rounded-lg text-slate-700">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Custom Brand Logo &amp; Investor Bio</h2>
                      <p className="text-xs text-slate-500">
                        Brand your pitch decks and summarize your track record for private funders.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-full border border-slate-200 self-start sm:self-auto">
                    Powers ➔ Pitch Decks
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
                  {/* Compact Logo Preview & Upload */}
                  <div className="space-y-2.5">
                    <label className="block font-semibold text-slate-700">Investor / Syndicate Logo</label>
                    
                    <div className="border-2 border-dashed border-slate-200 rounded-xl p-3 flex flex-col items-center justify-center text-center bg-slate-50 min-h-[110px]">
                      {logoBase64 ? (
                        <div className="space-y-2 w-full flex flex-col items-center">
                          <div className="max-h-20 max-w-full p-1.5 bg-white rounded-lg border border-slate-200 shadow-2xs flex items-center justify-center">
                            <img
                              src={logoBase64}
                              alt="Investor Logo Preview"
                              className="max-h-16 max-w-[160px] object-contain"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={handleRemoveLogo}
                            className="text-rose-600 hover:text-rose-700 font-semibold text-xs flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove Logo
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="w-9 h-9 rounded-lg bg-slate-200 text-slate-500 flex items-center justify-center mx-auto">
                            <Building2 className="w-5 h-5 text-slate-400" />
                          </div>
                          <p className="text-slate-500 text-[11px]">
                            PNG, JPG, or SVG (Max 1MB)
                          </p>
                        </div>
                      )}
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                      id="logo-file-input"
                    />

                    <label
                      htmlFor="logo-file-input"
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer transition-colors text-xs"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{logoBase64 ? 'Replace Logo' : 'Upload Logo File'}</span>
                    </label>

                    {logoError && (
                      <div
                        data-testid="logo-upload-error"
                        className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs flex items-start gap-2 animate-in fade-in"
                      >
                        <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                        <span>{logoError}</span>
                      </div>
                    )}
                  </div>

                  {/* Bio Summary Text Area */}
                  <div className="md:col-span-2 space-y-2">
                    <label className="block font-semibold text-slate-700">
                      Investor / Firm Background &amp; Track Record Summary
                    </label>
                    <p className="text-[11px] text-slate-500">
                      This narrative is embedded dynamically in the Executive Opportunity section of pitch proposals.
                    </p>
                    <textarea
                      rows={5}
                      value={bioSummary}
                      onChange={(e) => setBioSummary(e.target.value)}
                      placeholder="Describe your property acquisition strategy, local geographic focus, prior exits, and risk mitigation methodologies..."
                      className="w-full text-xs p-3 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 leading-relaxed resize-none text-slate-900"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Banking & Remittance Details */}
              <div
                id="settings-banking"
                data-sensitive="true"
                className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-emerald-50 rounded-lg text-emerald-700">
                      <CreditCard className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Banking &amp; Remittance Details</h2>
                      <p className="text-xs text-slate-500">
                        Account information displayed on monthly tenant statements, tax invoices, and payment receipts.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 self-start sm:self-auto">
                    Powers ➔ Tenant Statements
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                  {/* Bank Selection */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Bank Name (South Africa) *
                    </label>
                    <div className="space-y-1.5">
                      <select
                        value={
                          isCustomBank
                            ? 'Other'
                            : SOUTH_AFRICAN_BANKS.some((b) => b.name === bankName)
                              ? bankName
                              : bankName
                                ? 'Other'
                                : ''
                        }
                        onChange={(e) => {
                          if (e.target.value === 'Other') {
                            setIsCustomBank(true);
                            setBankName('');
                            setBranchCode('');
                          } else {
                            setIsCustomBank(false);
                            handleBankSelect(e.target.value);
                            if (e.target.value === '') {
                              setBranchCode('');
                            }
                          }
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 bg-white text-slate-900 font-medium"
                      >
                        <option value="">Select a South African Bank...</option>
                        {SOUTH_AFRICAN_BANKS.map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.name} ({b.universalBranchCode})
                          </option>
                        ))}
                        <option value="Other">Other / Custom Bank</option>
                      </select>

                      {(isCustomBank ||
                        (Boolean(bankName) &&
                          !SOUTH_AFRICAN_BANKS.some((b) => b.name === bankName))) && (
                        <input
                          type="text"
                          placeholder="Enter custom bank name"
                          value={bankName}
                          onChange={(e) => setBankName(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 text-slate-900"
                        />
                      )}
                    </div>
                  </div>

                  {/* Account Holder */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Account Holder / Beneficiary Name *
                    </label>
                    <input
                      type="text"
                      placeholder={entityName || 'e.g. L&M Property Investments (Pty) Ltd'}
                      value={accountHolder}
                      onChange={(e) => setAccountHolder(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 text-slate-900 font-medium"
                    />
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Defaults to entity name if left blank
                    </span>
                  </div>

                  {/* Account Number */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Account Number *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 62891044321"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-mono text-slate-900 font-bold"
                    />
                  </div>

                  {/* Account Type */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Account Type *
                    </label>
                    <select
                      value={accountType}
                      onChange={(e) => setAccountType(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 bg-white text-slate-900 font-medium"
                    >
                      {ACCOUNT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Branch Code */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Branch / Clearing Code *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 250655"
                      value={branchCode}
                      onChange={(e) => setBranchCode(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-mono text-slate-900 font-bold"
                    />
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Universal electronic code (auto-filled on bank selection)
                    </span>
                  </div>

                  {/* SWIFT / BIC Code (Optional) */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      SWIFT / BIC Code (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. FIRNZAJJ"
                      value={swiftCode}
                      onChange={(e) => setSwiftCode(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 font-mono text-slate-900"
                    />
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Required only for international cross-border EFTs
                    </span>
                  </div>
                </div>

                {/* Custom Remittance Instructions */}
                <div className="pt-2 border-t border-slate-100">
                  <label className="block font-semibold text-slate-700 mb-1 text-xs">
                    Custom Remittance Instructions / Payment Terms Note
                  </label>
                  <textarea
                    rows={2}
                    value={remittanceInstructions}
                    onChange={(e) => setRemittanceInstructions(e.target.value)}
                    placeholder="e.g. Please use the statement payment reference as your bank beneficiary reference. Email POP to invest@lmtrading.co.za."
                    className="w-full text-xs p-2.5 border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500 leading-relaxed resize-none text-slate-900"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Printed beneath bank account details on generated statements and PDF invoices.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Underwriting, Buy Box & SARS Tax */}
          {(showAllSections || activeTab === 'underwriting') && (
            <div className="space-y-6 animate-in fade-in duration-150">
              {/* Section 4: Default Financial & Acquisition Metrics */}
              <div id="settings-finance" className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-amber-50 rounded-lg text-amber-700">
                      <Coins className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Default Financial &amp; Acquisition Metrics</h2>
                      <p className="text-xs text-slate-500">
                        Baseline assumptions auto-populated into the Opportunity Analyzer and Deal Evaluators.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200 self-start sm:self-auto">
                    Powers ➔ Opportunity Analyzer
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Default SA Prime Lending Rate
                    </label>
                    <p className="text-[10px] text-slate-400 mb-2">SARB baseline prime repo indicator</p>
                    <div className="flex items-center">
                      <input
                        type="number"
                        name="defaultPrimeRate"
                        autoComplete="off"
                        min="0"
                        step="any"
                        value={defaultPrimeRate}
                        onChange={(e) => setDefaultPrimeRate(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-900 bg-white"
                      />
                      <span className="ml-1.5 font-bold text-slate-600">%</span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Default Exit Agent Sales Commission
                    </label>
                    <p className="text-[10px] text-slate-400 mb-2">Standard estate agency exit percentage</p>
                    <div className="flex items-center mb-2">
                      <input
                        type="number"
                        name="defaultCommission"
                        autoComplete="off"
                        min="0"
                        step="any"
                        value={defaultCommission}
                        onChange={(e) => setDefaultCommission(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-900 bg-white"
                      />
                      <span className="ml-1.5 font-bold text-slate-600">%</span>
                    </div>
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={vatExemptAgent}
                        onChange={(e) => setVatExemptAgent(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500 h-3.5 w-3.5"
                      />
                      <span className="font-medium">Agency is VAT-Exempt (no 1.15x VAT)</span>
                    </label>
                  </div>

                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Default Bond Cancellation Legal Fee
                    </label>
                    <p className="text-[10px] text-slate-400 mb-2">
                      Includes LSSA base cancellation tariff, Deeds Office cancellation levy, bank instruction fee &amp; 15% VAT
                    </p>
                    <div className="flex items-center">
                      <span className="mr-1.5 font-bold text-slate-600">R</span>
                      <input
                        type="number"
                        name="defaultBondCancellationFee"
                        autoComplete="off"
                        min="0"
                        step="any"
                        value={defaultBondCancellationFee}
                        onChange={(e) => setDefaultBondCancellationFee(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-900 bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Unified SARS Tax Treatment Controls */}
                <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                      <Shield className="w-4 h-4 text-slate-700" />
                      SARS Income Tax Treatment &amp; Rate Entity
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500">
                      Synchronized across Rental Tax Reserve &amp; Flip Corporate Tax
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Default Tax Entity
                      </label>
                      <select
                        value={defaultTaxEntity || 'Pre-Tax'}
                        onChange={(e) => {
                          const val = e.target.value as 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax';
                          setDefaultTaxEntity(val);
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold text-slate-900 bg-white"
                      >
                        <option value="Company (27%)">Company (27%) - Corporate Income Tax</option>
                        <option value="Individual (45%)">Individual (45%) - Top Marginal Bracket</option>
                        <option value="Pre-Tax">Pre-Tax - Gross Cash Flow Analysis</option>
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">
                          Marginal Tax Rate (SARS Section 11(a) Individual)
                        </label>
                        <span className="text-[10px] text-slate-400">Default: 31%</span>
                      </div>
                      <div className="flex items-center">
                        <input
                          type="number"
                          step="any"
                          value={marginalTaxRate}
                          onChange={(e) => setMarginalTaxRate(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-900 bg-white"
                        />
                        <span className="ml-1.5 font-bold text-slate-600">%</span>
                      </div>
                      {(defaultTaxEntity === 'Company (27%)' || defaultTaxEntity === 'Pre-Tax') && (
                        <p className="text-[10px] text-slate-500 mt-1 italic">
                          Applied when Individual tax override is selected on a rental card.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200/80">
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={defaultVatRegisteredDeveloper}
                        onChange={(e) => setDefaultVatRegisteredDeveloper(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500 h-3.5 w-3.5"
                      />
                      <span className="font-semibold text-slate-800">
                        Default VAT-Registered Developer (15% Output / Input VAT)
                      </span>
                      <span className="text-[10px] text-slate-500 hidden sm:inline">
                        — Seeds developer VAT registration status across Opportunity Analyzer &amp; Developments
                      </span>
                    </label>
                  </div>

                  <p
                    data-testid="settings-statutory-provenance"
                    className="pt-2 border-t border-slate-200/80 text-[11px] text-slate-500"
                  >
                    Statutory schedules active: SARS Transfer Duty (2026/27) • LSSA Conveyancing Guideline ({ACTIVE_LSSA_GUIDELINE_LABEL})
                  </p>
                </div>
              </div>

              {currentUser && <OwnerAccountantAccessCard />}

              {/* Section 5: Strategy-Aware Buy Box Hurdles & SARS Criteria */}
              <div id="settings-buybox" className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-emerald-50 rounded-lg text-emerald-700">
                      <Target className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Strategy-Aware Buy Box Hurdles &amp; SARS Criteria</h2>
                      <p className="text-xs text-slate-500">
                        Automated pass/fail criteria matching pipeline deals against your investment mandate.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 self-start sm:self-auto">
                    Powers ➔ Deal Sourcing Match
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Min Net Yield (Rental / BRRRR)
                    </label>
                    <p className="text-[10px] text-slate-400 mb-2">Minimum net cap rate yield hurdle</p>
                    <div className="flex items-center">
                      <input
                        type="number"
                        step="any"
                        value={minNetYield}
                        onChange={(e) => setMinNetYield(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-emerald-700 bg-white"
                      />
                      <span className="ml-1.5 font-bold text-slate-600">%</span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Min Monthly Cash Flow
                    </label>
                    <p className="text-[10px] text-slate-400 mb-2">Net rental cash flow after bond and opex</p>
                    <div className="flex items-center mb-1.5">
                      <span className="mr-1.5 font-bold text-slate-500">R</span>
                      <input
                        type="number"
                        step="100"
                        value={minMonthlyCashflow}
                        onChange={(e) => setMinMonthlyCashflow(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-900 bg-white"
                      />
                    </div>
                    <span className="text-[11px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-semibold inline-block">
                      {formatZAR(minMonthlyCashflow)} / mo
                    </span>
                  </div>

                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Min Cash-on-Cash ROI
                    </label>
                    <p className="text-[10px] text-slate-400 mb-2">Net cashflow return on Day-1 capital</p>
                    <div className="flex items-center">
                      <input
                        type="number"
                        step="any"
                        value={minNetRoi}
                        onChange={(e) => setMinNetRoi(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-emerald-700 bg-white"
                      />
                      <span className="ml-1.5 font-bold text-slate-600">%</span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Min Flip ROI Hurdle
                    </label>
                    <p className="text-[10px] text-slate-400 mb-2">Minimum net ROI on flip project capital</p>
                    <div className="flex items-center">
                      <input
                        type="number"
                        step="any"
                        value={minFlipRoi}
                        onChange={(e) => setMinFlipRoi(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-amber-700 bg-white"
                      />
                      <span className="ml-1.5 font-bold text-slate-600">%</span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Max Day-1 Capital Required
                    </label>
                    <p className="text-[10px] text-slate-400 mb-2">Deposit + transfer duty + legal + initial capex</p>
                    <div className="flex items-center mb-1.5">
                      <span className="mr-1.5 font-bold text-slate-500">R</span>
                      <input
                        type="number"
                        step="10000"
                        value={maxDay1Cash}
                        onChange={(e) => setMaxDay1Cash(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-900 bg-white"
                      />
                    </div>
                    <span className="text-[11px] text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 font-semibold inline-block">
                      {formatZAR(maxDay1Cash)} max cash outlay
                    </span>
                  </div>

                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Min DSCR (Debt Service Coverage)
                    </label>
                    <p className="text-[10px] text-slate-400 mb-2">Net Operating Income / Bond Repayment</p>
                    <div className="flex items-center">
                      <input
                        type="number"
                        step="0.05"
                        value={minDscr}
                        onChange={(e) => setMinDscr(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-emerald-700 bg-white"
                      />
                      <span className="ml-1.5 font-bold text-slate-600">x</span>
                    </div>
                  </div>
                </div>

                {/* Development Strategy Hurdles Sub-Row */}
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                      Development Strategy Hurdles
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium">
                      Ground-Up, Subdivision, Infill &amp; Build-to-Rent (BTR) Benchmarks
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                    <div className="p-3.5 rounded-lg bg-amber-50/40 border border-amber-200/80">
                      <label className="block font-semibold text-slate-700 mb-1">
                        Min Development POC Hurdle (%)
                      </label>
                      <p className="text-[10px] text-slate-500 mb-2">
                        Minimum pre-tax Profit on Cost required for ground-up &amp; subdivision builds
                      </p>
                      <div className="flex items-center">
                        <input
                          type="number"
                          step="any"
                          value={minDevPoc}
                          onChange={(e) => setMinDevPoc(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-amber-800 bg-white"
                        />
                        <span className="ml-1.5 font-bold text-slate-600">%</span>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg bg-amber-50/40 border border-amber-200/80">
                      <label className="block font-semibold text-slate-700 mb-1">
                        Min Build-to-Rent YoC (%)
                      </label>
                      <p className="text-[10px] text-slate-500 mb-2">
                        Minimum gross Yield on Total Development Cost for retained multi-units
                      </p>
                      <div className="flex items-center">
                        <input
                          type="number"
                          step="any"
                          value={minDevYoc}
                          onChange={(e) => setMinDevYoc(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-emerald-700 bg-white"
                        />
                        <span className="ml-1.5 font-bold text-slate-600">%</span>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg bg-amber-50/40 border border-amber-200/80">
                      <label className="block font-semibold text-slate-700 mb-1">
                        Default Pre-Sales Hurdle (%)
                      </label>
                      <p className="text-[10px] text-slate-500 mb-2">
                        Minimum pre-sold GDV % required before bank construction drawdown
                      </p>
                      <div className="flex items-center">
                        <input
                          type="number"
                          step="any"
                          value={defaultPreSalesHurdle}
                          onChange={(e) => setDefaultPreSalesHurdle(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-900 bg-white"
                        />
                        <span className="ml-1.5 font-bold text-slate-600">%</span>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg bg-amber-50/40 border border-amber-200/80">
                      <label className="block font-semibold text-slate-700 mb-1">
                        Default Hard Build Rate (R/m²)
                      </label>
                      <p className="text-[10px] text-slate-500 mb-2">
                        Baseline SA top-structure construction cost per buildable m²
                      </p>
                      <div className="flex items-center mb-1.5">
                        <span className="mr-1.5 font-bold text-slate-500">R</span>
                        <input
                          type="number"
                          step="100"
                          value={defaultHardBuildRatePerSqm}
                          onChange={(e) => setDefaultHardBuildRatePerSqm(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-900 bg-white"
                        />
                      </div>
                      <span className="text-[11px] text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 font-semibold inline-block">
                        {formatZAR(defaultHardBuildRatePerSqm)} / m² baseline
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 7: Regional Node Market Benchmarks (35 SA Corridors) */}
              <div id="settings-node-benchmarks" className="scroll-mt-20">
                <NodeBenchmarkEditor
                  customNodeBenchmarks={customNodeBenchmarks}
                  onChange={setCustomNodeBenchmarks}
                  defaultExpanded={expandNodeBenchmarks}
                  forceExpanded={expandNodeBenchmarks}
                />
              </div>
            </div>
          )}

          {/* TAB 3: AI Extraction & BYOK */}
          {(showAllSections || activeTab === 'ai') && (
            <div className="space-y-6 animate-in fade-in duration-150">
              {/* Section 6: AI Integration & Statement Extraction (BYOK) */}
              <div
                id="settings-ai"
                data-sensitive="true"
                className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-slate-100 text-slate-700">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Optional AI Statement Extraction</h3>
                      <p className="text-xs text-slate-500">
                        Bring Your Own Key to parse visual managing agent statements (iGrow, WeconnectU) directly from your browser.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-1 rounded-full flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-emerald-600" /> Client-Side Only
                    </span>
                  </div>
                </div>

                {/* Telemetry and Key Status Ribbon */}
                <div className="flex flex-wrap items-center gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  <span className="text-[11px] bg-white border border-slate-200 text-slate-700 px-2.5 py-1 rounded-md font-semibold flex items-center gap-1.5 shadow-2xs">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    Usage billed directly via your provider console
                  </span>

                  {apiKeyValidationState === 'valid' && (
                    <span className="text-[11px] bg-emerald-50 border border-emerald-200 text-emerald-800 px-2.5 py-1 rounded-md font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Valid {currentProviderConfig.name} API Key Format
                    </span>
                  )}
                  {apiKeyValidationState === 'empty' && (
                    <span className="text-[11px] bg-slate-100 border border-slate-200 text-slate-600 px-2.5 py-1 rounded-md font-medium flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-slate-400" />
                      Client-Side Only • No Key Configured
                    </span>
                  )}
                  {apiKeyValidationState === 'invalid_prefix' && (
                    <span className="text-[11px] bg-amber-50 border border-amber-200 text-amber-800 px-2.5 py-1 rounded-md font-medium flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                      Check Key Format ({currentProviderConfig.name} keys typically start with {currentProviderConfig.keyPrefix})
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">AI Provider</label>
                    <select
                      value={aiProvider}
                      onChange={(e) => handleProviderChange(e.target.value as 'anthropic' | 'google')}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium focus:ring-1 focus:ring-emerald-500"
                    >
                      <option value="anthropic">Anthropic Claude (Messages API - Active)</option>
                      <option value="google">Google Gemini (Gemini Flash &amp; Pro - Active)</option>
                    </select>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {aiProvider === 'google'
                        ? 'Google Gemini provides high-speed multimodal OCR and statement parsing.'
                        : 'Claude Sonnet 5 supports high-precision multi-page PDF & image ledger extractions.'}
                    </p>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Extraction Model</label>
                    <select
                      value={
                        isCustomAiModel ||
                        !(currentProviderConfig.supportedModels as readonly string[]).includes(aiModel)
                          ? 'custom'
                          : aiModel
                      }
                      onChange={(e) => {
                        if (e.target.value === 'custom') {
                          setIsCustomAiModel(true);
                          if ((currentProviderConfig.supportedModels as readonly string[]).includes(aiModel)) {
                            setAiModel('');
                          }
                        } else {
                          setIsCustomAiModel(false);
                          setAiModel(e.target.value);
                        }
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium focus:ring-1 focus:ring-emerald-500"
                    >
                      {aiProvider === 'google' ? (
                        <>
                          <option value="gemini-3.1-pro">Gemini 3.1 Pro (gemini-3.1-pro - Recommended)</option>
                          <option value="gemini-3.8-flash">Gemini 3.8 Flash (gemini-3.8-flash - Fast &amp; Cost-Efficient)</option>
                          <option value="gemini-3.7-flash">Gemini 3.7 Flash (gemini-3.7-flash - Flagship Reasoning)</option>
                        </>
                      ) : (
                        <>
                          <option value="claude-sonnet-5">Claude Sonnet 5 (claude-sonnet-5 - Recommended)</option>
                          <option value="claude-haiku-4-5">Claude Haiku 4.5 (claude-haiku-4-5 - Fast &amp; Cost-Efficient)</option>
                          <option value="claude-opus-5">Claude Opus 5 (claude-opus-5 - Deep Reasoning)</option>
                          <option value="claude-fable-5-1">Claude Fable 5.1 (claude-fable-5-1 - Flagship)</option>
                          <option value="claude-sonnet-4-6">Claude Sonnet 4.6 (claude-sonnet-4-6)</option>
                        </>
                      )}
                      <option value="custom">Custom Model Identifier...</option>
                    </select>
                    {(isCustomAiModel ||
                      !(currentProviderConfig.supportedModels as readonly string[]).includes(aiModel)) && (
                      <input
                        type="text"
                        autoFocus
                        value={aiModel}
                        onChange={(e) => setAiModel(e.target.value)}
                        placeholder={`Enter custom model identifier (e.g. ${currentProviderConfig.defaultModel})`}
                        className="mt-2 w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-800"
                      />
                    )}
                    <p className="text-[11px] text-slate-400 mt-1">
                      Enforces structured tool-use schema for forensic rental ledger extraction.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {currentProviderConfig.inputLabel} <span className="text-slate-400 font-normal">(Client-Side Only)</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Key className="w-4 h-4" />
                    </div>
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      name="aiApiKey"
                      autoComplete="off"
                      spellCheck={false}
                      data-1p-ignore
                      value={aiApiKey}
                      onChange={(e) => setAiApiKey(e.target.value)}
                      placeholder={currentProviderConfig.keyPlaceholder}
                      className="w-full pl-9 pr-10 py-2 border border-slate-300 rounded-lg font-mono text-xs text-slate-800 bg-white placeholder-slate-400 focus:ring-1 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                      title={showApiKey ? 'Hide key' : 'Show key'}
                    >
                      {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Interactive Provider-Aware Documentation & Console Links */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                    <a
                      href={currentProviderConfig.docUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 transition-colors font-medium"
                    >
                      {currentProviderConfig.docLabel}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>

                    {currentProviderConfig.consoleUrl && (
                      <>
                        <span className="text-slate-300 text-xs select-none">•</span>
                        <a
                          href={currentProviderConfig.consoleUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 transition-colors font-medium"
                        >
                          {currentProviderConfig.consoleLabel}
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </>
                    )}
                  </div>
                </div>

                {/* Privacy Disclaimer */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-slate-600">
                  <Shield className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <span className="font-bold text-slate-800 block">Direct Browser Processing Privacy Guarantee</span>
                    <p className="text-slate-500 leading-relaxed text-[11px]">
                      API keys and uploaded managing agent statements are processed entirely in your browser and communicated directly with {aiProvider === 'google' ? 'Google Gemini' : 'Anthropic'} via browser CORS. Your credentials and financial documents are never stored or logged on an external application server.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Footer Navigation Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-200 text-xs">
            <div className="flex items-center gap-3 flex-wrap">
              <Link
                href="/proposal"
                className="font-semibold text-slate-700 hover:text-slate-900 flex items-center gap-1.5"
              >
                ← Go to Proposal Generator
              </Link>
              <span className="text-slate-300">•</span>
              <Link
                href="/privacy"
                className="font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Privacy &amp; POPIA Policy</span>
              </Link>
              <span className="text-slate-300">•</span>
              <Link
                href="/terms"
                className="font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1"
              >
                <Scale className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Terms &amp; Conditions</span>
              </Link>
            </div>

            <div className="flex items-center gap-3">
              <Link
                href="/get-started#stage-0"
                className="text-slate-500 hover:text-slate-800 font-medium flex items-center gap-1"
              >
                <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                <span>View Step 0 in Get Started Guide ➔</span>
              </Link>

              <button
                type="submit"
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-6 py-2.5 rounded-lg shadow-sm flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Save className="w-4 h-4" /> Save Profile &amp; Settings
              </button>
            </div>
          </div>
        </form>

        {/* Adaptive Floating Save Dock for Dirty Changes (Guardrail 1: bottom-16 on mobile to avoid bottom navigation bar, md:bottom-4 on desktop) */}
        {isDirty && (
          <div className="fixed bottom-16 md:bottom-4 left-4 right-4 sm:left-auto sm:right-6 z-40 bg-slate-900/95 backdrop-blur-md text-white px-4 py-3 rounded-xl shadow-2xl border border-slate-700/80 flex items-center justify-between sm:justify-end gap-3.5 animate-in slide-in-from-bottom-5 duration-200">
            <span className="text-xs font-semibold text-slate-200">Unsaved Changes</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="floating-discard-btn"
                onClick={handleDiscardChanges}
                className="px-3 py-1.5 rounded-lg border border-slate-600 hover:bg-slate-800 text-slate-300 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Discard</span>
              </button>
              <button
                type="button"
                data-testid="floating-save-btn"
                onClick={handleSave}
                className="bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-bold px-4 py-1.5 rounded-lg shadow-sm transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Profile &amp; Settings</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-12">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-[3px] border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
            <span className="text-xs text-slate-500 font-medium">Loading Settings...</span>
          </div>
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
