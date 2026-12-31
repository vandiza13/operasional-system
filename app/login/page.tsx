'use client'

import { useState, useEffect } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { loginUser } from '@/app/actions/auth';
import VandizaBrand from '@/app/components/VandizaBrand';
import ThemeToggle from '@/app/components/ThemeToggle';
import { LUXURY_EASE, LuxuryDots } from '@/app/components/MotionPrimitives';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  ArrowRight,
  Loader2,
  Mail,
  KeyRound,
  ShieldCheck,
  Receipt,
  Landmark,
  CheckCircle2,
  Lock,
} from 'lucide-react';

export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [loginSuccess, setLoginSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [lockUntil, setLockUntil] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [countdown, setCountdown] = useState<string>('');

  useEffect(() => {
    if (!lockUntil) {
      setCountdown('');
      return;
    }

    const target = new Date(lockUntil).getTime();

    const interval = setInterval(() => {
      const now = new Date().getTime();
      const diff = target - now;

      if (diff <= 0) {
        setLockUntil(null);
        setCountdown('');
        clearInterval(interval);
      } else {
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((diff % (1000 * 60)) / 1000);
        setCountdown(`${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [lockUntil]);

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading || loginSuccess || !!lockUntil || isLocked) return;

    const formData = new FormData(e.currentTarget);
    setLoading(true);
    setMessage('');

    try {
      const result = await loginUser(formData);

      if (result.success) {
        setLoginSuccess(true);
        const destination =
          result.role === 'SUPER_ADMIN' || result.role === 'ADMIN' ? '/admin' : '/submit';
        window.setTimeout(() => {
          window.location.href = destination;
        }, 220);
      } else {
        setMessage(result.message);
        setLoading(false);
        if (result.lockUntil) {
          setLockUntil(result.lockUntil);
        }
        if (result.isLocked) {
          setIsLocked(true);
        }
      }
    } catch {
      setMessage('Terjadi gangguan koneksi. Silakan coba lagi.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh lg:h-dvh lg:overflow-hidden bg-canvas text-ink grid grid-cols-1 lg:grid-cols-12 font-sans">

      {/* FULL SCREEN LOADING OVERLAY (SMOOTH ENTER + EXIT) */}
      <AnimatePresence>
        {(loading || loginSuccess) && (
          <m.div
            key="login-loading-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: LUXURY_EASE }}
            className="fixed inset-0 z-50 bg-canvas/95 flex items-center justify-center p-4"
          >
            <m.div
              initial={{ opacity: 0, y: 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.24, ease: LUXURY_EASE }}
              className="bg-surface border border-line-strong rounded-2xl px-7 py-6 shadow-[0_16px_40px_rgba(20,20,19,0.12)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.6)] flex flex-col items-center gap-4 text-center max-w-xs w-full"
            >
              {loginSuccess ? (
                <div className="luxury-pop-in w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
              ) : (
                <div className="relative w-12 h-12 flex items-center justify-center">
                  <div className="absolute inset-0 rounded-xl border-2 border-line border-t-ink animate-spin" />
                  <div className="w-7 h-7 bg-ink text-canvas rounded-lg flex items-center justify-center">
                    <Lock className="w-3.5 h-3.5" />
                  </div>
                </div>
              )}
              <div>
                <p className="text-ink font-bold text-sm tracking-tight flex items-center justify-center gap-1.5">
                  {loginSuccess ? (
                    'Akses Terverifikasi'
                  ) : (
                    <>
                      <span>Memverifikasi Akses</span>
                      <LuxuryDots className="text-muted" />
                    </>
                  )}
                </p>
                <p className="text-muted text-xs mt-1">
                  {loginSuccess ? 'Mengarahkan ke dashboard Anda...' : 'Memeriksa kredensial & sesi aman'}
                </p>
              </div>
              <div className="w-full">
                {loginSuccess ? (
                  <div className="w-full h-1 rounded-full bg-emerald-600 dark:bg-emerald-400 transition-all duration-300" />
                ) : (
                  <div className="luxury-indeterminate-bar w-full h-1 rounded-full" />
                )}
              </div>
            </m.div>
          </m.div>
        )}
      </AnimatePresence>

      {/* LEFT PANEL: EDITORIAL BRAND & WORKFLOW SHOWCASE (DESKTOP) */}
      <aside className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between bg-subtle border-r border-line lg:px-10 lg:py-7 xl:px-14 xl:py-9 h-full overflow-hidden relative">
        {/* Subtle Architectural Grid Pattern (Zero Blur, Zero Glow) */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full text-ink/[0.035]"
          aria-hidden="true"
        >
          <defs>
            <pattern id="login-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke="currentColor" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#login-grid)" />
        </svg>

        {/* TOP BRAND MARK */}
        <div className="relative z-10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-ink text-canvas rounded-lg flex items-center justify-center">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <path d="M14 17.5h7" />
                <path d="M17.5 14v7" />
              </svg>
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-ink block leading-none">OpsClaim</span>
              <span className="text-[11px] font-medium text-muted block mt-0.5">Operational Expense System</span>
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-md bg-surface border border-line text-[11px] font-semibold text-body tracking-wide">
            Portal Internal
          </span>
        </div>

        {/* CENTER EDITORIAL COPY + WORKFLOW CARD */}
        <div className="luxury-panel-in relative z-10 max-w-xl my-auto space-y-5 xl:space-y-6">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted">
              Manajemen Reimbursement & Kas
            </p>
            <h1 className="text-2xl xl:text-[32px] font-bold text-ink tracking-tight leading-[1.18]">
              Kelola klaim operasional dan pencairan dana dalam satu alur yang terukur.
            </h1>
            <p className="text-xs xl:text-sm text-body leading-relaxed max-w-md">
              Mempercepat pelaporan tim lapangan, verifikasi admin, dan pencatatan buku kas tanpa hambatan.
            </p>
          </div>

          {/* 3-PILLAR ARCHITECTURAL CARD */}
          <div className="bg-surface border border-line rounded-xl divide-y divide-line shadow-[0_2px_10px_rgba(20,20,19,0.04)]">
            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-muted-surface border border-line flex items-center justify-center text-ink shrink-0 mt-0.5">
                <Receipt className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs xl:text-sm font-semibold text-ink">Pelaporan Lapangan Terstruktur</h2>
                <p className="text-xs text-muted mt-0.5 leading-snug">
                  Catat nominal, jarak tempuh odometer, serta lampiran struk terkompresi langsung dari perangkat teknisi.
                </p>
              </div>
            </div>

            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-muted-surface border border-line flex items-center justify-center text-ink shrink-0 mt-0.5">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs xl:text-sm font-semibold text-ink">Verifikasi & Koreksi Transparan</h2>
                <p className="text-xs text-muted mt-0.5 leading-snug">
                  Audit foto bukti dengan pratinjau galeri penuh, validasi nominal, serta pelacakan status real-time.
                </p>
              </div>
            </div>

            <div className="p-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-muted-surface border border-line flex items-center justify-center text-ink shrink-0 mt-0.5">
                <Landmark className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs xl:text-sm font-semibold text-ink">Kontrol Saldo & Antrean Cair</h2>
                <p className="text-xs text-muted mt-0.5 leading-snug">
                  Pencairan terkonsolidasi per teknisi dengan mutasi buku kas otomatis dan ekspor laporan siap rekap.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* BOTTOM CREDIT */}
        <div className="relative z-10 flex items-center justify-between pt-3.5 border-t border-line shrink-0">
          <div className="flex items-center gap-2 text-muted">
            <div className="w-5 h-5 bg-ink rounded-md flex items-center justify-center">
              <span className="text-[9px] font-bold text-canvas leading-none">V</span>
            </div>
            <span className="text-xs font-medium">
              Crafted by{' '}
              <a
                href="https://www.vandiza.my.id"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-ink hover:underline underline-offset-2"
              >
                vandiza
              </a>
            </span>
          </div>
          <span className="text-xs text-muted">Digital Solutions · 2027</span>
        </div>
      </aside>

      {/* RIGHT PANEL: FOCUSED AUTH WORKSPACE */}
      <main className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between bg-canvas lg:bg-surface p-5 sm:p-8 lg:px-10 lg:py-7 h-full lg:overflow-hidden">
        {/* TOP BAR */}
        <div className="flex items-center justify-between gap-3 shrink-0">
          {/* Mobile Brand */}
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="w-8 h-8 bg-ink text-canvas rounded-lg flex items-center justify-center">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <path d="M14 17.5h7" />
                <path d="M17.5 14v7" />
              </svg>
            </div>
            <div>
              <span className="text-sm font-bold text-ink block leading-none">OpsClaim</span>
              <span className="text-[11px] font-medium text-muted block mt-0.5">Portal Internal</span>
            </div>
          </div>

          <div className="hidden lg:block" />
          <ThemeToggle showLabels />
        </div>

        {/* CENTERED FORM */}
        <div className="luxury-panel-in w-full max-w-[380px] mx-auto my-auto py-6 lg:py-0">
          <div className="bg-surface lg:bg-transparent rounded-2xl lg:rounded-none border border-line lg:border-0 p-6 sm:p-8 lg:p-0 shadow-[0_2px_12px_rgba(20,20,19,0.04)] lg:shadow-none">
            <div className="mb-5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-muted-surface border border-line text-[11px] font-semibold text-body mb-3">
                <Lock className="w-3 h-3 text-muted" /> Akses Terautentikasi
              </div>
              <h2 className="text-2xl font-bold text-ink tracking-tight">
                Selamat datang kembali
              </h2>
              <p className="text-sm text-muted mt-1 leading-relaxed">
                Masuk menggunakan akun operasional Anda untuk mengakses sistem.
              </p>
            </div>

            {/* Notifikasi Error */}
            {message && (
              <div className="luxury-panel-in p-3 mb-4 border rounded-lg text-xs font-semibold flex items-start gap-2.5 bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <span>{message}</span>
              </div>
            )}

            {isLocked ? (
              <div className="p-4 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 rounded-xl space-y-1.5">
                <div className="flex items-center gap-2 text-rose-800 dark:text-rose-300">
                  <Lock className="w-4 h-4 shrink-0" />
                  <h3 className="text-sm font-bold">Akses Akun Diblokir</h3>
                </div>
                <p className="text-xs text-rose-700 dark:text-rose-400 leading-relaxed">
                  Akun ini dikunci karena terlalu banyak percobaan masuk yang gagal. Silakan hubungi Admin Operasional untuk membuka kunci akun Anda.
                </p>
              </div>
            ) : (
              <form onSubmit={handleLogin} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="login-email" className="block text-xs font-semibold text-body">
                    Email Karyawan
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-email"
                      type="email"
                      name="email"
                      autoComplete="email"
                      required
                      placeholder="nama@perusahaan.com"
                      disabled={loading || loginSuccess || !!lockUntil || isLocked}
                      className="w-full pl-10 pr-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm font-medium outline-none transition-colors placeholder:text-faint disabled:opacity-50 disabled:bg-muted-surface"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="login-password" className="block text-xs font-semibold text-body">
                    Password
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      autoComplete="current-password"
                      required
                      placeholder="Masukkan password Anda"
                      disabled={loading || loginSuccess || !!lockUntil || isLocked}
                      className="w-full pl-10 pr-11 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm font-medium outline-none transition-colors placeholder:text-faint disabled:opacity-50 disabled:bg-muted-surface"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      disabled={loading || loginSuccess || !!lockUntil || isLocked}
                      aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors disabled:opacity-40"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={loading || loginSuccess || !!lockUntil || isLocked}
                    className={`group btn-tactile w-full py-2.5 px-5 bg-[#141413] hover:bg-[#2A2A27] dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-white font-semibold text-sm rounded-lg flex justify-center items-center gap-2 disabled:cursor-not-allowed ${
                      loading || loginSuccess
                        ? 'btn-loading-sheen opacity-90'
                        : 'disabled:bg-line disabled:text-faint'
                    }`}
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Memverifikasi...
                      </>
                    ) : lockUntil ? (
                      <span className="tabular-nums">Terkunci ({countdown})</span>
                    ) : (
                      <>
                        Masuk ke Portal <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            <div className="mt-5 pt-4 border-t border-line flex items-start gap-2.5 text-xs text-muted leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-muted shrink-0 mt-0.5" />
              <p>
                Lupa password atau akun terkunci? Silakan hubungi <span className="font-semibold text-body">Admin Operasional</span> untuk reset akses.
              </p>
            </div>
          </div>
        </div>

        {/* MOBILE FOOTER BRAND */}
        <div className="lg:hidden">
          <VandizaBrand />
        </div>
        <div className="hidden lg:flex items-center justify-between text-[11px] text-muted shrink-0">
          <span>Sesi terenkripsi · Akses khusus karyawan</span>
          <span>v2.0</span>
        </div>
      </main>
    </div>
  );
}
