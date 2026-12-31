import { getCurrentUser } from '@/app/actions/user';
import { updateMyProfile, updateMyPassword } from '@/app/actions/profile';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import ProfileForm, { type ProfileSection } from './ProfileForm';
import ThemeToggle from '@/app/components/ThemeToggle';
import { User, Lock, ArrowLeft } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await getCurrentUser();

  if (!user) {
    redirect('/login');
  }

  const resolvedParams = await searchParams;
  const rawTab = resolvedParams?.tab?.toLowerCase();
  const section: ProfileSection =
    rawTab === 'profile' ? 'profile' : rawTab === 'password' ? 'password' : 'all';

  const isAdmin = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';
  const backRoute = isAdmin
    ? '/admin'
    : section !== 'all'
      ? '/submit?tab=account'
      : '/submit';

  const headerTitle =
    section === 'profile'
      ? 'Edit Profil'
      : section === 'password'
        ? 'Ganti Password'
        : 'Profil Saya';
  const headerSubtitle =
    section === 'profile'
      ? 'Data Diri Akun'
      : section === 'password'
        ? 'Keamanan Akun'
        : 'Pengaturan Akun';
  const desktopSubtitle =
    section === 'profile'
      ? 'Perbarui informasi identitas dan kontak akun Anda.'
      : section === 'password'
        ? 'Ubah kata sandi secara berkala untuk menjaga keamanan akun.'
        : 'Kelola informasi profil dan keamanan password akun Anda.';

  const roleLabel =
    user.role === 'SUPER_ADMIN'
      ? 'Super Admin'
      : user.role === 'ADMIN'
        ? 'Admin Operasional'
        : user.position || 'Teknisi Lapangan';

  const initials = user.name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className="min-h-dvh bg-canvas flex flex-col font-sans pb-0 md:pb-12">
      {/* HEADER NATIVE APP BAR + SAFE AREA */}
      <header className="bg-surface sticky top-0 z-20 border-b border-line px-4 sm:px-6 pt-safe pb-3 flex justify-between items-center">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="w-9 h-9 bg-ink rounded-xl md:rounded-lg flex items-center justify-center shrink-0">
            {section === 'password' ? (
              <Lock className="w-4 h-4 text-canvas" />
            ) : (
              <User className="w-4 h-4 text-canvas" />
            )}
          </div>
          <div>
            <h1 className="text-base font-bold text-ink tracking-tight leading-none">{headerTitle}</h1>
            <p className="text-[11px] font-medium text-muted mt-0.5">{headerSubtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href={backRoute}
            className="hidden md:inline-flex btn-tactile items-center gap-1.5 px-3.5 py-2 bg-surface hover:bg-muted-surface text-ink rounded-lg text-xs font-semibold transition-colors border border-line"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali</span>
          </Link>
        </div>
      </header>

      {/* MOBILE HERO IDENTITY ON CANVAS (OPSI A) */}
      <div className="md:hidden px-5 pt-5 pb-5 flex items-center gap-3.5">
        <div
          className={`w-12 h-12 rounded-2xl flex items-center justify-center text-sm font-bold shrink-0 shadow-[0_6px_16px_rgba(20,20,19,0.12)] ${
            user.role === 'SUPER_ADMIN' ? 'bg-rose-700 text-white' : 'bg-ink text-canvas'
          }`}
        >
          {initials}
        </div>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-ink tracking-tight truncate leading-tight">{user.name}</h2>
          <p className="text-xs font-semibold text-muted truncate mt-0.5">{roleLabel}</p>
        </div>
      </div>

      {/* MAIN CONTENT (NATIVE BOTTOM SHEET ON MOBILE, CLEAN CENTERED LAYOUT ON DESKTOP) */}
      <main className="flex-1 md:px-6 md:py-8 flex justify-center w-full">
        <div
          className={`luxury-panel-in w-full ${
            section === 'all' ? 'max-w-3xl' : 'max-w-xl'
          } flex-1 md:flex-none bg-surface md:bg-transparent rounded-t-[28px] md:rounded-none border-t border-line md:border-0 px-5 pt-3.5 pb-safe-lg md:p-0 shadow-[0_-8px_28px_rgba(20,20,19,0.06)] dark:shadow-[0_-10px_30px_rgba(0,0,0,0.45)] md:shadow-none space-y-6`}
        >
          <div className="md:hidden w-10 h-1 rounded-full bg-line-strong mx-auto mb-2" />

          <div className="hidden md:block">
            <h2 className="text-2xl font-bold text-ink tracking-tight">{headerTitle}</h2>
            <p className="text-sm text-muted mt-1">{desktopSubtitle}</p>
          </div>

          <ProfileForm
            user={user}
            section={section}
            backRoute={backRoute}
            updateProfileAction={updateMyProfile}
            updatePasswordAction={updateMyPassword}
          />
        </div>
      </main>
    </div>
  );
}
