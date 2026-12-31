import prisma from '@/lib/prisma';
import {
  approveReimbursement,
  batchApproveReimbursements,
  rejectReimbursement,
} from '@/app/actions/admin';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getVerifiedSession } from '@/lib/session';
import ApprovalTable, {
  type ApprovalMonthBucket,
  type DuplicateMatch,
} from '@/app/components/ApprovalTable';
import Pagination from '@/app/components/Pagination';
import BranchSwitcher, { type BranchSwitcherOption } from '@/app/components/BranchSwitcher';
import { Suspense } from 'react';
import { AlertTriangle, ArrowRight, Calendar, Clock, Lock } from 'lucide-react';
import {
  formatMonthLabelID,
  getCurrentMonthWIB,
  getMonthRangeWIB,
  getTodayDateWIB,
} from '@/lib/date-wib';
import {
  getSystemBranchConfig,
  resolveBranchContext,
  LEGACY_BRANCH_PARAM,
  LEGACY_BRANCH_LABEL,
} from '@/lib/branch';

// WAJIB: Agar Next.js selalu menarik data terbaru
export const dynamic = 'force-dynamic';

const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export default async function ApprovalPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; month?: string; branch?: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session || !session.userId) redirect('/login');
  if (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN') redirect('/submit');

  // 1. PARSE PARAMS & KONTEKS BRANCH
  const resolvedParams = await searchParams;
  const rawPage = Number(resolvedParams?.page);
  const requestedPage = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const rawMonth = resolvedParams?.month?.trim() || '';
  const selectedMonth = MONTH_KEY_REGEX.test(rawMonth) ? rawMonth : null;

  const limit = 10;
  const currentMonthWIB = getCurrentMonthWIB();

  const branchConfig = await getSystemBranchConfig();

  // Hitung jumlah pending per branch saat Multi-Branch ON untuk badge di BranchSwitcher
  const pendingBranchCounts = new Map<string, number>();
  let legacyPendingCount = 0;
  let preferredBranchParam: string | null = null;

  if (branchConfig.multiBranchEnabled) {
    const grouped = await prisma.expense.groupBy({
      by: ['branchId'],
      where: { status: 'PENDING' },
      _count: { _all: true },
    });
    for (const g of grouped) {
      if (g.branchId === null) {
        legacyPendingCount = g._count._all;
      } else {
        pendingBranchCounts.set(g.branchId, g._count._all);
      }
    }
    // Default ke branch aktif pertama yang memiliki antrean pending (jika URL tidak memilih branch)
    const firstWithPending = branchConfig.branches.find((b) => (pendingBranchCounts.get(b.id) ?? 0) > 0);
    if (firstWithPending) preferredBranchParam = firstWithPending.id;
    else if (legacyPendingCount > 0) preferredBranchParam = LEGACY_BRANCH_PARAM;
  }

  const branchCtx = resolveBranchContext(branchConfig, resolvedParams?.branch, {
    preferredBranchParam,
  });
  const branchWhere = branchConfig.multiBranchEnabled ? { branchId: branchCtx.branchId } : {};

  // Helper URL builder agar query branch tetap terjaga saat klik pill bulan
  const buildApprovalHref = (monthKey?: string | null) => {
    const params = new URLSearchParams();
    if (branchConfig.multiBranchEnabled && branchCtx.branchParam) {
      params.set('branch', branchCtx.branchParam);
    }
    if (monthKey) {
      params.set('month', monthKey);
    }
    const qs = params.toString();
    return qs ? `/admin/approval?${qs}` : '/admin/approval';
  };

  // 2. AMBIL RINGKASAN BULAN PENDING KHUSUS BRANCH AKTIF UNTUK PILL FILTER & KUNCI URUTAN BULAN
  const allPendingMeta = await prisma.expense.findMany({
    where: { status: 'PENDING', ...branchWhere },
    select: {
      expenseDate: true,
      amount: true,
    },
  });

  const bucketMap = new Map<string, { count: number; totalAmount: number }>();
  let totalAmountAll = 0;

  for (const row of allPendingMeta) {
    const key = getCurrentMonthWIB(row.expenseDate);
    const amt = Number(row.amount);
    totalAmountAll += amt;
    const prev = bucketMap.get(key);
    if (prev) {
      prev.count += 1;
      prev.totalAmount += amt;
    } else {
      bucketMap.set(key, { count: 1, totalAmount: amt });
    }
  }

  // Urutkan kronologis dari bulan terlama; HANYA bulan paling lama (di branch ini) yang terbuka
  const monthBuckets: ApprovalMonthBucket[] = Array.from(bucketMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, stats]) => ({
      monthKey,
      count: stats.count,
      totalAmount: stats.totalAmount,
    }));

  const oldestPendingBucket = monthBuckets[0] ?? null;
  const activeUnlockedMonth = oldestPendingBucket?.monthKey ?? null;

  const totalPendingAll = allPendingMeta.length;
  const activeBucket = selectedMonth ? monthBuckets.find((b) => b.monthKey === selectedMonth) : null;
  const filteredTotalCount = selectedMonth ? (activeBucket?.count ?? 0) : totalPendingAll;
  const filteredTotalAmount = selectedMonth ? (activeBucket?.totalAmount ?? 0) : totalAmountAll;
  const totalPages = Math.ceil(filteredTotalCount / limit);
  const currentPage = totalPages > 0 ? Math.min(requestedPage, totalPages) : 1;
  const skip = (currentPage - 1) * limit;

  // 3. AMBIL DATA PENDING SESUAI FILTER BRANCH, BULAN & HALAMAN
  const whereClause = selectedMonth
    ? {
        status: 'PENDING' as const,
        ...branchWhere,
        expenseDate: {
          gte: getMonthRangeWIB(selectedMonth).startDate,
          lte: getMonthRangeWIB(selectedMonth).endDate,
        },
      }
    : { status: 'PENDING' as const, ...branchWhere };

  const rawPendingList =
    filteredTotalCount > 0
      ? await prisma.expense.findMany({
          where: whereClause,
          orderBy: [{ expenseDate: 'asc' }, { createdAt: 'asc' }],
          include: {
            user: {
              select: {
                id: true,
                name: true,
                nik: true,
                phone: true,
              },
            },
            category: { select: { name: true } },
            branch: { select: { id: true, name: true } },
            attachments: true,
          },
          take: limit,
          skip,
        })
      : [];

  // 4. DETEKSI POTENSI DUPLIKAT OTOMATIS (Teknisi + Tanggal Bon WIB + Nominal sama persis, status non-REJECTED)
  const duplicateIndex = new Map<string, DuplicateMatch[]>();
  if (rawPendingList.length > 0) {
    const pageUserIds = Array.from(new Set(rawPendingList.map((i) => i.userId)));
    const timestamps = rawPendingList.map((i) => i.expenseDate.getTime());
    const bufferMs = 36 * 60 * 60 * 1000;
    const minDate = new Date(Math.min(...timestamps) - bufferMs);
    const maxDate = new Date(Math.max(...timestamps) + bufferMs);

    const candidateRows = await prisma.expense.findMany({
      where: {
        userId: { in: pageUserIds },
        status: { in: ['PENDING', 'APPROVED', 'PAID'] },
        expenseDate: { gte: minDate, lte: maxDate },
      },
      select: {
        id: true,
        userId: true,
        amount: true,
        expenseDate: true,
        status: true,
        createdAt: true,
        description: true,
        category: { select: { name: true } },
        branch: { select: { name: true } },
      },
    });

    for (const row of candidateRows) {
      const key = `${row.userId}::${getTodayDateWIB(row.expenseDate)}::${Math.round(Number(row.amount))}`;
      const matchItem: DuplicateMatch = {
        id: row.id,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        categoryName: row.category?.name ?? null,
        branchName: row.branch?.name ?? null,
        description: row.description ?? null,
      };
      const existing = duplicateIndex.get(key);
      if (existing) existing.push(matchItem);
      else duplicateIndex.set(key, [matchItem]);
    }
  }

  // 5. SERIALISASI + STRIP URL BUKTI FOTO DI SERVER UNTUK BULAN YANG TERKUNCI
  const pendingList = rawPendingList.map((item) => {
    const itemMonthKey = getCurrentMonthWIB(item.expenseDate);
    const isLocked = Boolean(activeUnlockedMonth && itemMonthKey > activeUnlockedMonth);
    const dupKey = `${item.userId}::${getTodayDateWIB(item.expenseDate)}::${Math.round(Number(item.amount))}`;
    const duplicateMatches = (duplicateIndex.get(dupKey) ?? []).filter((m) => m.id !== item.id);

    return {
      ...item,
      amount: item.amount.toNumber(),
      isLocked,
      attachmentsCount: item.attachments.length,
      attachments: isLocked ? [] : item.attachments,
      duplicateMatches,
    };
  });

  async function handleApprove(formData: FormData) {
    'use server';
    const result = await approveReimbursement(formData);
    revalidatePath('/admin/approval');
    return result;
  }

  async function handleBatchApprove(expenseIds: string[]) {
    'use server';
    const result = await batchApproveReimbursements(expenseIds);
    revalidatePath('/admin/approval');
    return result;
  }

  async function handleReject(formData: FormData) {
    'use server';
    const result = await rejectReimbursement(formData);
    revalidatePath('/admin/approval');
    return result;
  }

  const formatRp = (val: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    }).format(val);

  const hasMultipleMonths = monthBuckets.length > 1;
  const pastMonthBuckets = monthBuckets.filter((b) => b.monthKey < currentMonthWIB);
  const hasPastMonthPending = pastMonthBuckets.length > 0;
  const pastPendingCount = pastMonthBuckets.reduce((sum, b) => sum + b.count, 0);
  const pastPendingAmount = pastMonthBuckets.reduce((sum, b) => sum + b.totalAmount, 0);
  const pastMonthLabels = pastMonthBuckets.map((b) => formatMonthLabelID(b.monthKey)).join(', ');

  const isViewingLockedMonth = Boolean(
    selectedMonth && activeUnlockedMonth && selectedMonth > activeUnlockedMonth && filteredTotalCount > 0
  );
  const isViewingActivePastMonth = Boolean(
    selectedMonth && selectedMonth < currentMonthWIB && selectedMonth === activeUnlockedMonth && filteredTotalCount > 0
  );
  const shouldShowAlertBanner = Boolean(
    oldestPendingBucket && (hasPastMonthPending || isViewingLockedMonth)
  );

  const branchOptions: BranchSwitcherOption[] = branchConfig.multiBranchEnabled
    ? [
        ...branchConfig.branches.map((b) => ({
          param: b.id,
          label: b.name,
          count: pendingBranchCounts.get(b.id) ?? 0,
          isInactive: !b.isActive,
        })),
        ...(legacyPendingCount > 0 || branchCtx.isLegacy
          ? [
              {
                param: LEGACY_BRANCH_PARAM,
                label: LEGACY_BRANCH_LABEL,
                count: legacyPendingCount,
                isLegacy: true,
              },
            ]
          : []),
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* HEADER PAGE */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <Clock className="w-6 h-6 text-amber-700 dark:text-amber-400" /> Verifikasi Laporan
          </h2>
          <p className="text-sm text-body mt-1">
            Periksa bukti foto struk dan sesuaikan nominal sebelum menyetujui
            {branchConfig.multiBranchEnabled ? (
              <>
                {' '}— Branch <strong className="text-ink">{branchCtx.branchName}</strong>.
              </>
            ) : (
              '.'
            )}
          </p>
        </div>
        <div className="bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 px-3.5 py-2 rounded-lg text-sm font-semibold border border-amber-200 dark:border-amber-800/70 flex items-center gap-2 self-start sm:self-auto tabular-nums">
          <span className="relative flex h-2 w-2 shrink-0">
            {totalPendingAll > 0 && (
              <span className="luxury-status-ring absolute inset-0 rounded-full bg-amber-500" />
            )}
            <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-600" />
          </span>
          {selectedMonth
            ? `${filteredTotalCount} di ${formatMonthLabelID(selectedMonth, true)} · ${totalPendingAll} Total`
            : `${totalPendingAll} Menunggu`}
        </div>
      </div>

      {/* SWITCHER BRANCH (HANYA TAMPIL SAAT MULTI-BRANCH AKTIF) */}
      {branchConfig.multiBranchEnabled && (
        <Suspense fallback={null}>
          <BranchSwitcher
            options={branchOptions}
            selectedParam={branchCtx.branchParam}
            helperText="Approval & kunci urutan bulan diproses terpisah per branch"
            resetParams={['page', 'month']}
          />
        </Suspense>
      )}

      {/* PERINGATAN KUNCI BULAN & TUNGGAKAN BULAN LALU */}
      {shouldShowAlertBanner && oldestPendingBucket && (
        <div
          role="alert"
          className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/80 rounded-xl p-4 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-900/60 border border-amber-200 dark:border-amber-800 flex items-center justify-center text-amber-800 dark:text-amber-300 shrink-0 mt-0.5">
              {isViewingLockedMonth ? <Lock className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                {isViewingLockedMonth && selectedMonth
                  ? `Periode ${formatMonthLabelID(selectedMonth)} Terkunci Sementara`
                  : isViewingActivePastMonth && selectedMonth
                    ? `Menyelesaikan Verifikasi Bulan Lalu (${formatMonthLabelID(selectedMonth)})`
                    : 'Perhatian: Masih Ada Laporan Bulan Lalu yang Belum Diperiksa'}
              </p>
              <p className="text-xs text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                {isViewingLockedMonth && selectedMonth ? (
                  <>
                    Bukti foto dan tombol verifikasi untuk <strong>{formatMonthLabelID(selectedMonth)}</strong> dikunci hingga seluruh{' '}
                    <strong className="tabular-nums">{oldestPendingBucket.count} bon</strong> (
                    <strong className="tabular-nums">{formatRp(oldestPendingBucket.totalAmount)}</strong>) pada{' '}
                    <strong>{formatMonthLabelID(oldestPendingBucket.monthKey)}</strong> selesai diperiksa.
                  </>
                ) : isViewingActivePastMonth && selectedMonth ? (
                  <>
                    Tersisa <strong className="tabular-nums">{filteredTotalCount} bon</strong> (
                    <strong className="tabular-nums">{formatRp(filteredTotalAmount)}</strong>) untuk periode{' '}
                    <strong>{formatMonthLabelID(selectedMonth)}</strong>. Selesaikan seluruh pemeriksaan periode ini agar laporan bulan berikutnya otomatis terbuka.
                  </>
                ) : (
                  <>
                    Bulan sudah berganti ke <strong>{formatMonthLabelID(currentMonthWIB)}</strong>, namun masih terdapat{' '}
                    <strong className="tabular-nums">{pastPendingCount} bon</strong> (
                    <strong className="tabular-nums">{formatRp(pastPendingAmount)}</strong>) dari{' '}
                    <strong>{pastMonthLabels}</strong> yang belum diverifikasi. Laporan bulan yang lebih baru dikunci sampai bulan lalu selesai diperiksa.
                  </>
                )}
              </p>
            </div>
          </div>

          {selectedMonth !== oldestPendingBucket.monthKey && (
            <Link
              href={buildApprovalHref(oldestPendingBucket.monthKey)}
              className="btn-tactile px-4 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 shrink-0 self-start md:self-center whitespace-nowrap"
            >
              <span>
                Periksa {formatMonthLabelID(oldestPendingBucket.monthKey, true)} ({oldestPendingBucket.count} Bon)
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      )}

      {/* FILTER BULAN BON DINAMIS (MUNCUL OTOMATIS BERDASARKAN DATA PENDING) */}
      {monthBuckets.length > 0 && (
        <div className="bg-surface border border-line rounded-xl p-3.5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-body">
              <Calendar className="w-4 h-4 text-muted shrink-0" />
              <span>Filter Bulan Bon</span>
              {hasMultipleMonths && (
                <span className="bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70 text-[10px] font-semibold px-2 py-0.5 rounded-md tabular-nums">
                  {monthBuckets.length} Bulan Berbeda
                </span>
              )}
              {hasMultipleMonths && oldestPendingBucket && (
                <span className="text-[11px] font-medium text-muted hidden md:inline">
                  Aktif: {formatMonthLabelID(oldestPendingBucket.monthKey, true)} (bulan lain terkunci)
                </span>
              )}
            </div>
            <p className="text-xs text-muted font-medium tabular-nums">
              Subtotal {selectedMonth ? formatMonthLabelID(selectedMonth) : 'Semua Bulan'}:{' '}
              <strong className="text-ink">{formatRp(filteredTotalAmount)}</strong>
            </p>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {/* PILL SEMUA BULAN */}
            <Link
              href={buildApprovalHref(null)}
              className={`btn-tactile px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors shrink-0 inline-flex items-center gap-2 ${
                selectedMonth === null
                  ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F3F3EE] dark:text-[#141413] dark:border-[#F3F3EE]'
                  : 'bg-subtle text-body border-line-strong hover:bg-muted-surface hover:text-ink'
              }`}
            >
              <span>Semua Bulan</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                  selectedMonth === null
                    ? 'bg-white/20 text-white dark:bg-[#141413]/15 dark:text-[#141413]'
                    : 'bg-surface text-ink border border-line'
                }`}
              >
                {totalPendingAll}
              </span>
            </Link>

            {/* PILL PER BULAN YANG MEMILIKI DATA PENDING */}
            {monthBuckets.map((bucket) => {
              const isActive = selectedMonth === bucket.monthKey;
              const isPast = bucket.monthKey < currentMonthWIB;
              const isBucketLocked = Boolean(activeUnlockedMonth && bucket.monthKey > activeUnlockedMonth);
              return (
                <Link
                  key={bucket.monthKey}
                  href={buildApprovalHref(bucket.monthKey)}
                  title={
                    isBucketLocked && oldestPendingBucket
                      ? `Terkunci — selesaikan ${formatMonthLabelID(oldestPendingBucket.monthKey)} terlebih dahulu (${bucket.count} bon · ${formatRp(bucket.totalAmount)})`
                      : `${formatMonthLabelID(bucket.monthKey)}: ${bucket.count} bon (${formatRp(bucket.totalAmount)})`
                  }
                  className={`btn-tactile px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors shrink-0 inline-flex items-center gap-2 ${
                    isActive
                      ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F3F3EE] dark:text-[#141413] dark:border-[#F3F3EE]'
                      : isBucketLocked
                        ? 'bg-muted-surface/70 text-muted border-line hover:bg-muted-surface hover:text-body'
                        : isPast
                          ? 'bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/70 hover:bg-amber-100/70 dark:hover:bg-amber-950/70'
                          : 'bg-subtle text-body border-line-strong hover:bg-muted-surface hover:text-ink'
                  }`}
                >
                  {isBucketLocked ? (
                    <Lock className="w-3 h-3 shrink-0 opacity-80" aria-hidden="true" />
                  ) : isPast && !isActive ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-600 shrink-0" aria-hidden="true" />
                  ) : null}
                  <span>{formatMonthLabelID(bucket.monthKey, true)}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white dark:bg-[#141413]/15 dark:text-[#141413]'
                        : isBucketLocked
                          ? 'bg-surface/80 text-muted border border-line'
                          : isPast
                            ? 'bg-amber-200/70 dark:bg-amber-900/70 text-amber-900 dark:text-amber-100'
                            : 'bg-surface text-ink border border-line'
                    }`}
                  >
                    {bucket.count}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* TABEL DATA */}
      <ApprovalTable
        expenses={pendingList}
        selectedMonth={selectedMonth}
        currentMonthWIB={currentMonthWIB}
        activeUnlockedMonth={activeUnlockedMonth}
        monthBuckets={monthBuckets}
        totalPendingAll={totalPendingAll}
        branchParam={branchCtx.branchParam}
        approveAction={handleApprove}
        batchApproveAction={handleBatchApprove}
        rejectAction={handleReject}
      />

      {/* KONTROL PAGINATION */}
      <Suspense fallback={null}>
        <Pagination totalPages={totalPages} />
      </Suspense>
    </div>
  );
}
