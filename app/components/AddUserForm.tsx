'use client';

import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Eye, EyeOff } from 'lucide-react';

export default function AddUserForm({
  addUserAction,
}: {
  addUserAction: (formData: FormData) => Promise<{ success: boolean; message: string }>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    try {
      const formData = new FormData(e.currentTarget);
      const result = await addUserAction(formData);
      if (result.success) {
        toast.success(result.message);
        formRef.current?.reset();
      } else {
        toast.error(result.message);
      }
    } catch {
      toast.error('Gagal membuat akun pengguna.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-surface p-6 rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] sticky top-24">
      <div className="flex items-center gap-3 mb-1">
        <div className="w-9 h-9 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 rounded-lg flex items-center justify-center text-rose-700 dark:text-rose-400">
          <Plus className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-base font-bold text-ink">Tambah Admin / User</h2>
          <p className="text-xs text-muted">Daftarkan akun Admin atau Super Admin baru.</p>
        </div>
      </div>

      <form ref={formRef} onSubmit={handleSubmit} className="space-y-4 mt-5">
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-body">Nama Lengkap</label>
          <input
            type="text"
            name="name"
            required
            disabled={loading}
            placeholder="Contoh: Budi Santoso"
            className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm outline-none transition-colors placeholder:text-faint disabled:opacity-50"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-semibold text-body">Alamat Email</label>
          <input
            type="email"
            name="email"
            required
            disabled={loading}
            placeholder="admin@perusahaan.com"
            className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm outline-none transition-colors placeholder:text-faint disabled:opacity-50"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-semibold text-body">Password</label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              name="password"
              required
              minLength={8}
              maxLength={128}
              disabled={loading}
              placeholder="Minimal 8 karakter"
              className="w-full pl-3.5 pr-10 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm outline-none transition-colors placeholder:text-faint disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => setShowPassword((p) => !p)}
              disabled={loading}
              aria-label="Toggle password"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-semibold text-body">Hak Akses (Role)</label>
          <select
            name="role"
            required
            disabled={loading}
            className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm font-medium outline-none transition-colors disabled:opacity-50"
          >
            <option value="ADMIN">Admin Utama</option>
            <option value="SUPER_ADMIN">Super Admin</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 px-5 bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-sm font-semibold rounded-lg transition-colors mt-1 disabled:opacity-50"
        >
          {loading ? 'Menyimpan...' : 'Buat Akun Pengguna'}
        </button>
      </form>
    </div>
  );
}
