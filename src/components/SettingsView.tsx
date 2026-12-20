import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../lib/api.ts';
import { formatRupiah, type AdminResetScope } from '../lib/ledger.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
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

type SubTab =
  | 'policy'
  | 'accounts'
  | 'categories'
  | 'contributors'
  | 'users'
  | 'audit'
  | 'reset';

interface ManagedUserRow {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
}

const RESET_CARDS: Array<{
  scope: AdminResetScope;
  title: string;
  description: string;
  actionLabel: string;
}> = [
  {
    scope: 'transactions',
    title: 'Reset Semua Transaksi ke 0',
    description:
      'Menghapus seluruh transaksi (masuk, keluar, transfer, saldo awal, reversal), lampiran bukti, histori status, dan alokasi pembayaran iuran. Semua tagihan iuran kembali ke status Belum Bayar (Rp 0) dan saldo semua akun menjadi Rp 0.',
    actionLabel: 'Reset Transaksi',
  },
  {
    scope: 'dues',
    title: 'Reset Periode & Tagihan Iuran',
    description:
      'Menghapus seluruh periode iuran, snapshot tagihan anggota, dan tautan alokasi pembayaran iuran. Gunakan Reset Transaksi jika ingin menghapus uang masuk iuran di buku kas.',
    actionLabel: 'Reset Iuran',
  },
  {
    scope: 'reconciliations',
    title: 'Reset Riwayat Rekonsiliasi',
    description: 'Menghapus semua catatan pemeriksaan fisik saldo kas dan bank menjadi 0.',
    actionLabel: 'Reset Rekonsiliasi',
  },
  {
    scope: 'publications',
    title: 'Reset Arsip Publikasi Laporan',
    description:
      'Menghapus seluruh laporan transparansi yang dipublikasikan di portal publik dan anggota.',
    actionLabel: 'Reset Publikasi',
  },
  {
    scope: 'audit_logs',
    title: 'Kosongkan Audit Log',
    description: 'Menghapus seluruh catatan jejak aktivitas sistem sehingga jumlah log menjadi 0.',
    actionLabel: 'Hapus Semua Log',
  },
  {
    scope: 'all_financial',
    title: 'Reset Semua Data Keuangan',
    description:
      'Menghapus seluruh transaksi, lampiran, iuran, rekonsiliasi, dan laporan publikasi. Saldo kembali Rp 0 sambil tetap mempertahankan daftar pengguna, anggota, akun kas, kategori, dan pengaturan.',
    actionLabel: 'Reset Keuangan',
  },
  {
    scope: 'full_reset',
    title: 'Reset Total Aplikasi ke 0',
    description:
      'Menghapus seluruh transaksi, iuran, rekonsiliasi, publikasi, anggota, kontributor, akun kas, audit log, serta semua akun pengguna lain selain akun Admin Anda saat ini. Kategori dasar akan disiapkan ulang secara otomatis.',
    actionLabel: 'Reset Total ke 0',
  },
];

export function SettingsView({ user }: { user: AppUser }) {
  const isAdmin = user.role === 'ADMIN';
  const canEditMaster = user.role === 'ADMIN' || user.role === 'TREASURER';
  const canViewAudit = ['ADMIN', 'CHAIR', 'TREASURER'].includes(user.role);

  const [subTab, setSubTab] = useState<SubTab>('policy');
  const [settings, setSettings] = useState<OrgSettingsDTO | null>(null);
  const [accounts, setAccounts] = useState<CashAccountDTO[]>([]);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [contributors, setContributors] = useState<ContributorDTO[]>([]);
  const [users, setUsers] = useState<ManagedUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDTO[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Add forms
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

  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('MEMBER');

  // Edit modals
  const [editingUser, setEditingUser] = useState<ManagedUserRow | null>(null);
  const [editingAccount, setEditingAccount] = useState<CashAccountDTO | null>(null);
  const [editingCategory, setEditingCategory] = useState<CategoryDTO | null>(null);
  const [editingContributor, setEditingContributor] = useState<ContributorDTO | null>(null);

  // Confirmation modal state
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    requireText?: string;
    checkboxLabel?: string;
    defaultCheckboxChecked?: boolean;
    onConfirm: (opts: { checked: boolean; typedText: string }) => Promise<void>;
  } | null>(null);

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
        const uRes = await apiGet<ManagedUserRow[]>('/users');
        setUsers(uRes);
      }
      if (canViewAudit) {
        const lRes = await apiGet<AuditLogDTO[]>('/audit-logs?limit=200');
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

  const handleSaveEditAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setBusy(true);
    setError(null);
    try {
      await apiPatch(`/admin/cash-accounts/${editingAccount.id}`, {
        name: editingAccount.name,
        type: editingAccount.type,
        bankName: editingAccount.type === 'BANK' ? editingAccount.bankName : null,
        accountNumber: editingAccount.type === 'BANK' ? editingAccount.accountNumber : null,
        accountHolder: editingAccount.type === 'BANK' ? editingAccount.accountHolder : null,
        isActive: editingAccount.isActive,
      });
      setEditingAccount(null);
      setNotice('Akun kas berhasil diperbarui.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah akun kas.');
    } finally {
      setBusy(false);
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

  const handleSaveEditCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCategory) return;
    setBusy(true);
    setError(null);
    try {
      await apiPatch(`/admin/categories/${editingCategory.id}`, {
        name: editingCategory.name,
        kind: editingCategory.kind,
        isActive: editingCategory.isActive,
      });
      setEditingCategory(null);
      setNotice('Kategori berhasil diperbarui.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah kategori.');
    } finally {
      setBusy(false);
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

  const handleSaveEditContributor = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingContributor) return;
    setBusy(true);
    setError(null);
    try {
      await apiPatch(`/admin/contributors/${editingContributor.id}`, {
        name: editingContributor.name,
        contactPerson: editingContributor.contactPerson || null,
        phone: editingContributor.phone || null,
        address: editingContributor.address || null,
        notes: editingContributor.notes || null,
        isActive: editingContributor.isActive,
      });
      setEditingContributor(null);
      setNotice('Kontributor berhasil diperbarui.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah kontributor.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiPost('/admin/users', {
        fullName: newUserName,
        email: newUserEmail,
        role: newUserRole,
        isActive: true,
      });
      setNewUserName('');
      setNewUserEmail('');
      setNewUserRole('MEMBER');
      setNotice('Akun pengguna berhasil didaftarkan. Peran akan aktif otomatis saat email tersebut masuk.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah pengguna.');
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

  const handleSaveEditUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setBusy(true);
    setError(null);
    try {
      await apiPatch(`/users/${editingUser.id}`, {
        fullName: editingUser.fullName,
        email: editingUser.email,
        role: editingUser.role,
        isActive: editingUser.isActive,
      });
      setEditingUser(null);
      setNotice('Data akun pengguna berhasil diperbarui.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah pengguna.');
    } finally {
      setBusy(false);
    }
  };

  const runConfirmAction = async (opts: { checked: boolean; typedText: string }) => {
    if (!confirmState) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await confirmState.onConfirm(opts);
      setConfirmState(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operasi gagal dijalankan.');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: SubTab; label: string; show: boolean }> = [
    { id: 'policy', label: 'Kebijakan', show: true },
    { id: 'accounts', label: 'Akun Kas & Bank', show: true },
    { id: 'categories', label: 'Kategori', show: true },
    { id: 'contributors', label: 'Kontributor', show: true },
    { id: 'users', label: 'Pengguna & Peran', show: isAdmin },
    { id: 'audit', label: 'Audit Log', show: canViewAudit },
    { id: 'reset', label: 'Kontrol & Reset 0', show: isAdmin },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Pengaturan & Tata Kelola</h1>
        <p className="mt-1 text-sm text-slate-600">
          Konfigurasi keputusan organisasi, akun penyimpanan uang, data master, peran pengguna, jejak audit, dan kontrol reset Admin.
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
                  : t.id === 'reset'
                    ? 'text-rose-700 hover:text-rose-900'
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
            {accounts.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">Belum ada akun kas atau rekening bank.</p>
            ) : (
              accounts.map((a) => (
                <div key={a.id} className="px-6 py-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {a.name}{' '}
                      {!a.isActive && <span className="text-xs font-normal text-slate-500">(Nonaktif)</span>}
                    </p>
                    <p className="text-xs text-slate-500 font-mono truncate">
                      {a.type === 'CASH'
                        ? 'Kas Tunai'
                        : `${a.bankName ?? 'Bank'} · ${a.accountNumber ?? '—'} · ${a.accountHolder ?? '—'}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                      {formatRupiah(a.balance)}
                    </span>
                    {isAdmin && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Edit akun ${a.name}`}
                          onClick={() => setEditingAccount({ ...a })}
                          className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus akun ${a.name}`}
                          onClick={() =>
                            setConfirmState({
                              title: 'Hapus Akun Kas',
                              description: `Hapus akun "${a.name}" beserta riwayat rekonsiliasi terkait? Akun yang masih dipakai transaksi tidak dapat dihapus sebelum transaksinya dibersihkan.`,
                              confirmLabel: 'Hapus Akun',
                              onConfirm: async () => {
                                await apiDelete(`/admin/cash-accounts/${a.id}`);
                                setNotice(`Akun "${a.name}" berhasil dihapus.`);
                              },
                            })
                          }
                          className="p-1.5 text-rose-600 hover:text-rose-800 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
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
                  <p className="font-medium text-slate-900">
                    {c.name}{' '}
                    {!c.isActive && <span className="text-xs font-normal text-slate-500">(Nonaktif)</span>}
                  </p>
                  {c.sourceCode && <p className="text-xs font-mono text-slate-500">{c.sourceCode}</p>}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs text-slate-600">
                    {c.kind === 'INCOME' ? 'Pemasukan' : 'Pengeluaran'}
                  </span>
                  {isAdmin && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Edit kategori ${c.name}`}
                        onClick={() => setEditingCategory({ ...c })}
                        className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus kategori ${c.name}`}
                        onClick={() =>
                          setConfirmState({
                            title: 'Hapus Kategori',
                            description: `Hapus kategori "${c.name}"? Kategori yang masih digunakan transaksi tidak dapat dihapus.`,
                            confirmLabel: 'Hapus Kategori',
                            onConfirm: async () => {
                              await apiDelete(`/admin/categories/${c.id}`);
                              setNotice(`Kategori "${c.name}" berhasil dihapus.`);
                            },
                          })
                        }
                        className="p-1.5 text-rose-600 hover:text-rose-800 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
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
                    <p className="font-medium text-slate-900">
                      {c.name}{' '}
                      {!c.isActive && <span className="text-xs font-normal text-slate-500">(Nonaktif)</span>}
                    </p>
                    <p className="text-xs text-slate-500">
                      {c.contactPerson || '—'} · {c.phone || '—'}
                    </p>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit kontributor ${c.name}`}
                        onClick={() => setEditingContributor({ ...c })}
                        className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus kontributor ${c.name}`}
                        onClick={() =>
                          setConfirmState({
                            title: 'Hapus Kontributor',
                            description: `Hapus kontributor "${c.name}"? Tautan kontributor pada transaksi lama akan dilepas tanpa menghapus nominal transaksinya.`,
                            confirmLabel: 'Hapus Kontributor',
                            onConfirm: async () => {
                              await apiDelete(`/admin/contributors/${c.id}`);
                              setNotice(`Kontributor "${c.name}" berhasil dihapus.`);
                            },
                          })
                        }
                        className="p-1.5 text-rose-600 hover:text-rose-800 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'users' && isAdmin && (
        <div className="space-y-6">
          <form onSubmit={handleAddUser} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Tambah / Daftarkan Pengguna</h2>
              <p className="mt-1 text-xs text-slate-600">
                Akun yang didaftarkan di sini akan otomatis mendapatkan peran yang ditentukan saat pemilik email tersebut masuk.
              </p>
            </div>
            <div className="grid sm:grid-cols-4 gap-3 items-end">
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Nama Lengkap</span>
                <input
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Nama pengguna"
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Email Google</span>
                <input
                  required
                  type="email"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="nama@gmail.com"
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </label>
              <label className="block text-sm">
                <span className="font-medium text-slate-700">Peran</span>
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                >
                  {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer"
              >
                Tambah Pengguna
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Nama & Email</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Peran</th>
                    <th className="px-6 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => {
                    const isSelf = u.id === user.id;
                    return (
                      <tr key={u.id}>
                        <td className="px-6 py-3">
                          <p className="font-medium text-slate-900">
                            {u.fullName} {isSelf && <span className="text-xs text-slate-500">(Anda)</span>}
                          </p>
                          <p className="text-xs text-slate-500 font-mono">{u.email}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {u.isActive ? 'Aktif' : 'Nonaktif'}
                        </td>
                        <td className="px-4 py-3">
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
                        <td className="px-6 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Edit pengguna ${u.email}`}
                              onClick={() => setEditingUser({ ...u })}
                              className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isSelf}
                              aria-label={`Hapus pengguna ${u.email}`}
                              onClick={() =>
                                setConfirmState({
                                  title: 'Hapus Akun Pengguna',
                                  description: `Hapus akun "${u.fullName}" (${u.email})? Jika pengguna memiliki riwayat transaksi atau dokumen, centang opsi di bawah agar kepemilikan riwayat dialihkan ke akun Admin Anda.`,
                                  confirmLabel: 'Hapus Akun',
                                  checkboxLabel: 'Alihkan riwayat transaksi/dokumen milik pengguna ini ke akun Admin saya',
                                  defaultCheckboxChecked: true,
                                  onConfirm: async ({ checked }) => {
                                    await apiDelete(`/admin/users/${u.id}?reassign=${checked ? 'true' : 'false'}`);
                                    setNotice(`Akun "${u.email}" berhasil dihapus.`);
                                  },
                                })
                              }
                              className="p-1.5 text-rose-600 hover:text-rose-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'audit' && canViewAudit && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Jejak Aktivitas Sistem ({auditLogs.length})
            </h2>
            {isAdmin && auditLogs.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setConfirmState({
                    title: 'Kosongkan Semua Audit Log',
                    description:
                      'Seluruh entri audit log akan dihapus permanen menjadi 0. Tindakan ini tidak dapat dibatalkan.',
                    confirmLabel: 'Hapus Semua Log',
                    requireText: 'RESET',
                    onConfirm: async () => {
                      const res = await apiDelete<{ deletedCount: number }>('/admin/audit-logs');
                      setNotice(`${res.deletedCount} entri audit log berhasil dihapus.`);
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded-md hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Hapus Semua Log
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100 text-sm">
            {auditLogs.length === 0 ? (
              <p className="p-6 text-slate-500">Belum ada aktivitas tercatat (0 log).</p>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{log.summary}</p>
                    <p className="text-xs text-slate-500">
                      {log.actorName} ({log.actorRole ?? 'SISTEM'}) · <span className="font-mono">{log.action}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs text-slate-500 font-mono whitespace-nowrap">
                      {formatDateTimeId(log.createdAt)}
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        aria-label={`Hapus log #${log.id}`}
                        onClick={() =>
                          setConfirmState({
                            title: 'Hapus Entri Audit Log',
                            description: `Hapus catatan aktivitas "${log.summary}" secara permanen?`,
                            confirmLabel: 'Hapus Log',
                            onConfirm: async () => {
                              await apiDelete(`/admin/audit-logs/${log.id}`);
                              setNotice('Entri audit log berhasil dihapus.');
                            },
                          })
                        }
                        className="p-1.5 text-rose-600 hover:text-rose-800 cursor-pointer"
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

      {subTab === 'reset' && isAdmin && (
        <div className="space-y-4">
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800">
            Fitur khusus Admin untuk mengatur ulang data ke 0 secara permanen. Setiap tindakan reset memerlukan pengetikan kata <span className="font-mono font-bold">RESET</span> dan tidak dapat dibatalkan.
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {RESET_CARDS.map((card) => (
              <div
                key={card.scope}
                className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">{card.title}</h2>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{card.description}</p>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        title: card.title,
                        description: card.description,
                        confirmLabel: card.actionLabel,
                        requireText: 'RESET',
                        onConfirm: async ({ typedText }) => {
                          await apiPost('/admin/reset', {
                            scope: card.scope,
                            confirmationText: typedText,
                          });
                          setNotice(`${card.title} berhasil dijalankan.`);
                        },
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-700 bg-white border border-rose-300 rounded-md hover:bg-rose-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    {card.actionLabel}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditUser}
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Edit Akun Pengguna</h2>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Nama Lengkap</span>
              <input
                required
                value={editingUser.fullName}
                onChange={(e) => setEditingUser({ ...editingUser, fullName: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Email</span>
              <input
                required
                type="email"
                value={editingUser.email}
                onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Peran</span>
              <select
                value={editingUser.role}
                onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value as UserRole })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
              >
                {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editingUser.isActive}
                onChange={(e) => setEditingUser({ ...editingUser, isActive: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
              <span className="text-slate-700">Akun aktif</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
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

      {/* Edit Account Modal */}
      {editingAccount && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditAccount}
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Edit Akun Kas / Rekening</h2>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Nama Akun</span>
              <input
                required
                value={editingAccount.name}
                onChange={(e) => setEditingAccount({ ...editingAccount, name: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Jenis</span>
              <select
                value={editingAccount.type}
                onChange={(e) =>
                  setEditingAccount({ ...editingAccount, type: e.target.value as 'CASH' | 'BANK' })
                }
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
              >
                <option value="CASH">Kas Tunai</option>
                <option value="BANK">Rekening Bank</option>
              </select>
            </label>
            {editingAccount.type === 'BANK' && (
              <>
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">Nama Bank</span>
                  <input
                    value={editingAccount.bankName ?? ''}
                    onChange={(e) => setEditingAccount({ ...editingAccount, bankName: e.target.value })}
                    className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">Nomor Rekening</span>
                  <input
                    value={editingAccount.accountNumber ?? ''}
                    onChange={(e) =>
                      setEditingAccount({ ...editingAccount, accountNumber: e.target.value })
                    }
                    className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">Atas Nama</span>
                  <input
                    value={editingAccount.accountHolder ?? ''}
                    onChange={(e) =>
                      setEditingAccount({ ...editingAccount, accountHolder: e.target.value })
                    }
                    className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </label>
              </>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editingAccount.isActive}
                onChange={(e) => setEditingAccount({ ...editingAccount, isActive: e.target.checked })}
                className="w-4 h-4 accent-teal-700"
              />
              <span className="text-slate-700">Akun aktif</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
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

      {/* Edit Category Modal */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditCategory}
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Edit Kategori</h2>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Nama Kategori</span>
              <input
                required
                value={editingCategory.name}
                onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Jenis</span>
              <select
                value={editingCategory.kind}
                onChange={(e) =>
                  setEditingCategory({
                    ...editingCategory,
                    kind: e.target.value as 'INCOME' | 'EXPENSE',
                  })
                }
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
              >
                <option value="EXPENSE">Pengeluaran</option>
                <option value="INCOME">Pemasukan</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editingCategory.isActive}
                onChange={(e) =>
                  setEditingCategory({ ...editingCategory, isActive: e.target.checked })
                }
                className="w-4 h-4 accent-teal-700"
              />
              <span className="text-slate-700">Kategori aktif</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCategory(null)}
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

      {/* Edit Contributor Modal */}
      {editingContributor && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditContributor}
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Edit Kontributor</h2>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Nama</span>
              <input
                required
                value={editingContributor.name}
                onChange={(e) =>
                  setEditingContributor({ ...editingContributor, name: e.target.value })
                }
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Narahubung</span>
              <input
                value={editingContributor.contactPerson ?? ''}
                onChange={(e) =>
                  setEditingContributor({ ...editingContributor, contactPerson: e.target.value })
                }
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Telepon</span>
              <input
                value={editingContributor.phone ?? ''}
                onChange={(e) =>
                  setEditingContributor({ ...editingContributor, phone: e.target.value })
                }
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={editingContributor.isActive}
                onChange={(e) =>
                  setEditingContributor({ ...editingContributor, isActive: e.target.checked })
                }
                className="w-4 h-4 accent-teal-700"
              />
              <span className="text-slate-700">Kontributor aktif</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingContributor(null)}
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
        requireText={confirmState?.requireText}
        checkboxLabel={confirmState?.checkboxLabel}
        defaultCheckboxChecked={confirmState?.defaultCheckboxChecked}
        busy={busy}
        onConfirm={runConfirmAction}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
