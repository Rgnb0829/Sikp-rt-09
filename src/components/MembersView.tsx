import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { apiDelete, apiGet, apiPatch, apiPost } from '../lib/api.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { formatDateId } from './StatusText.tsx';
import type { AppUser, MemberDTO } from '../types/sikp.ts';

export function MembersView({ user }: { user: AppUser }) {
  const isAdmin = user.role === 'ADMIN';
  const canManage = user.role === 'ADMIN' || user.role === 'SECRETARY';
  const [members, setMembers] = useState<MemberDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [showForm, setShowForm] = useState(false);

  const [memberCode, setMemberCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [joinedDate, setJoinedDate] = useState(new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);
  const [editingMember, setEditingMember] = useState<MemberDTO | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<MemberDTO | null>(null);

  const loadMembers = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      const data = await apiGet<MemberDTO[]>(`/members?${qs.toString()}`);
      setMembers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar anggota.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiPost('/members', {
        memberCode,
        fullName,
        phone: phone || null,
        address: address || null,
        joinedDate,
      });
      setMemberCode('');
      setFullName('');
      setPhone('');
      setAddress('');
      setShowForm(false);
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah anggota.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleStatus = async (m: MemberDTO) => {
    try {
      await apiPatch(`/members/${m.id}`, {
        status: m.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
      });
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status anggota.');
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiPatch(`/members/${editingMember.id}`, {
        fullName: editingMember.fullName,
        phone: editingMember.phone || null,
        address: editingMember.address || null,
        status: editingMember.status,
        notes: editingMember.notes || null,
      });
      setEditingMember(null);
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui anggota.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteMember = async () => {
    if (!confirmDelete) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiDelete(`/admin/members/${confirmDelete.id}`);
      setConfirmDelete(null);
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus anggota.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Data Anggota</h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola daftar anggota aktif dan nonaktif untuk penerbitan tagihan iuran periodik.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            {showForm ? 'Tutup Form' : 'Tambah Anggota'}
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="p-4 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
          {error}
        </div>
      )}

      {showForm && canManage && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Tambah Anggota Baru</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Kode Anggota</span>
              <input
                required
                value={memberCode}
                onChange={(e) => setMemberCode(e.target.value)}
                placeholder="AGT-006"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Nama Lengkap</span>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nama anggota"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Tanggal Bergabung</span>
              <input
                required
                type="date"
                value={joinedDate}
                onChange={(e) => setJoinedDate(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="text-slate-700 font-medium">Nomor Telepon</span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Opsional"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="text-slate-700 font-medium">Alamat</span>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Blok / nomor rumah (opsional)"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
          </div>
          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Anggota'}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            aria-label="Cari anggota"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') loadMembers();
            }}
            placeholder="Cari kode, nama, atau alamat..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === s
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {s === 'ALL' ? 'Semua' : s === 'ACTIVE' ? 'Aktif' : 'Nonaktif'}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-6 py-3">Kode</th>
                <th className="px-4 py-3">Nama Anggota</th>
                <th className="px-4 py-3">Kontak & Alamat</th>
                <th className="px-4 py-3">Bergabung</th>
                <th className="px-4 py-3">Status</th>
                {canManage && <th className="px-6 py-3 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    Memuat data anggota...
                  </td>
                </tr>
              ) : members.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    Belum ada anggota yang sesuai pencarian.
                  </td>
                </tr>
              ) : (
                members.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="px-6 py-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {m.memberCode}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{m.fullName}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {m.phone || '—'} · {m.address || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {formatDateId(m.joinedDate)}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                      <span className={m.status === 'ACTIVE' ? 'text-emerald-700' : 'text-slate-500'}>
                        {m.status === 'ACTIVE' ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    {canManage && (
                      <td className="px-6 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleStatus(m)}
                            className="text-xs font-medium text-slate-700 hover:text-teal-800 cursor-pointer"
                          >
                            {m.status === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Edit anggota ${m.fullName}`}
                            onClick={() => setEditingMember({ ...m })}
                            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              aria-label={`Hapus anggota ${m.fullName}`}
                              onClick={() => setConfirmDelete(m)}
                              className="p-1 text-rose-600 hover:text-rose-800 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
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

      {editingMember && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Edit Anggota ({editingMember.memberCode})
            </h2>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Nama Lengkap</span>
              <input
                required
                value={editingMember.fullName}
                onChange={(e) => setEditingMember({ ...editingMember, fullName: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Telepon</span>
              <input
                value={editingMember.phone ?? ''}
                onChange={(e) => setEditingMember({ ...editingMember, phone: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Alamat</span>
              <input
                value={editingMember.address ?? ''}
                onChange={(e) => setEditingMember({ ...editingMember, address: e.target.value })}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Status</span>
              <select
                value={editingMember.status}
                onChange={(e) =>
                  setEditingMember({
                    ...editingMember,
                    status: e.target.value as 'ACTIVE' | 'INACTIVE',
                  })
                }
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
              >
                <option value="ACTIVE">Aktif</option>
                <option value="INACTIVE">Nonaktif</option>
              </select>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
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
        open={confirmDelete !== null}
        title="Hapus Anggota"
        description={
          confirmDelete
            ? `Hapus anggota "${confirmDelete.fullName}" (${confirmDelete.memberCode}) beserta seluruh tagihan iuran miliknya?`
            : ''
        }
        confirmLabel="Hapus Anggota"
        busy={submitting}
        onConfirm={handleDeleteMember}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
