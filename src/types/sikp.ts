export type UserRole = 'ADMIN' | 'CHAIR' | 'TREASURER' | 'SECRETARY' | 'MEMBER';
export type MemberStatus = 'ACTIVE' | 'INACTIVE';
export type CashAccountType = 'CASH' | 'BANK';
export type CategoryKind = 'INCOME' | 'EXPENSE';
export type DuesCadence = 'WEEKLY' | 'MONTHLY' | 'CUSTOM';
export type DuesInvoiceStatus = 'OPEN' | 'PARTIAL' | 'PAID';
export type TransactionType =
  | 'OPENING_BALANCE'
  | 'INCOME'
  | 'EXPENSE'
  | 'TRANSFER'
  | 'REVERSAL';
export type IncomeSource = 'INC-001' | 'INC-002' | 'INC-003';
export type TransactionStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'VOIDED';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  memberId?: number | null;
  memberCode?: string | null;
}

export interface CashAccountDTO {
  id: number;
  name: string;
  type: CashAccountType;
  bankName: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
  description: string | null;
  isActive: boolean;
  balance: string;
}

export interface MemberDTO {
  id: number;
  userId: number | null;
  memberCode: string;
  fullName: string;
  phone: string | null;
  address: string | null;
  joinedDate: string;
  status: MemberStatus;
  notes: string | null;
}

export interface CategoryDTO {
  id: number;
  name: string;
  kind: CategoryKind;
  sourceCode: IncomeSource | null;
  description: string | null;
  isActive: boolean;
}

export interface ContributorDTO {
  id: number;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
}

export interface DuesPeriodDTO {
  id: number;
  code: string;
  name: string;
  cadence: DuesCadence;
  amount: string;
  dueDate: string;
  allowPartial: boolean;
  notes: string | null;
  invoiceCount?: number;
  paidCount?: number;
  partialCount?: number;
  openCount?: number;
}

export interface DuesInvoiceDTO {
  id: number;
  invoiceCode: string;
  memberId: number;
  memberCode: string;
  memberName: string;
  periodId: number;
  periodCode: string;
  periodName: string;
  amountSnapshot: string;
  paidAmount: string;
  remainingAmount: string;
  status: DuesInvoiceStatus;
  dueDate: string;
  allowPartial: boolean;
}

export interface AttachmentDTO {
  id: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface StatusHistoryDTO {
  id: number;
  fromStatus: TransactionStatus | null;
  toStatus: TransactionStatus;
  changedByName: string;
  note: string | null;
  createdAt: string;
}

export interface TransactionDTO {
  id: number;
  txCode: string;
  type: TransactionType;
  incomeSource: IncomeSource | null;
  status: TransactionStatus;
  txDate: string;
  amount: string;
  accountId: number | null;
  accountName: string | null;
  transferFromAccountId: number | null;
  transferFromAccountName: string | null;
  transferToAccountId: number | null;
  transferToAccountName: string | null;
  categoryId: number | null;
  categoryName: string | null;
  contributorId: number | null;
  contributorName: string | null;
  reversalOfTransactionId: number | null;
  description: string;
  referenceNumber: string | null;
  createdById: number;
  createdByName: string;
  approvedById: number | null;
  approvedByName: string | null;
  approvedAt: string | null;
  decisionNotes: string | null;
  wasteSale?: { saleNotes: string | null; buyerName: string | null } | null;
  duesAllocations?: Array<{ invoiceId: number; invoiceCode: string; allocatedAmount: string }>;
  attachments?: AttachmentDTO[];
  statusHistory?: StatusHistoryDTO[];
  hasApprovedReversal?: boolean;
  createdAt: string;
}

export interface ReportSummaryPayload {
  periodStart: string;
  periodEnd: string;
  totalBalance: string;
  cashBalance: string;
  bankBalance: string;
  totalIncome: string;
  totalExpense: string;
  netCashFlow: string;
  incomeBySource: {
    'INC-001': string;
    'INC-002': string;
    'INC-003': string;
  };
  expenseByCategory: Array<{ categoryName: string; amount: string }>;
  totalTransfers: string;
  openingBalanceTotal: string;
  pendingCount: number;
  duesSummary: {
    totalInvoices: number;
    paidCount: number;
    partialCount: number;
    openCount: number;
    totalBilled: string;
    totalCollected: string;
  };
}

export interface PublicationDTO {
  id: number;
  pubCode: string;
  title: string;
  periodStart: string;
  periodEnd: string;
  summaryJson: ReportSummaryPayload;
  isPublished: boolean;
  publishedByName: string;
  publishedAt: string | null;
  createdAt: string;
}

export interface OrgSettingsDTO {
  organizationName: string;
  rtRwLabel: string;
  allowPartialDues: boolean;
  allowNegativeBalance: boolean;
  requireAttachmentForExpense: boolean;
  approvalNoteThreshold: string;
  defaultDuesAmount: string;
}

export interface AuditLogDTO {
  id: number;
  actorName: string;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface ReconciliationDTO {
  id: number;
  accountId: number;
  accountName: string;
  reconcileDate: string;
  systemBalance: string;
  physicalBalance: string;
  difference: string;
  notes: string | null;
  checkedByName: string;
  createdAt: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Admin',
  CHAIR: 'Ketua',
  TREASURER: 'Bendahara',
  SECRETARY: 'Sekretaris',
  MEMBER: 'Anggota',
};

export const INCOME_SOURCE_LABELS: Record<IncomeSource, string> = {
  'INC-001': 'Iuran Anggota',
  'INC-002': 'Kontribusi Pabrik',
  'INC-003': 'Penjualan Rosok',
};

export const TX_TYPE_LABELS: Record<TransactionType, string> = {
  OPENING_BALANCE: 'Saldo Awal',
  INCOME: 'Pemasukan',
  EXPENSE: 'Pengeluaran',
  TRANSFER: 'Transfer Internal',
  REVERSAL: 'Koreksi / Reversal',
};

export const TX_STATUS_LABELS: Record<TransactionStatus, string> = {
  PENDING: 'Menunggu Persetujuan',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
  VOIDED: 'Dibatalkan',
};

export const INVOICE_STATUS_LABELS: Record<DuesInvoiceStatus, string> = {
  OPEN: 'Belum Bayar',
  PARTIAL: 'Sebagian',
  PAID: 'Lunas',
};
