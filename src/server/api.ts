import express, { type Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  cashAccounts,
  contributors,
  duesInvoices,
  duesPayments,
  duesPeriods,
  members,
  orgSettings,
  reconciliationRecords,
  reportPublications,
  transactionAttachments,
  transactionCategories,
  transactions,
  transactionStatusHistory,
  users,
  wasteSales,
} from '../db/schema.ts';
import {
  calculateAccountBalances,
  calculatePeriodFlow,
  canApproveTransaction,
  canDeleteTransactionDirectly,
  canReverseTransaction,
  escapeCsvCell,
  evaluateInvoiceStatus,
  fromMinorUnits,
  maskAccountNumber,
  toMinorUnits,
  validateAttachmentUpload,
  validateDuesPaymentAllocation,
  validateTransferAccounts,
  type LedgerTransaction,
} from '../lib/ledger.ts';
import { recordAuditLog, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { DEFAULT_ORG_SETTINGS, ensureBaseSeedData, loadSampleUatData } from './seed.ts';
import type {
  DuesInvoiceDTO,
  OrgSettingsDTO,
  ReportSummaryPayload,
  TransactionDTO,
  UserRole,
} from '../types/sikp.ts';

export const apiRouter = express.Router();

const UPLOAD_BASE_DIR = path.resolve(process.cwd(), '.private_uploads');

function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_BASE_DIR)) {
    fs.mkdirSync(UPLOAD_BASE_DIR, { recursive: true });
  }
}

function makeRequestId(req: AuthRequest): string {
  if (!req.requestId) {
    req.requestId = crypto.randomUUID();
  }
  return req.requestId;
}

function sendOk<T>(req: AuthRequest, res: Response, data: T, status = 200) {
  res.status(status).json({
    success: true,
    data,
    meta: { requestId: makeRequestId(req) },
  });
}

function sendErr(
  res: Response,
  status: number,
  code: string,
  message: string,
  details: unknown[] = [],
) {
  res.status(status).json({
    success: false,
    error: { code, message, details },
  });
}

async function getOrgSettings(): Promise<OrgSettingsDTO> {
  const rows = await db
    .select()
    .from(orgSettings)
    .where(eq(orgSettings.key, 'general'))
    .limit(1);
  if (!rows.length) {
    return DEFAULT_ORG_SETTINGS;
  }
  return { ...DEFAULT_ORG_SETTINGS, ...(rows[0].valueJson as Partial<OrgSettingsDTO>) };
}

async function nextCode(prefix: string, dateStr: string, tableName: 'transactions' | 'dues_invoices' | 'report_publications'): Promise<string> {
  const ym = dateStr.slice(0, 7).replace('-', '');
  const randomSuffix = crypto.randomInt(1000, 9999);
  if (tableName === 'transactions') {
    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(transactions);
    return `${prefix}-${ym}-${String(count + 1).padStart(4, '0')}`;
  }
  if (tableName === 'dues_invoices') {
    return `${prefix}-${ym}-${randomSuffix}`;
  }
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(reportPublications);
  return `${prefix}-${ym}-${String(count + 1).padStart(2, '0')}`;
}

async function computeSummaryPayload(
  periodStart: string,
  periodEnd: string,
): Promise<ReportSummaryPayload> {
  const [accountsRows, txRows, catRows, invoiceRows] = await Promise.all([
    db.select().from(cashAccounts).where(eq(cashAccounts.isActive, true)),
    db.select().from(transactions),
    db.select().from(transactionCategories),
    db.select().from(duesInvoices),
  ]);

  const ledgerTx: LedgerTransaction[] = txRows.map((t) => ({
    id: t.id,
    type: t.type,
    incomeSource: t.incomeSource,
    status: t.status,
    txDate: t.txDate,
    amount: t.amount,
    accountId: t.accountId,
    transferFromAccountId: t.transferFromAccountId,
    transferToAccountId: t.transferToAccountId,
    categoryId: t.categoryId,
    reversalOfTransactionId: t.reversalOfTransactionId,
  }));

  const balances = calculateAccountBalances(
    accountsRows.map((a) => a.id),
    ledgerTx,
    periodEnd,
  );

  let cashMinor = 0n;
  let bankMinor = 0n;
  for (const a of accountsRows) {
    const balMinor = toMinorUnits(balances[a.id] ?? '0.00');
    if (a.type === 'CASH') cashMinor += balMinor;
    else bankMinor += balMinor;
  }

  const flow = calculatePeriodFlow(ledgerTx, periodStart, periodEnd);
  const catMap = new Map(catRows.map((c) => [c.id, c.name]));

  let totalBilled = 0n;
  let totalCollected = 0n;
  let paidCount = 0;
  let partialCount = 0;
  let openCount = 0;
  for (const inv of invoiceRows) {
    totalBilled += toMinorUnits(inv.amountSnapshot);
    totalCollected += toMinorUnits(inv.paidAmount);
    if (inv.status === 'PAID') paidCount += 1;
    else if (inv.status === 'PARTIAL') partialCount += 1;
    else openCount += 1;
  }

  return {
    periodStart,
    periodEnd,
    totalBalance: fromMinorUnits(cashMinor + bankMinor),
    cashBalance: fromMinorUnits(cashMinor),
    bankBalance: fromMinorUnits(bankMinor),
    totalIncome: flow.totalIncome,
    totalExpense: flow.totalExpense,
    netCashFlow: flow.netCashFlow,
    incomeBySource: flow.incomeBySource,
    expenseByCategory: Object.entries(flow.expenseByCategoryId)
      .map(([id, amount]) => ({
        categoryName: catMap.get(Number(id)) ?? 'Lain-lain',
        amount,
      }))
      .sort((a, b) => Number(toMinorUnits(b.amount) - toMinorUnits(a.amount))),
    totalTransfers: flow.totalTransfers,
    openingBalanceTotal: flow.openingBalanceTotal,
    pendingCount: txRows.filter((t) => t.status === 'PENDING').length,
    duesSummary: {
      totalInvoices: invoiceRows.length,
      paidCount,
      partialCount,
      openCount,
      totalBilled: fromMinorUnits(totalBilled),
      totalCollected: fromMinorUnits(totalCollected),
    },
  };
}

async function recalculateInvoiceFromDb(
  txClient: Parameters<Parameters<typeof db.transaction>[0]>[0],
  invoiceId: number,
) {
  const [inv] = await txClient
    .select()
    .from(duesInvoices)
    .where(eq(duesInvoices.id, invoiceId))
    .limit(1);
  if (!inv) return;

  const allocs = await txClient
    .select({
      allocatedAmount: duesPayments.allocatedAmount,
      txId: transactions.id,
      txStatus: transactions.status,
    })
    .from(duesPayments)
    .innerJoin(transactions, eq(duesPayments.transactionId, transactions.id))
    .where(eq(duesPayments.invoiceId, invoiceId));

  // Find approved reversals targeting any of these transactions
  const txIds = allocs.map((a) => a.txId);
  const reversedSet = new Set<number>();
  if (txIds.length > 0) {
    const revRows = await txClient
      .select({ refId: transactions.reversalOfTransactionId })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, 'REVERSAL'),
          eq(transactions.status, 'APPROVED'),
          inArray(transactions.reversalOfTransactionId, txIds),
        ),
      );
    for (const r of revRows) {
      if (r.refId != null) reversedSet.add(r.refId);
    }
  }

  const effectiveApprovedPayments = allocs.filter(
    (a) => a.txStatus === 'APPROVED' && !reversedSet.has(a.txId),
  );

  const computed = evaluateInvoiceStatus(inv.amountSnapshot, effectiveApprovedPayments);
  await txClient
    .update(duesInvoices)
    .set({
      paidAmount: computed.paidAmount,
      status: computed.status,
      updatedAt: new Date(),
    })
    .where(eq(duesInvoices.id, invoiceId));
}

async function hydrateTransactions(rawRows: Array<typeof transactions.$inferSelect>): Promise<TransactionDTO[]> {
  if (rawRows.length === 0) return [];
  const txIds = rawRows.map((r) => r.id);

  const [accRows, catRows, conRows, userRows, wsRows, dpRows, attRows, histRows, revRows] =
    await Promise.all([
      db.select({ id: cashAccounts.id, name: cashAccounts.name }).from(cashAccounts),
      db.select({ id: transactionCategories.id, name: transactionCategories.name }).from(transactionCategories),
      db.select({ id: contributors.id, name: contributors.name }).from(contributors),
      db.select({ id: users.id, fullName: users.fullName }).from(users),
      db.select().from(wasteSales).where(inArray(wasteSales.transactionId, txIds)),
      db
        .select({
          transactionId: duesPayments.transactionId,
          invoiceId: duesPayments.invoiceId,
          invoiceCode: duesInvoices.invoiceCode,
          allocatedAmount: duesPayments.allocatedAmount,
        })
        .from(duesPayments)
        .innerJoin(duesInvoices, eq(duesPayments.invoiceId, duesInvoices.id))
        .where(inArray(duesPayments.transactionId, txIds)),
      db
        .select({
          id: transactionAttachments.id,
          transactionId: transactionAttachments.transactionId,
          fileName: transactionAttachments.fileName,
          mimeType: transactionAttachments.mimeType,
          sizeBytes: transactionAttachments.sizeBytes,
          createdAt: transactionAttachments.createdAt,
        })
        .from(transactionAttachments)
        .where(inArray(transactionAttachments.transactionId, txIds)),
      db
        .select()
        .from(transactionStatusHistory)
        .where(inArray(transactionStatusHistory.transactionId, txIds))
        .orderBy(desc(transactionStatusHistory.createdAt)),
      db
        .select({
          reversalOfTransactionId: transactions.reversalOfTransactionId,
          status: transactions.status,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.type, 'REVERSAL'),
            inArray(transactions.reversalOfTransactionId, txIds),
          ),
        ),
    ]);

  const accMap = new Map(accRows.map((a) => [a.id, a.name]));
  const catMap = new Map(catRows.map((c) => [c.id, c.name]));
  const conMap = new Map(conRows.map((c) => [c.id, c.name]));
  const userMap = new Map(userRows.map((u) => [u.id, u.fullName]));
  const wsMap = new Map(wsRows.map((w) => [w.transactionId, { saleNotes: w.saleNotes, buyerName: w.buyerName }]));
  const reversedMap = new Set(
    revRows.filter((r) => r.status === 'APPROVED' || r.status === 'PENDING').map((r) => r.reversalOfTransactionId),
  );

  return rawRows.map((t) => ({
    id: t.id,
    txCode: t.txCode,
    type: t.type,
    incomeSource: t.incomeSource,
    status: t.status,
    txDate: t.txDate,
    amount: t.amount,
    accountId: t.accountId,
    accountName: t.accountId != null ? accMap.get(t.accountId) ?? null : null,
    transferFromAccountId: t.transferFromAccountId,
    transferFromAccountName:
      t.transferFromAccountId != null ? accMap.get(t.transferFromAccountId) ?? null : null,
    transferToAccountId: t.transferToAccountId,
    transferToAccountName:
      t.transferToAccountId != null ? accMap.get(t.transferToAccountId) ?? null : null,
    categoryId: t.categoryId,
    categoryName: t.categoryId != null ? catMap.get(t.categoryId) ?? null : null,
    contributorId: t.contributorId,
    contributorName: t.contributorId != null ? conMap.get(t.contributorId) ?? null : null,
    reversalOfTransactionId: t.reversalOfTransactionId,
    description: t.description,
    referenceNumber: t.referenceNumber,
    createdById: t.createdById,
    createdByName: userMap.get(t.createdById) ?? 'Pengguna',
    approvedById: t.approvedById,
    approvedByName: t.approvedById != null ? userMap.get(t.approvedById) ?? null : null,
    approvedAt: t.approvedAt ? t.approvedAt.toISOString() : null,
    decisionNotes: t.decisionNotes,
    wasteSale: wsMap.get(t.id) ?? null,
    duesAllocations: dpRows
      .filter((d) => d.transactionId === t.id)
      .map((d) => ({
        invoiceId: d.invoiceId,
        invoiceCode: d.invoiceCode,
        allocatedAmount: d.allocatedAmount,
      })),
    attachments: attRows
      .filter((a) => a.transactionId === t.id)
      .map((a) => ({
        id: a.id,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        createdAt: a.createdAt.toISOString(),
      })),
    statusHistory: histRows
      .filter((h) => h.transactionId === t.id)
      .map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        changedByName: userMap.get(h.changedById) ?? 'Pengguna',
        note: h.note,
        createdAt: h.createdAt.toISOString(),
      })),
    hasApprovedReversal: reversedMap.has(t.id),
    createdAt: t.createdAt.toISOString(),
  }));
}

// ============================================================================
// PUBLIC ENDPOINT (only published transparency reports — zero private data!)
// ============================================================================
apiRouter.get('/public/overview', async (req: AuthRequest, res: Response) => {
  try {
    await ensureBaseSeedData();
    const settings = await getOrgSettings();
    const pubs = await db
      .select({
        id: reportPublications.id,
        pubCode: reportPublications.pubCode,
        title: reportPublications.title,
        periodStart: reportPublications.periodStart,
        periodEnd: reportPublications.periodEnd,
        summaryJson: reportPublications.summaryJson,
        isPublished: reportPublications.isPublished,
        publishedAt: reportPublications.publishedAt,
        createdAt: reportPublications.createdAt,
        publishedByName: users.fullName,
      })
      .from(reportPublications)
      .innerJoin(users, eq(reportPublications.publishedById, users.id))
      .where(eq(reportPublications.isPublished, true))
      .orderBy(desc(reportPublications.publishedAt));

    sendOk(req, res, {
      organizationName: settings.organizationName,
      rtRwLabel: settings.rtRwLabel,
      publications: pubs.map((p) => ({
        ...p,
        publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
        createdAt: p.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Public overview error:', error);
    sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat ringkasan laporan publik.');
  }
});

// ============================================================================
// AUTH
// ============================================================================
apiRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureBaseSeedData();
    sendOk(req, res, { user: req.appUser });
  } catch (error) {
    console.error('Auth me error:', error);
    sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat profil pengguna.');
  }
});

apiRouter.post('/auth/logout', (req: AuthRequest, res: Response) => {
  sendOk(req, res, { loggedOut: true });
});

// ============================================================================
// ADMIN: LOAD SAMPLE UAT DATA & USER MANAGEMENT
// ============================================================================
apiRouter.post(
  '/admin/load-sample-data',
  requireAuth,
  requireRole('ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await loadSampleUatData();
      if (result.seeded) {
        await recordAuditLog({
          actorUserId: req.appUser!.id,
          action: 'SAMPLE_DATA_LOADED',
          entityType: 'system',
          entityId: 'seed',
          summary: 'Memuat data contoh UAT awal untuk pengujian alur SIKP',
          ipAddress: req.ip,
        });
      }
      sendOk(req, res, result);
    } catch (error) {
      console.error('Load sample data error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat data contoh.');
    }
  },
);

apiRouter.get(
  '/users',
  requireAuth,
  requireRole('ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          isActive: users.isActive,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt));
      sendOk(req, res, rows);
    } catch (error) {
      console.error('Fetch users error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat daftar pengguna.');
    }
  },
);

const updateUserSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  role: z.enum(['ADMIN', 'CHAIR', 'TREASURER', 'SECRETARY', 'MEMBER']).optional(),
  isActive: z.boolean().optional(),
});

apiRouter.patch(
  '/users/:id',
  requireAuth,
  requireRole('ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId)) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'ID pengguna tidak valid.');
        return;
      }
      const parsed = updateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Data pengguna tidak valid.', parsed.error.issues);
        return;
      }
      const [before] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
      if (!before) {
        sendErr(res, 404, 'NOT_FOUND', 'Pengguna tidak ditemukan.');
        return;
      }
      const [updated] = await db
        .update(users)
        .set({
          ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName.trim() } : {}),
          ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
          ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, targetId))
        .returning({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          isActive: users.isActive,
        });

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'USER_UPDATED',
        entityType: 'users',
        entityId: targetId,
        summary: `Memperbarui pengguna ${updated.email} (peran: ${updated.role}, aktif: ${updated.isActive})`,
        beforeJson: { role: before.role, isActive: before.isActive },
        afterJson: { role: updated.role, isActive: updated.isActive },
        ipAddress: req.ip,
      });

      sendOk(req, res, updated);
    } catch (error) {
      console.error('Update user error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memperbarui pengguna.');
    }
  },
);

// ============================================================================
// SETTINGS
// ============================================================================
apiRouter.get('/settings', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const settings = await getOrgSettings();
    sendOk(req, res, settings);
  } catch (error) {
    console.error('Fetch settings error:', error);
    sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat pengaturan organisasi.');
  }
});

const settingsSchema = z.object({
  organizationName: z.string().min(2).max(120),
  rtRwLabel: z.string().max(120),
  allowPartialDues: z.boolean(),
  allowNegativeBalance: z.boolean(),
  requireAttachmentForExpense: z.boolean(),
  approvalNoteThreshold: z.string().regex(/^\d+(\.\d{1,2})?$/),
  defaultDuesAmount: z.string().regex(/^\d+(\.\d{1,2})?$/),
});

apiRouter.put(
  '/settings',
  requireAuth,
  requireRole('ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = settingsSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Pengaturan tidak valid.', parsed.error.issues);
        return;
      }
      const before = await getOrgSettings();
      await db
        .insert(orgSettings)
        .values({
          key: 'general',
          valueJson: parsed.data,
          updatedById: req.appUser!.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: orgSettings.key,
          set: {
            valueJson: parsed.data,
            updatedById: req.appUser!.id,
            updatedAt: new Date(),
          },
        });

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'SETTINGS_UPDATED',
        entityType: 'org_settings',
        entityId: 'general',
        summary: 'Memperbarui konfigurasi kebijakan organisasi SIKP',
        beforeJson: before,
        afterJson: parsed.data,
        ipAddress: req.ip,
      });

      sendOk(req, res, parsed.data);
    } catch (error) {
      console.error('Save settings error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal menyimpan pengaturan organisasi.');
    }
  },
);

// ============================================================================
// MEMBERS
// ============================================================================
apiRouter.get(
  '/members',
  requireAuth,
  requireRole('ADMIN', 'CHAIR', 'TREASURER', 'SECRETARY'),
  async (req: AuthRequest, res: Response) => {
    try {
      const search = String(req.query.search ?? '').trim().toLowerCase();
      const statusFilter = String(req.query.status ?? '').trim();
      const rows = await db.select().from(members).orderBy(members.memberCode);
      const filtered = rows.filter((m) => {
        if (statusFilter && statusFilter !== 'ALL' && m.status !== statusFilter) return false;
        if (
          search &&
          !m.fullName.toLowerCase().includes(search) &&
          !m.memberCode.toLowerCase().includes(search) &&
          !(m.address ?? '').toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      });
      sendOk(req, res, filtered);
    } catch (error) {
      console.error('Fetch members error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat daftar anggota.');
    }
  },
);

const memberCreateSchema = z.object({
  memberCode: z.string().min(2).max(30),
  fullName: z.string().min(2).max(120),
  phone: z.string().max(30).nullable().optional(),
  address: z.string().max(250).nullable().optional(),
  joinedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().max(500).nullable().optional(),
  userId: z.number().int().positive().nullable().optional(),
});

apiRouter.post(
  '/members',
  requireAuth,
  requireRole('ADMIN', 'SECRETARY'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = memberCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Data anggota tidak valid.', parsed.error.issues);
        return;
      }
      const [inserted] = await db
        .insert(members)
        .values({
          memberCode: parsed.data.memberCode.trim().toUpperCase(),
          fullName: parsed.data.fullName.trim(),
          phone: parsed.data.phone?.trim() || null,
          address: parsed.data.address?.trim() || null,
          joinedDate: parsed.data.joinedDate,
          notes: parsed.data.notes?.trim() || null,
          userId: parsed.data.userId ?? null,
          status: 'ACTIVE',
        })
        .returning();

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'MEMBER_CREATED',
        entityType: 'members',
        entityId: inserted.id,
        summary: `Menambah anggota ${inserted.memberCode} - ${inserted.fullName}`,
        afterJson: inserted,
        ipAddress: req.ip,
      });
      sendOk(req, res, inserted, 201);
    } catch (error) {
      console.error('Create member error:', error);
      sendErr(res, 400, 'MEMBER_CREATE_FAILED', 'Gagal menambah anggota. Pastikan kode anggota unik.');
    }
  },
);

const memberPatchSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  phone: z.string().max(30).nullable().optional(),
  address: z.string().max(250).nullable().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  notes: z.string().max(500).nullable().optional(),
  userId: z.number().int().positive().nullable().optional(),
});

apiRouter.patch(
  '/members/:id',
  requireAuth,
  requireRole('ADMIN', 'SECRETARY'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'ID anggota tidak valid.');
        return;
      }
      const parsed = memberPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Perubahan anggota tidak valid.', parsed.error.issues);
        return;
      }
      const [before] = await db.select().from(members).where(eq(members.id, id)).limit(1);
      if (!before) {
        sendErr(res, 404, 'NOT_FOUND', 'Anggota tidak ditemukan.');
        return;
      }
      const [updated] = await db
        .update(members)
        .set({
          ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName.trim() } : {}),
          ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone?.trim() || null } : {}),
          ...(parsed.data.address !== undefined ? { address: parsed.data.address?.trim() || null } : {}),
          ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
          ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes?.trim() || null } : {}),
          ...(parsed.data.userId !== undefined ? { userId: parsed.data.userId } : {}),
          updatedAt: new Date(),
        })
        .where(eq(members.id, id))
        .returning();

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'MEMBER_UPDATED',
        entityType: 'members',
        entityId: id,
        summary: `Memperbarui anggota ${updated.memberCode} - ${updated.fullName}`,
        beforeJson: before,
        afterJson: updated,
        ipAddress: req.ip,
      });
      sendOk(req, res, updated);
    } catch (error) {
      console.error('Update member error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memperbarui anggota.');
    }
  },
);

// ============================================================================
// CASH ACCOUNTS (masking full bank account numbers for non-privileged roles!)
// ============================================================================
apiRouter.get(
  '/cash-accounts',
  requireAuth,
  requireRole('ADMIN', 'CHAIR', 'TREASURER', 'SECRETARY'),
  async (req: AuthRequest, res: Response) => {
    try {
      const [accRows, txRows] = await Promise.all([
        db.select().from(cashAccounts).orderBy(cashAccounts.id),
        db.select().from(transactions),
      ]);
      const balances = calculateAccountBalances(
        accRows.map((a) => a.id),
        txRows.map((t) => ({
          id: t.id,
          type: t.type,
          incomeSource: t.incomeSource,
          status: t.status,
          txDate: t.txDate,
          amount: t.amount,
          accountId: t.accountId,
          transferFromAccountId: t.transferFromAccountId,
          transferToAccountId: t.transferToAccountId,
          categoryId: t.categoryId,
          reversalOfTransactionId: t.reversalOfTransactionId,
        })),
      );
      const result = accRows.map((a) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        bankName: a.bankName,
        accountNumber: maskAccountNumber(a.accountNumber, req.appUser!.role),
        accountHolder: a.accountHolder,
        description: a.description,
        isActive: a.isActive,
        balance: balances[a.id] ?? '0.00',
      }));
      sendOk(req, res, result);
    } catch (error) {
      console.error('Fetch cash accounts error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat daftar akun kas.');
    }
  },
);

const cashAccountSchema = z.object({
  name: z.string().min(2).max(100),
  type: z.enum(['CASH', 'BANK']),
  bankName: z.string().max(80).nullable().optional(),
  accountNumber: z.string().max(50).nullable().optional(),
  accountHolder: z.string().max(120).nullable().optional(),
  description: z.string().max(250).nullable().optional(),
});

apiRouter.post(
  '/cash-accounts',
  requireAuth,
  requireRole('ADMIN', 'TREASURER'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = cashAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Data akun kas tidak valid.', parsed.error.issues);
        return;
      }
      const [created] = await db
        .insert(cashAccounts)
        .values({
          name: parsed.data.name.trim(),
          type: parsed.data.type,
          bankName: parsed.data.type === 'BANK' ? parsed.data.bankName?.trim() || null : null,
          accountNumber:
            parsed.data.type === 'BANK' ? parsed.data.accountNumber?.trim() || null : null,
          accountHolder:
            parsed.data.type === 'BANK' ? parsed.data.accountHolder?.trim() || null : null,
          description: parsed.data.description?.trim() || null,
          isActive: true,
        })
        .returning();

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'CASH_ACCOUNT_CREATED',
        entityType: 'cash_accounts',
        entityId: created.id,
        summary: `Menambah akun ${created.type === 'CASH' ? 'Kas Tunai' : 'Rekening Bank'}: ${created.name}`,
        ipAddress: req.ip,
      });
      sendOk(req, res, { ...created, balance: '0.00' }, 201);
    } catch (error) {
      console.error('Create cash account error:', error);
      sendErr(res, 400, 'ACCOUNT_CREATE_FAILED', 'Gagal menambah akun kas. Pastikan nama akun unik.');
    }
  },
);

// ============================================================================
// CATEGORIES & CONTRIBUTORS
// ============================================================================
apiRouter.get('/categories', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(transactionCategories)
      .orderBy(transactionCategories.kind, transactionCategories.name);
    sendOk(req, res, rows);
  } catch (error) {
    console.error('Fetch categories error:', error);
    sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat kategori.');
  }
});

const categorySchema = z.object({
  name: z.string().min(2).max(100),
  kind: z.enum(['INCOME', 'EXPENSE']),
  description: z.string().max(250).nullable().optional(),
});

apiRouter.post(
  '/categories',
  requireAuth,
  requireRole('ADMIN', 'TREASURER'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = categorySchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Data kategori tidak valid.', parsed.error.issues);
        return;
      }
      const [created] = await db
        .insert(transactionCategories)
        .values({
          name: parsed.data.name.trim(),
          kind: parsed.data.kind,
          description: parsed.data.description?.trim() || null,
          isActive: true,
        })
        .returning();
      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'CATEGORY_CREATED',
        entityType: 'transaction_categories',
        entityId: created.id,
        summary: `Menambah kategori ${created.kind}: ${created.name}`,
        ipAddress: req.ip,
      });
      sendOk(req, res, created, 201);
    } catch (error) {
      console.error('Create category error:', error);
      sendErr(res, 400, 'CATEGORY_CREATE_FAILED', 'Gagal menambah kategori.');
    }
  },
);

apiRouter.get(
  '/contributors',
  requireAuth,
  requireRole('ADMIN', 'CHAIR', 'TREASURER', 'SECRETARY'),
  async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db.select().from(contributors).orderBy(contributors.name);
      sendOk(req, res, rows);
    } catch (error) {
      console.error('Fetch contributors error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat daftar kontributor.');
    }
  },
);

const contributorSchema = z.object({
  name: z.string().min(2).max(120),
  contactPerson: z.string().max(100).nullable().optional(),
  phone: z.string().max(30).nullable().optional(),
  address: z.string().max(250).nullable().optional(),
  notes: z.string().max(300).nullable().optional(),
});

apiRouter.post(
  '/contributors',
  requireAuth,
  requireRole('ADMIN', 'TREASURER'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = contributorSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Data kontributor tidak valid.', parsed.error.issues);
        return;
      }
      const [created] = await db
        .insert(contributors)
        .values({
          name: parsed.data.name.trim(),
          contactPerson: parsed.data.contactPerson?.trim() || null,
          phone: parsed.data.phone?.trim() || null,
          address: parsed.data.address?.trim() || null,
          notes: parsed.data.notes?.trim() || null,
          isActive: true,
        })
        .returning();
      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'CONTRIBUTOR_CREATED',
        entityType: 'contributors',
        entityId: created.id,
        summary: `Menambah kontributor/pabrik: ${created.name}`,
        ipAddress: req.ip,
      });
      sendOk(req, res, created, 201);
    } catch (error) {
      console.error('Create contributor error:', error);
      sendErr(res, 400, 'CONTRIBUTOR_CREATE_FAILED', 'Gagal menambah kontributor. Pastikan nama unik.');
    }
  },
);

// ============================================================================
// DUES PERIODS, INVOICES, PAYMENTS, & MEMBER PORTAL (/me/dues)
// ============================================================================
apiRouter.get(
  '/dues/periods',
  requireAuth,
  requireRole('ADMIN', 'CHAIR', 'TREASURER'),
  async (req: AuthRequest, res: Response) => {
    try {
      const [periods, invoices] = await Promise.all([
        db.select().from(duesPeriods).orderBy(desc(duesPeriods.dueDate)),
        db.select().from(duesInvoices),
      ]);
      const data = periods.map((p) => {
        const invs = invoices.filter((i) => i.periodId === p.id);
        return {
          ...p,
          invoiceCount: invs.length,
          paidCount: invs.filter((i) => i.status === 'PAID').length,
          partialCount: invs.filter((i) => i.status === 'PARTIAL').length,
          openCount: invs.filter((i) => i.status === 'OPEN').length,
        };
      });
      sendOk(req, res, data);
    } catch (error) {
      console.error('Fetch dues periods error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat periode iuran.');
    }
  },
);

const createPeriodSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  cadence: z.enum(['WEEKLY', 'MONTHLY', 'CUSTOM']),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  allowPartial: z.boolean().default(true),
  notes: z.string().max(400).nullable().optional(),
});

apiRouter.post(
  '/dues/periods',
  requireAuth,
  requireRole('ADMIN', 'TREASURER'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = createPeriodSchema.safeParse(req.body);
      if (!parsed.success || toMinorUnits(parsed.data.amount) <= 0n) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Data periode iuran tidak valid atau nominal harus positif.');
        return;
      }
      const [created] = await db
        .insert(duesPeriods)
        .values({
          code: parsed.data.code.trim().toUpperCase(),
          name: parsed.data.name.trim(),
          cadence: parsed.data.cadence,
          amount: fromMinorUnits(toMinorUnits(parsed.data.amount)),
          dueDate: parsed.data.dueDate,
          allowPartial: parsed.data.allowPartial,
          notes: parsed.data.notes?.trim() || null,
          createdById: req.appUser!.id,
        })
        .returning();

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'DUES_PERIOD_CREATED',
        entityType: 'dues_periods',
        entityId: created.id,
        summary: `Membuat periode iuran ${created.code} (${created.name})`,
        afterJson: created,
        ipAddress: req.ip,
      });
      sendOk(req, res, created, 201);
    } catch (error) {
      console.error('Create dues period error:', error);
      sendErr(res, 400, 'PERIOD_CREATE_FAILED', 'Gagal membuat periode iuran. Pastikan kode unik.');
    }
  },
);

apiRouter.post(
  '/dues/periods/:id/generate-invoices',
  requireAuth,
  requireRole('ADMIN', 'TREASURER'),
  async (req: AuthRequest, res: Response) => {
    try {
      const periodId = Number(req.params.id);
      if (!Number.isInteger(periodId)) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'ID periode tidak valid.');
        return;
      }
      const [period] = await db
        .select()
        .from(duesPeriods)
        .where(eq(duesPeriods.id, periodId))
        .limit(1);
      if (!period) {
        sendErr(res, 404, 'NOT_FOUND', 'Periode iuran tidak ditemukan.');
        return;
      }

      const activeMembers = await db
        .select()
        .from(members)
        .where(eq(members.status, 'ACTIVE'));

      let createdCount = 0;
      for (const m of activeMembers) {
        const invCode = `INV-${period.code.replace(/[^A-Z0-9]/g, '')}-${m.memberCode}`;
        const inserted = await db
          .insert(duesInvoices)
          .values({
            invoiceCode: invCode,
            memberId: m.id,
            periodId: period.id,
            amountSnapshot: period.amount,
            paidAmount: '0.00',
            status: 'OPEN',
            dueDate: period.dueDate,
          })
          .onConflictDoNothing()
          .returning();
        if (inserted.length > 0) createdCount += 1;
      }

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'DUES_INVOICES_GENERATED',
        entityType: 'dues_periods',
        entityId: period.id,
        summary: `Menerbitkan ${createdCount} tagihan baru untuk periode ${period.name}`,
        ipAddress: req.ip,
      });

      sendOk(req, res, { createdCount, totalActiveMembers: activeMembers.length });
    } catch (error) {
      console.error('Generate invoices error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal menerbitkan tagihan anggota.');
    }
  },
);

apiRouter.get(
  '/dues/invoices',
  requireAuth,
  requireRole('ADMIN', 'CHAIR', 'TREASURER'),
  async (req: AuthRequest, res: Response) => {
    try {
      const periodIdParam = req.query.periodId ? Number(req.query.periodId) : null;
      const statusParam = String(req.query.status ?? '').trim();

      const rows = await db
        .select({
          id: duesInvoices.id,
          invoiceCode: duesInvoices.invoiceCode,
          memberId: duesInvoices.memberId,
          memberCode: members.memberCode,
          memberName: members.fullName,
          periodId: duesInvoices.periodId,
          periodCode: duesPeriods.code,
          periodName: duesPeriods.name,
          amountSnapshot: duesInvoices.amountSnapshot,
          paidAmount: duesInvoices.paidAmount,
          status: duesInvoices.status,
          dueDate: duesInvoices.dueDate,
          allowPartial: duesPeriods.allowPartial,
        })
        .from(duesInvoices)
        .innerJoin(members, eq(duesInvoices.memberId, members.id))
        .innerJoin(duesPeriods, eq(duesInvoices.periodId, duesPeriods.id))
        .orderBy(desc(duesInvoices.dueDate), members.memberCode);

      const data: DuesInvoiceDTO[] = rows
        .filter((r) => {
          if (periodIdParam && r.periodId !== periodIdParam) return false;
          if (statusParam && statusParam !== 'ALL' && r.status !== statusParam) return false;
          return true;
        })
        .map((r) => {
          const rem = toMinorUnits(r.amountSnapshot) - toMinorUnits(r.paidAmount);
          return {
            ...r,
            remainingAmount: fromMinorUnits(rem > 0n ? rem : 0n),
          };
        });

      sendOk(req, res, data);
    } catch (error) {
      console.error('Fetch dues invoices error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat daftar tagihan iuran.');
    }
  },
);

// Object-level authorization: Members ONLY see their own dues & payment history (AC-08)
apiRouter.get('/me/dues', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const memberId = req.appUser!.memberId;
    if (!memberId) {
      sendOk(req, res, { linkedMember: null, invoices: [], payments: [] });
      return;
    }

    const [memberRow] = await db
      .select({
        id: members.id,
        memberCode: members.memberCode,
        fullName: members.fullName,
        phone: members.phone,
        address: members.address,
        joinedDate: members.joinedDate,
        status: members.status,
      })
      .from(members)
      .where(eq(members.id, memberId))
      .limit(1);

    const invoiceRows = await db
      .select({
        id: duesInvoices.id,
        invoiceCode: duesInvoices.invoiceCode,
        memberId: duesInvoices.memberId,
        memberCode: members.memberCode,
        memberName: members.fullName,
        periodId: duesInvoices.periodId,
        periodCode: duesPeriods.code,
        periodName: duesPeriods.name,
        amountSnapshot: duesInvoices.amountSnapshot,
        paidAmount: duesInvoices.paidAmount,
        status: duesInvoices.status,
        dueDate: duesInvoices.dueDate,
        allowPartial: duesPeriods.allowPartial,
      })
      .from(duesInvoices)
      .innerJoin(members, eq(duesInvoices.memberId, members.id))
      .innerJoin(duesPeriods, eq(duesInvoices.periodId, duesPeriods.id))
      .where(eq(duesInvoices.memberId, memberId))
      .orderBy(desc(duesInvoices.dueDate));

    const invoiceIds = invoiceRows.map((i) => i.id);
    const payments =
      invoiceIds.length > 0
        ? await db
            .select({
              id: duesPayments.id,
              invoiceCode: duesInvoices.invoiceCode,
              periodName: duesPeriods.name,
              txCode: transactions.txCode,
              txDate: transactions.txDate,
              status: transactions.status,
              allocatedAmount: duesPayments.allocatedAmount,
              description: transactions.description,
              createdAt: transactions.createdAt,
            })
            .from(duesPayments)
            .innerJoin(duesInvoices, eq(duesPayments.invoiceId, duesInvoices.id))
            .innerJoin(duesPeriods, eq(duesInvoices.periodId, duesPeriods.id))
            .innerJoin(transactions, eq(duesPayments.transactionId, transactions.id))
            .where(inArray(duesPayments.invoiceId, invoiceIds))
            .orderBy(desc(transactions.txDate))
        : [];

    sendOk(req, res, {
      linkedMember: memberRow ?? null,
      invoices: invoiceRows.map((r) => {
        const rem = toMinorUnits(r.amountSnapshot) - toMinorUnits(r.paidAmount);
        return {
          ...r,
          remainingAmount: fromMinorUnits(rem > 0n ? rem : 0n),
        };
      }),
      payments,
    });
  } catch (error) {
    console.error('Fetch me/dues error:', error);
    sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat data iuran Anda.');
  }
});

const duesPaymentSchema = z.object({
  invoiceId: z.number().int().positive(),
  accountId: z.number().int().positive(),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  txDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().max(300).optional(),
  idempotencyKey: z.string().max(100).optional(),
});

// Single transaction represents dues payment (Section 7.2 — NO duplicate income!)
apiRouter.post(
  '/dues/payments',
  requireAuth,
  requireRole('TREASURER', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = duesPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Data pembayaran iuran tidak valid.', parsed.error.issues);
        return;
      }

      if (parsed.data.idempotencyKey) {
        const existing = await db
          .select()
          .from(transactions)
          .where(eq(transactions.idempotencyKey, parsed.data.idempotencyKey))
          .limit(1);
        if (existing.length > 0) {
          const [hydrated] = await hydrateTransactions(existing);
          sendOk(req, res, hydrated, 200);
          return;
        }
      }

      const [inv] = await db
        .select({
          id: duesInvoices.id,
          invoiceCode: duesInvoices.invoiceCode,
          amountSnapshot: duesInvoices.amountSnapshot,
          paidAmount: duesInvoices.paidAmount,
          periodName: duesPeriods.name,
          allowPartial: duesPeriods.allowPartial,
          memberName: members.fullName,
        })
        .from(duesInvoices)
        .innerJoin(duesPeriods, eq(duesInvoices.periodId, duesPeriods.id))
        .innerJoin(members, eq(duesInvoices.memberId, members.id))
        .where(eq(duesInvoices.id, parsed.data.invoiceId))
        .limit(1);

      if (!inv) {
        sendErr(res, 404, 'NOT_FOUND', 'Tagihan iuran tidak ditemukan.');
        return;
      }

      const settings = await getOrgSettings();
      const validation = validateDuesPaymentAllocation({
        amountSnapshot: inv.amountSnapshot,
        approvedPaidAmount: inv.paidAmount,
        paymentAmount: parsed.data.amount,
        allowPartial: settings.allowPartialDues && inv.allowPartial,
      });
      if (!validation.ok) {
        sendErr(res, 400, 'VALIDATION_ERROR', validation.message);
        return;
      }

      const [acc] = await db
        .select()
        .from(cashAccounts)
        .where(eq(cashAccounts.id, parsed.data.accountId))
        .limit(1);
      if (!acc || !acc.isActive) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Akun penerimaan tidak ditemukan atau tidak aktif.');
        return;
      }

      const [incCat] = await db
        .select()
        .from(transactionCategories)
        .where(eq(transactionCategories.sourceCode, 'INC-001'))
        .limit(1);

      const txCode = await nextCode('TRX', parsed.data.txDate, 'transactions');
      const normalizedAmount = fromMinorUnits(toMinorUnits(parsed.data.amount));
      const description =
        parsed.data.description?.trim() ||
        `Pembayaran iuran ${inv.memberName} (${inv.periodName})`;

      const createdTx = await db.transaction(async (tx) => {
        const [newTx] = await tx
          .insert(transactions)
          .values({
            txCode,
            type: 'INCOME',
            incomeSource: 'INC-001',
            status: 'PENDING',
            txDate: parsed.data.txDate,
            amount: normalizedAmount,
            accountId: acc.id,
            categoryId: incCat?.id ?? null,
            description,
            idempotencyKey: parsed.data.idempotencyKey ?? null,
            createdById: req.appUser!.id,
          })
          .returning();

        await tx.insert(duesPayments).values({
          transactionId: newTx.id,
          invoiceId: inv.id,
          allocatedAmount: normalizedAmount,
        });

        await tx.insert(transactionStatusHistory).values({
          transactionId: newTx.id,
          fromStatus: null,
          toStatus: 'PENDING',
          changedById: req.appUser!.id,
          note: `Pembayaran dialokasikan ke tagihan ${inv.invoiceCode} (menunggu persetujuan Ketua)`,
        });

        return newTx;
      });

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'DUES_PAYMENT_RECORDED',
        entityType: 'transactions',
        entityId: createdTx.id,
        summary: `Mencatat pembayaran iuran ${createdTx.txCode} untuk ${inv.invoiceCode} sebesar Rp ${normalizedAmount}`,
        afterJson: createdTx,
        ipAddress: req.ip,
      });

      const [hydrated] = await hydrateTransactions([createdTx]);
      sendOk(req, res, hydrated, 201);
    } catch (error) {
      console.error('Record dues payment error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal mencatat pembayaran iuran.');
    }
  },
);

// ============================================================================
// TRANSACTIONS (INCOME INC-002 / INC-003, EXPENSE, OPENING_BALANCE, TRANSFER)
// ============================================================================
apiRouter.get(
  '/transactions',
  requireAuth,
  requireRole('ADMIN', 'CHAIR', 'TREASURER', 'SECRETARY'),
  async (req: AuthRequest, res: Response) => {
    try {
      const status = String(req.query.status ?? '').trim();
      const type = String(req.query.type ?? '').trim();
      const incomeSource = String(req.query.incomeSource ?? '').trim();
      const accountId = req.query.accountId ? Number(req.query.accountId) : null;
      const startDate = String(req.query.startDate ?? '').trim();
      const endDate = String(req.query.endDate ?? '').trim();
      const search = String(req.query.search ?? '').trim().toLowerCase();

      const allRows = await db
        .select()
        .from(transactions)
        .orderBy(desc(transactions.txDate), desc(transactions.id));

      const filtered = allRows.filter((t) => {
        if (status && status !== 'ALL' && t.status !== status) return false;
        if (type && type !== 'ALL' && t.type !== type) return false;
        if (incomeSource && incomeSource !== 'ALL' && t.incomeSource !== incomeSource) return false;
        if (
          accountId &&
          t.accountId !== accountId &&
          t.transferFromAccountId !== accountId &&
          t.transferToAccountId !== accountId
        ) {
          return false;
        }
        if (startDate && t.txDate < startDate) return false;
        if (endDate && t.txDate > endDate) return false;
        if (
          search &&
          !t.txCode.toLowerCase().includes(search) &&
          !t.description.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      });

      const hydrated = await hydrateTransactions(filtered);
      sendOk(req, res, hydrated);
    } catch (error) {
      console.error('Fetch transactions error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat riwayat transaksi.');
    }
  },
);

apiRouter.get(
  '/transactions/:id',
  requireAuth,
  requireRole('ADMIN', 'CHAIR', 'TREASURER', 'SECRETARY'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'ID transaksi tidak valid.');
        return;
      }
      const rows = await db
        .select()
        .from(transactions)
        .where(eq(transactions.id, id))
        .limit(1);
      if (!rows.length) {
        sendErr(res, 404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
        return;
      }
      const [hydrated] = await hydrateTransactions(rows);
      sendOk(req, res, hydrated);
    } catch (error) {
      console.error('Fetch transaction detail error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat detail transaksi.');
    }
  },
);

const createTransactionSchema = z.object({
  type: z.enum(['OPENING_BALANCE', 'INCOME', 'EXPENSE']),
  incomeSource: z.enum(['INC-002', 'INC-003']).nullable().optional(),
  txDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  accountId: z.number().int().positive(),
  categoryId: z.number().int().positive().nullable().optional(),
  contributorId: z.number().int().positive().nullable().optional(),
  description: z.string().min(2).max(400),
  referenceNumber: z.string().max(80).nullable().optional(),
  saleNotes: z.string().max(300).nullable().optional(),
  buyerName: z.string().max(120).nullable().optional(),
  idempotencyKey: z.string().max(100).optional(),
});

apiRouter.post(
  '/transactions',
  requireAuth,
  requireRole('TREASURER', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = createTransactionSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Data transaksi tidak valid.', parsed.error.issues);
        return;
      }
      const amtMinor = toMinorUnits(parsed.data.amount);
      if (amtMinor <= 0n) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Nominal transaksi harus lebih besar dari nol.');
        return;
      }

      if (parsed.data.idempotencyKey) {
        const existing = await db
          .select()
          .from(transactions)
          .where(eq(transactions.idempotencyKey, parsed.data.idempotencyKey))
          .limit(1);
        if (existing.length > 0) {
          const [hydrated] = await hydrateTransactions(existing);
          sendOk(req, res, hydrated, 200);
          return;
        }
      }

      if (parsed.data.type === 'INCOME') {
        if (!parsed.data.incomeSource) {
          sendErr(res, 400, 'VALIDATION_ERROR', 'Pilih sumber pemasukan (Kontribusi Pabrik atau Penjualan Rosok).');
          return;
        }
        if (parsed.data.incomeSource === 'INC-002' && !parsed.data.contributorId) {
          sendErr(res, 400, 'VALIDATION_ERROR', 'Kontribusi pabrik wajib memilih data kontributor.');
          return;
        }
      }
      if (parsed.data.type === 'EXPENSE' && !parsed.data.categoryId) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Pengeluaran wajib memilih kategori.');
        return;
      }

      const [acc] = await db
        .select()
        .from(cashAccounts)
        .where(eq(cashAccounts.id, parsed.data.accountId))
        .limit(1);
      if (!acc || !acc.isActive) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Akun kas/rekening tidak ditemukan atau tidak aktif.');
        return;
      }

      // Auto-assign matching category for INC-002 / INC-003 if omitted
      let categoryId = parsed.data.categoryId ?? null;
      if (parsed.data.type === 'INCOME' && parsed.data.incomeSource && !categoryId) {
        const [incCat] = await db
          .select()
          .from(transactionCategories)
          .where(eq(transactionCategories.sourceCode, parsed.data.incomeSource))
          .limit(1);
        categoryId = incCat?.id ?? null;
      }

      const txCode = await nextCode('TRX', parsed.data.txDate, 'transactions');
      const normalizedAmount = fromMinorUnits(amtMinor);

      const createdTx = await db.transaction(async (tx) => {
        const [newTx] = await tx
          .insert(transactions)
          .values({
            txCode,
            type: parsed.data.type,
            incomeSource: parsed.data.type === 'INCOME' ? parsed.data.incomeSource ?? null : null,
            status: 'PENDING',
            txDate: parsed.data.txDate,
            amount: normalizedAmount,
            accountId: acc.id,
            categoryId,
            contributorId:
              parsed.data.type === 'INCOME' && parsed.data.incomeSource === 'INC-002'
                ? parsed.data.contributorId ?? null
                : null,
            description: parsed.data.description.trim(),
            referenceNumber: parsed.data.referenceNumber?.trim() || null,
            idempotencyKey: parsed.data.idempotencyKey ?? null,
            createdById: req.appUser!.id,
          })
          .returning();

        if (parsed.data.type === 'INCOME' && parsed.data.incomeSource === 'INC-003') {
          await tx.insert(wasteSales).values({
            transactionId: newTx.id,
            saleNotes: parsed.data.saleNotes?.trim() || null,
            buyerName: parsed.data.buyerName?.trim() || null,
          });
        }

        await tx.insert(transactionStatusHistory).values({
          transactionId: newTx.id,
          fromStatus: null,
          toStatus: 'PENDING',
          changedById: req.appUser!.id,
          note: 'Transaksi baru dicatat dan menunggu persetujuan Ketua',
        });

        return newTx;
      });

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'TRANSACTION_CREATED',
        entityType: 'transactions',
        entityId: createdTx.id,
        summary: `Mencatat transaksi ${createdTx.txCode} (${createdTx.type}) Rp ${normalizedAmount}`,
        afterJson: createdTx,
        ipAddress: req.ip,
      });

      const [hydrated] = await hydrateTransactions([createdTx]);
      sendOk(req, res, hydrated, 201);
    } catch (error) {
      console.error('Create transaction error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal mencatat transaksi.');
    }
  },
);

const transferSchema = z.object({
  transferFromAccountId: z.number().int().positive(),
  transferToAccountId: z.number().int().positive(),
  txDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  description: z.string().min(2).max(400),
  referenceNumber: z.string().max(80).nullable().optional(),
  idempotencyKey: z.string().max(100).optional(),
});

apiRouter.post(
  '/transfers',
  requireAuth,
  requireRole('TREASURER', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = transferSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Data transfer tidak valid.', parsed.error.issues);
        return;
      }
      const check = validateTransferAccounts(
        parsed.data.transferFromAccountId,
        parsed.data.transferToAccountId,
        parsed.data.amount,
      );
      if (!check.ok) {
        sendErr(res, 400, 'VALIDATION_ERROR', check.message);
        return;
      }

      if (parsed.data.idempotencyKey) {
        const existing = await db
          .select()
          .from(transactions)
          .where(eq(transactions.idempotencyKey, parsed.data.idempotencyKey))
          .limit(1);
        if (existing.length > 0) {
          const [hydrated] = await hydrateTransactions(existing);
          sendOk(req, res, hydrated, 200);
          return;
        }
      }

      const txCode = await nextCode('TRF', parsed.data.txDate, 'transactions');
      const normalizedAmount = fromMinorUnits(toMinorUnits(parsed.data.amount));

      const createdTx = await db.transaction(async (tx) => {
        const [newTx] = await tx
          .insert(transactions)
          .values({
            txCode,
            type: 'TRANSFER',
            status: 'PENDING',
            txDate: parsed.data.txDate,
            amount: normalizedAmount,
            transferFromAccountId: parsed.data.transferFromAccountId,
            transferToAccountId: parsed.data.transferToAccountId,
            description: parsed.data.description.trim(),
            referenceNumber: parsed.data.referenceNumber?.trim() || null,
            idempotencyKey: parsed.data.idempotencyKey ?? null,
            createdById: req.appUser!.id,
          })
          .returning();

        await tx.insert(transactionStatusHistory).values({
          transactionId: newTx.id,
          fromStatus: null,
          toStatus: 'PENDING',
          changedById: req.appUser!.id,
          note: 'Transfer internal diajukan dan menunggu persetujuan Ketua',
        });

        return newTx;
      });

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'TRANSFER_CREATED',
        entityType: 'transactions',
        entityId: createdTx.id,
        summary: `Mengajukan transfer internal ${createdTx.txCode} sebesar Rp ${normalizedAmount}`,
        afterJson: createdTx,
        ipAddress: req.ip,
      });

      const [hydrated] = await hydrateTransactions([createdTx]);
      sendOk(req, res, hydrated, 201);
    } catch (error) {
      console.error('Create transfer error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal mencatat transfer internal.');
    }
  },
);

// Prevent direct deletion of APPROVED transactions (AC-11)
apiRouter.delete(
  '/transactions/:id',
  requireAuth,
  requireRole('TREASURER', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'ID transaksi tidak valid.');
        return;
      }
      const [target] = await db
        .select()
        .from(transactions)
        .where(eq(transactions.id, id))
        .limit(1);
      if (!target) {
        sendErr(res, 404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
        return;
      }
      if (!canDeleteTransactionDirectly(target.status)) {
        sendErr(
          res,
          409,
          'IMMUTABLE_TRANSACTION',
          'Transaksi yang sudah disetujui atau diproses tidak boleh dihapus. Gunakan mekanisme reversal untuk koreksi.',
        );
        return;
      }

      await db.transaction(async (tx) => {
        await tx
          .update(transactions)
          .set({ status: 'VOIDED', decisionNotes: 'Dibatalkan sebelum disetujui', updatedAt: new Date() })
          .where(eq(transactions.id, id));
        await tx.insert(transactionStatusHistory).values({
          transactionId: id,
          fromStatus: 'PENDING',
          toStatus: 'VOIDED',
          changedById: req.appUser!.id,
          note: 'Transaksi pending dibatalkan',
        });
      });

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'TRANSACTION_VOIDED',
        entityType: 'transactions',
        entityId: id,
        summary: `Membatalkan transaksi pending ${target.txCode}`,
        ipAddress: req.ip,
      });

      sendOk(req, res, { id, status: 'VOIDED' });
    } catch (error) {
      console.error('Void transaction error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal membatalkan transaksi.');
    }
  },
);

// ============================================================================
// APPROVAL, REJECTION, & REVERSAL (CHAIR only, NO self-approval!)
// ============================================================================
const decisionSchema = z.object({
  notes: z.string().max(400).optional(),
});

apiRouter.post(
  '/transactions/:id/approve',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'ID transaksi tidak valid.');
        return;
      }
      const parsed = decisionSchema.safeParse(req.body ?? {});
      const note = parsed.success ? parsed.data.notes?.trim() || 'Disetujui Ketua' : 'Disetujui Ketua';

      const result = await db.transaction(async (tx) => {
        const [target] = await tx
          .select()
          .from(transactions)
          .where(eq(transactions.id, id))
          .limit(1);
        if (!target) {
          return { kind: 'NOT_FOUND' as const };
        }

        const guard = canApproveTransaction({
          actorUserId: req.appUser!.id,
          actorRole: req.appUser!.role,
          createdById: target.createdById,
          currentStatus: target.status,
        });
        if (!guard.ok) {
          return { kind: 'GUARD' as const, guard };
        }

        const settings = await getOrgSettings();
        if (!settings.allowNegativeBalance && (target.type === 'EXPENSE' || target.type === 'TRANSFER')) {
          const allTx = await tx.select().from(transactions);
          const checkAccountId =
            target.type === 'EXPENSE' ? target.accountId! : target.transferFromAccountId!;
          const balances = calculateAccountBalances(
            [checkAccountId],
            allTx.map((t) => ({
              id: t.id,
              type: t.type,
              incomeSource: t.incomeSource,
              status: t.status,
              txDate: t.txDate,
              amount: t.amount,
              accountId: t.accountId,
              transferFromAccountId: t.transferFromAccountId,
              transferToAccountId: t.transferToAccountId,
              categoryId: t.categoryId,
              reversalOfTransactionId: t.reversalOfTransactionId,
            })),
          );
          const avail = toMinorUnits(balances[checkAccountId] ?? '0.00');
          if (avail < toMinorUnits(target.amount)) {
            return {
              kind: 'INSUFFICIENT' as const,
              message: 'Saldo akun tidak mencukupi untuk menyetujui transaksi ini.',
            };
          }
        }

        // Atomic conditional update to prevent double approval races
        const [updated] = await tx
          .update(transactions)
          .set({
            status: 'APPROVED',
            approvedById: req.appUser!.id,
            approvedAt: new Date(),
            decisionNotes: note,
            updatedAt: new Date(),
          })
          .where(and(eq(transactions.id, id), eq(transactions.status, 'PENDING')))
          .returning();

        if (!updated) {
          return { kind: 'CONFLICT' as const };
        }

        await tx.insert(transactionStatusHistory).values({
          transactionId: id,
          fromStatus: 'PENDING',
          toStatus: 'APPROVED',
          changedById: req.appUser!.id,
          note,
        });

        // Recalculate linked dues invoices if this is a dues payment or reversal of one
        const linkedDues = await tx
          .select({ invoiceId: duesPayments.invoiceId })
          .from(duesPayments)
          .where(eq(duesPayments.transactionId, id));
        for (const dp of linkedDues) {
          await recalculateInvoiceFromDb(tx, dp.invoiceId);
        }

        if (updated.type === 'REVERSAL' && updated.reversalOfTransactionId != null) {
          const origDues = await tx
            .select({ invoiceId: duesPayments.invoiceId })
            .from(duesPayments)
            .where(eq(duesPayments.transactionId, updated.reversalOfTransactionId));
          for (const dp of origDues) {
            await recalculateInvoiceFromDb(tx, dp.invoiceId);
          }
        }

        return { kind: 'OK' as const, updated };
      });

      if (result.kind === 'NOT_FOUND') {
        sendErr(res, 404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
        return;
      }
      if (result.kind === 'GUARD') {
        const status = result.guard.code === 'INVALID_STATUS' ? 409 : 403;
        sendErr(res, status, result.guard.code, result.guard.message);
        return;
      }
      if (result.kind === 'INSUFFICIENT') {
        sendErr(res, 400, 'INSUFFICIENT_BALANCE', result.message);
        return;
      }
      if (result.kind === 'CONFLICT') {
        sendErr(res, 409, 'ALREADY_PROCESSED', 'Transaksi ini sudah diproses sebelumnya.');
        return;
      }

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'TRANSACTION_APPROVED',
        entityType: 'transactions',
        entityId: id,
        summary: `Menyetujui transaksi ${result.updated.txCode} (${note})`,
        afterJson: { status: 'APPROVED', decisionNotes: note },
        ipAddress: req.ip,
      });

      const [hydrated] = await hydrateTransactions([result.updated]);
      sendOk(req, res, hydrated);
    } catch (error) {
      console.error('Approve transaction error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal menyetujui transaksi.');
    }
  },
);

apiRouter.post(
  '/transactions/:id/reject',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'ID transaksi tidak valid.');
        return;
      }
      const parsed = z.object({ notes: z.string().min(3, 'Alasan penolakan wajib diisi minimal 3 karakter.').max(400) }).safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Alasan penolakan wajib diisi.', parsed.error.issues);
        return;
      }

      const [target] = await db
        .select()
        .from(transactions)
        .where(eq(transactions.id, id))
        .limit(1);
      if (!target) {
        sendErr(res, 404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
        return;
      }

      const guard = canApproveTransaction({
        actorUserId: req.appUser!.id,
        actorRole: req.appUser!.role,
        createdById: target.createdById,
        currentStatus: target.status,
      });
      if (!guard.ok) {
        sendErr(res, guard.code === 'INVALID_STATUS' ? 409 : 403, guard.code, guard.message);
        return;
      }

      const [updated] = await db.transaction(async (tx) => {
        const rows = await tx
          .update(transactions)
          .set({
            status: 'REJECTED',
            approvedById: req.appUser!.id,
            approvedAt: new Date(),
            decisionNotes: parsed.data.notes.trim(),
            updatedAt: new Date(),
          })
          .where(and(eq(transactions.id, id), eq(transactions.status, 'PENDING')))
          .returning();
        if (rows[0]) {
          await tx.insert(transactionStatusHistory).values({
            transactionId: id,
            fromStatus: 'PENDING',
            toStatus: 'REJECTED',
            changedById: req.appUser!.id,
            note: parsed.data.notes.trim(),
          });
        }
        return rows;
      });

      if (!updated) {
        sendErr(res, 409, 'ALREADY_PROCESSED', 'Transaksi sudah diproses.');
        return;
      }

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'TRANSACTION_REJECTED',
        entityType: 'transactions',
        entityId: id,
        summary: `Menolak transaksi ${updated.txCode}: ${parsed.data.notes.trim()}`,
        ipAddress: req.ip,
      });

      const [hydrated] = await hydrateTransactions([updated]);
      sendOk(req, res, hydrated);
    } catch (error) {
      console.error('Reject transaction error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal menolak transaksi.');
    }
  },
);

apiRouter.post(
  '/transactions/:id/reverse',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'ID transaksi tidak valid.');
        return;
      }
      const parsed = z
        .object({
          reason: z.string().min(4, 'Alasan koreksi/reversal wajib diisi.').max(400),
          txDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Alasan reversal tidak valid.', parsed.error.issues);
        return;
      }

      const [orig] = await db
        .select()
        .from(transactions)
        .where(eq(transactions.id, id))
        .limit(1);
      if (!orig) {
        sendErr(res, 404, 'NOT_FOUND', 'Transaksi asal tidak ditemukan.');
        return;
      }

      const existingRevs = await db
        .select({ id: transactions.id })
        .from(transactions)
        .where(
          and(
            eq(transactions.type, 'REVERSAL'),
            eq(transactions.reversalOfTransactionId, orig.id),
            inArray(transactions.status, ['PENDING', 'APPROVED']),
          ),
        );

      const guard = canReverseTransaction({
        actorRole: req.appUser!.role,
        targetType: orig.type,
        targetStatus: orig.status,
        alreadyReversed: existingRevs.length > 0,
      });
      if (!guard.ok) {
        sendErr(res, 400, 'REVERSAL_BLOCKED', guard.message);
        return;
      }

      const revDate = parsed.data.txDate ?? new Date().toISOString().slice(0, 10);
      const revCode = await nextCode('REV', revDate, 'transactions');

      const createdRev = await db.transaction(async (tx) => {
        const [newTx] = await tx
          .insert(transactions)
          .values({
            txCode: revCode,
            type: 'REVERSAL',
            incomeSource: orig.incomeSource,
            status: 'PENDING',
            txDate: revDate,
            amount: orig.amount,
            accountId: orig.accountId,
            transferFromAccountId: orig.transferFromAccountId,
            transferToAccountId: orig.transferToAccountId,
            categoryId: orig.categoryId,
            contributorId: orig.contributorId,
            reversalOfTransactionId: orig.id,
            description: `Reversal atas ${orig.txCode}: ${parsed.data.reason.trim()}`,
            createdById: req.appUser!.id,
          })
          .returning();

        await tx.insert(transactionStatusHistory).values({
          transactionId: newTx.id,
          fromStatus: null,
          toStatus: 'PENDING',
          changedById: req.appUser!.id,
          note: `Reversal dibuat untuk ${orig.txCode}: ${parsed.data.reason.trim()}`,
        });

        return newTx;
      });

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'TRANSACTION_REVERSAL_CREATED',
        entityType: 'transactions',
        entityId: createdRev.id,
        summary: `Membuat reversal ${createdRev.txCode} untuk transaksi ${orig.txCode}`,
        ipAddress: req.ip,
      });

      const [hydrated] = await hydrateTransactions([createdRev]);
      sendOk(req, res, hydrated, 201);
    } catch (error) {
      console.error('Reverse transaction error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal membuat transaksi reversal.');
    }
  },
);

// ============================================================================
// ATTACHMENTS (AC-13: strict MIME/size checks & path confinement)
// ============================================================================
const uploadAttachmentSchema = z.object({
  fileName: z.string().min(1).max(180),
  mimeType: z.string().min(3).max(100),
  base64Data: z.string().min(4),
});

apiRouter.post(
  '/transactions/:id/attachments',
  requireAuth,
  requireRole('TREASURER', 'ADMIN', 'CHAIR'),
  async (req: AuthRequest, res: Response) => {
    try {
      const txId = Number(req.params.id);
      if (!Number.isInteger(txId)) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'ID transaksi tidak valid.');
        return;
      }
      const parsed = uploadAttachmentSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Format unggahan tidak valid.');
        return;
      }

      const [txRow] = await db
        .select({ id: transactions.id, txCode: transactions.txCode })
        .from(transactions)
        .where(eq(transactions.id, txId))
        .limit(1);
      if (!txRow) {
        sendErr(res, 404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
        return;
      }

      const cleanBase64 = parsed.data.base64Data.includes(',')
        ? parsed.data.base64Data.split(',')[1]
        : parsed.data.base64Data;
      const buf = Buffer.from(cleanBase64, 'base64');

      const check = validateAttachmentUpload({
        fileName: parsed.data.fileName,
        mimeType: parsed.data.mimeType,
        sizeBytes: buf.length,
      });
      if (!check.ok) {
        sendErr(res, 400, 'INVALID_ATTACHMENT', check.message);
        return;
      }

      ensureUploadDir();
      const storageKey = `${crypto.randomUUID()}.bin`;
      const resolvedPath = path.resolve(UPLOAD_BASE_DIR, storageKey);
      if (!resolvedPath.startsWith(UPLOAD_BASE_DIR + path.sep)) {
        sendErr(res, 400, 'INVALID_PATH', 'Lokasi penyimpanan tidak valid.');
        return;
      }
      fs.writeFileSync(resolvedPath, buf);

      const safeDisplayName = path.basename(parsed.data.fileName).replace(/[^\w.\- ]/g, '_');
      const [att] = await db
        .insert(transactionAttachments)
        .values({
          transactionId: txId,
          fileName: safeDisplayName,
          mimeType: parsed.data.mimeType,
          sizeBytes: buf.length,
          storageKey,
          uploadedById: req.appUser!.id,
        })
        .returning({
          id: transactionAttachments.id,
          fileName: transactionAttachments.fileName,
          mimeType: transactionAttachments.mimeType,
          sizeBytes: transactionAttachments.sizeBytes,
          createdAt: transactionAttachments.createdAt,
        });

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'ATTACHMENT_UPLOADED',
        entityType: 'transactions',
        entityId: txId,
        summary: `Mengunggah bukti ${safeDisplayName} pada transaksi ${txRow.txCode}`,
        ipAddress: req.ip,
      });

      sendOk(req, res, att, 201);
    } catch (error) {
      console.error('Attachment upload error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal mengunggah bukti transaksi.');
    }
  },
);

apiRouter.get(
  '/attachments/:id',
  requireAuth,
  requireRole('ADMIN', 'CHAIR', 'TREASURER', 'SECRETARY'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'ID lampiran tidak valid.');
        return;
      }
      const [att] = await db
        .select()
        .from(transactionAttachments)
        .where(eq(transactionAttachments.id, id))
        .limit(1);
      if (!att) {
        sendErr(res, 404, 'NOT_FOUND', 'Lampiran tidak ditemukan.');
        return;
      }
      const resolvedPath = path.resolve(UPLOAD_BASE_DIR, path.basename(att.storageKey));
      if (
        !resolvedPath.startsWith(UPLOAD_BASE_DIR + path.sep) ||
        !fs.existsSync(resolvedPath)
      ) {
        sendErr(res, 404, 'FILE_MISSING', 'File bukti tidak ditemukan di server.');
        return;
      }
      res.setHeader('Content-Type', att.mimeType);
      res.setHeader('Content-Disposition', `inline; filename="${att.fileName.replace(/"/g, '')}"`);
      res.sendFile(resolvedPath);
    } catch (error) {
      console.error('Download attachment error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal mengambil bukti transaksi.');
    }
  },
);

// ============================================================================
// REPORTS, PUBLICATIONS, RECONCILIATION, EXPORT, & AUDIT LOGS
// ============================================================================
apiRouter.get(
  '/reports/summary',
  requireAuth,
  requireRole('ADMIN', 'CHAIR', 'TREASURER', 'SECRETARY'),
  async (req: AuthRequest, res: Response) => {
    try {
      const now = new Date();
      const y = now.getUTCFullYear();
      const m = now.getUTCMonth();
      const defaultStart = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
      const defaultEnd = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
      const periodStart = String(req.query.startDate || defaultStart);
      const periodEnd = String(req.query.endDate || defaultEnd);

      const summary = await computeSummaryPayload(periodStart, periodEnd);
      sendOk(req, res, summary);
    } catch (error) {
      console.error('Report summary error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal menghitung ringkasan laporan.');
    }
  },
);

apiRouter.get('/reports/public', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const canSeeDrafts = ['ADMIN', 'CHAIR', 'TREASURER'].includes(req.appUser!.role);
    const pubs = await db
      .select({
        id: reportPublications.id,
        pubCode: reportPublications.pubCode,
        title: reportPublications.title,
        periodStart: reportPublications.periodStart,
        periodEnd: reportPublications.periodEnd,
        summaryJson: reportPublications.summaryJson,
        isPublished: reportPublications.isPublished,
        publishedAt: reportPublications.publishedAt,
        createdAt: reportPublications.createdAt,
        publishedByName: users.fullName,
      })
      .from(reportPublications)
      .innerJoin(users, eq(reportPublications.publishedById, users.id))
      .where(canSeeDrafts ? undefined : eq(reportPublications.isPublished, true))
      .orderBy(desc(reportPublications.createdAt));

    sendOk(
      req,
      res,
      pubs.map((p) => ({
        ...p,
        publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
        createdAt: p.createdAt.toISOString(),
      })),
    );
  } catch (error) {
    console.error('Fetch published reports error:', error);
    sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat laporan publik.');
  }
});

const publishSchema = z.object({
  title: z.string().min(4).max(160),
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isPublished: z.boolean().default(true),
});

apiRouter.post(
  '/reports/publications',
  requireAuth,
  requireRole('CHAIR', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = publishSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Data publikasi laporan tidak valid.', parsed.error.issues);
        return;
      }
      const summary = await computeSummaryPayload(parsed.data.periodStart, parsed.data.periodEnd);
      const pubCode = await nextCode('PUB', parsed.data.periodStart, 'report_publications');

      const [created] = await db
        .insert(reportPublications)
        .values({
          pubCode,
          title: parsed.data.title.trim(),
          periodStart: parsed.data.periodStart,
          periodEnd: parsed.data.periodEnd,
          summaryJson: summary,
          isPublished: parsed.data.isPublished,
          publishedById: req.appUser!.id,
          publishedAt: parsed.data.isPublished ? new Date() : null,
        })
        .returning();

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'REPORT_PUBLISHED',
        entityType: 'report_publications',
        entityId: created.id,
        summary: `Memublikasikan laporan "${created.title}" (${created.pubCode})`,
        ipAddress: req.ip,
      });

      sendOk(req, res, created, 201);
    } catch (error) {
      console.error('Publish report error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memublikasikan laporan.');
    }
  },
);

apiRouter.get(
  '/reports/export.csv',
  requireAuth,
  requireRole('ADMIN', 'CHAIR', 'TREASURER'),
  async (req: AuthRequest, res: Response) => {
    try {
      const startDate = String(req.query.startDate ?? '');
      const endDate = String(req.query.endDate ?? '');
      const allRows = await db
        .select()
        .from(transactions)
        .orderBy(desc(transactions.txDate), desc(transactions.id));
      const filtered = allRows.filter((t) => {
        if (startDate && t.txDate < startDate) return false;
        if (endDate && t.txDate > endDate) return false;
        return true;
      });
      const hydrated = await hydrateTransactions(filtered);

      const header = [
        'Kode',
        'Tanggal',
        'Jenis',
        'Sumber Pemasukan',
        'Status',
        'Nominal (IDR)',
        'Akun',
        'Transfer Dari',
        'Transfer Ke',
        'Kategori',
        'Kontributor',
        'Keterangan',
        'Dicatat Oleh',
        'Disetujui Oleh',
      ];
      const lines = [header.map(escapeCsvCell).join(',')];
      for (const t of hydrated) {
        lines.push(
          [
            t.txCode,
            t.txDate,
            t.type,
            t.incomeSource ?? '',
            t.status,
            t.amount,
            t.accountName ?? '',
            t.transferFromAccountName ?? '',
            t.transferToAccountName ?? '',
            t.categoryName ?? '',
            t.contributorName ?? '',
            t.description,
            t.createdByName,
            t.approvedByName ?? '',
          ]
            .map(escapeCsvCell)
            .join(','),
        );
      }

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="laporan-kas-pemuda.csv"');
      res.send('\uFEFF' + lines.join('\r\n'));
    } catch (error) {
      console.error('Export CSV error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal mengekspor laporan CSV.');
    }
  },
);

apiRouter.get(
  '/reconciliations',
  requireAuth,
  requireRole('ADMIN', 'CHAIR', 'TREASURER'),
  async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select({
          id: reconciliationRecords.id,
          accountId: reconciliationRecords.accountId,
          accountName: cashAccounts.name,
          reconcileDate: reconciliationRecords.reconcileDate,
          systemBalance: reconciliationRecords.systemBalance,
          physicalBalance: reconciliationRecords.physicalBalance,
          difference: reconciliationRecords.difference,
          notes: reconciliationRecords.notes,
          checkedByName: users.fullName,
          createdAt: reconciliationRecords.createdAt,
        })
        .from(reconciliationRecords)
        .innerJoin(cashAccounts, eq(reconciliationRecords.accountId, cashAccounts.id))
        .innerJoin(users, eq(reconciliationRecords.checkedById, users.id))
        .orderBy(desc(reconciliationRecords.createdAt));

      sendOk(req, res, rows);
    } catch (error) {
      console.error('Fetch reconciliations error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat riwayat rekonsiliasi.');
    }
  },
);

const reconcileSchema = z.object({
  accountId: z.number().int().positive(),
  reconcileDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  physicalBalance: z.string().regex(/^-?\d+(\.\d{1,2})?$/),
  notes: z.string().max(400).optional(),
});

apiRouter.post(
  '/reconciliations',
  requireAuth,
  requireRole('TREASURER', 'CHAIR', 'ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = reconcileSchema.safeParse(req.body);
      if (!parsed.success) {
        sendErr(res, 400, 'VALIDATION_ERROR', 'Data rekonsiliasi tidak valid.', parsed.error.issues);
        return;
      }
      const txRows = await db.select().from(transactions);
      const balances = calculateAccountBalances(
        [parsed.data.accountId],
        txRows.map((t) => ({
          id: t.id,
          type: t.type,
          incomeSource: t.incomeSource,
          status: t.status,
          txDate: t.txDate,
          amount: t.amount,
          accountId: t.accountId,
          transferFromAccountId: t.transferFromAccountId,
          transferToAccountId: t.transferToAccountId,
          categoryId: t.categoryId,
          reversalOfTransactionId: t.reversalOfTransactionId,
        })),
        parsed.data.reconcileDate,
      );
      const sysBal = toMinorUnits(balances[parsed.data.accountId] ?? '0.00');
      const physBal = toMinorUnits(parsed.data.physicalBalance);
      const diff = physBal - sysBal;

      const [created] = await db
        .insert(reconciliationRecords)
        .values({
          accountId: parsed.data.accountId,
          reconcileDate: parsed.data.reconcileDate,
          systemBalance: fromMinorUnits(sysBal),
          physicalBalance: fromMinorUnits(physBal),
          difference: fromMinorUnits(diff),
          notes: parsed.data.notes?.trim() || null,
          checkedById: req.appUser!.id,
        })
        .returning();

      await recordAuditLog({
        actorUserId: req.appUser!.id,
        action: 'RECONCILIATION_RECORDED',
        entityType: 'reconciliation_records',
        entityId: created.id,
        summary: `Rekonsiliasi manual akun #${created.accountId} per ${created.reconcileDate} (selisih Rp ${created.difference})`,
        ipAddress: req.ip,
      });

      sendOk(req, res, created, 201);
    } catch (error) {
      console.error('Create reconciliation error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal menyimpan hasil rekonsiliasi.');
    }
  },
);

apiRouter.get(
  '/audit-logs',
  requireAuth,
  requireRole('ADMIN', 'CHAIR', 'TREASURER'),
  async (req: AuthRequest, res: Response) => {
    try {
      const limit = Math.min(200, Math.max(10, Number(req.query.limit ?? 100)));
      const rows = await db
        .select({
          id: auditLogs.id,
          actorName: users.fullName,
          actorRole: users.role,
          action: auditLogs.action,
          entityType: auditLogs.entityType,
          entityId: auditLogs.entityId,
          summary: auditLogs.summary,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit);

      sendOk(
        req,
        res,
        rows.map((r) => ({
          ...r,
          actorName: r.actorName ?? 'Sistem',
          createdAt: r.createdAt.toISOString(),
        })),
      );
    } catch (error) {
      console.error('Fetch audit logs error:', error);
      sendErr(res, 500, 'INTERNAL_ERROR', 'Gagal memuat audit log.');
    }
  },
);

export type { UserRole };
