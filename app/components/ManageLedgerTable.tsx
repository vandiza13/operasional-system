'use client';

import React, { useState, useMemo } from 'react';
import toast from 'react-hot-toast';
import { addLedgerEntry, deleteLedgerEntry, updateLedgerEntry } from '@/app/actions/ledger';
import { Search, Plus, X, ChevronLeft, ChevronRight, Edit2, Trash2 } from 'lucide-react';
import ModalPortal from './ModalPortal';
import ConfirmModal from './ConfirmModal';
import { formatThousandsID, parseDigitsOnly } from '@/lib/date-wib';

type LedgerEntry = {
  id: string;
  type: string;
  amount: string;
  balance: string;
  description: string;
  createdAt: Date;
  payoutBatchId: string | null;
  admin: { name: string };
};

export default function ManageLedgerTable({
  ledgers,
  currentBalance,
  multiBranchEnabled = false,
  branchParam = null,
  branchName,
}: {
  ledgers: LedgerEntry[];
  currentBalance: number;
  multiBranchEnabled?: boolean;
  branchParam?: string | null;
  branchName?: string;
}) {
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LedgerEntry | null>(null);
  const [isAddingMode, setIsAddingMode] = useState(false);
  const [addAmount, setAddAmount] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingLedger, setEditingLedger] = useState<LedgerEntry | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 20;

  const filteredLedgers = useMemo(() => {
    const sorted = [...ledgers].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    if (!searchQuery.trim()) return sorted;
    const q = searchQuery.toLowerCase();
    return sorted.filter((l) => {
      const desc = l.description?.toLowerCase() || '';
      const admin = l.admin?.name?.toLowerCase() || '';
      const type = l.type === 'TOP_UP' ? 'debit masuk top up' : 'kredit keluar';
      const amount = String(l.amount);
      return desc.includes(q) || admin.includes(q) || type.includes(q) || amount.includes(q);
    });
  }, [ledgers, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredLedgers.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedLedgers = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredLedgers.slice(start, start + PAGE_SIZE);
  }, [filteredLedgers, safePage]);

  const handleDeleteClick = (ledger: LedgerEntry) => {
    if (ledger.payoutBatchId) {
      toast.error('Gagal: Entri Kredit ini adalah hasil pencairan Bon otomatis. Gunakan menu "Kelola Bon" untuk membatalkannya.');
      return;
    }
    setDeleteTarget(ledger);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;

    setIsDeleting(targetId);
    const result = await deleteLedgerEntry(targetId);
    setIsDeleting(null);

    if (result.success) {
      toast.success(result.message);
      setDeleteTarget(null);
    } else {
      toast.error(result.message);
    }
  };

  const handleCreateTopUp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!addAmount || Number(addAmount) <= 0) {
      toast.error('Nominal harus lebih dari Rp 0');
      return;
    }
    setIsSubmitting(true);

    const formData = new FormData(e.currentTarget);
    formData.set('amount', addAmount);
    if (multiBranchEnabled && branchParam) {
      formData.set('branchId', branchParam);
    }
    const result = await addLedgerEntry(formData);

    setIsSubmitting(false);

    if (result.success) {
      toast.success(result.message);
      setAddAmount('');
      setIsAddingMode(false);
    } else {
      toast.error(result.message);
    }
  };

  const handleUpdateLedger = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editAmount || Number(editAmount) <= 0) {
      toast.error('Nominal harus lebih dari Rp 0');
      return;
    }
    setIsUpdating(true);

    const formData = new FormData(e.currentTarget);
    formData.set('amount', editAmount);
    const result = await updateLedgerEntry(formData);

    setIsUpdating(false);

    if (result.success) {
      toast.success(result.message);
      setEditingLedger(null);
    } else {
      toast.error(result.message);
    }
  };

  const formatRp = (angkaStr: string | number) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(Number(angkaStr));

  const formatDate = (dateValue: any) => {
    const d = new Date(dateValue);
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta'
    }).format(d) + ' WIB';
  };

  return (
    <div className="space-y-5">

      {/* HEADER ACTION AREA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <h3 className="text-base font-bold text-ink">Log Transaksi Kas</h3>
          <p className="text-xs text-muted mt-0.5 tabular-nums">
            Total {filteredLedgers.length} riwayat tercatat (Saldo aktual: {formatRp(currentBalance)})
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsAddingMode(true)}
          className="px-4 py-2 bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" /> Tambah Saldo (Top-Up)
        </button>
      </div>

      {/* SEARCH BAR */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
          placeholder="Cari berdasarkan deskripsi, admin, tipe transaksi, atau nominal..."
          className="w-full pl-10 pr-10 py-2.5 bg-surface border border-line-strong rounded-lg text-sm text-ink placeholder:text-faint outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => { setSearchQuery(''); setCurrentPage(1); }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {searchQuery && (
        <p className="text-xs text-muted font-medium tabular-nums">
          Menampilkan {filteredLedgers.length} dari {ledgers.length} data
        </p>
      )}

      {/* MOBILE CARDS VIEW */}
      <div className="md:hidden space-y-3">
        {paginatedLedgers.length === 0 ? (
          <div className="p-10 text-center text-muted text-sm bg-subtle rounded-xl border border-line">
            Buku kas masih kosong.
          </div>
        ) : paginatedLedgers.map((ledger) => (
          <div key={ledger.id} className="bg-surface rounded-xl border border-line p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                {ledger.type === 'TOP_UP' ? (
                  <span className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider border border-emerald-200 dark:border-emerald-800/70">
                    DEBIT (MASUK)
                  </span>
                ) : (
                  <span className="bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider border border-amber-200 dark:border-amber-800/70">
                    KREDIT (KELUAR)
                  </span>
                )}
                <p className="text-xs text-muted mt-1.5 tabular-nums">
                  {formatDate(ledger.createdAt)} / {ledger.admin?.name || '-'}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className={`text-sm font-bold ${ledger.type === 'TOP_UP' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                  {ledger.type === 'TOP_UP' ? '+' : '-'} {formatRp(ledger.amount)}
                </p>
                <p className="text-xs text-body font-semibold mt-0.5">Saldo: {formatRp(ledger.balance)}</p>
              </div>
            </div>
            <p className="text-xs text-ink leading-relaxed">{ledger.description}</p>
            {!ledger.payoutBatchId && (
              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => {
                    setEditingLedger(ledger);
                    setEditAmount(String(Math.round(Number(ledger.amount))));
                  }}
                  className="px-3 py-1.5 rounded-lg bg-surface hover:bg-muted-surface text-ink border border-line-strong text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Edit2 className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteClick(ledger)}
                  disabled={isDeleting === ledger.id}
                  className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:bg-rose-950/75 dark:hover:bg-rose-950/80 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/70 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Hapus
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* DESKTOP TABLE DATA */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-left text-sm">
          <thead className="bg-subtle text-muted uppercase text-[11px] font-semibold tracking-wider border-b border-line">
            <tr>
              <th className="px-4 py-3.5">Tgl Transaksi</th>
              <th className="px-4 py-3.5">Sifat Transaksi</th>
              <th className="px-4 py-3.5">Deskripsi / Keterangan</th>
              <th className="px-4 py-3.5">Admin</th>
              <th className="px-4 py-3.5 text-right">Nominal</th>
              <th className="px-4 py-3.5 text-right border-l border-line">Saldo Aktual</th>
              <th className="px-4 py-3.5 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line text-body">
            {paginatedLedgers.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-12 text-center text-muted text-sm">
                  Buku kas masih kosong.
                </td>
              </tr>
            ) : paginatedLedgers.map((ledger) => (
              <tr key={ledger.id} className="hover:bg-subtle transition-colors">
                <td className="px-4 py-3 text-xs text-muted whitespace-nowrap tabular-nums">
                  {formatDate(ledger.createdAt)}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {ledger.type === 'TOP_UP' ? (
                    <span className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider border border-emerald-200 dark:border-emerald-800/70">
                      DEBIT (MASUK)
                    </span>
                  ) : (
                    <span className="bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider border border-amber-200 dark:border-amber-800/70">
                      KREDIT (KELUAR)
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-sm max-w-[260px] truncate text-ink" title={ledger.description}>
                  {ledger.description}
                  {ledger.payoutBatchId && (
                    <span className="ml-2 bg-muted-surface text-muted border border-line px-1.5 py-0.5 rounded text-[10px] font-semibold">
                      Otomatis
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs font-medium text-body">{ledger.admin?.name || '-'}</td>

                <td className={`px-4 py-3 font-bold text-right whitespace-nowrap tabular-nums ${
                  ledger.type === 'TOP_UP' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                }`}>
                  {ledger.type === 'TOP_UP' ? '+' : '-'} {formatRp(ledger.amount)}
                </td>

                <td className="px-4 py-3 font-bold text-ink text-right border-l border-line bg-subtle whitespace-nowrap tabular-nums">
                  {formatRp(ledger.balance)}
                </td>

                <td className="px-4 py-3 text-center space-x-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLedger(ledger);
                      setEditAmount(String(Math.round(Number(ledger.amount))));
                    }}
                    disabled={!!ledger.payoutBatchId}
                    className="inline-flex items-center justify-center p-2 bg-surface hover:bg-muted-surface text-body hover:text-ink rounded-lg transition-colors border border-line disabled:opacity-35 disabled:cursor-not-allowed"
                    title={ledger.payoutBatchId ? 'Laporan otomatis tidak dapat diedit.' : 'Edit Transaksi Ini'}
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteClick(ledger)}
                    disabled={isDeleting === ledger.id || !!ledger.payoutBatchId}
                    className="inline-flex items-center justify-center p-2 bg-surface hover:bg-rose-50 dark:bg-rose-950/50 dark:hover:bg-rose-950/50 text-body hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300 rounded-lg transition-colors border border-line hover:border-rose-200 dark:border-rose-800/70 dark:hover:border-rose-800/70 disabled:opacity-35 disabled:cursor-not-allowed"
                    title={ledger.payoutBatchId ? 'Hanya mutasi manual yang bisa dihapus di halaman ini.' : 'Hapus Mutasi Kas'}
                  >
                    {isDeleting === ledger.id ? (
                      <div className="w-4 h-4 rounded-full border-2 border-line-strong border-t-rose-600 animate-spin" />
                    ) : (
                      <Trash2 className="w-4 h-4" />
                    )}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* PAGINATION */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2 text-xs text-muted">
          <span className="font-medium tabular-nums">
            Halaman <strong className="text-ink">{safePage}</strong> dari <strong className="text-ink">{totalPages}</strong> ({filteredLedgers.length} riwayat)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="px-3 py-2 rounded-lg bg-surface border border-line-strong text-ink hover:bg-muted-surface font-semibold disabled:opacity-40 inline-flex items-center gap-1 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" /> Sebelumnya
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-2 rounded-lg bg-surface border border-line-strong text-ink hover:bg-muted-surface font-semibold disabled:opacity-40 inline-flex items-center gap-1 transition-colors"
            >
              Selanjutnya <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* CREATE TOP UP MODAL */}
      {isAddingMode && (
        <ModalPortal onClose={isSubmitting ? undefined : () => setIsAddingMode(false)}>
          <div
            onClick={() => { if (!isSubmitting) setIsAddingMode(false); }}
            className="luxury-backdrop-in fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl w-full max-w-md shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-[0_20px_50px_rgba(20,20,19,0.16)] flex flex-col max-h-[90dvh] overflow-hidden"
            >
              <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-line-strong" />
              </div>
              <div className="px-5 sm:px-6 pt-3 pb-4 sm:py-4 border-b border-line flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-base font-bold text-ink">
                    Top-Up Saldo Kas{multiBranchEnabled && branchName ? ` — ${branchName}` : ''}
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    {multiBranchEnabled && branchName
                      ? `Dana masuk dicatat khusus ke Buku Kas ${branchName}.`
                      : 'Tambahkan dana kas operasional baru.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddingMode(false)}
                  className="p-1.5 text-muted hover:text-ink rounded-lg hover:bg-muted-surface transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 flex-1 overflow-y-auto custom-scrollbar">
                <form id="addLedgerForm" onSubmit={handleCreateTopUp} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-body mb-1.5">Nominal Dana Masuk (Rp)</label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted font-semibold text-sm">Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={formatThousandsID(addAmount)}
                        onChange={(e) => setAddAmount(parseDigitsOnly(e.target.value))}
                        name="amount"
                        required
                        disabled={isSubmitting}
                        placeholder="1.500.000"
                        className="w-full pl-10 pr-4 py-2.5 border border-line-strong bg-surface rounded-lg text-ink font-bold text-lg tabular-nums outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors placeholder:text-faint disabled:opacity-50"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-body mb-1.5">Deskripsi / Sumber Dana</label>
                    <textarea
                      name="description"
                      required
                      rows={3}
                      disabled={isSubmitting}
                      placeholder="Contoh: Dana bulanan PT dari Rekening BCA"
                      className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors resize-none disabled:opacity-50 placeholder:text-faint"
                    />
                  </div>
                </form>
              </div>

              <div className="px-5 sm:px-6 pt-3.5 pb-safe-lg sm:py-4 border-t border-line bg-subtle shrink-0">
                <button
                  type="submit"
                  form="addLedgerForm"
                  disabled={isSubmitting}
                  className={`btn-tactile w-full h-12 sm:h-auto sm:py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl sm:rounded-lg transition-colors disabled:opacity-80 flex items-center justify-center gap-2 ${
                    isSubmitting ? 'btn-loading-sheen' : ''
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                      Menyimpan Data...
                    </>
                  ) : (
                    'Simpan Dana ke Buku Kas'
                  )}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* EDIT LEDGER MODAL */}
      {editingLedger && (
        <ModalPortal onClose={isUpdating ? undefined : () => setEditingLedger(null)}>
          <div
            onClick={() => { if (!isUpdating) setEditingLedger(null); }}
            className="luxury-backdrop-in fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl w-full max-w-md shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-[0_20px_50px_rgba(20,20,19,0.16)] flex flex-col max-h-[90dvh] overflow-hidden"
            >
              <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-line-strong" />
              </div>
              <div className="px-5 sm:px-6 pt-3 pb-4 sm:py-4 border-b border-line flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-base font-bold text-ink">Edit Transaksi Kas</h3>
                  <p className="text-xs text-muted mt-0.5 tabular-nums">ID: {editingLedger.id.substring(0, 8)}...</p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingLedger(null)}
                  className="p-1.5 text-muted hover:text-ink rounded-lg hover:bg-muted-surface transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 flex-1 overflow-y-auto custom-scrollbar">
                <form id="editLedgerForm" onSubmit={handleUpdateLedger} className="space-y-4">
                  <input type="hidden" name="id" value={editingLedger.id} />

                  <div>
                    <label className="block text-xs font-semibold text-body mb-1.5">Koreksi Nominal (Rp)</label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted font-semibold text-sm">Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={formatThousandsID(editAmount)}
                        onChange={(e) => setEditAmount(parseDigitsOnly(e.target.value))}
                        name="amount"
                        disabled={isUpdating}
                        required
                        className="w-full pl-10 pr-4 py-2.5 border border-line-strong bg-surface rounded-lg text-ink font-bold text-lg tabular-nums outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors disabled:opacity-50"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-body mb-1.5">Revisi Deskripsi Dana</label>
                    <textarea
                      name="description"
                      required
                      rows={3}
                      defaultValue={editingLedger.description}
                      disabled={isUpdating}
                      className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors resize-none disabled:opacity-50"
                    />
                  </div>
                </form>
              </div>

              <div className="px-5 sm:px-6 pt-3.5 pb-safe-lg sm:py-4 border-t border-line bg-subtle grid grid-cols-2 gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingLedger(null)}
                  disabled={isUpdating}
                  className="btn-tactile w-full h-12 sm:h-auto sm:py-2.5 px-4 bg-surface hover:bg-muted-surface text-ink border border-line-strong text-sm font-semibold rounded-xl sm:rounded-lg transition-colors disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  form="editLedgerForm"
                  disabled={isUpdating}
                  className={`btn-tactile w-full h-12 sm:h-auto sm:py-2.5 px-4 bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-sm font-semibold rounded-xl sm:rounded-lg transition-colors disabled:opacity-80 flex items-center justify-center gap-2 ${
                    isUpdating ? 'btn-loading-sheen' : ''
                  }`}
                >
                  {isUpdating ? (
                    <>
                      <div className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    'Simpan'
                  )}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Transaksi Kas?"
        subtitle={deleteTarget ? `${formatRp(deleteTarget.amount)} / ${deleteTarget.description}` : undefined}
        variant="danger"
        confirmText="Ya, Hapus Permanen"
        loading={Boolean(deleteTarget && isDeleting === deleteTarget.id)}
        description={
          <p>
            Apakah Anda yakin ingin menghapus data suntikan kas ini secara permanen? Seluruh sisa saldo kas setelah baris ini akan otomatis dikalkulasi ulang.
          </p>
        }
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />

    </div>
  );
}
