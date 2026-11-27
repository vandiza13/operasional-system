'use client';

import { useState, useMemo } from 'react';
import toast from 'react-hot-toast';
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
} from 'lucide-react';
import ImageLightbox, { type LightboxImageItem } from './ImageLightbox';
import { formatThousandsID, parseDigitsOnly } from '@/lib/date-wib';
import { isSafeHttpUrl } from '@/lib/security';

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
  kmBefore?: number | null;
  kmAfter?: number | null;
  vehiclePlate?: string | null;
  attachments: Attachment[];
}

const QUICK_REJECT_REASONS = [
  'Foto struk buram / tidak terbaca',
  'Nominal tidak sesuai struk',
  'Foto KM tidak lengkap / tidak sesuai',
  'Tanggal nota tidak sesuai',
  'Laporan duplikat',
];

export default function ApprovalTable({
  expenses,
  approveAction,
  rejectAction,
}: {
  expenses: Expense[];
  approveAction: (formData: FormData) => Promise<void>;
  rejectAction: (formData: FormData) => Promise<void>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState<string>('');
  const [loading, setLoading] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // State Lightbox Galeri Terpadu (Next/Prev + Rotate + Zoom + Download)
  const [lightboxState, setLightboxState] = useState<{ images: LightboxImageItem[]; index: number } | null>(null);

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
      await approveAction(formData);
      toast.success('Laporan berhasil disetujui');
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
      await approveAction(formData);
      toast.success('Laporan berhasil disetujui');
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
      await rejectAction(formData);
      toast.success('Laporan berhasil ditolak');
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
    });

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

  if (expenses.length === 0) {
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

      {/* GALERI LIGHTBOX TERPADU */}
      {lightboxState && (
        <ImageLightbox
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          onClose={() => setLightboxState(null)}
        />
      )}

      {filteredExpenses.map((item) => {
        const receipt = item.attachments?.find((a) => a.type === 'RECEIPT')?.fileUrl;
        const ev1 = item.attachments?.find((a) => a.type === 'EVIDENCE_1')?.fileUrl;
        const ev2 = item.attachments?.find((a) => a.type === 'EVIDENCE_2')?.fileUrl;
        const ev3 = item.attachments?.find((a) => a.type === 'EVIDENCE_3')?.fileUrl;

        const hasKmPair = item.kmBefore !== null && item.kmBefore !== undefined && item.kmAfter !== null && item.kmAfter !== undefined;
        const kmDiff = hasKmPair ? (item.kmAfter as number) - (item.kmBefore as number) : null;
        const isKmAnomaly = kmDiff !== null && kmDiff < 0;

        return (
          <div
            key={item.id}
            className="bg-surface rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] overflow-hidden"
          >
            {/* Header Card */}
            <div className="bg-subtle px-5 py-3.5 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-muted-surface rounded-lg flex items-center justify-center border border-line text-ink shrink-0">
                  <User className="w-4 h-4" />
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
                    <span>{formatDate(item.expenseDate)}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {item.category?.name && (
                  <span className="bg-muted-surface text-ink text-[11px] font-semibold px-2.5 py-1 rounded-md border border-line inline-flex items-center gap-1">
                    <Tag className="w-3 h-3 text-muted" /> {item.category.name}
                  </span>
                )}
                <span className="bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-[11px] font-semibold px-2.5 py-1 rounded-md border border-amber-200 dark:border-amber-800/70 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Pending
                </span>
              </div>
            </div>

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
                <h4 className="text-[11px] font-semibold text-muted uppercase tracking-wider">Bukti Foto (Klik untuk Galeri)</h4>
                <div className="flex flex-col gap-2">
                  {receipt && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => openGallery(item, 'RECEIPT')}
                        className="flex-1 bg-[#141413] text-white hover:bg-[#2A2A27] dark:bg-[#F3F3EE] dark:text-[#141413] dark:hover:bg-[#E2E2DA] px-3 py-2 rounded-lg text-xs font-semibold transition-colors text-left truncate flex items-center"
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
              </div>

              {/* Kolom 3: Nominal & Verifikasi */}
              <div className="space-y-3">
                <h4 className="text-[11px] font-semibold text-muted uppercase tracking-wider">Nominal & Verifikasi</h4>

                {editingId === item.id ? (
                  <div className="space-y-3 bg-subtle p-3.5 rounded-lg border border-line">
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
                        className="flex-1 bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" /> {loading === `approve-${item.id}` ? 'Memproses...' : 'Simpan & Setujui'}
                      </button>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        disabled={loading === `approve-${item.id}`}
                        className="px-3 py-2 bg-surface text-body hover:bg-muted-surface border border-line-strong rounded-lg text-xs font-semibold transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : rejectingId === item.id ? (
                  <div className="space-y-2.5 bg-rose-50/60 dark:bg-rose-950/40 p-3.5 rounded-lg border border-rose-200 dark:border-rose-800/70">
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
                        className="flex-1 bg-rose-600 hover:bg-rose-700 text-white px-3 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
                      >
                        {loading === `reject-${item.id}` ? 'Menolak...' : 'Tolak Laporan'}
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
                        className="bg-emerald-700 hover:bg-emerald-800 text-white px-2.5 py-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" /> {loading === `quick-approve-${item.id}` ? '...' : 'Setujui'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        disabled={loading !== null}
                        className="bg-surface hover:bg-muted-surface text-ink border border-line-strong px-2.5 py-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        <Edit2 className="w-3.5 h-3.5" /> Koreksi
                      </button>
                      <button
                        type="button"
                        onClick={() => startReject(item)}
                        disabled={loading !== null}
                        className="bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:bg-rose-950/75 dark:hover:bg-rose-950/80 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/70 px-2.5 py-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Tolak
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
