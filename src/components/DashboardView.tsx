import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { ArrowRight, Database } from 'lucide-react';
import { apiGet, apiPost } from '../lib/api.ts';
import { formatRupiah, toMinorUnits } from '../lib/ledger.ts';
import { formatDateId, TxStatusLabel } from './StatusText.tsx';
import type {
  AppUser,
  CashAccountDTO,
  ReportSummaryPayload,
  TransactionDTO,
} from '../types/sikp.ts';
import { TX_TYPE_LABELS } from '../types/sikp.ts';

export function DashboardView({
  user,
  onNavigate,
  onSelectTransaction,
}: {
  user: AppUser;
  onNavigate: (tab: string) => void;
  onSelectTransaction: (tx: TransactionDTO) => void;
}) {
  const now = new Date();
  const defaultStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
  const defaultEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0))
    .toISOString()
    .slice(0, 10);

  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultEnd);
  const [summary, setSummary] = useState<ReportSummaryPayload | null>(null);
  const [accounts, setAccounts] = useState<CashAccountDTO[]>([]);
  const [recentTx, setRecentTx] = useState<TransactionDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, accRes, txRes] = await Promise.all([
        apiGet<ReportSummaryPayload>(`/reports/summary?startDate=${startDate}&endDate=${endDate}`),
        apiGet<CashAccountDTO[]>('/cash-accounts'),
        apiGet<TransactionDTO[]>('/transactions'),
      ]);
      setSummary(sumRes);
      setAccounts(accRes);
      setRecentTx(txRes.slice(0, 6));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate]);

  const handleLoadSample = async () => {
    setSeeding(true);
    setSeedNotice(null);
    try {
      const res = await apiPost<{ seeded: boolean; message: string }>('/admin/load-sample-data');
      setSeedNotice(res.message);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data contoh.');
    } finally {
      setSeeding(false);
    }
  };

  const incomeChartData = summary
    ? [
        { name: 'Iuran Anggota', nilai: Number(toMinorUnits(summary.incomeBySource['INC-001'])) / 100 },
        { name: 'Kontribusi Pabrik', nilai: Number(toMinorUnits(summary.incomeBySource['INC-002'])) / 100 },
        { name: 'Penjualan Rosok', nilai: Number(toMinorUnits(summary.incomeBySource['INC-003'])) / 100 },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Ringkasan Keuangan</h1>
          <p className="mt-1 text-sm text-slate-600">
            Posisi saldo per {formatDateId(endDate)} dan arus kas transaksi disetujui periode{' '}
            {formatDateId(startDate)} — {formatDateId(endDate)}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Tanggal mulai"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md text-slate-800"
          />
          <span className="text-slate-400 text-xs">s.d.</span>
          <input
            type="date"
            aria-label="Tanggal akhir"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md text-slate-800"
          />
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
          {error}
        </div>
      )}

      {seedNotice && (
        <div className="p-4 text-sm text-teal-800 bg-teal-50 border border-teal-200 rounded-lg">
          {seedNotice}
        </div>
      )}

      {/* Onboarding CTA if empty & Admin */}
      {!loading && accounts.length === 0 && user.role === 'ADMIN' && (
        <div className="p-6 bg-white border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Database belum memiliki akun kas atau transaksi
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Anda dapat mulai mengonfigurasi akun di menu Pengaturan, atau memuat dataset contoh UAT
                untuk menguji seluruh alur iuran, kontribusi pabrik, rosok, transfer, dan persetujuan Ketua.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={seeding}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {seeding ? 'Memuat...' : 'Muat Data Contoh UAT'}
          </button>
        </div>
      )}

      {/* Primary KPI Grid */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg" />
          ))}
        </div>
      ) : summary ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Total Saldo Aktif</p>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatRupiah(summary.totalBalance)}
            </p>
            <p className="mt-1.5 text-xs text-slate-500">
              Kas tunai + bank terverifikasi
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Pemasukan Periode</p>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {formatRupiah(summary.totalIncome)}
            </p>
            <p className="mt-1.5 text-xs text-slate-500">
              Tidak termasuk saldo awal & transfer
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Pengeluaran Periode</p>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-rose-700">
              {formatRupiah(summary.totalExpense)}
            </p>
            <p className="mt-1.5 text-xs text-slate-500">
              Hanya transaksi disetujui
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Menunggu Persetujuan</p>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-700">
              {summary.pendingCount}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
            >
              Buka antrean persetujuan
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Charts + Account Positions */}
      {summary && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Pemasukan per Sumber</h2>
              <span className="text-xs text-slate-500">INC-001 · INC-002 · INC-003</span>
            </div>
            <div className="mt-4 h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={incomeChartData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#475569', fontSize: 12 }} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} />
                  <YAxis
                    tick={{ fill: '#475569', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${Math.round(Number(v) / 1000)}rb`}
                  />
                  <Tooltip
                    formatter={(val) => [formatRupiah(Number(val)), 'Nominal']}
                    contentStyle={{ borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                  />
                  <Bar dataKey="nilai" fill="#0f766e" radius={[4, 4, 0, 0]} maxBarSize={52} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between gap-6">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Saldo per Akun Aktif</h2>
              <div className="mt-4 divide-y divide-slate-100">
                {accounts.length === 0 ? (
                  <p className="text-sm text-slate-500 py-3">Belum ada akun kas terdaftar.</p>
                ) : (
                  accounts.map((acc) => (
                    <div key={acc.id} className="py-3 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{acc.name}</p>
                        <p className="text-xs text-slate-500 font-mono">
                          {acc.type === 'CASH' ? 'Kas Tunai' : `${acc.bankName ?? 'Bank'} ${acc.accountNumber ?? ''}`}
                        </p>
                      </div>
                      <span className="text-sm font-semibold font-mono tabular-nums text-slate-900 shrink-0">
                        {formatRupiah(acc.balance)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Status Tagihan Iuran</span>
                <span className="font-mono tabular-nums">
                  {summary.duesSummary.paidCount} lunas · {summary.duesSummary.partialCount} sebagian · {summary.duesSummary.openCount} terbuka
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Terkumpul{' '}
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatRupiah(summary.duesSummary.totalCollected)}
                </span>{' '}
                dari{' '}
                <span className="font-mono tabular-nums">
                  {formatRupiah(summary.duesSummary.totalBilled)}
                </span>
                .
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Recent Transactions Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-slate-900">Transaksi Terbaru</h2>
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
          >
            Lihat semua transaksi
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-6 py-3">Kode & Tanggal</th>
                <th className="px-4 py-3">Keterangan</th>
                <th className="px-4 py-3">Akun</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-6 py-3 text-right">Nominal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentTx.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                    Belum ada transaksi yang tercatat.
                  </td>
                </tr>
              ) : (
                recentTx.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => onSelectTransaction(t)}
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
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {t.type === 'TRANSFER'
                        ? `${t.transferFromAccountName ?? '—'} → ${t.transferToAccountName ?? '—'}`
                        : t.accountName ?? '—'}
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
    </div>
  );
}
