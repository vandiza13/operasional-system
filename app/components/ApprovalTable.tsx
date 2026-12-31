'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { AnimatePresence, m } from 'motion/react';
import toast from 'react-hot-toast';
import { LUXURY_EASE, LUXURY_SPRING } from './MotionPrimitives';
import {
  CheckCircle2,
  Search,
  User,
  Clock,
  Receipt,
  Download,
  Camera,
  Edit2,
  XCircle,
  Tag,
  Gauge,
  AlertTriangle,
  X,
  Check,
  MessageCircle,
  Calendar,
  Lock,
  ArrowRight,
  Building2,
  Loader2,
  Copy,
  CheckCheck,
} from 'lucide-react';
import ImageLightbox, { type LightboxImageItem } from './ImageLightbox';
import ConfirmModal from './ConfirmModal';
import {
  formatMonthLabelID,
  formatThousandsID,
  getCurrentMonthWIB,
  parseDigitsOnly,
} from '@/lib/date-wib';
import { isSafeHttpUrl } from '@/lib/security';

export interface ApprovalMonthBucket {
  monthKey: string;
  count: number;
  totalAmount: number;
}

export interface DuplicateMatch {
  id: string;
  status: string;
  createdAt: string;
  categoryName: string | null;
  branchName: string | null;
  description: string | null;
}

interface Attachment {
  id: string;
  type: 'RECEIPT' | 'EVIDENCE_1' | 'EVIDENCE_2' | 'EVIDENCE_3';
  fileUrl: string;
}

interface Expense {
  id: string;
  amount: number;
  description: string | null;
  expenseDate: Date;
  createdAt: Date | string;
  status: string;
  user: {
    id: string;
    name: string;
    nik?: string | null;
    phone?: string | null;
  } | null;
  category?: {
    name: string;
  } | null;
  branch?: {
    id: string;
    name: string;
  } | null;
  kmBefore?: number | null;
  kmAfter?: number | null;
  vehiclePlate?: string | null;
  attachments: Attachment[];
  attachmentsCount?: number;
  isLocked?: boolean;
  duplicateMatches?: DuplicateMatch[];
}

const DUPLICATE_STATUS_META: Record<string, { label: string; className: string }> = {
  PENDING: {
    label: 'Menunggu',
    className:
      'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700/80',
  },
  APPROVED: {
    label: 'Disetujui',
    className:
      'bg-blue-100 dark:bg-blue-950/70 text-blue-900 dark:text-blue-200 border-blue-300 dark:border-blue-800/80',
  },
  PAID: {
    label: 'Sudah Cair',
    className:
      'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800/80',
  },
};

const QUICK_REJECT_REASONS = [
  'Foto struk buram / tidak terbaca',
  'Nominal tidak sesuai struk',
  'Foto KM tidak lengkap / tidak sesuai',
  'Tanggal bon tidak sesuai',
  'Laporan duplikat',
];

export default function ApprovalTable({
  expenses,
  selectedMonth = null,
  currentMonthWIB,
  activeUnlockedMonth = null,
  unlockedBranchParam = null,
  unlockedBranchName = null,
  unlockedGlobalCount,
  monthBuckets = [],
  totalPendingAll = 0,
  branchParam = null,
  approveAction,
  batchApproveAction,
  rejectAction,
}: {
  expenses: Expense[];
  selectedMonth?: string | null;
  currentMonthWIB?: string;
  activeUnlockedMonth?: string | null;
  unlockedBranchParam?: string | null;
  unlockedBranchName?: string | null;
  unlockedGlobalCount?: number;
  monthBuckets?: ApprovalMonthBucket[];
  totalPendingAll?: number;
  branchParam?: string | null;
  approveAction: (formData: FormData) => Promise<{ success: boolean; message?: string } | void>;
  batchApproveAction?: (
    expenseIds: string[]
  ) => Promise<{ success: boolean; message?: string; count?: number; totalAmount?: number } | void>;
  rejectAction: (formData: FormData) => Promise<{ success: boolean; message?: string } | void>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState<string>('');
  const [loading, setLoading] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchModalOpen, setBatchModalOpen] = useState(false);

  // State Lightbox Galeri Terpadu (Next/Prev + Rotate + Zoom + Download)
  const [lightboxState, setLightboxState] = useState<{ images: LightboxImageItem[]; index: number } | null>(null);

  // Bersihkan pilihan yang sudah tidak ada di daftar atau terkunci saat data diperbarui
  useEffect(() => {
    const validUnlockedIds = new Set(
      expenses
        .filter((item) => {
          const itemMonthKey = getCurrentMonthWIB(new Date(item.expenseDate));
          return !(item.isLocked || (activeUnlockedMonth && itemMonthKey > activeUnlockedMonth));
        })
        .map((item) => item.id)
    );
    setSelectedIds((prev) => {
      const next = prev.filter((id) => validUnlockedIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [expenses, activeUnlockedMonth]);

  const startEdit = (expense: Expense) => {
    setRejectingId(null);
    setEditingId(expense.id);
    setEditAmount(String(Math.round(expense.amount)));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditAmount('');
  };

  const handleApprove = async (id: string, amountDigits: string) => {
    if (!amountDigits || Number(amountDigits) <= 0) {
      toast.error('Nominal harus lebih dari Rp 0');
      return;
    }

    setLoading(`approve-${id}`);
    try {
      const formData = new FormData();
      formData.append('id', id);
      formData.append('amount', amountDigits);
      const result = await approveAction(formData);
      if (result && !result.success) {
        toast.error(result.message || 'Gagal menyetujui laporan');
      } else {
        toast.success(result?.message || 'Laporan berhasil disetujui');
      }
    } catch {
      toast.error('Gagal menyetujui laporan');
    } finally {
      setLoading(null);
      setEditingId(null);
    }
  };

  const handleQuickApprove = async (id: string, currentAmount: number) => {
    setLoading(`quick-approve-${id}`);
    try {
      const formData = new FormData();
      formData.append('id', id);
      formData.append('amount', String(currentAmount));
      const result = await approveAction(formData);
      if (result && !result.success) {
        toast.error(result.message || 'Gagal menyetujui laporan');
      } else {
        toast.success(result?.message || 'Laporan berhasil disetujui');
      }
    } catch {
      toast.error('Gagal menyetujui laporan');
    } finally {
      setLoading(null);
    }
  };

  const startReject = (expense: Expense) => {
    setEditingId(null);
    setRejectingId(expense.id);
    setRejectReason('');
  };

  const cancelReject = () => {
    setRejectingId(null);
    setRejectReason('');
  };

  const handleReject = async (id: string) => {
    if (!rejectReason.trim()) {
      toast.error('Alasan penolakan wajib diisi');
      return;
    }

    setLoading(`reject-${id}`);
    try {
      const formData = new FormData();
      formData.append('id', id);
      formData.append('reason', rejectReason.trim());
      const result = await rejectAction(formData);
      if (result && !result.success) {
        toast.error(result.message || 'Gagal menolak laporan');
      } else {
        toast.success(result?.message || 'Laporan berhasil ditolak');
      }
    } catch {
      toast.error('Gagal menolak laporan');
    } finally {
      setLoading(null);
      setRejectingId(null);
    }
  };

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    }).format(amount);

  const formatDate = (date: Date) =>
    new Date(date).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });

  const formatDateTimeWIB = (date: Date | string) => {
    const d = new Date(date);
    const datePart = d.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });
    const timePart = d.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    });
    return `${datePart}, ${timePart} WIB`;
  };

  const handleDownload = async (url: string, filename: string) => {
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch {
      toast.error('Gagal mengunduh file');
      if (isSafeHttpUrl(url)) {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    }
  };

  const openGallery = (item: Expense, clickedType: Attachment['type']) => {
    if (item.isLocked) return;
    const order: { type: Attachment['type']; title: string; prefix: string }[] = [
      { type: 'RECEIPT', title: 'Foto Bon / Struk', prefix: 'Bon' },
      { type: 'EVIDENCE_1', title: 'KM Sebelum', prefix: 'KMSebelum' },
      { type: 'EVIDENCE_2', title: 'KM Sesudah', prefix: 'KMSesudah' },
      { type: 'EVIDENCE_3', title: 'Eviden Tambahan', prefix: 'EvidenTambahan' },
    ];

    const images: LightboxImageItem[] = [];
    let initialIndex = 0;

    for (const slot of order) {
      const found = item.attachments?.find((a) => a.type === slot.type);
      if (found) {
        if (slot.type === clickedType) initialIndex = images.length;
        images.push({
          url: found.fileUrl,
          title: slot.title,
          filename: `${slot.prefix}_${item.id}.jpg`,
        });
      }
    }

    if (images.length > 0) {
      setLightboxState({ images, index: initialIndex });
    }
  };

  const filteredExpenses = useMemo(() => {
    if (!searchQuery.trim()) return expenses;
    const q = searchQuery.toLowerCase();
    return expenses.filter((item) => {
      const name = item.user?.name?.toLowerCase() || '';
      const desc = item.description?.toLowerCase() || '';
      const amount = String(item.amount);
      const nik = item.user?.nik?.toLowerCase() || '';
      const vehiclePlate = item.vehiclePlate?.toLowerCase() || '';
      const categoryName = item.category?.name?.toLowerCase() || '';
      return (
        name.includes(q) ||
        desc.includes(q) ||
        amount.includes(q) ||
        nik.includes(q) ||
        vehiclePlate.includes(q) ||
        categoryName.includes(q)
      );
    });
  }, [expenses, searchQuery]);

  const selectableVisibleExpenses = useMemo(
    () =>
      filteredExpenses.filter((item) => {
        const itemMonthKey = getCurrentMonthWIB(new Date(item.expenseDate));
        return !(item.isLocked || (activeUnlockedMonth && itemMonthKey > activeUnlockedMonth));
      }),
    [filteredExpenses, activeUnlockedMonth]
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedExpenses = useMemo(
    () => expenses.filter((item) => selectedSet.has(item.id)),
    [expenses, selectedSet]
  );
  const selectedTotalAmount = useMemo(
    () => selectedExpenses.reduce((sum, item) => sum + item.amount, 0),
    [selectedExpenses]
  );
  const selectedDuplicateCount = useMemo(
    () => selectedExpenses.filter((item) => (item.duplicateMatches?.length ?? 0) > 0).length,
    [selectedExpenses]
  );
  const visibleDuplicateCount = useMemo(
    () => filteredExpenses.filter((item) => (item.duplicateMatches?.length ?? 0) > 0).length,
    [filteredExpenses]
  );

  const allSelectableChecked =
    selectableVisibleExpenses.length > 0 &&
    selectableVisibleExpenses.every((item) => selectedSet.has(item.id));

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVisible = () => {
    if (allSelectableChecked) {
      const visibleIds = new Set(selectableVisibleExpenses.map((e) => e.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      const merged = new Set(selectedIds);
      for (const item of selectableVisibleExpenses) {
        merged.add(item.id);
      }
      setSelectedIds(Array.from(merged));
    }
  };

  const handleConfirmBatchApprove = async () => {
    if (!batchApproveAction || selectedIds.length === 0) return;
    setLoading('batch-approve');
    try {
      const result = await batchApproveAction(selectedIds);
      if (result && !result.success) {
        toast.error(result.message || 'Gagal menyetujui laporan secara massal');
      } else {
        toast.success(
          result?.message || `${selectedIds.length} laporan berhasil disetujui sekaligus`
        );
        setSelectedIds([]);
        setBatchModalOpen(false);
      }
    } catch {
      toast.error('Gagal menyetujui laporan secara massal');
    } finally {
      setLoading(null);
    }
  };

  const activeCurrentMonth = currentMonthWIB || getCurrentMonthWIB();
  const bucketLookup = useMemo(
    () => new Map(monthBuckets.map((b) => [b.monthKey, b])),
    [monthBuckets]
  );
  const unlockedBucket = activeUnlockedMonth ? bucketLookup.get(activeUnlockedMonth) ?? null : null;
  const effectiveUnlockedCount = unlockedGlobalCount ?? unlockedBucket?.count;
  const effectiveUnlockedBranchParam = unlockedBranchParam ?? branchParam;

  const buildApprovalHref = (monthKey?: string | null, overrideBranch?: string | null) => {
    const params = new URLSearchParams();
    const targetBranch = overrideBranch !== undefined ? overrideBranch : branchParam;
    if (targetBranch) params.set('branch', targetBranch);
    if (monthKey) params.set('month', monthKey);
    const qs = params.toString();
    return qs ? `/admin/approval?${qs}` : '/admin/approval';
  };

  // Tampilkan header pembatas grup bulan ketika mode "Semua Bulan" dan terdapat lebih dari 1 bulan berbeda
  const shouldShowMonthDividers = useMemo(() => {
    if (selectedMonth) return false;
    if (monthBuckets.length > 1) return true;
    const distinctMonths = new Set(
      filteredExpenses.map((item) => getCurrentMonthWIB(new Date(item.expenseDate)))
    );
    return distinctMonths.size > 1;
  }, [selectedMonth, monthBuckets.length, filteredExpenses]);

  if (expenses.length === 0) {
    if (selectedMonth && totalPendingAll > 0) {
      return (
        <div className="bg-surface rounded-xl border border-line p-14 text-center shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
          <div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <p className="text-ink font-bold text-base">
            Laporan Bulan {formatMonthLabelID(selectedMonth)} Selesai Diverifikasi
          </p>
          <p className="text-muted text-sm mt-1">
            Masih ada <strong className="text-ink tabular-nums">{totalPendingAll}</strong> bon pending pada bulan lainnya.
          </p>
          <Link
            href={buildApprovalHref(null)}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] transition-colors"
          >
            Lihat Semua Bulan ({totalPendingAll} Menunggu)
          </Link>
        </div>
      );
    }

    return (
      <div className="bg-surface rounded-xl border border-line p-14 text-center shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
        <div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <p className="text-ink font-bold text-base">Semua Laporan Sudah Diverifikasi</p>
        <p className="text-muted text-sm mt-1">Tidak ada klaim pending yang perlu diperiksa saat ini.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* SEARCH BAR */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari nama teknisi, kategori, deskripsi, plat, NIK, atau nominal..."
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
          Menampilkan {filteredExpenses.length} dari {expenses.length} data
        </p>
      )}

      {/* TOOLBAR MULTI-SELECT & RINGKASAN DETEKSI DUPLIKAT */}
      {batchApproveAction && selectableVisibleExpenses.length > 0 && (
        <div className="bg-surface border border-line rounded-xl px-4 py-2.5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleSelectAllVisible}
              disabled={loading !== null}
              className="btn-tactile inline-flex items-center gap-2.5 text-xs font-semibold text-ink hover:text-ink/80 transition-colors disabled:opacity-50"
            >
              <span
                className={`w-4.5 h-4.5 rounded-[5px] border flex items-center justify-center transition-colors ${
                  allSelectableChecked
                    ? 'bg-[#141413] border-[#141413] text-white dark:bg-[#F3F3EE] dark:border-[#F3F3EE] dark:text-[#141413]'
                    : 'bg-subtle border-line-strong text-transparent'
                }`}
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
              <span>
                Pilih Semua ({selectableVisibleExpenses.length} bon aktif)
              </span>
            </button>

            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-xs font-semibold text-muted hover:text-ink transition-colors"
              >
                Bersihkan ({selectedIds.length})
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {visibleDuplicateCount > 0 && (
              <span className="bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 text-[11px] font-semibold px-2.5 py-1 rounded-md inline-flex items-center gap-1.5 tabular-nums">
                <Copy className="w-3 h-3" /> {visibleDuplicateCount} Potensi Duplikat
              </span>
            )}
            <span className="text-[11px] text-muted font-medium hidden sm:inline">
              Centang bon valid untuk persetujuan sekaligus
            </span>
          </div>
        </div>
      )}

      {/* GALERI LIGHTBOX TERPADU */}
      {lightboxState && (
        <ImageLightbox
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          onClose={() => setLightboxState(null)}
        />
      )}

      <AnimatePresence mode="popLayout" initial={false}>
      {filteredExpenses.map((item, idx) => {
        const itemMonthKey = getCurrentMonthWIB(new Date(item.expenseDate));
        const isLocked = Boolean(
          item.isLocked || (activeUnlockedMonth && itemMonthKey > activeUnlockedMonth)
        );
        const totalAttachmentCount = item.attachmentsCount ?? item.attachments?.length ?? 0;

        const receipt = isLocked ? undefined : item.attachments?.find((a) => a.type === 'RECEIPT')?.fileUrl;
        const ev1 = isLocked ? undefined : item.attachments?.find((a) => a.type === 'EVIDENCE_1')?.fileUrl;
        const ev2 = isLocked ? undefined : item.attachments?.find((a) => a.type === 'EVIDENCE_2')?.fileUrl;
        const ev3 = isLocked ? undefined : item.attachments?.find((a) => a.type === 'EVIDENCE_3')?.fileUrl;

        const hasKmPair = item.kmBefore !== null && item.kmBefore !== undefined && item.kmAfter !== null && item.kmAfter !== undefined;
        const kmDiff = hasKmPair ? (item.kmAfter as number) - (item.kmBefore as number) : null;
        const isKmAnomaly = kmDiff !== null && kmDiff < 0;

        const prevMonthKey =
          idx > 0 ? getCurrentMonthWIB(new Date(filteredExpenses[idx - 1].expenseDate)) : null;
        const isNewMonthGroup = shouldShowMonthDividers && itemMonthKey !== prevMonthKey;
        const isDifferentFromCurrentMonth = itemMonthKey !== activeCurrentMonth;
        const isPastMonth = itemMonthKey < activeCurrentMonth;
        const monthStats = bucketLookup.get(itemMonthKey);
        const unlockedMonthFull = activeUnlockedMonth ? formatMonthLabelID(activeUnlockedMonth) : 'bulan sebelumnya';
        const unlockedMonthShort = activeUnlockedMonth ? formatMonthLabelID(activeUnlockedMonth, true) : 'Bulan Lalu';

        return (
          <m.div
            key={item.id}
            layout="position"
            exit={{ opacity: 0, scale: 0.985, y: -6 }}
            transition={{
              layout: LUXURY_SPRING,
              opacity: { duration: 0.16, ease: LUXURY_EASE },
              scale: { duration: 0.16, ease: LUXURY_EASE },
              y: { duration: 0.16, ease: LUXURY_EASE },
            }}
            className="space-y-4"
          >
            {isNewMonthGroup && (
              <div className={`flex items-center gap-3 ${idx === 0 ? 'pt-0.5' : 'pt-4'}`}>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold border ${
                      isLocked
                        ? 'bg-muted-surface text-muted border-line'
                        : isPastMonth
                          ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
                          : 'bg-surface text-ink border-line-strong'
                    }`}
                  >
                    {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Calendar className="w-3.5 h-3.5" />}
                    {formatMonthLabelID(itemMonthKey)}
                  </span>
                  {isLocked ? (
                    <span className="text-[11px] font-semibold text-muted">
                      Terkunci hingga {unlockedMonthShort} selesai
                    </span>
                  ) : isPastMonth ? (
                    <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                      Bulan Sebelumnya
                    </span>
                  ) : null}
                </div>
                <div className="flex-1 h-px bg-line" />
                {monthStats && (
                  <span className="text-xs font-semibold text-muted tabular-nums shrink-0">
                    {monthStats.count} bon · {formatCurrency(monthStats.totalAmount)}
                  </span>
                )}
              </div>
            )}

            <div
              className={`card-metric bg-surface rounded-xl border shadow-[0_1px_2px_rgba(20,20,19,0.04)] overflow-hidden transition-colors ${
                isLocked
                  ? 'border-line border-dashed'
                  : selectedSet.has(item.id)
                    ? 'border-ink ring-1 ring-ink/15'
                    : (item.duplicateMatches?.length ?? 0) > 0
                      ? 'border-amber-300 dark:border-amber-800/80'
                      : 'border-line'
              }`}
            >
            {/* Header Card */}
            <div className="bg-subtle px-5 py-3.5 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {batchApproveAction && !isLocked && (
                  <button
                    type="button"
                    onClick={() => toggleSelectItem(item.id)}
                    disabled={loading !== null}
                    aria-label={selectedSet.has(item.id) ? 'Batalkan pilihan bon' : 'Pilih bon untuk approve massal'}
                    aria-pressed={selectedSet.has(item.id)}
                    className={`btn-tactile w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 ${
                      selectedSet.has(item.id)
                        ? 'bg-[#141413] border-[#141413] text-white dark:bg-[#F3F3EE] dark:border-[#F3F3EE] dark:text-[#141413]'
                        : 'bg-surface border-line-strong text-transparent hover:border-ink'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </button>
                )}
                <div className="w-9 h-9 bg-muted-surface rounded-lg flex items-center justify-center border border-line text-ink shrink-0">
                  {isLocked ? <Lock className="w-4 h-4 text-muted" /> : <User className="w-4 h-4" />}
                </div>
                <div>
                  <p className="font-bold text-ink text-sm">{item.user?.name || 'Anonim'}</p>
                  <div className="text-xs text-muted mt-0.5 flex items-center gap-1.5 flex-wrap tabular-nums">
                    <span>{item.user?.nik ? `NIK: ${item.user.nik}` : 'NIK: -'}</span>
                    <span className="text-line-strong">/</span>
                    {item.user?.phone ? (
                      <a
                        href={`https://wa.me/${item.user.phone.replace(/^0/, '62').replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 font-medium"
                        title="Chat via WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{item.user.phone}</span>
                      </a>
                    ) : (
                      <span>WA: -</span>
                    )}
                    <span className="text-line-strong">/</span>
                    <span className={isDifferentFromCurrentMonth ? 'font-semibold text-ink' : undefined}>
                      Tgl Bon: {formatDate(item.expenseDate)}
                    </span>
                    <span className="text-line-strong">/</span>
                    <span
                      className="inline-flex items-center gap-1"
                      title="Waktu bon diinput oleh teknisi"
                    >
                      <Clock className="w-3 h-3 shrink-0" />
                      Diinput: {formatDateTimeWIB(item.createdAt)}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {(item.duplicateMatches?.length ?? 0) > 0 && (
                  <span
                    title="Ditemukan bon lain dengan teknisi, tanggal bon, dan nominal yang sama persis"
                    className="bg-amber-100 dark:bg-amber-950/75 text-amber-900 dark:text-amber-300 text-[11px] font-bold px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-700/80 inline-flex items-center gap-1 tabular-nums"
                  >
                    <AlertTriangle className="w-3 h-3" /> Potensi Duplikat ({item.duplicateMatches?.length})
                  </span>
                )}
                {item.branch?.name && (
                  <span className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800/70 inline-flex items-center gap-1">
                    <Building2 className="w-3 h-3" /> {item.branch.name}
                  </span>
                )}
                {isDifferentFromCurrentMonth && (
                  <span className="bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 text-[11px] font-semibold px-2.5 py-1 rounded-md border border-blue-200 dark:border-blue-800/70 inline-flex items-center gap-1 tabular-nums">
                    <Calendar className="w-3 h-3" /> Bon {formatMonthLabelID(itemMonthKey, true)}
                  </span>
                )}
                {item.category?.name && (
                  <span className="bg-muted-surface text-ink text-[11px] font-semibold px-2.5 py-1 rounded-md border border-line inline-flex items-center gap-1">
                    <Tag className="w-3 h-3 text-muted" /> {item.category.name}
                  </span>
                )}
                {isLocked ? (
                  <span className="bg-muted-surface text-body text-[11px] font-semibold px-2.5 py-1 rounded-md border border-line-strong inline-flex items-center gap-1">
                    <Lock className="w-3 h-3 text-muted" /> Terkunci
                  </span>
                ) : (
                  <span className="bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-[11px] font-semibold px-2.5 py-1 rounded-md border border-amber-200 dark:border-amber-800/70 inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Pending
                  </span>
                )}
              </div>
            </div>

            {/* BANNER PERINGATAN DETEKSI POTENSI DUPLIKAT */}
            {(item.duplicateMatches?.length ?? 0) > 0 && (
              <div className="px-5 py-3 bg-amber-50/90 dark:bg-amber-950/35 border-b border-amber-200 dark:border-amber-800/70 flex flex-col gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-xs font-semibold text-amber-950 dark:text-amber-200 leading-relaxed">
                    Terdeteksi <strong className="tabular-nums">{item.duplicateMatches?.length}</strong> bon lain dengan{' '}
                    <strong>teknisi, tanggal bon, dan nominal ({formatCurrency(item.amount)})</strong> yang sama persis. Periksa bukti foto untuk memastikan bukan klaim ganda:
                  </p>
                </div>
                <div className="pl-6 flex flex-col gap-1.5">
                  {item.duplicateMatches?.map((dup) => {
                    const statusBadge = DUPLICATE_STATUS_META[dup.status] ?? {
                      label: dup.status,
                      className: 'bg-muted-surface text-body border-line',
                    };
                    return (
                      <div
                        key={dup.id}
                        className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-amber-900 dark:text-amber-200/90 bg-surface/80 dark:bg-surface/40 border border-amber-200/80 dark:border-amber-800/60 rounded-lg px-2.5 py-1.5"
                      >
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${statusBadge.className}`}
                        >
                          {statusBadge.label}
                        </span>
                        {dup.categoryName && (
                          <span className="font-semibold text-ink">{dup.categoryName}</span>
                        )}
                        {dup.branchName && (
                          <span className="text-muted">· {dup.branchName}</span>
                        )}
                        <span className="text-muted tabular-nums">
                          · Diinput: {formatDateTimeWIB(dup.createdAt)}
                        </span>
                        {dup.description && (
                          <span className="text-muted truncate max-w-[260px]">
                            · &ldquo;{dup.description}&rdquo;
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Content */}
            <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Kolom 1: Deskripsi & Kendaraan */}
              <div className="space-y-3">
                <h4 className="text-[11px] font-semibold text-muted uppercase tracking-wider">Deskripsi & Kendaraan</h4>
                <p className="text-sm text-ink leading-relaxed">
                  {item.description || 'Tidak ada deskripsi'}
                </p>
                <div className="bg-subtle px-3 py-2 rounded-lg border border-line flex items-center justify-between">
                  <span className="text-xs text-muted font-medium">Plat Nomor</span>
                  <span className="text-sm font-bold text-ink tabular-nums">{item.vehiclePlate ?? '-'}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-subtle p-2.5 rounded-lg border border-line text-center">
                    <p className="text-[11px] font-medium text-muted">KM Sebelum</p>
                    <p className="text-sm font-bold text-ink mt-0.5 tabular-nums">
                      {item.kmBefore !== null && item.kmBefore !== undefined ? item.kmBefore.toLocaleString('id-ID') : '-'}
                    </p>
                  </div>
                  <div className="bg-subtle p-2.5 rounded-lg border border-line text-center">
                    <p className="text-[11px] font-medium text-muted">KM Sesudah</p>
                    <p className="text-sm font-bold text-ink mt-0.5 tabular-nums">
                      {item.kmAfter !== null && item.kmAfter !== undefined ? item.kmAfter.toLocaleString('id-ID') : '-'}
                    </p>
                  </div>
                </div>
                {kmDiff !== null && (
                  <div className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-between tabular-nums ${
                    isKmAnomaly
                      ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300'
                      : 'bg-muted-surface border-line text-ink'
                  }`}>
                    <span className="flex items-center gap-1.5">
                      {isKmAnomaly ? <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" /> : <Gauge className="w-3.5 h-3.5 text-body" />}
                      {isKmAnomaly ? 'Anomali KM!' : 'Jarak Tempuh'}
                    </span>
                    <span className="font-bold">{kmDiff.toLocaleString('id-ID')} km</span>
                  </div>
                )}
              </div>

              {/* Kolom 2: Bukti Foto */}
              <div className="space-y-3">
                <h4 className="text-[11px] font-semibold text-muted uppercase tracking-wider">
                  {isLocked ? 'Bukti Foto (Terkunci)' : 'Bukti Foto (Klik untuk Galeri)'}
                </h4>
                {isLocked ? (
                  <div className="bg-subtle border border-dashed border-line-strong rounded-xl p-4 flex flex-col items-center justify-center text-center min-h-[148px] gap-2">
                    <div className="w-9 h-9 rounded-lg bg-muted-surface border border-line flex items-center justify-center text-muted">
                      <Lock className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-ink">
                        {totalAttachmentCount > 0
                          ? `${totalAttachmentCount} Bukti Foto Terkunci`
                          : 'Bukti Foto Terkunci'}
                      </p>
                      <p className="text-[11px] text-muted mt-1 leading-relaxed">
                        Eviden akan terbuka otomatis setelah seluruh bon{' '}
                        <strong className="text-body">{unlockedMonthFull}</strong> selesai diverifikasi.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {receipt && (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => openGallery(item, 'RECEIPT')}
                          className="btn-tactile flex-1 bg-[#141413] text-white hover:bg-[#2A2A27] dark:bg-[#F3F3EE] dark:text-[#141413] dark:hover:bg-[#E2E2DA] px-3 py-2 rounded-lg text-xs font-semibold transition-colors text-left truncate flex items-center"
                        >
                          <Receipt className="w-3.5 h-3.5 mr-2 shrink-0" /> Foto Bon / Struk (Wajib)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(receipt, `Bon_${item.id}.jpg`)}
                          className="bg-surface text-body hover:bg-muted-surface hover:text-ink px-2.5 py-2 rounded-lg border border-line-strong flex items-center justify-center transition-colors"
                          title="Unduh"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                    {ev1 && (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => openGallery(item, 'EVIDENCE_1')}
                          className="flex-1 bg-surface text-ink hover:bg-muted-surface px-3 py-2 rounded-lg text-xs font-semibold border border-line-strong transition-colors text-left truncate flex items-center"
                        >
                          <Camera className="w-3.5 h-3.5 mr-2 shrink-0 text-muted" /> KM Sebelum (Wajib)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(ev1, `KMSebelum_${item.id}.jpg`)}
                          className="bg-surface text-body hover:bg-muted-surface hover:text-ink px-2.5 py-2 rounded-lg border border-line-strong flex items-center justify-center transition-colors"
                          title="Unduh"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                    {ev2 && (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => openGallery(item, 'EVIDENCE_2')}
                          className="flex-1 bg-surface text-ink hover:bg-muted-surface px-3 py-2 rounded-lg text-xs font-semibold border border-line-strong transition-colors text-left truncate flex items-center"
                        >
                          <Camera className="w-3.5 h-3.5 mr-2 shrink-0 text-muted" /> KM Sesudah (Wajib)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(ev2, `KMSesudah_${item.id}.jpg`)}
                          className="bg-surface text-body hover:bg-muted-surface hover:text-ink px-2.5 py-2 rounded-lg border border-line-strong flex items-center justify-center transition-colors"
                          title="Unduh"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                    {ev3 && (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => openGallery(item, 'EVIDENCE_3')}
                          className="flex-1 bg-surface text-ink hover:bg-muted-surface px-3 py-2 rounded-lg text-xs font-semibold border border-line-strong transition-colors text-left truncate flex items-center"
                        >
                          <Camera className="w-3.5 h-3.5 mr-2 shrink-0 text-muted" /> Eviden Tambahan
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(ev3, `EvidenTambahan_${item.id}.jpg`)}
                          className="bg-surface text-body hover:bg-muted-surface hover:text-ink px-2.5 py-2 rounded-lg border border-line-strong flex items-center justify-center transition-colors"
                          title="Unduh"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                    {!receipt && !ev1 && !ev2 && !ev3 && (
                      <span className="text-xs text-muted italic">Tidak ada lampiran foto</span>
                    )}
                  </div>
                )}
              </div>

              {/* Kolom 3: Nominal & Verifikasi */}
              <div className="space-y-3">
                <h4 className="text-[11px] font-semibold text-muted uppercase tracking-wider">Nominal & Verifikasi</h4>

                {isLocked ? (
                  <div className="space-y-3">
                    <div className="bg-subtle p-3.5 rounded-lg border border-line">
                      <p className="text-[11px] text-muted font-medium mb-0.5">Nominal Diajukan</p>
                      <p className="text-xl font-bold text-ink tabular-nums">{formatCurrency(item.amount)}</p>
                    </div>
                    <div className="bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-lg p-3 space-y-2.5">
                      <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed flex items-start gap-2">
                        <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                        <span>
                          Selesaikan dulu{' '}
                          <strong className="tabular-nums">{effectiveUnlockedCount ?? ''} bon</strong> di{' '}
                          <strong>{unlockedMonthFull}</strong>
                          {unlockedBranchName ? (
                            <>
                              {' '}({unlockedBranchName})
                            </>
                          ) : null}{' '}
                          untuk memproses laporan ini.
                        </span>
                      </p>
                      {activeUnlockedMonth && (
                        <Link
                          href={buildApprovalHref(activeUnlockedMonth, effectiveUnlockedBranchParam)}
                          className="w-full py-2 px-3 rounded-lg bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5"
                        >
                          <span>
                            Periksa {unlockedMonthShort}
                            {effectiveUnlockedCount ? ` (${effectiveUnlockedCount} Bon)` : ''}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                ) : editingId === item.id ? (
                  <div className="luxury-panel-in space-y-3 bg-subtle p-3.5 rounded-lg border border-line">
                    <div>
                      <label className="text-xs text-body mb-1.5 block font-semibold">Koreksi Nominal (Rp)</label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted font-semibold text-xs">Rp</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={formatThousandsID(editAmount)}
                          onChange={(e) => setEditAmount(parseDigitsOnly(e.target.value))}
                          className="w-full pl-9 pr-3 py-2 bg-surface border border-line-strong rounded-lg text-sm font-bold text-ink tabular-nums focus:border-ink focus:ring-2 focus:ring-ink/10 outline-none"
                          autoFocus
                        />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleApprove(item.id, editAmount)}
                        disabled={loading === `approve-${item.id}`}
                        className={`btn-tactile flex-1 bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-80 disabled:cursor-wait flex items-center justify-center gap-1.5 ${
                          loading === `approve-${item.id}` ? 'btn-loading-sheen' : ''
                        }`}
                      >
                        {loading === `approve-${item.id}` ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Memproses...
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5" /> Simpan &amp; Setujui
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        disabled={loading === `approve-${item.id}`}
                        className="btn-tactile px-3 py-2 bg-surface text-body hover:bg-muted-surface border border-line-strong rounded-lg text-xs font-semibold transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : rejectingId === item.id ? (
                  <div className="luxury-panel-in space-y-2.5 bg-rose-50/60 dark:bg-rose-950/40 p-3.5 rounded-lg border border-rose-200 dark:border-rose-800/70">
                    <div>
                      <label className="text-xs text-rose-800 dark:text-rose-300 mb-1.5 block font-semibold">Alasan Penolakan</label>
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Ketik atau pilih alasan cepat di bawah..."
                        className="w-full px-3 py-2 bg-surface border border-rose-300 dark:border-rose-700/80 rounded-lg text-sm text-ink placeholder:text-faint focus:border-rose-600 focus:ring-2 focus:ring-rose-600/15 outline-none"
                        autoFocus
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_REJECT_REASONS.map((reason) => (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => setRejectReason(reason)}
                          className={`text-[11px] font-medium px-2 py-1 rounded-md border transition-colors ${
                            rejectReason === reason
                              ? 'bg-rose-600 border-rose-600 text-white'
                              : 'bg-surface border-line text-body hover:border-rose-300 dark:border-rose-700/80 dark:hover:border-rose-700/80 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300'
                          }`}
                        >
                          {reason}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleReject(item.id)}
                        disabled={loading === `reject-${item.id}`}
                        className={`btn-tactile flex-1 bg-rose-600 hover:bg-rose-700 text-white px-3 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-80 disabled:cursor-wait flex items-center justify-center gap-1.5 ${
                          loading === `reject-${item.id}` ? 'btn-loading-sheen' : ''
                        }`}
                      >
                        {loading === `reject-${item.id}` ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Menolak...
                          </>
                        ) : (
                          'Tolak Laporan'
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={cancelReject}
                        disabled={loading === `reject-${item.id}`}
                        className="px-3 py-2 bg-surface text-body hover:bg-muted-surface border border-line-strong rounded-lg text-xs font-semibold transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="bg-subtle p-3.5 rounded-lg border border-line">
                      <p className="text-[11px] text-muted font-medium mb-0.5">Nominal Diajukan</p>
                      <p className="text-xl font-bold text-ink tabular-nums">{formatCurrency(item.amount)}</p>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => handleQuickApprove(item.id, item.amount)}
                        disabled={loading !== null}
                        className={`btn-tactile bg-emerald-700 hover:bg-emerald-800 text-white px-2.5 py-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1 disabled:opacity-60 ${
                          loading === `quick-approve-${item.id}` ? 'btn-loading-sheen !opacity-90 cursor-wait' : ''
                        }`}
                      >
                        {loading === `quick-approve-${item.id}` ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Proses...
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5" /> Setujui
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        disabled={loading !== null}
                        className="btn-tactile bg-surface hover:bg-muted-surface text-ink border border-line-strong px-2.5 py-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        <Edit2 className="w-3.5 h-3.5" /> Koreksi
                      </button>
                      <button
                        type="button"
                        onClick={() => startReject(item)}
                        disabled={loading !== null}
                        className="btn-tactile bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:bg-rose-950/75 dark:hover:bg-rose-950/80 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/70 px-2.5 py-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Tolak
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            </div>
          </m.div>
        );
      })}
      </AnimatePresence>

      {/* FLOATING BATCH APPROVE DOCK */}
      <AnimatePresence>
        {batchApproveAction && selectedIds.length > 0 && (
          <m.div
            key="batch-approve-dock"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ duration: 0.2, ease: LUXURY_EASE }}
            className="fixed bottom-20 md:bottom-6 inset-x-4 z-40 pointer-events-none flex justify-center"
          >
            <div className="pointer-events-auto w-full max-w-xl bg-[#141413] text-white dark:bg-[#F3F3EE] dark:text-[#141413] rounded-2xl px-4 py-3 shadow-[0_14px_38px_rgba(20,20,19,0.28)] dark:shadow-[0_14px_38px_rgba(0,0,0,0.55)] border border-white/10 dark:border-[#141413]/15 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold tabular-nums">
                    {selectedIds.length} Bon Dipilih
                  </span>
                  {selectedDuplicateCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 dark:bg-amber-600/20 dark:text-amber-900 text-[10px] font-bold inline-flex items-center gap-1 tabular-nums">
                      <AlertTriangle className="w-3 h-3" /> {selectedDuplicateCount} Duplikat
                    </span>
                  )}
                </div>
                <p className="text-sm font-bold tabular-nums opacity-90 truncate mt-0.5">
                  Total: {formatCurrency(selectedTotalAmount)}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setBatchModalOpen(true)}
                  disabled={loading !== null}
                  className="btn-tactile bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <CheckCheck className="w-4 h-4" /> Setujui Sekaligus
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  disabled={loading !== null}
                  aria-label="Batalkan semua pilihan"
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 dark:bg-[#141413]/10 dark:hover:bg-[#141413]/20 flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </m.div>
        )}
      </AnimatePresence>

      {/* MODAL KONFIRMASI BATCH APPROVE */}
      <ConfirmModal
        open={batchModalOpen}
        title={`Setujui ${selectedExpenses.length} Bon Sekaligus?`}
        subtitle="Persetujuan massal untuk periode aktif"
        variant={selectedDuplicateCount > 0 ? 'amber' : 'emerald'}
        confirmText={`Setujui ${selectedExpenses.length} Bon`}
        cancelText="Periksa Lagi"
        loading={loading === 'batch-approve'}
        onConfirm={handleConfirmBatchApprove}
        onClose={() => setBatchModalOpen(false)}
      >
        <div className="space-y-3">
          <div className="bg-subtle border border-line rounded-xl p-3.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Total Nominal Disetujui</span>
            <span className="text-base font-bold text-ink tabular-nums">
              {formatCurrency(selectedTotalAmount)}
            </span>
          </div>

          {selectedDuplicateCount > 0 && (
            <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800/80 rounded-xl p-3 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                Perhatian: Terdapat <strong className="tabular-nums">{selectedDuplicateCount} bon</strong>{' '}
                dengan indikasi <strong>potensi duplikat</strong> dalam pilihan Anda. Pastikan bukti fotonya sudah dicek agar tidak terjadi klaim ganda.
              </span>
            </div>
          )}

          <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
            {selectedExpenses.slice(0, 8).map((exp) => (
              <div
                key={exp.id}
                className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-lg bg-subtle/70 border border-line"
              >
                <div className="min-w-0 flex items-center gap-1.5">
                  {(exp.duplicateMatches?.length ?? 0) > 0 && (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <span className="font-semibold text-ink truncate">
                    {exp.user?.name || 'Anonim'}
                  </span>
                  <span className="text-muted shrink-0">· {formatDate(exp.expenseDate)}</span>
                </div>
                <span className="font-bold text-ink tabular-nums shrink-0">
                  {formatCurrency(exp.amount)}
                </span>
              </div>
            ))}
            {selectedExpenses.length > 8 && (
              <p className="text-[11px] text-muted text-center pt-1 font-medium">
                + {selectedExpenses.length - 8} bon lainnya
              </p>
            )}
          </div>
        </div>
      </ConfirmModal>
    </div>
  );
}
