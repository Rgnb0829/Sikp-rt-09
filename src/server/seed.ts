import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  cashAccounts,
  contributors,
  duesInvoices,
  duesPayments,
  duesPeriods,
  members,
  orgSettings,
  reportPublications,
  transactionCategories,
  transactions,
  transactionStatusHistory,
  users,
  wasteSales,
} from '../db/schema.ts';
import {
  calculateAccountBalances,
  calculatePeriodFlow,
  evaluateInvoiceStatus,
  fromMinorUnits,
  toMinorUnits,
} from '../lib/ledger.ts';
import type { OrgSettingsDTO, ReportSummaryPayload } from '../types/sikp.ts';

export const DEFAULT_ORG_SETTINGS: OrgSettingsDTO = {
  organizationName: 'Organisasi Pemuda RT',
  rtRwLabel: 'Buku Kas Digital',
  allowPartialDues: true,
  allowNegativeBalance: false,
  requireAttachmentForExpense: false,
  approvalNoteThreshold: '500000.00',
  defaultDuesAmount: '25000.00',
};

const DEFAULT_CATEGORIES: Array<{
  name: string;
  kind: 'INCOME' | 'EXPENSE';
  sourceCode: 'INC-001' | 'INC-002' | 'INC-003' | null;
  description: string;
}> = [
  { name: 'Iuran Anggota', kind: 'INCOME', sourceCode: 'INC-001', description: 'Pemasukan periodik dari iuran anggota' },
  { name: 'Kontribusi Pabrik', kind: 'INCOME', sourceCode: 'INC-002', description: 'Kontribusi tidak tetap dari pabrik sekitar RT' },
  { name: 'Penjualan Rosok / Botol Bekas', kind: 'INCOME', sourceCode: 'INC-003', description: 'Total hasil penjualan rosok tanpa inventaris stok' },
  { name: 'Kegiatan pemuda', kind: 'EXPENSE', sourceCode: null, description: 'Usulan kategori awal bagian 2.2' },
  { name: 'Perlengkapan dan inventaris organisasi', kind: 'EXPENSE', sourceCode: null, description: 'Usulan kategori awal bagian 2.2' },
  { name: 'Konsumsi', kind: 'EXPENSE', sourceCode: null, description: 'Usulan kategori awal bagian 2.2' },
  { name: 'Operasional', kind: 'EXPENSE', sourceCode: null, description: 'Usulan kategori awal bagian 2.2' },
  { name: 'Sosial/kemasyarakatan', kind: 'EXPENSE', sourceCode: null, description: 'Usulan kategori awal bagian 2.2' },
  { name: 'Lain-lain', kind: 'EXPENSE', sourceCode: null, description: 'Usulan kategori awal bagian 2.2' },
];

export async function ensureBaseSeedData(): Promise<void> {
  // Always idempotently seed org_settings default and base categories from Section 2.1 & 2.2
  const existingSetting = await db
    .select()
    .from(orgSettings)
    .where(eq(orgSettings.key, 'general'))
    .limit(1);
  if (!existingSetting.length) {
    await db
      .insert(orgSettings)
      .values({ key: 'general', valueJson: DEFAULT_ORG_SETTINGS })
      .onConflictDoNothing();
  }

  for (const cat of DEFAULT_CATEGORIES) {
    await db
      .insert(transactionCategories)
      .values({
        name: cat.name,
        kind: cat.kind,
        sourceCode: cat.sourceCode,
        description: cat.description,
        isActive: true,
      })
      .onConflictDoNothing();
  }
}

/**
 * Explicit illustrative sample data loader for UAT/demo (AC-01 through AC-14).
 * Only inserts when cash_accounts is empty, so it never overwrites real org records.
 */
export async function loadSampleUatData(): Promise<{ seeded: boolean; message: string }> {
  await ensureBaseSeedData();

  const [{ count: accCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(cashAccounts);
  if (accCount > 0) {
    return { seeded: false, message: 'Data sudah tersedia; pemuatan data contoh dilewati.' };
  }

  // Create illustrative role users for workflow traceability (cannot be used to sign in directly)
  const sampleUsers = [
    { uid: 'sample-chair-sikp', email: 'ketua.contoh@sikp.local', fullName: 'Hendra Wijaya (Contoh Ketua)', role: 'CHAIR' as const },
    { uid: 'sample-treasurer-sikp', email: 'bendahara.contoh@sikp.local', fullName: 'Siti Rahmawati (Contoh Bendahara)', role: 'TREASURER' as const },
    { uid: 'sample-secretary-sikp', email: 'sekretaris.contoh@sikp.local', fullName: 'Budi Santoso (Contoh Sekretaris)', role: 'SECRETARY' as const },
    { uid: 'sample-member-sikp', email: 'anggota.contoh@sikp.local', fullName: 'Dimas Pratama (Contoh Anggota)', role: 'MEMBER' as const },
  ];

  const userIds: Record<string, number> = {};
  for (const u of sampleUsers) {
    const [row] = await db
      .insert(users)
      .values(u)
      .onConflictDoUpdate({ target: users.uid, set: { fullName: u.fullName } })
      .returning();
    userIds[u.role] = row.id;
  }

  // Accounts
  const [kasTunai] = await db
    .insert(cashAccounts)
    .values({
      name: 'Kas Tunai Bendahara',
      type: 'CASH',
      description: 'Uang tunai operasional organisasi (data contoh)',
      isActive: true,
    })
    .returning();

  const [rekBank] = await db
    .insert(cashAccounts)
    .values({
      name: 'Rekening Bank Organisasi',
      type: 'BANK',
      bankName: 'BRI',
      accountNumber: '034101008899502',
      accountHolder: 'Kas Pemuda RT (Contoh)',
      description: 'Rekening tabungan bersama (nomor dimasking bagi non-pengurus)',
      isActive: true,
    })
    .returning();

  // Contributors
  const [pabrikA] = await db
    .insert(contributors)
    .values({ name: 'PT Sumber Makmur (Contoh)', contactPerson: 'Bagian Humas', phone: '081200001001', address: 'Jl. Industri Selatan No. 4' })
    .returning();
  const [pabrikB] = await db
    .insert(contributors)
    .values({ name: 'CV Karya Jaya (Contoh)', contactPerson: 'Bpk. Wahyu', phone: '081200001002', address: 'Jl. Industri Barat No. 12' })
    .returning();

  // Members
  const sampleMembers = [
    { memberCode: 'AGT-001', fullName: 'Dimas Pratama', phone: '081200002001', address: 'Blok A No. 3', joinedDate: '2026-01-10', userId: userIds.MEMBER },
    { memberCode: 'AGT-002', fullName: 'Rani Kusuma', phone: '081200002002', address: 'Blok A No. 8', joinedDate: '2026-01-10', userId: null },
    { memberCode: 'AGT-003', fullName: 'Fajar Nugroho', phone: '081200002003', address: 'Blok B No. 2', joinedDate: '2026-02-01', userId: null },
    { memberCode: 'AGT-004', fullName: 'Nadia Putri', phone: '081200002004', address: 'Blok B No. 9', joinedDate: '2026-02-15', userId: null },
    { memberCode: 'AGT-005', fullName: 'Rizky Ramadhan', phone: '081200002005', address: 'Blok C No. 5', joinedDate: '2026-03-01', userId: null },
  ];
  const memberRows = await db.insert(members).values(sampleMembers).returning();

  const cats = await db.select().from(transactionCategories);
  const findCat = (name: string) => cats.find((c) => c.name === name)?.id ?? null;

  // Dues Period
  const [period] = await db
    .insert(duesPeriods)
    .values({
      code: 'IUR-2026-12',
      name: 'Iuran Desember 2026 (Contoh)',
      cadence: 'MONTHLY',
      amount: '25000.00',
      dueDate: '2026-12-28',
      allowPartial: true,
      notes: 'Contoh periode iuran bulanan — dapat diubah di Pengaturan',
      createdById: userIds.TREASURER,
    })
    .returning();

  const invoiceRows = [];
  for (const m of memberRows) {
    const [inv] = await db
      .insert(duesInvoices)
      .values({
        invoiceCode: `INV-2612-${m.memberCode}`,
        memberId: m.id,
        periodId: period.id,
        amountSnapshot: '25000.00',
        paidAmount: '0.00',
        status: 'OPEN',
        dueDate: '2026-12-28',
      })
      .returning();
    invoiceRows.push(inv);
  }

  const now = new Date();
  const insertTx = async (payload: typeof transactions.$inferInsert) => {
    const [row] = await db.insert(transactions).values(payload).returning();
    await db.insert(transactionStatusHistory).values({
      transactionId: row.id,
      fromStatus: null,
      toStatus: 'PENDING',
      changedById: payload.createdById,
      note: 'Transaksi dicatat',
    });
    if (payload.status === 'APPROVED' || payload.status === 'REJECTED') {
      await db.insert(transactionStatusHistory).values({
        transactionId: row.id,
        fromStatus: 'PENDING',
        toStatus: payload.status,
        changedById: payload.approvedById ?? userIds.CHAIR,
        note: payload.decisionNotes ?? 'Keputusan Ketua',
      });
    }
    return row;
  };

  // Opening Balances
  await insertTx({
    txCode: 'TRX-202611-0001',
    type: 'OPENING_BALANCE',
    status: 'APPROVED',
    txDate: '2026-11-01',
    amount: '850000.00',
    accountId: kasTunai.id,
    description: 'Saldo awal kas tunai saat migrasi buku kas (Contoh)',
    createdById: userIds.TREASURER,
    approvedById: userIds.CHAIR,
    approvedAt: now,
    decisionNotes: 'Sesuai berita acara serah terima kas',
  });
  await insertTx({
    txCode: 'TRX-202611-0002',
    type: 'OPENING_BALANCE',
    status: 'APPROVED',
    txDate: '2026-11-01',
    amount: '3200000.00',
    accountId: rekBank.id,
    description: 'Saldo awal rekening bank organisasi (Contoh)',
    createdById: userIds.TREASURER,
    approvedById: userIds.CHAIR,
    approvedAt: now,
    decisionNotes: 'Cocok dengan buku tabungan per 1 Nov 2026',
  });

  // Approved Income INC-001 (Full & Partial)
  const txDues1 = await insertTx({
    txCode: 'TRX-202612-0001',
    type: 'INCOME',
    incomeSource: 'INC-001',
    status: 'APPROVED',
    txDate: '2026-12-03',
    amount: '25000.00',
    accountId: kasTunai.id,
    categoryId: findCat('Iuran Anggota'),
    description: `Pembayaran iuran ${memberRows[0].fullName} — Desember 2026`,
    createdById: userIds.TREASURER,
    approvedById: userIds.CHAIR,
    approvedAt: now,
    decisionNotes: 'Diterima tunai',
  });
  await db.insert(duesPayments).values({ transactionId: txDues1.id, invoiceId: invoiceRows[0].id, allocatedAmount: '25000.00' });

  const txDues2 = await insertTx({
    txCode: 'TRX-202612-0002',
    type: 'INCOME',
    incomeSource: 'INC-001',
    status: 'APPROVED',
    txDate: '2026-12-04',
    amount: '15000.00',
    accountId: kasTunai.id,
    categoryId: findCat('Iuran Anggota'),
    description: `Pembayaran parsial iuran ${memberRows[1].fullName} — Desember 2026`,
    createdById: userIds.TREASURER,
    approvedById: userIds.CHAIR,
    approvedAt: now,
    decisionNotes: 'Cicilan tahap pertama',
  });
  await db.insert(duesPayments).values({ transactionId: txDues2.id, invoiceId: invoiceRows[1].id, allocatedAmount: '15000.00' });

  // Sync invoice status for those two
  const inv0Status = evaluateInvoiceStatus('25000.00', [{ allocatedAmount: '25000.00' }]);
  await db.update(duesInvoices).set({ paidAmount: inv0Status.paidAmount, status: inv0Status.status }).where(eq(duesInvoices.id, invoiceRows[0].id));
  const inv1Status = evaluateInvoiceStatus('25000.00', [{ allocatedAmount: '15000.00' }]);
  await db.update(duesInvoices).set({ paidAmount: inv1Status.paidAmount, status: inv1Status.status }).where(eq(duesInvoices.id, invoiceRows[1].id));

  // Approved Income INC-002 (Factory)
  await insertTx({
    txCode: 'TRX-202612-0003',
    type: 'INCOME',
    incomeSource: 'INC-002',
    status: 'APPROVED',
    txDate: '2026-12-06',
    amount: '750000.00',
    accountId: rekBank.id,
    categoryId: findCat('Kontribusi Pabrik'),
    contributorId: pabrikA.id,
    description: 'Kontribusi kegiatan kepemudaan Desember 2026',
    createdById: userIds.TREASURER,
    approvedById: userIds.CHAIR,
    approvedAt: now,
    decisionNotes: 'Transfer masuk terkonfirmasi',
  });

  // Approved Income INC-003 (Waste Sales — no stock/weight/price per kg!)
  const txRosok = await insertTx({
    txCode: 'TRX-202612-0004',
    type: 'INCOME',
    incomeSource: 'INC-003',
    status: 'APPROVED',
    txDate: '2026-12-09',
    amount: '185000.00',
    accountId: kasTunai.id,
    categoryId: findCat('Penjualan Rosok / Botol Bekas'),
    description: 'Penjualan botol bekas dan kardus lingkungan RT',
    createdById: userIds.TREASURER,
    approvedById: userIds.CHAIR,
    approvedAt: now,
    decisionNotes: 'Sesuai catatan bendahara',
  });
  await db.insert(wasteSales).values({
    transactionId: txRosok.id,
    saleNotes: 'Hasil pengumpulan botol bekas akhir pekan',
    buyerName: 'Pengepul Sekitar (Opsional)',
  });

  // Approved Expenses
  await insertTx({
    txCode: 'TRX-202612-0005',
    type: 'EXPENSE',
    status: 'APPROVED',
    txDate: '2026-12-11',
    amount: '320000.00',
    accountId: kasTunai.id,
    categoryId: findCat('Konsumsi'),
    description: 'Konsumsi kerja bakti dan rapat pemuda RT',
    createdById: userIds.TREASURER,
    approvedById: userIds.CHAIR,
    approvedAt: now,
    decisionNotes: 'Disetujui sesuai anggaran rapat',
  });
  await insertTx({
    txCode: 'TRX-202612-0006',
    type: 'EXPENSE',
    status: 'APPROVED',
    txDate: '2026-12-13',
    amount: '450000.00',
    accountId: rekBank.id,
    categoryId: findCat('Perlengkapan dan inventaris organisasi'),
    description: 'Pembelian sound portable untuk kegiatan pemuda',
    createdById: userIds.TREASURER,
    approvedById: userIds.CHAIR,
    approvedAt: now,
    decisionNotes: 'Disetujui ketua',
  });

  // Internal Transfer (excluded from income/expense!)
  await insertTx({
    txCode: 'TRX-202612-0007',
    type: 'TRANSFER',
    status: 'APPROVED',
    txDate: '2026-12-14',
    amount: '400000.00',
    transferFromAccountId: kasTunai.id,
    transferToAccountId: rekBank.id,
    description: 'Setoran sebagian kas tunai ke rekening bank organisasi',
    createdById: userIds.TREASURER,
    approvedById: userIds.CHAIR,
    approvedAt: now,
    decisionNotes: 'Setoran selesai dilakukan',
  });

  // Pending transactions (awaiting CHAIR approval — must NOT affect balances!)
  const txPendingDues = await insertTx({
    txCode: 'TRX-202612-0008',
    type: 'INCOME',
    incomeSource: 'INC-001',
    status: 'PENDING',
    txDate: '2026-12-18',
    amount: '25000.00',
    accountId: kasTunai.id,
    categoryId: findCat('Iuran Anggota'),
    description: `Pembayaran iuran ${memberRows[2].fullName} — menunggu persetujuan`,
    createdById: userIds.TREASURER,
  });
  await db.insert(duesPayments).values({ transactionId: txPendingDues.id, invoiceId: invoiceRows[2].id, allocatedAmount: '25000.00' });

  await insertTx({
    txCode: 'TRX-202612-0009',
    type: 'INCOME',
    incomeSource: 'INC-002',
    status: 'PENDING',
    txDate: '2026-12-19',
    amount: '500000.00',
    accountId: rekBank.id,
    categoryId: findCat('Kontribusi Pabrik'),
    contributorId: pabrikB.id,
    description: 'Kontribusi akhir tahun CV Karya Jaya — menunggu verifikasi',
    createdById: userIds.TREASURER,
  });

  await insertTx({
    txCode: 'TRX-202612-0010',
    type: 'EXPENSE',
    status: 'PENDING',
    txDate: '2026-12-19',
    amount: '175000.00',
    accountId: kasTunai.id,
    categoryId: findCat('Kegiatan pemuda'),
    description: 'Pengadaan hadiah lomba olahraga lingkungan',
    createdById: userIds.TREASURER,
  });

  // Rejected transaction
  await insertTx({
    txCode: 'TRX-202612-0011',
    type: 'EXPENSE',
    status: 'REJECTED',
    txDate: '2026-12-15',
    amount: '120000.00',
    accountId: kasTunai.id,
    categoryId: findCat('Lain-lain'),
    description: 'Pembelian spanduk cadangan (ditolak sementara)',
    createdById: userIds.TREASURER,
    approvedById: userIds.CHAIR,
    approvedAt: now,
    decisionNotes: 'Mohon ajukan ulang dengan rincian ukuran dan penawaran harga.',
  });

  // Compute and publish 1 public transparency report
  const allTx = await db.select().from(transactions);
  const ledgerTx = allTx.map((t) => ({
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

  const balances = calculateAccountBalances([kasTunai.id, rekBank.id], ledgerTx);
  const flow = calculatePeriodFlow(ledgerTx, '2026-12-01', '2026-12-31');
  const totalBal = fromMinorUnits(toMinorUnits(balances[kasTunai.id]) + toMinorUnits(balances[rekBank.id]));
  const catMap = new Map(cats.map((c) => [c.id, c.name]));

  const summaryPayload: ReportSummaryPayload = {
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    totalBalance: totalBal,
    cashBalance: balances[kasTunai.id],
    bankBalance: balances[rekBank.id],
    totalIncome: flow.totalIncome,
    totalExpense: flow.totalExpense,
    netCashFlow: flow.netCashFlow,
    incomeBySource: flow.incomeBySource,
    expenseByCategory: Object.entries(flow.expenseByCategoryId).map(([catId, amount]) => ({
      categoryName: catMap.get(Number(catId)) ?? 'Lain-lain',
      amount,
    })),
    totalTransfers: flow.totalTransfers,
    openingBalanceTotal: flow.openingBalanceTotal,
    pendingCount: allTx.filter((t) => t.status === 'PENDING').length,
    duesSummary: {
      totalInvoices: invoiceRows.length,
      paidCount: 1,
      partialCount: 1,
      openCount: invoiceRows.length - 2,
      totalBilled: '125000.00',
      totalCollected: '40000.00',
    },
  };

  await db.insert(reportPublications).values({
    pubCode: 'PUB-2026-12',
    title: 'Laporan Transparansi Kas Pemuda — Desember 2026 (Contoh)',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    summaryJson: summaryPayload,
    isPublished: true,
    publishedById: userIds.CHAIR,
    publishedAt: now,
  });

  return { seeded: true, message: 'Data contoh UAT berhasil dimuat.' };
}
