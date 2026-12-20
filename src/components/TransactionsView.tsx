import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  Paperclip,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { apiDelete, apiGet, apiPatch, apiPost, downloadAuthorizedCsv } from '../lib/api.ts';
import { auth } from '../lib/firebase.ts';
import { formatRupiah } from '../lib/ledger.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { formatDateId, formatDateTimeId, TxStatusLabel } from './StatusText.tsx';
import {
  INCOME_SOURCE_LABELS,
  TX_STATUS_LABELS,
  TX_TYPE_LABELS,
  type AppUser,
  type CashAccountDTO,
  type CategoryDTO,
  type ContributorDTO,
  type IncomeSource,
  type TransactionDTO,
  type TransactionStatus,
  type TransactionType,
} from '../types/sikp.ts';

export type TxViewMode = 'income' | 'expenses' | 'transfers' | 'approvals' | 'history';

export function TransactionsView({
  user,
  mode,
  selectedTx,
  onSelectTx,
}: {
  user: AppUser;
  mode: TxViewMode;
  selectedTx: TransactionDTO | null;
  onSelectTx: (tx: TransactionDTO | null) => void;
}) {
  const isAdmin = user.role === 'ADMIN';
  const canCreate = user.role === 'TREASURER' || user.role === 'ADMIN';
  const canApprove = user.role === 'CHAIR';
  const canReverse = user.role === 'TREASURER' || user.role === 'CHAIR';

  const [transactions, setTransactions] = useState<TransactionDTO[]>([]);
  const [accounts, setAccounts] = useState<CashAccountDTO[]>([]);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [contributors, setContributors] = useState<ContributorDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(mode === 'approvals' ? 'PENDING' : 'ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Form states
  const today = new Date().toISOString().slice(0, 10);
  const [incomeSource, setIncomeSource] = useState<'INC-002' | 'INC-003'>('INC-002');
  const [txDate, setTxDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState(0);
  const [categoryId, setCategoryId] = useState(0);
  const [contributorId, setContributorId] = useState(0);
  const [description, setDescription] = useState('');
  const [saleNotes, setSaleNotes] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [transferKind, setTransferKind] = useState<'TRANSFER' | 'OPENING_BALANCE'>('TRANSFER');
  const [fromAccountId, setFromAccountId] = useState(0);
  const [toAccountId, setToAccountId] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  // Decision / reversal states
  const [decisionNotes, setDecisionNotes] = useState('');
  const [reverseReason, setReverseReason] = useState('');
  const [uploading, setUploading] = useState(false);

  // Admin override states
  const [adminEditing, setAdminEditing] = useState(false);
  const [adminBusy, setAdminBusy] = useState(false);
  const [confirmDeleteTx, setConfirmDeleteTx] = useState<TransactionDTO | null>(null);
  const [editDraft, setEditDraft] = useState<{
    type: TransactionType;
    incomeSource: IncomeSource | '';
    status: TransactionStatus;
    txDate: string;
    amount: string;
    accountId: number | '';
    transferFromAccountId: number | '';
    transferToAccountId: number | '';
    categoryId: number | '';
    contributorId: number | '';
    description: string;
    referenceNumber: string;
    decisionNotes: string;
  } | null>(null);

  useEffect(() => {
    setAdminEditing(false);
    setEditDraft(null);
  }, [selectedTx?.id]);

  useEffect(() => {
    setStatusFilter(mode === 'approvals' ? 'PENDING' : 'ALL');
    setError(null);
    setNotice(null);
  }, [mode]);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (mode === 'approvals') qs.set('status', 'PENDING');
      else if (statusFilter !== 'ALL') qs.set('status', statusFilter);

      if (mode === 'income') qs.set('type', 'INCOME');
      else if (mode === 'expenses') qs.set('type', 'EXPENSE');
      else if (mode === 'history' && typeFilter !== 'ALL') qs.set('type', typeFilter);

      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      if (search.trim()) qs.set('search', search.trim());

      const [txRes, accRes, catRes, conRes] = await Promise.all([
        apiGet<TransactionDTO[]>(`/transactions?${qs.toString()}`),
        apiGet<CashAccountDTO[]>('/cash-accounts'),
        apiGet<CategoryDTO[]>('/categories'),
        apiGet<ContributorDTO[]>('/contributors'),
      ]);

      const filteredByMode =
        mode === 'transfers'
          ? txRes.filter((t) => t.type === 'TRANSFER' || t.type === 'OPENING_BALANCE')
          : txRes;

      setTransactions(filteredByMode);
      setAccounts(accRes.filter((a) => a.isActive));
      setCategories(catRes.filter((c) => c.isActive));
      setContributors(conRes.filter((c) => c.isActive));

      if (accRes.length > 0) {
        if (!accountId) setAccountId(accRes[0].id);
        if (!fromAccountId) setFromAccountId(accRes[0].id);
        if (!toAccountId && accRes[1]) setToAccountId(accRes[1].id);
      }
      const expCats = catRes.filter((c) => c.kind === 'EXPENSE' && c.isActive);
      if (expCats.length > 0 && !categoryId) setCategoryId(expCats[0].id);
      if (conRes.length > 0 && !contributorId) setContributorId(conRes[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat transaksi.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, statusFilter, typeFilter, startDate, endDate]);

  const handleCreateIncome = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await apiPost('/transactions', {
        type: 'INCOME',
        incomeSource,
        txDate,
        amount,
        accountId,
        contributorId: incomeSource === 'INC-002' ? contributorId : null,
        description,
        saleNotes: incomeSource === 'INC-003' ? saleNotes || null : null,
        buyerName: incomeSource === 'INC-003' ? buyerName || null : null,
        idempotencyKey: `inc-${incomeSource}-${Date.now()}`,
      });
      setAmount('');
      setDescription('');
      setSaleNotes('');
      setBuyerName('');
      setNotice('Pemasukan tercatat berstatus Menunggu Persetujuan Ketua.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat pemasukan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateExpense = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await apiPost('/transactions', {
        type: 'EXPENSE',
        txDate,
        amount,
        accountId,
        categoryId,
        description,
        idempotencyKey: `exp-${Date.now()}`,
      });
      setAmount('');
      setDescription('');
      setNotice('Pengeluaran tercatat berstatus Menunggu Persetujuan Ketua. Saldo belum berkurang.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat pengeluaran.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTransferOrOpening = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      if (transferKind === 'TRANSFER') {
        await apiPost('/transfers', {
          transferFromAccountId: fromAccountId,
          transferToAccountId: toAccountId,
          txDate,
          amount,
          description,
          idempotencyKey: `trf-${Date.now()}`,
        });
        setNotice('Transfer internal diajukan dan menunggu persetujuan Ketua.');
      } else {
        await apiPost('/transactions', {
          type: 'OPENING_BALANCE',
          txDate,
          amount,
          accountId,
          description,
          idempotencyKey: `open-${Date.now()}`,
        });
        setNotice('Saldo awal diajukan dan menunggu persetujuan Ketua.');
      }
      setAmount('');
      setDescription('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengajuan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (tx: TransactionDTO) => {
    setError(null);
    try {
      const updated = await apiPost<TransactionDTO>(`/transactions/${tx.id}/approve`, {
        notes: decisionNotes || 'Disetujui Ketua',
      });
      setDecisionNotes('');
      setNotice(`Transaksi ${updated.txCode} telah disetujui.`);
      onSelectTx(updated);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyetujui transaksi.');
    }
  };

  const handleReject = async (tx: TransactionDTO) => {
    if (!decisionNotes.trim()) {
      setError('Alasan penolakan wajib diisi terlebih dahulu.');
      return;
    }
    setError(null);
    try {
      const updated = await apiPost<TransactionDTO>(`/transactions/${tx.id}/reject`, {
        notes: decisionNotes.trim(),
      });
      setDecisionNotes('');
      setNotice(`Transaksi ${updated.txCode} ditolak.`);
      onSelectTx(updated);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menolak transaksi.');
    }
  };

  const handleReverse = async (tx: TransactionDTO) => {
    if (reverseReason.trim().length < 4) {
      setError('Alasan koreksi/reversal wajib diisi minimal 4 karakter.');
      return;
    }
    setError(null);
    try {
      const rev = await apiPost<TransactionDTO>(`/transactions/${tx.id}/reverse`, {
        reason: reverseReason.trim(),
      });
      setReverseReason('');
      setNotice(`Reversal ${rev.txCode} berhasil dibuat dan menunggu persetujuan Ketua.`);
      onSelectTx(rev);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat reversal.');
    }
  };

  const handleVoidPending = async (tx: TransactionDTO) => {
    setError(null);
    try {
      await apiDelete(`/transactions/${tx.id}`);
      setNotice(`Transaksi ${tx.txCode} berhasil dibatalkan.`);
      onSelectTx(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membatalkan transaksi.');
    }
  };

  const openAdminEdit = (tx: TransactionDTO) => {
    setEditDraft({
      type: tx.type,
      incomeSource: tx.incomeSource ?? '',
      status: tx.status,
      txDate: tx.txDate,
      amount: tx.amount,
      accountId: tx.accountId ?? '',
      transferFromAccountId: tx.transferFromAccountId ?? '',
      transferToAccountId: tx.transferToAccountId ?? '',
      categoryId: tx.categoryId ?? '',
      contributorId: tx.contributorId ?? '',
      description: tx.description,
      referenceNumber: tx.referenceNumber ?? '',
      decisionNotes: tx.decisionNotes ?? '',
    });
    setAdminEditing(true);
  };

  const handleAdminSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTx || !editDraft) return;
    setAdminBusy(true);
    setError(null);
    try {
      const updated = await apiPatch<TransactionDTO>(`/admin/transactions/${selectedTx.id}`, {
        type: editDraft.type,
        incomeSource: editDraft.type === 'INCOME' ? (editDraft.incomeSource || null) : null,
        status: editDraft.status,
        txDate: editDraft.txDate,
        amount: editDraft.amount,
        accountId: editDraft.type === 'TRANSFER' ? null : (editDraft.accountId === '' ? null : Number(editDraft.accountId)),
        transferFromAccountId: editDraft.type === 'TRANSFER' ? (editDraft.transferFromAccountId === '' ? null : Number(editDraft.transferFromAccountId)) : null,
        transferToAccountId: editDraft.type === 'TRANSFER' ? (editDraft.transferToAccountId === '' ? null : Number(editDraft.transferToAccountId)) : null,
        categoryId: editDraft.categoryId === '' ? null : Number(editDraft.categoryId),
        contributorId: editDraft.contributorId === '' ? null : Number(editDraft.contributorId),
        description: editDraft.description,
        referenceNumber: editDraft.referenceNumber || null,
        decisionNotes: editDraft.decisionNotes || null,
      });
      setAdminEditing(false);
      setEditDraft(null);
      onSelectTx(updated);
      setNotice(`Transaksi ${updated.txCode} berhasil diubah oleh Admin.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah transaksi.');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminDeleteTx = async () => {
    if (!confirmDeleteTx) return;
    setAdminBusy(true);
    setError(null);
    try {
      await apiDelete(`/admin/transactions/${confirmDeleteTx.id}`);
      setNotice(`Transaksi ${confirmDeleteTx.txCode} berhasil dihapus permanen.`);
      setConfirmDeleteTx(null);
      onSelectTx(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus permanen transaksi.');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAttachmentUpload = async (e: ChangeEvent<HTMLInputElement>, tx: TransactionDTO) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Gagal membaca file.'));
        reader.readAsDataURL(file);
      });
      await apiPost(`/transactions/${tx.id}/attachments`, {
        fileName: file.name,
        mimeType: file.type,
        base64Data,
      });
      const refreshed = await apiGet<TransactionDTO>(`/transactions/${tx.id}`);
      onSelectTx(refreshed);
      setNotice(`Bukti "${file.name}" berhasil diunggah.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah bukti.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleOpenAttachment = async (attId: number, fileName: string) => {
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/v1/attachments/${attId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Gagal membuka bukti transaksi.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunduh bukti.');
    }
  };

  const titles: Record<TxViewMode, { title: string; subtitle: string }> = {
    income: {
      title: 'Pemasukan Non-Iuran',
      subtitle:
        'Catat kontribusi pabrik (INC-002) dan total hasil penjualan rosok/botol bekas (INC-003 tanpa modul stok).',
    },
    expenses: {
      title: 'Pengeluaran Kas',
      subtitle:
        'Setiap pengeluaran wajib berkategori. Saldo akun hanya berkurang setelah disetujui Ketua.',
    },
    transfers: {
      title: 'Transfer Kas & Saldo Awal',
      subtitle:
        'Transfer antarakun tidak dihitung sebagai pemasukan/pengeluaran. Saldo awal dicatat secara resmi.',
    },
    approvals: {
      title: 'Persetujuan Transaksi',
      subtitle:
        'Antrean transaksi menunggu keputusan Ketua. Pembuat transaksi tidak dapat menyetujui transaksinya sendiri.',
    },
    history: {
      title: 'Riwayat Transaksi',
      subtitle:
        'Telusuri seluruh transaksi berdasarkan tanggal, jenis, status, atau kata kunci. Klik baris untuk detail & audit.',
    },
  };

  const expenseCategories = categories.filter((c) => c.kind === 'EXPENSE');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{titles[mode].title}</h1>
          <p className="mt-1 text-sm text-slate-600">{titles[mode].subtitle}</p>
        </div>
        {mode === 'history' && ['ADMIN', 'CHAIR', 'TREASURER'].includes(user.role) && (
          <button
            type="button"
            onClick={() => downloadAuthorizedCsv(startDate, endDate).catch((e) => setError(e.message))}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Unduh CSV
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="p-4 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-4 text-sm text-teal-800 bg-teal-50 border border-teal-200 rounded-lg">
          {notice}
        </div>
      )}

      {/* Mode-specific Creation Forms */}
      {mode === 'income' && canCreate && (
        <form onSubmit={handleCreateIncome} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Catat Pemasukan Baru</h2>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['INC-002', 'INC-003'] as const).map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setIncomeSource(src)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    incomeSource === src
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {INCOME_SOURCE_LABELS[src]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Tanggal</span>
              <input
                required
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Nominal Total (IDR)</span>
              <input
                required
                type="number"
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Akun Penerimaan</span>
              <select
                required
                value={accountId}
                onChange={(e) => setAccountId(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            {incomeSource === 'INC-002' ? (
              <label className="block text-sm">
                <span className="text-slate-700 font-medium">Pabrik / Kontributor</span>
                <select
                  required
                  value={contributorId}
                  onChange={(e) => setContributorId(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                >
                  {contributors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="block text-sm">
                <span className="text-slate-700 font-medium">Pembeli (opsional)</span>
                <input
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="Tanpa stok / berat"
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </label>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Keterangan</span>
              <input
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  incomeSource === 'INC-002'
                    ? 'Misal: Kontribusi kegiatan lingkungan'
                    : 'Misal: Penjualan botol bekas minggu ini'
                }
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            {incomeSource === 'INC-003' && (
              <label className="block text-sm">
                <span className="text-slate-700 font-medium">Catatan Tambahan (opsional)</span>
                <input
                  value={saleNotes}
                  onChange={(e) => setSaleNotes(e.target.value)}
                  placeholder="Catatan singkat hasil penjualan"
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </label>
            )}
          </div>
          <button
            type="submit"
            disabled={submitting || accounts.length === 0}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Menyimpan...' : 'Ajukan Pemasukan'}
          </button>
        </form>
      )}

      {mode === 'expenses' && canCreate && (
        <form onSubmit={handleCreateExpense} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Catat Pengeluaran Baru</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Tanggal</span>
              <input
                required
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Nominal (IDR)</span>
              <input
                required
                type="number"
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Akun Sumber</span>
              <select
                required
                value={accountId}
                onChange={(e) => setAccountId(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatRupiah(a.balance)})
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Kategori Pengeluaran</span>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
              >
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-sm">
            <span className="text-slate-700 font-medium">Deskripsi Pengeluaran</span>
            <input
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Misal: Konsumsi rapat koordinasi pemuda"
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={submitting || accounts.length === 0}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Menyimpan...' : 'Ajukan Pengeluaran'}
          </button>
        </form>
      )}

      {mode === 'transfers' && canCreate && (
        <form onSubmit={handleCreateTransferOrOpening} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Pengajuan Transfer / Saldo Awal</h2>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setTransferKind('TRANSFER')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  transferKind === 'TRANSFER'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Transfer Internal
              </button>
              <button
                type="button"
                onClick={() => setTransferKind('OPENING_BALANCE')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  transferKind === 'OPENING_BALANCE'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Saldo Awal Resmi
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Tanggal Efektif</span>
              <input
                required
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Nominal (IDR)</span>
              <input
                required
                type="number"
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
              />
            </label>
            {transferKind === 'TRANSFER' ? (
              <>
                <label className="block text-sm">
                  <span className="text-slate-700 font-medium">Dari Akun</span>
                  <select
                    required
                    value={fromAccountId}
                    onChange={(e) => setFromAccountId(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="text-slate-700 font-medium">Ke Akun Tujuan</span>
                  <select
                    required
                    value={toAccountId}
                    onChange={(e) => setToAccountId(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <label className="block text-sm sm:col-span-2">
                <span className="text-slate-700 font-medium">Akun Kas / Rekening</span>
                <select
                  required
                  value={accountId}
                  onChange={(e) => setAccountId(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <label className="block text-sm">
            <span className="text-slate-700 font-medium">Keterangan</span>
            <input
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                transferKind === 'TRANSFER'
                  ? 'Misal: Setoran kas tunai ke rekening bank'
                  : 'Misal: Saldo awal serah terima pengurus'
              }
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={submitting || accounts.length === 0}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
          >
            {submitting
              ? 'Menyimpan...'
              : transferKind === 'TRANSFER'
                ? 'Ajukan Transfer Internal'
                : 'Ajukan Saldo Awal'}
          </button>
        </form>
      )}

      {/* Filters for history */}
      {mode === 'history' && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              aria-label="Cari transaksi"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadData()}
              placeholder="Cari kode atau keterangan..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <select
            aria-label="Filter jenis transaksi"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="ALL">Semua Jenis</option>
            <option value="INCOME">Pemasukan</option>
            <option value="EXPENSE">Pengeluaran</option>
            <option value="TRANSFER">Transfer Internal</option>
            <option value="OPENING_BALANCE">Saldo Awal</option>
            <option value="REVERSAL">Reversal</option>
          </select>
          <select
            aria-label="Filter status transaksi"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="ALL">Semua Status</option>
            <option value="PENDING">Menunggu</option>
            <option value="APPROVED">Disetujui</option>
            <option value="REJECTED">Ditolak</option>
            <option value="VOIDED">Dibatalkan</option>
          </select>
          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="Mulai"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-2 py-2 text-xs border border-slate-300 rounded-md"
            />
            <input
              type="date"
              aria-label="Akhir"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-2 py-2 text-xs border border-slate-300 rounded-md"
            />
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-6 py-3">Kode & Tanggal</th>
                <th className="px-4 py-3">Keterangan</th>
                <th className="px-4 py-3">Akun</th>
                <th className="px-4 py-3">Pencatat</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-6 py-3 text-right">Nominal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    Memuat transaksi...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    {mode === 'approvals'
                      ? 'Tidak ada transaksi yang menunggu persetujuan saat ini.'
                      : 'Belum ada transaksi pada tampilan ini.'}
                  </td>
                </tr>
              ) : (
                transactions.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => onSelectTx(t)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="px-6 py-3 whitespace-nowrap">
                      <p className="font-mono text-xs font-medium text-slate-900">{t.txCode}</p>
                      <p className="text-xs text-slate-500">{formatDateId(t.txDate)}</p>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <p className="text-slate-900 truncate">{t.description}</p>
                      <p className="text-xs text-slate-500">
                        {TX_TYPE_LABELS[t.type]}
                        {t.incomeSource ? ` · ${t.incomeSource}` : ''}
                        {t.contributorName ? ` · ${t.contributorName}` : ''}
                        {t.categoryName && t.type === 'EXPENSE' ? ` · ${t.categoryName}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {t.type === 'TRANSFER'
                        ? `${t.transferFromAccountName ?? '—'} → ${t.transferToAccountName ?? '—'}`
                        : t.accountName ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {t.createdByName}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <TxStatusLabel status={t.status} />
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums font-medium whitespace-nowrap text-slate-900">
                      {t.type === 'EXPENSE' ? '-' : ''}
                      {formatRupiah(t.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Slide-over Drawer */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
          <div className="bg-white w-full max-w-lg h-full overflow-y-auto border-l border-slate-200 p-6 flex flex-col gap-6">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <p className="font-mono text-xs text-slate-500">{selectedTx.txCode}</p>
                <h2 className="mt-1 text-lg font-bold text-slate-900">
                  {TX_TYPE_LABELS[selectedTx.type]}
                </h2>
                <div className="mt-1">
                  <TxStatusLabel status={selectedTx.status} />
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup detail transaksi"
                onClick={() => onSelectTx(null)}
                className="p-2 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <p className="text-xs text-slate-500">Nominal</p>
              <p className="mt-0.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {formatRupiah(selectedTx.amount)}
              </p>
              <p className="mt-3 text-sm text-slate-800">{selectedTx.description}</p>
            </div>

            <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm border-y border-slate-200 py-4">
              <div>
                <dt className="text-xs text-slate-500">Tanggal</dt>
                <dd className="text-slate-900">{formatDateId(selectedTx.txDate)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Akun</dt>
                <dd className="text-slate-900">
                  {selectedTx.type === 'TRANSFER'
                    ? `${selectedTx.transferFromAccountName ?? '—'} → ${selectedTx.transferToAccountName ?? '—'}`
                    : selectedTx.accountName ?? '—'}
                </dd>
              </div>
              {selectedTx.incomeSource && (
                <div>
                  <dt className="text-xs text-slate-500">Sumber</dt>
                  <dd className="text-slate-900">
                    {INCOME_SOURCE_LABELS[selectedTx.incomeSource]} ({selectedTx.incomeSource})
                  </dd>
                </div>
              )}
              {selectedTx.categoryName && (
                <div>
                  <dt className="text-xs text-slate-500">Kategori</dt>
                  <dd className="text-slate-900">{selectedTx.categoryName}</dd>
                </div>
              )}
              {selectedTx.contributorName && (
                <div>
                  <dt className="text-xs text-slate-500">Kontributor</dt>
                  <dd className="text-slate-900">{selectedTx.contributorName}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-slate-500">Dicatat oleh</dt>
                <dd className="text-slate-900">{selectedTx.createdByName}</dd>
              </div>
              {selectedTx.approvedByName && (
                <div>
                  <dt className="text-xs text-slate-500">Diputuskan oleh</dt>
                  <dd className="text-slate-900">{selectedTx.approvedByName}</dd>
                </div>
              )}
            </dl>

            {/* Attachments */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900">Bukti Transaksi</h3>
                {['TREASURER', 'ADMIN', 'CHAIR'].includes(user.role) && (
                  <label className="text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer inline-flex items-center gap-1">
                    <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                    {uploading ? 'Mengunggah...' : 'Unggah Bukti'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => handleAttachmentUpload(e, selectedTx)}
                    />
                  </label>
                )}
              </div>
              <div className="mt-2 space-y-1.5">
                {(selectedTx.attachments ?? []).length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada lampiran bukti.</p>
                ) : (
                  (selectedTx.attachments ?? []).map((att) => (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => handleOpenAttachment(att.id, att.fileName)}
                      className="w-full text-left px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 flex items-center justify-between cursor-pointer"
                    >
                      <span className="truncate font-medium text-slate-800">{att.fileName}</span>
                      <span className="text-slate-500 ml-2 shrink-0">
                        {Math.ceil(att.sizeBytes / 1024)} KB
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* CHAIR Approval / Rejection Controls */}
            {selectedTx.status === 'PENDING' && canApprove && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900">Keputusan Ketua</h3>
                {selectedTx.createdById === user.id ? (
                  <p className="text-xs text-amber-800">
                    Anda tidak dapat menyetujui transaksi yang Anda buat sendiri.
                  </p>
                ) : (
                  <>
                    <textarea
                      rows={2}
                      value={decisionNotes}
                      onChange={(e) => setDecisionNotes(e.target.value)}
                      placeholder="Catatan persetujuan (wajib jika menolak)..."
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleApprove(selectedTx)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Setujui Transaksi
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReject(selectedTx)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-rose-700 rounded-md hover:bg-rose-800 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        Tolak
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Void Pending */}
            {selectedTx.status === 'PENDING' && canCreate && (
              <button
                type="button"
                onClick={() => handleVoidPending(selectedTx)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded-md hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Batalkan Pengajuan Pending
              </button>
            )}

            {/* Reversal for Approved */}
            {selectedTx.status === 'APPROVED' &&
              selectedTx.type !== 'REVERSAL' &&
              !selectedTx.hasApprovedReversal &&
              canReverse && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Koreksi melalui Reversal
                  </h3>
                  <p className="text-xs text-slate-600">
                    Transaksi yang sudah disetujui tidak boleh dihapus. Ajukan reversal yang akan
                    melalui persetujuan Ketua untuk menetralkan dampaknya.
                  </p>
                  <input
                    value={reverseReason}
                    onChange={(e) => setReverseReason(e.target.value)}
                    placeholder="Alasan koreksi / reversal..."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={() => handleReverse(selectedTx)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Ajukan Reversal
                  </button>
                </div>
              )}

            {/* Admin Override Controls */}
            {isAdmin && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">Kontrol Admin</h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => (adminEditing ? setAdminEditing(false) : openAdminEdit(selectedTx))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      {adminEditing ? 'Batal Edit' : 'Edit'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTx(selectedTx)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded-md hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Hapus Permanen
                    </button>
                  </div>
                </div>

                {adminEditing && editDraft && (
                  <form onSubmit={handleAdminSaveEdit} className="space-y-3 pt-2 border-t border-slate-200">
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block text-xs">
                        <span className="font-medium text-slate-700">Jenis</span>
                        <select
                          value={editDraft.type}
                          onChange={(e) => setEditDraft({ ...editDraft, type: e.target.value as TransactionType })}
                          className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          {(Object.keys(TX_TYPE_LABELS) as TransactionType[]).map((t) => (
                            <option key={t} value={t}>
                              {TX_TYPE_LABELS[t]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-xs">
                        <span className="font-medium text-slate-700">Status</span>
                        <select
                          value={editDraft.status}
                          onChange={(e) => setEditDraft({ ...editDraft, status: e.target.value as TransactionStatus })}
                          className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          {(Object.keys(TX_STATUS_LABELS) as TransactionStatus[]).map((s) => (
                            <option key={s} value={s}>
                              {TX_STATUS_LABELS[s]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-xs">
                        <span className="font-medium text-slate-700">Tanggal</span>
                        <input
                          required
                          type="date"
                          value={editDraft.txDate}
                          onChange={(e) => setEditDraft({ ...editDraft, txDate: e.target.value })}
                          className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        <span className="font-medium text-slate-700">Nominal (IDR)</span>
                        <input
                          required
                          type="number"
                          min="0"
                          step="0.01"
                          value={editDraft.amount}
                          onChange={(e) => setEditDraft({ ...editDraft, amount: e.target.value })}
                          className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs font-mono"
                        />
                      </label>
                    </div>

                    {editDraft.type === 'INCOME' && (
                      <label className="block text-xs">
                        <span className="font-medium text-slate-700">Sumber Pemasukan</span>
                        <select
                          value={editDraft.incomeSource}
                          onChange={(e) => setEditDraft({ ...editDraft, incomeSource: e.target.value as IncomeSource | '' })}
                          className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          <option value="">—</option>
                          {(Object.keys(INCOME_SOURCE_LABELS) as IncomeSource[]).map((s) => (
                            <option key={s} value={s}>
                              {INCOME_SOURCE_LABELS[s]} ({s})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    {editDraft.type === 'TRANSFER' ? (
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block text-xs">
                          <span className="font-medium text-slate-700">Dari Akun</span>
                          <select
                            value={editDraft.transferFromAccountId}
                            onChange={(e) => setEditDraft({ ...editDraft, transferFromAccountId: e.target.value ? Number(e.target.value) : '' })}
                            className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                          >
                            <option value="">—</option>
                            {accounts.map((a) => (
                              <option key={a.id} value={a.id}>{a.name}</option>
                            ))}
                          </select>
                        </label>
                        <label className="block text-xs">
                          <span className="font-medium text-slate-700">Ke Akun</span>
                          <select
                            value={editDraft.transferToAccountId}
                            onChange={(e) => setEditDraft({ ...editDraft, transferToAccountId: e.target.value ? Number(e.target.value) : '' })}
                            className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                          >
                            <option value="">—</option>
                            {accounts.map((a) => (
                              <option key={a.id} value={a.id}>{a.name}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                    ) : (
                      <label className="block text-xs">
                        <span className="font-medium text-slate-700">Akun</span>
                        <select
                          value={editDraft.accountId}
                          onChange={(e) => setEditDraft({ ...editDraft, accountId: e.target.value ? Number(e.target.value) : '' })}
                          className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          <option value="">—</option>
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>{a.name}</option>
                          ))}
                        </select>
                      </label>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <label className="block text-xs">
                        <span className="font-medium text-slate-700">Kategori</span>
                        <select
                          value={editDraft.categoryId}
                          onChange={(e) => setEditDraft({ ...editDraft, categoryId: e.target.value ? Number(e.target.value) : '' })}
                          className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          <option value="">—</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-xs">
                        <span className="font-medium text-slate-700">Kontributor</span>
                        <select
                          value={editDraft.contributorId}
                          onChange={(e) => setEditDraft({ ...editDraft, contributorId: e.target.value ? Number(e.target.value) : '' })}
                          className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          <option value="">—</option>
                          {contributors.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="block text-xs">
                      <span className="font-medium text-slate-700">Keterangan</span>
                      <input
                        required
                        value={editDraft.description}
                        onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })}
                        className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                      />
                    </label>
                    <label className="block text-xs">
                      <span className="font-medium text-slate-700">Catatan / Alasan Perubahan</span>
                      <input
                        value={editDraft.decisionNotes}
                        onChange={(e) => setEditDraft({ ...editDraft, decisionNotes: e.target.value })}
                        placeholder="Opsional"
                        className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={adminBusy}
                      className="w-full px-3 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                    >
                      {adminBusy ? 'Menyimpan...' : 'Simpan Perubahan Admin'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Status Timeline */}
            <div>
              <h3 className="text-xs font-semibold text-slate-900">Histori Status</h3>
              <ol className="mt-2 divide-y divide-slate-100 text-xs">
                {(selectedTx.statusHistory ?? []).map((h) => (
                  <li key={h.id} className="py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">
                        {h.fromStatus ? `${h.fromStatus} → ${h.toStatus}` : h.toStatus}
                      </span>
                      <span className="text-slate-500">{formatDateTimeId(h.createdAt)}</span>
                    </div>
                    <p className="text-slate-600 mt-0.5">
                      {h.changedByName}
                      {h.note ? ` · ${h.note}` : ''}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmDeleteTx !== null}
        title="Hapus Permanen Transaksi"
        description={
          confirmDeleteTx
            ? `Hapus permanen transaksi ${confirmDeleteTx.txCode} (${formatRupiah(confirmDeleteTx.amount)}) beserta lampiran dan histori statusnya? Jika terhubung dengan iuran, status tagihan akan dihitung ulang otomatis.`
            : ''
        }
        confirmLabel="Hapus Permanen"
        busy={adminBusy}
        onConfirm={handleAdminDeleteTx}
        onCancel={() => setConfirmDeleteTx(null)}
      />
    </div>
  );
}
