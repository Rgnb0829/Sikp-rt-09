import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { apiDelete, apiGet, apiPatch, apiPost } from '../lib/api.ts';
import { formatRupiah } from '../lib/ledger.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { formatDateId, InvoiceStatusLabel } from './StatusText.tsx';
import type {
  AppUser,
  CashAccountDTO,
  DuesInvoiceDTO,
  DuesInvoiceStatus,
  DuesPeriodDTO,
} from '../types/sikp.ts';

export function DuesView({ user }: { user: AppUser }) {
  const isAdmin = user.role === 'ADMIN';
  const canWrite = user.role === 'TREASURER' || user.role === 'ADMIN';
  const [periods, setPeriods] = useState<DuesPeriodDTO[]>([]);
  const [invoices, setInvoices] = useState<DuesInvoiceDTO[]>([]);
  const [accounts, setAccounts] = useState<CashAccountDTO[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'PARTIAL' | 'PAID'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showPeriodForm, setShowPeriodForm] = useState(false);
  const [pCode, setPCode] = useState('');
  const [pName, setPName] = useState('');
  const [pCadence, setPCadence] = useState<'WEEKLY' | 'MONTHLY' | 'CUSTOM'>('MONTHLY');
  const [pAmount, setPAmount] = useState('25000');
  const [pDueDate, setPDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [pPartial, setPPartial] = useState(true);

  const [payInvoice, setPayInvoice] = useState<DuesInvoiceDTO | null>(null);
  const [payAccountId, setPayAccountId] = useState<number>(0);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payNote, setPayNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingPeriod, setEditingPeriod] = useState<DuesPeriodDTO | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<DuesInvoiceDTO | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [pRes, aRes] = await Promise.all([
        apiGet<DuesPeriodDTO[]>('/dues/periods'),
        apiGet<CashAccountDTO[]>('/cash-accounts'),
      ]);
      setPeriods(pRes);
      setAccounts(aRes.filter((a) => a.isActive));
      if (aRes.length > 0 && !payAccountId) {
        setPayAccountId(aRes[0].id);
      }
      const targetPeriod = selectedPeriodId ?? pRes[0]?.id ?? null;
      setSelectedPeriodId(targetPeriod);

      const qs = new URLSearchParams();
      if (targetPeriod) qs.set('periodId', String(targetPeriod));
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      const invRes = await apiGet<DuesInvoiceDTO[]>(`/dues/invoices?${qs.toString()}`);
      setInvoices(invRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data iuran.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPeriodId, statusFilter]);

  const handleCreatePeriod = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const created = await apiPost<DuesPeriodDTO>('/dues/periods', {
        code: pCode,
        name: pName,
        cadence: pCadence,
        amount: pAmount,
        dueDate: pDueDate,
        allowPartial: pPartial,
      });
      setShowPeriodForm(false);
      setPCode('');
      setPName('');
      setSelectedPeriodId(created.id);
      setNotice('Periode iuran berhasil dibuat. Klik "Terbitkan Tagihan" untuk membuat snapshot tagihan anggota.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat periode iuran.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateInvoices = async (periodId: number) => {
    setError(null);
    try {
      const res = await apiPost<{ createdCount: number; totalActiveMembers: number }>(
        `/dues/periods/${periodId}/generate-invoices`,
      );
      setNotice(
        `Berhasil menerbitkan ${res.createdCount} tagihan baru dari ${res.totalActiveMembers} anggota aktif.`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menerbitkan tagihan.');
    }
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payInvoice) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiPost('/dues/payments', {
        invoiceId: payInvoice.id,
        accountId: payAccountId,
        amount: payAmount,
        txDate: payDate,
        description: payNote || undefined,
        idempotencyKey: `dues-${payInvoice.id}-${Date.now()}`,
      });
      setNotice(
        'Pembayaran iuran tercatat dengan status Menunggu Persetujuan. Status tagihan akan berubah setelah disetujui Ketua.',
      );
      setPayInvoice(null);
      setPayNote('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat pembayaran.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEditPeriod = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPeriod) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiPatch(`/admin/dues/periods/${editingPeriod.id}`, {
        name: editingPeriod.name,
        amount: editingPeriod.amount,
        dueDate: editingPeriod.dueDate,
        allowPartial: editingPeriod.allowPartial,
      });
      setEditingPeriod(null);
      setNotice('Periode iuran berhasil diperbarui.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah periode iuran.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEditInvoice = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingInvoice) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiPatch(`/admin/dues/invoices/${editingInvoice.id}`, {
        amountSnapshot: editingInvoice.amountSnapshot,
        paidAmount: editingInvoice.paidAmount,
        status: editingInvoice.status,
        dueDate: editingInvoice.dueDate,
      });
      setEditingInvoice(null);
      setNotice('Tagihan iuran berhasil diperbarui.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah tagihan.');
    } finally {
      setSubmitting(false);
    }
  };

  const runConfirm = async () => {
    if (!confirmState) return;
    setSubmitting(true);
    setError(null);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus data.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Iuran Anggota (INC-001)</h1>
          <p className="mt-1 text-sm text-slate-600">
            Satu pembayaran iuran langsung terhubung ke satu transaksi pemasukan tanpa duplikasi saldo.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setShowPeriodForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            {showPeriodForm ? 'Tutup Form' : 'Buat Periode Iuran'}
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

      {showPeriodForm && canWrite && (
        <form onSubmit={handleCreatePeriod} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Periode Iuran Baru</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Kode Periode</span>
              <input
                required
                value={pCode}
                onChange={(e) => setPCode(e.target.value)}
                placeholder="IUR-2027-01"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Nama Periode</span>
              <input
                required
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                placeholder="Iuran Januari 2027"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Jadwal</span>
              <select
                value={pCadence}
                onChange={(e) => setPCadence(e.target.value as 'WEEKLY' | 'MONTHLY' | 'CUSTOM')}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
              >
                <option value="MONTHLY">Bulanan</option>
                <option value="WEEKLY">Mingguan</option>
                <option value="CUSTOM">Kustom</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Nominal (IDR)</span>
              <input
                required
                type="number"
                min="1"
                step="1"
                value={pAmount}
                onChange={(e) => setPAmount(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Tanggal Jatuh Tempo</span>
              <input
                required
                type="date"
                value={pDueDate}
                onChange={(e) => setPDueDate(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="flex items-center gap-2 text-sm pt-6">
              <input
                type="checkbox"
                checked={pPartial}
                onChange={(e) => setPPartial(e.target.checked)}
                className="w-4 h-4 accent-teal-700"
              />
              <span className="text-slate-700">Izinkan pembayaran parsial</span>
            </label>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Menyimpan...' : 'Simpan Periode'}
          </button>
        </form>
      )}

      {/* Periods List */}
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {periods.map((p) => {
          const active = selectedPeriodId === p.id;
          return (
            <div
              key={p.id}
              onClick={() => setSelectedPeriodId(p.id)}
              className={`bg-white border rounded-lg p-5 cursor-pointer transition-colors ${
                active ? 'border-teal-700 ring-1 ring-teal-700' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <p className="text-xs font-mono text-slate-500">
                {p.code} · Jatuh tempo {formatDateId(p.dueDate)}
              </p>
              <h3 className="mt-1 text-sm font-semibold text-slate-900">{p.name}</h3>
              <p className="mt-2 text-lg font-bold font-mono tabular-nums text-slate-900">
                {formatRupiah(p.amount)}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {p.paidCount ?? 0} lunas · {p.partialCount ?? 0} sebagian · {p.openCount ?? 0} belum bayar
              </p>
              {canWrite && (
                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleGenerateInvoices(p.id);
                    }}
                    className="text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                  >
                    Terbitkan tagihan
                  </button>
                  {isAdmin && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Edit periode ${p.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingPeriod({ ...p });
                        }}
                        className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus periode ${p.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmState({
                            title: 'Hapus Periode Iuran',
                            description: `Hapus periode "${p.name}" beserta seluruh tagihan dan tautan alokasinya?`,
                            confirmLabel: 'Hapus Periode',
                            onConfirm: async () => {
                              await apiDelete(`/admin/dues/periods/${p.id}`);
                              if (selectedPeriodId === p.id) setSelectedPeriodId(null);
                              setNotice(`Periode "${p.name}" berhasil dihapus.`);
                            },
                          });
                        }}
                        className="p-1 text-rose-600 hover:text-rose-800 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Invoices Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Daftar Tagihan Anggota</h2>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'OPEN', 'PARTIAL', 'PAID'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  statusFilter === s
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s === 'ALL' ? 'Semua' : s === 'OPEN' ? 'Belum' : s === 'PARTIAL' ? 'Sebagian' : 'Lunas'}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-6 py-3">Tagihan</th>
                <th className="px-4 py-3">Anggota</th>
                <th className="px-4 py-3 text-right">Snapshot</th>
                <th className="px-4 py-3 text-right">Disetujui</th>
                <th className="px-4 py-3 text-right">Sisa</th>
                <th className="px-4 py-3">Status</th>
                {canWrite && <th className="px-6 py-3 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-slate-500">
                    Memuat tagihan...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-slate-500">
                    Belum ada tagihan pada filter ini.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-6 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {inv.invoiceCode}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{inv.memberName}</p>
                      <p className="text-xs text-slate-500 font-mono">{inv.memberCode}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatRupiah(inv.amountSnapshot)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                      {formatRupiah(inv.paidAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {formatRupiah(inv.remainingAmount)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <InvoiceStatusLabel status={inv.status} />
                    </td>
                    {canWrite && (
                      <td className="px-6 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {inv.status !== 'PAID' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPayInvoice(inv);
                                setPayAmount(inv.remainingAmount);
                              }}
                              className="text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                            >
                              Catat Bayar
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">Selesai</span>
                          )}
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                aria-label={`Edit tagihan ${inv.invoiceCode}`}
                                onClick={() => setEditingInvoice({ ...inv })}
                                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Hapus tagihan ${inv.invoiceCode}`}
                                onClick={() =>
                                  setConfirmState({
                                    title: 'Hapus Tagihan',
                                    description: `Hapus tagihan ${inv.invoiceCode} milik ${inv.memberName}?`,
                                    confirmLabel: 'Hapus Tagihan',
                                    onConfirm: async () => {
                                      await apiDelete(`/admin/dues/invoices/${inv.id}`);
                                      setNotice(`Tagihan ${inv.invoiceCode} berhasil dihapus.`);
                                    },
                                  })
                                }
                                className="p-1 text-rose-600 hover:text-rose-800 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment Dialog */}
      {payInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleRecordPayment}
            className="bg-white rounded-lg border border-slate-200 max-w-md w-full p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900">Catat Pembayaran Iuran</h2>
              <p className="mt-1 text-xs text-slate-600">
                {payInvoice.memberName} · {payInvoice.periodName} · Sisa{' '}
                <span className="font-mono font-medium">{formatRupiah(payInvoice.remainingAmount)}</span>
              </p>
            </div>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Akun Penerimaan</span>
              <select
                required
                value={payAccountId}
                onChange={(e) => setPayAccountId(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.type === 'CASH' ? 'Kas Tunai' : a.bankName ?? 'Bank'})
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm">
                <span className="text-slate-700 font-medium">Nominal (IDR)</span>
                <input
                  required
                  type="number"
                  min="1"
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
                />
              </label>
              <label className="block text-sm">
                <span className="text-slate-700 font-medium">Tanggal Bayar</span>
                <input
                  required
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </label>
            </div>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Keterangan (opsional)</span>
              <input
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="Misal: Diterima tunai saat rapat RT"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPayInvoice(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Menyimpan...' : 'Ajukan Pembayaran'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editingPeriod && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditPeriod}
            className="bg-white rounded-lg border border-slate-200 max-w-md w-full p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Edit Periode ({editingPeriod.code})
            </h2>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Nama Periode</span>
              <input
                required
                value={editingPeriod.name}
                onChange={(e) => setEditingPeriod({ ...editingPeriod, name: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Nominal (IDR)</span>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={editingPeriod.amount}
                  onChange={(e) => setEditingPeriod({ ...editingPeriod, amount: e.target.value })}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
                />
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Jatuh Tempo</span>
                <input
                  required
                  type="date"
                  value={editingPeriod.dueDate}
                  onChange={(e) => setEditingPeriod({ ...editingPeriod, dueDate: e.target.value })}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editingPeriod.allowPartial}
                onChange={(e) =>
                  setEditingPeriod({ ...editingPeriod, allowPartial: e.target.checked })
                }
                className="w-4 h-4 accent-teal-700"
              />
              <span className="text-slate-700">Izinkan pembayaran parsial</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPeriod(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {editingInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditInvoice}
            className="bg-white rounded-lg border border-slate-200 max-w-md w-full p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Edit Tagihan ({editingInvoice.invoiceCode})
            </h2>
            <p className="text-xs text-slate-600">{editingInvoice.memberName}</p>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Nominal Tagihan</span>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={editingInvoice.amountSnapshot}
                  onChange={(e) =>
                    setEditingInvoice({ ...editingInvoice, amountSnapshot: e.target.value })
                  }
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
                />
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Sudah Dibayar</span>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={editingInvoice.paidAmount}
                  onChange={(e) =>
                    setEditingInvoice({ ...editingInvoice, paidAmount: e.target.value })
                  }
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
                />
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Status</span>
                <select
                  value={editingInvoice.status}
                  onChange={(e) =>
                    setEditingInvoice({
                      ...editingInvoice,
                      status: e.target.value as DuesInvoiceStatus,
                    })
                  }
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                >
                  <option value="OPEN">Belum Bayar</option>
                  <option value="PARTIAL">Sebagian</option>
                  <option value="PAID">Lunas</option>
                </select>
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Jatuh Tempo</span>
                <input
                  required
                  type="date"
                  value={editingInvoice.dueDate}
                  onChange={(e) =>
                    setEditingInvoice({ ...editingInvoice, dueDate: e.target.value })
                  }
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingInvoice(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={confirmState !== null}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        busy={submitting}
        onConfirm={runConfirm}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
