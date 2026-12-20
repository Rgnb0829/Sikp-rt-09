import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ArrowLeftRight,
  BarChart3,
  CheckSquare,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Settings,
  TrendingDown,
  TrendingUp,
  UserCircle2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { auth, logOut, signInWithGoogle } from './lib/firebase.ts';
import { apiGet } from './lib/api.ts';
import { PublicPortal } from './components/PublicPortal.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { MembersView } from './components/MembersView.tsx';
import { DuesView } from './components/DuesView.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { MemberPortalView } from './components/MemberPortalView.tsx';
import { ROLE_LABELS, type AppUser, type TransactionDTO } from './types/sikp.ts';

type OfficerTab =
  | 'dashboard'
  | 'members'
  | 'dues'
  | 'income'
  | 'expenses'
  | 'transfers'
  | 'approvals'
  | 'transactions'
  | 'reports'
  | 'settings';

type MemberTab = 'summary' | 'dues' | 'payments' | 'reports' | 'profile';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [officerTab, setOfficerTab] = useState<OfficerTab>('dashboard');
  const [memberTab, setMemberTab] = useState<MemberTab>('summary');
  const [selectedTx, setSelectedTx] = useState<TransactionDTO | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setAppUser(null);
        setAuthReady(true);
        return;
      }
      try {
        const res = await apiGet<{ user: AppUser }>('/auth/me');
        setAppUser(res.user);
        setAuthError(null);
        if (res.user.role === 'CHAIR') {
          setOfficerTab('approvals');
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Gagal memverifikasi sesi akun.');
        setAppUser(null);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Login dibatalkan atau gagal. Silakan coba lagi.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await logOut();
    setAppUser(null);
    setSelectedTx(null);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">Memuat Sistem Informasi Kas Pemuda...</p>
      </div>
    );
  }

  if (!appUser) {
    return (
      <PublicPortal
        onSignIn={handleSignIn}
        signingIn={signingIn}
        authError={authError}
      />
    );
  }

  const isMember = appUser.role === 'MEMBER';

  const officerNav: Array<{ id: OfficerTab; label: string; icon: typeof LayoutDashboard; roles?: AppUser['role'][] }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'members', label: 'Data Anggota', icon: Users },
    { id: 'dues', label: 'Iuran Anggota', icon: Receipt, roles: ['ADMIN', 'CHAIR', 'TREASURER'] },
    { id: 'income', label: 'Pemasukan', icon: TrendingUp, roles: ['ADMIN', 'CHAIR', 'TREASURER'] },
    { id: 'expenses', label: 'Pengeluaran', icon: TrendingDown, roles: ['ADMIN', 'CHAIR', 'TREASURER'] },
    { id: 'transfers', label: 'Transfer & Saldo Awal', icon: ArrowLeftRight, roles: ['ADMIN', 'CHAIR', 'TREASURER'] },
    { id: 'approvals', label: 'Persetujuan', icon: CheckSquare, roles: ['ADMIN', 'CHAIR', 'TREASURER'] },
    { id: 'transactions', label: 'Riwayat Transaksi', icon: History },
    { id: 'reports', label: 'Laporan Keuangan', icon: BarChart3 },
    { id: 'settings', label: 'Pengaturan', icon: Settings, roles: ['ADMIN', 'CHAIR', 'TREASURER'] },
  ];

  const memberNav: Array<{ id: MemberTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'summary', label: 'Ringkasan', icon: LayoutDashboard },
    { id: 'dues', label: 'Iuran Saya', icon: Receipt },
    { id: 'payments', label: 'Riwayat Pembayaran', icon: Wallet },
    { id: 'reports', label: 'Laporan Organisasi', icon: FileSpreadsheet },
    { id: 'profile', label: 'Profil Saya', icon: UserCircle2 },
  ];

  const visibleOfficerNav = officerNav.filter(
    (item) => !item.roles || item.roles.includes(appUser.role),
  );

  const activeLabel = isMember
    ? memberNav.find((n) => n.id === memberTab)?.label ?? 'Ringkasan'
    : visibleOfficerNav.find((n) => n.id === officerTab)?.label ?? 'Dashboard';

  const renderSidebarLinks = () => (
    <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Navigasi utama">
      {isMember
        ? memberNav.map((item) => {
            const Icon = item.icon;
            const active = memberTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMemberTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })
        : visibleOfficerNav.map((item) => {
            const Icon = item.icon;
            const active = officerTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setOfficerTab(item.id);
                  setSelectedTx(null);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen no-print">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            SIKP Kas Pemuda
          </span>
        </div>
        {renderSidebarLinks()}
        <div className="p-4 border-t border-slate-200">
          <p className="text-sm font-semibold text-slate-900 truncate">{appUser.fullName}</p>
          <p className="text-xs text-slate-500 truncate">
            {ROLE_LABELS[appUser.role]} · {appUser.email}
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-base font-bold text-slate-900">SIKP</span>
              <button
                type="button"
                aria-label="Tutup menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderSidebarLinks()}
            <div className="p-4 border-t border-slate-200">
              <p className="text-sm font-semibold text-slate-900 truncate">{appUser.fullName}</p>
              <p className="text-xs text-slate-500">{ROLE_LABELS[appUser.role]}</p>
              <button
                type="button"
                onClick={handleLogout}
                className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-md"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Keluar
              </button>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup overlay"
            className="flex-1 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Buka menu navigasi"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-700 hover:text-slate-900 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm font-medium text-slate-500 truncate">
              SIKP <span className="mx-1.5 text-slate-300">/</span>
              <span className="text-slate-900 font-semibold">{activeLabel}</span>
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-600">
              {ROLE_LABELS[appUser.role]}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {isMember ? (
            <MemberPortalView user={appUser} section={memberTab} />
          ) : (
            <>
              {officerTab === 'dashboard' && (
                <DashboardView
                  user={appUser}
                  onNavigate={(tab) => setOfficerTab(tab as OfficerTab)}
                  onSelectTransaction={(tx) => {
                    setSelectedTx(tx);
                    setOfficerTab('transactions');
                  }}
                />
              )}
              {officerTab === 'members' && <MembersView user={appUser} />}
              {officerTab === 'dues' && <DuesView user={appUser} />}
              {officerTab === 'income' && (
                <TransactionsView
                  user={appUser}
                  mode="income"
                  selectedTx={selectedTx}
                  onSelectTx={setSelectedTx}
                />
              )}
              {officerTab === 'expenses' && (
                <TransactionsView
                  user={appUser}
                  mode="expenses"
                  selectedTx={selectedTx}
                  onSelectTx={setSelectedTx}
                />
              )}
              {officerTab === 'transfers' && (
                <TransactionsView
                  user={appUser}
                  mode="transfers"
                  selectedTx={selectedTx}
                  onSelectTx={setSelectedTx}
                />
              )}
              {officerTab === 'approvals' && (
                <TransactionsView
                  user={appUser}
                  mode="approvals"
                  selectedTx={selectedTx}
                  onSelectTx={setSelectedTx}
                />
              )}
              {officerTab === 'transactions' && (
                <TransactionsView
                  user={appUser}
                  mode="history"
                  selectedTx={selectedTx}
                  onSelectTx={setSelectedTx}
                />
              )}
              {officerTab === 'reports' && <ReportsView user={appUser} />}
              {officerTab === 'settings' && <SettingsView user={appUser} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
