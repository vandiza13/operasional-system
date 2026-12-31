'use client'

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import LogoutButton from '@/app/components/LogoutButton';
import VandizaBrand from '@/app/components/VandizaBrand';
import ThemeToggle from '@/app/components/ThemeToggle';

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

  // Tutup dropdown saat pindah halaman
  useEffect(() => {
    setDropdownOpen(false);
  }, [pathname]);

  // Menu Standar (Untuk ADMIN & SUPER_ADMIN) — Profil dipindah ke Header Dropdown
  const baseMenuItems = [
    { name: 'Dashboard', shortName: 'Dashboard', path: '/admin', icon: <LayoutDashboard className="w-4 h-4" /> },
    { name: 'Approval Bon', shortName: 'Approval', path: '/admin/approval', icon: <Clock className="w-4 h-4" /> },
    { name: 'Antrean Cair', shortName: 'Antrean', path: '/admin/queue', icon: <Landmark className="w-4 h-4" /> },
    { name: 'Staf Lapangan', shortName: 'Teknisi', path: '/admin/technicians', icon: <Wrench className="w-4 h-4" /> },
    { name: 'Laporan', shortName: 'Laporan', path: '/admin/report', icon: <FileText className="w-4 h-4" /> },
  ];

  // Menu Khusus (Hanya untuk SUPER_ADMIN)
  const superAdminMenuItems = [
    { name: 'Branch & Mode', shortName: 'Branch', path: '/admin/branches', icon: <Building2 className="w-4 h-4" /> },
    { name: 'Manajemen User', shortName: 'Users', path: '/admin/users', icon: <ShieldCheck className="w-4 h-4" /> },
    { name: 'Kategori Biaya', shortName: 'Kategori', path: '/admin/categories', icon: <Folder className="w-4 h-4" /> },
    { name: 'Manajemen Saldo', shortName: 'Saldo', path: '/admin/ledger', icon: <Wallet className="w-4 h-4" /> },
    { name: 'Kelola Bon', shortName: 'Kelola', path: '/admin/manage', icon: <Receipt className="w-4 h-4" /> },
  ];

  // Gabungkan menu jika rolenya SUPER_ADMIN
  const menuItems = userRole === 'SUPER_ADMIN'
    ? [...baseMenuItems, ...superAdminMenuItems]
    : baseMenuItems;

  // Inisial untuk avatar
  const initials = userName
    .split(' ')
    .map(w => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className="min-h-screen bg-canvas text-ink flex font-sans selection:bg-ink selection:text-canvas">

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
            const isActive = pathname === item.path;
            return (
              <Link key={item.path} href={item.path}>
                <div className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                  isActive
                    ? 'bg-muted-surface text-ink font-semibold border border-line'
                    : 'text-body font-medium hover:bg-subtle hover:text-ink border border-transparent'
                }`}>
                  <span className={`flex items-center justify-center ${isActive ? 'text-ink' : 'text-muted'}`}>
                    {item.icon}
                  </span>
                  <span>{item.name}</span>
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
                const isActive = pathname === item.path;
                return (
                  <Link key={item.path} href={item.path}>
                    <div className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                      isActive
                        ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 font-semibold border border-rose-200 dark:border-rose-800/70'
                        : 'text-body font-medium hover:bg-subtle hover:text-ink border border-transparent'
                    }`}>
                      <span className={`flex items-center justify-center ${isActive ? 'text-rose-700 dark:text-rose-400' : 'text-muted'}`}>
                        {item.icon}
                      </span>
                      <span>{item.name}</span>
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

        {/* HEADER — DESKTOP & MOBILE */}
        <header className="bg-surface border-b border-line sticky top-0 z-30 px-4 sm:px-6 py-3 flex justify-between items-center">
          {/* Kiri: Logo (Mobile Only) */}
          <div className="flex items-center gap-2.5 md:hidden">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
              userRole === 'SUPER_ADMIN' ? 'bg-rose-700 text-white' : 'bg-ink text-canvas'
            }`}>
              {userRole === 'SUPER_ADMIN' ? <Crown className="w-4 h-4" /> : <MonitorDot className="w-4 h-4" />}
            </div>
            <h1 className="font-bold text-ink text-base tracking-tight">
              {userRole === 'SUPER_ADMIN' ? 'Super' : 'Admin'}
              <span className={userRole === 'SUPER_ADMIN' ? 'text-rose-700 dark:text-rose-400' : 'text-muted'}>Panel</span>
            </h1>
          </div>

          {/* Kiri: Label (Desktop Only) */}
          <div className="hidden md:flex items-center gap-2">
            <p className="text-xs font-medium text-muted">Portal Administrasi Operasional</p>
          </div>

          {/* Kanan: Theme Toggle & User Dropdown */}
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setDropdownOpen(!dropdownOpen)}
              className={`flex items-center gap-2.5 pl-3 pr-2 py-1.5 rounded-lg transition-colors border ${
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
            {dropdownOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-surface border border-line rounded-xl shadow-[0_10px_30px_rgba(20,20,19,0.08)] overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-line bg-subtle">
                  <p className="text-sm font-semibold text-ink truncate">{userName}</p>
                  <p className="text-[11px] font-medium text-muted mt-0.5">
                    {userRole === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin Operasional'}
                  </p>
                </div>

                <div className="p-1.5 space-y-1">
                  <Link href="/profile" onClick={() => setDropdownOpen(false)}>
                    <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-body hover:bg-muted-surface hover:text-ink transition-colors cursor-pointer">
                      <UserCircle className="w-4 h-4" />
                      <span className="text-sm font-medium">Profil Saya</span>
                    </div>
                  </Link>

                  <div className="h-px bg-line mx-2 my-1" />

                  <div className="px-1 py-0.5">
                    <LogoutButton />
                  </div>
                </div>
              </div>
            )}
          </div>
          </div>
        </header>

        {/* BOTTOM NAVIGATION MOBILE */}
        <nav className="md:hidden fixed bottom-0 left-0 w-full bg-surface border-t border-line z-30 flex justify-start items-center py-1.5 pb-safe overflow-x-auto gap-1 px-2">
          {menuItems.map((item) => {
            const isActive = pathname === item.path;
            const isSuperMenu = superAdminMenuItems.some(m => m.path === item.path);

            return (
              <Link key={item.path} href={item.path} className="flex-shrink-0 min-w-[68px]">
                <div className={`flex flex-col items-center justify-center py-1.5 px-2 rounded-lg transition-colors ${
                  isActive
                    ? (isSuperMenu ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300' : 'bg-muted-surface text-ink')
                    : 'text-muted'
                }`}>
                  <span className="flex items-center justify-center mb-1">{item.icon}</span>
                  <span className={`text-[10px] leading-none ${isActive ? 'font-semibold' : 'font-medium'}`}>
                    {item.shortName}
                  </span>
                </div>
              </Link>
            );
          })}
        </nav>

        <main className="flex-1 p-4 sm:p-8 pb-24 md:pb-8 overflow-x-hidden text-ink">
          <div className="max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
