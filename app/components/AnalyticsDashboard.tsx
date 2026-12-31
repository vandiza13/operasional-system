'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, m } from 'motion/react';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  PieChart,
  BarChart3,
  Trophy,
  Building2,
  Receipt,
  ArrowUpRight,
  Layers,
  Filter,
  ChevronRight,
  X,
  Search,
  Calendar,
  Car,
  Tag,
  ArrowLeft,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import ModalPortal from './ModalPortal';
import {
  getAnalyticsTechnicianClaims,
  type TechnicianClaimDetailResult,
} from '@/app/actions/analytics';
import {
  AnimatedCurrency,
  LUXURY_EASE,
  LUXURY_SPRING,
  triggerRouteProgress,
} from './MotionPrimitives';

export interface CategoryBreakdownItem {
  id: string;
  name: string;
  total: number;
  count: number;
  percent: number;
}

export interface MonthlyTrendItem {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  total: number;
  count: number;
  momPercent: number | null;
  isSelected: boolean;
}

export interface TopTechnicianItem {
  id: string;
  name: string;
  nik: string | null;
  position: string | null;
  total: number;
  count: number;
  avgAmount: number;
  percent: number;
}

export interface BranchComparisonItem {
  param: string;
  name: string;
  total: number;
  count: number;
  avgAmount: number;
  percent: number;
  paidTotal: number;
  approvedTotal: number;
  pendingTotal: number;
  isLegacy?: boolean;
  isInactive?: boolean;
}

export interface AnalyticsData {
  selectedMonthKey: string;
  selectedMonthLabel: string;
  reportStartDate: string;
  reportEndDate: string;
  scope: 'realized' | 'all';
  multiBranchEnabled: boolean;
  selectedBranchParam: string; // 'ALL' | branchId | 'legacy'
  selectedBranchLabel: string;
  totalAmount: number;
  totalCount: number;
  avgPerClaim: number;
  pendingCount: number;
  pendingAmount: number;
  momPercent: number | null;
  prevMonthAmount: number;
  sixMonthAverage: number;
  categories: CategoryBreakdownItem[];
  monthlyTrend: MonthlyTrendItem[];
  topTechnicians: TopTechnicianItem[];
  allTechnicians: TopTechnicianItem[];
  branchComparison: BranchComparisonItem[];
  totalAllBranchesAmount: number;
}

const CLAIM_STATUS_BADGE: Record<string, { label: string; className: string }> = {
  PAID: {
    label: 'Cair',
    className:
      'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
  },
  APPROVED: {
    label: 'Disetujui',
    className:
      'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/70',
  },
  PENDING: {
    label: 'Pending',
    className:
      'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
  },
};

// Palet Quiet Luxury editorial yang kontras & harmonis di Light maupun Dark Mode
const CHART_COLORS = [
  '#059669', // Emerald
  '#2563EB', // Royal Blue
  '#D97706', // Warm Amber
  '#E11D48', // Crimson Rose
  '#7C3AED', // Editorial Violet
  '#0891B2', // Deep Cyan
  '#64748B', // Slate
];

function formatRp(val: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(Math.round(val));
}

function formatCompactRp(val: number): string {
  if (val >= 1_000_000_000) return `Rp ${(val / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
  if (val >= 1_000_000) return `Rp ${(val / 1_000_000).toFixed(1).replace('.', ',')} jt`;
  if (val >= 1_000) return `Rp ${Math.round(val / 1_000)} rb`;
  return `Rp ${Math.round(val)}`;
}

function formatPercent(val: number): string {
  return `${val.toFixed(1).replace('.', ',')}%`;
}

export default function AnalyticsDashboard({ data }: { data: AnalyticsData }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [activeMonthIdx, setActiveMonthIdx] = useState<number>(
    Math.max(0, data.monthlyTrend.length - 1)
  );
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);

  // State Modal Detail Klaim Teknisi & Modal Peringkat Lengkap Semua Teknisi
  const [allTechModalOpen, setAllTechModalOpen] = useState(false);
  const [techSearch, setTechSearch] = useState('');
  const [selectedTechSummary, setSelectedTechSummary] = useState<TopTechnicianItem | null>(null);
  const [techDetailLoading, setTechDetailLoading] = useState(false);
  const [techDetailData, setTechDetailData] = useState<TechnicianClaimDetailResult | null>(null);
  const [openedDetailFromAllList, setOpenedDetailFromAllList] = useState(false);

  const openTechnicianClaims = async (tech: TopTechnicianItem, fromAllList = false) => {
    setOpenedDetailFromAllList(fromAllList);
    setAllTechModalOpen(false);
    setSelectedTechSummary(tech);
    setTechDetailData(null);
    setTechDetailLoading(true);
    try {
      const res = await getAnalyticsTechnicianClaims({
        technicianId: tech.id,
        monthKey: data.selectedMonthKey,
        scope: data.scope,
        branchParam: data.selectedBranchParam,
      });
      if (!res.success) {
        toast.error(res.message || 'Gagal memuat rincian klaim teknisi');
      }
      setTechDetailData(res);
    } catch {
      toast.error('Gagal memuat rincian klaim teknisi');
    } finally {
      setTechDetailLoading(false);
    }
  };

  const closeTechnicianDetail = () => {
    setSelectedTechSummary(null);
    setTechDetailData(null);
    if (openedDetailFromAllList) {
      setOpenedDetailFromAllList(false);
      setAllTechModalOpen(true);
    }
  };

  const formatShortDateWIB = (iso: string) =>
    new Date(iso).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });

  const reportHref = `/admin/report?startDate=${encodeURIComponent(data.reportStartDate)}&endDate=${encodeURIComponent(data.reportEndDate)}&status=ALL${
    data.multiBranchEnabled && data.selectedBranchParam !== 'ALL'
      ? `&branch=${encodeURIComponent(data.selectedBranchParam)}`
      : ''
  }`;

  const filteredAllTechnicians = techSearch.trim()
    ? data.allTechnicians.filter((t) => {
        const q = techSearch.toLowerCase();
        return (
          t.name.toLowerCase().includes(q) ||
          (t.nik || '').toLowerCase().includes(q) ||
          (t.position || '').toLowerCase().includes(q)
        );
      })
    : data.allTechnicians;

  // Reset bulan fokus ke bulan terpilih saat filter berubah
  useEffect(() => {
    setActiveMonthIdx(Math.max(0, data.monthlyTrend.length - 1));
    setActiveCategoryId(null);
  }, [data.selectedMonthKey, data.selectedBranchParam, data.scope, data.monthlyTrend.length]);

  const updateParam = (key: string, value: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (!value || value === 'ALL' || value === 'realized') {
      params.delete(key);
    } else {
      params.set(key, value);
    }
    const qs = params.toString();
    triggerRouteProgress();
    router.push(qs ? `/admin/analytics?${qs}` : '/admin/analytics');
  };

  const chartAnimKey = `${data.selectedMonthKey}-${data.selectedBranchParam}-${data.scope}`;
  const focusedMonth =
    data.monthlyTrend[activeMonthIdx] ?? data.monthlyTrend[data.monthlyTrend.length - 1];

  // Nice rounded ceiling for Y-axis gridlines
  const rawMax = Math.max(...data.monthlyTrend.map((m) => m.total), 0);
  const yAxisMax = (() => {
    if (rawMax <= 0) return 1_000_000;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const normalized = rawMax / magnitude;
    const niceFactor =
      normalized <= 1.2
        ? 1.2
        : normalized <= 1.5
          ? 1.5
          : normalized <= 2
            ? 2
            : normalized <= 3
              ? 3
              : normalized <= 5
                ? 5
                : normalized <= 8
                  ? 8
                  : 10;
    return niceFactor * magnitude;
  })();

  // Line chart SVG geometry (crisp responsive vector coordinate system with generous headroom)
  const svgWidth = 780;
  const svgHeight = 248;
  const padLeft = 56;
  const padRight = 32;
  const padTop = 36;
  const padBottom = 42;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;

  const linePoints = data.monthlyTrend.map((m, idx) => {
    const count = Math.max(data.monthlyTrend.length - 1, 1);
    const x = padLeft + (idx / count) * plotWidth;
    const y = padTop + plotHeight - (m.total / yAxisMax) * plotHeight;
    return { ...m, idx, x, y };
  });

  // Monotone-clamped cubic Bezier path (smooth curve that never dips below 0 or overshoots peaks)
  const linePath = (() => {
    if (linePoints.length === 0) return '';
    if (linePoints.length === 1) return `M ${linePoints[0].x} ${linePoints[0].y}`;
    const baselineY = padTop + plotHeight;
    let d = `M ${linePoints[0].x.toFixed(1)} ${linePoints[0].y.toFixed(1)}`;
    for (let i = 0; i < linePoints.length - 1; i++) {
      const p0 = linePoints[Math.max(0, i - 1)];
      const p1 = linePoints[i];
      const p2 = linePoints[i + 1];
      const p3 = linePoints[Math.min(linePoints.length - 1, i + 2)];

      const tension = 0.2;
      const cp1x = p1.x + (p2.x - p0.x) * tension;
      const cp1y = Math.min(baselineY, Math.max(padTop, p1.y + (p2.y - p0.y) * tension));
      const cp2x = p2.x - (p3.x - p1.x) * tension;
      const cp2y = Math.min(baselineY, Math.max(padTop, p2.y - (p3.y - p1.y) * tension));
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  })();

  const areaPath =
    linePoints.length > 1
      ? `${linePath} L ${linePoints[linePoints.length - 1].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} L ${linePoints[0].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} Z`
      : '';

  const yGridTicks = [0, 0.333, 0.666, 1].map((ratio) => ({
    value: yAxisMax * ratio,
    y: padTop + plotHeight - ratio * plotHeight,
  }));

  const avgLineY =
    data.sixMonthAverage > 0 && data.sixMonthAverage <= yAxisMax
      ? padTop + plotHeight - (data.sixMonthAverage / yAxisMax) * plotHeight
      : null;

  const focusedPoint = linePoints[activeMonthIdx] ?? linePoints[linePoints.length - 1];

  // Donut chart geometry (r = 56, circumference = 2 * pi * 56)
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const donutSegments = (() => {
    let offset = 0;
    return data.categories.map((cat, idx) => {
      const fraction = data.totalAmount > 0 ? cat.total / data.totalAmount : 0;
      const length = fraction * circumference;
      const seg = {
        ...cat,
        color: CHART_COLORS[idx % CHART_COLORS.length],
        dashArray: `${Math.max(0, length - 1.5)} ${circumference}`,
        dashOffset: -offset,
      };
      offset += length;
      return seg;
    });
  })();

  const focusedCategory = activeCategoryId
    ? donutSegments.find((s) => s.id === activeCategoryId) ?? null
    : null;

  const topCategory = data.categories[0] ?? null;
  const maxTechTotal = Math.max(...data.topTechnicians.map((t) => t.total), 1);

  return (
    <div className="space-y-6">
      {/* BAR FILTER SCOPE STATUS & BRANCH DRILL-DOWN */}
      <m.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.26, ease: LUXURY_EASE }}
        className="bg-surface border border-line rounded-xl p-3.5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted mr-1">
            <Filter className="w-3.5 h-3.5" /> Cakupan Data:
          </span>
          <div className="inline-flex items-center bg-segmented p-1 rounded-xl border border-line gap-1">
            <button
              type="button"
              onClick={() => updateParam('scope', 'realized')}
              className={`relative btn-tactile px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                data.scope === 'realized'
                  ? 'text-white dark:text-[#141413]'
                  : 'text-body hover:text-ink'
              }`}
            >
              {data.scope === 'realized' && (
                <m.span
                  layoutId="analytics-scope-pill"
                  transition={LUXURY_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-lg bg-[#141413] dark:bg-[#F3F3EE]"
                />
              )}
              <span className="relative z-10">Disetujui &amp; Cair</span>
            </button>
            <button
              type="button"
              onClick={() => updateParam('scope', 'all')}
              className={`relative btn-tactile px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                data.scope === 'all'
                  ? 'text-white dark:text-[#141413]'
                  : 'text-body hover:text-ink'
              }`}
            >
              {data.scope === 'all' && (
                <m.span
                  layoutId="analytics-scope-pill"
                  transition={LUXURY_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-lg bg-[#141413] dark:bg-[#F3F3EE]"
                />
              )}
              <span className="relative z-10">Termasuk Pending</span>
              {data.pendingCount > 0 && (
                <span
                  className={`relative z-10 px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                    data.scope === 'all'
                      ? 'bg-white/20 text-white dark:bg-[#141413]/15 dark:text-[#141413]'
                      : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  +{data.pendingCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* FILTER BRANCH (SAAT MULTI-BRANCH AKTIF) */}
        {data.multiBranchEnabled && data.branchComparison.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <span className="text-xs font-semibold text-muted shrink-0 mr-1 inline-flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5" /> Branch:
            </span>
            <div className="inline-flex items-center bg-segmented p-1 rounded-xl border border-line gap-1">
              <button
                type="button"
                onClick={() => updateParam('branch', 'ALL')}
                className={`relative btn-tactile px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
                  data.selectedBranchParam === 'ALL'
                    ? 'text-white dark:text-[#141413]'
                    : 'text-body hover:text-ink'
                }`}
              >
                {data.selectedBranchParam === 'ALL' && (
                  <m.span
                    layoutId="analytics-branch-pill"
                    transition={LUXURY_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-lg bg-[#141413] dark:bg-[#F3F3EE]"
                  />
                )}
                <span className="relative z-10">Semua Branch</span>
              </button>
              {data.branchComparison.map((b) => {
                const isSelected = data.selectedBranchParam === b.param;
                return (
                  <button
                    key={b.param}
                    type="button"
                    onClick={() => updateParam('branch', b.param)}
                    className={`relative btn-tactile px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
                      isSelected
                        ? 'text-white dark:text-[#141413]'
                        : 'text-body hover:text-ink'
                    }`}
                  >
                    {isSelected && (
                      <m.span
                        layoutId="analytics-branch-pill"
                        transition={LUXURY_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-lg bg-[#141413] dark:bg-[#F3F3EE]"
                      />
                    )}
                    <span className="relative z-10">{b.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </m.div>

      {/* 4 KPI SUMMARY CARDS (STAGGERED SMOOTH ENTRANCE) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Total Pengeluaran & Delta MoM */}
        <m.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.03, ease: LUXURY_EASE }}
          className="card-metric bg-surface border border-line rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Total Pengeluaran
            </span>
            {data.momPercent !== null ? (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold tabular-nums ${
                  data.momPercent > 0
                    ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70'
                    : data.momPercent < 0
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                      : 'bg-muted-surface text-muted border-line'
                }`}
              >
                {data.momPercent > 0 ? (
                  <TrendingUp className="w-3 h-3" />
                ) : data.momPercent < 0 ? (
                  <TrendingDown className="w-3 h-3" />
                ) : (
                  <Minus className="w-3 h-3" />
                )}
                {data.momPercent > 0 ? '+' : ''}
                {formatPercent(data.momPercent)}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-muted">Periode baru</span>
            )}
          </div>
          <div>
            <p className="text-2xl font-bold text-ink tracking-tight tabular-nums">
              <AnimatedCurrency value={data.totalAmount} />
            </p>
            <p className="text-xs text-muted mt-1 tabular-nums">
              Bulan lalu: <strong className="text-body">{formatRp(data.prevMonthAmount)}</strong>
            </p>
          </div>
        </m.div>

        {/* KPI 2: Volume Klaim & Rata-rata per Bon */}
        <m.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.07, ease: LUXURY_EASE }}
          className="card-metric bg-surface border border-line rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Volume Klaim
            </span>
            <span className="w-7 h-7 rounded-lg bg-muted-surface border border-line flex items-center justify-center text-ink">
              <Receipt className="w-3.5 h-3.5" />
            </span>
          </div>
          <div>
            <p className="text-2xl font-bold text-ink tracking-tight tabular-nums">
              {data.totalCount.toLocaleString('id-ID')}{' '}
              <span className="text-sm font-semibold text-muted">Bon</span>
            </p>
            <p className="text-xs text-muted mt-1 tabular-nums">
              Rata-rata: <strong className="text-body">{formatRp(data.avgPerClaim)}</strong> / bon
            </p>
          </div>
        </m.div>

        {/* KPI 3: Kategori Terbesar */}
        <m.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.11, ease: LUXURY_EASE }}
          className="card-metric bg-surface border border-line rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Pos Biaya Terbesar
            </span>
            <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
              <Layers className="w-3.5 h-3.5" />
            </span>
          </div>
          <div>
            <p className="text-lg font-bold text-ink tracking-tight truncate">
              {topCategory ? topCategory.name : 'Belum ada data'}
            </p>
            <p className="text-xs text-muted mt-1 tabular-nums">
              {topCategory ? (
                <>
                  <strong className="text-body">{formatPercent(topCategory.percent)}</strong> ·{' '}
                  {formatRp(topCategory.total)}
                </>
              ) : (
                'Tidak ada transaksi di periode ini'
              )}
            </p>
          </div>
        </m.div>

        {/* KPI 4: Rata-rata 6 Bulan */}
        <m.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.15, ease: LUXURY_EASE }}
          className="card-metric bg-surface border border-line rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Rata-Rata 6 Bulan
            </span>
            <span className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 flex items-center justify-center text-blue-700 dark:text-blue-400">
              <BarChart3 className="w-3.5 h-3.5" />
            </span>
          </div>
          <div>
            <p className="text-2xl font-bold text-ink tracking-tight tabular-nums">
              <AnimatedCurrency value={Math.round(data.sixMonthAverage)} />
            </p>
            <p className="text-xs text-muted mt-1 tabular-nums">
              {data.sixMonthAverage > 0 ? (
                data.totalAmount >= data.sixMonthAverage ? (
                  <>
                    Bulan ini{' '}
                    <strong className="text-rose-700 dark:text-rose-400">
                      +{formatPercent(((data.totalAmount - data.sixMonthAverage) / data.sixMonthAverage) * 100)}
                    </strong>{' '}
                    di atas rata-rata
                  </>
                ) : (
                  <>
                    Bulan ini{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      -{formatPercent(((data.sixMonthAverage - data.totalAmount) / data.sixMonthAverage) * 100)}
                    </strong>{' '}
                    di bawah rata-rata
                  </>
                )
              ) : (
                'Belum ada riwayat 6 bulan'
              )}
            </p>
          </div>
        </m.div>
      </div>

      {/* GRAFIK 1: TREN 6 BULAN TERAKHIR (ANIMATED EDITORIAL LINE CHART) */}
      <m.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, delay: 0.16, ease: LUXURY_EASE }}
        className="bg-surface border border-line rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(20,20,19,0.04)] space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-ink flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-700 dark:text-emerald-400" /> Tren Pengeluaran 6 Bulan Terakhir
            </h3>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
              <span>Ketuk atau arahkan kursor pada titik bulan untuk inspeksi detail.</span>
              {data.sixMonthAverage > 0 && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                  <span className="w-4 h-0 border-t-2 border-dashed border-amber-600/80 dark:border-amber-400/80 inline-block" />
                  Rata-rata: {formatCompactRp(data.sixMonthAverage)}
                </span>
              )}
            </div>
          </div>

          {/* ANIMATED FOCUS READOUT */}
          {focusedMonth && (
            <div className="bg-subtle border border-line rounded-xl px-3.5 py-2 min-w-[220px] self-start sm:self-auto overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                <m.div
                  key={focusedMonth.monthKey}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: LUXURY_EASE }}
                  className="flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-[11px] font-semibold text-muted">{focusedMonth.fullLabel}</p>
                    <p className="text-sm font-bold text-ink tabular-nums">
                      {formatRp(focusedMonth.total)}{' '}
                      <span className="text-xs font-medium text-muted">({focusedMonth.count} bon)</span>
                    </p>
                  </div>
                  {focusedMonth.momPercent !== null && (
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold border tabular-nums shrink-0 ${
                        focusedMonth.momPercent > 0
                          ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70'
                          : focusedMonth.momPercent < 0
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                            : 'bg-muted-surface text-muted border-line'
                      }`}
                    >
                      {focusedMonth.momPercent > 0 ? '+' : ''}
                      {formatPercent(focusedMonth.momPercent)}
                    </span>
                  )}
                </m.div>
              </AnimatePresence>
            </div>
          )}
        </div>

        {/* RESPONSIVE INTERACTIVE SVG LINE CHART */}
        <div className="w-full overflow-x-auto no-scrollbar">
          <div className="min-w-[520px] w-full">
            <svg
              key={chartAnimKey}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-auto overflow-visible select-none"
              role="img"
              aria-label="Grafik garis tren pengeluaran 6 bulan terakhir"
            >
              {/* Horizontal dashed gridlines + Y-axis labels */}
              {yGridTicks.map((tick, i) => (
                <g key={i}>
                  <line
                    x1={padLeft}
                    x2={svgWidth - padRight}
                    y1={tick.y}
                    y2={tick.y}
                    stroke="currentColor"
                    className="text-line"
                    strokeWidth="1"
                    strokeDasharray={i === 0 ? undefined : '4 4'}
                  />
                  <text
                    x={padLeft - 10}
                    y={tick.y + 4}
                    textAnchor="end"
                    fill="currentColor"
                    className="text-muted text-[11px] font-medium tabular-nums"
                  >
                    {tick.value === 0 ? '0' : formatCompactRp(tick.value).replace('Rp ', '')}
                  </text>
                </g>
              ))}

              {/* 6-month average reference line (cleanly non-overlapping; legend sits neatly in card header) */}
              {avgLineY !== null && (
                <m.line
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.45, delay: 0.35, ease: LUXURY_EASE }}
                  x1={padLeft}
                  x2={svgWidth - padRight}
                  y1={avgLineY}
                  y2={avgLineY}
                  stroke="currentColor"
                  className="text-amber-600/50 dark:text-amber-400/45"
                  strokeWidth="1.25"
                  strokeDasharray="6 4"
                />
              )}

              {/* Subtle flat translucent area under curve */}
              {areaPath && (
                <m.path
                  d={areaPath}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.55, delay: 0.18, ease: LUXURY_EASE }}
                  fill="currentColor"
                  className="text-emerald-600/[0.08] dark:text-emerald-400/[0.11]"
                />
              )}

              {/* Smoothly gliding vertical crosshair guide */}
              {focusedPoint && (
                <m.line
                  animate={{ x1: focusedPoint.x, x2: focusedPoint.x }}
                  transition={LUXURY_SPRING}
                  y1={padTop - 4}
                  y2={padTop + plotHeight}
                  stroke="currentColor"
                  className="text-ink/25"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              )}

              {/* Self-drawing smooth trend curve */}
              {linePath && (
                <m.path
                  d={linePath}
                  initial={{ pathLength: 0, opacity: 0.3 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.78, ease: LUXURY_EASE }}
                  fill="none"
                  stroke="currentColor"
                  className="text-emerald-600 dark:text-emerald-400"
                  strokeWidth="2.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Smoothly gliding focus halo ring */}
              {focusedPoint && (
                <m.circle
                  animate={{ cx: focusedPoint.x, cy: focusedPoint.y }}
                  transition={LUXURY_SPRING}
                  r={12}
                  fill="currentColor"
                  className={
                    focusedPoint.isSelected
                      ? 'text-ink/15'
                      : 'text-emerald-600/20 dark:text-emerald-400/20'
                  }
                />
              )}

              {/* Smoothly gliding X-axis active indicator pill */}
              {focusedPoint && (
                <m.rect
                  animate={{ x: focusedPoint.x - 11 }}
                  transition={LUXURY_SPRING}
                  y={padTop + plotHeight + 30}
                  width={22}
                  height={3}
                  rx={1.5}
                  fill="currentColor"
                  className="text-ink"
                />
              )}

              {/* Interactive points, labels & wide invisible hit columns */}
              {linePoints.map((pt, i) => {
                const isFocused = pt.idx === activeMonthIdx;
                const colWidth = plotWidth / Math.max(linePoints.length - 1, 1);
                return (
                  <g
                    key={pt.monthKey}
                    onMouseEnter={() => setActiveMonthIdx(pt.idx)}
                    onClick={() => setActiveMonthIdx(pt.idx)}
                    className="cursor-pointer"
                  >
                    {/* Wide transparent hit area for effortless tap/hover */}
                    <rect
                      x={pt.x - colWidth / 2}
                      y={padTop - 20}
                      width={colWidth}
                      height={plotHeight + padBottom + 20}
                      fill="transparent"
                    />

                    {/* Node dot with staggered entrance + smooth hover scale */}
                    <m.circle
                      cx={pt.x}
                      cy={pt.y}
                      initial={{ scale: 0, opacity: 0 }}
                      animate={{
                        scale: isFocused ? 1.25 : 1,
                        opacity: 1,
                      }}
                      transition={{
                        scale: LUXURY_SPRING,
                        opacity: { duration: 0.25, delay: 0.22 + i * 0.055, ease: LUXURY_EASE },
                      }}
                      style={{ transformOrigin: `${pt.x}px ${pt.y}px` }}
                      r={pt.isSelected ? 5.5 : 4.5}
                      fill="currentColor"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      className={
                        pt.isSelected
                          ? 'text-ink stroke-surface'
                          : isFocused
                            ? 'text-emerald-600 dark:text-emerald-400 stroke-surface'
                            : 'text-surface stroke-emerald-600 dark:stroke-emerald-400'
                      }
                    />

                    {/* Value label above each point */}
                    <m.text
                      x={pt.x}
                      y={Math.max(16, pt.y - 15)}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, delay: 0.28 + i * 0.055, ease: LUXURY_EASE }}
                      textAnchor="middle"
                      fill="currentColor"
                      className={`text-[11px] tabular-nums transition-colors ${
                        isFocused || pt.isSelected
                          ? 'text-ink font-bold'
                          : 'text-muted font-semibold'
                      }`}
                    >
                      {pt.total > 0 ? formatCompactRp(pt.total).replace('Rp ', '') : '0'}
                    </m.text>

                    {/* X-axis month label */}
                    <text
                      x={pt.x}
                      y={padTop + plotHeight + 23}
                      textAnchor="middle"
                      fill="currentColor"
                      className={`text-[11px] transition-colors ${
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
        </div>
      </m.div>

      {/* GRID 2 KOLOM: KATEGORI (DONUT + PERSENTASE) & TOP 5 TEKNISI */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* GRAFIK 2: PENGELUARAN PER KATEGORI */}
        <m.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.22, ease: LUXURY_EASE }}
          className="bg-surface border border-line rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-col gap-5"
        >
          <div className="border-b border-line pb-4">
            <h3 className="text-base font-bold text-ink flex items-center gap-2">
              <PieChart className="w-4 h-4 text-body" /> Pengeluaran per Kategori
            </h3>
            <p className="text-xs text-muted mt-0.5">
              Distribusi biaya periode <strong className="text-body">{data.selectedMonthLabel}</strong> ({data.selectedBranchLabel}).
            </p>
          </div>

          {data.categories.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold text-ink">Belum ada data kategori</p>
              <p className="text-xs text-muted mt-1">
                Tidak ada pengeluaran yang tercatat pada periode ini.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* SVG DONUT RING */}
              <div className="flex flex-col sm:flex-row items-center gap-5">
                <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
                  <svg
                    key={`donut-${chartAnimKey}`}
                    viewBox="0 0 144 144"
                    className="w-40 h-40 -rotate-90"
                    role="img"
                    aria-label="Diagram donat pengeluaran per kategori"
                  >
                    <circle
                      cx="72"
                      cy="72"
                      r={radius}
                      fill="none"
                      stroke="currentColor"
                      className="text-muted-surface"
                      strokeWidth="18"
                    />
                    {donutSegments.map((seg, idx) => {
                      const isDimmed = activeCategoryId !== null && activeCategoryId !== seg.id;
                      const isHighlighted = activeCategoryId === seg.id;
                      return (
                        <m.circle
                          key={seg.id}
                          cx="72"
                          cy="72"
                          r={radius}
                          fill="none"
                          stroke={seg.color}
                          initial={{ strokeDashoffset: circumference, opacity: 0.2 }}
                          animate={{
                            strokeDashoffset: seg.dashOffset,
                            strokeWidth: isHighlighted ? 21 : 18,
                            opacity: isDimmed ? 0.28 : 1,
                          }}
                          transition={{
                            strokeDashoffset: {
                              duration: 0.65,
                              delay: 0.08 + idx * 0.05,
                              ease: LUXURY_EASE,
                            },
                            strokeWidth: LUXURY_SPRING,
                            opacity: { duration: 0.18, ease: LUXURY_EASE },
                          }}
                          strokeDasharray={seg.dashArray}
                          strokeLinecap="butt"
                          onMouseEnter={() => setActiveCategoryId(seg.id)}
                          onMouseLeave={() => setActiveCategoryId(null)}
                          onClick={() =>
                            setActiveCategoryId((prev) => (prev === seg.id ? null : seg.id))
                          }
                          className="cursor-pointer"
                        />
                      );
                    })}
                  </svg>

                  {/* Animated Donut Center Readout */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
                    <AnimatePresence mode="wait" initial={false}>
                      <m.div
                        key={focusedCategory ? focusedCategory.id : 'total'}
                        initial={{ opacity: 0, scale: 0.92 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.92 }}
                        transition={{ duration: 0.15, ease: LUXURY_EASE }}
                        className="flex flex-col items-center"
                      >
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted truncate max-w-[96px]">
                          {focusedCategory ? focusedCategory.name : 'Total'}
                        </span>
                        <span className="text-sm font-bold text-ink tabular-nums mt-0.5">
                          {focusedCategory
                            ? formatPercent(focusedCategory.percent)
                            : formatCompactRp(data.totalAmount)}
                        </span>
                        {focusedCategory && (
                          <span className="text-[10px] font-medium text-muted tabular-nums">
                            {formatCompactRp(focusedCategory.total)}
                          </span>
                        )}
                      </m.div>
                    </AnimatePresence>
                  </div>
                </div>

                {/* QUICK LEGEND */}
                <div className="flex-1 w-full space-y-2">
                  {donutSegments.slice(0, 4).map((seg) => (
                    <button
                      key={seg.id}
                      type="button"
                      onMouseEnter={() => setActiveCategoryId(seg.id)}
                      onMouseLeave={() => setActiveCategoryId(null)}
                      onClick={() =>
                        setActiveCategoryId((prev) => (prev === seg.id ? null : seg.id))
                      }
                      className={`no-tactile w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border transition-colors ${
                        activeCategoryId === seg.id
                          ? 'bg-muted-surface border-line-strong'
                          : 'bg-subtle/60 border-transparent hover:bg-subtle'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span className="text-xs font-semibold text-ink truncate">{seg.name}</span>
                      </span>
                      <span className="text-xs font-bold text-ink tabular-nums shrink-0">
                        {formatPercent(seg.percent)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* DETAILED PROGRESS BREAKDOWN */}
              <div className="space-y-2.5 pt-2 border-t border-line">
                {donutSegments.map((seg, idx) => (
                  <div
                    key={seg.id}
                    onMouseEnter={() => setActiveCategoryId(seg.id)}
                    onMouseLeave={() => setActiveCategoryId(null)}
                    className={`rounded-lg p-2 -mx-2 transition-colors ${
                      activeCategoryId === seg.id ? 'bg-subtle' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span className="font-bold text-ink truncate">{seg.name}</span>
                        <span className="text-[11px] text-muted tabular-nums shrink-0">
                          ({seg.count} bon)
                        </span>
                      </span>
                      <span className="font-bold text-ink tabular-nums shrink-0">
                        {formatRp(seg.total)}{' '}
                        <span className="text-muted font-semibold">· {formatPercent(seg.percent)}</span>
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-muted-surface overflow-hidden">
                      <m.div
                        key={`catbar-${chartAnimKey}-${seg.id}`}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: 0.55,
                          delay: 0.14 + idx * 0.045,
                          ease: LUXURY_EASE,
                        }}
                        style={{
                          width: `${Math.max(seg.percent, 1.5)}%`,
                          backgroundColor: seg.color,
                          transformOrigin: 'left',
                        }}
                        className="h-full rounded-full"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </m.div>

        {/* GRAFIK 3: TOP 5 TEKNISI PERIODE INI */}
        <m.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.28, ease: LUXURY_EASE }}
          className="bg-surface border border-line rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-col justify-between gap-5"
        >
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2 border-b border-line pb-4">
              <div>
                <h3 className="text-base font-bold text-ink flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-600 dark:text-amber-400" /> Top 5 Teknisi
                </h3>
                <p className="text-xs text-muted mt-0.5">
                  Total klaim terbesar pada <strong className="text-body">{data.selectedMonthLabel}</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTechSearch('');
                  setAllTechModalOpen(true);
                }}
                disabled={data.allTechnicians.length === 0}
                className="btn-tactile px-2.5 py-1.5 rounded-lg bg-subtle hover:bg-muted-surface border border-line text-xs font-semibold text-ink inline-flex items-center gap-1 transition-colors shrink-0 disabled:opacity-40"
              >
                <span>Lihat Detail ({data.allTechnicians.length})</span>
                <ChevronRight className="w-3.5 h-3.5 text-muted" />
              </button>
            </div>

            {data.topTechnicians.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-semibold text-ink">Belum ada klaim teknisi</p>
                <p className="text-xs text-muted mt-1">
                  Peringkat akan muncul otomatis setelah ada bon yang disetujui pada periode ini.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {data.topTechnicians.map((tech, idx) => {
                  const barWidth = Math.max((tech.total / maxTechTotal) * 100, 4);
                  const isFirst = idx === 0;
                  return (
                    <m.button
                      key={tech.id}
                      type="button"
                      onClick={() => openTechnicianClaims(tech, false)}
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: 0.22 + idx * 0.05,
                        ease: LUXURY_EASE,
                      }}
                      className="card-luxury w-full text-left bg-subtle border border-line hover:border-line-strong rounded-xl p-3.5 space-y-2.5 group"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold tabular-nums shrink-0 border ${
                              isFirst
                                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
                                : 'bg-surface text-body border-line'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-ink truncate">{tech.name}</p>
                            <p className="text-[11px] text-muted truncate tabular-nums">
                              {tech.position || 'Teknisi Lapangan'}
                              {tech.nik ? ` · NIK ${tech.nik}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold text-ink tabular-nums">
                            {formatRp(tech.total)}
                          </p>
                          <p className="text-[11px] text-muted tabular-nums">
                            {tech.count} bon · {formatPercent(tech.percent)}
                          </p>
                        </div>
                      </div>

                      <div className="w-full h-1.5 rounded-full bg-muted-surface overflow-hidden">
                        <m.div
                          key={`techbar-${chartAnimKey}-${tech.id}`}
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{
                            duration: 0.55,
                            delay: 0.24 + idx * 0.055,
                            ease: LUXURY_EASE,
                          }}
                          style={{ width: `${barWidth}%`, transformOrigin: 'left' }}
                          className={`h-full rounded-full ${
                            isFirst ? 'bg-amber-600 dark:bg-amber-400' : 'bg-[#141413] dark:bg-[#F3F3EE]'
                          }`}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-muted tabular-nums">
                        <span>
                          Rata-rata: <strong className="text-body">{formatRp(tech.avgAmount)}</strong>
                        </span>
                        <span className="inline-flex items-center gap-0.5 font-semibold text-ink/80 group-hover:text-ink transition-colors">
                          Rincian klaim <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </div>
                    </m.button>
                  );
                })}
              </div>
            )}
          </div>
        </m.div>
      </div>

      {/* GRAFIK 4: PERBANDINGAN ANTAR BRANCH (MUNCUL OTOMATIS SAAT MULTI-BRANCH AKTIF) */}
      {data.multiBranchEnabled && data.branchComparison.length > 0 && (
        <m.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.32, ease: LUXURY_EASE }}
          className="bg-surface border border-line rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(20,20,19,0.04)] space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-4">
            <div>
              <h3 className="text-base font-bold text-ink flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" /> Perbandingan Antar Branch
              </h3>
              <p className="text-xs text-muted mt-0.5">
                Proporsi pengeluaran seluruh branch pada <strong className="text-body">{data.selectedMonthLabel}</strong>. Ketuk kartu branch untuk menyaring analitik di atas.
              </p>
            </div>
            <span className="text-xs font-bold text-ink tabular-nums bg-subtle border border-line px-3 py-1.5 rounded-lg self-start sm:self-auto">
              Total Gabungan: {formatRp(data.totalAllBranchesAmount)}
            </span>
          </div>

          {/* PROPORTIONAL SPLIT BAR */}
          {data.totalAllBranchesAmount > 0 && (
            <div className="space-y-2">
              <div className="w-full h-3.5 rounded-full bg-muted-surface overflow-hidden flex gap-0.5 p-0.5 border border-line">
                {data.branchComparison.map((branch, idx) => {
                  if (branch.total <= 0) return null;
                  return (
                    <m.div
                      key={`split-${chartAnimKey}-${branch.param}`}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{
                        duration: 0.55,
                        delay: 0.16 + idx * 0.06,
                        ease: LUXURY_EASE,
                      }}
                      title={`${branch.name}: ${formatRp(branch.total)} (${formatPercent(branch.percent)})`}
                      style={{
                        width: `${Math.max(branch.percent, 2)}%`,
                        backgroundColor: CHART_COLORS[idx % CHART_COLORS.length],
                        transformOrigin: 'left',
                      }}
                      className="h-full first:rounded-l-full last:rounded-r-full"
                    />
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                {data.branchComparison.map((branch, idx) => (
                  <span key={branch.param} className="inline-flex items-center gap-1.5 text-body font-medium tabular-nums">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                    />
                    <strong className="text-ink">{branch.name}</strong> {formatPercent(branch.percent)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* BRANCH COMPARISON CARDS */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.branchComparison.map((branch, idx) => {
              const isSelected = data.selectedBranchParam === branch.param;
              const color = CHART_COLORS[idx % CHART_COLORS.length];
              return (
                <m.button
                  key={branch.param}
                  type="button"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.28,
                    delay: 0.2 + idx * 0.05,
                    ease: LUXURY_EASE,
                  }}
                  onClick={() => updateParam('branch', isSelected ? 'ALL' : branch.param)}
                  className={`card-luxury text-left rounded-xl p-4 border transition-colors space-y-3 ${
                    isSelected
                      ? 'bg-muted-surface border-ink ring-1 ring-ink/15'
                      : 'bg-subtle border-line hover:border-line-strong'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <span className="text-sm font-bold text-ink truncate">{branch.name}</span>
                    </div>
                    <span className="text-xs font-bold text-ink bg-surface border border-line px-2 py-0.5 rounded-md tabular-nums shrink-0">
                      {formatPercent(branch.percent)}
                    </span>
                  </div>

                  <div>
                    <p className="text-xl font-bold text-ink tabular-nums">
                      {formatRp(branch.total)}
                    </p>
                    <p className="text-[11px] text-muted mt-0.5 tabular-nums">
                      {branch.count} bon · rata-rata {formatRp(branch.avgAmount)}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-line text-[11px] tabular-nums">
                    <div>
                      <p className="text-muted">Sudah Cair</p>
                      <p className="font-bold text-emerald-700 dark:text-emerald-400">
                        {formatCompactRp(branch.paidTotal)}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted">Menunggu Cair</p>
                      <p className="font-bold text-blue-700 dark:text-blue-400">
                        {formatCompactRp(branch.approvedTotal)}
                      </p>
                    </div>
                  </div>
                </m.button>
              );
            })}
          </div>
        </m.div>
      )}

      {/* MODAL / OPSI A BOTTOM SHEET: DAFTAR LENGKAP SEMUA TEKNISI PERIODE INI */}
      {allTechModalOpen && (
        <ModalPortal onClose={() => setAllTechModalOpen(false)}>
          <div
            onClick={() => setAllTechModalOpen(false)}
            className="luxury-backdrop-in fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl w-full max-w-2xl shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden"
            >
              <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-line-strong" />
              </div>

              <div className="px-5 sm:px-6 pt-3 pb-4 sm:py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 flex items-center justify-center text-amber-700 dark:text-amber-400 shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-ink truncate">
                      Peringkat Klaim Teknisi ({data.allTechnicians.length})
                    </h3>
                    <p className="text-xs text-muted truncate">
                      {data.selectedMonthLabel} · {data.selectedBranchLabel} · Ketuk teknisi untuk melihat daftar bon
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAllTechModalOpen(false)}
                  aria-label="Tutup daftar teknisi"
                  className="w-9 h-9 rounded-xl bg-subtle border border-line flex items-center justify-center text-muted hover:text-ink shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search Bar */}
              <div className="px-5 sm:px-6 py-3 border-b border-line bg-subtle/60 shrink-0">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    type="text"
                    value={techSearch}
                    onChange={(e) => setTechSearch(e.target.value)}
                    placeholder="Cari nama teknisi, NIK, atau jabatan..."
                    className="w-full pl-10 pr-9 py-2 bg-surface border border-line-strong rounded-lg text-sm text-ink placeholder:text-faint outline-none focus:border-ink focus:ring-2 focus:ring-ink/10"
                  />
                  {techSearch && (
                    <button
                      type="button"
                      onClick={() => setTechSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable Ranked Technician List */}
              <div className="p-5 sm:p-6 overflow-y-auto space-y-2.5 flex-1">
                {filteredAllTechnicians.length === 0 ? (
                  <p className="text-sm text-muted text-center py-8">
                    Tidak ada teknisi yang cocok dengan pencarian.
                  </p>
                ) : (
                  filteredAllTechnicians.map((tech) => {
                    const rank = data.allTechnicians.findIndex((t) => t.id === tech.id) + 1;
                    return (
                      <button
                        key={tech.id}
                        type="button"
                        onClick={() => openTechnicianClaims(tech, true)}
                        className="card-luxury w-full text-left bg-subtle border border-line hover:border-line-strong rounded-xl p-3.5 flex items-center justify-between gap-3 group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold tabular-nums shrink-0 border ${
                              rank === 1
                                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
                                : 'bg-surface text-body border-line'
                            }`}
                          >
                            #{rank}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-ink truncate">{tech.name}</p>
                            <p className="text-[11px] text-muted truncate tabular-nums">
                              {tech.position || 'Teknisi Lapangan'}
                              {tech.nik ? ` · NIK ${tech.nik}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <div className="text-right">
                            <p className="text-sm font-bold text-ink tabular-nums">
                              {formatRp(tech.total)}
                            </p>
                            <p className="text-[11px] text-muted tabular-nums">
                              {tech.count} bon · {formatPercent(tech.percent)}
                            </p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-faint group-hover:text-ink group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div className="px-5 sm:px-6 pt-3 pb-safe-lg sm:py-3.5 border-t border-line bg-subtle flex items-center justify-between gap-3 shrink-0">
                <Link
                  href={reportHref}
                  onClick={() => triggerRouteProgress()}
                  className="btn-tactile px-3.5 py-2 rounded-lg bg-surface hover:bg-muted-surface border border-line-strong text-xs font-semibold text-ink inline-flex items-center gap-1.5"
                >
                  Buka di Laporan <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => setAllTechModalOpen(false)}
                  className="btn-tactile px-4 py-2 rounded-lg bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-xs font-semibold"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* MODAL / OPSI A BOTTOM SHEET: RINCIAN DAFTAR KLAIM PER TEKNISI */}
      {selectedTechSummary && (
        <ModalPortal onClose={closeTechnicianDetail}>
          <div
            onClick={closeTechnicianDetail}
            className="luxury-backdrop-in fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl w-full max-w-2xl shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden"
            >
              <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-line-strong" />
              </div>

              {/* Header */}
              <div className="px-5 sm:px-6 pt-3 pb-4 sm:py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-ink truncate">
                    {selectedTechSummary.name}
                  </h3>
                  <p className="text-xs text-muted mt-0.5 truncate tabular-nums">
                    {selectedTechSummary.position || 'Teknisi Lapangan'}
                    {selectedTechSummary.nik ? ` · NIK ${selectedTechSummary.nik}` : ''} ·{' '}
                    {data.selectedMonthLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeTechnicianDetail}
                  aria-label="Tutup rincian klaim teknisi"
                  className="w-9 h-9 rounded-xl bg-subtle border border-line flex items-center justify-center text-muted hover:text-ink shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Summary Strip */}
              <div className="px-5 sm:px-6 py-3 bg-subtle border-b border-line grid grid-cols-3 gap-2.5 shrink-0">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Total Klaim
                  </p>
                  <p className="text-sm sm:text-base font-bold text-ink tabular-nums mt-0.5">
                    {formatRp(techDetailData?.totalAmount ?? selectedTechSummary.total)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Jumlah Bon
                  </p>
                  <p className="text-sm sm:text-base font-bold text-ink tabular-nums mt-0.5">
                    {techDetailData?.totalCount ?? selectedTechSummary.count} Bon
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Porsi Periode
                  </p>
                  <p className="text-sm sm:text-base font-bold text-ink tabular-nums mt-0.5">
                    {formatPercent(selectedTechSummary.percent)}
                  </p>
                </div>
              </div>

              {/* Body */}
              <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1">
                {techDetailLoading ? (
                  <div className="space-y-3">
                    <div className="flex gap-2">
                      <div className="luxury-skeleton h-7 w-28 rounded-lg" />
                      <div className="luxury-skeleton h-7 w-24 rounded-lg" />
                    </div>
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="luxury-skeleton h-20 w-full rounded-xl" />
                    ))}
                  </div>
                ) : !techDetailData?.success || !techDetailData.claims ? (
                  <p className="text-sm text-rose-700 dark:text-rose-400 text-center py-8">
                    {techDetailData?.message || 'Gagal memuat daftar klaim teknisi.'}
                  </p>
                ) : techDetailData.claims.length === 0 ? (
                  <p className="text-sm text-muted text-center py-8">
                    Tidak ada klaim pada periode ini.
                  </p>
                ) : (
                  <>
                    {/* Mini Category Pills for This Technician */}
                    {techDetailData.categorySummary && techDetailData.categorySummary.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {techDetailData.categorySummary.map((c) => (
                          <span
                            key={c.name}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-subtle border border-line text-[11px] font-semibold text-ink tabular-nums"
                          >
                            <Tag className="w-3 h-3 text-muted" />
                            <span>{c.name}</span>
                            <span className="text-muted">
                              {formatCompactRp(c.total)} ({c.count})
                            </span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Claim Rows */}
                    <div className="space-y-2.5">
                      {techDetailData.claims.map((claim) => {
                        const badge = CLAIM_STATUS_BADGE[claim.status] ?? {
                          label: claim.status,
                          className: 'bg-muted-surface text-body border-line',
                        };
                        return (
                          <div
                            key={claim.id}
                            className="bg-subtle border border-line rounded-xl p-3.5 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.className}`}
                                  >
                                    {badge.label}
                                  </span>
                                  <span className="text-xs font-bold text-ink">
                                    {claim.categoryName}
                                  </span>
                                  {claim.branchName && (
                                    <span className="text-[11px] text-muted">
                                      · {claim.branchName}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2.5 text-[11px] text-muted tabular-nums flex-wrap">
                                  <span className="inline-flex items-center gap-1">
                                    <Calendar className="w-3 h-3" />
                                    Tgl Bon: {formatShortDateWIB(claim.expenseDate)}
                                  </span>
                                  {claim.vehiclePlate && (
                                    <span className="inline-flex items-center gap-1">
                                      <Car className="w-3 h-3" />
                                      {claim.vehiclePlate}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="text-sm font-bold text-ink tabular-nums shrink-0">
                                {formatRp(claim.amount)}
                              </p>
                            </div>
                            {claim.description && (
                              <p className="text-xs text-body leading-relaxed pt-1.5 border-t border-line/70">
                                {claim.description}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              {/* Footer (Thumb-Zone Ergonomic Back/Close) */}
              <div className="px-5 sm:px-6 pt-3 pb-safe-lg sm:py-3.5 border-t border-line bg-subtle flex items-center justify-between gap-3 shrink-0">
                <Link
                  href={reportHref}
                  onClick={() => triggerRouteProgress()}
                  className="btn-tactile px-3.5 py-2 rounded-lg bg-surface hover:bg-muted-surface border border-line-strong text-xs font-semibold text-ink inline-flex items-center gap-1.5"
                >
                  Buka di Laporan <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={closeTechnicianDetail}
                  className="btn-tactile px-4 py-2 rounded-lg bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {openedDetailFromAllList ? (
                    <>
                      <ArrowLeft className="w-3.5 h-3.5" /> Daftar Teknisi
                    </>
                  ) : (
                    'Tutup'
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
