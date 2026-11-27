'use client'

import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { Trash2, BarChart3, XCircle, AlertTriangle, RefreshCw, Loader2 } from 'lucide-react';
import ConfirmModal from '@/app/components/ConfirmModal';

interface DatabaseStatus {
  success: boolean;
  statistics?: {
    total_users: number;
    total_expenses: number;
  };
  users?: Array<{ id: string; name: string; email: string; role: string }>;
  message?: string;
  deletedRecords?: {
    users: number;
    expenses: number;
    attachments: number;
    categories: number;
    ledgers: number;
    payouts: number;
  };
}

export default function ResetPage() {
  const [status, setStatus] = useState<DatabaseStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [wipeModalOpen, setWipeModalOpen] = useState(false);

  useEffect(() => {
    checkStatus();
  }, []);

  const checkStatus = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/reset');
      const data = await res.json();
      setStatus(data);
    } catch (error) {
      console.error('Error checking status:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleWipeDatabase = async () => {
    if (!confirmed) return;

    setLoading(true);
    try {
      const res = await fetch('/api/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'WIPE_ALL_DATA' })
      });
      const data = await res.json();

      if (data.success) {
        toast.success('Database berhasil dihapus total');
      } else {
        toast.error(data.message || 'Gagal menghapus database');
      }

      setWipeModalOpen(false);
      setConfirmed(false);
      checkStatus();
    } catch (error) {
      toast.error('Error: ' + String(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">

      {/* HEADER PAGE */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <Trash2 className="w-6 h-6 text-rose-700 dark:text-rose-400" /> Manajemen Database
          </h2>
          <p className="text-sm text-body mt-1">
            Panel kontrol untuk monitoring dan reset database sistem.
          </p>
        </div>
      </div>

      {/* Status Card */}
      <div className="bg-surface rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] p-6">
        <div className="flex items-center gap-2.5 mb-5">
          <span className="w-9 h-9 bg-muted-surface border border-line rounded-lg flex items-center justify-center text-ink">
            <BarChart3 className="w-4 h-4" />
          </span>
          <h3 className="text-base font-bold text-ink">Status Database</h3>
        </div>

        {loading && status === null ? (
          <div className="flex items-center justify-center py-12 gap-2.5 text-muted">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-sm font-medium">Memuat status database...</span>
          </div>
        ) : status?.success ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-subtle p-4 rounded-xl border border-line">
                <p className="text-xs font-semibold text-muted uppercase tracking-wider mb-1">Total User</p>
                <p className="text-3xl font-bold text-ink tabular-nums">{status.statistics?.total_users || 0}</p>
              </div>
              <div className="bg-subtle p-4 rounded-xl border border-line">
                <p className="text-xs font-semibold text-muted uppercase tracking-wider mb-1">Total Expenses</p>
                <p className="text-3xl font-bold text-ink tabular-nums">{status.statistics?.total_expenses || 0}</p>
              </div>
            </div>

            {status.users && status.users.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-muted uppercase tracking-wider mb-2.5">Pengguna di Database</h4>
                <div className="bg-surface rounded-xl border border-line overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="bg-subtle text-muted text-[11px] font-semibold uppercase tracking-wider border-b border-line">
                        <th className="p-3.5">Nama</th>
                        <th className="p-3.5">Email</th>
                        <th className="p-3.5">Role</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {status.users.map((user) => (
                        <tr key={user.id} className="hover:bg-subtle transition-colors">
                          <td className="p-3.5 font-semibold text-ink">{user.name}</td>
                          <td className="p-3.5 text-body text-xs">{user.email}</td>
                          <td className="p-3.5">
                            <span className={`text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ${
                              user.role === 'SUPER_ADMIN'
                                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/70'
                                : user.role === 'ADMIN'
                                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/70'
                                  : 'bg-muted-surface text-body border-line'
                            }`}>
                              {user.role}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 rounded-xl">
            <p className="text-rose-800 dark:text-rose-300 font-semibold text-sm flex items-center gap-2">
              <XCircle className="w-4 h-4" /> Error: {status?.message}
            </p>
          </div>
        )}
      </div>

      {/* Wipe Database Card */}
      <div className="bg-rose-50/70 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-800/70 p-6">
        <div className="flex items-center gap-2.5 mb-3">
          <span className="w-9 h-9 bg-rose-100 dark:bg-rose-950/75 border border-rose-200 dark:border-rose-800/70 rounded-lg flex items-center justify-center text-rose-700 dark:text-rose-400">
            <AlertTriangle className="w-4 h-4" />
          </span>
          <h3 className="text-base font-bold text-rose-900 dark:text-rose-200">Zona Bahaya: Hapus Database</h3>
        </div>

        <p className="text-sm text-rose-800 dark:text-rose-300 mb-5 leading-relaxed">
          Tindakan ini akan <strong>MENGHAPUS</strong> seluruh user, expenses, lampiran foto, kategori, buku kas, dan payout batch. Proses ini tidak dapat dibatalkan.
        </p>

        <div className="mb-5">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              disabled={loading}
              className="w-4 h-4 rounded accent-rose-600"
            />
            <span className="text-sm text-rose-900 dark:text-rose-200 font-medium">
              Saya mengerti ini akan menghapus semua data secara permanen
            </span>
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={() => setWipeModalOpen(true)}
            disabled={!confirmed || loading}
            className={`px-5 py-2.5 rounded-lg font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2 ${
              confirmed && !loading
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-line text-faint cursor-not-allowed'
            }`}
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Memproses...
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4" /> Hapus Semua Data
              </>
            )}
          </button>

          <button
            type="button"
            onClick={checkStatus}
            disabled={loading}
            className="px-5 py-2.5 rounded-lg font-semibold text-sm bg-surface hover:bg-muted-surface text-ink border border-line-strong transition-colors inline-flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh Status
          </button>
        </div>
      </div>

      <ConfirmModal
        open={wipeModalOpen}
        title="Hapus Seluruh Database?"
        subtitle="Tindakan Kritis & Permanen"
        variant="danger"
        confirmText="Ya, Hapus Semua Data"
        loading={loading}
        description={
          <p>
            Seluruh data user, klaim bon, foto bukti, kategori, buku kas, dan batch pencairan akan dihapus <strong>PERMANEN</strong> dan tidak dapat dikembalikan.
          </p>
        }
        onConfirm={handleWipeDatabase}
        onClose={() => setWipeModalOpen(false)}
      />
    </div>
  );
}
