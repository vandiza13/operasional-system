'use client';

import { useState, useMemo } from 'react';
import toast from 'react-hot-toast';
import EditUserModal from './EditUserModal';
import ConfirmModal from './ConfirmModal';
import ModalPortal from './ModalPortal';
import {
  Crown,
  UserCog,
  Wrench,
  Search,
  Inbox,
  Lock,
  Unlock,
  Edit2,
  Key,
  Trash2,
  Copy,
  Check,
  X,
} from 'lucide-react';

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  isLocked?: boolean;
  lockUntil?: Date | string | null;
  failedLoginAttempts?: number;
  createdAt: Date;
}

export default function UsersTable({
  users,
  editUserAction,
  resetPasswordAction,
  deleteUserAction,
  unlockUserAction,
  protectedEmails = []
}: {
  users: User[];
  editUserAction: (formData: FormData) => Promise<{ success: boolean; message?: string }>;
  resetPasswordAction: (formData: FormData) => Promise<{ success: boolean; message?: string }>;
  deleteUserAction: (formData: FormData) => Promise<{ success: boolean; message?: string }>;
  unlockUserAction: (formData: FormData) => Promise<{ success: boolean; message?: string }>;
  protectedEmails?: string[];
}) {
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [resetConfirmTarget, setResetConfirmTarget] = useState<{ user: User; generatedPwd: string } | null>(null);
  const [resetResultModal, setResetResultModal] = useState<{ userName: string; password: string } | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);

  const filteredUsers = useMemo(() => {
    if (!searchQuery.trim()) return users;
    const q = searchQuery.toLowerCase();
    return users.filter((u) => {
      const name = u.name.toLowerCase();
      const email = u.email.toLowerCase();
      const role = u.role.toLowerCase();
      return name.includes(q) || email.includes(q) || role.includes(q);
    });
  }, [users, searchQuery]);

  const handleEdit = async (formData: FormData) => {
    setLoading(`edit-${formData.get('id')}`);
    try {
      const result = await editUserAction(formData);
      if (result.success) {
        toast.success(result.message || 'Data pengguna berhasil diperbarui');
        setEditingUser(null);
      } else {
        toast.error(result.message || 'Gagal memperbarui pengguna');
      }
    } catch {
      toast.error('Gagal memperbarui pengguna');
    } finally {
      setLoading(null);
    }
  };

  const openResetPasswordConfirm = (u: User) => {
    const randomPassword = Math.random().toString(36).slice(-6) + Math.random().toString(36).slice(-4).toUpperCase();
    setResetConfirmTarget({ user: u, generatedPwd: randomPassword });
  };

  const handleConfirmResetPassword = async () => {
    if (!resetConfirmTarget) return;
    const { user, generatedPwd } = resetConfirmTarget;

    setLoading(`reset-${user.id}`);
    try {
      const formData = new FormData();
      formData.append('id', user.id);
      formData.append('newPassword', generatedPwd);
      const result = await resetPasswordAction(formData);
      if (result.success) {
        setResetConfirmTarget(null);
        setCopiedPwd(false);
        setResetResultModal({ userName: user.name, password: generatedPwd });
        toast.success('Password berhasil direset & kunci akun dibuka.');
      } else {
        toast.error(result.message || 'Gagal mereset password');
      }
    } catch {
      toast.error('Gagal mereset password');
    } finally {
      setLoading(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setLoading(`delete-${deleteTarget.id}`);
    try {
      const formData = new FormData();
      formData.append('id', deleteTarget.id);
      const result = await deleteUserAction(formData);
      if (result.success) {
        toast.success(result.message || 'Pengguna berhasil dihapus');
        setDeleteTarget(null);
      } else {
        toast.error(result.message || 'Gagal menghapus pengguna');
      }
    } catch {
      toast.error('Gagal menghapus pengguna');
    } finally {
      setLoading(null);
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

  const handleUnlock = async (id: string, name: string) => {
    setLoading(`unlock-${id}`);
    try {
      const formData = new FormData();
      formData.append('id', id);
      const result = await unlockUserAction(formData);
      if (result.success) {
        toast.success(`Akun ${name} berhasil dibuka kembali`);
      } else {
        toast.error(result.message || 'Gagal membuka kunci akun');
      }
    } catch {
      toast.error('Gagal membuka kunci akun');
    } finally {
      setLoading(null);
    }
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'SUPER_ADMIN':
        return (
          <span className="bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-md border border-rose-200 dark:border-rose-800/70 inline-flex items-center gap-1 w-fit">
            <Crown className="w-3 h-3" /> Super Admin
          </span>
        );
      case 'ADMIN':
        return (
          <span className="bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-md border border-blue-200 dark:border-blue-800/70 inline-flex items-center gap-1 w-fit">
            <UserCog className="w-3 h-3" /> Admin
          </span>
        );
      case 'TECHNICIAN':
        return (
          <span className="bg-muted-surface text-body text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-md border border-line inline-flex items-center gap-1 w-fit">
            <Wrench className="w-3 h-3" /> Teknisi
          </span>
        );
      default:
        return (
          <span className="bg-muted-surface text-body text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-md border border-line">
            {role}
          </span>
        );
    }
  };

  const isProtectedUser = (email: string) => protectedEmails.includes(email);

  return (
    <div className="bg-surface rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] overflow-hidden">
      {/* SEARCH BAR */}
      <div className="p-4 border-b border-line bg-subtle">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, email, atau role..."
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
          <p className="text-xs text-muted font-medium mt-2 tabular-nums">
            Menampilkan {filteredUsers.length} dari {users.length} user
          </p>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-subtle text-muted text-[11px] uppercase tracking-wider font-semibold border-b border-line">
              <th className="p-3.5 pl-5">Pengguna</th>
              <th className="p-3.5">Hak Akses</th>
              <th className="p-3.5 text-right pr-5">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filteredUsers.length === 0 ? (
              <tr>
                <td colSpan={3} className="p-14 text-center">
                  <Inbox className="w-10 h-10 mx-auto text-faint mb-2.5" />
                  <p className="text-ink font-semibold text-sm">User tidak ditemukan</p>
                  <p className="text-muted text-xs mt-1">Tambahkan pengguna baru menggunakan form di sebelah kiri.</p>
                </td>
              </tr>
            ) : (
              filteredUsers.map((u) => {
                const isTempLocked = Boolean(u.lockUntil && new Date(u.lockUntil) > new Date());
                const isAccountLocked = Boolean(u.isLocked || isTempLocked);

                return (
                  <tr key={u.id} className="hover:bg-subtle transition-colors">
                    <td className="p-3.5 pl-5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-ink text-sm">{u.name}</p>
                        {isProtectedUser(u.email) && (
                          <span className="bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-[10px] font-semibold px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800/70 inline-flex items-center" title="Akun terproteksi">
                            <Lock className="w-3 h-3" />
                          </span>
                        )}
                        {u.isLocked ? (
                          <span className="bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border border-rose-200 dark:border-rose-800/70 inline-flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" /> Terkunci
                          </span>
                        ) : isTempLocked ? (
                          <span className="bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800/70 inline-flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" /> Terkunci Sementara
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted mt-0.5">{u.email}</p>
                    </td>
                    <td className="p-3.5">
                      {getRoleBadge(u.role)}
                    </td>
                    <td className="p-3.5 text-right pr-5">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        {isAccountLocked && (
                          <button
                            type="button"
                            onClick={() => handleUnlock(u.id, u.name)}
                            disabled={loading !== null}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800/70 transition-colors disabled:opacity-50 inline-flex items-center gap-1"
                            title="Buka kunci akun pengguna ini"
                          >
                            <Unlock className="w-3 h-3" /> {loading === `unlock-${u.id}` ? '...' : 'Buka Kunci'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingUser(u)}
                          disabled={loading !== null}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-surface text-ink hover:bg-muted-surface border border-line-strong transition-colors disabled:opacity-50 inline-flex items-center gap-1"
                        >
                          <Edit2 className="w-3 h-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => openResetPasswordConfirm(u)}
                          disabled={loading !== null}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/80 border border-amber-200 dark:border-amber-800/70 transition-colors disabled:opacity-50 inline-flex items-center gap-1"
                        >
                          <Key className="w-3 h-3" /> Reset
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(u)}
                          disabled={loading !== null || isProtectedUser(u.email)}
                          title={isProtectedUser(u.email) ? 'Akun terproteksi tidak dapat dihapus' : 'Hapus user'}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 inline-flex items-center gap-1 border ${
                            isProtectedUser(u.email)
                              ? 'bg-muted-surface text-muted border-line cursor-not-allowed'
                              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:bg-rose-950/75 dark:hover:bg-rose-950/80 border-rose-200 dark:border-rose-800/70'
                          }`}
                        >
                          {isProtectedUser(u.email) ? <><Lock className="w-3 h-3" /> Terproteksi</> : <><Trash2 className="w-3 h-3" /> Hapus</>}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {editingUser && (
        <EditUserModal
          user={editingUser}
          onClose={() => setEditingUser(null)}
          onSubmit={handleEdit}
        />
      )}

      {/* KONFIRMASI RESET PASSWORD */}
      <ConfirmModal
        open={Boolean(resetConfirmTarget)}
        title="Reset Password User?"
        subtitle={resetConfirmTarget?.user.name}
        variant="amber"
        confirmText="Ya, Reset Password"
        loading={Boolean(resetConfirmTarget && loading === `reset-${resetConfirmTarget.user.id}`)}
        description={
          <p>
            Password untuk <strong>{resetConfirmTarget?.user.name}</strong> akan direset menjadi{' '}
            <code className="px-2 py-0.5 rounded bg-muted-surface text-ink font-mono text-xs border border-line">
              {resetConfirmTarget?.generatedPwd}
            </code>{' '}
            dan kunci akun (jika ada) otomatis dibuka.
          </p>
        }
        onConfirm={handleConfirmResetPassword}
        onClose={() => setResetConfirmTarget(null)}
      />

      {/* HASIL PASSWORD BARU DENGAN TOMBOL SALIN */}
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
                  <p className="text-xs text-muted mt-0.5">{resetResultModal.userName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setResetResultModal(null)}
                  className="p-1.5 text-muted hover:text-ink hover:bg-muted-surface rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                <p className="text-sm text-body">
                  Salin password sementara di bawah ini dan kirimkan secara aman kepada pengguna:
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
                    {copiedPwd ? <><Check className="w-3.5 h-3.5" /> Tersalin</> : <><Copy className="w-3.5 h-3.5" /> Salin</>}
                  </button>
                </div>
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

      {/* KONFIRMASI HAPUS USER */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Akun Pengguna?"
        subtitle={deleteTarget?.email}
        variant="danger"
        confirmText="Ya, Hapus User"
        loading={Boolean(deleteTarget && loading === `delete-${deleteTarget.id}`)}
        description={
          <p>
            Anda yakin ingin menghapus akun <strong>{deleteTarget?.name}</strong>? Tindakan ini tidak dapat dibatalkan.
          </p>
        }
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
