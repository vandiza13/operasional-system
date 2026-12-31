import prisma from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import ReportFilter from './ReportFilter';
import ExportButton from './ExportButton';
import BranchSwitcher, { type BranchSwitcherOption } from '@/app/components/BranchSwitcher';
import { Suspense } from 'react';
import { FileText, Car, Inbox, ArrowRight } from 'lucide-react';
import {
  getSystemBranchConfig,
  resolveBranchContext,
  LEGACY_BRANCH_PARAM,
  LEGACY_BRANCH_LABEL,
} from '@/lib/branch';

export const dynamic = 'force-dynamic';

export default async function ReportPage(props: {
  searchParams: Promise<{ startDate?: string; endDate?: string; status?: string; branch?: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session || !session.userId) redirect('/login');

  if (session.userRole !== 'SUPER_ADMIN' && session.userRole !== 'ADMIN') {
    redirect('/');
  }

  const resolvedParams = await props.searchParams;
  const startDateStr = resolvedParams?.startDate?.trim();
  const endDateStr = resolvedParams?.endDate?.trim();
  const rawStatus = (resolvedParams?.status || 'APPROVED').trim().toUpperCase();
  const ALLOWED_REPORT_STATUSES = new Set(['ALL', 'PENDING', 'APPROVED', 'PAID', 'REJECTED']);
  const statusParam = ALLOWED_REPORT_STATUSES.has(rawStatus) ? rawStatus : 'APPROVED';
  const rawBranch = resolvedParams?.branch;

  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  let startDate: Date | null = null;
  let endDate: Date | null = null;

  if (startDateStr && endDateStr && ISO_DATE_RE.test(startDateStr) && ISO_DATE_RE.test(endDateStr)) {
    const parsedStart = new Date(`${startDateStr}T00:00:00+07:00`);
    const parsedEnd = new Date(`${endDateStr}T23:59:59+07:00`);
    if (!Number.isNaN(parsedStart.getTime()) && !Number.isNaN(parsedEnd.getTime()) && parsedStart <= parsedEnd) {
      startDate = parsedStart;
      endDate = parsedEnd;
    }
  }

  if (!startDate || !endDate) {
    const today = new Date();
    const day = today.getDay();
    const diffToLastFriday = day >= 5 ? day - 5 : day + 2;

    const lastFriday = new Date(today);
    lastFriday.setDate(today.getDate() - diffToLastFriday);

    const nextThursday = new Date(lastFriday);
    nextThursday.setDate(lastFriday.getDate() + 6);

    const sdStr = `${lastFriday.getFullYear()}-${String(lastFriday.getMonth() + 1).padStart(2, '0')}-${String(lastFriday.getDate()).padStart(2, '0')}`;
    const edStr = `${nextThursday.getFullYear()}-${String(nextThursday.getMonth() + 1).padStart(2, '0')}-${String(nextThursday.getDate()).padStart(2, '0')}`;
    const branchSuffix = rawBranch ? `&branch=${encodeURIComponent(rawBranch)}` : '';

    redirect(`/admin/report?startDate=${sdStr}&endDate=${edStr}&status=${statusParam}${branchSuffix}`);
  }

  const branchConfig = await getSystemBranchConfig();
  const branchCtx = resolveBranchContext(branchConfig, rawBranch);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const whereClause: any = {
    expenseDate: {
      gte: startDate,
      lte: endDate,
    },
    ...(branchConfig.multiBranchEnabled ? { branchId: branchCtx.branchId } : {}),
  };

  if (statusParam !== 'ALL') {
    whereClause.status = statusParam;
  }

  const [expenses, legacyCount] = await Promise.all([
    prisma.expense.findMany({
      where: whereClause,
      include: {
        user: { select: { name: true, nik: true, phone: true } },
        category: { select: { name: true } },
      },
      orderBy: [{ expenseDate: 'asc' }, { createdAt: 'asc' }],
    }),
    branchConfig.multiBranchEnabled
      ? prisma.expense.count({ where: { branchId: null } })
      : Promise.resolve(0),
  ]);

  const branchOptions: BranchSwitcherOption[] = branchConfig.multiBranchEnabled
    ? [
        ...branchConfig.branches.map((b) => ({
          param: b.id,
          label: b.name,
          isInactive: !b.isActive,
        })),
        ...(legacyCount > 0 || branchCtx.isLegacy
          ? [{ param: LEGACY_BRANCH_PARAM, label: LEGACY_BRANCH_LABEL, isLegacy: true }]
          : []),
      ]
    : [];

  const totalAmount = expenses.reduce((sum, exp) => sum + Number(exp.amount), 0);
  const formatRupiah = (angka: number) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(angka);
  const formatDate = (date: Date) =>
    date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
  const formatDateTimeWIB = (date: Date) => {
    const datePart = date.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });
    const timePart = date.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    });
    return `${datePart}, ${timePart} WIB`;
  };

  return (
    <div className="space-y-6">

      {/* HEADER PAGE DENGAN FILTER */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight">Cetak Laporan</h2>
          <p className="text-sm text-body mt-1">
            Filter dan ekspor data pengeluaran berdasarkan siklus tanggal dan status
            {branchConfig.multiBranchEnabled ? (
              <>
                {' '}— Branch <strong className="text-ink">{branchCtx.branchName}</strong>.
              </>
            ) : (
              '.'
            )}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <ReportFilter />
          <ExportButton
            startDate={startDateStr || ''}
            endDate={endDateStr || ''}
            status={statusParam}
            branchParam={branchCtx.branchParam}
          />
        </div>
      </div>

      {/* SWITCHER BRANCH (HANYA TAMPIL SAAT MULTI-BRANCH AKTIF — LAPORAN TERISOLASI PER BRANCH) */}
      {branchConfig.multiBranchEnabled && (
        <Suspense fallback={null}>
          <BranchSwitcher
            options={branchOptions}
            selectedParam={branchCtx.branchParam}
            helperText="Laporan keuangan & file Excel dipisah penuh per branch"
          />
        </Suspense>
      )}

      {/* SUMMARY CARD */}
      <div className="bg-surface border border-line p-6 rounded-xl shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-col sm:flex-row justify-between sm:items-center gap-4">
        <div>
          <p className="text-xs text-muted font-semibold uppercase tracking-wider mb-1">
            Total Nilai ({statusParam}){branchConfig.multiBranchEnabled ? ` · ${branchCtx.shortBranchName}` : ''}
          </p>
          <p className="text-3xl font-bold text-ink tracking-tight tabular-nums">
            {formatRupiah(totalAmount)}
          </p>
          <p className="text-xs text-muted mt-1 tabular-nums">
            Dari {expenses.length} transaksi di rentang tanggal ini.
          </p>
        </div>
        <div className="sm:text-right bg-subtle px-4 py-3 rounded-lg border border-line">
          <p className="text-[11px] text-muted font-semibold uppercase tracking-wider mb-0.5">Periode</p>
          <p className="text-sm font-bold text-ink tabular-nums">
            {startDateStr ? formatDate(startDate as Date) : ''} - {endDateStr ? formatDate(endDate as Date) : ''}
          </p>
        </div>
      </div>

      {/* DATA PREVIEW TABLE (DESKTOP) + CARD LIST (MOBILE) */}
      <div className="bg-surface rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-line flex justify-between items-center bg-subtle">
          <h3 className="font-semibold text-sm text-ink flex items-center gap-2">
            <FileText className="w-4 h-4 text-body" /> Preview Data
          </h3>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-surface text-body border border-line tabular-nums">
            {expenses.length} Baris
          </span>
        </div>

        {/* MOBILE CARDS VIEW */}
        <div className="md:hidden divide-y divide-line">
          {expenses.length > 0 ? (
            expenses.map((expense) => (
              <div key={expense.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-ink text-sm truncate">{expense.user.name}</p>
                    <p className="text-xs text-muted tabular-nums">
                      Tgl Bon: {formatDate(expense.expenseDate)} / NIK: {expense.user.nik || '-'}
                    </p>
                    <p className="text-[11px] text-faint tabular-nums">
                      Diinput: {formatDateTimeWIB(expense.createdAt)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-ink tabular-nums">{formatRupiah(Number(expense.amount))}</p>
                    <span className={`inline-block mt-1 font-semibold text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                      expense.status === 'PAID' ? 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70' :
                      expense.status === 'APPROVED' ? 'text-blue-800 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800/70' :
                      expense.status === 'PENDING' ? 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70' :
                      'text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70'
                    }`}>
                      {expense.status}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded border border-line text-[10px] font-semibold bg-subtle text-ink">
                    {expense.category.name}
                  </span>
                  {expense.vehiclePlate && (
                    <span className="text-[10px] font-semibold text-body uppercase bg-muted-surface px-2 py-0.5 rounded border border-line inline-flex items-center gap-1 tabular-nums">
                      <Car className="w-3 h-3" /> {expense.vehiclePlate}
                    </span>
                  )}
                  {(expense.kmBefore !== null || expense.kmAfter !== null) && (
                    <span className="text-xs text-muted tabular-nums">
                      KM: {expense.kmBefore ?? '-'} - {expense.kmAfter ?? '-'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-body leading-relaxed break-words">{expense.description || '-'}</p>
              </div>
            ))
          ) : (
            <div className="px-5 py-12 text-center text-muted flex flex-col items-center justify-center gap-2">
              <Inbox className="w-8 h-8 text-faint" />
              <p className="text-sm font-medium mt-1">Tidak ada data di rentang waktu dan status ini.</p>
            </div>
          )}
        </div>

        {/* DESKTOP TABLE VIEW */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-subtle text-muted text-[11px] uppercase tracking-wider border-b border-line">
              <tr>
                <th className="px-5 py-3.5 font-semibold whitespace-nowrap">Tgl Bon &amp; Input</th>
                <th className="px-5 py-3.5 font-semibold">Teknisi</th>
                <th className="px-5 py-3.5 font-semibold">Deskripsi Pekerjaan</th>
                <th className="px-5 py-3.5 font-semibold">Kendaraan</th>
                <th className="px-5 py-3.5 font-semibold text-right">Status & Nominal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {expenses.length > 0 ? (
                expenses.map((expense) => (
                  <tr key={expense.id} className="hover:bg-subtle transition-colors">
                    <td className="px-5 py-4 whitespace-nowrap align-top tabular-nums">
                      <p className="font-semibold text-ink">{formatDate(expense.expenseDate)}</p>
                      <p className="text-[11px] text-muted mt-0.5">
                        Input: {formatDateTimeWIB(expense.createdAt)}
                      </p>
                    </td>

                    <td className="px-5 py-4 align-top">
                      <p className="font-semibold text-ink whitespace-nowrap">{expense.user.name}</p>
                      <div className="flex flex-col text-xs text-muted mt-0.5 tabular-nums">
                        <span>NIK: {expense.user.nik || '-'}</span>
                        <span>HP: {expense.user.phone || '-'}</span>
                      </div>
                    </td>

                    <td className="px-5 py-4 align-top max-w-[260px]">
                      <div className="flex flex-col items-start gap-1.5">
                        <span className="inline-flex items-center px-2 py-0.5 rounded border border-line text-[10px] font-semibold uppercase bg-muted-surface text-ink whitespace-nowrap">
                          {expense.category.name}
                        </span>
                        <p className="text-xs text-body leading-relaxed break-words">
                          {expense.description || '-'}
                        </p>
                      </div>
                    </td>

                    <td className="px-5 py-4 align-top whitespace-nowrap">
                      <div className="flex flex-col gap-1 tabular-nums">
                        {expense.vehiclePlate ? (
                          <span className="text-[11px] font-semibold text-ink uppercase bg-muted-surface px-2 py-0.5 rounded border border-line w-max inline-flex items-center gap-1">
                            <Car className="w-3 h-3 text-muted" /> {expense.vehiclePlate}
                          </span>
                        ) : (
                          <span className="text-xs text-faint">-</span>
                        )}
                        <span className="text-xs text-muted mt-0.5 inline-flex items-center gap-1">
                          KM: {expense.kmBefore ?? '-'} <ArrowRight className="w-3 h-3 text-faint" /> {expense.kmAfter ?? '-'}
                        </span>
                      </div>
                    </td>

                    <td className="px-5 py-4 text-right align-top whitespace-nowrap">
                      <div className="flex flex-col items-end gap-1.5">
                        <p className="text-sm font-bold text-ink tabular-nums">
                          {formatRupiah(Number(expense.amount))}
                        </p>

                        {expense.status === 'PAID' && (
                          <span className="text-emerald-800 dark:text-emerald-300 font-semibold text-[10px] uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800/70">
                            PAID
                          </span>
                        )}
                        {expense.status === 'APPROVED' && (
                          <span className="text-blue-800 dark:text-blue-300 font-semibold text-[10px] uppercase tracking-wider bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 rounded-md border border-blue-200 dark:border-blue-800/70">
                            APPROVED
                          </span>
                        )}
                        {expense.status === 'PENDING' && (
                          <span className="text-amber-800 dark:text-amber-300 font-semibold text-[10px] uppercase tracking-wider bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-800/70">
                            PENDING
                          </span>
                        )}
                        {expense.status === 'REJECTED' && (
                          <span className="text-rose-800 dark:text-rose-300 font-semibold text-[10px] uppercase tracking-wider bg-rose-50 dark:bg-rose-950/50 px-2 py-0.5 rounded-md border border-rose-200 dark:border-rose-800/70">
                            REJECTED
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-5 py-14 text-center text-muted">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Inbox className="w-8 h-8 text-faint" />
                      <p className="text-sm font-medium mt-1">Tidak ada data di rentang waktu dan status ini.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
