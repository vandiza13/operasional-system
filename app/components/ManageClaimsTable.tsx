'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import {
  deleteExpensePermanent,
  updateExpenseRecord,
  bulkDeleteExpenses,
  bulkUpdateExpenseStatus,
  bulkUpdateExpenseCategory,
} from '@/app/actions/manage';
import {
  Search,
  Calendar,
  Car,
  Trash2,
  RefreshCw,
  Tag,
  X,
  AlertTriangle,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Building2,
} from 'lucide-react';
import ModalPortal from './ModalPortal';
import { LEGACY_BRANCH_LABEL, LEGACY_BRANCH_PARAM } from '@/lib/branch-constants';

type Expense = {
  id: string;
  amount: number;
  description: string | null;
  kmBefore: number | null;
  kmAfter: number | null;
  vehiclePlate: string | null;
  status: string;
  expenseDate: Date;
  createdAt: Date;
  user: { name: string; nik: string | null; phone: string | null };
  category: { id: string; name: string };
  branch?: { id: string; name: string } | null;
  approver: { name: string } | null;
  attachments: { id: string; type: string; fileUrl: string; createdAt: Date }[];
};

type Category = {
  id: string;
  name: string;
};

type BranchOption = {
  id: string;
  name: string;
  isActive: boolean;
};

type BulkModalMode = 'status' | 'category' | 'delete' | null;

const STATUS_FILTERS = [
  { key: 'ALL', label: 'Semua' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'PAID', label: 'Paid' },
  { key: 'REJECTED', label: 'Rejected' },
] as const;

export default function ManageClaimsTable({
  expenses,
  categories,
  multiBranchEnabled = false,
  branches = [],
}: {
  expenses: Expense[];
  categories: Category[];
  multiBranchEnabled?: boolean;
  branches?: BranchOption[];
}) {
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [deletingTarget, setDeletingTarget] = useState<Expense | null>(null);
  const [editingClaim, setEditingClaim] = useState<Expense | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 20;

  // Bulk Selection States
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkModal, setBulkModal] = useState<BulkModalMode>(null);
  const [bulkStatusTarget, setBulkStatusTarget] = useState<string>('APPROVED');
  const [bulkCategoryTarget, setBulkCategoryTarget] = useState<string>(categories[0]?.id || '');
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const [mounted, setMounted] = useState(false);
  const selectAllRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const expenseIdsKey = useMemo(() => expenses.map((e) => e.id).join(','), [expenses]);
  useEffect(() => {
    const validSet = new Set(expenses.map((e) => e.id));
    setSelectedIds((prev) => prev.filter((id) => validSet.has(id)));
  }, [expenseIdsKey]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: expenses.length, PENDING: 0, APPROVED: 0, PAID: 0, REJECTED: 0 };
    for (const exp of expenses) {
      if (counts[exp.status] !== undefined) counts[exp.status] += 1;
    }
    return counts;
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    const sorted = [...expenses].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const byStatus = statusFilter === 'ALL' ? sorted : sorted.filter((exp) => exp.status === statusFilter);
    if (!searchQuery.trim()) return byStatus;
    const q = searchQuery.toLowerCase();
    return byStatus.filter((exp) => {
      const name = exp.user?.name?.toLowerCase() || '';
      const desc = exp.description?.toLowerCase() || '';
      const status = exp.status.toLowerCase();
      const category = exp.category?.name?.toLowerCase() || '';
      const branchName = exp.branch?.name?.toLowerCase() || '';
      const nik = exp.user?.nik?.toLowerCase() || '';
      const amount = String(exp.amount);
      const plate = exp.vehiclePlate?.toLowerCase() || '';
      return name.includes(q) || desc.includes(q) || status.includes(q) || category.includes(q) || branchName.includes(q) || nik.includes(q) || amount.includes(q) || plate.includes(q);
    });
  }, [expenses, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredExpenses.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedExpenses = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredExpenses.slice(start, start + PAGE_SIZE);
  }, [filteredExpenses, safePage]);

  const selectedExpenses = useMemo(() => {
    const set = new Set(selectedIds);
    return expenses.filter((e) => set.has(e.id));
  }, [expenses, selectedIds]);

  const selectedTotalAmount = useMemo(
    () => selectedExpenses.reduce((sum, e) => sum + Number(e.amount), 0),
    [selectedExpenses]
  );

  const selectedPaidCount = useMemo(
    () => selectedExpenses.filter((e) => e.status === 'PAID').length,
    [selectedExpenses]
  );

  const filteredIds = useMemo(() => filteredExpenses.map((e) => e.id), [filteredExpenses]);
  const selectedInFilteredCount = useMemo(() => {
    const set = new Set(selectedIds);
    return filteredIds.filter((id) => set.has(id)).length;
  }, [filteredIds, selectedIds]);

  const allFilteredSelected = filteredIds.length > 0 && selectedInFilteredCount === filteredIds.length;
  const someFilteredSelected = selectedInFilteredCount > 0 && selectedInFilteredCount < filteredIds.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someFilteredSelected;
    }
  }, [someFilteredSelected]);

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredIds);
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleConfirmSingleDelete = async () => {
    if (!deletingTarget) return;
    const targetId = deletingTarget.id;

    setIsDeleting(targetId);
    const result = await deleteExpensePermanent(targetId);
    setIsDeleting(null);
    setDeletingTarget(null);

    if (result.success) {
      setSelectedIds((prev) => prev.filter((id) => id !== targetId));
      toast.success(result.message);
    } else {
      toast.error(result.message);
    }
  };

  const handleUpdate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsUpdating(true);

    const formData = new FormData(e.currentTarget);
    const result = await updateExpenseRecord(formData);

    setIsUpdating(false);

    if (result.success) {
      toast.success(result.message);
      setEditingClaim(null);
    } else {
      toast.error(result.message);
    }
  };

  const handleBulkExecute = async () => {
    if (selectedIds.length === 0 || !bulkModal) return;

    setIsBulkProcessing(true);
    const loadingToast = toast.loading(
      bulkModal === 'delete'
        ? `Menghapus ${selectedIds.length} bon...`
        : bulkModal === 'status'
          ? `Mengubah status ${selectedIds.length} bon...`
          : `Mengubah kategori ${selectedIds.length} bon...`
    );

    try {
      let result: { success: boolean; message: string };
      if (bulkModal === 'delete') {
        result = await bulkDeleteExpenses(selectedIds);
      } else if (bulkModal === 'status') {
        result = await bulkUpdateExpenseStatus(selectedIds, bulkStatusTarget);
      } else {
        result = await bulkUpdateExpenseCategory(selectedIds, bulkCategoryTarget);
      }

      toast.dismiss(loadingToast);
      if (result.success) {
        toast.success(result.message, { duration: 4500 });
        setSelectedIds([]);
        setBulkModal(null);
      } else {
        toast.error(result.message);
      }
    } catch {
      toast.dismiss(loadingToast);
      toast.error('Terjadi kesalahan sistem saat memproses aksi massal.');
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const formatRp = (angka: number) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(angka);

  const formatDate = (dateValue: any) => {
    const d = new Date(dateValue);
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta'
    }).format(d) + ' WIB';
  };

  const formatNotaDate = (dateValue: any) => {
    const d = new Date(dateValue);
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric', month: 'long', year: 'numeric'
    }).format(d);
  };

  const getStatusBadgeClass = (status: string) => {
    if (status === 'APPROVED') return 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70';
    if (status === 'PAID') return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70';
    if (status === 'REJECTED') return 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70';
    return 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70';
  };

  return (
    <div className="space-y-4">

      {/* FILTER STATUS PILLS + SEARCH BAR */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((f) => {
            const isActive = statusFilter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => { setStatusFilter(f.key); setCurrentPage(1); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border flex items-center gap-1.5 tabular-nums ${
                  isActive
                    ? 'bg-ink text-canvas border-ink'
                    : 'bg-surface text-body border-line hover:bg-muted-surface hover:text-ink'
                }`}
              >
                <span>{f.label}</span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  isActive ? 'bg-canvas/20 text-canvas' : 'bg-muted-surface text-muted'
                }`}>
                  {statusCounts[f.key] ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        {/* SEARCH BAR */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
            placeholder="Cari berdasarkan nama teknisi, deskripsi, status, kategori, NIK, atau plat..."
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
        {(searchQuery || statusFilter !== 'ALL') && (
          <p className="text-xs text-muted font-medium tabular-nums">
            Menampilkan {filteredExpenses.length} dari {expenses.length} data
          </p>
        )}
      </div>

      {/* FLOATING BULK ACTION DOCK (ADAPTIF LIGHT & DARK VIA PORTAL) */}
      {mounted && selectedIds.length > 0 && createPortal(
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-1.5rem)] max-w-3xl bg-surface text-ink border border-line-strong rounded-xl p-3.5 sm:px-5 shadow-[0_16px_40px_rgba(20,20,19,0.16)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.6)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-muted-surface border border-line flex items-center justify-center text-ink shrink-0">
              <CheckSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-ink truncate tabular-nums">
                {selectedIds.length} Bon Dipilih
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold ml-2">({formatRp(selectedTotalAmount)})</span>
              </p>
              <p className="text-[11px] text-muted hidden sm:block">
                Terapkan aksi massal ke seluruh bon yang dicentang.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => { setBulkStatusTarget('APPROVED'); setBulkModal('status'); }}
              className="px-3 py-2 rounded-lg text-xs font-semibold bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] transition-colors flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Ubah Status
            </button>

            {categories.length > 0 && (
              <button
                type="button"
                onClick={() => { setBulkCategoryTarget(categories[0]?.id || ''); setBulkModal('category'); }}
                className="px-3 py-2 rounded-lg text-xs font-semibold bg-subtle hover:bg-muted-surface text-ink border border-line-strong transition-colors flex items-center gap-1.5"
              >
                <Tag className="w-3.5 h-3.5" /> Kategori
              </button>
            )}

            <button
              type="button"
              onClick={() => setBulkModal('delete')}
              className="px-3 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" /> Hapus
            </button>

            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="p-2 rounded-lg text-muted hover:text-ink hover:bg-muted-surface transition-colors"
              title="Batalkan semua pilihan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* MOBILE CARDS VIEW */}
      <div className="md:hidden space-y-3">
        {paginatedExpenses.length > 0 && (
          <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-subtle border border-line text-xs font-semibold text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={allFilteredSelected}
              onChange={toggleSelectAllFiltered}
              className="w-4 h-4 rounded accent-ink"
            />
            Pilih Semua ({filteredIds.length} bon sesuai filter)
          </label>
        )}

        {paginatedExpenses.length === 0 ? (
          <div className="p-10 text-center text-muted text-sm bg-subtle rounded-xl border border-line">
            Belum ada data riwayat yang sesuai filter.
          </div>
        ) : paginatedExpenses.map((expense) => {
          const isSelected = selectedIds.includes(expense.id);
          return (
            <div
              key={expense.id}
              className={`rounded-xl border p-4 space-y-3 transition-colors ${
                isSelected
                  ? 'bg-muted-surface border-ink'
                  : 'bg-surface border-line'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <label className="flex items-start gap-2.5 cursor-pointer min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelectRow(expense.id)}
                    className="mt-1 w-4 h-4 rounded accent-ink shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-ink text-sm truncate">{expense.user?.name || '-'}</p>
                    <p className="text-xs text-muted flex items-center gap-1 mt-0.5 tabular-nums">
                      <Calendar className="w-3 h-3" /> {formatNotaDate(expense.expenseDate)}
                    </p>
                  </div>
                </label>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold text-ink tabular-nums">{formatRp(Number(expense.amount))}</p>
                  <span className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider ${getStatusBadgeClass(expense.status)}`}>
                    {expense.status}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {multiBranchEnabled && (
                  <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 font-semibold inline-flex items-center gap-1">
                    <Building2 className="w-3 h-3" /> {expense.branch?.name || 'Pusat'}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded bg-subtle border border-line text-ink font-medium">
                  {expense.category?.name || '-'}
                </span>
                {expense.vehiclePlate && (
                  <span className="px-2 py-0.5 rounded bg-muted-surface border border-line text-body font-semibold uppercase inline-flex items-center gap-1 tabular-nums">
                    <Car className="w-3 h-3" /> {expense.vehiclePlate}
                  </span>
                )}
                <span className="text-muted tabular-nums">
                  KM: {expense.kmBefore ?? '-'} / {expense.kmAfter ?? '-'}
                </span>
              </div>

              <p className="text-xs text-body line-clamp-2">{expense.description || '-'}</p>

              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setEditingClaim(expense)}
                  className="px-3 py-1.5 rounded-lg bg-surface hover:bg-muted-surface text-ink border border-line-strong text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Edit2 className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingTarget(expense)}
                  disabled={isDeleting === expense.id}
                  className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:bg-rose-950/75 dark:hover:bg-rose-950/80 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/70 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Hapus
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* DESKTOP TABLE DATA */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-left text-sm">
          <thead className="bg-subtle text-muted uppercase text-[11px] font-semibold tracking-wider border-b border-line">
            <tr>
              <th className="pl-4 pr-2 py-3.5 w-10">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allFilteredSelected}
                  disabled={filteredIds.length === 0}
                  onChange={toggleSelectAllFiltered}
                  aria-label="Pilih semua bon"
                  className="w-4 h-4 rounded accent-ink cursor-pointer disabled:opacity-40"
                />
              </th>
              <th className="px-3.5 py-3.5">Tanggal</th>
              <th className="px-3.5 py-3.5">Teknisi</th>
              <th className="px-3.5 py-3.5">Kategori</th>
              <th className="px-3.5 py-3.5 max-w-[200px]">Deskripsi / Tiket</th>
              <th className="px-3.5 py-3.5">Nominal</th>
              <th className="px-3.5 py-3.5 text-center">KM Sblm/Ssdh</th>
              <th className="px-3.5 py-3.5">Status</th>
              <th className="px-4 py-3.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line text-body">
            {paginatedExpenses.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-5 py-12 text-center text-muted text-sm">
                  Belum ada data riwayat yang sesuai filter.
                </td>
              </tr>
            ) : paginatedExpenses.map((expense) => {
              const isSelected = selectedIds.includes(expense.id);
              return (
                <tr
                  key={expense.id}
                  className={`transition-colors ${isSelected ? 'bg-muted-surface' : 'hover:bg-subtle'}`}
                >
                  <td className="pl-4 pr-2 py-3">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectRow(expense.id)}
                      aria-label={`Pilih bon ${expense.user?.name || ''}`}
                      className="w-4 h-4 rounded accent-ink cursor-pointer"
                    />
                  </td>
                  <td className="px-3.5 py-3 tabular-nums">
                    <div className="font-semibold text-ink text-xs whitespace-nowrap mb-0.5 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-muted" /> {formatNotaDate(expense.expenseDate)}
                    </div>
                    <div className="text-[11px] text-muted whitespace-nowrap">
                      Input: {formatDate(expense.createdAt)}
                    </div>
                  </td>
                  <td className="px-3.5 py-3">
                    <div className="font-semibold text-ink text-sm">{expense.user?.name || '-'}</div>
                    <div className="text-xs text-muted tabular-nums">{expense.user?.nik || '-'}</div>
                  </td>
                  <td className="px-3.5 py-3 text-xs font-medium text-body">
                    <div>{expense.category?.name || '-'}</div>
                    {multiBranchEnabled && (
                      <span className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
                        <Building2 className="w-2.5 h-2.5" /> {expense.branch?.name || 'Pusat'}
                      </span>
                    )}
                  </td>
                  <td className="px-3.5 py-3 text-xs truncate max-w-[200px] text-body" title={expense.description || ''}>
                    {expense.description || '-'}
                    {expense.vehiclePlate && (
                      <div className="text-[11px] font-semibold text-ink mt-0.5 uppercase flex items-center gap-1 tabular-nums">
                        <Car className="w-3 h-3 text-muted" /> {expense.vehiclePlate}
                      </div>
                    )}
                  </td>
                  <td className="px-3.5 py-3 font-bold text-ink whitespace-nowrap tabular-nums">
                    {formatRp(Number(expense.amount))}
                  </td>
                  <td className="px-3.5 py-3 text-center text-xs text-body whitespace-nowrap tabular-nums">
                    {expense.kmBefore ?? '-'} / {expense.kmAfter ?? '-'}
                  </td>
                  <td className="px-3.5 py-3">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider ${getStatusBadgeClass(expense.status)}`}>
                      {expense.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setEditingClaim(expense)}
                      className="inline-flex items-center justify-center p-2 bg-surface hover:bg-muted-surface text-body hover:text-ink rounded-lg transition-colors border border-line"
                      title="Edit Data"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingTarget(expense)}
                      disabled={isDeleting === expense.id}
                      className="inline-flex items-center justify-center p-2 bg-surface hover:bg-rose-50 dark:bg-rose-950/50 dark:hover:bg-rose-950/50 text-body hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300 rounded-lg transition-colors border border-line hover:border-rose-200 dark:border-rose-800/70 dark:hover:border-rose-800/70 disabled:opacity-50"
                      title="Hapus Permanen"
                    >
                      {isDeleting === expense.id ? (
                        <div className="w-4 h-4 rounded-full border-2 border-line-strong border-t-rose-600 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* PAGINATION */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2 text-xs text-muted">
          <span className="font-medium tabular-nums">
            Halaman <strong className="text-ink">{safePage}</strong> dari <strong className="text-ink">{totalPages}</strong> ({filteredExpenses.length} bon)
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

      {/* MODAL KONFIRMASI BULK ACTION */}
      {bulkModal && (
        <ModalPortal onClose={isBulkProcessing ? undefined : () => setBulkModal(null)}>
          <div
            onClick={() => { if (!isBulkProcessing) setBulkModal(null); }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-stone-950/50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-surface border border-line rounded-2xl w-full max-w-md shadow-[0_20px_50px_rgba(20,20,19,0.16)] flex flex-col max-h-[90dvh] overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-line flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center border ${
                    bulkModal === 'delete'
                      ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/70'
                      : 'bg-muted-surface text-ink border-line'
                  }`}>
                    {bulkModal === 'delete' ? <Trash2 className="w-5 h-5" /> : bulkModal === 'status' ? <RefreshCw className="w-5 h-5" /> : <Tag className="w-5 h-5" />}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-ink">
                      {bulkModal === 'delete' ? 'Hapus Bon Massal' : bulkModal === 'status' ? 'Ubah Status Massal' : 'Ubah Kategori Massal'}
                    </h3>
                    <p className="text-xs text-muted tabular-nums">
                      {selectedIds.length} bon terpilih / Total {formatRp(selectedTotalAmount)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isBulkProcessing}
                  onClick={() => setBulkModal(null)}
                  className="p-1.5 text-muted hover:text-ink rounded-lg hover:bg-muted-surface transition-colors disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4 overflow-y-auto">
                {bulkModal === 'status' && (
                  <div className="space-y-3">
                    <label className="block text-xs font-semibold text-body">
                      Status Baru untuk {selectedIds.length} Bon
                    </label>
                    <select
                      value={bulkStatusTarget}
                      onChange={(e) => setBulkStatusTarget(e.target.value)}
                      disabled={isBulkProcessing}
                      className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm font-semibold outline-none focus:border-ink focus:ring-2 focus:ring-ink/10"
                    >
                      <option value="PENDING">PENDING (Antrean Persetujuan)</option>
                      <option value="APPROVED">APPROVED (Menunggu Antrean Cair)</option>
                      <option value="PAID">PAID (Selesai Dibayar)</option>
                      <option value="REJECTED">REJECTED (Ditolak)</option>
                    </select>

                    {selectedPaidCount > 0 && bulkStatusTarget !== 'PAID' && (
                      <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                        <span>
                          Terdapat <strong>{selectedPaidCount} bon berstatus PAID</strong>. Saldo kas operasional akan otomatis dikembalikan (<em>refund</em>) untuk bon yang terhubung ke pencairan.
                        </span>
                      </div>
                    )}

                    {bulkStatusTarget === 'PAID' && (
                      <div className="p-3.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-blue-700 dark:text-blue-400" />
                        <span>
                          Mengubah status langsung ke <strong>PAID</strong> di Kelola Bon tidak memotong saldo Buku Kas. Untuk pencairan resmi dengan pemotongan saldo, gunakan menu <strong>Antrean Cair</strong>.
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {bulkModal === 'category' && (
                  <div className="space-y-3">
                    <label className="block text-xs font-semibold text-body">
                      Kategori Tujuan untuk {selectedIds.length} Bon
                    </label>
                    <select
                      value={bulkCategoryTarget}
                      onChange={(e) => setBulkCategoryTarget(e.target.value)}
                      disabled={isBulkProcessing}
                      className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm font-semibold outline-none focus:border-ink focus:ring-2 focus:ring-ink/10"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {bulkModal === 'delete' && (
                  <div className="space-y-3">
                    <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-sm text-rose-900 dark:text-rose-200 leading-relaxed">
                      Anda akan menghapus <strong>{selectedIds.length} data bon</strong> beserta seluruh foto buktinya secara <strong>PERMANEN</strong>. Tindakan ini tidak dapat dibatalkan.
                    </div>

                    {selectedPaidCount > 0 && (
                      <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                        <span>
                          Terdapat <strong>{selectedPaidCount} bon berstatus PAID</strong>. Dana pencairan bon tersebut akan otomatis dikembalikan (<em>refund</em>) ke Buku Kas Operasional.
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="px-6 py-4 border-t border-line bg-subtle grid grid-cols-2 gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setBulkModal(null)}
                  disabled={isBulkProcessing}
                  className="w-full px-4 py-2.5 bg-surface hover:bg-muted-surface text-ink border border-line-strong text-sm font-semibold rounded-lg transition-colors disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleBulkExecute}
                  disabled={isBulkProcessing || (bulkModal === 'category' && !bulkCategoryTarget)}
                  className={`w-full px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-2 ${
                    bulkModal === 'delete'
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : 'bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413]'
                  }`}
                >
                  {isBulkProcessing ? (
                    <>
                      <div className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                      Memproses...
                    </>
                  ) : bulkModal === 'delete' ? (
                    `Hapus ${selectedIds.length} Bon`
                  ) : (
                    'Terapkan'
                  )}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* MODAL KONFIRMASI HAPUS SATUAN */}
      {deletingTarget && (
        <ModalPortal onClose={isDeleting ? undefined : () => setDeletingTarget(null)}>
          <div
            onClick={() => { if (!isDeleting) setDeletingTarget(null); }}
            className="luxury-backdrop-in fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl w-full max-w-md shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-[0_20px_50px_rgba(20,20,19,0.16)] flex flex-col max-h-[90dvh] overflow-hidden"
            >
              <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-line-strong" />
              </div>
              <div className="px-5 sm:px-6 pt-3 pb-4 sm:py-4 border-b border-line flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/70 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-ink">Hapus Bon Permanen?</h3>
                  <p className="text-xs text-muted tabular-nums">
                    {deletingTarget.user?.name} / {formatRp(Number(deletingTarget.amount))}
                  </p>
                </div>
              </div>
              <div className="p-6 space-y-3 text-sm text-body leading-relaxed">
                <p>Data bon dan foto buktinya akan dihapus secara permanen dan tidak bisa dikembalikan.</p>
                {deletingTarget.status === 'PAID' && (
                  <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                    <span>Bon ini berstatus <strong>PAID</strong>. Saldo kas operasional akan otomatis direfund jika terhubung ke batch pencairan.</span>
                  </div>
                )}
              </div>
              <div className="px-6 py-4 border-t border-line bg-subtle grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={Boolean(isDeleting)}
                  onClick={() => setDeletingTarget(null)}
                  className="w-full px-4 py-2.5 bg-surface hover:bg-muted-surface text-ink border border-line-strong text-sm font-semibold rounded-lg transition-colors disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={Boolean(isDeleting)}
                  onClick={handleConfirmSingleDelete}
                  className="w-full px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isDeleting ? (
                    <>
                      <div className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                      Menghapus...
                    </>
                  ) : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* EDIT MODAL */}
      {editingClaim && (
        <ModalPortal onClose={isUpdating ? undefined : () => setEditingClaim(null)}>
          <div
            onClick={() => { if (!isUpdating) setEditingClaim(null); }}
            className="luxury-backdrop-in fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl w-full max-w-lg shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-[0_20px_50px_rgba(20,20,19,0.16)] flex flex-col max-h-[90dvh] overflow-hidden"
            >
              <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-line-strong" />
              </div>
              <div className="px-5 sm:px-6 pt-3 pb-4 sm:py-4 border-b border-line flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-base font-bold text-ink">Edit Data Bon</h3>
                  <p className="text-xs text-muted mt-0.5 tabular-nums">
                    ID: {editingClaim.id.substring(0, 8)}... / {editingClaim.user?.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingClaim(null)}
                  className="p-1.5 text-muted hover:text-ink rounded-lg hover:bg-muted-surface transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto custom-scrollbar flex-1">
                <form id="editClaimForm" onSubmit={handleUpdate} className="space-y-4">
                  <input type="hidden" name="id" value={editingClaim.id} />

                  <div>
                    <label className="block text-xs font-semibold text-body mb-1.5">Status Laporan</label>
                    <select
                      name="status"
                      defaultValue={editingClaim.status}
                      disabled={isUpdating}
                      className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm font-semibold outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors disabled:opacity-50"
                    >
                      <option value="PENDING">PENDING (Antrean Persetujuan)</option>
                      <option value="APPROVED">APPROVED (Menunggu Antrean Cair)</option>
                      <option value="PAID">PAID (Selesai Dibayar)</option>
                      <option value="REJECTED">REJECTED (Ditolak)</option>
                    </select>
                  </div>

                  {multiBranchEnabled && (
                    <div>
                      <label className="block text-xs font-semibold text-body mb-1.5">Branch Operasional</label>
                      <select
                        name="branchId"
                        defaultValue={editingClaim.branch?.id || LEGACY_BRANCH_PARAM}
                        disabled={isUpdating || editingClaim.status === 'PAID'}
                        className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm font-medium outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors disabled:opacity-50"
                      >
                        <option value={LEGACY_BRANCH_PARAM}>{LEGACY_BRANCH_LABEL}</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}{!b.isActive ? ' (Nonaktif)' : ''}
                          </option>
                        ))}
                      </select>
                      {editingClaim.status === 'PAID' && (
                        <p className="text-[11px] text-muted mt-1">
                          Ubah status dari PAID terlebih dahulu jika ingin memindahkan branch agar kas branch asal otomatis direfund.
                        </p>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-body mb-1.5">Kategori Biaya</label>
                    <select
                      name="categoryId"
                      defaultValue={editingClaim.category?.id}
                      disabled={isUpdating}
                      className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm font-medium outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors disabled:opacity-50"
                    >
                      {categories.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-body mb-1.5">Nominal (Rp)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/[^0-9]/g, ''); }}
                      name="amount"
                      defaultValue={editingClaim.amount}
                      required
                      disabled={isUpdating}
                      className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink font-bold text-base tabular-nums outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors disabled:opacity-50"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-body mb-1.5">KM Sebelum</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/[^0-9]/g, ''); }}
                        name="kmBefore"
                        defaultValue={editingClaim.kmBefore ?? ''}
                        disabled={isUpdating}
                        className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink font-semibold text-sm tabular-nums outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-body mb-1.5">KM Sesudah</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/[^0-9]/g, ''); }}
                        name="kmAfter"
                        defaultValue={editingClaim.kmAfter ?? ''}
                        disabled={isUpdating}
                        className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink font-semibold text-sm tabular-nums outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors disabled:opacity-50"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-body mb-1.5">Nopol Kendaraan</label>
                    <input
                      type="text"
                      name="vehiclePlate"
                      defaultValue={editingClaim.vehiclePlate || ''}
                      disabled={isUpdating}
                      placeholder="Opsional (Contoh: B 1234 XYZ)"
                      className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm font-semibold uppercase outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors disabled:opacity-50 placeholder:normal-case placeholder:font-normal placeholder:text-faint"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-body mb-1.5">Deskripsi Pekerjaan / Nomor Tiket</label>
                    <textarea
                      name="description"
                      defaultValue={editingClaim.description || ''}
                      rows={3}
                      disabled={isUpdating}
                      className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors resize-none disabled:opacity-50"
                    />
                  </div>
                </form>
              </div>

              <div className="px-6 py-4 border-t border-line bg-subtle grid grid-cols-2 gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingClaim(null)}
                  disabled={isUpdating}
                  className="w-full px-4 py-2.5 bg-surface hover:bg-muted-surface text-ink border border-line-strong text-sm font-semibold rounded-lg transition-colors disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  form="editClaimForm"
                  disabled={isUpdating}
                  className="w-full px-4 py-2.5 bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isUpdating ? (
                    <>
                      <div className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    'Simpan Perubahan'
                  )}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

    </div>
  );
}
