import prisma from '@/lib/prisma';
import Link from 'next/link';
import TopUpModal from './TopUpModal';
import MonthFilter from './MonthFilter';
import ExportButton from './ExportButton';
import { Suspense } from 'react';
import {
  Wallet,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Landmark,
  FileText,
  Banknote,
  Users,
  ArrowUpRight,
} from 'lucide-react';
import { getMonthRangeWIB } from '@/lib/date-wib';

// WAJIB: Agar Next.js selalu menarik data terbaru (tidak di-cache)
export const dynamic = 'force-dynamic';

export default async function AdminDashboard({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  // 1. TENTUKAN RENTANG TANGGAL (START & END DATE) BERDASARKAN FILTER WIB
  const resolvedParams = await searchParams;
  const { year, monthIndex, startDate, endDate } = getMonthRangeWIB(resolvedParams?.month);

  // Filter Prisma
  const dateFilter = {
    expenseDate: {
      gte: startDate,
      lte: endDate,
    },
  };

  // 2. QUERY METRIK (DIFILTER BERDASARKAN BULAN) & SALDO KAS + ANTREAN AKTUAL (ALL TIME)
  const [
    sumPending, sumApproved, sumPaid,
    countPending, countQueue, countTechs,
    lastLedger, sumApprovedAllTime
  ] = await Promise.all([
    prisma.expense.aggregate({ _sum: { amount: true }, where: { status: 'PENDING', ...dateFilter } }),
    prisma.expense.aggregate({ _sum: { amount: true }, where: { status: 'APPROVED', ...dateFilter } }),
    prisma.expense.aggregate({ _sum: { amount: true }, where: { status: 'PAID', ...dateFilter } }),
    prisma.expense.count({ where: { status: 'PENDING', ...dateFilter } }),
    prisma.expense.count({ where: { status: 'APPROVED', ...dateFilter } }),
    prisma.user.count({ where: { role: 'TECHNICIAN' } }),
    prisma.operationalLedger.findFirst({ orderBy: { createdAt: 'desc' } }),
    prisma.expense.aggregate({ _sum: { amount: true }, where: { status: 'APPROVED' } }),
  ]);

  const currentBalance = lastLedger ? Number(lastLedger.balance) : 0;
  const totalAllTimeApproved = Number(sumApprovedAllTime._sum.amount || 0);
  const formatRupiah = (angka: number) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(angka);

  const MONTHS_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const monthName = `${MONTHS_ID[monthIndex]} ${year}`;

  return (
    <div className="space-y-6">

      {/* HEADER PAGE DENGAN FILTER */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight">Ringkasan Sistem</h2>
          <p className="text-sm text-body mt-1">
            Data statistik laporan periode <span className="text-ink font-semibold">{monthName}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Suspense fallback={<div className="bg-surface px-4 py-2 rounded-lg border border-line text-sm text-muted">Memuat...</div>}>
            <MonthFilter />
          </Suspense>
          <Suspense fallback={<div className="bg-surface px-4 py-2 rounded-lg border border-line text-sm text-muted">Memuat...</div>}>
            <ExportButton />
          </Suspense>
          <TopUpModal />
        </div>
      </div>

      {/* KARTU SALDO OPERASIONAL - TIDAK TERPENGARUH FILTER BULAN */}
      <div className="bg-surface text-ink p-6 sm:p-8 rounded-xl border border-line-strong shadow-[0_1px_3px_rgba(20,20,19,0.05)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-semibold text-muted uppercase tracking-wider flex items-center gap-2 mb-2.5">
              <span className="w-7 h-7 rounded-md bg-muted-surface border border-line flex items-center justify-center text-ink">
                <Wallet className="w-4 h-4" />
              </span>
              Saldo Operasional Saat Ini
            </p>
            <p className="text-3xl sm:text-5xl font-bold text-ink tracking-tight tabular-nums">
              {formatRupiah(currentBalance)}
            </p>
          </div>

          <div
            className={`px-4 py-3.5 rounded-lg border lg:max-w-md ${
              currentBalance >= totalAllTimeApproved
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70'
                : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70'
            }`}
          >
            <p className="text-[11px] text-muted font-semibold uppercase tracking-wider mb-1">
              Kecukupan Kas (Total Antrean Cair)
            </p>
            {currentBalance >= totalAllTimeApproved ? (
              <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2 tabular-nums">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Aman untuk seluruh antrean ({formatRupiah(totalAllTimeApproved)})</span>
              </p>
            ) : (
              <p className="text-sm font-semibold text-rose-800 dark:text-rose-300 flex items-center gap-2 tabular-nums">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Kurang {formatRupiah(totalAllTimeApproved - currentBalance)} (Total antrean: {formatRupiah(totalAllTimeApproved)})
                </span>
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 3 KARTU RUPIAH UTAMA - DIFILTER BERDASARKAN BULAN */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

        {/* KARTU PENDING */}
        <div className="bg-surface p-5 rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted uppercase tracking-wider">Perlu Verifikasi</p>
            <span className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/70 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-ink mt-3 tracking-tight tabular-nums">
            {formatRupiah(Number(sumPending._sum.amount || 0))}
          </p>
          <p className="text-xs text-muted mt-1.5 tabular-nums">
            {countPending} laporan menunggu di bulan ini
          </p>
        </div>

        {/* KARTU ANTREAN (APPROVED) */}
        <div className="bg-surface p-5 rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted uppercase tracking-wider">Menunggu Cair</p>
            <span className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800/70 flex items-center justify-center">
              <Landmark className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-ink mt-3 tracking-tight tabular-nums">
            {formatRupiah(Number(sumApproved._sum.amount || 0))}
          </p>
          <p className="text-xs text-muted mt-1.5 tabular-nums">
            {countQueue} antrean belum ditransfer
          </p>
        </div>

        {/* KARTU CAIR (PAID) */}
        <div className="bg-surface p-5 rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted uppercase tracking-wider">Total Dicairkan</p>
            <span className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-ink mt-3 tracking-tight tabular-nums">
            {formatRupiah(Number(sumPaid._sum.amount || 0))}
          </p>
          <p className="text-xs text-muted mt-1.5">
            Pengeluaran selesai di bulan ini
          </p>
        </div>
      </div>

      {/* QUICK ACTION CARDS */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-muted uppercase tracking-wider">Aksi Cepat</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Link
            href="/admin/approval"
            className="bg-surface p-5 rounded-xl border border-line hover:border-line-strong hover:bg-subtle transition-colors group flex items-center justify-between gap-4 shadow-[0_1px_2px_rgba(20,20,19,0.04)]"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 rounded-lg flex items-center justify-center border border-amber-200 dark:border-amber-800/70 shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h4 className="font-semibold text-sm text-ink">Cek Bon Baru</h4>
                <p className="text-xs text-muted mt-0.5 truncate">Verifikasi seluruh laporan pending</p>
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 text-faint group-hover:text-ink shrink-0 transition-colors" />
          </Link>

          <Link
            href="/admin/queue"
            className="bg-surface p-5 rounded-xl border border-line hover:border-line-strong hover:bg-subtle transition-colors group flex items-center justify-between gap-4 shadow-[0_1px_2px_rgba(20,20,19,0.04)]"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 rounded-lg flex items-center justify-center border border-blue-200 dark:border-blue-800/70 shrink-0">
                <Banknote className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h4 className="font-semibold text-sm text-ink">Transfer Dana</h4>
                <p className="text-xs text-muted mt-0.5 truncate">Selesaikan antrean pencairan</p>
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 text-faint group-hover:text-ink shrink-0 transition-colors" />
          </Link>

          <Link
            href="/admin/technicians"
            className="bg-surface p-5 rounded-xl border border-line hover:border-line-strong hover:bg-subtle transition-colors group flex items-center justify-between gap-4 shadow-[0_1px_2px_rgba(20,20,19,0.04)]"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 bg-muted-surface text-ink rounded-lg flex items-center justify-center border border-line shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h4 className="font-semibold text-sm text-ink">Kelola Teknisi</h4>
                <p className="text-xs text-muted mt-0.5 truncate tabular-nums">{countTechs} staf lapangan aktif</p>
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 text-faint group-hover:text-ink shrink-0 transition-colors" />
          </Link>
        </div>
      </div>

    </div>
  );
}
