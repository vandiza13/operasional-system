'use client'

import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { createTechnician } from '@/app/actions/admin';
import { Wrench, Plus, Eye, EyeOff, Loader2 } from 'lucide-react';

export default function AddTechnicianForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;
    const formData = new FormData(e.currentTarget);
    setLoading(true);
    try {
      const result = await createTechnician(formData);
      if (result.success) {
        toast.success(result.message);
        formRef.current?.reset();
      } else {
        toast.error(result.message);
      }
    } catch {
      toast.error('Gagal mendaftarkan teknisi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-surface p-6 rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
      <div className="flex items-center gap-3 mb-1">
        <div className="w-9 h-9 bg-muted-surface border border-line rounded-lg flex items-center justify-center text-ink">
          <Wrench className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-base font-bold text-ink">Tambah Teknisi Baru</h2>
          <p className="text-xs text-muted">Lengkapi identitas resmi tim lapangan.</p>
        </div>
      </div>

      <form ref={formRef} onSubmit={handleSubmit} className="space-y-4 mt-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-body">
              NIK Karyawan <span className="text-rose-600 dark:text-rose-400">*</span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/[^0-9]/g, ''); }}
              name="nik"
              required
              placeholder="12345678"
              className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm tabular-nums outline-none transition-colors placeholder:text-faint"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-body">
              Nama Lengkap <span className="text-rose-600 dark:text-rose-400">*</span>
            </label>
            <input
              type="text"
              name="name"
              required
              placeholder="Budi Santoso"
              className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm outline-none transition-colors placeholder:text-faint"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-body">
              Posisi / Jabatan <span className="text-rose-600 dark:text-rose-400">*</span>
            </label>
            <input
              type="text"
              name="position"
              required
              placeholder="Teknisi Fiber Optik"
              className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm outline-none transition-colors placeholder:text-faint"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-body">
              Nomor WhatsApp <span className="text-rose-600 dark:text-rose-400">*</span>
            </label>
            <input
              type="tel"
              inputMode="numeric"
              pattern="[0-9]*"
              onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/[^0-9]/g, ''); }}
              name="phone"
              required
              placeholder="081234567890"
              className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm tabular-nums outline-none transition-colors placeholder:text-faint"
            />
          </div>
        </div>

        <div className="w-full h-px bg-line" />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-body">
              Email Login <span className="text-rose-600 dark:text-rose-400">*</span>
            </label>
            <input
              type="email"
              name="email"
              required
              placeholder="budi@perusahaan.com"
              className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm outline-none transition-colors placeholder:text-faint"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-body">
              Password Awal <span className="text-rose-600 dark:text-rose-400">*</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
                required
                minLength={8}
                maxLength={128}
                placeholder="Minimal 8 karakter"
                className="w-full pl-3.5 pr-10 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm outline-none transition-colors placeholder:text-faint"
              />
              <button
                type="button"
                onClick={() => setShowPassword(p => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors"
                aria-label="Toggle password"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        <div className="pt-1">
          <button
            type="submit"
            disabled={loading}
            className={`btn-tactile w-full px-5 py-2.5 text-sm font-semibold rounded-lg transition-colors flex justify-center items-center gap-2 bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] ${
              loading ? 'btn-loading-sheen opacity-90 cursor-wait' : ''
            }`}
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Menyimpan...
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" /> Daftarkan Teknisi
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
