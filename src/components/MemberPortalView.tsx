import { useEffect, useState } from 'react';
import { apiGet } from '../lib/api.ts';
import { formatRupiah } from '../lib/ledger.ts';
import { formatDateId, InvoiceStatusLabel, TxStatusLabel } from './StatusText.tsx';
import {
  ROLE_LABELS,
  type AppUser,
  type DuesInvoiceDTO,
  type PublicationDTO,
  type TransactionStatus,
} from '../types/sikp.ts';

interface MeDuesResponse {
  linkedMember: {
    id: number;
    memberCode: string;
    fullName: string;
    phone: string | null;
    address: string | null;
    joinedDate: string;
    status: string;
  } | null;
  invoices: DuesInvoiceDTO[];
  payments: Array<{
    id: number;
    invoiceCode: string;
    periodName: string;
    txCode: string;
    txDate: string;
    status: TransactionStatus;
    allocatedAmount: string;
    description: string;
  }>;
}

export function MemberPortalView({
  user,
  section,
}: {
  user: AppUser;
  section: 'summary' | 'dues' | 'payments' | 'reports' | 'profile';
}) {
  const [dues, setDues] = useState<MeDuesResponse | null>(null);
  const [publications, setPublications] = useState<PublicationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiGet<MeDuesResponse>('/me/dues'),
      apiGet<PublicationDTO[]>('/reports/public'),
    ])
      .then(([dRes, pRes]) => {
        setDues(dRes);
        setPublications(pRes);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Gagal memuat portal anggota.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <p className="text-sm text-slate-500 py-8">Memuat data portal anggota...</p>;
  }
  if (error) {
    return (
      <div role="alert" className="p-4 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {section === 'summary' && 'Ringkasan Anggota'}
          {section === 'dues' && 'Iuran Saya'}
          {section === 'payments' && 'Riwayat Pembayaran'}
          {section === 'reports' && 'Laporan Organisasi'}
          {section === 'profile' && 'Profil Saya'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Akses Anda dibatasi pada tagihan pribadi dan laporan resmi yang dipublikasikan pengurus.
        </p>
      </div>

      {section === 'profile' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-xl">
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="py-3 flex justify-between">
              <dt className="text-slate-500">Nama</dt>
              <dd className="font-medium text-slate-900">{user.fullName}</dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-slate-500">Email</dt>
              <dd className="font-mono text-slate-800">{user.email}</dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-slate-500">Peran</dt>
              <dd className="font-medium text-slate-900">{ROLE_LABELS[user.role]}</dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-slate-500">Kode Anggota</dt>
              <dd className="font-mono text-slate-800">
                {dues?.linkedMember?.memberCode ?? 'Belum tertaut oleh Sekretaris/Admin'}
              </dd>
            </div>
          </dl>
        </div>
      )}

      {(section === 'summary' || section === 'dues') && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Tagihan Iuran Pribadi</h2>
          </div>
          {!dues?.linkedMember ? (
            <p className="p-6 text-sm text-slate-600">
              Akun Anda belum ditautkan ke profil anggota. Hubungi Sekretaris atau Admin untuk menautkan kode anggota Anda.
            </p>
          ) : dues.invoices.length === 0 ? (
            <p className="p-6 text-sm text-slate-600">Belum ada tagihan iuran untuk akun Anda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Periode</th>
                    <th className="px-4 py-3 text-right">Tagihan</th>
                    <th className="px-4 py-3 text-right">Terbayar</th>
                    <th className="px-4 py-3 text-right">Sisa</th>
                    <th className="px-6 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dues.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="px-6 py-3">
                        <p className="font-medium text-slate-900">{inv.periodName}</p>
                        <p className="text-xs text-slate-500">Jatuh tempo {formatDateId(inv.dueDate)}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatRupiah(inv.amountSnapshot)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">{formatRupiah(inv.paidAmount)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">{formatRupiah(inv.remainingAmount)}</td>
                      <td className="px-6 py-3"><InvoiceStatusLabel status={inv.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {(section === 'summary' || section === 'payments') && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Riwayat Pembayaran Iuran</h2>
          </div>
          {(dues?.payments ?? []).length === 0 ? (
            <p className="p-6 text-sm text-slate-600">Belum ada riwayat pembayaran.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-sm">
              {(dues?.payments ?? []).map((p) => (
                <div key={p.id} className="px-6 py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-medium text-slate-900">{p.periodName}</p>
                    <p className="text-xs text-slate-500 font-mono">
                      {p.txCode} · {formatDateId(p.txDate)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono tabular-nums font-medium text-slate-900">
                      {formatRupiah(p.allocatedAmount)}
                    </p>
                    <TxStatusLabel status={p.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(section === 'summary' || section === 'reports') && (
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Laporan Organisasi Terpublikasi</h2>
          {publications.length === 0 ? (
            <p className="p-6 bg-white border border-slate-200 rounded-lg text-sm text-slate-600">
              Belum ada laporan yang dipublikasikan oleh pengurus.
            </p>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {publications.map((pub) => (
                <div key={pub.id} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                  <div>
                    <p className="text-xs font-mono text-slate-500">{pub.pubCode}</p>
                    <h3 className="mt-1 text-base font-semibold text-slate-900">{pub.title}</h3>
                    <p className="text-xs text-slate-500">
                      {formatDateId(pub.periodStart)} — {formatDateId(pub.periodEnd)}
                    </p>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm pt-3 border-t border-slate-100">
                    <div>
                      <dt className="text-xs text-slate-500">Total Saldo</dt>
                      <dd className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatRupiah(pub.summaryJson.totalBalance)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Arus Kas Bersih</dt>
                      <dd className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatRupiah(pub.summaryJson.netCashFlow)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Pemasukan</dt>
                      <dd className="font-mono tabular-nums text-emerald-700">
                        {formatRupiah(pub.summaryJson.totalIncome)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Pengeluaran</dt>
                      <dd className="font-mono tabular-nums text-rose-700">
                        {formatRupiah(pub.summaryJson.totalExpense)}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
