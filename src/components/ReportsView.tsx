import { useEffect, useState, type FormEvent } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { Download, Pencil, Printer, Trash2 } from 'lucide-react';
import { apiDelete, apiGet, apiPatch, apiPost, downloadAuthorizedCsv } from '../lib/api.ts';
import { formatRupiah, toMinorUnits } from '../lib/ledger.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { formatDateId } from './StatusText.tsx';
import type {
  AppUser,
  CashAccountDTO,
  PublicationDTO,
  ReconciliationDTO,
  ReportSummaryPayload,
} from '../types/sikp.ts';

export function ReportsView({ user }: { user: AppUser }) {
  const isAdmin = user.role === 'ADMIN';
  const canPublish = user.role === 'CHAIR' || user.role === 'ADMIN';
  const canReconcile = ['TREASURER', 'CHAIR', 'ADMIN'].includes(user.role);

  const now = new Date();
  const [startDate, setStartDate] = useState(
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10),
  );
  const [endDate, setEndDate] = useState(
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).toISOString().slice(0, 10),
  );

  const [summary, setSummary] = useState<ReportSummaryPayload | null>(null);
  const [accounts, setAccounts] = useState<CashAccountDTO[]>([]);
  const [publications, setPublications] = useState<PublicationDTO[]>([]);
  const [reconciliations, setReconciliations] = useState<ReconciliationDTO[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [pubTitle, setPubTitle] = useState('');
  const [recAccountId, setRecAccountId] = useState(0);
  const [recPhysical, setRecPhysical] = useState('');
  const [recNotes, setRecNotes] = useState('');
  const [editingPub, setEditingPub] = useState<PublicationDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadData = async () => {
    setError(null);
    try {
      const [sRes, aRes, pRes, rRes] = await Promise.all([
        apiGet<ReportSummaryPayload>(`/reports/summary?startDate=${startDate}&endDate=${endDate}`),
        apiGet<CashAccountDTO[]>('/cash-accounts'),
        apiGet<PublicationDTO[]>('/reports/public'),
        canReconcile ? apiGet<ReconciliationDTO[]>('/reconciliations') : Promise.resolve([]),
      ]);
      setSummary(sRes);
      setAccounts(aRes);
      setPublications(pRes);
      setReconciliations(rRes);
      if (aRes.length > 0 && !recAccountId) setRecAccountId(aRes[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat laporan.');
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate]);

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiPost('/reports/publications', {
        title: pubTitle,
        periodStart: startDate,
        periodEnd: endDate,
        isPublished: true,
      });
      setPubTitle('');
      setNotice('Laporan periode berhasil dipublikasikan ke portal anggota & publik.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memublikasikan laporan.');
    }
  };

  const handleReconcile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiPost('/reconciliations', {
        accountId: recAccountId,
        reconcileDate: endDate,
        physicalBalance: recPhysical,
        notes: recNotes || undefined,
      });
      setRecPhysical('');
      setRecNotes('');
      setNotice('Hasil rekonsiliasi manual berhasil dicatat.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan rekonsiliasi.');
    }
  };

  const handleSaveEditPub = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPub) return;
    setBusy(true);
    setError(null);
    try {
      await apiPatch(`/admin/publications/${editingPub.id}`, {
        title: editingPub.title,
        isPublished: editingPub.isPublished,
      });
      setEditingPub(null);
      setNotice('Publikasi laporan berhasil diperbarui.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah publikasi.');
    } finally {
      setBusy(false);
    }
  };

  const runConfirm = async () => {
    if (!confirmState) return;
    setBusy(true);
    setError(null);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus data.');
    } finally {
      setBusy(false);
    }
  };

  const expenseChart =
    summary?.expenseByCategory.map((c) => ({
      name: c.categoryName,
      nilai: Number(toMinorUnits(c.amount)) / 100,
    })) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Laporan Keuangan</h1>
          <p className="mt-1 text-sm text-slate-600">
            Seluruh angka dihitung dari transaksi disetujui. Transfer internal dikecualikan dari arus kas operasional.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Mulai"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
          />
          <input
            type="date"
            aria-label="Akhir"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
          />
          {canReconcile && (
            <button
              type="button"
              onClick={() => downloadAuthorizedCsv(startDate, endDate).catch((e) => setError(e.message))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            Cetak PDF
          </button>
        </div>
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

      {summary && (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs text-slate-500">Total Pemasukan</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700">
                {formatRupiah(summary.totalIncome)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs text-slate-500">Total Pengeluaran</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-rose-700">
                {formatRupiah(summary.totalExpense)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs text-slate-500">Arus Kas Bersih</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
                {formatRupiah(summary.netCashFlow)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs text-slate-500">Transfer Internal (non-arus)</p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-700">
                {formatRupiah(summary.totalTransfers)}
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
              <h2 className="text-sm font-semibold text-slate-900">Pengeluaran per Kategori</h2>
              {expenseChart.length === 0 ? (
                <p className="mt-6 text-sm text-slate-500">Belum ada pengeluaran disetujui pada rentang tanggal ini.</p>
              ) : (
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={expenseChart} layout="vertical" margin={{ top: 4, right: 16, left: 16, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fill: '#475569', fontSize: 11 }}
                        tickFormatter={(v) => `${Math.round(Number(v) / 1000)}rb`}
                      />
                      <YAxis type="category" dataKey="name" width={140} tick={{ fill: '#334155', fontSize: 12 }} />
                      <Tooltip formatter={(val) => [formatRupiah(Number(val)), 'Nominal']} />
                      <Bar dataKey="nilai" fill="#0f766e" radius={[0, 4, 4, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6">
              <h2 className="text-sm font-semibold text-slate-900">Rincian Sumber Pemasukan</h2>
              <dl className="mt-4 divide-y divide-slate-200 text-sm">
                <div className="py-3 flex justify-between">
                  <dt className="text-slate-600">Iuran Anggota (INC-001)</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {formatRupiah(summary.incomeBySource['INC-001'])}
                  </dd>
                </div>
                <div className="py-3 flex justify-between">
                  <dt className="text-slate-600">Kontribusi Pabrik (INC-002)</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {formatRupiah(summary.incomeBySource['INC-002'])}
                  </dd>
                </div>
                <div className="py-3 flex justify-between">
                  <dt className="text-slate-600">Penjualan Rosok (INC-003)</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {formatRupiah(summary.incomeBySource['INC-003'])}
                  </dd>
                </div>
                <div className="py-3 flex justify-between">
                  <dt className="text-slate-600">Saldo Awal Tercatat</dt>
                  <dd className="font-mono tabular-nums text-slate-700">
                    {formatRupiah(summary.openingBalanceTotal)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </>
      )}

      {/* Publication & Manual Reconciliation */}
      <div className="grid lg:grid-cols-2 gap-6 no-print">
        {canPublish && (
          <form onSubmit={handlePublish} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Publikasi Laporan ke Anggota</h2>
              <p className="mt-1 text-xs text-slate-600">
                Membuat snapshot agregat untuk periode {formatDateId(startDate)} — {formatDateId(endDate)} tanpa membuka data transaksi internal.
              </p>
            </div>
            <input
              required
              value={pubTitle}
              onChange={(e) => setPubTitle(e.target.value)}
              placeholder="Misal: Laporan Transparansi Kas Desember 2026"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer"
            >
              Publikasikan Laporan
            </button>
          </form>
        )}

        {canReconcile && (
          <form onSubmit={handleReconcile} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Rekonsiliasi Fisik Manual</h2>
              <p className="mt-1 text-xs text-slate-600">
                Bandingkan saldo sistem per {formatDateId(endDate)} dengan uang fisik kas atau buku tabungan bank.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <select
                required
                value={recAccountId}
                onChange={(e) => setRecAccountId(Number(e.target.value))}
                className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <input
                required
                type="number"
                step="0.01"
                value={recPhysical}
                onChange={(e) => setRecPhysical(e.target.value)}
                placeholder="Saldo fisik (IDR)"
                className="px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
              />
            </div>
            <input
              value={recNotes}
              onChange={(e) => setRecNotes(e.target.value)}
              placeholder="Catatan hasil pemeriksaan (opsional)"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Simpan Rekonsiliasi
            </button>
          </form>
        )}
      </div>

      {/* Published History & Reconciliation Log */}
      <div className="grid lg:grid-cols-2 gap-6 no-print">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Arsip Publikasi</h2>
          </div>
          <div className="divide-y divide-slate-100 text-sm">
            {publications.length === 0 ? (
              <p className="p-6 text-slate-500">Belum ada laporan yang dipublikasikan.</p>
            ) : (
              publications.map((p) => (
                <div key={p.id} className="px-6 py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-medium text-slate-900">{p.title}</p>
                    <p className="text-xs text-slate-500 font-mono">
                      {p.pubCode} · {formatDateId(p.periodStart)} — {formatDateId(p.periodEnd)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs font-medium ${p.isPublished ? 'text-emerald-700' : 'text-slate-500'}`}>
                      {p.isPublished ? 'Publik' : 'Draf'}
                    </span>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          aria-label={`Edit publikasi ${p.pubCode}`}
                          onClick={() => setEditingPub({ ...p })}
                          className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus publikasi ${p.pubCode}`}
                          onClick={() =>
                            setConfirmState({
                              title: 'Hapus Publikasi Laporan',
                              description: `Hapus publikasi "${p.title}" (${p.pubCode})?`,
                              confirmLabel: 'Hapus Publikasi',
                              onConfirm: async () => {
                                await apiDelete(`/admin/publications/${p.id}`);
                                setNotice(`Publikasi ${p.pubCode} berhasil dihapus.`);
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
                </div>
              ))
            )}
          </div>
        </div>

        {canReconcile && (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Riwayat Rekonsiliasi</h2>
            </div>
            <div className="divide-y divide-slate-100 text-sm">
              {reconciliations.length === 0 ? (
                <p className="p-6 text-slate-500">Belum ada pemeriksaan saldo manual.</p>
              ) : (
                reconciliations.map((r) => (
                  <div key={r.id} className="px-6 py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-medium text-slate-900">{r.accountName}</p>
                      <p className="text-xs text-slate-500">
                        {formatDateId(r.reconcileDate)} · {r.checkedByName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-mono text-xs font-medium ${
                          r.difference === '0.00' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        Selisih {formatRupiah(r.difference)}
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          aria-label={`Hapus rekonsiliasi #${r.id}`}
                          onClick={() =>
                            setConfirmState({
                              title: 'Hapus Riwayat Rekonsiliasi',
                              description: `Hapus catatan rekonsiliasi ${r.accountName} tanggal ${formatDateId(r.reconcileDate)}?`,
                              confirmLabel: 'Hapus',
                              onConfirm: async () => {
                                await apiDelete(`/admin/reconciliations/${r.id}`);
                                setNotice('Riwayat rekonsiliasi berhasil dihapus.');
                              },
                            })
                          }
                          className="p-1 text-rose-600 hover:text-rose-800 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {editingPub && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={handleSaveEditPub}
            className="bg-white rounded-lg border border-slate-200 max-w-md w-full p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Edit Publikasi ({editingPub.pubCode})
            </h2>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Judul Laporan</span>
              <input
                required
                value={editingPub.title}
                onChange={(e) => setEditingPub({ ...editingPub, title: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editingPub.isPublished}
                onChange={(e) => setEditingPub({ ...editingPub, isPublished: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
              <span className="text-slate-700">Tampilkan ke publik & anggota</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPub(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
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
        busy={busy}
        onConfirm={runConfirm}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
