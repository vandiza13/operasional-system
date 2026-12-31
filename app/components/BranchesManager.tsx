'use client';

import { useState, useRef } from 'react';
import toast from 'react-hot-toast';
import {
  toggleMultiBranchMode,
  createBranch,
  updateBranch,
  toggleBranchStatus,
  deleteBranch,
} from '@/app/actions/branches';
import ConfirmModal from './ConfirmModal';
import {
  Building2,
  Plus,
  Edit2,
  Check,
  X,
  Power,
  Trash2,
  Archive,
  Layers,
  ShieldAlert,
  Loader2,
} from 'lucide-react';

export interface BranchRow {
  id: string;
  name: string;
  isActive: boolean;
  expenseCount: number;
  ledgerCount: number;
  payoutCount: number;
}

export default function BranchesManager({
  multiBranchEnabled,
  branches,
  legacyExpenseCount,
  legacyLedgerCount,
}: {
  multiBranchEnabled: boolean;
  branches: BranchRow[];
  legacyExpenseCount: number;
  legacyLedgerCount: number;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [creating, setCreating] = useState(false);
  const [togglingMode, setTogglingMode] = useState(false);
  const [modeConfirmOpen, setModeConfirmOpen] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BranchRow | null>(null);

  const activeBranchesCount = branches.filter((b) => b.isActive).length;

  const handleConfirmToggleMode = async () => {
    setTogglingMode(true);
    try {
      const fd = new FormData();
      fd.append('enabled', String(!multiBranchEnabled));
      const res = await toggleMultiBranchMode(fd);
      if (res.success) {
        toast.success(res.message);
        setModeConfirmOpen(false);
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.error('Gagal mengubah pengaturan mode.');
    } finally {
      setTogglingMode(false);
    }
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCreating(true);
    try {
      const fd = new FormData(e.currentTarget);
      const res = await createBranch(fd);
      if (res.success) {
        toast.success(res.message);
        formRef.current?.reset();
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.error('Gagal menambahkan branch.');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editName.trim()) {
      toast.error('Nama branch wajib diisi.');
      return;
    }
    setBusyId(`edit-${id}`);
    try {
      const fd = new FormData();
      fd.append('id', id);
      fd.append('name', editName.trim());
      const res = await updateBranch(fd);
      if (res.success) {
        toast.success(res.message);
        setEditingId(null);
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.error('Gagal memperbarui nama branch.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleBranch = async (branch: BranchRow) => {
    setBusyId(`toggle-${branch.id}`);
    try {
      const fd = new FormData();
      fd.append('id', branch.id);
      const res = await toggleBranchStatus(fd);
      if (res.success) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.error('Gagal mengubah status branch.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(`delete-${deleteTarget.id}`);
    try {
      const fd = new FormData();
      fd.append('id', deleteTarget.id);
      const res = await deleteBranch(fd);
      if (res.success) {
        toast.success(res.message);
        setDeleteTarget(null);
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.error('Gagal menghapus branch.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* SAKLAR GLOBAL MODE MULTI-BRANCH */}
      <div className="bg-surface rounded-xl border border-line-strong p-5 sm:p-6 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-start gap-3.5">
          <div
            className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
              multiBranchEnabled
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/70'
                : 'bg-muted-surface text-body border-line'
            }`}
          >
            <Layers className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-ink">Mode Operasional Multi-Branch</h3>
              {multiBranchEnabled ? (
                <span className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md">
                  Aktif (Terpisah per Branch)
                </span>
              ) : (
                <span className="bg-muted-surface text-body border border-line text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md">
                  Nonaktif (Satu Divisi)
                </span>
              )}
            </div>
            <p className="text-xs text-body leading-relaxed max-w-2xl">
              {multiBranchEnabled ? (
                <>
                  Teknisi memilih branch saat input bon. Saldo kas, approval, antrean pencairan, serta laporan &amp; ekspor Excel otomatis{' '}
                  <strong className="text-ink">terisolasi penuh per branch</strong> sehingga keuangan antar cabang tidak bercampur.
                </>
              ) : (
                <>
                  Saat ini sistem berjalan dalam mode satu divisi (tanpa pilihan branch di form teknisi). Aktifkan kapan saja setelah minimal 1 branch ditambahkan di bawah.
                </>
              )}
            </p>
            {!multiBranchEnabled && activeBranchesCount === 0 && (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5 pt-0.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                Tambahkan minimal 1 branch aktif (mis. Bekasi, Karawang) untuk menyalakan mode ini.
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setModeConfirmOpen(true)}
          disabled={togglingMode || (!multiBranchEnabled && activeBranchesCount === 0)}
          className={`btn-tactile px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors shrink-0 inline-flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed ${
            multiBranchEnabled
              ? 'bg-surface hover:bg-muted-surface text-ink border border-line-strong'
              : 'bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413]'
          }`}
        >
          <Power className="w-4 h-4" />
          {multiBranchEnabled ? 'Matikan Multi-Branch' : 'Aktifkan Multi-Branch'}
        </button>
      </div>

      {/* GRID 2 KOLOM: FORM TAMBAH BRANCH & DAFTAR BRANCH */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* KOLOM KIRI: FORM TAMBAH BRANCH */}
        <div className="lg:col-span-5 2xl:col-span-4 space-y-4">
          <div className="bg-surface p-6 rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
            <div className="flex items-center gap-3 mb-1">
              <div className="w-9 h-9 bg-muted-surface border border-line rounded-lg flex items-center justify-center text-ink">
                <Plus className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-ink">Tambah Branch Baru</h3>
                <p className="text-xs text-muted">Cabang aktif akan tampil sebagai pilihan di form teknisi.</p>
              </div>
            </div>

            <form ref={formRef} onSubmit={handleCreate} className="space-y-4 mt-5">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-body">
                  Nama Branch / Area <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  name="name"
                  required
                  minLength={2}
                  maxLength={80}
                  disabled={creating}
                  placeholder="Contoh: Bekasi, Karawang, Cikarang..."
                  className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm outline-none transition-colors placeholder:text-faint disabled:opacity-50"
                />
              </div>

              <button
                type="submit"
                disabled={creating}
                className={`btn-tactile w-full py-2.5 px-4 bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-80 disabled:cursor-wait ${
                  creating ? 'btn-loading-sheen' : ''
                }`}
              >
                {creating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Menyimpan...
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" /> Tambah Branch
                  </>
                )}
              </button>
            </form>
          </div>

          {/* KARTU INFO GRUP DATA LAMA (PUSAT / SEBELUM MULTI-BRANCH) */}
          <div className="bg-subtle p-4 rounded-xl border border-line space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <Archive className="w-4 h-4 text-muted shrink-0" />
              <span>Pusat / Sebelum Multi-Branch</span>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Seluruh bon dan riwayat kas sebelum Mode Multi-Branch aktif tetap tersimpan terpisah di grup ini agar data lama tidak bercampur dengan cabang baru.
            </p>
            <div className="flex items-center gap-3 pt-1 text-xs font-semibold text-body tabular-nums">
              <span>{legacyExpenseCount} Bon</span>
              <span className="text-line-strong">/</span>
              <span>{legacyLedgerCount} Mutasi Kas</span>
            </div>
          </div>
        </div>

        {/* KOLOM KANAN: DAFTAR BRANCH */}
        <div className="lg:col-span-7 2xl:col-span-8">
          <div className="bg-surface rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] overflow-hidden">
            <div className="px-5 py-4 border-b border-line bg-subtle flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                <Building2 className="w-4 h-4 text-muted" /> Daftar Branch Terdaftar
              </h3>
              <span className="text-xs font-semibold text-muted tabular-nums">
                {activeBranchesCount} Aktif / {branches.length} Total
              </span>
            </div>

            {branches.length === 0 ? (
              <div className="p-12 text-center">
                <Building2 className="w-10 h-10 mx-auto text-faint mb-2.5" />
                <p className="text-ink font-semibold text-sm">Belum Ada Branch Terdaftar</p>
                <p className="text-muted text-xs mt-1">
                  Tambahkan cabang pertama Anda (misalnya <strong>Bekasi</strong> dan <strong>Karawang</strong>) melalui form di samping.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-line">
                {branches.map((branch) => {
                  const isEditing = editingId === branch.id;
                  const isBusy = busyId !== null;
                  const hasLinkedData =
                    branch.expenseCount > 0 || branch.ledgerCount > 0 || branch.payoutCount > 0;

                  return (
                    <div
                      key={branch.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-subtle/60 transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              maxLength={80}
                              autoFocus
                              className="flex-1 px-3 py-1.5 bg-surface border border-line-strong rounded-lg text-sm font-semibold text-ink outline-none focus:border-ink"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(branch.id)}
                              disabled={isBusy}
                              className="p-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-50"
                              title="Simpan"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              disabled={isBusy}
                              className="p-2 rounded-lg bg-surface hover:bg-muted-surface text-body border border-line-strong transition-colors"
                              title="Batal"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-bold text-ink text-sm">{branch.name}</p>
                              {branch.isActive ? (
                                <span className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/70">
                                  Aktif
                                </span>
                              ) : (
                                <span className="bg-muted-surface text-muted text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border border-line">
                                  Nonaktif
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted mt-1 tabular-nums">
                              {branch.expenseCount} Bon · {branch.ledgerCount} Mutasi Kas · {branch.payoutCount} Pencairan
                            </p>
                          </>
                        )}
                      </div>

                      {!isEditing && (
                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(branch.id);
                              setEditName(branch.name);
                            }}
                            disabled={isBusy}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-surface text-ink hover:bg-muted-surface border border-line-strong transition-colors inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <Edit2 className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleBranch(branch)}
                            disabled={isBusy}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1 disabled:opacity-50 ${
                              branch.isActive
                                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/80 border-amber-200 dark:border-amber-800/70'
                                : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 border-emerald-200 dark:border-emerald-800/70'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            {branch.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(branch)}
                            disabled={isBusy || hasLinkedData}
                            title={
                              hasLinkedData
                                ? 'Tidak bisa dihapus karena sudah memiliki riwayat bon/kas. Gunakan Nonaktifkan.'
                                : 'Hapus branch'
                            }
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1 disabled:opacity-40 ${
                              hasLinkedData
                                ? 'bg-muted-surface text-muted border-line cursor-not-allowed'
                                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/80 border-rose-200 dark:border-rose-800/70'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Hapus
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* KONFIRMASI TOGGLE MODE MULTI-BRANCH */}
      <ConfirmModal
        open={modeConfirmOpen}
        title={multiBranchEnabled ? 'Matikan Mode Multi-Branch?' : 'Aktifkan Mode Multi-Branch?'}
        subtitle={multiBranchEnabled ? 'Kembali ke mode satu divisi' : `${activeBranchesCount} branch aktif siap digunakan`}
        variant={multiBranchEnabled ? 'amber' : 'emerald'}
        confirmText={multiBranchEnabled ? 'Ya, Matikan Multi-Branch' : 'Ya, Aktifkan Multi-Branch'}
        loading={togglingMode}
        description={
          multiBranchEnabled ? (
            <p>
              Pilihan branch akan disembunyikan dari form teknisi dan operasional kembali ke mode satu divisi. Seluruh data bon dan kas per cabang sebelumnya <strong>tetap tersimpan aman</strong> dan dapat diakses kembali kapan saja jika mode dinyalakan lagi.
            </p>
          ) : (
            <p>
              Teknisi wajib memilih branch saat menginput bon baru. Saldo kas, approval, antrean cair, dan laporan Excel akan otomatis <strong>terpisah penuh per branch</strong>. Data lama sebelum hari ini tetap aman di grup <strong>Pusat / Sebelum Multi-Branch</strong>.
            </p>
          )
        }
        onConfirm={handleConfirmToggleMode}
        onClose={() => setModeConfirmOpen(false)}
      />

      {/* KONFIRMASI HAPUS BRANCH */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Branch Permanen?"
        subtitle={deleteTarget?.name}
        variant="danger"
        confirmText="Ya, Hapus Branch"
        loading={Boolean(deleteTarget && busyId === `delete-${deleteTarget.id}`)}
        description={
          <p>
            Anda yakin ingin menghapus branch <strong>{deleteTarget?.name}</strong>? Tindakan ini tidak dapat dibatalkan.
          </p>
        }
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
