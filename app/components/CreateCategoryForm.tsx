'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Send } from 'lucide-react';

export default function CreateCategoryForm({
  createAction
}: {
  createAction: (formData: FormData) => Promise<{ success: boolean; message: string }>
}) {
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);

    const form = e.currentTarget;
    const formData = new FormData(form);

    try {
      const result = await createAction(formData);
      if (result.success) {
        toast.success(result.message);
        form.reset();
      } else {
        toast.error(result.message);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal membuat kategori');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-surface p-6 rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] sticky top-24">
      <div className="flex items-center gap-3 mb-1">
        <div className="w-9 h-9 bg-muted-surface border border-line rounded-lg flex items-center justify-center text-ink">
          <Plus className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-base font-bold text-ink">Tambah Kategori</h2>
          <p className="text-xs text-muted">Buat kategori pengeluaran baru.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 mt-5">
        <div className="space-y-1">
          <label className="block text-xs font-semibold text-body">Nama Kategori</label>
          <input
            type="text"
            name="name"
            required
            disabled={loading}
            placeholder="Contoh: Bensin, Konsumsi, Tol"
            className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm outline-none transition-colors placeholder:text-faint disabled:opacity-50"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-sm font-semibold rounded-lg transition-colors flex justify-center items-center gap-2 disabled:opacity-50"
        >
          {loading ? 'Menyimpan...' : <>Simpan Kategori <Send className="w-4 h-4" /></>}
        </button>
      </form>
    </div>
  );
}
