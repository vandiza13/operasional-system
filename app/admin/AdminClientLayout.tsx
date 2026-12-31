'use client'

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, m } from 'motion/react';
import LogoutButton from '@/app/components/LogoutButton';
import VandizaBrand from '@/app/components/VandizaBrand';
import ThemeToggle from '@/app/components/ThemeToggle';
import { LUXURY_EASE, LUXURY_SPRING } from '@/app/components/MotionPrimitives';

import {
  LayoutDashboard,
  Clock,
  Landmark,
  Wrench,
  FileText,
  ShieldCheck,
  Folder,
  Wallet,
  Receipt,
  Crown,
  MonitorDot,
  ChevronDown,
  UserCircle,
  Building2,
  Loader2,
  LayoutGrid,
  X,
  ScrollText,
  BarChart3,
} from 'lucide-react';

export default function AdminClientLayout({
  children,
  userRole,
  userName
}: {
  children: React.ReactNode,
  userRole: string,
  userName: string
}) {
  const pathname = usePathname();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingPath, setPendingPath] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Tutup dropdown saat klik di luar
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Tutup dropdown, drawer mobile & selesaikan status loading optimistik saat pindah halaman
  useEffect(() => {
    setDropdownOpen(false);
    setMobileMenuOpen(false);
    setPendingPath(null);
  }, [pathname]);

  // Kunci scroll body saat Mobile Native Bottom Sheet Menu terbuka
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const activeNavPath = pendingPath ?? pathname;

  // Menu Standar (Untuk ADMIN & SUPER_ADMIN)
  const baseMenuItems = [
    { name: 'Dashboard', shortName: 'Dashboard', path: '/admin', icon: <LayoutDashboard className="w-4 h-4" />, mobileIcon: <LayoutDashboard className="w-5 h-5" /> },
    { name: 'Approval Bon', shortName: 'Approval', path: '/admin/approval', icon: <Clock className="w-4 h-4" />, mobileIcon: <Clock className="w-5 h-5" /> },
    { name: 'Antrean Cair', shortName: 'Antrean', path: '/admin/queue', icon: <Landmark className="w-4 h-4" />, mobileIcon: <Landmark className="w-5 h-5" /> },
    { name: 'Staf Lapangan', shortName: 'Teknisi', path: '/admin/technicians', icon: <Wrench className="w-4 h-4" />, mobileIcon: <Wrench className="w-5 h-5" /> },
    { name: 'Laporan', shortName: 'Laporan', path: '/admin/report', icon: <FileText className="w-4 h-4" />, mobileIcon: <FileText className="w-5 h-5" /> },
    { name: 'Analitik', shortName: 'Analitik', path: '/admin/analytics', icon: <BarChart3 className="w-4 h-4" />, mobileIcon: <BarChart3 className="w-5 h-5" /> },
  ];

  // Menu Khusus (Hanya untuk SUPER_ADMIN)
  const superAdminMenuItems = [
    { name: 'Branch & Mode', shortName: 'Branch', path: '/admin/branches', icon: <Building2 className="w-4 h-4" />, mobileIcon: <Building2 className="w-5 h-5" /> },
    { name: 'Manajemen User', shortName: 'Users', path: '/admin/users', icon: <ShieldCheck className="w-4 h-4" />, mobileIcon: <ShieldCheck className="w-5 h-5" /> },
    { name: 'Kategori Biaya', shortName: 'Kategori', path: '/admin/categories', icon: <Folder className="w-4 h-4" />, mobileIcon: <Folder className="w-5 h-5" /> },
    { name: 'Manajemen Saldo', shortName: 'Saldo', path: '/admin/ledger', icon: <Wallet className="w-4 h-4" />, mobileIcon: <Wallet className="w-5 h-5" /> },
    { name: 'Kelola Bon', shortName: 'Kelola', path: '/admin/manage', icon: <Receipt className="w-4 h-4" />, mobileIcon: <Receipt className="w-5 h-5" /> },
    { name: 'Log Audit', shortName: 'Audit', path: '/admin/audit', icon: <ScrollText className="w-4 h-4" />, mobileIcon: <ScrollText className="w-5 h-5" /> },
  ];

  const allMenuItems = userRole === 'SUPER_ADMIN'
    ? [...baseMenuItems, ...superAdminMenuItems]
    : baseMenuItems;

  // 4 tab harian utama di mobile (slot ke-5 adalah Native Bottom Sheet "Menu" untuk semua role Admin)
  const primaryMobileTabs = [
    baseMenuItems[0], // Dashboard
    baseMenuItems[1], // Approval
    baseMenuItems[2], // Antrean
    baseMenuItems[4], // Laporan
  ];

  const secondaryOperationalItems = [
    baseMenuItems[3], // Staf Lapangan
    baseMenuItems[5], // Analitik
  ];

  const isSecondaryMenuActive = !primaryMobileTabs.some((t) => t.path === activeNavPath);

  const currentPageTitle =
    allMenuItems.find((item) => item.path === activeNavPath)?.name ||
    (userRole === 'SUPER_ADMIN' ? 'Super Panel' : 'Admin Panel');

  // Inisial untuk avatar
  const initials = userName
    .split(' ')
    .map(w => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className="min-h-dvh bg-canvas text-ink flex font-sans selection:bg-ink selection:text-canvas">

      {/* SIDEBAR (Desktop) */}
      <aside className="hidden md:flex flex-col w-64 bg-surface border-r border-line z-20 sticky top-0 h-screen">

        {/* LOGO AREA */}
        <div className="px-5 py-4 border-b border-line flex items-center gap-3">
          <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
            userRole === 'SUPER_ADMIN' ? 'bg-rose-700 text-white' : 'bg-ink text-canvas'
          }`}>
            {userRole === 'SUPER_ADMIN' ? <Crown className="w-4 h-4" /> : <MonitorDot className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-ink tracking-tight leading-none truncate">
              {userRole === 'SUPER_ADMIN' ? 'Super' : 'Admin'}
              <span className={userRole === 'SUPER_ADMIN' ? 'text-rose-700 dark:text-rose-400' : 'text-muted'}>Panel</span>
            </h1>
            <p className="text-[11px] font-medium text-muted mt-1 tracking-tight">Sistem Operasional</p>
          </div>
        </div>

        {/* NAVIGATION AREA */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto custom-scrollbar">
          <p className="px-3 text-[11px] font-semibold text-muted uppercase tracking-wider mb-2 mt-2">Menu Utama</p>

          {baseMenuItems.map((item) => {
            const isActive = activeNavPath === item.path;
            const isLoadingItem = pendingPath === item.path && pathname !== item.path;
            return (
              <Link
                key={item.path}
                href={item.path}
                onClick={() => {
                  if (item.path !== pathname) setPendingPath(item.path);
                }}
                className="block"
              >
                <div className={`relative btn-tactile flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                  isActive
                    ? 'text-ink font-semibold'
                    : 'text-body font-medium hover:bg-subtle hover:text-ink'
                } ${isLoadingItem ? 'btn-loading-sheen' : ''}`}>
                  {isActive && (
                    <m.span
                      layoutId="admin-sidebar-active-pill"
                      transition={LUXURY_SPRING}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-lg bg-muted-surface border border-line"
                    >
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full bg-ink" />
                    </m.span>
                  )}
                  <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                    <span className={`flex items-center justify-center ${isActive ? 'text-ink' : 'text-muted'}`}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.name}</span>
                  </span>
                  {isLoadingItem && (
                    <Loader2 className="relative z-10 w-3.5 h-3.5 animate-spin text-muted shrink-0" />
                  )}
                </div>
              </Link>
            );
          })}

          {/* Render Menu Tambahan jika Super Admin */}
          {userRole === 'SUPER_ADMIN' && (
            <>
              <div className="h-px bg-line my-4 mx-2" />
              <p className="px-3 text-[11px] font-semibold text-rose-700 dark:text-rose-400 uppercase tracking-wider mb-2">Super Admin</p>
              {superAdminMenuItems.map((item) => {
                const isActive = activeNavPath === item.path;
                const isLoadingItem = pendingPath === item.path && pathname !== item.path;
                return (
                  <Link
                    key={item.path}
                    href={item.path}
                    onClick={() => {
                      if (item.path !== pathname) setPendingPath(item.path);
                    }}
                    className="block"
                  >
                    <div className={`relative btn-tactile flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                      isActive
                        ? 'text-rose-800 dark:text-rose-300 font-semibold'
                        : 'text-body font-medium hover:bg-subtle hover:text-ink'
                    } ${isLoadingItem ? 'btn-loading-sheen' : ''}`}>
                      {isActive && (
                        <m.span
                          layoutId="admin-sidebar-active-pill"
                          transition={LUXURY_SPRING}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70"
                        >
                          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full bg-rose-700 dark:bg-rose-400" />
                        </m.span>
                      )}
                      <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                        <span className={`flex items-center justify-center ${isActive ? 'text-rose-700 dark:text-rose-400' : 'text-muted'}`}>
                          {item.icon}
                        </span>
                        <span className="truncate">{item.name}</span>
                      </span>
                      {isLoadingItem && (
                        <Loader2 className="relative z-10 w-3.5 h-3.5 animate-spin text-rose-700 dark:text-rose-400 shrink-0" />
                      )}
                    </div>
                  </Link>
                );
              })}
            </>
          )}
        </nav>

        {/* BRANDING */}
        <VandizaBrand compact />
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col min-w-0">

        {/* HEADER — DESKTOP & NATIVE MOBILE APP BAR */}
        <header className="bg-surface border-b border-line sticky top-0 z-30 px-4 sm:px-6 pt-safe pb-3 flex justify-between items-center">
          {/* Kiri: Native Mobile App Bar (Emblem + Judul Halaman Aktif) */}
          <div className="flex items-center gap-2.5 md:hidden min-w-0">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              userRole === 'SUPER_ADMIN' ? 'bg-rose-700 text-white' : 'bg-ink text-canvas'
            }`}>
              {userRole === 'SUPER_ADMIN' ? <Crown className="w-4 h-4" /> : <MonitorDot className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-ink text-sm tracking-tight leading-none truncate">
                {currentPageTitle}
              </h1>
              <p className="text-[11px] font-medium text-muted mt-0.5 leading-none">
                {userRole === 'SUPER_ADMIN' ? 'Super Panel' : 'Admin Panel'}
              </p>
            </div>
          </div>

          {/* Kiri: Label (Desktop Only) */}
          <div className="hidden md:flex items-center gap-2">
            <p className="text-xs font-medium text-muted">Portal Administrasi Operasional</p>
          </div>

          {/* Kanan: Theme Toggle & User Dropdown (Desktop only; di mobile Profil & Keluar ada di drawer Menu bawah) */}
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <div className="relative hidden md:block" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setDropdownOpen(!dropdownOpen)}
                className={`btn-tactile flex items-center gap-2 pl-2 sm:pl-3 pr-2 py-1.5 rounded-xl sm:rounded-lg transition-colors border ${
                  dropdownOpen
                    ? 'bg-muted-surface border-line-strong'
                    : 'bg-surface border-line hover:bg-subtle hover:border-line-strong'
                }`}
              >
                <span className="text-sm font-semibold text-ink hidden sm:block">{userName}</span>

                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold ${
                  userRole === 'SUPER_ADMIN' ? 'bg-rose-700 text-white' : 'bg-ink text-canvas'
                }`}>
                  {initials}
                </div>

                <ChevronDown
                  className={`w-4 h-4 text-muted transition-transform duration-150 ${dropdownOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {/* DROPDOWN MENU */}
              <AnimatePresence>
                {dropdownOpen && (
                  <m.div
                    key="admin-profile-dropdown"
                    initial={{ opacity: 0, y: -5, scale: 0.975 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.98 }}
                    transition={{ duration: 0.16, ease: LUXURY_EASE }}
                    style={{ transformOrigin: 'top right' }}
                    className="absolute right-0 mt-2 w-56 bg-surface border border-line rounded-xl shadow-[0_12px_32px_rgba(20,20,19,0.12)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.5)] overflow-hidden z-50"
                  >
                    <div className="px-4 py-3 border-b border-line bg-subtle">
                      <p className="text-sm font-semibold text-ink truncate">{userName}</p>
                      <p className="text-[11px] font-medium text-muted mt-0.5">
                        {userRole === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin Operasional'}
                      </p>
                    </div>

                    <div className="p-1.5 space-y-1">
                      <Link href="/profile" onClick={() => setDropdownOpen(false)}>
                        <div className="btn-tactile flex items-center gap-2.5 px-3 py-2 rounded-lg text-body hover:bg-muted-surface hover:text-ink transition-colors cursor-pointer">
                          <UserCircle className="w-4 h-4" />
                          <span className="text-sm font-medium">Profil Saya</span>
                        </div>
                      </Link>

                      <div className="h-px bg-line mx-2 my-1" />

                      <div className="px-1 py-0.5">
                        <LogoutButton />
                      </div>
                    </div>
                  </m.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* NATIVE MOBILE 5-SLOT BOTTOM TAB BAR (ZERO HORIZONTAL SCROLL!) */}
        <nav
          aria-label="Navigasi Mobile Admin"
          className="md:hidden fixed bottom-0 inset-x-0 bg-surface border-t border-line z-30 px-2 pt-1.5 pb-safe shadow-[0_-6px_22px_rgba(20,20,19,0.06)] dark:shadow-[0_-8px_24px_rgba(0,0,0,0.45)]"
        >
          <div className="grid grid-cols-5 gap-1 max-w-lg mx-auto">
            {primaryMobileTabs.map((item) => {
              const isActive = activeNavPath === item.path && !mobileMenuOpen;
              const isLoadingItem = pendingPath === item.path && pathname !== item.path;

              return (
                <Link
                  key={item.path}
                  href={item.path}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (item.path !== pathname) setPendingPath(item.path);
                  }}
                  className="block"
                >
                  <div className={`relative btn-tactile flex flex-col items-center justify-center py-2 px-1 rounded-xl transition-colors ${
                    isActive ? 'text-ink' : 'text-muted'
                  } ${isLoadingItem ? 'btn-loading-sheen' : ''}`}>
                    {isActive && (
                      <m.span
                        layoutId="admin-mobile-nav-pill"
                        transition={LUXURY_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-xl bg-muted-surface border border-line"
                      />
                    )}
                    <span className="relative z-10 flex items-center justify-center mb-1">
                      {isLoadingItem ? <Loader2 className="w-5 h-5 animate-spin" /> : item.mobileIcon}
                    </span>
                    <span className={`relative z-10 text-[10px] leading-none truncate max-w-full ${isActive ? 'font-bold' : 'font-medium'}`}>
                      {item.shortName}
                    </span>
                  </div>
                </Link>
              );
            })}

            {/* Slot ke-5: Tombol "Menu" membuka Opsi A Native Bottom Sheet Drawer */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label="Buka menu lainnya"
              className={`relative btn-tactile flex flex-col items-center justify-center py-2 px-1 rounded-xl transition-colors ${
                mobileMenuOpen || isSecondaryMenuActive
                  ? userRole === 'SUPER_ADMIN'
                    ? 'text-rose-800 dark:text-rose-300'
                    : 'text-ink'
                  : 'text-muted'
              }`}
            >
              {(mobileMenuOpen || isSecondaryMenuActive) && (
                <m.span
                  layoutId="admin-mobile-nav-pill"
                  transition={LUXURY_SPRING}
                  aria-hidden="true"
                  className={`absolute inset-0 rounded-xl border ${
                    userRole === 'SUPER_ADMIN'
                      ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70'
                      : 'bg-muted-surface border-line'
                  }`}
                />
              )}
              <span className="relative z-10 flex items-center justify-center mb-1">
                <LayoutGrid className="w-5 h-5" />
              </span>
              <span className={`relative z-10 text-[10px] leading-none ${mobileMenuOpen || isSecondaryMenuActive ? 'font-bold' : 'font-medium'}`}>
                Menu
              </span>
            </button>
          </div>
        </nav>

        {/* OPSI A NATIVE BOTTOM SHEET MENU DRAWER (ADMIN & SUPER_ADMIN MOBILE) */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <m.div
              key="admin-mobile-menu-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: LUXURY_EASE }}
              onClick={() => setMobileMenuOpen(false)}
              className="md:hidden fixed inset-0 z-[90] bg-stone-950/50 flex items-end justify-center"
            >
              <m.div
                key="admin-mobile-menu-sheet"
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ duration: 0.26, ease: LUXURY_EASE }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-lg bg-surface border-t border-line rounded-t-[28px] shadow-[0_-14px_38px_rgba(20,20,19,0.22)] dark:shadow-[0_-16px_42px_rgba(0,0,0,0.65)] px-5 pt-3 pb-safe-lg max-h-[82dvh] overflow-y-auto"
              >
                {/* Grabber Handle */}
                <div className="w-10 h-1 rounded-full bg-line-strong mx-auto mb-3.5" />

                <div className="flex items-center justify-between pb-3 mb-4 border-b border-line">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                      userRole === 'SUPER_ADMIN' ? 'bg-rose-700 text-white' : 'bg-ink text-canvas'
                    }`}>
                      {userRole === 'SUPER_ADMIN' ? <Crown className="w-4 h-4" /> : <MonitorDot className="w-4 h-4" />}
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-ink leading-none">Menu Lainnya</h2>
                      <p className="text-[11px] text-muted mt-0.5">
                        {userRole === 'SUPER_ADMIN' ? 'Kontrol Operasional & Super Admin' : 'Operasional & Pengaturan Akun'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Tutup menu"
                    className="w-9 h-9 rounded-xl bg-subtle border border-line flex items-center justify-center text-muted hover:text-ink"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Operasional (Staf Lapangan + Analitik) & Super Admin dalam Grid Tile 2 Kolom Native */}
                <div className="space-y-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-2">
                      Operasional
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {secondaryOperationalItems.map((item) => {
                        const isActive = activeNavPath === item.path;
                        const isLoadingItem = pendingPath === item.path && pathname !== item.path;
                        return (
                          <Link
                            key={item.path}
                            href={item.path}
                            onClick={() => {
                              setMobileMenuOpen(false);
                              if (item.path !== pathname) setPendingPath(item.path);
                            }}
                            className={`btn-tactile flex items-center gap-2.5 p-3 rounded-2xl border transition-colors ${
                              isActive
                                ? 'bg-muted-surface border-line-strong text-ink font-semibold'
                                : 'bg-subtle border-line text-body font-medium hover:bg-muted-surface hover:text-ink'
                            } ${isLoadingItem ? 'btn-loading-sheen' : ''}`}
                          >
                            <span className="w-9 h-9 rounded-xl bg-surface border border-line flex items-center justify-center text-ink shrink-0">
                              {isLoadingItem ? <Loader2 className="w-4 h-4 animate-spin" /> : item.icon}
                            </span>
                            <span className="text-xs font-semibold leading-tight truncate">{item.name}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>

                  {userRole === 'SUPER_ADMIN' && (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400 mb-2">
                        Super Admin
                      </p>
                      <div className="grid grid-cols-2 gap-2.5">
                        {superAdminMenuItems.map((item) => {
                          const isActive = activeNavPath === item.path;
                          const isLoadingItem = pendingPath === item.path && pathname !== item.path;
                          return (
                            <Link
                              key={item.path}
                              href={item.path}
                              onClick={() => {
                                setMobileMenuOpen(false);
                                if (item.path !== pathname) setPendingPath(item.path);
                              }}
                              className={`btn-tactile flex items-center gap-2.5 p-3 rounded-2xl border transition-colors ${
                                isActive
                                  ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300 font-semibold'
                                  : 'bg-subtle border-line text-body font-medium hover:bg-muted-surface hover:text-ink'
                              } ${isLoadingItem ? 'btn-loading-sheen' : ''}`}
                            >
                              <span className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                                isActive
                                  ? 'bg-surface border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-400'
                                  : 'bg-surface border-line text-ink'
                              }`}>
                                {isLoadingItem ? <Loader2 className="w-4 h-4 animate-spin" /> : item.icon}
                              </span>
                              <span className="text-xs font-semibold leading-tight truncate">{item.name}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="pt-3 border-t border-line grid grid-cols-2 gap-2.5">
                    <Link
                      href="/profile"
                      onClick={() => setMobileMenuOpen(false)}
                      className="btn-tactile h-11 rounded-xl bg-subtle border border-line flex items-center justify-center gap-2 text-xs font-semibold text-ink"
                    >
                      <UserCircle className="w-4 h-4" /> Profil Saya
                    </Link>
                    <LogoutButton />
                  </div>
                </div>
              </m.div>
            </m.div>
          )}
        </AnimatePresence>

        <main className="flex-1 p-4 sm:p-6 md:p-8 pb-24 md:pb-8 overflow-x-hidden text-ink">
          <div className="max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
