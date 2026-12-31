import prisma from '@/lib/prisma';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { BarChart3 } from 'lucide-react';
import { getVerifiedSession } from '@/lib/session';
import MonthFilter from '@/app/admin/MonthFilter';
import AnalyticsDashboard, {
  type AnalyticsData,
  type BranchComparisonItem,
  type CategoryBreakdownItem,
  type MonthlyTrendItem,
  type TopTechnicianItem,
} from '@/app/components/AnalyticsDashboard';
import {
  formatMonthLabelID,
  getCurrentMonthWIB,
  getMonthRangeWIB,
} from '@/lib/date-wib';
import {
  getSystemBranchConfig,
  LEGACY_BRANCH_LABEL,
  LEGACY_BRANCH_PARAM,
} from '@/lib/branch';
import { ExpenseStatus } from '@prisma/client';

export const dynamic = 'force-dynamic';

function buildLastSixMonthKeys(anchorYear: number, anchorMonthIndex: number): string[] {
  const keys: string[] = [];
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(Date.UTC(anchorYear, anchorMonthIndex - offset, 1));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    keys.push(`${y}-${m}`);
  }
  return keys;
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; branch?: string; scope?: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session || !session.userId) redirect('/login');
  if (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN') redirect('/submit');

  const resolvedParams = await searchParams;
  const scope: 'realized' | 'all' = resolvedParams?.scope === 'all' ? 'all' : 'realized';

  const [{ year, monthIndex, monthKey: selectedMonthKey, startDate, endDate }, branchConfig] =
    await Promise.all([
      Promise.resolve(getMonthRangeWIB(resolvedParams?.month)),
      getSystemBranchConfig(),
    ]);

  // Tentukan filter branch (default 'ALL' di halaman Analitik agar ringkasan & perbandingan branch langsung terlihat)
  let selectedBranchParam = 'ALL';
  let selectedBranchId: string | null | undefined = undefined; // undefined = semua branch
  let selectedBranchLabel = 'Semua Branch';

  if (branchConfig.multiBranchEnabled) {
    const rawBranch = (resolvedParams?.branch || '').trim();
    if (rawBranch === LEGACY_BRANCH_PARAM) {
      selectedBranchParam = LEGACY_BRANCH_PARAM;
      selectedBranchId = null;
      selectedBranchLabel = LEGACY_BRANCH_LABEL;
    } else if (rawBranch && rawBranch !== 'ALL') {
      const matched = branchConfig.branches.find((b) => b.id === rawBranch);
      if (matched) {
        selectedBranchParam = matched.id;
        selectedBranchId = matched.id;
        selectedBranchLabel = matched.name;
      }
    }
  } else {
    selectedBranchLabel = 'Operasional Pusat';
  }

  const includedStatuses: ExpenseStatus[] =
    scope === 'all'
      ? [ExpenseStatus.PENDING, ExpenseStatus.APPROVED, ExpenseStatus.PAID]
      : [ExpenseStatus.APPROVED, ExpenseStatus.PAID];

  // Rentang 6 bulan terakhir (berakhir di bulan terpilih)
  const sixMonthKeys = buildLastSixMonthKeys(year, monthIndex);
  const sixMonthStart = getMonthRangeWIB(sixMonthKeys[0]).startDate;

  const branchWhereForTrend =
    branchConfig.multiBranchEnabled && selectedBranchId !== undefined
      ? { branchId: selectedBranchId }
      : {};

  // 3 query paralel yang sangat cepat dan ringan
  const [periodAllBranchExpenses, sixMonthExpenses, allCategories] = await Promise.all([
    prisma.expense.findMany({
      where: {
        expenseDate: { gte: startDate, lte: endDate },
        status: { in: [ExpenseStatus.PENDING, ExpenseStatus.APPROVED, ExpenseStatus.PAID] },
      },
      select: {
        amount: true,
        status: true,
        categoryId: true,
        userId: true,
        branchId: true,
      },
    }),
    prisma.expense.findMany({
      where: {
        expenseDate: { gte: sixMonthStart, lte: endDate },
        status: { in: includedStatuses },
        ...branchWhereForTrend,
      },
      select: {
        expenseDate: true,
        amount: true,
      },
    }),
    prisma.expenseCategory.findMany({
      select: { id: true, name: true },
    }),
  ]);

  const categoryNameMap = new Map(allCategories.map((c) => [c.id, c.name]));
  const includedSet = new Set<ExpenseStatus>(includedStatuses);

  // Filter period expenses sesuai scope & branch terpilih
  const branchScopedPeriodAllStatuses =
    branchConfig.multiBranchEnabled && selectedBranchId !== undefined
      ? periodAllBranchExpenses.filter((e) => (e.branchId ?? null) === selectedBranchId)
      : periodAllBranchExpenses;

  const pendingInPeriod = branchScopedPeriodAllStatuses.filter(
    (e) => e.status === ExpenseStatus.PENDING
  );
  const pendingCount = pendingInPeriod.length;
  const pendingAmount = pendingInPeriod.reduce((sum, e) => sum + Number(e.amount), 0);

  const periodExpenses = branchScopedPeriodAllStatuses.filter((e) => includedSet.has(e.status));
  const totalAmount = periodExpenses.reduce((sum, e) => sum + Number(e.amount), 0);
  const totalCount = periodExpenses.length;
  const avgPerClaim = totalCount > 0 ? totalAmount / totalCount : 0;

  // 1. BREAKDOWN PER KATEGORI
  const catBucket = new Map<string, { total: number; count: number }>();
  for (const exp of periodExpenses) {
    const amt = Number(exp.amount);
    const prev = catBucket.get(exp.categoryId);
    if (prev) {
      prev.total += amt;
      prev.count += 1;
    } else {
      catBucket.set(exp.categoryId, { total: amt, count: 1 });
    }
  }
  const categories: CategoryBreakdownItem[] = Array.from(catBucket.entries())
    .map(([id, stats]) => ({
      id,
      name: categoryNameMap.get(id) ?? 'Lainnya',
      total: stats.total,
      count: stats.count,
      percent: totalAmount > 0 ? (stats.total / totalAmount) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  // 2. TREN 6 BULAN TERAKHIR
  const monthTotals = new Map<string, { total: number; count: number }>();
  for (const key of sixMonthKeys) {
    monthTotals.set(key, { total: 0, count: 0 });
  }
  for (const exp of sixMonthExpenses) {
    const mKey = getCurrentMonthWIB(exp.expenseDate);
    const bucket = monthTotals.get(mKey);
    if (bucket) {
      bucket.total += Number(exp.amount);
      bucket.count += 1;
    }
  }

  const monthlyTrend: MonthlyTrendItem[] = sixMonthKeys.map((key, idx) => {
    const stats = monthTotals.get(key) ?? { total: 0, count: 0 };
    const prevStats = idx > 0 ? monthTotals.get(sixMonthKeys[idx - 1]) : null;
    const momPercent =
      prevStats && prevStats.total > 0
        ? ((stats.total - prevStats.total) / prevStats.total) * 100
        : null;
    return {
      monthKey: key,
      shortLabel: formatMonthLabelID(key, true).split(' ')[0],
      fullLabel: formatMonthLabelID(key),
      total: stats.total,
      count: stats.count,
      momPercent,
      isSelected: key === selectedMonthKey,
    };
  });

  const currentMonthTrend = monthlyTrend[monthlyTrend.length - 1];
  const prevMonthTrend = monthlyTrend[monthlyTrend.length - 2];
  const prevMonthAmount = prevMonthTrend?.total ?? 0;
  const momPercent = currentMonthTrend?.momPercent ?? null;
  const sixMonthTotal = monthlyTrend.reduce((sum, m) => sum + m.total, 0);
  const sixMonthAverage = monthlyTrend.length > 0 ? sixMonthTotal / monthlyTrend.length : 0;

  // 3. PERINGKAT TEKNISI PERIODE INI (TOP 5 + DAFTAR LENGKAP UNTUK MODAL DETAIL)
  const techBucket = new Map<string, { total: number; count: number }>();
  for (const exp of periodExpenses) {
    const amt = Number(exp.amount);
    const prev = techBucket.get(exp.userId);
    if (prev) {
      prev.total += amt;
      prev.count += 1;
    } else {
      techBucket.set(exp.userId, { total: amt, count: 1 });
    }
  }

  const allTechEntries = Array.from(techBucket.entries()).sort((a, b) => b[1].total - a[1].total);

  const rankedTechUsers =
    allTechEntries.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: allTechEntries.map(([id]) => id) } },
          select: { id: true, name: true, nik: true, position: true },
        })
      : [];
  const techMap = new Map(rankedTechUsers.map((u) => [u.id, u]));

  const allTechnicians: TopTechnicianItem[] = allTechEntries.map(([id, stats]) => {
    const user = techMap.get(id);
    return {
      id,
      name: user?.name ?? 'Teknisi',
      nik: user?.nik ?? null,
      position: user?.position ?? null,
      total: stats.total,
      count: stats.count,
      avgAmount: stats.count > 0 ? stats.total / stats.count : 0,
      percent: totalAmount > 0 ? (stats.total / totalAmount) * 100 : 0,
    };
  });
  const topTechnicians = allTechnicians.slice(0, 5);

  // 4. PERBANDINGAN ANTAR BRANCH (SAAT MULTI-BRANCH AKTIF)
  let branchComparison: BranchComparisonItem[] = [];
  let totalAllBranchesAmount = 0;

  if (branchConfig.multiBranchEnabled) {
    const includedAllBranches = periodAllBranchExpenses.filter((e) => includedSet.has(e.status));
    totalAllBranchesAmount = includedAllBranches.reduce((sum, e) => sum + Number(e.amount), 0);

    const branchMap = new Map<
      string,
      {
        total: number;
        count: number;
        paidTotal: number;
        approvedTotal: number;
        pendingTotal: number;
      }
    >();

    for (const b of branchConfig.branches) {
      branchMap.set(b.id, { total: 0, count: 0, paidTotal: 0, approvedTotal: 0, pendingTotal: 0 });
    }

    let hasLegacyInPeriod = false;
    for (const exp of includedAllBranches) {
      const key = exp.branchId ?? LEGACY_BRANCH_PARAM;
      if (key === LEGACY_BRANCH_PARAM) hasLegacyInPeriod = true;
      const amt = Number(exp.amount);
      const entry = branchMap.get(key) ?? {
        total: 0,
        count: 0,
        paidTotal: 0,
        approvedTotal: 0,
        pendingTotal: 0,
      };
      entry.total += amt;
      entry.count += 1;
      if (exp.status === ExpenseStatus.PAID) entry.paidTotal += amt;
      else if (exp.status === ExpenseStatus.APPROVED) entry.approvedTotal += amt;
      else if (exp.status === ExpenseStatus.PENDING) entry.pendingTotal += amt;
      branchMap.set(key, entry);
    }

    branchComparison = [
      ...branchConfig.branches.map((b) => {
        const stats = branchMap.get(b.id) ?? {
          total: 0,
          count: 0,
          paidTotal: 0,
          approvedTotal: 0,
          pendingTotal: 0,
        };
        return {
          param: b.id,
          name: b.name,
          total: stats.total,
          count: stats.count,
          avgAmount: stats.count > 0 ? stats.total / stats.count : 0,
          percent: totalAllBranchesAmount > 0 ? (stats.total / totalAllBranchesAmount) * 100 : 0,
          paidTotal: stats.paidTotal,
          approvedTotal: stats.approvedTotal,
          pendingTotal: stats.pendingTotal,
          isInactive: !b.isActive,
        };
      }),
      ...(hasLegacyInPeriod || selectedBranchParam === LEGACY_BRANCH_PARAM
        ? [
            (() => {
              const stats = branchMap.get(LEGACY_BRANCH_PARAM) ?? {
                total: 0,
                count: 0,
                paidTotal: 0,
                approvedTotal: 0,
                pendingTotal: 0,
              };
              return {
                param: LEGACY_BRANCH_PARAM,
                name: LEGACY_BRANCH_LABEL,
                total: stats.total,
                count: stats.count,
                avgAmount: stats.count > 0 ? stats.total / stats.count : 0,
                percent:
                  totalAllBranchesAmount > 0 ? (stats.total / totalAllBranchesAmount) * 100 : 0,
                paidTotal: stats.paidTotal,
                approvedTotal: stats.approvedTotal,
                pendingTotal: stats.pendingTotal,
                isLegacy: true,
              };
            })(),
          ]
        : []),
    ].sort((a, b) => b.total - a.total);
  }

  const selectedMonthLabel = formatMonthLabelID(selectedMonthKey);
  const lastDayOfSelectedMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const reportStartDate = `${selectedMonthKey}-01`;
  const reportEndDate = `${selectedMonthKey}-${String(lastDayOfSelectedMonth).padStart(2, '0')}`;

  const analyticsData: AnalyticsData = {
    selectedMonthKey,
    selectedMonthLabel,
    reportStartDate,
    reportEndDate,
    scope,
    multiBranchEnabled: branchConfig.multiBranchEnabled,
    selectedBranchParam,
    selectedBranchLabel,
    totalAmount,
    totalCount,
    avgPerClaim,
    pendingCount,
    pendingAmount,
    momPercent,
    prevMonthAmount,
    sixMonthAverage,
    categories,
    monthlyTrend,
    topTechnicians,
    allTechnicians,
    branchComparison,
    totalAllBranchesAmount,
  };

  return (
    <div className="space-y-6">
      {/* HEADER PAGE */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <BarChart3 className="w-6 h-6 text-ink" /> Analitik Pengeluaran
          </h2>
          <p className="text-sm text-body mt-1">
            Ringkasan visual kategori, tren 6 bulan, top teknisi, dan komparasi branch periode{' '}
            <strong className="text-ink">{selectedMonthLabel}</strong>.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Suspense
            fallback={
              <div className="bg-surface px-4 py-2 rounded-lg border border-line text-sm text-muted">
                Memuat...
              </div>
            }
          >
            <MonthFilter />
          </Suspense>
        </div>
      </div>

      {/* DASHBOARD ANALITIK INTERAKTIF */}
      <Suspense fallback={null}>
        <AnalyticsDashboard data={analyticsData} />
      </Suspense>
    </div>
  );
}
