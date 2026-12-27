'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { RentalProperty, TenantPaymentRecord } from '@/types';
import { calculateRentalCashflow } from '@/lib/calculations/propertyMetrics';
import { calculateGrossYield, calculateRentalTaxProvision } from '@/lib/calculations/rentals';
import { calculatePropertyArrears } from '@/lib/calculations/arrears';
import { formatDate } from '@/lib/formatters';
import ComplianceChecklist from '@/components/common/ComplianceChecklist';
import CloudDriveLinkVault from '@/components/common/CloudDriveLinkVault';
import { RentalCardHeader, type RentalAccessMode, type RentalMandateDisplayMeta } from './RentalCardHeader';
import { RentalFinancialsTab } from './RentalFinancialsTab';
import { RentalPaymentsTab } from './RentalPaymentsTab';
import { RentalForecastSection } from './RentalForecastSection';
import { useViewportDropdownPosition } from '@/hooks/useViewportDropdownPosition';
import ConfirmActionModal from '@/components/common/ConfirmActionModal';
import {
  UserCheck,
  CreditCard,
  ShieldCheck,
  Cloud,
  Wrench,
  Gauge,
  FileText,
  ArrowUpRight,
  Coins,
  Pencil,
  Trash2,
  Clock,
  MoreHorizontal,
  Users,
  UserPlus,
  ListTodo,
  Bell,
  ReceiptText,
} from 'lucide-react';

export interface RentalCardProps {
  property: RentalProperty;
  investorDefaultTaxType?: 'Company (27%)' | 'Individual (45%)' | 'Pre-Tax';
  investorProfile?: import('@/types').InvestorProfile;
  forecastView: 'wealth-only' | 'cashflow-only';
  onForecastViewChange: (view: 'wealth-only' | 'cashflow-only') => void;
  onOpenEdit: (property: RentalProperty) => void;
  onOpenExit: (property: RentalProperty) => void;
  onOpenRefinance: (property: RentalProperty) => void;
  onOpenAuditHistory: (property: RentalProperty) => void;
  onOpenMaintenance: (property: RentalProperty) => void;
  onOpenMeterModal: (propertyId: string) => void;
  onOpenStatementModal: (propertyId: string) => void;
  onOpenPmtCalculator: (property: RentalProperty) => void;
  onOpenNoticeModal?: (property: RentalProperty, leaseId?: string) => void;
  onOpenApplicantsModal?: (property: RentalProperty, unitName?: string) => void;
  openTasksCount?: number;
  overdueTasksCount?: number;
  onOpenTasksModal?: (property: RentalProperty) => void;
  onOpenLogPayment: (
    property: RentalProperty,
    targetMonth?: string,
    suggestedAmount?: number,
    leaseId?: string,
    isArrears?: boolean
  ) => void;
  onOpenEditPayment: (payment: TenantPaymentRecord) => void;
  onOpenWriteOff: (property: RentalProperty, suggestedAmount?: number, leaseId?: string) => void;
  onUpdateOpeningBalance: (propertyId: string, amount: number, leaseId?: string) => void;
  onDeletePayment: (propertyId: string, paymentId: string, amount: number, date: string) => void;
  onDeleteWriteOff: (propertyId: string, writeOffId: string, amount: number, date: string) => void;
  onMarkMonthPaid: (propertyId: string, month: string, amountDue: number, leaseId?: string) => void;
  isRecordingPayment?: boolean;
  onShowToast: (message: string) => void;
  onDeleteProperty: (propertyId: string, propertyTitle: string) => void;
  onUpdateProperty: (propertyId: string, updates: Partial<RentalProperty>) => void;
  accessMode?: RentalAccessMode;
  mandateMeta?: RentalMandateDisplayMeta;
  canDelegate?: boolean;
  onOpenDelegate?: (property: RentalProperty) => void;
  onOpenNotifyOwner?: (property: RentalProperty) => void;
  onOpenCommissionInvoice?: () => void;
  selectable?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (propertyId: string) => void;
}

function RentalCard({
  property,
  investorDefaultTaxType = 'Company (27%)',
  investorProfile,
  forecastView,
  onForecastViewChange,
  onOpenEdit,
  onOpenExit,
  onOpenRefinance,
  onOpenAuditHistory,
  onOpenMaintenance,
  onOpenMeterModal,
  onOpenStatementModal,
  onOpenPmtCalculator,
  onOpenNoticeModal,
  onOpenApplicantsModal,
  openTasksCount = 0,
  overdueTasksCount = 0,
  onOpenTasksModal,
  onOpenLogPayment,
  onOpenEditPayment,
  onOpenWriteOff,
  onUpdateOpeningBalance,
  onDeletePayment,
  onDeleteWriteOff,
  onMarkMonthPaid,
  isRecordingPayment = false,
  onShowToast,
  onDeleteProperty,
  onUpdateProperty,
  accessMode = 'owner',
  mandateMeta,
  canDelegate = false,
  onOpenDelegate,
  onOpenNotifyOwner,
  onOpenCommissionInvoice,
  selectable = false,
  isSelected = false,
  onToggleSelect,
}: RentalCardProps) {
  const isOwner = accessMode === 'owner';
  const showVaultTab = isOwner || Boolean(property.driveVault?.ratesBillUrl);
  const [activeTab, setActiveTab] = useState<'financials' | 'payments' | 'coc' | 'vault'>('financials');
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreMenuPosition = useViewportDropdownPosition(moreMenuRef, isMoreMenuOpen, { width: 176 });

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    }
    if (isMoreMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isMoreMenuOpen]);

  const calculatedCashflow = useMemo(() => calculateRentalCashflow(property), [property]);
  const yieldGross = useMemo(
    () => calculateGrossYield(calculatedCashflow.totalGrossIncomeZAR, property.marketValueZAR),
    [calculatedCashflow.totalGrossIncomeZAR, property.marketValueZAR]
  );
  const taxCalculation = useMemo(
    () =>
      calculateRentalTaxProvision(
        property,
        calculatedCashflow.netMonthlyCashflowZAR,
        investorProfile ? investorProfile.defaultTaxEntityType : investorDefaultTaxType,
        investorProfile?.marginalTaxRatePercent ?? 31.0
      ),
    [property, calculatedCashflow.netMonthlyCashflowZAR, investorProfile, investorDefaultTaxType]
  );
  const arrearsInfo = useMemo(() => calculatePropertyArrears(property), [property]);
  const leases = property.leases || [];
  const noticeLeases = leases.filter((l) => l.status === 'Notice Given');
  const noticeLease = noticeLeases[0];
  const vacantLeases = leases.filter((l) => l.status === 'Vacant');
  const totalApplicants = property.applicants?.length || 0;
  const isVacantBanner =
    noticeLeases.length === 0 &&
    (vacantLeases.length > 0 ||
      property.status === 'Vacant' ||
      property.status === 'Partially Vacant');
  const isPartialVacancy =
    property.status === 'Partially Vacant' ||
    (vacantLeases.length > 0 && vacantLeases.length < leases.length);
  const tasksBadgeClass =
    overdueTasksCount > 0
      ? 'bg-rose-100 text-rose-800'
      : 'bg-amber-100 text-amber-800';

  return (
    <div
      data-testid={`rental-card-${property.id}`}
      data-sensitive="true"
      className={`bg-white rounded-xl border overflow-hidden shadow-xs flex flex-col justify-between transition-shadow ${
        isOwner && isSelected
          ? 'border-emerald-400 ring-2 ring-emerald-500/50'
          : 'border-slate-200'
      }`}
    >
      <div>
        {/* Card Header */}
        <RentalCardHeader
          property={property}
          grossYieldPercent={yieldGross}
          netMonthlyCashflowZAR={calculatedCashflow.netMonthlyCashflowZAR}
          postTaxCashflowZAR={taxCalculation.postTaxCashflowZAR}
          accessMode={accessMode}
          mandateMeta={mandateMeta}
          selectable={selectable}
          isSelected={isSelected}
          onToggleSelect={onToggleSelect}
          onOpenEdit={() => onOpenEdit(property)}
          onOpenExit={() => onOpenExit(property)}
          onOpenAuditHistory={() => onOpenAuditHistory(property)}
          onOpenMaintenance={() => onOpenMaintenance(property)}
          onOpenMeterModal={() => onOpenMeterModal(property.id)}
          onDeleteProperty={() => onDeleteProperty(property.id, property.title)}
        />

        {/* Contextual Turnover & Applicant Banner */}
        {noticeLease ? (
          <div
            data-sensitive="true"
            className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-between text-xs gap-2"
          >
            <span className="flex items-center gap-1.5 font-bold text-amber-900 truncate">
              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="truncate">
                {noticeLeases.length > 1
                  ? `${noticeLeases.length} Units on Notice (${noticeLeases
                      .map((l) => l.unitName)
                      .join(', ')})`
                  : `Notice: ${noticeLease.tenantName} vacating ${formatDate(
                      noticeLease.vacationDate || ''
                    )} (${noticeLease.noticeReason || 'Moving Out'})`}
              </span>
            </span>
            {(onOpenApplicantsModal || (isOwner && onOpenNoticeModal)) && (
            <div className="flex items-center gap-1.5 shrink-0">
              {onOpenApplicantsModal && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenApplicantsModal(
                      property,
                      noticeLeases.length === 1 ? noticeLease.unitName : undefined
                    )
                  }
                  className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-950 bg-white/80 hover:bg-white border border-amber-300 px-2 py-0.5 rounded shrink-0 transition-colors cursor-pointer"
                >
                  <Users className="w-3 h-3 text-amber-700" />
                  <span>Applicants ({totalApplicants})</span>
                </button>
              )}
              {isOwner && onOpenNoticeModal && (
                <button
                  type="button"
                  onClick={() => onOpenNoticeModal(property, noticeLease.id)}
                  className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-900 bg-amber-200/80 hover:bg-amber-300 px-2 py-0.5 rounded shrink-0 transition-colors cursor-pointer"
                >
                  <span>Move-Out</span>
                </button>
              )}
            </div>
            )}
          </div>
        ) : isVacantBanner ? (
          <div
            data-sensitive="true"
            className={`border-b px-4 py-2 flex items-center justify-between text-xs gap-2 ${
              isPartialVacancy
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <span className="flex items-center gap-1.5 font-bold truncate">
              <Users
                className={`w-3.5 h-3.5 shrink-0 ${
                  isPartialVacancy ? 'text-amber-600' : 'text-rose-600'
                }`}
              />
              <span className="truncate">
                {leases.length > 1 && vacantLeases.length > 0
                  ? `${vacantLeases.length} of ${leases.length} Units Vacant`
                  : 'Vacant Unit'}
              </span>
            </span>
            {onOpenApplicantsModal && (
              <button
                type="button"
                onClick={() =>
                  onOpenApplicantsModal(
                    property,
                    vacantLeases.length === 1 ? vacantLeases[0].unitName : undefined
                  )
                }
                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 transition-colors cursor-pointer ${
                  isPartialVacancy
                    ? 'bg-amber-100 hover:bg-amber-200 text-amber-950 border-amber-300'
                    : 'bg-rose-100 hover:bg-rose-200 text-rose-950 border-rose-300'
                }`}
              >
                {totalApplicants > 0 ? (
                  <>
                    <Users className="w-3 h-3" />
                    <span>Applicants ({totalApplicants})</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-3.5 h-3.5 shrink-0" />
                    <span>Log Lead</span>
                  </>
                )}
              </button>
            )}
          </div>
        ) : totalApplicants > 0 ? (
          <div
            data-sensitive="true"
            className="bg-slate-50 border-b border-slate-200 px-4 py-1.5 flex items-center justify-between text-xs gap-2"
          >
            <span className="flex items-center gap-1.5 font-semibold text-slate-700 truncate">
              <Users className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="truncate">
                {totalApplicants} Waitlist Lead{totalApplicants === 1 ? '' : 's'}
              </span>
            </span>
            {onOpenApplicantsModal && (
              <button
                type="button"
                onClick={() => onOpenApplicantsModal(property)}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 px-2 py-0.5 rounded shrink-0 transition-colors cursor-pointer"
              >
                <span>View</span>
              </button>
            )}
          </div>
        ) : null}

        {/* Card Tab Switcher */}
        <div className="grid grid-cols-2 sm:flex sm:flex-nowrap border-b border-slate-200 bg-slate-100/70 p-1 gap-1 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('financials')}
            className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md transition-all whitespace-nowrap flex-auto cursor-pointer ${
              activeTab === 'financials'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-3 h-3 shrink-0" strokeWidth={1.75} />
            <span>Lease & Costs</span>
          </button>

          <button
            type="button"
            data-testid={`tab-payments-${property.id}`}
            onClick={() => setActiveTab('payments')}
            className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md transition-all whitespace-nowrap flex-auto cursor-pointer ${
              activeTab === 'payments'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CreditCard className="w-3 h-3 shrink-0" strokeWidth={1.75} />
            <span>Payments & Arrears</span>
            {arrearsInfo.totalArrearsZAR > 0 && (
              <span
                className="w-2 h-2 rounded-full bg-rose-500 shrink-0"
                title={`Outstanding Arrears: R ${arrearsInfo.totalArrearsZAR}`}
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('coc')}
            className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md transition-all whitespace-nowrap flex-auto cursor-pointer ${
              activeTab === 'coc'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3 h-3 shrink-0" strokeWidth={1.75} />
            <span>Compliance</span>
          </button>

          {showVaultTab && (
          <button
            type="button"
            onClick={() => setActiveTab('vault')}
            className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md transition-all whitespace-nowrap flex-auto cursor-pointer ${
              activeTab === 'vault'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Cloud className="w-3 h-3 shrink-0" strokeWidth={1.75} />
            <span>Cloud Vault</span>
          </button>
          )}
        </div>

        {/* Tab 1: Financials */}
        {activeTab === 'financials' && (
          <RentalFinancialsTab
            property={property}
            calculatedCashflow={calculatedCashflow}
            taxCalculation={taxCalculation}
            investorDefaultTaxType={investorDefaultTaxType}
            accessMode={accessMode}
            onUpdateProperty={(updates) => onUpdateProperty(property.id, updates)}
            onOpenPmtCalculator={() => onOpenPmtCalculator(property)}
            onOpenNoticeModal={(leaseId) => onOpenNoticeModal?.(property, leaseId)}
          />
        )}

        {/* Tab 2: Payments */}
        {activeTab === 'payments' && (
          <RentalPaymentsTab
            property={property}
            investorProfile={investorProfile}
            accessMode={accessMode}
            onOpenLogPayment={(targetMonth, suggestedAmount, leaseId, isArrears) =>
              onOpenLogPayment(property, targetMonth, suggestedAmount, leaseId, isArrears)
            }
            onOpenEditPayment={onOpenEditPayment}
            onOpenWriteOff={(suggestedAmount, leaseId) =>
              onOpenWriteOff(property, suggestedAmount, leaseId)
            }
            onOpenStatementModal={() => onOpenStatementModal(property.id)}
            onUpdateOpeningBalance={(amount, leaseId) =>
              onUpdateOpeningBalance(property.id, amount, leaseId)
            }
            onDeletePayment={(paymentId, amount, date) =>
              onDeletePayment(property.id, paymentId, amount, date)
            }
            onDeleteWriteOff={(writeOffId, amount, date) =>
              onDeleteWriteOff(property.id, writeOffId, amount, date)
            }
            onMarkMonthPaid={(month, amountDue, leaseId) =>
              onMarkMonthPaid(property.id, month, amountDue, leaseId)
            }
            isRecordingPayment={isRecordingPayment}
            onShowToast={onShowToast}
          />
        )}

        {/* Tab 3: CoC Checklist */}
        {activeTab === 'coc' && (
          <div className="p-3 bg-white">
            <ComplianceChecklist
              certificates={property.cocChecklist}
              city={property.city}
              readOnly={!isOwner}
              onUpdate={(updated) => onUpdateProperty(property.id, { cocChecklist: updated })}
              compact
            />
          </div>
        )}

        {/* Tab 4: Cloud Vault */}
        {showVaultTab && activeTab === 'vault' && (
          <div className="p-3 bg-white">
            <CloudDriveLinkVault
              vault={property.driveVault}
              readOnly={!isOwner}
              onUpdate={(updated) => onUpdateProperty(property.id, { driveVault: updated })}
              compact
            />
          </div>
        )}
      </div>

      {/* 20-Year Long-Term Forecast Accordion (Owner Only) */}
      {isOwner && (
      <RentalForecastSection
        property={property}
        forecastView={forecastView}
        onForecastViewChange={onForecastViewChange}
      />
      )}

      {/* Footer: Owner Actions vs. Scoped Manager Operational Bar */}
      {!isOwner ? (
        <div
          data-testid={`managed-card-footer-${property.id}`}
          className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-100 space-y-2"
        >
          <div className="flex items-center justify-between flex-wrap gap-1.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                data-testid={`managed-maintenance-btn-${property.id}`}
                onClick={() => onOpenMaintenance(property)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-emerald-700 bg-white hover:bg-slate-100 px-2 py-1 rounded-md border border-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                title="View and log maintenance tickets"
              >
                <Wrench className="w-3 h-3 text-slate-500 shrink-0" strokeWidth={1.75} />
                <span>Maintenance ({property.maintenanceHistory?.length || 0})</span>
              </button>
              <button
                type="button"
                data-testid={`managed-meters-btn-${property.id}`}
                onClick={() => onOpenMeterModal(property.id)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 px-2 py-1 rounded-md border border-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                title="Log physical meter readings"
              >
                <Gauge className="w-3 h-3 text-slate-500 shrink-0" strokeWidth={1.75} />
                <span>Meters ({property.meterReadings?.length || 0})</span>
              </button>
              <button
                type="button"
                data-testid={`managed-statements-btn-${property.id}`}
                onClick={() => onOpenStatementModal(property.id)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 px-2 py-1 rounded-md border border-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                title="View and share tenant rent & utility statements"
              >
                <FileText className="w-3 h-3 text-slate-500 shrink-0" strokeWidth={1.75} />
                <span>Statements ({property.utilityStatements?.length || 0})</span>
              </button>
              {onOpenApplicantsModal && (
                <button
                  type="button"
                  data-testid={`managed-applicants-btn-${property.id}`}
                  onClick={() => onOpenApplicantsModal(property)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 px-2 py-1 rounded-md border border-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                  title="Capture, vet, and submit rental applicants for owner approval"
                >
                  <Users className="w-3 h-3 text-slate-500 shrink-0" strokeWidth={1.75} />
                  <span>Applicants ({totalApplicants})</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {accessMode === 'full_agent' && onOpenCommissionInvoice && (
                <button
                  type="button"
                  data-testid="managed-commission-invoice-btn"
                  onClick={onOpenCommissionInvoice}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                  title="Generate or view monthly commission and tax invoices"
                >
                  <ReceiptText className="w-3 h-3 text-slate-500 shrink-0" strokeWidth={1.75} />
                  <span>Commission Invoice</span>
                </button>
              )}
              {onOpenNotifyOwner && (
                <button
                  type="button"
                  data-testid={`notify-owner-btn-${property.id}`}
                  onClick={() => onOpenNotifyOwner(property)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-md border border-amber-200 transition-colors cursor-pointer whitespace-nowrap"
                  title="Escalate a repair quote, arrears notice, or lease update to the property owner"
                >
                  <Bell className="w-3 h-3 text-amber-700 shrink-0" strokeWidth={1.75} />
                  <span>Notify Owner</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
            <span className="font-medium">
              Operational View • Managed Mandate
              {mandateMeta?.expiresAt ? ` • Exp. ${formatDate(mandateMeta.expiresAt)}` : ''}
            </span>
          </div>
        </div>
      ) : (
      <div className="px-3.5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onOpenMaintenance(property)}
          className="text-xs font-semibold text-slate-700 hover:text-emerald-700 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Wrench className="w-3.5 h-3.5 shrink-0" />
          <span>Maintenance ({property.maintenanceHistory?.length || 0})</span>
        </button>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onOpenMeterModal(property.id)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 px-2 py-1 rounded-md border border-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title="View physical meter readings and log field inspections"
          >
            <Gauge className="w-3 h-3 text-slate-500 shrink-0" />
            <span>Meters</span>
            {(property.meterReadings?.length || 0) > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 bg-slate-200 text-slate-800 rounded-full text-[9px] font-black">
                {property.meterReadings?.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onOpenStatementModal(property.id)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 px-2 py-1 rounded-md border border-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title="View tenant utility recovery and month-over-month variance statement"
          >
            <FileText className="w-3 h-3 text-slate-500 shrink-0" />
            <span>Utilities</span>
            {(property.utilityStatements?.length || 0) > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 bg-slate-200 text-slate-800 rounded-full text-[9px] font-black">
                {property.utilityStatements?.length}
              </span>
            )}
          </button>

          {/* Secondary Lifecycle Actions Overflow Menu */}
          <div className="relative" ref={moreMenuRef}>
            <button
              type="button"
              aria-label="More property actions"
              data-testid={`rental-card-more-${property.id}`}
              onClick={() => {
                if (!isMoreMenuOpen) {
                  moreMenuPosition.updatePosition();
                }
                setIsMoreMenuOpen((prev) => !prev);
              }}
              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded-md border border-slate-200 bg-white transition-colors cursor-pointer inline-flex items-center justify-center"
              title="More actions"
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>

            {isMoreMenuOpen && (
              <div
                style={moreMenuPosition.style}
                className={`absolute ${moreMenuPosition.alignClass} bottom-full mb-1.5 w-44 max-w-[calc(100vw-2rem)] bg-white rounded-lg shadow-lg border border-slate-200 py-1 z-30 animate-in fade-in zoom-in-95 duration-100`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    onOpenEdit(property);
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 text-slate-500" />
                  <span>Edit Property</span>
                </button>
                {onOpenApplicantsModal && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      onOpenApplicantsModal(property);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-slate-500" />
                      <span>Applicants / Waitlist</span>
                    </span>
                    {totalApplicants > 0 && (
                      <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-slate-200 text-slate-800">
                        {totalApplicants}
                      </span>
                    )}
                  </button>
                )}
                {onOpenTasksModal && (
                  <button
                    type="button"
                    data-testid={`rental-card-more-tasks-${property.id}`}
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      onOpenTasksModal(property);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-emerald-700 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <ListTodo className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Tasks</span>
                    </span>
                    {openTasksCount > 0 && (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full tabular-nums ${tasksBadgeClass}`}
                      >
                        {openTasksCount}
                      </span>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    onOpenRefinance(property);
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-500" />
                  <span>Refinance (BRRRR)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    onOpenExit(property);
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-emerald-700 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Coins className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Mark as Sold</span>
                </button>
                {canDelegate && onOpenDelegate && (
                  <button
                    type="button"
                    data-testid={`rental-card-more-delegate-${property.id}`}
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      onOpenDelegate(property);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-emerald-700 flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Manage Access / Delegate</span>
                  </button>
                )}
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    setIsDeleteConfirmOpen(true);
                  }}
                  className="w-full text-left px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                  <span>Delete Property</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      )}
      <ConfirmActionModal
        isOpen={isDeleteConfirmOpen}
        title="Delete Rental Property"
        message={`Remove rental "${property.title}"?`}
        confirmLabel="Delete Property"
        tone="danger"
        onConfirm={() => {
          setIsDeleteConfirmOpen(false);
          onDeleteProperty(property.id, property.title);
        }}
        onCancel={() => setIsDeleteConfirmOpen(false)}
      />
    </div>
  );
}

const MemoizedRentalCard = React.memo(RentalCard);
export default MemoizedRentalCard;
export { MemoizedRentalCard as RentalCard };
