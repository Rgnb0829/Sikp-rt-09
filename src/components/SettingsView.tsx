import { useEffect, useState, type FormEvent } from 'react';
import { apiGet, apiPatch, apiPost, apiPut } from '../lib/api.ts';
import { formatRupiah } from '../lib/ledger.ts';
import { formatDateTimeId } from './StatusText.tsx';
import {
  ROLE_LABELS,
  type AppUser,
  type AuditLogDTO,
  type CashAccountDTO,
  type CategoryDTO,
  type ContributorDTO,
  type OrgSettingsDTO,
  type UserRole,
} from '../types/sikp.ts';

type SubTab = 'policy' | 'accounts' | 'categories' | 'contributors' | 'users' | 'audit';

export function SettingsView({ user }: { user: AppUser }) {
  const isAdmin = user.role === 'ADMIN';
  const canEditMaster = user.role === 'ADMIN' || user.role === 'TREASURER';
  const canViewAudit = ['ADMIN', 'CHAIR', 'TREASURER'].includes(user.role);

  const [subTab, setSubTab] = useState<SubTab>('policy');
  const [settings, setSettings] = useState<OrgSettingsDTO | null>(null);
  const [accounts, setAccounts] = useState<CashAccountDTO[]>([]);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [contributors, setContributors] = useState<ContributorDTO[]>([]);
  const [users, setUsers] = useState<Array<{ id: number; email: string; fullName: string; role: UserRole; isActive: boolean }>>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDTO[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Forms
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<'CASH' | 'BANK'>('CASH');
  const [bankName, setBankName] = useState('');
  const [accNumber, setAccNumber] = useState('');
  const [accHolder, setAccHolder] = useState('');

  const [catName, setCatName] = useState('');
  const [catKind, setCatKind] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');

  const [conName, setConName] = useState('');
  const [conContact, setConContact] = useState('');
  const [conPhone, setConPhone] = useState('');

  const loadAll = async () => {
    setError(null);
    try {
      const [sRes, aRes, cRes, coRes] = await Promise.all([
        apiGet<OrgSettingsDTO>('/settings'),
        apiGet<CashAccountDTO[]>('/cash-accounts'),
        apiGet<CategoryDTO[]>('/categories'),
        apiGet<ContributorDTO[]>('/contributors'),
      ]);
      setSettings(sRes);
      setAccounts(aRes);
      setCategories(cRes);
      setContributors(coRes);

      if (isAdmin) {
        const uRes = await apiGet<Array<{ id: number; email: string; fullName: string; role: UserRole; isActive: boolean }>>('/users');
        setUsers(uRes);
      }
      if (canViewAudit) {
        const lRes = await apiGet<AuditLogDTO[]>('/audit-logs?limit=100');
        setAuditLogs(lRes);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengaturan.');
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setError(null);
    setNotice(null);
    try {
      const updated = await apiPut<OrgSettingsDTO>('/settings', settings);
      setSettings(updated);
      setNotice('Kebijakan organisasi berhasil disimpan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    }
  };

  const handleAddAccount = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiPost('/cash-accounts', {
        name: accName,
        type: accType,
        bankName: accType === 'BANK' ? bankName : null,
        accountNumber: accType === 'BANK' ? accNumber : null,
        accountHolder: accType === 'BANK' ? accHolder : null,
      });
      setAccName('');
      setBankName('');
      setAccNumber('');
      setAccHolder('');
      setNotice('Akun kas berhasil ditambahkan. Catat saldo awal melalui menu Transfer & Saldo Awal.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah akun kas.');
    }
  };

  const handleAddCategory = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiPost('/categories', { name: catName, kind: catKind });
      setCatName('');
      setNotice('Kategori baru berhasil ditambahkan.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah kategori.');
    }
  };

  const handleAddContributor = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiPost('/contributors', {
        name: conName,
        contactPerson: conContact || null,
        phone: conPhone || null,
      });
      setConName('');
      setConContact('');
      setConPhone('');
      setNotice('Kontributor/pabrik berhasil ditambahkan.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah kontributor.');
    }
  };

  const handleUpdateUserRole = async (id: number, role: UserRole) => {
    setError(null);
    try {
      await apiPatch(`/users/${id}`, { role });
      setNotice('Peran pengguna berhasil diperbarui.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah peran pengguna.');
    }
  };

  const tabs: Array<{ id: SubTab; label: string; show: boolean }> = [
    { id: 'policy', label: 'Kebijakan', show: true },
    { id: 'accounts', label: 'Akun Kas & Bank', show: true },
    { id: 'categories', label: 'Kategori', show: true },
    { id: 'contributors', label: 'Kontributor', show: true },
    { id: 'users', label: 'Pengguna & Peran', show: isAdmin },
    { id: 'audit', label: 'Audit Log', show: canViewAudit },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Pengaturan & Tata Kelola</h1>
        <p className="mt-1 text-sm text-slate-600">
          Konfigurasi keputusan organisasi, akun penyimpanan uang, data master, peran pengguna, dan jejak audit.
        </p>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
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

      {subTab === 'policy' && settings && (
        <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-lg p-6 space-y-5 max-w-2xl">
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Nama Organisasi</span>
              <input
                disabled={!isAdmin}
                value={settings.organizationName}
                onChange={(e) => setSettings({ ...settings, organizationName: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm disabled:bg-slate-50"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Lingkungan / RT-RW</span>
              <input
                disabled={!isAdmin}
                value={settings.rtRwLabel}
                onChange={(e) => setSettings({ ...settings, rtRwLabel: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm disabled:bg-slate-50"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Usulan Nominal Iuran Default (IDR)</span>
              <input
                disabled={!isAdmin}
                value={settings.defaultDuesAmount}
                onChange={(e) => setSettings({ ...settings, defaultDuesAmount: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono disabled:bg-slate-50"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Batas Catatan Persetujuan (IDR)</span>
              <input
                disabled={!isAdmin}
                value={settings.approvalNoteThreshold}
                onChange={(e) => setSettings({ ...settings, approvalNoteThreshold: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono disabled:bg-slate-50"
              />
            </label>
          </div>
          <div className="space-y-3 pt-2 border-t border-slate-100 text-sm">
            <label className="flex items-center gap-2.5">
              <input
                disabled={!isAdmin}
                type="checkbox"
                checked={settings.allowPartialDues}
                onChange={(e) => setSettings({ ...settings, allowPartialDues: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
              <span className="text-slate-700">Izinkan pembayaran iuran secara parsial</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input
                disabled={!isAdmin}
                type="checkbox"
                checked={settings.requireAttachmentForExpense}
                onChange={(e) =>
                  setSettings({ ...settings, requireAttachmentForExpense: e.target.checked })
                }
                className="w-4 h-4 accent-teal-700"
              />
              <span className="text-slate-700">Wajibkan bukti transaksi untuk pengeluaran</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input
                disabled={!isAdmin}
                type="checkbox"
                checked={settings.allowNegativeBalance}
                onChange={(e) => setSettings({ ...settings, allowNegativeBalance: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
              <span className="text-slate-700">Izinkan saldo akun menjadi negatif</span>
            </label>
          </div>
          {isAdmin && (
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer"
            >
              Simpan Kebijakan
            </button>
          )}
        </form>
      )}

      {subTab === 'accounts' && (
        <div className="space-y-6">
          {canEditMaster && (
            <form onSubmit={handleAddAccount} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">Tambah Akun Kas / Rekening</h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">Nama Akun</span>
                  <input
                    required
                    value={accName}
                    onChange={(e) => setAccName(e.target.value)}
                    placeholder="Kas Tunai / Bank Mandiri"
                    className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">Jenis</span>
                  <select
                    value={accType}
                    onChange={(e) => setAccType(e.target.value as 'CASH' | 'BANK')}
                    className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                  >
                    <option value="CASH">Kas Tunai</option>
                    <option value="BANK">Rekening Bank</option>
                  </select>
                </label>
                {accType === 'BANK' && (
                  <>
                    <label className="block text-sm">
                      <span className="font-medium text-slate-700">Nama Bank</span>
                      <input
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="BRI / BCA / Mandiri"
                        className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-slate-700">Nomor Rekening</span>
                      <input
                        value={accNumber}
                        onChange={(e) => setAccNumber(e.target.value)}
                        placeholder="Dimasking untuk non-pengurus"
                        className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
                      />
                    </label>
                  </>
                )}
              </div>
              {accType === 'BANK' && (
                <label className="block text-sm max-w-xs">
                  <span className="font-medium text-slate-700">Atas Nama</span>
                  <input
                    value={accHolder}
                    onChange={(e) => setAccHolder(e.target.value)}
                    placeholder="Nama pemilik rekening"
                    className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </label>
              )}
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer"
              >
                Tambah Akun
              </button>
            </form>
          )}
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
            {accounts.map((a) => (
              <div key={a.id} className="px-6 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{a.name}</p>
                  <p className="text-xs text-slate-500 font-mono">
                    {a.type === 'CASH'
                      ? 'Kas Tunai'
                      : `${a.bankName ?? 'Bank'} · ${a.accountNumber ?? '—'} · ${a.accountHolder ?? '—'}`}
                  </p>
                </div>
                <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                  {formatRupiah(a.balance)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'categories' && (
        <div className="space-y-6">
          {canEditMaster && (
            <form onSubmit={handleAddCategory} className="bg-white border border-slate-200 rounded-lg p-6 flex flex-wrap items-end gap-3">
              <label className="block text-sm flex-1 min-w-[200px]">
                <span className="font-medium text-slate-700">Nama Kategori</span>
                <input
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Misal: Olahraga / Santunan"
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Jenis</span>
                <select
                  value={catKind}
                  onChange={(e) => setCatKind(e.target.value as 'EXPENSE' | 'INCOME')}
                  className="mt-1 px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                >
                  <option value="EXPENSE">Pengeluaran</option>
                  <option value="INCOME">Pemasukan</option>
                </select>
              </label>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer"
              >
                Tambah Kategori
              </button>
            </form>
          )}
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-sm">
            {categories.map((c) => (
              <div key={c.id} className="px-6 py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-slate-900">{c.name}</p>
                  {c.sourceCode && <p className="text-xs font-mono text-slate-500">{c.sourceCode}</p>}
                </div>
                <span className="text-xs text-slate-600">
                  {c.kind === 'INCOME' ? 'Pemasukan' : 'Pengeluaran'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'contributors' && (
        <div className="space-y-6">
          {canEditMaster && (
            <form onSubmit={handleAddContributor} className="bg-white border border-slate-200 rounded-lg p-6 grid sm:grid-cols-4 gap-3 items-end">
              <label className="block text-sm sm:col-span-2">
                <span className="font-medium text-slate-700">Nama Pabrik / Kontributor</span>
                <input
                  required
                  value={conName}
                  onChange={(e) => setConName(e.target.value)}
                  placeholder="Nama perusahaan atau donatur"
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Narahubung</span>
                <input
                  value={conContact}
                  onChange={(e) => setConContact(e.target.value)}
                  placeholder="Opsional"
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Telepon</span>
                <input
                  value={conPhone}
                  onChange={(e) => setConPhone(e.target.value)}
                  placeholder="Opsional"
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </label>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer sm:col-span-1"
              >
                Tambah Kontributor
              </button>
            </form>
          )}
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-sm">
            {contributors.length === 0 ? (
              <p className="p-6 text-slate-500">Belum ada data kontributor/pabrik.</p>
            ) : (
              contributors.map((c) => (
                <div key={c.id} className="px-6 py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-medium text-slate-900">{c.name}</p>
                    <p className="text-xs text-slate-500">
                      {c.contactPerson || '—'} · {c.phone || '—'}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'users' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-6 py-3">Nama & Email</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Peran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-6 py-3">
                      <p className="font-medium text-slate-900">{u.fullName}</p>
                      <p className="text-xs text-slate-500 font-mono">{u.email}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {u.isActive ? 'Aktif' : 'Nonaktif'}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <select
                        aria-label={`Peran untuk ${u.email}`}
                        value={u.role}
                        onChange={(e) => handleUpdateUserRole(u.id, e.target.value as UserRole)}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'audit' && canViewAudit && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="divide-y divide-slate-100 text-sm">
            {auditLogs.length === 0 ? (
              <p className="p-6 text-slate-500">Belum ada aktivitas tercatat.</p>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-slate-900">{log.summary}</p>
                    <p className="text-xs text-slate-500">
                      {log.actorName} ({log.actorRole ?? 'SISTEM'}) · <span className="font-mono">{log.action}</span>
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 font-mono whitespace-nowrap">
                    {formatDateTimeId(log.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
