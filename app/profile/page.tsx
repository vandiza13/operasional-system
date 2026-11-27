import { getCurrentUser } from '@/app/actions/user';
import { updateMyProfile, updateMyPassword } from '@/app/actions/profile';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import ProfileForm from './ProfileForm';
import ThemeToggle from '@/app/components/ThemeToggle';
import { User, ArrowLeft } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect('/login');
  }

  const backRoute = (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') ? '/admin' : '/submit';

  return (
    <div className="min-h-screen bg-canvas flex flex-col font-sans pb-12">
      {/* HEADER KHUSUS PROFIL */}
      <header className="bg-surface sticky top-0 z-20 border-b border-line px-4 sm:px-6 py-3.5 flex justify-between items-center">
        <div className="flex items-center gap-3">
          <div className="bg-ink p-2 rounded-lg">
            <User className="w-5 h-5 text-canvas" />
          </div>
          <div>
            <h1 className="text-base font-bold text-ink tracking-tight leading-none">Profil Saya</h1>
            <p className="text-[11px] font-medium text-muted mt-0.5">Pengaturan Akun</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href={backRoute}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-surface hover:bg-muted-surface text-ink rounded-lg text-xs font-semibold transition-colors border border-line"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-6 py-6 md:py-8 flex justify-center w-full">
        <div className="w-full max-w-3xl space-y-6">
          <div>
            <h2 className="text-2xl font-bold text-ink tracking-tight">Pengaturan Akun</h2>
            <p className="text-sm text-muted mt-1">Kelola informasi profil dan keamanan password akun Anda.</p>
          </div>

          <ProfileForm user={user} updateProfileAction={updateMyProfile} updatePasswordAction={updateMyPassword} />
        </div>
      </main>
    </div>
  );
}
