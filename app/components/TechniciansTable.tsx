'use client';

import { useState, useMemo } from 'react';
import toast from 'react-hot-toast';
import EditTechnicianModal from './EditTechnicianModal';
import ConfirmModal from './ConfirmModal';
import ModalPortal from './ModalPortal';
import {
  Search,
  Wrench,
  IdCard,
  Smartphone,
  Mail,
  Edit2,
  Key,
  Lock,
  Unlock,
  Copy,
  Check,
  X,
} from 'lucide-react';

interface Technician {
  id: string;
  name: string;
  email: string;
  nik: string | null;
  phone: string | null;
  position: string | null;
  isLocked?: boolean;
  lockUntil?: Date | string | null;
  failedLoginAttempts?: number;
  createdAt: Date;
}

export default function TechniciansTable({
  technicians,
  editTechnicianAction,
  resetPasswordAction,
  unlockTechnicianAction,
}: {
  technicians: Technician[];
  editTechnicianAction: (formData: FormData) => Promise<{ success: boolean; message?: string } | void>;
  resetPasswordAction: (
    formData: FormData
  ) => Promise<{ success: boolean; message?: string; generatedPassword?: string } | void>;
  unlockTechnicianAction: (formData: FormData) => Promise<{ success: boolean; message?: string }>;
}) {
  const [editingTechnician, setEditingTechnician] = useState<Technician | null>(null);
  const [resetTarget, setResetTarget] = useState<Technician | null>(null);
  const [resetResultModal, setResetResultModal] = useState<{ techName: string; password: string } | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const filteredTechnicians = useMemo(() => {
    if (!searchQuery.trim()) return technicians;
    const q = searchQuery.toLowerCase();
    return technicians.filter((t) => {
      const name = t.name.toLowerCase();
      const nik = t.nik?.toLowerCase() || '';
      const email = t.email.toLowerCase();
      const phone = t.phone?.toLowerCase() || '';
      const position = t.position?.toLowerCase() || '';
      return name.includes(q) || nik.includes(q) || email.includes(q) || phone.includes(q) || position.includes(q);
    });
  }, [technicians, searchQuery]);

  const handleEdit = async (formData: FormData) => {
    const result = await editTechnicianAction(formData);
    if (result && !result.success) {
      toast.error(result.message || 'Gagal memperbarui data teknisi');
    } else {
      toast.success(result?.message || 'Data teknisi berhasil diperbarui');
    }
  };

  const handleConfirmReset = async () => {
    if (!resetTarget) return;
    const targetName = resetTarget.name;
    const formData = new FormData();
    formData.append('id', resetTarget.id);
    setLoadingId(`reset-${resetTarget.id}`);
    try {
      const result = await resetPasswordAction(formData);
      if (result && !result.success) {
        toast.error(result.message || 'Gagal mereset password');
      } else {
        setResetTarget(null);
        setCopiedPwd(false);
        if (result?.generatedPassword) {
          setResetResultModal({ techName: targetName, password: result.generatedPassword });
        }
        toast.success(result?.message || 'Password sementara baru berhasil dibuat & kunci akun dibuka.');
      }
    } catch {
      toast.error('Gagal mereset password teknisi');
    } finally {
      setLoadingId(null);
    }
  };

  const handleCopyResetPwd = async () => {
    if (!resetResultModal) return;
    try {
      await navigator.clipboard.writeText(resetResultModal.password);
      setCopiedPwd(true);
      toast.success('Password disalin ke clipboard');
    } catch {
      toast.error('Gagal menyalin otomatis, silakan salin manual.');
    }
  };

  const handleUnlock = async (technicianId: string, technicianName: string) => {
    setLoadingId(`unlock-${technicianId}`);
    try {
      const formData = new FormData();
      formData.append('id', technicianId);
      const result = await unlockTechnicianAction(formData);
      if (result.success) {
        toast.success(`Akun ${technicianName} berhasil dibuka kembali`);
      } else {
        toast.error(result.message || 'Gagal membuka kunci akun');
      }
    } catch {
      toast.error('Terjadi kesalahan saat membuka kunci akun');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <>
      {/* SEARCH BAR */}
      <div className="relative mb-4">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari nama, NIK, email, HP, atau jabatan..."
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
        <p className="text-xs text-muted font-medium mb-4 tabular-nums">
          Menampilkan {filteredTechnicians.length} dari {technicians.length} teknisi
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-4">
        {filteredTechnicians.map((tech) => {
          const isTempLocked = Boolean(tech.lockUntil && new Date(tech.lockUntil) > new Date());
          const isAccountLocked = Boolean(tech.isLocked || isTempLocked);

          return (
            <div
              key={tech.id}
              className={`bg-surface p-5 rounded-xl border shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-col justify-between ${
                tech.isLocked
                  ? 'border-rose-300 dark:border-rose-700/80'
                  : isTempLocked
                    ? 'border-amber-300 dark:border-amber-700/80'
                    : 'border-line'
              }`}
            >
              <div>
                <div className="flex justify-between items-start gap-2 mb-3">
                  <div className="w-10 h-10 bg-muted-surface rounded-lg flex items-center justify-center border border-line text-ink">
                    <Wrench className="w-4 h-4" />
                  </div>
                  {tech.isLocked ? (
                    <span className="bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-md border border-rose-200 dark:border-rose-800/70 inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Terkunci
                    </span>
                  ) : isTempLocked ? (
                    <span className="bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-md border border-amber-200 dark:border-amber-800/70 inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Terkunci Sementara
                    </span>
                  ) : (
                    <span className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800/70">
                      Aktif
                    </span>
                  )}
                </div>
                <h4 className="font-bold text-ink text-base leading-tight">{tech.name}</h4>
                <p className="text-xs font-medium text-muted mt-0.5">{tech.position || 'Teknisi Umum'}</p>
              </div>

              <div className="mt-4 pt-3.5 border-t border-line space-y-2 text-xs text-body">
                <div className="flex items-center gap-2 tabular-nums">
                  <IdCard className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>{tech.nik || 'Belum ada NIK'}</span>
                </div>
                <div className="flex items-center gap-2 tabular-nums">
                  <Smartphone className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span>{tech.phone || 'Belum ada No. HP'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span className="truncate">{tech.email}</span>
                </div>
              </div>

              {/* ACTION BUTTONS */}
              <div className="mt-4 pt-3.5 border-t border-line flex flex-wrap gap-2">
                {isAccountLocked && (
                  <button
                    type="button"
                    onClick={() => handleUnlock(tech.id, tech.name)}
                    disabled={loadingId !== null}
                    className="w-full py-2 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800/70 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    {loadingId === `unlock-${tech.id}` ? 'Membuka Kunci...' : 'Buka Kunci Akun'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingTechnician(tech)}
                  disabled={loadingId !== null}
                  className="flex-1 py-2 rounded-lg text-xs font-semibold bg-surface text-ink hover:bg-muted-surface border border-line-strong transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                >
                  <Edit2 className="w-3.5 h-3.5" /> Edit
                </button>

                <button
                  type="button"
                  onClick={() => setResetTarget(tech)}
                  disabled={loadingId !== null}
                  className="flex-1 py-2 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/80 border border-amber-200 dark:border-amber-800/70 transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                  title="Reset password dengan password sementara acak"
                >
                  <Key className="w-3.5 h-3.5" /> {loadingId === `reset-${tech.id}` ? '...' : 'Reset'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {editingTechnician && (
        <EditTechnicianModal
          technician={editingTechnician}
          onClose={() => setEditingTechnician(null)}
          onSave={handleEdit}
        />
      )}

      <ConfirmModal
        open={Boolean(resetTarget)}
        title="Reset Password Teknisi?"
        subtitle={resetTarget?.name}
        variant="amber"
        confirmText="Ya, Buat Password Baru"
        loading={Boolean(resetTarget && loadingId === `reset-${resetTarget.id}`)}
        description={
          <p>
            Sistem akan membuatkan <strong>password sementara acak (12 karakter)</strong> baru untuk{' '}
            <strong>{resetTarget?.name}</strong> dan otomatis membuka kunci akun (jika terkunci).
          </p>
        }
        onConfirm={handleConfirmReset}
        onClose={() => setResetTarget(null)}
      />

      {/* HASIL PASSWORD SEMENTARA BARU DENGAN TOMBOL SALIN */}
      {resetResultModal && (
        <ModalPortal onClose={() => setResetResultModal(null)}>
          <div
            onClick={() => setResetResultModal(null)}
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-stone-950/50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-surface border border-line rounded-2xl w-full max-w-md shadow-[0_20px_50px_rgba(20,20,19,0.16)] overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-line flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-ink">Password Berhasil Direset</h3>
                  <p className="text-xs text-muted mt-0.5">{resetResultModal.techName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setResetResultModal(null)}
                  className="p-1.5 text-muted hover:text-ink hover:bg-muted-surface rounded-lg transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                <p className="text-sm text-body">
                  Salin password sementara di bawah ini dan kirimkan secara aman kepada teknisi (password hanya ditampilkan sekali):
                </p>
                <div className="flex items-center gap-2 bg-subtle border border-line-strong rounded-xl p-3">
                  <code className="flex-1 text-ink font-mono font-bold text-base tracking-wider select-all">
                    {resetResultModal.password}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyResetPwd}
                    className="px-3 py-2 rounded-lg bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
                  >
                    {copiedPwd ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Salin
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-muted">
                  Sarankan teknisi untuk segera mengganti password melalui menu Profil setelah login.
                </p>
              </div>
              <div className="px-6 py-4 border-t border-line bg-subtle">
                <button
                  type="button"
                  onClick={() => setResetResultModal(null)}
                  className="w-full py-2.5 rounded-lg bg-surface hover:bg-muted-surface text-ink border border-line-strong font-semibold text-sm transition-colors"
                >
                  Selesai
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
}
