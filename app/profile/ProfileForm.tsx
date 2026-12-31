'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { Eye, EyeOff, User, Lock, ShieldCheck, Loader2 } from 'lucide-react';

export default function ProfileForm({
  user,
  updateProfileAction,
  updatePasswordAction,
}: {
  user: any;
  updateProfileAction: (formData: FormData) => Promise<any>;
  updatePasswordAction: (formData: FormData) => Promise<any>;
}) {
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [loadingPassword, setLoadingPassword] = useState(false);
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);

  const handleUpdateProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoadingProfile(true);
    try {
      const formData = new FormData(e.currentTarget);
      const result = await updateProfileAction(formData);
      if (result.success) toast.success(result.message);
      else toast.error(result.message);
    } catch {
      toast.error('Gagal memperbarui profil.');
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoadingPassword(true);
    try {
      const formData = new FormData(e.currentTarget);
      const newPwd = formData.get('newPassword') as string;
      const confirmPwd = formData.get('confirmPassword') as string;

      if (newPwd !== confirmPwd) {
        toast.error('Password baru dan konfirmasi tidak cocok.');
        setLoadingPassword(false);
        return;
      }
      if (newPwd.length < 8) {
        toast.error('Password baru minimal 8 karakter.');
        setLoadingPassword(false);
        return;
      }

      const result = await updatePasswordAction(formData);
      if (result.success) {
        toast.success(result.message);
        (e.target as HTMLFormElement).reset();
      } else {
        toast.error(result.message);
      }
    } catch {
      toast.error('Gagal mereset password.');
    } finally {
      setLoadingPassword(false);
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
      {/* KARTU 1: DATA PROFIL UMUM */}
      <div className="bg-surface md:rounded-xl md:p-6 md:border md:border-line md:shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
        <div className="flex items-center gap-3 pb-4 mb-4 md:mb-5 border-b border-line">
          <div className="bg-muted-surface text-ink p-2 rounded-xl md:rounded-lg border border-line">
            <User className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-ink">Data Profil</h3>
            <p className="text-xs text-muted">Informasi dasar akun Anda.</p>
          </div>
        </div>

        <form onSubmit={handleUpdateProfile} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-body">Nama Lengkap</label>
            <input
              type="text"
              name="name"
              defaultValue={user.name}
              required
              className="w-full h-12 md:h-auto px-3.5 md:py-2.5 bg-surface border border-line-strong rounded-xl md:rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-base md:text-sm font-medium outline-none transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-body">Email Pendaftaran</label>
            <input
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              name="email"
              defaultValue={user.email}
              required
              className="w-full h-12 md:h-auto px-3.5 md:py-2.5 bg-surface border border-line-strong rounded-xl md:rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-base md:text-sm font-medium outline-none transition-colors"
            />
          </div>

          {user.role === 'TECHNICIAN' && (
            <>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-body">Jabatan / Posisi</label>
                <input
                  type="text"
                  name="position"
                  defaultValue={user.position || ''}
                  className="w-full h-12 md:h-auto px-3.5 md:py-2.5 bg-surface border border-line-strong rounded-xl md:rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-base md:text-sm font-medium outline-none transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-body">NIK Karyawan</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/[^0-9]/g, ''); }}
                    name="nik"
                    defaultValue={user.nik || ''}
                    className="w-full h-12 md:h-auto px-3.5 md:py-2.5 bg-surface border border-line-strong rounded-xl md:rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-base md:text-sm font-medium tabular-nums outline-none transition-colors"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-body">No. WhatsApp</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/[^0-9]/g, ''); }}
                    name="phone"
                    defaultValue={user.phone || ''}
                    className="w-full h-12 md:h-auto px-3.5 md:py-2.5 bg-surface border border-line-strong rounded-xl md:rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-base md:text-sm font-medium tabular-nums outline-none transition-colors"
                  />
                </div>
              </div>
            </>
          )}

          <div className="pt-4 mt-4 border-t border-line">
            <button
              type="submit"
              disabled={loadingProfile}
              className={`btn-tactile w-full h-[50px] md:h-auto md:py-2.5 px-5 rounded-xl md:rounded-lg text-white text-sm font-semibold bg-[#141413] hover:bg-[#2A2A27] dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] disabled:opacity-80 transition-colors flex items-center justify-center gap-2 ${
                loadingProfile ? 'btn-loading-sheen cursor-wait' : ''
              }`}
            >
              {loadingProfile ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Menyimpan...
                </>
              ) : (
                'Simpan Perubahan'
              )}
            </button>
          </div>
        </form>
      </div>

      {/* PEMBATAS MOBILE ANTAR BAGIAN */}
      <div className="md:hidden h-px bg-line my-1" />

      {/* KARTU 2: GANTI PASSWORD */}
      <div className="bg-surface md:rounded-xl md:p-6 md:border md:border-line md:shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
        <div className="flex items-center gap-3 pb-4 mb-4 md:mb-5 border-b border-line">
          <div className="bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 p-2 rounded-xl md:rounded-lg border border-amber-200 dark:border-amber-800/70">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-ink">Ganti Password</h3>
            <p className="text-xs text-muted">Jaga keamanan akses akun Anda.</p>
          </div>
        </div>

        <form onSubmit={handleUpdatePassword} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-body">Password Saat Ini</label>
            <div className="relative">
              <input
                type={showCurrentPwd ? 'text' : 'password'}
                name="currentPassword"
                required
                placeholder="Masukkan password lama"
                className="w-full h-12 md:h-auto pl-3.5 pr-12 md:pr-10 md:py-2.5 bg-surface border border-line-strong rounded-xl md:rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-base md:text-sm font-medium outline-none transition-colors placeholder:text-faint"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPwd((p) => !p)}
                aria-label="Lihat password saat ini"
                className="w-11 h-11 md:w-9 md:h-9 flex items-center justify-center rounded-lg absolute right-0.5 md:right-1 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors"
              >
                {showCurrentPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5 pt-3 border-t border-line">
            <label className="block text-xs font-semibold text-body">Password Baru</label>
            <div className="relative">
              <input
                type={showNewPwd ? 'text' : 'password'}
                name="newPassword"
                required
                minLength={8}
                maxLength={128}
                placeholder="Minimal 8 karakter"
                className="w-full h-12 md:h-auto pl-3.5 pr-12 md:pr-10 md:py-2.5 bg-surface border border-line-strong rounded-xl md:rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-base md:text-sm font-medium outline-none transition-colors placeholder:text-faint"
              />
              <button
                type="button"
                onClick={() => setShowNewPwd((p) => !p)}
                aria-label="Lihat password baru"
                className="w-11 h-11 md:w-9 md:h-9 flex items-center justify-center rounded-lg absolute right-0.5 md:right-1 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors"
              >
                {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-body">Konfirmasi Password Baru</label>
            <div className="relative">
              <input
                type={showConfirmPwd ? 'text' : 'password'}
                name="confirmPassword"
                required
                minLength={8}
                maxLength={128}
                placeholder="Ketik ulang password baru"
                className="w-full h-12 md:h-auto pl-3.5 pr-12 md:pr-10 md:py-2.5 bg-surface border border-line-strong rounded-xl md:rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-base md:text-sm font-medium outline-none transition-colors placeholder:text-faint"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPwd((p) => !p)}
                aria-label="Lihat konfirmasi password"
                className="w-11 h-11 md:w-9 md:h-9 flex items-center justify-center rounded-lg absolute right-0.5 md:right-1 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors"
              >
                {showConfirmPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-line">
            <button
              type="submit"
              disabled={loadingPassword}
              className={`btn-tactile w-full h-[50px] md:h-auto md:py-2.5 px-5 rounded-xl md:rounded-lg text-white text-sm font-semibold bg-[#141413] hover:bg-[#2A2A27] dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] disabled:opacity-80 transition-colors flex items-center justify-center gap-2 ${
                loadingPassword ? 'btn-loading-sheen cursor-wait' : ''
              }`}
            >
              {loadingPassword ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Memproses...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" /> Ubah Password
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
