import type {
  DuesInvoiceStatus,
  IncomeSource,
  TransactionStatus,
  TransactionType,
  UserRole,
} from '../types/sikp.ts';

/**
 * Exact monetary parsing using BigInt minor units (1 Rupiah = 100 sen).
 * Avoids floating-point rounding drift across ledger aggregations.
 */
export function toMinorUnits(value: string | number | bigint): bigint {
  if (typeof value === 'bigint') {
    return value;
  }
  const raw = typeof value === 'number' ? value.toFixed(2) : String(value).trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(`Nominal tidak valid: "${raw}"`);
  }
  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  const [intPart, fracPart = ''] = unsigned.split('.');
  const cents = fracPart.padEnd(2, '0').slice(0, 2);
  const result = BigInt(intPart) * 100n + BigInt(cents);
  return negative ? -result : result;
}

export function fromMinorUnits(minor: bigint): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const intPart = abs / 100n;
  const fracPart = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${intPart.toString()}.${fracPart}`;
}

export function formatRupiah(value: string | number | bigint, withDecimals = false): string {
  const minor = toMinorUnits(value);
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const intPart = abs / 100n;
  const fracPart = (abs % 100n).toString().padStart(2, '0');
  const grouped = intPart.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const prefix = negative ? '-Rp ' : 'Rp ';
  return withDecimals || fracPart !== '00' ? `${prefix}${grouped},${fracPart}` : `${prefix}${grouped}`;
}

export interface LedgerTransaction {
  id: number;
  type: TransactionType;
  incomeSource?: IncomeSource | null;
  status: TransactionStatus;
  txDate: string;
  amount: string;
  accountId: number | null;
  transferFromAccountId: number | null;
  transferToAccountId: number | null;
  categoryId?: number | null;
  reversalOfTransactionId?: number | null;
}

export interface ReversalImpact {
  originalType: TransactionType;
  originalIncomeSource?: IncomeSource | null;
  originalAccountId: number | null;
  originalTransferFromAccountId: number | null;
  originalTransferToAccountId: number | null;
  originalCategoryId?: number | null;
}

/**
 * Computes exact account balances from approved transactions.
 * Formula (Section 13.1):
 *   Saldo = Saldo Awal + Pemasukan Disetujui - Pengeluaran Disetujui + Transfer Masuk - Transfer Keluar (+/- Reversal)
 * Transactions with status PENDING, REJECTED, or VOIDED have zero effect.
 */
export function calculateAccountBalances(
  accountIds: number[],
  transactions: LedgerTransaction[],
  asOfDate?: string,
): Record<number, string> {
  const balances = new Map<number, bigint>();
  for (const id of accountIds) {
    balances.set(id, 0n);
  }

  const byId = new Map<number, LedgerTransaction>();
  for (const tx of transactions) {
    byId.set(tx.id, tx);
  }

  const add = (accountId: number | null | undefined, delta: bigint) => {
    if (accountId == null) return;
    if (!balances.has(accountId)) {
      balances.set(accountId, 0n);
    }
    balances.set(accountId, (balances.get(accountId) ?? 0n) + delta);
  };

  for (const tx of transactions) {
    if (tx.status !== 'APPROVED') continue;
    if (asOfDate && tx.txDate > asOfDate) continue;
    const amt = toMinorUnits(tx.amount);

    if (tx.type === 'OPENING_BALANCE' || tx.type === 'INCOME') {
      add(tx.accountId, amt);
    } else if (tx.type === 'EXPENSE') {
      add(tx.accountId, -amt);
    } else if (tx.type === 'TRANSFER') {
      add(tx.transferFromAccountId, -amt);
      add(tx.transferToAccountId, amt);
    } else if (tx.type === 'REVERSAL' && tx.reversalOfTransactionId != null) {
      const orig = byId.get(tx.reversalOfTransactionId);
      if (!orig) continue;
      if (orig.type === 'OPENING_BALANCE' || orig.type === 'INCOME') {
        add(orig.accountId, -amt);
      } else if (orig.type === 'EXPENSE') {
        add(orig.accountId, amt);
      } else if (orig.type === 'TRANSFER') {
        add(orig.transferFromAccountId, amt);
        add(orig.transferToAccountId, -amt);
      }
    }
  }

  const out: Record<number, string> = {};
  for (const [id, minor] of balances.entries()) {
    out[id] = fromMinorUnits(minor);
  }
  return out;
}

export interface PeriodFlowResult {
  totalIncome: string;
  totalExpense: string;
  netCashFlow: string;
  totalTransfers: string;
  openingBalanceTotal: string;
  incomeBySource: Record<IncomeSource, string>;
  expenseByCategoryId: Record<number, string>;
}

/**
 * Computes period operational cash flow (Section 13.2):
 * - Only APPROVED transactions count.
 * - TRANSFER is excluded from org income/expense totals.
 * - OPENING_BALANCE is excluded from operational income.
 * - REVERSAL offsets its original transaction's category/source consistently.
 */
export function calculatePeriodFlow(
  transactions: LedgerTransaction[],
  periodStart: string,
  periodEnd: string,
): PeriodFlowResult {
  const byId = new Map<number, LedgerTransaction>();
  for (const tx of transactions) {
    byId.set(tx.id, tx);
  }

  let income = 0n;
  let expense = 0n;
  let transfers = 0n;
  let opening = 0n;
  const bySource: Record<IncomeSource, bigint> = {
    'INC-001': 0n,
    'INC-002': 0n,
    'INC-003': 0n,
  };
  const byCategory = new Map<number, bigint>();

  for (const tx of transactions) {
    if (tx.status !== 'APPROVED') continue;
    if (tx.txDate < periodStart || tx.txDate > periodEnd) continue;
    const amt = toMinorUnits(tx.amount);

    if (tx.type === 'OPENING_BALANCE') {
      opening += amt;
    } else if (tx.type === 'INCOME') {
      income += amt;
      if (tx.incomeSource) {
        bySource[tx.incomeSource] += amt;
      }
    } else if (tx.type === 'EXPENSE') {
      expense += amt;
      if (tx.categoryId != null) {
        byCategory.set(tx.categoryId, (byCategory.get(tx.categoryId) ?? 0n) + amt);
      }
    } else if (tx.type === 'TRANSFER') {
      transfers += amt;
    } else if (tx.type === 'REVERSAL' && tx.reversalOfTransactionId != null) {
      const orig = byId.get(tx.reversalOfTransactionId);
      if (!orig) continue;
      if (orig.type === 'OPENING_BALANCE') {
        opening -= amt;
      } else if (orig.type === 'INCOME') {
        income -= amt;
        if (orig.incomeSource) {
          bySource[orig.incomeSource] -= amt;
        }
      } else if (orig.type === 'EXPENSE') {
        expense -= amt;
        if (orig.categoryId != null) {
          byCategory.set(orig.categoryId, (byCategory.get(orig.categoryId) ?? 0n) - amt);
        }
      } else if (orig.type === 'TRANSFER') {
        transfers -= amt;
      }
    }
  }

  const expenseByCategoryId: Record<number, string> = {};
  for (const [catId, val] of byCategory.entries()) {
    expenseByCategoryId[catId] = fromMinorUnits(val);
  }

  return {
    totalIncome: fromMinorUnits(income),
    totalExpense: fromMinorUnits(expense),
    netCashFlow: fromMinorUnits(income - expense),
    totalTransfers: fromMinorUnits(transfers),
    openingBalanceTotal: fromMinorUnits(opening),
    incomeBySource: {
      'INC-001': fromMinorUnits(bySource['INC-001']),
      'INC-002': fromMinorUnits(bySource['INC-002']),
      'INC-003': fromMinorUnits(bySource['INC-003']),
    },
    expenseByCategoryId,
  };
}

/**
 * Computes invoice paid amount and status strictly from APPROVED payments (and offsets from approved reversals).
 */
export function evaluateInvoiceStatus(
  amountSnapshot: string,
  approvedPayments: Array<{ allocatedAmount: string }>,
): { paidAmount: string; remainingAmount: string; status: DuesInvoiceStatus } {
  const billed = toMinorUnits(amountSnapshot);
  let paid = 0n;
  for (const p of approvedPayments) {
    paid += toMinorUnits(p.allocatedAmount);
  }
  if (paid < 0n) paid = 0n;
  const remaining = billed - paid > 0n ? billed - paid : 0n;

  let status: DuesInvoiceStatus = 'OPEN';
  if (paid >= billed && billed > 0n) {
    status = 'PAID';
  } else if (paid > 0n) {
    status = 'PARTIAL';
  }

  return {
    paidAmount: fromMinorUnits(paid),
    remainingAmount: fromMinorUnits(remaining),
    status,
  };
}

export function validateDuesPaymentAllocation(params: {
  amountSnapshot: string;
  approvedPaidAmount: string;
  paymentAmount: string;
  allowPartial: boolean;
}): { ok: true } | { ok: false; message: string } {
  const billed = toMinorUnits(params.amountSnapshot);
  const alreadyPaid = toMinorUnits(params.approvedPaidAmount);
  const payment = toMinorUnits(params.paymentAmount);

  if (payment <= 0n) {
    return { ok: false, message: 'Nominal pembayaran harus lebih besar dari nol.' };
  }
  const remaining = billed - alreadyPaid;
  if (remaining <= 0n) {
    return { ok: false, message: 'Tagihan ini sudah lunas.' };
  }
  if (payment > remaining) {
    return {
      ok: false,
      message: `Pembayaran melebihi sisa tagihan (${formatRupiah(fromMinorUnits(remaining))}).`,
    };
  }
  if (!params.allowPartial && payment !== remaining) {
    return {
      ok: false,
      message: `Pembayaran parsial dinonaktifkan. Nominal harus penuh sebesar ${formatRupiah(fromMinorUnits(remaining))}.`,
    };
  }
  return { ok: true };
}

/**
 * RBAC and Business Rule Guards (Section 4.1 & 6.1)
 */
export function canApproveTransaction(params: {
  actorUserId: number;
  actorRole: UserRole;
  createdById: number;
  currentStatus: TransactionStatus;
}): { ok: true } | { ok: false; code: 'FORBIDDEN' | 'SELF_APPROVAL' | 'INVALID_STATUS'; message: string } {
  if (params.actorRole !== 'CHAIR') {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Hanya Ketua (CHAIR) yang berwenang menyetujui atau menolak transaksi.',
    };
  }
  if (params.actorUserId === params.createdById) {
    return {
      ok: false,
      code: 'SELF_APPROVAL',
      message: 'Pembuat transaksi tidak diperbolehkan menyetujui transaksinya sendiri.',
    };
  }
  if (params.currentStatus !== 'PENDING') {
    return {
      ok: false,
      code: 'INVALID_STATUS',
      message: 'Hanya transaksi berstatus Menunggu Persetujuan yang dapat diproses.',
    };
  }
  return { ok: true };
}

export function canDeleteTransactionDirectly(status: TransactionStatus): boolean {
  return status === 'PENDING';
}

export function canReverseTransaction(params: {
  actorRole: UserRole;
  targetType: TransactionType;
  targetStatus: TransactionStatus;
  alreadyReversed: boolean;
}): { ok: true } | { ok: false; message: string } {
  if (params.actorRole !== 'TREASURER' && params.actorRole !== 'CHAIR') {
    return { ok: false, message: 'Role Anda tidak berwenang membuat koreksi/reversal.' };
  }
  if (params.targetStatus !== 'APPROVED') {
    return { ok: false, message: 'Hanya transaksi yang sudah disetujui yang dapat direversal.' };
  }
  if (params.targetType === 'REVERSAL') {
    return { ok: false, message: 'Transaksi reversal tidak dapat direversal ulang.' };
  }
  if (params.alreadyReversed) {
    return { ok: false, message: 'Transaksi ini sudah memiliki reversal yang aktif.' };
  }
  return { ok: true };
}

export function validateTransferAccounts(
  fromAccountId: number,
  toAccountId: number,
  amount: string,
): { ok: true } | { ok: false; message: string } {
  if (!Number.isInteger(fromAccountId) || !Number.isInteger(toAccountId)) {
    return { ok: false, message: 'Akun asal dan tujuan harus dipilih.' };
  }
  if (fromAccountId === toAccountId) {
    return { ok: false, message: 'Akun asal dan akun tujuan transfer harus berbeda.' };
  }
  const minor = toMinorUnits(amount);
  if (minor <= 0n) {
    return { ok: false, message: 'Nominal transfer harus lebih besar dari nol.' };
  }
  return { ok: true };
}

export function canViewFullAccountNumber(role: UserRole): boolean {
  return role === 'TREASURER' || role === 'ADMIN';
}

export function maskAccountNumber(accountNumber: string | null | undefined, role: UserRole): string | null {
  if (!accountNumber) return null;
  if (canViewFullAccountNumber(role)) return accountNumber;
  const cleaned = accountNumber.replace(/\s+/g, '');
  if (cleaned.length <= 4) return '••••';
  return `${'•'.repeat(Math.max(4, cleaned.length - 4))}${cleaned.slice(-4)}`;
}

export const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB

export function validateAttachmentUpload(params: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}): { ok: true } | { ok: false; message: string } {
  const safeName = params.fileName.trim();
  if (!safeName || safeName.length > 180) {
    return { ok: false, message: 'Nama file bukti transaksi tidak valid.' };
  }
  if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(params.mimeType)) {
    return {
      ok: false,
      message: 'Format file tidak diizinkan. Gunakan JPG, PNG, WebP, atau PDF.',
    };
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { ok: false, message: 'Ukuran file tidak valid.' };
  }
  if (params.sizeBytes > MAX_ATTACHMENT_BYTES) {
    return { ok: false, message: 'Ukuran file melebihi batas maksimal 2 MB.' };
  }
  return { ok: true };
}

/**
 * Neutralizes spreadsheet formula injection (CSV export safety) and quotes values cleanly.
 */
export function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw == null ? '' : String(raw);
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  const escaped = formulaSafe.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * Admin Override & Reset-to-0 Guards (ADR-001)
 * Strictly restricted to ADMIN; prevents self-deletion and losing the last active ADMIN.
 */
export const ADMIN_RESET_SCOPES = [
  'transactions',
  'audit_logs',
  'dues',
  'reconciliations',
  'publications',
  'all_financial',
  'full_reset',
] as const;

export type AdminResetScope = (typeof ADMIN_RESET_SCOPES)[number];

export function isAdminResetScope(scope: string): scope is AdminResetScope {
  return (ADMIN_RESET_SCOPES as readonly string[]).includes(scope);
}

export function canAdminForceEditOrDeleteTransaction(actorRole: UserRole): boolean {
  return actorRole === 'ADMIN';
}

export function canAdminDeleteUser(params: {
  actorUserId: number;
  actorRole: UserRole;
  targetUserId: number;
  targetRole: UserRole;
  targetIsActive: boolean;
  activeAdminCount: number;
}): { ok: true } | { ok: false; code: 'FORBIDDEN' | 'SELF_DELETE' | 'LAST_ADMIN'; message: string } {
  if (params.actorRole !== 'ADMIN') {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Hanya Admin yang berwenang menghapus akun pengguna.',
    };
  }
  if (params.actorUserId === params.targetUserId) {
    return {
      ok: false,
      code: 'SELF_DELETE',
      message: 'Anda tidak dapat menghapus akun Admin yang sedang digunakan.',
    };
  }
  if (params.targetRole === 'ADMIN' && params.targetIsActive && params.activeAdminCount <= 1) {
    return {
      ok: false,
      code: 'LAST_ADMIN',
      message: 'Tidak dapat menghapus satu-satunya akun Admin aktif.',
    };
  }
  return { ok: true };
}

export function canAdminUpdateUser(params: {
  actorRole: UserRole;
  currentRole: UserRole;
  currentIsActive: boolean;
  nextRole: UserRole;
  nextIsActive: boolean;
  activeAdminCount: number;
}): { ok: true } | { ok: false; code: 'FORBIDDEN' | 'LAST_ADMIN'; message: string } {
  if (params.actorRole !== 'ADMIN') {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Hanya Admin yang berwenang mengubah akun atau peran pengguna.',
    };
  }
  const currentlyActiveAdmin = params.currentRole === 'ADMIN' && params.currentIsActive;
  const staysActiveAdmin = params.nextRole === 'ADMIN' && params.nextIsActive;
  if (currentlyActiveAdmin && !staysActiveAdmin && params.activeAdminCount <= 1) {
    return {
      ok: false,
      code: 'LAST_ADMIN',
      message: 'Minimal harus terdapat satu akun Admin aktif di sistem.',
    };
  }
  return { ok: true };
}

export function validateAdminResetRequest(params: {
  actorRole: UserRole;
  scope: string;
  confirmationText: string;
}):
  | { ok: true; scope: AdminResetScope }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_SCOPE' | 'CONFIRMATION_REQUIRED'; message: string } {
  if (params.actorRole !== 'ADMIN') {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Hanya Admin yang berwenang melakukan reset data ke 0.',
    };
  }
  if (!isAdminResetScope(params.scope)) {
    return {
      ok: false,
      code: 'INVALID_SCOPE',
      message: 'Cakupan reset data tidak dikenali.',
    };
  }
  if (params.confirmationText.trim() !== 'RESET') {
    return {
      ok: false,
      code: 'CONFIRMATION_REQUIRED',
      message: 'Ketik kata RESET dengan huruf kapital untuk mengonfirmasi penghapusan massal.',
    };
  }
  return { ok: true, scope: params.scope };
}

