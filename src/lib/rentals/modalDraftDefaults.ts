import {
  MaintenanceLog,
  MeterDisputeReason,
  MeterDisputeResolutionOutcome,
  MeterDisputeStatus,
  PaymentAllocation,
  PaymentMethod,
  RentalApplicantSource,
  RentalProperty,
  TenantPaymentRecord,
} from '@/types';

export interface MaintenanceDraftDefaults {
  issue: string;
  category: MaintenanceLog['category'];
  contractor: string;
  cost: number;
  status: MaintenanceLog['status'];
  isStatusManual: boolean;
  reportedByTenant: boolean;
  resolvingTicketId: string | null;
  resolvingAmount: string;
  resolvingInvoiceRef: string;
}

export function createMaintenanceDraftDefaults(): MaintenanceDraftDefaults {
  return {
    issue: '',
    category: 'Plumbing',
    contractor: 'Rapid Response Plumbing',
    cost: 0,
    status: 'Open',
    isStatusManual: false,
    reportedByTenant: false,
    resolvingTicketId: null,
    resolvingAmount: '',
    resolvingInvoiceRef: '',
  };
}

export interface MeterReadingFormDefaults {
  activeTab: 'all' | 'electricity' | 'water' | 'disputes';
  utilityType: 'electricity' | 'water';
  readingDate: string;
  readingValue: string;
  meterNumber: string;
  readingType: 'Actual' | 'Estimated';
  photoUrl: string;
  notes: string;
  isDisputed: boolean;
  disputedStatementId: string;
  disputedMunicipalReadingValue: string;
  disputeReferenceNumber: string;
  disputeStatus: MeterDisputeStatus;
  disputeReason: MeterDisputeReason;
  disputeLodgedDate: string;
  manualEstimatedRand: string;
  disputeResolutionNotes: string;
  editDisputeStatus: MeterDisputeStatus;
  editDisputeRef: string;
  editDisputeNotes: string;
  editResolutionOutcome: MeterDisputeResolutionOutcome;
  editResolutionDate: string;
  editSettledCreditZAR: string;
  editAgreedReadingValue: string;
  editCreditNoteNumber: string;
}

export function createMeterReadingFormDefaults(todayIso: string): MeterReadingFormDefaults {
  return {
    activeTab: 'all',
    utilityType: 'electricity',
    readingDate: todayIso,
    readingValue: '',
    meterNumber: '',
    readingType: 'Actual',
    photoUrl: '',
    notes: '',
    isDisputed: false,
    disputedStatementId: '',
    disputedMunicipalReadingValue: '',
    disputeReferenceNumber: '',
    disputeStatus: 'Open / Lodged',
    disputeReason: 'council_over_estimate',
    disputeLodgedDate: todayIso,
    manualEstimatedRand: '',
    disputeResolutionNotes: '',
    editDisputeStatus: 'Open / Lodged',
    editDisputeRef: '',
    editDisputeNotes: '',
    editResolutionOutcome: 'accepted_actuals',
    editResolutionDate: todayIso,
    editSettledCreditZAR: '',
    editAgreedReadingValue: '',
    editCreditNoteNumber: '',
  };
}

export interface ApplicantQuickCaptureDefaults {
  fullName: string;
  phone: string;
  monthlyBudgetInput: string;
  statedNetIncomeInput: string;
  desiredMoveInDate: string;
  source: RentalApplicantSource;
  notes: string;
  showOptional: boolean;
}

export function createApplicantQuickCaptureDefaults(): ApplicantQuickCaptureDefaults {
  return {
    fullName: '',
    phone: '',
    monthlyBudgetInput: '',
    statedNetIncomeInput: '',
    desiredMoveInDate: '',
    source: 'Walk-In',
    notes: '',
    showOptional: false,
  };
}

export interface ResolvePaymentModalDraftInput {
  property: RentalProperty;
  editingPayment: TenantPaymentRecord | null;
  initialLeaseId?: string;
  initialMonth?: string;
  initialAmount?: number;
  initialAllocations?: PaymentAllocation[];
  todayIso: string;
  currentMonthKey: string;
}

export interface ResolvedPaymentModalDraft {
  leaseId: string;
  periodMonth: string;
  paymentDate: string;
  amountZAR: number;
  paymentMethod: PaymentMethod;
  reference: string;
  notes: string;
  allocations: PaymentAllocation[];
  showAllocationsEditor: boolean;
}

export function resolvePaymentModalDraft({
  property,
  editingPayment,
  initialLeaseId,
  initialMonth,
  initialAmount,
  initialAllocations,
  todayIso,
  currentMonthKey,
}: ResolvePaymentModalDraftInput): ResolvedPaymentModalDraft {
  if (editingPayment) {
    const allocations =
      editingPayment.allocations && editingPayment.allocations.length > 0
        ? editingPayment.allocations.map((a) => ({ ...a }))
        : [{ periodMonth: editingPayment.periodMonth, amountZAR: editingPayment.amountReceivedZAR }];
    return {
      leaseId: editingPayment.leaseId || '',
      periodMonth: editingPayment.periodMonth,
      paymentDate: editingPayment.paymentDate,
      amountZAR: editingPayment.amountReceivedZAR,
      paymentMethod: editingPayment.paymentMethod,
      reference: editingPayment.reference || '',
      notes: editingPayment.notes || '',
      allocations,
      showAllocationsEditor: Boolean(editingPayment.allocations && editingPayment.allocations.length > 1),
    };
  }

  const leaseId =
    initialLeaseId ||
    (property.leases && property.leases.length === 1 ? property.leases[0].id : '');
  const periodMonth = initialMonth || currentMonthKey;
  const amountZAR =
    initialAmount ??
    (property.leases?.find((l) => l.id === leaseId)?.monthlyRentZAR ??
      property.monthlyGrossRentZAR ??
      0);
  const allocations =
    initialAllocations && initialAllocations.length > 0
      ? initialAllocations.map((a) => ({ ...a }))
      : [{ periodMonth, amountZAR }];

  return {
    leaseId,
    periodMonth,
    paymentDate: todayIso,
    amountZAR,
    paymentMethod: 'EFT',
    reference: '',
    notes: '',
    allocations,
    showAllocationsEditor: Boolean(initialAllocations && initialAllocations.length > 1),
  };
}
