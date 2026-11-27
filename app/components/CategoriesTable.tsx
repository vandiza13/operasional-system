'use client';

import { useState, useMemo } from 'react';
import toast from 'react-hot-toast';
import { Search, Inbox, Edit2, Trash2, Check, X } from 'lucide-react';
import ConfirmModal from './ConfirmModal';

interface Category {
  id: string;
  name: string;
  isActive: boolean;
  createdAt: Date;
}

type ActionResult = { success: boolean; message: string };

export default function CategoriesTable({
  categories,
  updateCategoryAction,
  toggleStatusAction,
  deleteCategoryAction
}: {
  categories: Category[];
  updateCategoryAction: (formData: FormData) => Promise<ActionResult>;
  toggleStatusAction: (formData: FormData) => Promise<ActionResult>;
  deleteCategoryAction: (formData: FormData) => Promise<ActionResult>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [loading, setLoading] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredCategories = useMemo(() => {
    if (!searchQuery.trim()) return categories;
    const q = searchQuery.toLowerCase();
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, searchQuery]);

  const startEdit = (category: Category) => {
    setEditingId(category.id);
    setEditName(category.name);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName('');
  };

  const handleUpdate = async (id: string) => {
    if (!editName.trim()) {
      toast.error('Nama kategori tidak boleh kosong');
      return;
    }

    setLoading(`update-${id}`);
    try {
      const formData = new FormData();
      formData.append('id', id);
      formData.append('name', editName.trim());
      const res = await updateCategoryAction(formData);
      if (res.success) {
        setEditingId(null);
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.error('Gagal mengupdate kategori');
    } finally {
      setLoading(null);
    }
  };

  const handleToggle = async (id: string) => {
    setLoading(`toggle-${id}`);
    try {
      const formData = new FormData();
      formData.append('id', id);
      const res = await toggleStatusAction(formData);
      if (res.success) toast.success(res.message);
      else toast.error(res.message);
    } catch {
      toast.error('Gagal mengubah status kategori');
    } finally {
      setLoading(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    setLoading(`delete-${targetId}`);
    try {
      const formData = new FormData();
      formData.append('id', targetId);
      const res = await deleteCategoryAction(formData);
      if (res.success) {
        toast.success(res.message);
        setDeleteTarget(null);
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.error('Gagal menghapus kategori');
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* SEARCH BAR */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari nama kategori..."
          className="w-full pl-10 pr-10 py-2.5 bg-surface border border-line-strong rounded-lg text-sm text-ink placeholder:text-faint outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {searchQuery && (
        <p className="text-xs text-muted font-medium tabular-nums">
          Menampilkan {filteredCategories.length} dari {categories.length} kategori
        </p>
      )}

      <div className="bg-surface rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-subtle text-muted text-[11px] uppercase tracking-wider font-semibold border-b border-line">
                <th className="p-3.5 pl-5">Nama Kategori</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right pr-5">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredCategories.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-14 text-center">
                    <Inbox className="w-10 h-10 mx-auto text-faint mb-2.5" />
                    <p className="text-ink font-semibold text-sm">Belum ada kategori</p>
                    <p className="text-muted text-xs mt-1">Silakan tambahkan kategori pertama di form sebelah kiri.</p>
                  </td>
                </tr>
              ) : (
                filteredCategories.map((cat) => (
                  <tr key={cat.id} className="hover:bg-subtle transition-colors">
                    <td className="p-3.5 pl-5">
                      {editingId === cat.id ? (
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleUpdate(cat.id)}
                          className="px-3 py-1.5 bg-surface border border-line-strong rounded-lg text-sm text-ink w-full max-w-xs outline-none focus:border-ink"
                          autoFocus
                        />
                      ) : (
                        <>
                          <p className="font-semibold text-ink text-sm">{cat.name}</p>
                          <p className="text-xs text-muted mt-0.5 tabular-nums">
                            Dibuat: {new Date(cat.createdAt).toLocaleDateString('id-ID')}
                          </p>
                        </>
                      )}
                    </td>
                    <td className="p-3.5">
                      {cat.isActive ? (
                        <span className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800/70">
                          Aktif
                        </span>
                      ) : (
                        <span className="bg-muted-surface text-body text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-md border border-line">
                          Nonaktif
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 text-right pr-5">
                      <div className="flex items-center justify-end gap-1.5">
                        {editingId === cat.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdate(cat.id)}
                              disabled={loading === `update-${cat.id}`}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] transition-colors disabled:opacity-50 inline-flex items-center gap-1"
                            >
                              {loading === `update-${cat.id}` ? '...' : <><Check className="w-3.5 h-3.5" /> Simpan</>}
                            </button>
                            <button
                              type="button"
                              onClick={cancelEdit}
                              disabled={loading === `update-${cat.id}`}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface text-body hover:bg-muted-surface border border-line-strong transition-colors disabled:opacity-50 inline-flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" /> Batal
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEdit(cat)}
                              disabled={loading !== null}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-surface text-ink hover:bg-muted-surface border border-line-strong transition-colors disabled:opacity-50 inline-flex items-center gap-1"
                            >
                              <Edit2 className="w-3 h-3" /> Edit
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggle(cat.id)}
                              disabled={loading === `toggle-${cat.id}`}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 border ${
                                cat.isActive
                                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/80 border-amber-200 dark:border-amber-800/70'
                                  : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 border-emerald-200 dark:border-emerald-800/70'
                              }`}
                            >
                              {loading === `toggle-${cat.id}` ? '...' : (cat.isActive ? 'Nonaktifkan' : 'Aktifkan')}
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeleteTarget(cat)}
                              disabled={loading === `delete-${cat.id}`}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:bg-rose-950/75 dark:hover:bg-rose-950/80 border border-rose-200 dark:border-rose-800/70 transition-colors disabled:opacity-50 inline-flex items-center gap-1"
                            >
                              {loading === `delete-${cat.id}` ? '...' : <><Trash2 className="w-3 h-3" /> Hapus</>}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Kategori?"
        subtitle={deleteTarget?.name}
        variant="danger"
        confirmText="Ya, Hapus"
        loading={Boolean(deleteTarget && loading === `delete-${deleteTarget.id}`)}
        description={
          <p>
            Yakin ingin menghapus kategori <strong>{deleteTarget?.name}</strong>? Kategori yang sedang dipakai pada laporan tidak dapat dihapus.
          </p>
        }
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
