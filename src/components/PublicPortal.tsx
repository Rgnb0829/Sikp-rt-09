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
import { ArrowRight, CheckCircle2, FileText, Lock, ShieldCheck, Users } from 'lucide-react';
import { publicGet } from '../lib/api.ts';
import { formatRupiah, toMinorUnits } from '../lib/ledger.ts';
import { formatDateId } from './StatusText.tsx';
import type { PublicationDTO } from '../types/sikp.ts';

interface PublicOverviewResponse {
  organizationName: string;
  rtRwLabel: string;
  publications: PublicationDTO[];
}

export function PublicPortal({
  onSignIn,
  signingIn,
  authError,
}: {
  onSignIn: () => void;
  signingIn: boolean;
  authError: string | null;
}) {
  const [data, setData] = useState<PublicOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedPubId, setSelectedPubId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    publicGet<PublicOverviewResponse>('/public/overview')
      .then((res) => {
        if (!active) return;
        setData(res);
        if (res.publications.length > 0) {
          setSelectedPubId(res.publications[0].id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Gagal memuat informasi publik.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedPub =
    data?.publications.find((p) => p.id === selectedPubId) ?? data?.publications[0] ?? null;

  const sourceChartData = selectedPub
    ? [
        {
          name: 'Iuran Anggota',
          nominal: Number(toMinorUnits(selectedPub.summaryJson.incomeBySource['INC-001'])) / 100,
        },
        {
          name: 'Kontribusi Pabrik',
          nominal: Number(toMinorUnits(selectedPub.summaryJson.incomeBySource['INC-002'])) / 100,
        },
        {
          name: 'Penjualan Rosok',
          nominal: Number(toMinorUnits(selectedPub.summaryJson.incomeBySource['INC-003'])) / 100,
        },
      ]
    : [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#beranda"
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            SIKP Kas Pemuda
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#transparansi"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Transparansi
            </a>
            <a
              href="#sumber-dana"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Sumber Dana
            </a>
            <a
              href="#tata-kelola"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Tata Kelola
            </a>
            <a
              href="#alur-kerja"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Alur Kerja
            </a>
          </nav>

          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {signingIn ? 'Memproses...' : 'Masuk Akun'}
          </button>
        </div>
      </header>

      <main id="beranda" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-14 lg:pt-16 lg:pb-16">
          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-xs font-medium text-teal-800 tracking-wide flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>{data?.organizationName ?? 'Sistem Informasi Kas Pemuda'}</span>
                {data?.rtRwLabel && !data.rtRwLabel.startsWith('Belum dikonfigurasi') && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-slate-600">{data.rtRwLabel}</span>
                  </>
                )}
              </p>
              <h1 className="mt-4 text-3xl sm:text-4xl lg:text-[2.45rem] font-bold tracking-tight text-slate-900 leading-[1.18] text-balance">
                Setiap rupiah tercatat jelas, disetujui berjenjang, dan mudah diaudit.
              </h1>
              <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-2xl">
                Ruang kerja keuangan bersama untuk pengurus dan anggota organisasi pemuda.
                Mengelola iuran anggota, kontribusi pabrik sekitar RT, hasil penjualan rosok,
                pengeluaran, dan transfer antarakun dalam satu buku kas terverifikasi.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {signingIn ? 'Menghubungkan...' : 'Masuk dengan Akun Google'}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <a
                  href="#transparansi"
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors"
                >
                  Lihat laporan publik
                </a>
              </div>

              {authError && (
                <p
                  role="alert"
                  className="mt-4 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-3.5 py-2.5 max-w-xl"
                >
                  {authError}
                </p>
              )}
            </div>

            {/* Right Focal Card: Latest Published Balance Snapshot or Governance Card */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 sm:p-7 flex flex-col justify-between">
              {selectedPub ? (
                <div>
                  <p className="text-xs text-slate-500">
                    Laporan Terpublikasi
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="font-mono">{selectedPub.pubCode}</span>
                  </p>
                  <h2 className="mt-1.5 text-lg font-semibold text-slate-900">
                    {selectedPub.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Periode {formatDateId(selectedPub.periodStart)} — {formatDateId(selectedPub.periodEnd)}
                  </p>

                  <div className="mt-6 pt-5 border-t border-slate-200">
                    <p className="text-xs text-slate-500">Total Saldo Kas & Bank</p>
                    <p className="mt-1 text-3xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
                      {formatRupiah(selectedPub.summaryJson.totalBalance)}
                    </p>
                  </div>

                  <dl className="mt-5 grid grid-cols-2 gap-4 pt-5 border-t border-slate-100">
                    <div>
                      <dt className="text-xs text-slate-500">Kas Tunai</dt>
                      <dd className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-slate-900">
                        {formatRupiah(selectedPub.summaryJson.cashBalance)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Rekening Bank</dt>
                      <dd className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-slate-900">
                        {formatRupiah(selectedPub.summaryJson.bankBalance)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Pemasukan</dt>
                      <dd className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-emerald-700">
                        +{formatRupiah(selectedPub.summaryJson.totalIncome)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Pengeluaran</dt>
                      <dd className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-rose-700">
                        -{formatRupiah(selectedPub.summaryJson.totalExpense)}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : (
                <div>
                  <p className="text-xs font-medium text-slate-500">Prinsip Pengelolaan Kas</p>
                  <h2 className="mt-1.5 text-lg font-semibold text-slate-900">
                    Siap digunakan untuk operasional kas RT
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Masuk sebagai pengurus untuk mengatur kebijakan iuran, akun kas/rekening, dan
                    mulai mencatat transaksi organisasi secara terverifikasi.
                  </p>
                  <ul className="mt-6 space-y-3 text-sm text-slate-700 pt-5 border-t border-slate-100">
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>Transaksi baru berstatus menunggu sampai disetujui Ketua.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>Transfer antarakun tidak menggandakan pemasukan atau pengeluaran.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>Nomor rekening bank penuh dan rincian internal dilindungi hak akses.</span>
                    </li>
                  </ul>
                </div>
              )}

              <p className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500">
                Hanya menampilkan agregat laporan yang telah disetujui untuk publikasi.
              </p>
            </div>
          </div>
        </section>

        {/* Published Transparency Section */}
        <section id="transparansi" className="bg-white border-y border-slate-200 py-14">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Laporan Transparansi Publik</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Ringkasan keuangan periode yang secara resmi dipublikasikan pengurus bagi anggota dan warga.
                </p>
              </div>
              {data && data.publications.length > 1 && (
                <select
                  aria-label="Pilih periode laporan publik"
                  value={selectedPub?.id ?? ''}
                  onChange={(e) => setSelectedPubId(Number(e.target.value))}
                  className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-800"
                >
                  {data.publications.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {loading ? (
              <div className="mt-6 grid sm:grid-cols-3 gap-4 animate-pulse">
                <div className="h-28 bg-slate-100 rounded-lg" />
                <div className="h-28 bg-slate-100 rounded-lg" />
                <div className="h-28 bg-slate-100 rounded-lg" />
              </div>
            ) : loadError ? (
              <p className="mt-6 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-md p-4">
                {loadError}
              </p>
            ) : selectedPub ? (
              <div className="mt-8 grid lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-7">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Pemasukan Berdasarkan Sumber (Periode Terpilih)
                  </h3>
                  <div className="mt-4 h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={sourceChartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: '#475569', fontSize: 12 }} axisLine={{ stroke: '#cbd5e1' }} tickLine={false} />
                        <YAxis
                          tick={{ fill: '#475569', fontSize: 12 }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => `${Math.round(Number(v) / 1000)}rb`}
                        />
                        <Tooltip
                          formatter={(value) => [formatRupiah(Number(value)), 'Nominal']}
                          contentStyle={{
                            borderRadius: '6px',
                            border: '1px solid #e2e8f0',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="nominal" fill="#0f766e" radius={[4, 4, 0, 0]} maxBarSize={56} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Rincian Arus Kas & Iuran
                  </h3>
                  <div className="mt-4 divide-y divide-slate-200 border-y border-slate-200 text-sm">
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-slate-600">Arus Kas Bersih</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatRupiah(selectedPub.summaryJson.netCashFlow)}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-slate-600">Transfer Internal (dikecualikan)</span>
                      <span className="font-mono tabular-nums text-slate-700">
                        {formatRupiah(selectedPub.summaryJson.totalTransfers)}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-slate-600">Tagihan Iuran Lunas</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {selectedPub.summaryJson.duesSummary.paidCount} / {selectedPub.summaryJson.duesSummary.totalInvoices}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-slate-600">Iuran Terkumpul</span>
                      <span className="font-mono tabular-nums text-emerald-700 font-medium">
                        {formatRupiah(selectedPub.summaryJson.duesSummary.totalCollected)}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between">
                      <span className="text-slate-600">Dipublikasikan oleh</span>
                      <span className="text-slate-800">{selectedPub.publishedByName}</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-6 py-10 text-center border border-dashed border-slate-300 rounded-lg bg-slate-50">
                <FileText className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-slate-900">
                  Belum ada laporan yang dipublikasikan
                </p>
                <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
                  Setelah transaksi disetujui dan laporan periode diterbitkan oleh Ketua/Admin,
                  ringkasan transparansi akan tampil otomatis di halaman ini.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Three Income Sources */}
        <section id="sumber-dana" className="max-w-6xl mx-auto px-4 sm:px-6 py-14">
          <h2 className="text-xl font-bold text-slate-900">Tiga Sumber Pemasukan Utama</h2>
          <p className="mt-1 text-sm text-slate-600">
            Seluruh pemasukan dikelompokkan secara konsisten agar mudah ditelusuri pada laporan pertanggungjawaban.
          </p>
          <div className="mt-8 grid md:grid-cols-3 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-6">
              <p className="text-xs font-mono text-slate-500">INC-001 · Periodik</p>
              <h3 className="mt-2 text-base font-semibold text-slate-900">Iuran Anggota</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Nominal ditetapkan per periode dengan snapshot tagihan. Mendukung pembayaran penuh
                atau parsial sesuai kebijakan organisasi.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-6">
              <p className="text-xs font-mono text-slate-500">INC-002 · Variabel</p>
              <h3 className="mt-2 text-base font-semibold text-slate-900">Kontribusi Pabrik</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Pencatatan bantuan atau kontribusi tidak tetap dari pabrik sekitar RT lengkap
                dengan identitas kontributor.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-6">
              <p className="text-xs font-mono text-slate-500">INC-003 · Total Penjualan</p>
              <h3 className="mt-2 text-base font-semibold text-slate-900">Penjualan Rosok</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Mencatat total uang hasil penjualan botol bekas/rosok secara ringkas tanpa modul
                stok, berat, atau harga per kilogram.
              </p>
            </div>
          </div>
        </section>

        {/* Governance & Workflow */}
        <section id="tata-kelola" className="bg-white border-t border-slate-200 py-14">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 grid lg:grid-cols-2 gap-12">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Pemisahan Hak Akses</h2>
              <p className="mt-1 text-sm text-slate-600">
                Setiap tindakan dilindungi pemeriksaan peran di server, bukan sekadar menyembunyikan tombol.
              </p>
              <dl className="mt-6 divide-y divide-slate-200 border-y border-slate-200 text-sm">
                <div className="py-3 grid grid-cols-3 gap-4">
                  <dt className="font-semibold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                    Admin
                  </dt>
                  <dd className="col-span-2 text-slate-600">Pengaturan sistem, akun pengguna, peran, dan data master.</dd>
                </div>
                <div className="py-3 grid grid-cols-3 gap-4">
                  <dt className="font-semibold text-slate-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                    Ketua
                  </dt>
                  <dd className="col-span-2 text-slate-600">Meninjau, menyetujui, atau menolak transaksi serta memublikasikan laporan.</dd>
                </div>
                <div className="py-3 grid grid-cols-3 gap-4">
                  <dt className="font-semibold text-slate-900 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                    Bendahara
                  </dt>
                  <dd className="col-span-2 text-slate-600">Mengelola akun kas, tagihan iuran, transaksi, transfer, dan rekonsiliasi.</dd>
                </div>
                <div className="py-3 grid grid-cols-3 gap-4">
                  <dt className="font-semibold text-slate-900 flex items-center gap-2">
                    <Users className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                    Sekretaris & Anggota
                  </dt>
                  <dd className="col-span-2 text-slate-600">Sekretaris mengelola data anggota; anggota memantau iuran pribadi dan laporan terpublikasi.</dd>
                </div>
              </dl>
            </div>

            <div id="alur-kerja">
              <h2 className="text-xl font-bold text-slate-900">Alur Persetujuan & Koreksi</h2>
              <p className="mt-1 text-sm text-slate-600">
                Menjamin akurasi saldo kas dan histori audit yang tidak dapat diubah diam-diam.
              </p>
              <ol className="mt-6 space-y-4 text-sm text-slate-700">
                <li className="pb-4 border-b border-slate-200">
                  <p className="font-semibold text-slate-900">01. Pencatatan berstatus Menunggu</p>
                  <p className="mt-1 text-slate-600">
                    Input oleh Bendahara belum memengaruhi saldo akun maupun melunasi tagihan iuran.
                  </p>
                </li>
                <li className="pb-4 border-b border-slate-200">
                  <p className="font-semibold text-slate-900">02. Pemeriksaan oleh Ketua</p>
                  <p className="mt-1 text-slate-600">
                    Pembuat transaksi dilarang menyetujui transaksinya sendiri. Penolakan wajib disertai alasan.
                  </p>
                </li>
                <li className="pb-4 border-b border-slate-200">
                  <p className="font-semibold text-slate-900">03. Saldo & status dihitung atomik</p>
                  <p className="mt-1 text-slate-600">
                    Transaksi yang disetujui langsung memperbarui posisi saldo dan status tagihan dalam satu transaksi database.
                  </p>
                </li>
                <li>
                  <p className="font-semibold text-slate-900">04. Koreksi melalui reversal</p>
                  <p className="mt-1 text-slate-600">
                    Transaksi yang telah disetujui tidak boleh dihapus. Kesalahan dikoreksi lewat transaksi reversal yang tertaut.
                  </p>
                </li>
              </ol>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-slate-50 border-t border-slate-200 py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Sistem Informasi Kas Pemuda (SIKP)</span>
          <span>Transparansi, Akuntabilitas, dan Jejak Audit Keuangan RT</span>
        </div>
      </footer>
    </div>
  );
}
