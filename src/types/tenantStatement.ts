import { UtilityStatement, MeterReading, TenantPaymentRecord, ArrearsWriteOff, LeaseInspectionRecord } from '@/types';
import type { StatementIssuerInfo } from '@/types/mandates';

export interface PublicTenantStatementPayload {
  lease: {
    id: string;
    unitName: string;
    tenantName: string;
    tenantPhone?: string;
    tenantEmail?: string;
    leaseStartDate: string;
    leaseEndDate: string;
    monthlyRentZAR: number;
    depositHeldZAR: number;
    depositRefundedZAR?: number;
    annualEscalationPercent?: number;
    status?: string;
    arrears_opening_balance_zar?: number | null;
    roomType?: string;
    guarantorName?: string;
    guarantorContact?: string;
    inspectionRecord?: LeaseInspectionRecord;
  };
  property: {
    id: string;
    title: string;
    address: string;
    city: string;
    utility_type?: string | null;
    prepaid_vendor_name?: string | null;
    arrears_opening_balance_zar?: number | null;
    payment_records?: TenantPaymentRecord[];
  };
  landlord: {
    entity_name: string;
    trading_as?: string | null;
    contact_number?: string | null;
    email?: string | null;
    website?: string | null;
    physical_address?: string | null;
    logo_base64?: string | null;
    bank_name?: string | null;
    account_holder?: string | null;
    account_number?: string | null;
    account_type?: string | null;
    branch_code?: string | null;
    swift_code?: string | null;
    remittance_instructions?: string | null;
  };
  utility_statements: UtilityStatement[];
  meter_readings?: MeterReading[];
  payment_records?: TenantPaymentRecord[];
  arrears_opening_balance_zar?: number;
  arrears_write_offs?: ArrearsWriteOff[];
  /** Resolved payee identity (agency_trust vs owner_direct). Omitted on legacy/demo payloads => owner_direct. */
  statementIssuer?: StatementIssuerInfo;
}

