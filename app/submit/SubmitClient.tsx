'use client'

import { useState, useEffect, useMemo, useRef } from 'react';
import { submitReimbursement, getClaimForEdit, updateReimbursement, getClaimDetail } from '@/app/actions/reimbursement';
import {
  getTechnicianStats,
  getTechnicianClaims,
  getTechnicianPayouts,
  getTechnicianActivity,
  type ClaimHistory,
  type PayoutSlip,
  type TechnicianActivityItem,
  type TechnicianStats,
  type TechnicianMonthlyTrendPoint,
} from '@/app/actions/stats';
import { logoutUser } from '@/app/actions/auth';
import VandizaBrand from '@/app/components/VandizaBrand';
import ThemeToggle from '@/app/components/ThemeToggle';
import ConfirmModal from '@/app/components/ConfirmModal';
import Link from 'next/link';
import { put } from '@vercel/blob/client';
import {
  User,
  Wrench,
  IdCard,
  Smartphone,
  FileText,
  BarChart2,
  List,
  CheckCircle2,
  AlertTriangle,
  Receipt,
  Plus,
  Camera,
  Send,
  Calendar,
  Clock,
  Building,
  Building2,
  XCircle,
  Edit2,
  X,
  RotateCcw,
  Search,
  ZoomIn,
  Loader2,
  Car,
  Gauge,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Bell,
  Banknote,
  Copy,
  Check,
  LogOut,
  Mail,
  ShieldCheck,
  Palette,
  TrendingUp,
  PieChart,
  ArrowRight,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { getTodayDateWIB, formatThousandsID, parseDigitsOnly } from '@/lib/date-wib';
import { compressClaimImage } from '@/lib/image-compress';
import ModalPortal from '@/app/components/ModalPortal';
import ImageLightbox, { type LightboxImageItem } from '@/app/components/ImageLightbox';
import { AnimatePresence, m } from 'motion/react';
import { AnimatedCurrency, LUXURY_EASE, LUXURY_SPRING } from '@/app/components/MotionPrimitives';

type Category = { id: string; name: string };
type BranchOption = { id: string; name: string };
type UserProfile = {
  id?: string;
  name: string;
  email?: string | null;
  nik: string | null;
  position: string | null;
  phone: string | null;
};

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const DRAFT_STORAGE_KEY = 'ops_claim_draft_v1';
const LAST_PLATE_STORAGE_KEY = 'ops_last_vehicle_plate_v1';
const LAST_BRANCH_STORAGE_KEY = 'ops_last_branch_id_v1';
const SEEN_ACTIVITY_STORAGE_KEY = 'ops_tech_seen_activity_ts_v1';

const HISTORY_STATUS_FILTERS = [
  { key: 'ALL', label: 'Semua' },
  { key: 'PENDING', label: 'Menunggu' },
  { key: 'APPROVED', label: 'Disetujui' },
  { key: 'PAID', label: 'Cair' },
  { key: 'REJECTED', label: 'Ditolak' },
] as const;

/**
 * Mengunggah 1-4 foto bukti secara paralel menggunakan 1x request batch token ke /api/upload
 * (memangkas 3-4x round-trip verifikasi DB + rate-limit menjadi hanya 1x).
 */
async function uploadClaimPhotosBatch(
  items: Array<{ file: File; prefix: string }>,
  userId: string,
  onProgress?: (percent: number) => void
): Promise<string[]> {
  if (items.length === 0) return [];

  const timestamp = Date.now();
  const prepared = items.map((item, idx) => {
    const cleanName = item.file.name.replace(/[^a-zA-Z0-9.-]/g, '') || 'photo.jpg';
    return {
      file: item.file,
      pathname: `claims/${userId}/${item.prefix}-${timestamp}-${idx}-${cleanName}`,
    };
  });

  const tokenRes = await fetch('/api/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'batch-tokens',
      pathnames: prepared.map((p) => p.pathname),
    }),
  });

  const tokenData = await tokenRes.json().catch(() => null);
  if (!tokenRes.ok || !Array.isArray(tokenData?.tokens) || tokenData.tokens.length !== prepared.length) {
    throw new Error(tokenData?.error || 'Gagal menyiapkan izin unggah foto.');
  }

  const totalBytes = prepared.reduce((sum, p) => sum + Math.max(p.file.size, 1), 0);
  const loadedPerFile = new Array<number>(prepared.length).fill(0);
  let lastReportedPct = -1;

  const urls = await Promise.all(
    prepared.map(async (item, index) => {
      const clientToken = tokenData.tokens[index]?.clientToken as string | undefined;
      if (!clientToken) {
        throw new Error('Token unggah foto tidak valid.');
      }

      const blob = await put(item.pathname, item.file, {
        access: 'public',
        token: clientToken,
        contentType: item.file.type || 'image/jpeg',
        onUploadProgress: onProgress
          ? (evt) => {
              loadedPerFile[index] = Math.min(evt.loaded, item.file.size);
              const totalLoaded = loadedPerFile.reduce((a, b) => a + b, 0);
              const pct = Math.min(99, Math.round((totalLoaded / totalBytes) * 100));
              if (pct >= lastReportedPct + 5) {
                lastReportedPct = pct;
                onProgress(pct);
              }
            }
          : undefined,
      });

      loadedPerFile[index] = item.file.size;
      return blob.url;
    })
  );

  if (onProgress) onProgress(100);
  return urls;
}

export type SubmitClientProps = {
  initialProfile: UserProfile;
  initialCategories: Category[];
  initialMultiBranchEnabled: boolean;
  initialBranches: BranchOption[];
  initialStats: TechnicianStats;
  initialPayouts: PayoutSlip[];
  initialActivities: TechnicianActivityItem[];
  initialMonth: string;
  initialTodayDate: string;
  initialTab?: 'form' | 'stats' | 'history' | 'account';
};

export default function SubmitClient({
  initialProfile,
  initialCategories,
  initialMultiBranchEnabled,
  initialBranches,
  initialStats,
  initialPayouts,
  initialActivities,
  initialMonth,
  initialTodayDate,
  initialTab = 'form',
}: SubmitClientProps) {
  const [loading, setLoading] = useState(false);
  const [submitProgress, setSubmitProgress] = useState(0);
  const [submitStage, setSubmitStage] = useState<'upload' | 'saving' | null>(null);
  const [activeTab, setActiveTab] = useState<'form' | 'stats' | 'history' | 'account'>(initialTab);
  const [selectedMonth, setSelectedMonth] = useState(initialMonth);

  const [stats, setStats] = useState(initialStats);
  const [payouts, setPayouts] = useState<PayoutSlip[]>(initialPayouts);
  const [payoutsLoading, setPayoutsLoading] = useState(false);
  const [selectedPayoutSlip, setSelectedPayoutSlip] = useState<PayoutSlip | null>(null);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  const [activities, setActivities] = useState<TechnicianActivityItem[]>(initialActivities);
  const [activitySheetOpen, setActivitySheetOpen] = useState(false);
  const [lastSeenActivityTs, setLastSeenActivityTs] = useState<number | null>(null);

  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const profile = initialProfile;
  const categories = initialCategories;
  const multiBranchEnabled = initialMultiBranchEnabled;
  const branches = initialBranches;
  const skippedInitialStatsFetch = useRef(false);

  const [claims, setClaims] = useState<ClaimHistory[]>([]);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatus, setHistoryStatus] = useState<string>('ALL');

  const [branchId, setBranchId] = useState(() =>
    initialMultiBranchEnabled && initialBranches.length === 1 ? initialBranches[0].id : ''
  );
  const [categoryId, setCategoryId] = useState('');
  const [expenseDate, setExpenseDate] = useState(initialTodayDate);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [kmBefore, setKmBefore] = useState('');
  const [kmAfter, setKmAfter] = useState('');
  const [draftRestored, setDraftRestored] = useState(false);
  const [draftHydrated, setDraftHydrated] = useState(false);

  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [evidenceFiles, setEvidenceFiles] = useState<(File | null)[]>([null, null, null]);
  const [compressedReceipt, setCompressedReceipt] = useState<File | null>(null);
  const [compressedEvidence, setCompressedEvidence] = useState<(File | null)[]>([null, null, null]);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [evidencePreviews, setEvidencePreviews] = useState<(string | null)[]>([null, null, null]);
  const [compressingSlots, setCompressingSlots] = useState<Record<string, boolean>>({});
  const [previewLightbox, setPreviewLightbox] = useState<{ images: LightboxImageItem[]; index: number } | null>(null);

  const [editingClaimId, setEditingClaimId] = useState<string | null>(null);
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);

  const isAnyCompressing = Object.values(compressingSlots).some(Boolean);

  const kmBeforeNum = kmBefore ? parseInt(kmBefore, 10) : null;
  const kmAfterNum = kmAfter ? parseInt(kmAfter, 10) : null;
  const isKmInvalid = kmBeforeNum !== null && kmAfterNum !== null && kmAfterNum < kmBeforeNum;
  const kmDistance = kmBeforeNum !== null && kmAfterNum !== null && kmAfterNum >= kmBeforeNum ? kmAfterNum - kmBeforeNum : null;

  useEffect(() => {
    try {
      const savedDraftRaw = localStorage.getItem(DRAFT_STORAGE_KEY);
      const lastPlate = localStorage.getItem(LAST_PLATE_STORAGE_KEY) || '';
      const lastBranch = localStorage.getItem(LAST_BRANCH_STORAGE_KEY) || '';
      const isValidBranch = (id: string) => Boolean(id) && branches.some((b) => b.id === id);

      if (savedDraftRaw) {
        const parsed = JSON.parse(savedDraftRaw);
        const hasMeaningfulContent = Boolean(parsed.amount || parsed.description || parsed.kmBefore || parsed.kmAfter);
        if (multiBranchEnabled) {
          const draftBranch = parsed.branchId ? String(parsed.branchId) : '';
          if (isValidBranch(draftBranch)) setBranchId(draftBranch);
          else if (isValidBranch(lastBranch)) setBranchId(lastBranch);
        }
        if (parsed.categoryId) setCategoryId(parsed.categoryId);
        if (parsed.expenseDate) setExpenseDate(parsed.expenseDate);
        if (parsed.amount) setAmount(parseDigitsOnly(String(parsed.amount)));
        if (parsed.description) setDescription(String(parsed.description));
        if (parsed.vehiclePlate) setVehiclePlate(String(parsed.vehiclePlate).toUpperCase());
        else if (lastPlate) setVehiclePlate(lastPlate);
        if (parsed.kmBefore) setKmBefore(parseDigitsOnly(String(parsed.kmBefore)));
        if (parsed.kmAfter) setKmAfter(parseDigitsOnly(String(parsed.kmAfter)));
        if (hasMeaningfulContent) setDraftRestored(true);
      } else {
        if (lastPlate) setVehiclePlate(lastPlate);
        if (multiBranchEnabled && isValidBranch(lastBranch)) setBranchId(lastBranch);
      }
    } catch {
      // Abaikan error storage
    } finally {
      setDraftHydrated(true);
    }
  }, [multiBranchEnabled, branches]);

  useEffect(() => {
    if (!draftHydrated) return;
    try {
      const hasAnyInput = Boolean(categoryId || amount || description || kmBefore || kmAfter);
      if (hasAnyInput) {
        localStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({ branchId, categoryId, expenseDate, amount, description, vehiclePlate, kmBefore, kmAfter })
        );
      } else {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      }
      if (vehiclePlate.trim()) {
        localStorage.setItem(LAST_PLATE_STORAGE_KEY, vehiclePlate.trim().toUpperCase());
      }
      if (branchId) {
        localStorage.setItem(LAST_BRANCH_STORAGE_KEY, branchId);
      }
    } catch {
      // Abaikan error storage
    }
  }, [draftHydrated, branchId, categoryId, expenseDate, amount, description, vehiclePlate, kmBefore, kmAfter]);

  useEffect(() => {
    return () => {
      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
      evidencePreviews.forEach((url) => { if (url) URL.revokeObjectURL(url); });
    };
  }, []);

  useEffect(() => {
    try {
      const rawSeen = localStorage.getItem(SEEN_ACTIVITY_STORAGE_KEY);
      if (rawSeen) {
        const parsedTs = Number(rawSeen);
        if (Number.isFinite(parsedTs)) setLastSeenActivityTs(parsedTs);
      } else {
        setLastSeenActivityTs(0);
      }
    } catch {
      setLastSeenActivityTs(0);
    }
  }, []);

  useEffect(() => {
    if (!skippedInitialStatsFetch.current && selectedMonth === initialMonth) {
      skippedInitialStatsFetch.current = true;
      return;
    }
    setPayoutsLoading(true);
    Promise.all([
      getTechnicianStats(selectedMonth),
      getTechnicianPayouts(selectedMonth),
    ]).then(([statsData, payoutsData]) => {
      if (statsData) setStats(statsData);
      if (payoutsData) setPayouts(payoutsData);
      setPayoutsLoading(false);
    });
  }, [selectedMonth, initialMonth]);

  useEffect(() => {
    if (activeTab === 'history') {
      setClaimsLoading(true);
      getTechnicianClaims(selectedMonth).then((data) => {
        if (data) setClaims(data);
        setClaimsLoading(false);
      });
    }
  }, [activeTab, selectedMonth]);

  const historyStatusCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: claims.length, PENDING: 0, APPROVED: 0, PAID: 0, REJECTED: 0 };
    for (const c of claims) {
      if (counts[c.status] !== undefined) counts[c.status] += 1;
    }
    return counts;
  }, [claims]);

  const filteredClaims = useMemo(() => {
    const byStatus = historyStatus === 'ALL' ? claims : claims.filter((c) => c.status === historyStatus);
    if (!historySearch.trim()) return byStatus;
    const q = historySearch.toLowerCase();
    return byStatus.filter((c) => {
      const cat = c.categoryName.toLowerCase();
      const br = (c.branchName || '').toLowerCase();
      const desc = (c.cleanDescription || c.description || '').toLowerCase();
      const plate = (c.vehiclePlate || '').toLowerCase();
      const amt = String(c.amount);
      const reason = (c.rejectionReason || '').toLowerCase();
      return cat.includes(q) || br.includes(q) || desc.includes(q) || plate.includes(q) || amt.includes(q) || reason.includes(q);
    });
  }, [claims, historyStatus, historySearch]);

  const clearAllPhotos = () => {
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    evidencePreviews.forEach((u) => { if (u) URL.revokeObjectURL(u); });
    setReceiptFile(null);
    setCompressedReceipt(null);
    setReceiptPreview(null);
    setEvidenceFiles([null, null, null]);
    setCompressedEvidence([null, null, null]);
    setEvidencePreviews([null, null, null]);
  };

  const resetFormState = (keepLastPlate: boolean = true) => {
    setCategoryId('');
    setExpenseDate(getTodayDateWIB());
    setAmount('');
    setDescription('');
    setKmBefore('');
    setKmAfter('');
    if (!keepLastPlate) setVehiclePlate('');
    setDraftRestored(false);
    clearAllPhotos();
    try { localStorage.removeItem(DRAFT_STORAGE_KEY); } catch {}
  };

  const handleResubmitClaim = (claim: ClaimHistory) => {
    if (claim.branchId && branches.some((b) => b.id === claim.branchId)) {
      setBranchId(claim.branchId);
    }
    setCategoryId(claim.categoryId || '');
    setExpenseDate(new Date(claim.expenseDate).toISOString().split('T')[0]);
    setAmount(String(Math.round(claim.amount)));
    setDescription(claim.cleanDescription || '');
    setVehiclePlate((claim.vehiclePlate || '').toUpperCase());
    setKmBefore(claim.kmBefore !== null && claim.kmBefore !== undefined ? String(claim.kmBefore) : '');
    setKmAfter(claim.kmAfter !== null && claim.kmAfter !== undefined ? String(claim.kmAfter) : '');
    clearAllPhotos();
    setDraftRestored(false);
    setActiveTab('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast.success('Data klaim disalin ke formulir. Silakan perbaiki & unggah foto bukti baru.', { duration: 4000 });
  };

  const openSelectedPhotosLightbox = (clickedSlot: 'receipt' | 0 | 1 | 2) => {
    const items: LightboxImageItem[] = [];
    let targetIndex = 0;

    if (receiptPreview) {
      if (clickedSlot === 'receipt') targetIndex = items.length;
      items.push({ url: receiptPreview, title: 'Foto Bon / Struk' });
    }
    const labels = ['KM Sebelum', 'KM Sesudah', 'Eviden Tambahan'];
    evidencePreviews.forEach((url, idx) => {
      if (url) {
        if (clickedSlot === idx) targetIndex = items.length;
        items.push({ url, title: labels[idx] });
      }
    });

    if (items.length > 0) setPreviewLightbox({ images: items, index: targetIndex });
  };

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;

    const previewUrl = URL.createObjectURL(file);
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    setReceiptFile(file);
    setReceiptPreview(previewUrl);
    setCompressedReceipt(null);
    setCompressingSlots((prev) => ({ ...prev, receipt: true }));

    try {
      const compressed = await compressClaimImage(file);
      setCompressedReceipt(compressed);
    } catch (err: any) {
      URL.revokeObjectURL(previewUrl);
      setReceiptFile(null);
      setReceiptPreview(null);
      setCompressedReceipt(null);
      toast.error(err?.message || 'Foto struk tidak dapat diproses. Coba pilih foto lain.');
    } finally {
      setCompressingSlots((prev) => ({ ...prev, receipt: false }));
    }
  };

  const handleClearReceipt = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    setReceiptFile(null);
    setReceiptPreview(null);
    setCompressedReceipt(null);
  };

  const handleEvidenceChange = async (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;

    const slotKey = `ev${index}`;
    const previewUrl = URL.createObjectURL(file);

    setEvidencePreviews((prev) => {
      const next = [...prev];
      if (next[index]) URL.revokeObjectURL(next[index]!);
      next[index] = previewUrl;
      return next;
    });
    setEvidenceFiles((prev) => { const n = [...prev]; n[index] = file; return n; });
    setCompressedEvidence((prev) => { const n = [...prev]; n[index] = null; return n; });
    setCompressingSlots((prev) => ({ ...prev, [slotKey]: true }));

    try {
      const compressed = await compressClaimImage(file);
      setCompressedEvidence((prev) => { const n = [...prev]; n[index] = compressed; return n; });
    } catch (err: any) {
      URL.revokeObjectURL(previewUrl);
      setEvidenceFiles((prev) => { const n = [...prev]; n[index] = null; return n; });
      setEvidencePreviews((prev) => { const n = [...prev]; n[index] = null; return n; });
      setCompressedEvidence((prev) => { const n = [...prev]; n[index] = null; return n; });
      toast.error(err?.message || 'Foto bukti tidak dapat diproses. Coba pilih foto lain.');
    } finally {
      setCompressingSlots((prev) => ({ ...prev, [slotKey]: false }));
    }
  };

  const handleClearEvidence = (e: React.MouseEvent, index: number) => {
    e.stopPropagation();
    setEvidencePreviews((prev) => {
      const next = [...prev];
      if (next[index]) URL.revokeObjectURL(next[index]!);
      next[index] = null;
      return next;
    });
    setEvidenceFiles((prev) => { const n = [...prev]; n[index] = null; return n; });
    setCompressedEvidence((prev) => { const n = [...prev]; n[index] = null; return n; });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (multiBranchEnabled && !branchId) return void toast.error('Branch / area operasional wajib dipilih.');
    if (!categoryId) return void toast.error('Kategori biaya wajib dipilih.');
    if (!expenseDate) return void toast.error('Tanggal bon wajib diisi.');
    if (!amount || Number(amount) <= 0) return void toast.error('Nominal pengeluaran harus lebih dari Rp 0.');
    if (!description.trim()) return void toast.error('Deskripsi pekerjaan / nomor tiket wajib diisi.');
    if (isKmInvalid) return void toast.error('KM Sesudah tidak boleh lebih kecil dari KM Sebelum.');
    if (isAnyCompressing) return void toast.error('Foto masih sedang diproses, tunggu sebentar lalu kirim lagi.');
    if (!compressedReceipt) return void toast.error('Foto Bon/Struk wajib diunggah.');
    if (!compressedEvidence[0]) return void toast.error('Foto KM Sebelum wajib diunggah.');
    if (!compressedEvidence[1]) return void toast.error('Foto KM Sesudah wajib diunggah.');

    setLoading(true);
    setSubmitStage('upload');
    setSubmitProgress(8);
    const toastId = toast.loading('Mengunggah foto bukti...');

    try {
      if (!profile.id) {
        toast.error('Profil sesi belum termuat. Silakan muat ulang halaman.', { id: toastId });
        setLoading(false);
        setSubmitStage(null);
        setSubmitProgress(0);
        return;
      }

      const uploadItems: Array<{ file: File; prefix: string }> = [
        { file: compressedReceipt, prefix: 'receipt' },
        { file: compressedEvidence[0], prefix: 'ev1' },
        { file: compressedEvidence[1], prefix: 'ev2' },
      ];
      if (compressedEvidence[2]) {
        uploadItems.push({ file: compressedEvidence[2], prefix: 'ev3' });
      }

      const urls = await uploadClaimPhotosBatch(uploadItems, profile.id, (pct) => {
        setSubmitProgress(Math.max(10, Math.min(88, Math.round(pct * 0.88))));
        toast.loading(`Mengunggah foto bukti... ${pct}%`, { id: toastId });
      });

      setSubmitStage('saving');
      setSubmitProgress(94);
      toast.loading('Menyimpan data laporan...', { id: toastId });

      const formData = new FormData();
      if (multiBranchEnabled && branchId) formData.append('branchId', branchId);
      formData.append('amount', amount);
      formData.append('description', description.trim());
      formData.append('categoryId', categoryId);
      formData.append('expenseDate', expenseDate);
      if (kmBefore) formData.append('kmBefore', kmBefore);
      if (kmAfter) formData.append('kmAfter', kmAfter);
      if (vehiclePlate.trim()) formData.append('vehiclePlate', vehiclePlate.trim().toUpperCase());

      formData.append('receiptUrl', urls[0]);
      formData.append('evidence1Url', urls[1]);
      formData.append('evidence2Url', urls[2]);
      if (urls[3]) formData.append('evidence3Url', urls[3]);

      const result = await submitReimbursement(formData);

      if (result.success) {
        setSubmitProgress(100);
        toast.success(result.message, { id: toastId });
        resetFormState(true);
        setActiveTab('stats');
        getTechnicianStats(selectedMonth).then((data) => { if (data) setStats(data); });
      } else {
        toast.error(result.message, { id: toastId });
      }
    } catch (error: any) {
      console.error('Submit Error:', error);
      toast.error(error?.message || 'Gagal mengirim laporan. Pastikan koneksi stabil.', { id: toastId });
    } finally {
      setLoading(false);
      setSubmitStage(null);
      setSubmitProgress(0);
    }
  };

  const unreadActivityCount = useMemo(() => {
    if (lastSeenActivityTs === null) return 0;
    return activities.filter((item) => new Date(item.updatedAt).getTime() > lastSeenActivityTs).length;
  }, [activities, lastSeenActivityTs]);

  const openActivityCenter = () => {
    setActivitySheetOpen(true);
    const nowTs = Date.now();
    setLastSeenActivityTs(nowTs);
    try {
      localStorage.setItem(SEEN_ACTIVITY_STORAGE_KEY, String(nowTs));
    } catch {}
    getTechnicianActivity().then((fresh) => {
      if (fresh) setActivities(fresh);
    });
  };

  const handleCopyReference = async (refCode: string) => {
    try {
      await navigator.clipboard.writeText(refCode);
      setCopiedRef(refCode);
      toast.success('Referensi transfer disalin.');
      window.setTimeout(() => setCopiedRef((prev) => (prev === refCode ? null : prev)), 2000);
    } catch {
      toast.error('Gagal menyalin referensi.');
    }
  };

  const handleConfirmLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logoutUser();
      window.location.href = '/login';
    } catch {
      setLoggingOut(false);
      toast.error('Gagal keluar dari akun.');
    }
  };

  const jumpToRejectedHistory = () => {
    setHistoryStatus('REJECTED');
    setActiveTab('history');
    setActivitySheetOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const formatRp = (angka: number) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(angka);

  const formatDateTimeWIB = (date: Date | string) => {
    const d = new Date(date);
    const datePart = d.toLocaleDateString('id-ID', {
      day: '2-digit',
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

  const initials = profile.name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const mobileTabTitle =
    activeTab === 'form'
      ? 'Portal Teknisi'
      : activeTab === 'stats'
        ? 'Statistik & Pencairan'
        : activeTab === 'history'
          ? 'Riwayat Klaim'
          : 'Akun Saya';

  const [selYear, selMonth] = selectedMonth.split('-');
  const selectedMonthName = MONTHS[parseInt(selMonth, 10) - 1];

  const jumpToHistoryStatus = (status: 'ALL' | 'PENDING' | 'APPROVED' | 'PAID' | 'REJECTED') => {
    setHistoryStatus(status);
    setHistorySearch('');
    setActiveTab('history');
  };

  const paidPercent =
    stats.totalActiveAmount > 0 ? (stats.paid / stats.totalActiveAmount) * 100 : 0;
  const approvedPercent =
    stats.totalActiveAmount > 0 ? (stats.approved / stats.totalActiveAmount) * 100 : 0;
  const pendingPercent =
    stats.totalActiveAmount > 0 ? (stats.pending / stats.totalActiveAmount) * 100 : 0;

  const TECH_CATEGORY_COLORS = ['#059669', '#2563EB', '#D97706', '#E11D48', '#7C3AED', '#64748B'];

  return (
    <div className="min-h-dvh bg-canvas flex flex-col font-sans pb-24 sm:pb-10">

      {/* HEADER SOLID ANTI-GLASS (BERSIH & AMAN — KELUAR DIPINDAH KE TAB AKUN) */}
      <header className="bg-surface sticky top-0 z-20 border-b border-line px-4 sm:px-6 pt-safe pb-3 flex justify-between items-center">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 bg-ink rounded-xl flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4 text-canvas" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-ink tracking-tight leading-none">OpsClaim</h1>
            <p className="text-[11px] font-medium text-muted mt-0.5 truncate">{mobileTabTitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {/* PUSAT AKTIVITAS & NOTIFIKASI */}
          <button
            type="button"
            onClick={openActivityCenter}
            aria-label="Pusat Aktivitas dan Notifikasi"
            className="relative btn-tactile w-9 h-9 rounded-xl sm:rounded-lg bg-surface hover:bg-muted-surface text-body hover:text-ink border border-line flex items-center justify-center transition-colors"
          >
            <Bell className="w-4 h-4" />
            {(unreadActivityCount > 0 || stats.rejectedCount > 0) && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums border-2 border-surface">
                {unreadActivityCount > 0 ? Math.min(9, unreadActivityCount) : stats.rejectedCount}
              </span>
            )}
          </button>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-6 py-4 sm:py-7 flex justify-center w-full">
        <div className="w-full max-w-lg space-y-4 sm:space-y-5">

          {/* KARTU PROFIL RINGKAS (TAMPIL DI KLAIM/STATISTIK/RIWAYAT, KETUK KE TAB AKUN) */}
          {activeTab !== 'account' && (
            <button
              type="button"
              onClick={() => setActiveTab('account')}
              className="w-full text-left card-luxury bg-surface rounded-2xl sm:rounded-xl p-4 sm:p-5 border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex items-center gap-3.5 group"
            >
              <div className="w-12 h-12 bg-muted-surface rounded-xl sm:rounded-lg flex items-center justify-center border border-line shrink-0">
                <Wrench className="w-5 h-5 text-body" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-bold text-ink truncate">{profile.name}</h2>
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 truncate">{profile.position || 'Teknisi Lapangan'}</p>
                <div className="flex items-center gap-3 mt-1 text-xs font-medium text-muted tabular-nums">
                  <span className="flex items-center gap-1"><IdCard className="w-3.5 h-3.5 text-muted" /> {profile.nik || '-'}</span>
                  <span className="flex items-center gap-1"><Smartphone className="w-3.5 h-3.5 text-muted" /> {profile.phone || '-'}</span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-faint group-hover:text-ink group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>
          )}

          {/* BANNER PERINGATAN CEPAT JIKA ADA BON DITOLAK */}
          {stats.rejectedCount > 0 && activeTab !== 'history' && activeTab !== 'account' && (
            <div className="luxury-panel-in bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/70 rounded-2xl sm:rounded-xl px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-rose-100 dark:bg-rose-900/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-700 dark:text-rose-300 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-rose-900 dark:text-rose-100 truncate">
                    {stats.rejectedCount} Bon Ditolak di {selectedMonthName}
                  </p>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 truncate">
                    Cek alasan penolakan &amp; ajukan ulang.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={jumpToRejectedHistory}
                className="btn-tactile px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0"
              >
                Periksa
              </button>
            </div>
          )}

          {/* TAB NAVIGASI DESKTOP/TABLET (4 TAB SEIMBANG) */}
          <div className="hidden sm:grid grid-cols-4 bg-segmented p-1 rounded-xl border border-line">
            {[
              { key: 'form', label: 'Klaim', icon: <FileText className="w-4 h-4" /> },
              { key: 'stats', label: 'Statistik', icon: <BarChart2 className="w-4 h-4" /> },
              { key: 'history', label: 'Riwayat', icon: <List className="w-4 h-4" />, badge: stats.rejectedCount },
              { key: 'account', label: 'Akun', icon: <User className="w-4 h-4" /> },
            ].map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key as any)}
                  className={`relative btn-tactile py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
                    isActive ? 'text-ink' : 'text-muted hover:text-ink'
                  }`}
                >
                  {isActive && (
                    <m.span
                      layoutId="submit-tab-pill"
                      transition={LUXURY_SPRING}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-lg bg-surface shadow-[0_1px_2px_rgba(20,20,19,0.08)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {tab.icon}
                    <span>{tab.label}</span>
                    {tab.badge && tab.badge > 0 ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold leading-none tabular-nums">
                        {tab.badge}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: FORM KLAIM BARU */}
          {activeTab === 'form' && (
            <div className="luxury-panel-in space-y-4">
              <div className="flex items-end justify-between gap-2 px-0.5">
                <div>
                  <h3 className="text-lg font-bold text-ink tracking-tight">Formulir Klaim</h3>
                  <p className="text-xs text-muted mt-0.5">Lengkapi detail bon dan unggah 3 foto wajib.</p>
                </div>
                {draftRestored && (
                  <button
                    type="button"
                    onClick={() => {
                      resetFormState(false);
                      toast('Draft formulir dibersihkan.');
                    }}
                    className="text-xs font-semibold text-body bg-surface hover:bg-muted-surface border border-line-strong px-2.5 py-1.5 rounded-lg transition-colors shrink-0"
                  >
                    Reset Draft
                  </button>
                )}
              </div>

              <form onSubmit={handleSubmit} noValidate className="space-y-5 bg-surface p-5 sm:p-6 rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
                {/* PILIHAN BRANCH DINAMIS (HANYA MUNCUL JIKA MODE MULTI-BRANCH AKTIF) */}
                {multiBranchEnabled && (
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-body flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-muted" />
                      <span>
                        Branch / Area Operasional <span className="text-rose-600 dark:text-rose-400">*</span>
                      </span>
                    </label>
                    {branches.length === 0 ? (
                      <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-xs font-semibold text-amber-800 dark:text-amber-300">
                        Belum ada daftar branch aktif. Silakan hubungi Admin / Super Admin.
                      </div>
                    ) : (
                      <div role="radiogroup" aria-label="Pilih Branch Operasional" className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {branches.map((b) => {
                          const isSelected = branchId === b.id;
                          return (
                            <button
                              key={b.id}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              disabled={loading}
                              onClick={() => setBranchId(b.id)}
                              className={`relative btn-tactile px-3 py-2.5 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                                isSelected
                                  ? 'text-white dark:text-[#141413] border-transparent'
                                  : 'bg-subtle text-body border-line-strong hover:bg-muted-surface hover:text-ink'
                              }`}
                            >
                              {isSelected && (
                                <m.span
                                  layoutId="submit-branch-pill"
                                  transition={LUXURY_SPRING}
                                  aria-hidden="true"
                                  className="absolute inset-0 rounded-lg bg-[#141413] dark:bg-[#F3F3EE] border border-[#141413] dark:border-[#F3F3EE]"
                                />
                              )}
                              <span
                                className={`relative z-10 w-2 h-2 rounded-full shrink-0 ${
                                  isSelected
                                    ? 'bg-emerald-400 dark:bg-emerald-600'
                                    : 'border border-line-strong bg-surface'
                                }`}
                              />
                              <span className="relative z-10 truncate">{b.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label htmlFor="categoryId" className="block text-xs font-semibold text-body">Kategori <span className="text-rose-600 dark:text-rose-400">*</span></label>
                    <select
                      id="categoryId"
                      name="categoryId"
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      required
                      disabled={loading}
                      className="w-full px-3 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm font-medium outline-none transition-colors disabled:opacity-50"
                    >
                      <option value="">Pilih kategori...</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="expenseDate" className="block text-xs font-semibold text-body">Tgl Bon <span className="text-rose-600 dark:text-rose-400">*</span></label>
                    <input
                      type="date"
                      id="expenseDate"
                      name="expenseDate"
                      value={expenseDate}
                      onChange={(e) => setExpenseDate(e.target.value)}
                      required
                      disabled={loading}
                      className="w-full px-3 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm font-medium tabular-nums outline-none transition-colors disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="amount" className="block text-xs font-semibold text-body">Nominal Pengeluaran <span className="text-rose-600 dark:text-rose-400">*</span></label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none"><span className="text-muted font-bold text-sm">Rp</span></div>
                    <input
                      type="text"
                      inputMode="numeric"
                      id="amount"
                      name="amount"
                      value={formatThousandsID(amount)}
                      onChange={(e) => setAmount(parseDigitsOnly(e.target.value))}
                      required
                      disabled={loading}
                      placeholder="0"
                      className="w-full pl-10 pr-4 py-3 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink font-bold text-xl tabular-nums outline-none transition-colors placeholder:text-faint disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="description" className="block text-xs font-semibold text-body">Deskripsi Pekerjaan / Nomor Tiket <span className="text-rose-600 dark:text-rose-400">*</span></label>
                  <textarea
                    id="description"
                    name="description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    required
                    rows={2}
                    disabled={loading}
                    placeholder="Contoh: Beli bensin untuk tiket #12345..."
                    className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm font-medium outline-none transition-colors resize-none placeholder:text-faint disabled:opacity-50"
                  ></textarea>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="vehiclePlate" className="block text-xs font-semibold text-body">Plat Kendaraan</label>
                  <input
                    type="text"
                    id="vehiclePlate"
                    name="vehiclePlate"
                    value={vehiclePlate}
                    onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                    disabled={loading}
                    placeholder="Contoh: B 1234 XYZ"
                    className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm font-semibold uppercase outline-none transition-colors placeholder:normal-case placeholder:text-faint placeholder:font-normal disabled:opacity-50"
                  />
                </div>

                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <label htmlFor="kmBefore" className="block text-xs font-semibold text-body">KM Sebelum</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        id="kmBefore"
                        name="kmBefore"
                        value={kmBefore}
                        onChange={(e) => setKmBefore(parseDigitsOnly(e.target.value))}
                        disabled={loading}
                        placeholder="0"
                        className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink font-bold text-base tabular-nums outline-none transition-colors placeholder:text-faint disabled:opacity-50"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="kmAfter" className="block text-xs font-semibold text-body">KM Sesudah</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        id="kmAfter"
                        name="kmAfter"
                        value={kmAfter}
                        onChange={(e) => setKmAfter(parseDigitsOnly(e.target.value))}
                        disabled={loading}
                        placeholder="0"
                        className={`w-full px-3.5 py-2.5 bg-surface border rounded-lg text-ink font-bold text-base tabular-nums outline-none transition-colors placeholder:text-faint disabled:opacity-50 ${
                          isKmInvalid ? 'border-rose-500 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/15' : 'border-line-strong focus:border-ink focus:ring-2 focus:ring-ink/10'
                        }`}
                      />
                    </div>
                  </div>

                  {isKmInvalid && (
                    <p className="text-xs font-semibold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> KM Sesudah tidak boleh lebih kecil dari KM Sebelum.
                    </p>
                  )}
                  {kmDistance !== null && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-muted-surface border border-line text-xs font-semibold text-ink tabular-nums">
                      <Gauge className="w-3.5 h-3.5 text-body" /> Jarak Tempuh: {kmDistance.toLocaleString('id-ID')} km
                    </div>
                  )}
                </div>

                <div className="w-full h-px bg-line"></div>

                {/* 1. FOTO BON / STRUK */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-ink">1. Foto Bon / Struk <span className="text-rose-600 dark:text-rose-400">*</span></label>
                  <div className={`relative border border-dashed rounded-xl overflow-hidden transition-colors ${receiptPreview ? 'bg-emerald-50/40 border-emerald-400' : 'border-line-strong bg-subtle hover:bg-muted-surface'}`}>
                    {receiptPreview ? (
                      <div className="relative h-44 w-full bg-[#141413]">
                        <img src={receiptPreview} alt="Preview Struk" className="w-full h-full object-contain" />
                        {compressingSlots.receipt && (
                          <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-2 z-20">
                            <Loader2 className="w-5 h-5 text-white animate-spin" />
                            <span className="text-xs font-semibold text-white">Mengompres foto...</span>
                          </div>
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-black/80 px-3 py-2 flex items-center justify-between gap-2 z-10">
                          <span className="text-xs font-semibold text-emerald-300 truncate flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 shrink-0" /> {receiptFile?.name || 'Struk terpilih'}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openSelectedPhotosLightbox('receipt')}
                              className="px-2.5 py-1 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors"
                            >
                              <ZoomIn className="w-3.5 h-3.5" /> Lihat
                            </button>
                            <label className="px-2.5 py-1 rounded-md bg-surface text-ink hover:bg-muted-surface text-[11px] font-semibold cursor-pointer transition-colors">
                              Ganti
                              <input type="file" accept="image/*" disabled={loading} className="hidden" onChange={handleReceiptChange} />
                            </label>
                            <button
                              type="button"
                              disabled={loading}
                              onClick={handleClearReceipt}
                              className="p-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white transition-colors"
                              title="Hapus foto struk"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <label className="p-5 flex flex-col items-center justify-center text-center cursor-pointer w-full">
                        <input type="file" id="receipt" name="receipt" accept="image/*" disabled={loading} className="hidden" onChange={handleReceiptChange} />
                        <div className="w-11 h-11 rounded-lg border border-line bg-surface mb-2.5 flex items-center justify-center">
                          <Receipt className="w-5 h-5 text-body" />
                        </div>
                        <p className="text-sm font-semibold text-ink">Ketuk untuk pilih Foto Struk</p>
                        <p className="text-xs text-muted mt-0.5">Preview foto langsung muncul sebelum dikirim</p>
                      </label>
                    )}
                  </div>
                </div>

                {/* 2. FOTO BUKTI LAPANGAN */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-ink">
                    2. Foto Bukti Lapangan <span className="text-muted font-medium">(2 Wajib, 1 Opsional)</span>
                  </label>
                  <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                    {[
                      { id: 1, idx: 0, label: 'KM Sebelum', req: true },
                      { id: 2, idx: 1, label: 'KM Sesudah', req: true },
                      { id: 3, idx: 2, label: 'Eviden Tmbh', req: false },
                    ].map((item) => {
                      const previewUrl = evidencePreviews[item.idx];
                      const isCompressing = compressingSlots[`ev${item.idx}`];
                      return (
                        <div
                          key={item.id}
                          className={`relative border ${item.req ? 'border-dashed' : 'border-dotted'} rounded-xl overflow-hidden h-32 transition-colors ${
                            previewUrl ? 'border-emerald-400 bg-[#141413]' : 'border-line-strong bg-subtle hover:bg-muted-surface'
                          }`}
                        >
                          {previewUrl ? (
                            <>
                              <img
                                src={previewUrl}
                                alt={item.label}
                                onClick={() => openSelectedPhotosLightbox(item.idx as 0 | 1 | 2)}
                                className="w-full h-full object-cover cursor-pointer"
                              />
                              {isCompressing && (
                                <div className="absolute inset-0 bg-black/70 flex items-center justify-center z-20">
                                  <Loader2 className="w-5 h-5 text-white animate-spin" />
                                </div>
                              )}
                              <button
                                type="button"
                                disabled={loading}
                                onClick={(e) => handleClearEvidence(e, item.idx)}
                                className="absolute top-1.5 right-1.5 z-10 p-1 rounded-full bg-black/75 hover:bg-rose-600 text-white transition-colors"
                                title="Hapus foto"
                              >
                                <X className="w-3 h-3" />
                              </button>
                              <div className="absolute inset-x-0 bottom-0 bg-black/80 px-1.5 py-1 flex items-center justify-between gap-1 z-10">
                                <span className="text-[9px] font-bold text-emerald-300 uppercase truncate">{item.label}</span>
                                <label className="text-[9px] font-semibold text-white hover:underline cursor-pointer shrink-0">
                                  Ganti
                                  <input type="file" accept="image/*" disabled={loading} className="hidden" onChange={(e) => handleEvidenceChange(e, item.idx)} />
                                </label>
                              </div>
                            </>
                          ) : (
                            <label className="w-full h-full p-2.5 flex flex-col items-center justify-center text-center cursor-pointer">
                              <input type="file" id={`evidence${item.id}`} name={`evidence${item.id}`} accept="image/*" disabled={loading} className="hidden" onChange={(e) => handleEvidenceChange(e, item.idx)} />
                              <span className="mb-1.5 text-body">
                                {item.id === 3 ? <Plus className="w-5 h-5" /> : <Camera className="w-5 h-5" />}
                              </span>
                              <p className="text-[10px] font-semibold text-ink leading-tight">{item.label}</p>
                              <span className={`text-[9px] font-medium mt-0.5 ${item.req ? 'text-rose-600 dark:text-rose-400' : 'text-muted'}`}>
                                {item.req ? 'Wajib' : 'Opsional'}
                              </span>
                            </label>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 space-y-2">
                  <button
                    type="submit"
                    disabled={loading || isAnyCompressing || isKmInvalid}
                    className={`relative overflow-hidden btn-tactile w-full h-[52px] sm:h-auto sm:py-3 px-6 bg-[#141413] hover:bg-[#2A2A27] dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-white font-semibold text-sm rounded-xl sm:rounded-lg flex justify-center items-center gap-2 disabled:cursor-not-allowed ${
                      loading || isAnyCompressing
                        ? 'btn-loading-sheen opacity-95'
                        : 'disabled:bg-line disabled:text-faint'
                    }`}
                  >
                    {loading && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 bg-emerald-500/25 dark:bg-emerald-600/20 transition-all duration-300 ease-out"
                        style={{ width: `${submitProgress}%` }}
                      />
                    )}
                    <span className="relative z-10 flex items-center justify-center gap-2 tabular-nums">
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          {submitStage === 'saving'
                            ? 'Menyimpan Laporan...'
                            : `Mengunggah Foto... ${submitProgress}%`}
                        </>
                      ) : isAnyCompressing ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" /> Memproses Foto...
                        </>
                      ) : (
                        <>
                          Kirim Laporan <Send className="w-4 h-4" />
                        </>
                      )}
                    </span>
                  </button>
                  {loading && (
                    <div className="w-full h-1 rounded-full bg-muted-surface overflow-hidden">
                      <div
                        className="h-full bg-ink rounded-full transition-all duration-300 ease-out"
                        style={{ width: `${submitProgress}%` }}
                      />
                    </div>
                  )}
                </div>
              </form>
            </div>
          )}

          {/* TAB 2: STATISTIK */}
          {activeTab === 'stats' && (
            <div className="luxury-panel-in space-y-4">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="text-lg font-bold text-ink tracking-tight">Ringkasan Laporan</h3>

                <TechnicianMonthPicker value={selectedMonth} onChange={setSelectedMonth} />
              </div>

              {/* BANNER PERINGATAN BON DITOLAK (JIKA ADA DI BULAN INI) */}
              {stats.rejectedCount > 0 && (
                <button
                  type="button"
                  onClick={() => jumpToHistoryStatus('REJECTED')}
                  className="card-luxury w-full text-left bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/70 rounded-xl p-3.5 flex items-center justify-between gap-3 group"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-rose-100 dark:bg-rose-900/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-700 dark:text-rose-300 shrink-0 mt-0.5">
                      <AlertTriangle className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                        {stats.rejectedCount} Bon Ditolak pada {selectedMonthName} {selYear}
                      </p>
                      <p className="text-[11px] text-rose-800/85 dark:text-rose-300/85 mt-0.5">
                        Ketuk untuk lihat alasan penolakan &amp; ajukan ulang.
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </button>
              )}

              {/* HERO TOTAL PENGAJUAN & PROGRESS BAR PENCAIRAN */}
              <div className="card-metric bg-surface border border-line-strong rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Total Pengajuan · {selectedMonthName} {selYear}
                    </p>
                    <p className="text-2xl sm:text-3xl font-bold text-ink tracking-tight tabular-nums mt-1">
                      <AnimatedCurrency value={stats.totalActiveAmount} />
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
                      {Math.round(paidPercent)}% Cair
                    </span>
                    <p className="text-[11px] font-medium text-muted mt-1 tabular-nums">
                      {stats.totalActiveCount} bon aktif
                    </p>
                  </div>
                </div>

                {/* MULTI-SEGMENT PROGRESS BAR */}
                <div className="space-y-2">
                  <div className="w-full h-2.5 rounded-full bg-muted-surface overflow-hidden flex gap-0.5 p-0.5 border border-line">
                    {paidPercent > 0 && (
                      <m.div
                        key={`prog-paid-${selectedMonth}-${stats.paid}`}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.5, ease: LUXURY_EASE }}
                        style={{ width: `${Math.max(paidPercent, 3)}%`, transformOrigin: 'left' }}
                        className="h-full bg-emerald-600 dark:bg-emerald-500 first:rounded-l-full last:rounded-r-full"
                      />
                    )}
                    {approvedPercent > 0 && (
                      <m.div
                        key={`prog-app-${selectedMonth}-${stats.approved}`}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.5, delay: 0.06, ease: LUXURY_EASE }}
                        style={{ width: `${Math.max(approvedPercent, 3)}%`, transformOrigin: 'left' }}
                        className="h-full bg-blue-600 dark:bg-blue-500 first:rounded-l-full last:rounded-r-full"
                      />
                    )}
                    {pendingPercent > 0 && (
                      <m.div
                        key={`prog-pend-${selectedMonth}-${stats.pending}`}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.5, delay: 0.12, ease: LUXURY_EASE }}
                        style={{ width: `${Math.max(pendingPercent, 3)}%`, transformOrigin: 'left' }}
                        className="h-full bg-amber-500 dark:bg-amber-400 first:rounded-l-full last:rounded-r-full"
                      />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-500" />
                      Cair <strong className="text-ink">{Math.round(paidPercent)}%</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-500" />
                      Antrean <strong className="text-ink">{Math.round(approvedPercent)}%</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-500 dark:bg-amber-400" />
                      Dicek <strong className="text-ink">{Math.round(pendingPercent)}%</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* 3 KARTU METRIK RUPIAH + JUMLAH BON (KETUK LOMPAT KE TAB RIWAYAT TERFILTER) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => jumpToHistoryStatus('PENDING')}
                  className="card-luxury text-left bg-surface p-4 rounded-xl border border-line hover:border-amber-300 dark:hover:border-amber-800/80 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex sm:flex-col items-center sm:items-start justify-between gap-2 group"
                >
                  <div>
                    <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" /> Sedang Dicek
                    </p>
                    <p className="text-lg font-bold text-ink mt-1.5 sm:mt-2 tabular-nums">
                      <AnimatedCurrency value={stats.pending} />
                    </p>
                  </div>
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-muted group-hover:text-ink tabular-nums sm:w-full sm:justify-between sm:pt-2 sm:border-t sm:border-line/70">
                    <span>{stats.pendingCount} bon</span>
                    <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => jumpToHistoryStatus('APPROVED')}
                  className="card-luxury text-left bg-surface p-4 rounded-xl border border-line hover:border-blue-300 dark:hover:border-blue-800/80 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex sm:flex-col items-center sm:items-start justify-between gap-2 group"
                >
                  <div>
                    <p className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                      <Building className="w-3.5 h-3.5" /> Menunggu Cair
                    </p>
                    <p className="text-lg font-bold text-ink mt-1.5 sm:mt-2 tabular-nums">
                      <AnimatedCurrency value={stats.approved} />
                    </p>
                  </div>
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-muted group-hover:text-ink tabular-nums sm:w-full sm:justify-between sm:pt-2 sm:border-t sm:border-line/70">
                    <span>{stats.approvedCount} bon</span>
                    <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => jumpToHistoryStatus('PAID')}
                  className="card-luxury text-left bg-surface p-4 rounded-xl border border-line hover:border-emerald-300 dark:hover:border-emerald-800/80 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex sm:flex-col items-center sm:items-start justify-between gap-2 group"
                >
                  <div>
                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Sudah Cair
                    </p>
                    <p className="text-lg font-bold text-ink mt-1.5 sm:mt-2 tabular-nums">
                      <AnimatedCurrency value={stats.paid} />
                    </p>
                  </div>
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-muted group-hover:text-ink tabular-nums sm:w-full sm:justify-between sm:pt-2 sm:border-t sm:border-line/70">
                    <span>{stats.paidCount} bon</span>
                    <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>
              </div>

              {/* HERO POSISI ANTREAN */}
              <div className="card-metric bg-surface text-ink border border-line p-4 sm:p-5 rounded-xl flex items-center justify-between gap-4 shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
                <div>
                  <p className="text-[11px] font-semibold text-muted uppercase tracking-wider">Posisi Antrean Pencairan</p>
                  <p className="text-xs sm:text-sm text-body mt-0.5">Urutan giliran transfer dana Anda</p>
                </div>
                <div className="bg-muted-surface border border-line px-4 py-2 rounded-lg text-2xl font-bold text-ink tabular-nums shrink-0">
                  {stats.queuePosition > 0 ? `#${stats.queuePosition}` : '-'}
                </div>
              </div>

              {/* MINI GRAFIK TREN 6 BULAN PRIBADI (LINE CHART RINGKAS) */}
              {stats.monthlyTrend && stats.monthlyTrend.length > 0 && (
                <TechnicianMiniTrendChart
                  points={stats.monthlyTrend}
                  selectedMonth={selectedMonth}
                />
              )}

              {/* RINCIAN BIAYA PER KATEGORI PRIBADI */}
              <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] space-y-3.5">
                <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
                  <div>
                    <h4 className="text-sm font-bold text-ink flex items-center gap-2">
                      <PieChart className="w-4 h-4 text-body" /> Rincian Biaya per Kategori
                    </h4>
                    <p className="text-[11px] text-muted mt-0.5">
                      Komposisi pengajuan aktif Anda di {selectedMonthName} {selYear}.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-muted bg-subtle border border-line px-2 py-0.5 rounded-md tabular-nums shrink-0">
                    {stats.categories.length} Pos
                  </span>
                </div>

                {stats.categories.length === 0 ? (
                  <p className="text-xs text-muted text-center py-4">
                    Belum ada pengeluaran kategori pada periode ini.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {stats.categories.map((cat, idx) => {
                      const color = TECH_CATEGORY_COLORS[idx % TECH_CATEGORY_COLORS.length];
                      return (
                        <div key={cat.id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{ backgroundColor: color }}
                              />
                              <span className="font-bold text-ink truncate">{cat.name}</span>
                              <span className="text-[11px] text-muted tabular-nums shrink-0">
                                ({cat.count} bon)
                              </span>
                            </span>
                            <span className="font-bold text-ink tabular-nums shrink-0">
                              {formatRp(cat.total)}{' '}
                              <span className="text-muted font-semibold">
                                · {cat.percent.toFixed(0)}%
                              </span>
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-muted-surface overflow-hidden">
                            <m.div
                              key={`tech-cat-${selectedMonth}-${cat.id}`}
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: 1 }}
                              transition={{
                                duration: 0.5,
                                delay: 0.06 + idx * 0.045,
                                ease: LUXURY_EASE,
                              }}
                              style={{
                                width: `${Math.max(cat.percent, 2)}%`,
                                backgroundColor: color,
                                transformOrigin: 'left',
                              }}
                              className="h-full rounded-full"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* SLIP / RIWAYAT PENCAIRAN (PAYOUT BATCH PER TRANSFER) */}
              <div className="pt-2 space-y-3">
                <div className="flex items-center justify-between px-0.5">
                  <div>
                    <h4 className="text-sm font-bold text-ink flex items-center gap-2">
                      <Banknote className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      Slip Pencairan Dana
                    </h4>
                    <p className="text-[11px] text-muted mt-0.5">
                      Cocokkan total transfer masuk ke rekening dengan rincian bon.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-muted bg-surface border border-line px-2.5 py-1 rounded-md tabular-nums shrink-0">
                    {payouts.length} Transfer
                  </span>
                </div>

                {payoutsLoading ? (
                  <div className="space-y-2.5">
                    {[0, 1].map((i) => (
                      <div key={i} className="bg-surface rounded-2xl sm:rounded-xl border border-line p-4 space-y-2.5">
                        <div className="flex justify-between">
                          <div className="luxury-skeleton h-5 w-24 rounded-md" />
                          <div className="luxury-skeleton h-4 w-28 rounded" />
                        </div>
                        <div className="flex justify-between items-end">
                          <div className="luxury-skeleton h-6 w-32 rounded" />
                          <div className="luxury-skeleton h-4 w-20 rounded" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : payouts.length === 0 ? (
                  <div className="bg-surface border border-dashed border-line-strong rounded-2xl sm:rounded-xl p-7 text-center">
                    <Banknote className="w-8 h-8 mx-auto text-faint mb-2" />
                    <p className="text-sm font-bold text-ink">Belum Ada Pencairan</p>
                    <p className="text-xs text-muted mt-1">
                      Slip transfer untuk periode {selectedMonthName} {selYear} akan muncul di sini setelah dana dicairkan Admin.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {payouts.map((slip) => (
                      <button
                        key={slip.id}
                        type="button"
                        onClick={() => setSelectedPayoutSlip(slip)}
                        className="w-full text-left card-luxury bg-surface rounded-2xl sm:rounded-xl border border-line overflow-hidden shadow-[0_1px_2px_rgba(20,20,19,0.04)] group"
                      >
                        <div className="px-4 py-2.5 bg-subtle border-b border-line flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 text-[10px] font-semibold px-2 py-0.5 rounded-md inline-flex items-center gap-1 shrink-0">
                              <CheckCircle2 className="w-3 h-3" /> Dana Cair
                            </span>
                            {slip.branchName && (
                              <span className="bg-surface text-body border border-line text-[10px] font-semibold px-2 py-0.5 rounded-md inline-flex items-center gap-1 truncate">
                                <Building2 className="w-2.5 h-2.5 shrink-0" /> {slip.branchName}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-medium text-muted tabular-nums shrink-0">
                            {formatDateTimeWIB(slip.createdAt)}
                          </span>
                        </div>

                        <div className="p-4 flex items-center justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums leading-none">
                              {formatRp(slip.totalAmount)}
                            </p>
                            <p className="text-xs text-muted tabular-nums">
                              {slip.expenseCount} Bon digabung · Oleh {slip.paidByName}
                            </p>
                            {slip.paymentReference && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-muted-surface border border-line text-[11px] font-mono font-semibold text-ink">
                                Ref: {slip.paymentReference}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 text-xs font-semibold text-muted group-hover:text-ink shrink-0">
                            <span className="hidden sm:inline">Slip</span>
                            <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: RIWAYAT KLAIM */}
          {activeTab === 'history' && (
            <div className="luxury-panel-in space-y-4">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="text-lg font-bold text-ink tracking-tight">Riwayat Klaim</h3>

                <TechnicianMonthPicker value={selectedMonth} onChange={setSelectedMonth} />
              </div>

              {!claimsLoading && claims.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {HISTORY_STATUS_FILTERS.map((f) => {
                      const isActive = historyStatus === f.key;
                      return (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setHistoryStatus(f.key)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors border shrink-0 flex items-center gap-1.5 ${
                            isActive
                              ? 'bg-ink text-canvas border-ink'
                              : 'bg-surface text-body border-line hover:bg-muted-surface'
                          }`}
                        >
                          <span>{f.label}</span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${isActive ? 'bg-canvas/20 text-canvas' : 'bg-muted-surface text-muted'}`}>
                            {historyStatusCounts[f.key] ?? 0}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Cari deskripsi, kategori, plat, nominal..."
                      className="w-full pl-9 pr-9 py-2.5 bg-surface border border-line-strong rounded-lg text-xs text-ink placeholder:text-faint outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors"
                    />
                    {historySearch && (
                      <button type="button" onClick={() => setHistorySearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {claimsLoading && (
                <div className="space-y-3" aria-label="Memuat riwayat klaim">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="bg-surface rounded-xl border border-line overflow-hidden shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
                      <div className="px-4 py-2.5 bg-subtle border-b border-line flex items-center justify-between">
                        <div className="luxury-skeleton h-5 w-20 rounded-md" />
                        <div className="luxury-skeleton h-3.5 w-24 rounded" />
                      </div>
                      <div className="p-4 flex items-start justify-between gap-3">
                        <div className="space-y-2 flex-1">
                          <div className="luxury-skeleton h-4 w-36 rounded" />
                          <div className="luxury-skeleton h-3 w-4/5 rounded" />
                        </div>
                        <div className="luxury-skeleton h-5 w-24 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!claimsLoading && filteredClaims.length === 0 && (
                <div className="bg-surface border border-dashed border-line-strong rounded-xl p-10 text-center">
                  <List className="w-10 h-10 mx-auto text-faint mb-3" />
                  <p className="text-ink font-bold text-base">
                    {claims.length === 0 ? 'Belum Ada Klaim' : 'Tidak Ditemukan'}
                  </p>
                  <p className="text-muted text-xs mt-1">
                    {claims.length === 0 ? 'Tidak ada data klaim untuk periode ini.' : 'Coba ubah kata kunci pencarian atau filter status.'}
                  </p>
                </div>
              )}

              {!claimsLoading && filteredClaims.length > 0 && (
                <div className="space-y-3">
                  {filteredClaims.map((claim) => {
                    const statusBadge =
                      claim.status === 'PENDING'
                        ? { cls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70', icon: <Clock className="w-3 h-3" />, label: 'Menunggu' }
                        : claim.status === 'APPROVED'
                          ? { cls: 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/70', icon: <CheckCircle2 className="w-3 h-3" />, label: 'Disetujui' }
                          : claim.status === 'PAID'
                            ? { cls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70', icon: <CheckCircle2 className="w-3 h-3" />, label: 'Sudah Cair' }
                            : { cls: 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/70', icon: <XCircle className="w-3 h-3" />, label: 'Ditolak' };

                    return (
                      <div
                        key={claim.id}
                        onClick={() => setSelectedClaimId(claim.id)}
                        className={`card-luxury bg-surface rounded-xl border shadow-[0_1px_2px_rgba(20,20,19,0.04)] overflow-hidden cursor-pointer ${
                          claim.status === 'REJECTED' ? 'border-rose-200 dark:border-rose-800/70' : 'border-line'
                        }`}
                      >
                        <div className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${claim.status === 'REJECTED' ? 'bg-rose-50/50 dark:bg-rose-950/35 border-rose-100 dark:border-rose-800/60' : 'bg-subtle border-line'}`}>
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border inline-flex items-center gap-1 ${statusBadge.cls}`}>
                            {statusBadge.icon} {statusBadge.label}
                          </span>
                          <span className="text-xs text-muted font-medium tabular-nums">
                            Tgl Bon: {new Date(claim.expenseDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })}
                          </span>
                        </div>

                        <div className="p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-bold text-ink truncate">{claim.categoryName}</p>
                                {claim.branchName && (
                                  <span className="text-[10px] font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 px-1.5 py-0.5 rounded inline-flex items-center gap-1">
                                    <Building2 className="w-2.5 h-2.5" /> {claim.branchName}
                                  </span>
                                )}
                                {claim.vehiclePlate && (
                                  <span className="text-[10px] font-semibold text-body bg-muted-surface border border-line px-1.5 py-0.5 rounded inline-flex items-center gap-1 uppercase">
                                    <Car className="w-2.5 h-2.5" /> {claim.vehiclePlate}
                                  </span>
                                )}
                              </div>
                              {(claim.cleanDescription || claim.description) && (
                                <p className="text-xs text-muted mt-1 line-clamp-2">
                                  {claim.cleanDescription || claim.description}
                                </p>
                              )}
                            </div>
                            <div className="flex flex-col items-end gap-2 shrink-0">
                              <p className="text-base font-bold text-ink whitespace-nowrap tabular-nums">
                                {formatRp(claim.amount)}
                              </p>
                              {claim.status === 'PENDING' && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingClaimId(claim.id);
                                  }}
                                  className="px-2.5 py-1 bg-muted-surface hover:bg-line text-ink text-[11px] font-semibold rounded-md border border-line-strong transition-colors flex items-center gap-1"
                                >
                                  <Edit2 className="w-3 h-3" /> Edit Bon
                                </button>
                              )}
                              {claim.status === 'REJECTED' && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleResubmitClaim(claim);
                                  }}
                                  className="px-2.5 py-1 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:bg-rose-950/75 dark:hover:bg-rose-950/80 text-rose-700 dark:text-rose-400 text-[11px] font-semibold rounded-md border border-rose-200 dark:border-rose-800/70 transition-colors flex items-center gap-1"
                                >
                                  <RotateCcw className="w-3 h-3" /> Ajukan Ulang
                                </button>
                              )}
                            </div>
                          </div>

                          {claim.status === 'REJECTED' && claim.rejectionReason && (
                            <div className="mt-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 rounded-lg p-3">
                              <p className="text-[10px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider mb-0.5 flex items-center gap-1">
                                <XCircle className="w-3 h-3" /> Alasan Penolakan
                              </p>
                              <p className="text-xs font-semibold text-rose-900 dark:text-rose-200 leading-relaxed">
                                {claim.rejectionReason}
                              </p>
                            </div>
                          )}

                          <div className="mt-3 pt-2.5 border-t border-line/70 flex items-center justify-between gap-2 text-[11px] text-muted tabular-nums">
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="w-3 h-3 shrink-0" />
                              Diinput: {formatDateTimeWIB(claim.createdAt)}
                            </span>
                            <span className="inline-flex items-center gap-0.5 font-semibold text-body">
                              Detail <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: AKUN & PENGATURAN (NATIVE MOBILE PROFILE TAB) */}
          {activeTab === 'account' && (
            <div className="luxury-panel-in space-y-4">
              {/* HERO IDENTITAS AKUN */}
              <div className="bg-surface rounded-2xl sm:rounded-xl border border-line p-5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] space-y-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-ink text-canvas flex items-center justify-center text-base font-bold shrink-0 shadow-[0_6px_16px_rgba(20,20,19,0.14)]">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold text-ink tracking-tight truncate leading-tight">
                      {profile.name}
                    </h3>
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 truncate">
                      {profile.position || 'Teknisi Lapangan'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-line text-xs">
                  <div className="bg-subtle border border-line rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 min-w-0">
                    <Mail className="w-4 h-4 text-muted shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Email</p>
                      <p className="font-semibold text-ink truncate">{profile.email || '-'}</p>
                    </div>
                  </div>
                  <div className="bg-subtle border border-line rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 min-w-0">
                    <IdCard className="w-4 h-4 text-muted shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">NIK &amp; WhatsApp</p>
                      <p className="font-semibold text-ink tabular-nums truncate">
                        {profile.nik || '-'} · {profile.phone || '-'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* MENU PENGATURAN NATIVE LIST */}
              <div className="bg-surface rounded-2xl sm:rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] divide-y divide-line overflow-hidden">
                <Link
                  href="/profile?tab=profile"
                  className="btn-tactile px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-subtle transition-colors group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-muted-surface border border-line flex items-center justify-center text-ink shrink-0">
                      <User className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink leading-tight">Edit Profil &amp; Data Diri</p>
                      <p className="text-xs text-muted mt-0.5 truncate">Perbarui nama, email, NIK, jabatan &amp; WA</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-faint group-hover:text-ink group-hover:translate-x-0.5 transition-all shrink-0" />
                </Link>

                <Link
                  href="/profile?tab=password"
                  className="btn-tactile px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-subtle transition-colors group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 flex items-center justify-center text-amber-700 dark:text-amber-400 shrink-0">
                      <ShieldCheck className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink leading-tight">Keamanan &amp; Password</p>
                      <p className="text-xs text-muted mt-0.5 truncate">Ubah kata sandi akun operasional Anda</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-faint group-hover:text-ink group-hover:translate-x-0.5 transition-all shrink-0" />
                </Link>

                <button
                  type="button"
                  onClick={openActivityCenter}
                  className="w-full text-left btn-tactile px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-subtle transition-colors group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 flex items-center justify-center text-blue-700 dark:text-blue-400 shrink-0">
                      <Bell className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink leading-tight">Pusat Aktivitas &amp; Notifikasi</p>
                      <p className="text-xs text-muted mt-0.5 truncate">Pantau status bon disetujui, cair, atau ditolak</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {unreadActivityCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums">
                        {unreadActivityCount} Baru
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 text-faint group-hover:text-ink group-hover:translate-x-0.5 transition-all" />
                  </div>
                </button>

                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-muted-surface border border-line flex items-center justify-center text-ink shrink-0">
                      <Palette className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink leading-tight">Tema Tampilan</p>
                      <p className="text-xs text-muted mt-0.5">Mode Terang atau Gelap</p>
                    </div>
                  </div>
                  <ThemeToggle showLabels />
                </div>
              </div>

              {/* TOMBOL KELUAR AMAN (DENGAN KONFIRMASI) */}
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(true)}
                className="btn-tactile w-full h-[50px] sm:h-auto sm:py-3 px-4 rounded-2xl sm:rounded-xl bg-surface hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/70 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Keluar dari Akun</span>
              </button>
            </div>
          )}

          <div className="pt-4">
            <VandizaBrand />
          </div>
        </div>
      </main>

      {/* MOBILE NATIVE 4-TAB BOTTOM TAB BAR (THUMB-ZONE NAVIGATION) */}
      <nav
        aria-label="Navigasi Portal Teknisi"
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-line px-2 pt-1.5 pb-safe shadow-[0_-6px_22px_rgba(20,20,19,0.06)] dark:shadow-[0_-8px_24px_rgba(0,0,0,0.45)]"
      >
        <div className="grid grid-cols-4 gap-1 max-w-md mx-auto">
          {[
            { key: 'form', label: 'Klaim', icon: <FileText className="w-5 h-5" /> },
            { key: 'stats', label: 'Statistik', icon: <BarChart2 className="w-5 h-5" /> },
            { key: 'history', label: 'Riwayat', icon: <List className="w-5 h-5" />, badge: stats.rejectedCount },
            { key: 'account', label: 'Akun', icon: <User className="w-5 h-5" /> },
          ].map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveTab(tab.key as any);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`relative btn-tactile flex flex-col items-center justify-center py-2 px-1 rounded-xl transition-colors ${
                  isActive ? 'text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                {isActive && (
                  <m.span
                    layoutId="submit-mobile-tab-pill"
                    transition={LUXURY_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-xl bg-muted-surface border border-line"
                  />
                )}
                <span className="relative z-10 flex items-center justify-center mb-1">
                  {tab.icon}
                  {tab.badge && tab.badge > 0 ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums border border-surface">
                      {tab.badge}
                    </span>
                  ) : null}
                </span>
                <span className={`relative z-10 text-[11px] leading-none ${isActive ? 'font-bold' : 'font-medium'}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* BOTTOM SHEET: SLIP RINCIAN PENCAIRAN (PAYOUT BATCH) */}
      {selectedPayoutSlip && (
        <ModalPortal onClose={() => setSelectedPayoutSlip(null)}>
          <div
            onClick={() => setSelectedPayoutSlip(null)}
            className="luxury-backdrop-in fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl w-full max-w-lg shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-2xl overflow-hidden max-h-[92dvh] sm:max-h-[90dvh] flex flex-col"
            >
              <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-line-strong" />
              </div>

              <div className="px-5 sm:px-6 pt-3 pb-4 sm:py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                    <Banknote className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-ink leading-tight">Slip Pencairan Dana</h3>
                    <p className="text-xs text-muted mt-0.5 tabular-nums">
                      {formatDateTimeWIB(selectedPayoutSlip.createdAt)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPayoutSlip(null)}
                  className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-muted-surface transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
                {/* Total Transfer Banner */}
                <div className="bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl p-4 text-center space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                    Total Dana Ditransfer
                  </p>
                  <p className="text-3xl font-bold text-emerald-800 dark:text-emerald-200 tabular-nums tracking-tight">
                    {formatRp(selectedPayoutSlip.totalAmount)}
                  </p>
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 tabular-nums">
                    Gabungan {selectedPayoutSlip.expenseCount} bon disetujui
                  </p>
                </div>

                {/* Metadata Transfer */}
                <div className="bg-subtle border border-line rounded-xl p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">Diproses Oleh</span>
                    <span className="font-semibold text-ink">{selectedPayoutSlip.paidByName}</span>
                  </div>
                  {selectedPayoutSlip.branchName && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted">Branch</span>
                      <span className="font-semibold text-ink">{selectedPayoutSlip.branchName}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
                    <span className="text-muted">Referensi Transfer</span>
                    {selectedPayoutSlip.paymentReference ? (
                      <button
                        type="button"
                        onClick={() => handleCopyReference(selectedPayoutSlip.paymentReference!)}
                        className="btn-tactile inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface border border-line-strong font-mono font-semibold text-ink text-[11px]"
                      >
                        <span>{selectedPayoutSlip.paymentReference}</span>
                        {copiedRef === selectedPayoutSlip.paymentReference ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-muted" />
                        )}
                      </button>
                    ) : (
                      <span className="text-muted italic">Tidak dicatat</span>
                    )}
                  </div>
                </div>

                {/* Daftar Rincian Bon dalam Batch */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Rincian Bon dalam Transfer Ini
                  </p>
                  <div className="bg-surface border border-line rounded-xl divide-y divide-line overflow-hidden">
                    {selectedPayoutSlip.items.map((item) => (
                      <div key={item.id} className="p-3.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-ink">{item.categoryName}</span>
                            <span className="text-[11px] text-muted tabular-nums">
                              {new Date(item.expenseDate).toLocaleDateString('id-ID', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                          </div>
                          <p className="text-xs text-muted mt-0.5 line-clamp-2">{item.description}</p>
                        </div>
                        <span className="text-xs font-bold text-ink tabular-nums whitespace-nowrap">
                          {formatRp(item.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="px-5 sm:px-6 pt-3.5 pb-safe-lg sm:py-4 border-t border-line bg-subtle shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedPayoutSlip(null)}
                  className="btn-tactile w-full h-12 sm:h-auto sm:py-2.5 px-4 text-sm font-semibold text-ink bg-surface hover:bg-muted-surface border border-line-strong rounded-xl sm:rounded-lg transition-colors"
                >
                  Tutup Slip
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* BOTTOM SHEET: PUSAT AKTIVITAS & NOTIFIKASI */}
      {activitySheetOpen && (
        <ModalPortal onClose={() => setActivitySheetOpen(false)}>
          <div
            onClick={() => setActivitySheetOpen(false)}
            className="luxury-backdrop-in fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl w-full max-w-lg shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-2xl overflow-hidden max-h-[88dvh] flex flex-col"
            >
              <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-line-strong" />
              </div>

              <div className="px-5 sm:px-6 pt-3 pb-4 sm:py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-muted-surface border border-line flex items-center justify-center text-ink">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-ink leading-tight">Aktivitas &amp; Notifikasi</h3>
                    <p className="text-xs text-muted mt-0.5">Pembaruan status klaim terbaru Anda</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActivitySheetOpen(false)}
                  className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-muted-surface transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-2.5">
                {activities.length === 0 ? (
                  <div className="py-12 text-center">
                    <Bell className="w-9 h-9 mx-auto text-faint mb-2.5" />
                    <p className="text-sm font-bold text-ink">Belum Ada Pembaruan</p>
                    <p className="text-xs text-muted mt-1">
                      Notifikasi akan muncul saat bon Anda disetujui, dicairkan, atau ditolak Admin.
                    </p>
                  </div>
                ) : (
                  activities.map((act) => {
                    const isRejected = act.status === 'REJECTED';
                    const isPaid = act.status === 'PAID';
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => {
                          if (isRejected) {
                            jumpToRejectedHistory();
                          } else {
                            setActivitySheetOpen(false);
                            setSelectedClaimId(act.id);
                          }
                        }}
                        className={`w-full text-left btn-tactile p-3.5 rounded-2xl border transition-colors flex items-start gap-3 ${
                          isRejected
                            ? 'bg-rose-50/70 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/70'
                            : 'bg-subtle border-line hover:bg-muted-surface'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                            isRejected
                              ? 'bg-rose-100 dark:bg-rose-900/60 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                              : isPaid
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-400'
                                : 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800/70 text-blue-700 dark:text-blue-400'
                          }`}
                        >
                          {isRejected ? (
                            <XCircle className="w-4 h-4" />
                          ) : isPaid ? (
                            <Banknote className="w-4 h-4" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-ink truncate">
                              {isRejected ? 'Bon Ditolak' : isPaid ? 'Dana Sudah Cair' : 'Bon Disetujui'} · {act.categoryName}
                            </p>
                            <span className="text-xs font-bold text-ink tabular-nums shrink-0">
                              {formatRp(act.amount)}
                            </span>
                          </div>
                          {isRejected && act.rejectionReason ? (
                            <p className="text-xs text-rose-800 dark:text-rose-200 mt-1 line-clamp-2">
                              Alasan: {act.rejectionReason}
                            </p>
                          ) : isPaid && act.paymentReference ? (
                            <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-1 font-mono">
                              Ref: {act.paymentReference}
                            </p>
                          ) : (
                            <p className="text-xs text-muted mt-1">
                              {isPaid ? 'Dana klaim Anda telah ditransfer.' : 'Masuk antrean pencairan Admin.'}
                            </p>
                          )}
                          <p className="text-[11px] text-muted mt-1.5 tabular-nums">
                            {formatDateTimeWIB(act.updatedAt)}
                            {act.branchName ? ` · ${act.branchName}` : ''}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="px-5 sm:px-6 pt-3.5 pb-safe-lg sm:py-4 border-t border-line bg-subtle shrink-0">
                <button
                  type="button"
                  onClick={() => setActivitySheetOpen(false)}
                  className="btn-tactile w-full h-12 sm:h-auto sm:py-2.5 px-4 text-sm font-semibold text-ink bg-surface hover:bg-muted-surface border border-line-strong rounded-xl sm:rounded-lg transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* KONFIRMASI KELUAR AKUN (AMAN DARI SALAH KETUK DI LAPANGAN) */}
      <ConfirmModal
        open={logoutConfirmOpen}
        title="Keluar dari OpsClaim?"
        subtitle={profile.name}
        variant="danger"
        confirmText="Ya, Keluar"
        cancelText="Batal"
        loading={loggingOut}
        description={
          <p>
            Pastikan laporan yang sedang Anda kerjakan sudah terkirim sebelum keluar dari akun.
          </p>
        }
        onConfirm={handleConfirmLogout}
        onClose={() => setLogoutConfirmOpen(false)}
      />

      {previewLightbox && (
        <ImageLightbox
          images={previewLightbox.images}
          initialIndex={previewLightbox.index}
          onClose={() => setPreviewLightbox(null)}
          showDownload={false}
        />
      )}

      {editingClaimId && (
        <EditClaimModal
          claimId={editingClaimId}
          userId={profile.id}
          categories={categories}
          multiBranchEnabled={multiBranchEnabled}
          branches={branches}
          onClose={() => setEditingClaimId(null)}
          onSuccess={() => {
            setEditingClaimId(null);
            toast.success('Laporan Anda berhasil diperbarui!');
            getTechnicianClaims(selectedMonth).then((data) => { if (data) setClaims(data); });
            getTechnicianStats(selectedMonth).then((data) => { if (data) setStats(data); });
          }}
        />
      )}

      {selectedClaimId && (
        <ClaimDetailModal
          claimId={selectedClaimId}
          onClose={() => setSelectedClaimId(null)}
        />
      )}
    </div>
  );
}

// ============================================================================
// MODAL EDIT BON OLEH TEKNISI (WARM FINTECH PAPER)
// ============================================================================
function EditClaimModal({
  claimId,
  userId,
  categories,
  multiBranchEnabled,
  branches,
  onClose,
  onSuccess,
}: {
  claimId: string;
  userId?: string;
  categories: Category[];
  multiBranchEnabled: boolean;
  branches: BranchOption[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [formData, setFormData] = useState({
    branchId: '',
    categoryId: '',
    expenseDate: '',
    amount: '',
    description: '',
    vehiclePlate: '',
    kmBefore: '',
    kmAfter: '',
  });

  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [compressedReceipt, setCompressedReceipt] = useState<File | null>(null);
  const [compressedEvidence, setCompressedEvidence] = useState<(File | null)[]>([null, null, null]);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [evidencePreviews, setEvidencePreviews] = useState<(string | null)[]>([null, null, null]);
  const [compressingCount, setCompressingCount] = useState(0);

  useEffect(() => {
    getClaimForEdit(claimId).then((res) => {
      if (res.success && res.expense) {
        const d = res.expense;
        setFormData({
          branchId: d.branchId || '',
          categoryId: d.categoryId,
          expenseDate: new Date(d.expenseDate).toISOString().split('T')[0],
          amount: String(Math.round(d.amount)),
          description: d.description || '',
          vehiclePlate: d.vehiclePlate || '',
          kmBefore: d.kmBefore !== null && d.kmBefore !== undefined ? String(d.kmBefore) : '',
          kmAfter: d.kmAfter !== null && d.kmAfter !== undefined ? String(d.kmAfter) : '',
        });
      } else {
        setLoadError(res.message || 'Gagal memuat data');
      }
      setLoading(false);
    }).catch(() => {
      setLoadError('Gagal memuat data laporan. Periksa koneksi Anda.');
      setLoading(false);
    });
  }, [claimId]);

  useEffect(() => {
    return () => {
      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
      evidencePreviews.forEach((u) => { if (u) URL.revokeObjectURL(u); });
    };
  }, []);

  const isKmInvalid =
    Boolean(formData.kmBefore) &&
    Boolean(formData.kmAfter) &&
    parseInt(formData.kmAfter, 10) < parseInt(formData.kmBefore, 10);

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    setReceiptFile(file);
    setReceiptPreview(url);
    setCompressedReceipt(null);
    setCompressingCount((c) => c + 1);
    try {
      setCompressedReceipt(await compressClaimImage(file));
    } catch (err: any) {
      URL.revokeObjectURL(url);
      setReceiptFile(null);
      setReceiptPreview(null);
      setCompressedReceipt(null);
      toast.error(err?.message || 'Foto tidak dapat diproses.');
    } finally {
      setCompressingCount((c) => Math.max(0, c - 1));
    }
  };

  const handleEvidenceChange = async (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    setEvidencePreviews((prev) => {
      const next = [...prev];
      if (next[index]) URL.revokeObjectURL(next[index]!);
      next[index] = url;
      return next;
    });
    setCompressedEvidence((prev) => { const n = [...prev]; n[index] = null; return n; });
    setCompressingCount((c) => c + 1);
    try {
      const compressed = await compressClaimImage(file);
      setCompressedEvidence((prev) => { const n = [...prev]; n[index] = compressed; return n; });
    } catch (err: any) {
      URL.revokeObjectURL(url);
      setEvidencePreviews((prev) => { const n = [...prev]; n[index] = null; return n; });
      setCompressedEvidence((prev) => { const n = [...prev]; n[index] = null; return n; });
      toast.error(err?.message || 'Foto tidak dapat diproses.');
    } finally {
      setCompressingCount((c) => Math.max(0, c - 1));
    }
  };

  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isKmInvalid) return void setErrorMsg('KM Sesudah tidak boleh lebih kecil dari KM Sebelum.');
    if (compressingCount > 0) return void setErrorMsg('Foto masih sedang diproses, tunggu sebentar.');

    setSubmitting(true);
    setErrorMsg('');

    try {
      const payload = new FormData();
      if (multiBranchEnabled && formData.branchId) payload.append('branchId', formData.branchId);
      payload.append('amount', formData.amount);
      payload.append('description', formData.description);
      payload.append('categoryId', formData.categoryId);
      payload.append('expenseDate', formData.expenseDate);
      if (formData.kmBefore) payload.append('kmBefore', formData.kmBefore);
      if (formData.kmAfter) payload.append('kmAfter', formData.kmAfter);
      if (formData.vehiclePlate) payload.append('vehiclePlate', formData.vehiclePlate);

      const uploadQueue: Array<{ field: string; prefix: string; file: File }> = [];
      if (compressedReceipt) uploadQueue.push({ field: 'receiptUrl', prefix: 'receipt-edit', file: compressedReceipt });
      if (compressedEvidence[0]) uploadQueue.push({ field: 'evidence1Url', prefix: 'ev1-edit', file: compressedEvidence[0] });
      if (compressedEvidence[1]) uploadQueue.push({ field: 'evidence2Url', prefix: 'ev2-edit', file: compressedEvidence[1] });
      if (compressedEvidence[2]) uploadQueue.push({ field: 'evidence3Url', prefix: 'ev3-edit', file: compressedEvidence[2] });

      const toastId = uploadQueue.length > 0 ? toast.loading('Mengunggah pembaruan foto...') : undefined;

      try {
        if (uploadQueue.length > 0) {
          if (!userId) throw new Error('Sesi pengguna belum siap. Muat ulang halaman.');
          const urls = await uploadClaimPhotosBatch(
            uploadQueue.map(({ file, prefix }) => ({ file, prefix })),
            userId,
            toastId ? (pct) => toast.loading(`Mengunggah pembaruan foto... ${pct}%`, { id: toastId }) : undefined
          );
          uploadQueue.forEach((item, idx) => {
            payload.append(item.field, urls[idx]);
          });
        }

        if (toastId) toast.loading('Menyimpan perubahan laporan...', { id: toastId });

        const result = await updateReimbursement(claimId, payload);
        if (toastId) toast.dismiss(toastId);

        if (result.success) {
          onSuccess();
        } else {
          setErrorMsg(result.message);
          toast.error(result.message);
        }
      } catch (uploadErr) {
        if (toastId) toast.dismiss(toastId);
        throw uploadErr;
      }
    } catch (error: any) {
      const msg = error?.message || 'Gagal menyimpan pembaruan. Pastikan koneksi stabil.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal onClose={submitting ? undefined : onClose}>
      <div
        onClick={() => { if (!submitting) onClose(); }}
        className="luxury-backdrop-in fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl w-full max-w-lg shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-2xl overflow-hidden max-h-[92dvh] sm:max-h-[90dvh] flex flex-col"
        >
          <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
            <div className="w-10 h-1 rounded-full bg-line-strong" />
          </div>
          <div className="px-5 sm:px-6 pt-3 pb-4 sm:py-4 border-b border-line flex justify-between items-center shrink-0">
            <div>
              <h3 className="text-base font-bold text-ink flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-body" /> Edit Bon Laporan
              </h3>
              <p className="text-xs text-muted mt-0.5">Perbarui data sebelum diverifikasi Admin</p>
            </div>
            <button type="button" disabled={submitting} onClick={onClose} className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-muted-surface transition-colors"><X className="w-4 h-4" /></button>
          </div>

          <div className="p-6 overflow-y-auto flex-1">
            {loading ? (
              <div className="space-y-4 py-1" aria-label="Memuat formulir edit">
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="luxury-skeleton h-11 rounded-lg" />
                  <div className="luxury-skeleton h-11 rounded-lg" />
                </div>
                <div className="luxury-skeleton h-12 rounded-lg" />
                <div className="luxury-skeleton h-20 rounded-lg" />
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="luxury-skeleton h-11 rounded-lg" />
                  <div className="luxury-skeleton h-11 rounded-lg" />
                </div>
              </div>
            ) : loadError ? (
              <div className="p-4 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 rounded-lg flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <p className="text-rose-800 dark:text-rose-300 text-xs font-semibold">{loadError}</p>
              </div>
            ) : (
              <form id="editForm" onSubmit={handleSubmitEdit} className="space-y-4">
                {errorMsg && (
                  <div className="p-3.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 rounded-lg flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <p className="text-rose-800 dark:text-rose-300 text-xs font-semibold">{errorMsg}</p>
                  </div>
                )}

                {multiBranchEnabled && branches.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-body flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-muted" /> Branch / Area Operasional
                    </label>
                    <div role="radiogroup" aria-label="Pilih Branch Operasional" className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {branches.map((b) => {
                        const isSelected = formData.branchId === b.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            disabled={submitting}
                            onClick={() => setFormData({ ...formData, branchId: b.id })}
                            className={`relative btn-tactile px-3 py-2 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                              isSelected
                                ? 'text-white dark:text-[#141413] border-transparent'
                                : 'bg-subtle text-body border-line-strong hover:bg-muted-surface hover:text-ink'
                            }`}
                          >
                            {isSelected && (
                              <m.span
                                layoutId="edit-claim-branch-pill"
                                transition={LUXURY_SPRING}
                                aria-hidden="true"
                                className="absolute inset-0 rounded-lg bg-[#141413] dark:bg-[#F3F3EE] border border-[#141413] dark:border-[#F3F3EE]"
                              />
                            )}
                            <span
                              className={`relative z-10 w-2 h-2 rounded-full shrink-0 ${
                                isSelected
                                  ? 'bg-emerald-400 dark:bg-emerald-600'
                                  : 'border border-line-strong bg-surface'
                              }`}
                            />
                            <span className="relative z-10 truncate">{b.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3.5">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-body">Kategori</label>
                    <select
                      required
                      disabled={submitting}
                      className="w-full px-3 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink text-ink text-sm outline-none disabled:opacity-50"
                      value={formData.categoryId}
                      onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                    >
                      <option value="">Pilih...</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-body">Tgl Bon</label>
                    <input
                      type="date"
                      required
                      disabled={submitting}
                      className="w-full px-3 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink text-ink text-sm tabular-nums outline-none disabled:opacity-50"
                      value={formData.expenseDate}
                      onChange={(e) => setFormData({ ...formData, expenseDate: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-body">Nominal (Rp)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted font-bold text-sm">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      disabled={submitting}
                      className="w-full pl-9 pr-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink text-ink font-bold text-lg tabular-nums outline-none disabled:opacity-50"
                      value={formatThousandsID(formData.amount)}
                      onChange={(e) => setFormData({ ...formData, amount: parseDigitsOnly(e.target.value) })}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-body">Deskripsi / Nomor Tiket</label>
                  <textarea
                    required
                    rows={2}
                    disabled={submitting}
                    className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink text-ink text-sm outline-none resize-none disabled:opacity-50"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  ></textarea>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-body">Plat Nomor Kendaraan</label>
                  <input
                    type="text"
                    disabled={submitting}
                    className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink text-ink text-sm font-semibold uppercase outline-none disabled:opacity-50"
                    placeholder="Contoh: B 1234 ABC"
                    value={formData.vehiclePlate}
                    onChange={(e) => setFormData({ ...formData, vehiclePlate: e.target.value.toUpperCase() })}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-body">KM Sebelum</label>
                      <input type="text" inputMode="numeric" pattern="[0-9]*" disabled={submitting} className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm tabular-nums outline-none disabled:opacity-50" value={formData.kmBefore} onChange={(e) => setFormData({ ...formData, kmBefore: parseDigitsOnly(e.target.value) })} />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-body">KM Sesudah</label>
                      <input type="text" inputMode="numeric" pattern="[0-9]*" disabled={submitting} className={`w-full px-3.5 py-2.5 bg-surface border rounded-lg text-ink text-sm tabular-nums outline-none disabled:opacity-50 ${isKmInvalid ? 'border-rose-500' : 'border-line-strong'}`} value={formData.kmAfter} onChange={(e) => setFormData({ ...formData, kmAfter: parseDigitsOnly(e.target.value) })} />
                    </div>
                  </div>
                  {isKmInvalid && (
                    <p className="text-xs font-semibold text-rose-700 dark:text-rose-400 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> KM Sesudah harus lebih besar atau sama dengan KM Sebelum.
                    </p>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-muted-surface border border-line text-xs text-body leading-relaxed">
                  Foto sebelumnya sudah tersimpan. Unggah foto di bawah hanya jika ingin menimpa foto yang salah.
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-ink">Ganti Foto Struk</label>
                  <label className={`relative border border-dashed rounded-xl overflow-hidden flex flex-col items-center justify-center text-center transition-colors cursor-pointer ${receiptPreview ? 'border-emerald-400 bg-[#141413] h-32' : 'border-line-strong bg-subtle hover:bg-muted-surface p-4'}`}>
                    <input type="file" disabled={submitting} accept="image/*" className="hidden" onChange={handleReceiptChange} />
                    {receiptPreview ? (
                      <>
                        <img src={receiptPreview} alt="Struk baru" className="w-full h-full object-contain" />
                        <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded bg-black/80 text-[10px] font-semibold text-emerald-300">{receiptFile?.name || 'Siap Timpa'}</span>
                      </>
                    ) : (
                      <>
                        <Receipt className="w-5 h-5 text-body mb-1" />
                        <p className="text-xs font-semibold text-body">Ketuk untuk Timpa Foto Struk</p>
                      </>
                    )}
                  </label>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-ink">Ganti Bukti Lapangan</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 1, idx: 0, label: 'KM Sblm' },
                      { id: 2, idx: 1, label: 'KM Ssdh' },
                      { id: 3, idx: 2, label: 'Evid Tmbh' },
                    ].map((item) => (
                      <label key={item.id} className={`relative border border-dashed rounded-xl overflow-hidden flex flex-col items-center justify-center text-center cursor-pointer h-24 transition-colors ${evidencePreviews[item.idx] ? 'border-emerald-400 bg-[#141413]' : 'border-line-strong bg-subtle hover:bg-muted-surface p-2'}`}>
                        <input type="file" disabled={submitting} accept="image/*" className="hidden" onChange={(e) => handleEvidenceChange(e, item.idx)} />
                        {evidencePreviews[item.idx] ? (
                          <>
                            <img src={evidencePreviews[item.idx]!} alt={item.label} className="w-full h-full object-cover" />
                            <span className="absolute inset-x-0 bottom-0 bg-black/80 text-[9px] font-bold text-emerald-300 py-0.5 uppercase">{item.label}</span>
                          </>
                        ) : (
                          <>
                            <Camera className="w-4 h-4 text-body mb-1" />
                            <p className="text-[10px] font-semibold text-body">{item.label}</p>
                          </>
                        )}
                      </label>
                    ))}
                  </div>
                </div>
              </form>
            )}
          </div>

          <div className="px-5 sm:px-6 pt-3.5 pb-safe-lg sm:py-4 border-t border-line bg-subtle shrink-0 grid grid-cols-2 sm:flex sm:justify-end gap-2.5">
            <button type="button" disabled={submitting} onClick={onClose} className="btn-tactile h-12 sm:h-auto sm:py-2 px-4 text-xs font-semibold text-ink bg-surface hover:bg-muted-surface border border-line-strong rounded-xl sm:rounded-lg transition-colors disabled:opacity-50">
              Batal
            </button>
            <button type="submit" form="editForm" disabled={loading || submitting || compressingCount > 0 || Boolean(loadError) || isKmInvalid} className={`btn-tactile h-12 sm:h-auto sm:py-2 px-5 text-xs font-semibold text-white bg-[#141413] hover:bg-[#2A2A27] dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] rounded-xl sm:rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60 ${submitting || compressingCount > 0 ? 'btn-loading-sheen !opacity-90 cursor-wait' : ''}`}>
              {submitting ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Menyimpan...</> : compressingCount > 0 ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Memproses Foto...</> : 'Simpan Perbaikan'}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

// ============================================================================
// MODAL DETAIL KLAIM UNTUK TEKNISI (WARM FINTECH PAPER)
// ============================================================================
function ClaimDetailModal({ claimId, onClose }: { claimId: string; onClose: () => void }) {
  const [loading, setLoading] = useState(true);
  const [claim, setClaim] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    getClaimDetail(claimId).then((res) => {
      if (res.success && res.expense) setClaim(res.expense);
      else setErrorMsg(res.message || 'Gagal memuat detail laporan');
      setLoading(false);
    });
  }, [claimId]);

  const formatRp = (angka: number) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(angka);

  const formatModalDateTimeWIB = (date: Date | string) => {
    const d = new Date(date);
    const datePart = d.toLocaleDateString('id-ID', {
      day: '2-digit',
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

  let rejectionReason = null;
  if (claim && claim.status === 'REJECTED' && claim.description && claim.description.includes('REJECTED:')) {
    const match = claim.description.match(/REJECTED:\s*(.+?)(?:\n|$)/);
    if (match) rejectionReason = match[1].trim();
  }

  const cleanDescription = (desc: string | null) =>
    desc ? desc.replace(/REJECTED:\s*.+?(\n|$)/, '').trim() : '';

  const getStatusConfig = (status: string) => {
    const configs = {
      PENDING: { icon: <Clock className="w-4 h-4" />, label: 'Menunggu Dicek', bg: 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300', desc: 'Laporan Anda sedang dalam antrean verifikasi oleh Admin.' },
      APPROVED: { icon: <CheckCircle2 className="w-4 h-4" />, label: 'Disetujui', bg: 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800/70 text-blue-800 dark:text-blue-300', desc: 'Laporan disetujui dan menunggu pencairan dana oleh Admin.' },
      PAID: { icon: <CheckCircle2 className="w-4 h-4" />, label: 'Sudah Cair', bg: 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300', desc: 'Dana klaim Anda telah berhasil dicairkan.' },
      REJECTED: { icon: <XCircle className="w-4 h-4" />, label: 'Ditolak', bg: 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300', desc: 'Laporan Anda ditolak oleh Admin. Periksa alasan penolakan di bawah.' },
    };
    return configs[status as keyof typeof configs] || configs.PENDING;
  };

  const getAttachmentLabel = (type: string) => {
    const labels = {
      RECEIPT: 'BON / STRUK',
      EVIDENCE_1: 'KM SEBELUM',
      EVIDENCE_2: 'KM SESUDAH',
      EVIDENCE_3: 'EVIDEN TAMBAHAN',
    };
    return labels[type as keyof typeof labels] || 'FOTO BUKTI';
  };

  const lightboxImages: LightboxImageItem[] = (claim?.attachments || []).map((att: any) => ({
    url: att.fileUrl,
    title: getAttachmentLabel(att.type),
    filename: `${att.type}_${claim.id}.jpg`,
  }));

  return (
    <>
      <ModalPortal onClose={lightboxIndex !== null ? undefined : onClose}>
        <div
          onClick={onClose}
          className="luxury-backdrop-in fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl w-full max-w-lg shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-2xl overflow-hidden max-h-[92dvh] sm:max-h-[90dvh] flex flex-col"
          >
            <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1 rounded-full bg-line-strong" />
            </div>
            <div className="px-5 sm:px-6 pt-3 pb-4 sm:py-4 border-b border-line flex justify-between items-center shrink-0">
              <div>
                <h3 className="text-base font-bold text-ink flex items-center gap-2">
                  <List className="w-4 h-4 text-body" /> Detail Laporan Klaim
                </h3>
                <p className="text-xs text-muted mt-0.5">Rincian pengajuan operasional Anda</p>
              </div>
              <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-muted-surface transition-colors"><X className="w-4 h-4" /></button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {loading ? (
                <div className="space-y-4 py-1" aria-label="Memuat detail klaim">
                  <div className="luxury-skeleton h-20 rounded-xl" />
                  <div className="luxury-skeleton h-36 rounded-xl" />
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="luxury-skeleton aspect-[4/3] rounded-xl" />
                    <div className="luxury-skeleton aspect-[4/3] rounded-xl" />
                  </div>
                </div>
              ) : errorMsg ? (
                <div className="p-4 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 rounded-lg text-rose-800 dark:text-rose-300 text-xs font-semibold">{errorMsg}</div>
              ) : (
                <div className="space-y-5">
                  <div className={`p-4 rounded-xl border ${getStatusConfig(claim.status).bg}`}>
                    <div className="flex items-center gap-2 font-bold text-sm">
                      {getStatusConfig(claim.status).icon}
                      <span>{getStatusConfig(claim.status).label}</span>
                    </div>
                    <p className="text-xs mt-1 leading-relaxed opacity-90">{getStatusConfig(claim.status).desc}</p>
                    {claim.status === 'REJECTED' && rejectionReason && (
                      <div className="mt-3 bg-surface rounded-lg p-3 border border-rose-200 dark:border-rose-800/70">
                        <p className="text-[10px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider mb-0.5">Alasan Penolakan</p>
                        <p className="text-xs font-semibold text-ink leading-relaxed">{rejectionReason}</p>
                      </div>
                    )}
                    {claim.status === 'PAID' && (
                      <div className="mt-3 bg-surface rounded-lg p-3 border border-emerald-200 dark:border-emerald-800/70 text-xs text-ink space-y-1">
                        {claim.paidAt && (
                          <p><span className="text-muted">Tanggal Cair:</span> <strong className="tabular-nums">{formatModalDateTimeWIB(claim.paidAt)}</strong></p>
                        )}
                        {claim.paymentReference && (
                          <p><span className="text-muted">Referensi Transfer:</span> <strong className="font-mono">{claim.paymentReference}</strong></p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="bg-subtle border border-line rounded-xl p-4 space-y-3.5">
                    <div className="border-b border-line pb-3 flex justify-between items-center">
                      <div>
                        <p className="text-[10px] uppercase font-semibold text-muted tracking-wider">Nominal</p>
                        <p className="text-2xl font-bold text-ink mt-0.5 tabular-nums">{formatRp(claim.amount)}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <span className="px-2.5 py-1 bg-surface text-ink border border-line rounded-md text-xs font-semibold">
                          {claim.category?.name || 'Operasional'}
                        </span>
                        {claim.branch?.name && (
                          <span className="px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 rounded-md text-[11px] font-semibold inline-flex items-center gap-1">
                            <Building2 className="w-3 h-3" /> {claim.branch.name}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <p className="text-[10px] uppercase font-semibold text-muted tracking-wider">Tanggal Bon</p>
                        <p className="font-semibold text-ink mt-0.5 tabular-nums">
                          {new Date(claim.expenseDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-semibold text-muted tracking-wider">Waktu Input</p>
                        <p className="font-semibold text-ink mt-0.5 tabular-nums">
                          {claim.createdAt ? formatModalDateTimeWIB(claim.createdAt) : '-'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-semibold text-muted tracking-wider">Plat Kendaraan</p>
                        <p className="font-semibold text-ink mt-0.5 uppercase">{claim.vehiclePlate || '-'}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-semibold text-muted tracking-wider">Jarak Tempuh</p>
                        <p className="font-semibold text-ink mt-0.5 tabular-nums">
                          {claim.kmBefore !== null && claim.kmAfter !== null
                            ? `${Math.max(0, claim.kmAfter - claim.kmBefore).toLocaleString('id-ID')} km`
                            : '-'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-semibold text-muted tracking-wider">KM Sebelum</p>
                        <p className="font-semibold text-ink mt-0.5 tabular-nums">
                          {claim.kmBefore !== null ? `${claim.kmBefore.toLocaleString('id-ID')} km` : '-'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-semibold text-muted tracking-wider">KM Sesudah</p>
                        <p className="font-semibold text-ink mt-0.5 tabular-nums">
                          {claim.kmAfter !== null ? `${claim.kmAfter.toLocaleString('id-ID')} km` : '-'}
                        </p>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-line">
                      <p className="text-[10px] uppercase font-semibold text-muted tracking-wider">Deskripsi Pekerjaan / Tiket</p>
                      <p className="text-xs font-medium text-ink mt-1 whitespace-pre-line leading-relaxed">
                        {cleanDescription(claim.description) || <span className="text-muted italic">Tidak ada deskripsi</span>}
                      </p>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-ink uppercase tracking-wider mb-2.5">Foto Bukti & Lampiran</h4>
                    {claim.attachments && claim.attachments.length > 0 ? (
                      <div className="grid grid-cols-2 gap-2.5">
                        {claim.attachments.map((att: any, idx: number) => {
                          const label = getAttachmentLabel(att.type);
                          return (
                            <div
                              key={att.id}
                              onClick={() => setLightboxIndex(idx)}
                              className="group relative bg-[#141413] border border-line hover:border-ink rounded-xl overflow-hidden aspect-[4/3] cursor-pointer transition-colors"
                            >
                              <img src={att.fileUrl} alt={label} className="w-full h-full object-cover" />
                              <div className="absolute inset-x-0 bottom-0 bg-black/75 px-2.5 py-1.5 flex items-center justify-between">
                                <span className="text-[10px] font-bold uppercase text-white">{label}</span>
                                <ZoomIn className="w-3.5 h-3.5 text-stone-300" />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="bg-subtle border border-dashed border-line-strong rounded-xl p-5 text-center text-muted text-xs font-medium">
                        Tidak ada lampiran foto untuk laporan ini.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 sm:px-6 pt-3.5 pb-safe-lg sm:py-4 border-t border-line bg-subtle shrink-0 flex justify-end">
              <button type="button" onClick={onClose} className="btn-tactile w-full sm:w-auto h-12 sm:h-auto sm:py-2 px-4 text-xs font-semibold text-ink bg-surface hover:bg-muted-surface border border-line-strong rounded-xl sm:rounded-lg transition-colors">
                Tutup Detail
              </button>
            </div>
          </div>
        </div>
      </ModalPortal>

      {lightboxIndex !== null && lightboxImages.length > 0 && (
        <ImageLightbox
          images={lightboxImages}
          initialIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </>
  );
}

// ============================================================================
// MONTH PICKER CUSTOM (BERFUNGSI MULUS DI LAPTOP/DESKTOP MAUPUN HP)
// ============================================================================
function TechnicianMonthPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (nextMonth: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const [yearStr, monthStr] = value.split('-');
  const parsedYear = parseInt(yearStr, 10) || new Date().getFullYear();
  const parsedMonthIdx = (parseInt(monthStr, 10) || 1) - 1;
  const [displayYear, setDisplayYear] = useState(parsedYear);

  useEffect(() => {
    setDisplayYear(parsedYear);
  }, [parsedYear]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  const handleSelect = (monthIdx: number) => {
    const mm = String(monthIdx + 1).padStart(2, '0');
    onChange(`${displayYear}-${mm}`);
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative z-20">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label="Pilih bulan laporan"
        className="btn-tactile flex items-center gap-2 bg-surface hover:bg-muted-surface transition-colors border border-line-strong px-3 py-2 rounded-lg text-xs text-ink font-semibold tabular-nums"
      >
        <Calendar className="w-3.5 h-3.5 text-body shrink-0" />
        <span>
          {MONTHS[parsedMonthIdx] || monthStr} {yearStr}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-muted transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <m.div
            key="tech-month-popover"
            initial={{ opacity: 0, y: -5, scale: 0.975 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: LUXURY_EASE }}
            style={{ transformOrigin: 'top right' }}
            className="absolute right-0 top-full mt-2 w-64 bg-surface border border-line rounded-xl shadow-[0_12px_32px_rgba(20,20,19,0.14)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.55)] p-3 z-50"
          >
            <div className="flex items-center justify-between mb-2.5 bg-subtle border border-line p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setDisplayYear((y) => y - 1)}
                aria-label="Tahun sebelumnya"
                className="p-1.5 hover:bg-muted-surface rounded-md transition-colors text-body hover:text-ink"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-bold text-sm text-ink tabular-nums px-2">{displayYear}</span>
              <button
                type="button"
                onClick={() => setDisplayYear((y) => y + 1)}
                aria-label="Tahun berikutnya"
                className="p-1.5 hover:bg-muted-surface rounded-md transition-colors text-body hover:text-ink"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {MONTHS.map((mName, idx) => {
                const isSelected = displayYear === parsedYear && idx === parsedMonthIdx;
                return (
                  <button
                    key={mName}
                    type="button"
                    onClick={() => handleSelect(idx)}
                    className={`btn-tactile py-2 text-xs font-semibold rounded-lg transition-colors ${
                      isSelected
                        ? 'bg-[#141413] text-white dark:bg-[#F3F3EE] dark:text-[#141413]'
                        : 'bg-subtle text-body hover:bg-muted-surface hover:text-ink'
                    }`}
                  >
                    {mName.substring(0, 3)}
                  </button>
                );
              })}
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ============================================================================
// MINI GRAFIK TREN 6 BULAN PRIBADI TEKNISI (LINE CHART RINGKAS INTERAKTIF)
// ============================================================================
function TechnicianMiniTrendChart({
  points,
  selectedMonth,
}: {
  points: TechnicianMonthlyTrendPoint[];
  selectedMonth: string;
}) {
  const [activeIdx, setActiveIdx] = useState(Math.max(0, points.length - 1));

  useEffect(() => {
    setActiveIdx(Math.max(0, points.length - 1));
  }, [selectedMonth, points.length]);

  const formatRp = (val: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    }).format(Math.round(val));

  const formatCompact = (val: number) => {
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace('.', ',')} jt`;
    if (val >= 1_000) return `${Math.round(val / 1_000)} rb`;
    return `${Math.round(val)}`;
  };

  const rawMax = Math.max(...points.map((p) => p.total), 0);
  const yMax = (() => {
    if (rawMax <= 0) return 500_000;
    const mag = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const norm = rawMax / mag;
    const factor = norm <= 1.5 ? 1.5 : norm <= 2 ? 2 : norm <= 3 ? 3 : norm <= 5 ? 5 : 10;
    return factor * mag;
  })();

  const svgWidth = 440;
  const svgHeight = 166;
  const padLeft = 22;
  const padRight = 22;
  const padTop = 30;
  const padBottom = 34;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;

  const coords = points.map((p, idx) => {
    const denom = Math.max(points.length - 1, 1);
    const x = padLeft + (idx / denom) * plotWidth;
    const y = padTop + plotHeight - (p.total / yMax) * plotHeight;
    return { ...p, idx, x, y };
  });

  const linePath = (() => {
    if (coords.length === 0) return '';
    if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
    const baselineY = padTop + plotHeight;
    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[Math.max(0, i - 1)];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = coords[Math.min(coords.length - 1, i + 2)];
      const t = 0.2;
      const cp1x = p1.x + (p2.x - p0.x) * t;
      const cp1y = Math.min(baselineY, Math.max(padTop, p1.y + (p2.y - p0.y) * t));
      const cp2x = p2.x - (p3.x - p1.x) * t;
      const cp2y = Math.min(baselineY, Math.max(padTop, p2.y - (p3.y - p1.y) * t));
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  })();

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} Z`
      : '';

  const focused = coords[activeIdx] ?? coords[coords.length - 1];

  return (
    <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] space-y-3.5">
      <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
        <div>
          <h4 className="text-sm font-bold text-ink flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            Tren 6 Bulan Terakhir
          </h4>
          <p className="text-[11px] text-muted mt-0.5">
            Ketuk titik bulan untuk melihat total klaim.
          </p>
        </div>

        {focused && (
          <div className="bg-subtle border border-line rounded-lg px-2.5 py-1.5 text-right shrink-0 overflow-hidden">
            <AnimatePresence mode="wait" initial={false}>
              <m.div
                key={focused.monthKey}
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.14, ease: LUXURY_EASE }}
              >
                <p className="text-[10px] font-semibold text-muted">{focused.fullLabel}</p>
                <p className="text-xs font-bold text-ink tabular-nums">
                  {formatRp(focused.total)}{' '}
                  <span className="font-medium text-muted">({focused.count})</span>
                </p>
              </m.div>
            </AnimatePresence>
          </div>
        )}
      </div>

      <svg
        key={`tech-trend-${selectedMonth}`}
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full h-auto overflow-visible select-none"
        role="img"
        aria-label="Grafik garis tren klaim pribadi 6 bulan terakhir"
      >
        {[0, 0.5, 1].map((r, i) => {
          const y = padTop + plotHeight - r * plotHeight;
          return (
            <line
              key={i}
              x1={padLeft}
              x2={svgWidth - padRight}
              y1={y}
              y2={y}
              stroke="currentColor"
              className="text-line"
              strokeWidth="1"
              strokeDasharray={i === 0 ? undefined : '4 4'}
            />
          );
        })}

        {areaPath && (
          <m.path
            d={areaPath}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.15, ease: LUXURY_EASE }}
            fill="currentColor"
            className="text-emerald-600/[0.08] dark:text-emerald-400/[0.11]"
          />
        )}

        {focused && (
          <m.line
            animate={{ x1: focused.x, x2: focused.x }}
            transition={LUXURY_SPRING}
            y1={padTop - 4}
            y2={padTop + plotHeight}
            stroke="currentColor"
            className="text-ink/25"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )}

        {linePath && (
          <m.path
            d={linePath}
            initial={{ pathLength: 0, opacity: 0.3 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.72, ease: LUXURY_EASE }}
            fill="none"
            stroke="currentColor"
            className="text-emerald-600 dark:text-emerald-400"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {focused && (
          <m.circle
            animate={{ cx: focused.x, cy: focused.y }}
            transition={LUXURY_SPRING}
            r={10}
            fill="currentColor"
            className={
              focused.isSelected
                ? 'text-ink/15'
                : 'text-emerald-600/20 dark:text-emerald-400/20'
            }
          />
        )}

        {focused && (
          <m.rect
            animate={{ x: focused.x - 9 }}
            transition={LUXURY_SPRING}
            y={padTop + plotHeight + 25}
            width={18}
            height={2.5}
            rx={1.25}
            fill="currentColor"
            className="text-ink"
          />
        )}

        {coords.map((pt, i) => {
          const isFocused = pt.idx === activeIdx;
          const colW = plotWidth / Math.max(coords.length - 1, 1);
          return (
            <g
              key={pt.monthKey}
              onMouseEnter={() => setActiveIdx(pt.idx)}
              onClick={() => setActiveIdx(pt.idx)}
              className="cursor-pointer"
            >
              <rect
                x={pt.x - colW / 2}
                y={padTop - 16}
                width={colW}
                height={plotHeight + padBottom + 16}
                fill="transparent"
              />
              <m.circle
                cx={pt.x}
                cy={pt.y}
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: isFocused ? 1.25 : 1, opacity: 1 }}
                transition={{
                  scale: LUXURY_SPRING,
                  opacity: { duration: 0.22, delay: 0.18 + i * 0.05, ease: LUXURY_EASE },
                }}
                style={{ transformOrigin: `${pt.x}px ${pt.y}px` }}
                r={pt.isSelected ? 5 : 4}
                fill="currentColor"
                stroke="currentColor"
                strokeWidth="2.25"
                className={
                  pt.isSelected
                    ? 'text-ink stroke-surface'
                    : isFocused
                      ? 'text-emerald-600 dark:text-emerald-400 stroke-surface'
                      : 'text-surface stroke-emerald-600 dark:stroke-emerald-400'
                }
              />
              <text
                x={pt.x}
                y={Math.max(14, pt.y - 12)}
                textAnchor="middle"
                fill="currentColor"
                className={`text-[10px] tabular-nums ${
                  isFocused || pt.isSelected ? 'text-ink font-bold' : 'text-muted font-semibold'
                }`}
              >
                {pt.total > 0 ? formatCompact(pt.total) : '0'}
              </text>
              <text
                x={pt.x}
                y={padTop + plotHeight + 19}
                textAnchor="middle"
                fill="currentColor"
                className={`text-[10.5px] ${
                  pt.isSelected
                    ? 'text-ink font-bold'
                    : isFocused
                      ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                      : 'text-muted font-semibold'
                }`}
              >
                {pt.shortLabel}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
