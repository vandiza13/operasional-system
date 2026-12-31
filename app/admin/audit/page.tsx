import prisma from '@/lib/prisma';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ScrollText, ShieldCheck, Activity, Wallet } from 'lucide-react';
import { getVerifiedSession } from '@/lib/session';
import { getTodayDateWIB } from '@/lib/date-wib';
import {
  getActionsByCategory,
  type AuditCategoryKey,
} from '@/lib/audit-catalog';
import AuditLogTable, { type AuditLogRow } from '@/app/components/AuditLogTable';
import Pagination from '@/app/components/Pagination';
import type { Prisma } from '@prisma/client';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;
const VALID_CATEGORIES = new Set<AuditCategoryKey>([
  'ALL',
  'FINANCE',
  'EXPENSE',
  'SECURITY',
  'SYSTEM',
]);

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string; page?: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session || !session.userId) redirect('/login');
  if (session.userRole !== 'SUPER_ADMIN') redirect('/admin');

  const resolvedParams = await searchParams;
  const rawCategory = (resolvedParams?.category || 'ALL').toUpperCase() as AuditCategoryKey;
  const selectedCategory: AuditCategoryKey = VALID_CATEGORIES.has(rawCategory)
    ? rawCategory
    : 'ALL';
  const queryText = (resolvedParams?.q || '').trim().slice(0, 100);
  const rawPage = Number(resolvedParams?.page);
  const requestedPage = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;

  // Bangun klausa filter
  const whereConditions: Prisma.AuditLogWhereInput[] = [];
  const categoryActions = getActionsByCategory(selectedCategory);
  if (categoryActions) {
    whereConditions.push({ action: { in: categoryActions } });
  }
  if (queryText) {
    whereConditions.push({
      OR: [
        { actorName: { contains: queryText } },
        { action: { contains: queryText } },
        { targetType: { contains: queryText } },
        { targetId: { contains: queryText } },
        { details: { contains: queryText } },
        { ip: { contains: queryText } },
      ],
    });
  }
  const whereClause: Prisma.AuditLogWhereInput =
    whereConditions.length > 0 ? { AND: whereConditions } : {};

  // Batas hari ini (00:00:00 WIB) untuk kartu metrik
  const todayStrWIB = getTodayDateWIB();
  const [y, m, d] = todayStrWIB.split('-').map((n) => parseInt(n, 10));
  const todayStartWIB = new Date(Date.UTC(y, m - 1, d, -7, 0, 0, 0));
  const financeActions = getActionsByCategory('FINANCE') ?? [];

  const [totalFiltered, totalAllLogs, todayLogsCount, financeLogsCount] = await Promise.all([
    prisma.auditLog.count({ where: whereClause }),
    prisma.auditLog.count(),
    prisma.auditLog.count({ where: { createdAt: { gte: todayStartWIB } } }),
    prisma.auditLog.count({ where: { action: { in: financeActions } } }),
  ]);

  const totalPages = Math.ceil(totalFiltered / PAGE_SIZE);
  const currentPage = totalPages > 0 ? Math.min(requestedPage, totalPages) : 1;
  const skip = (currentPage - 1) * PAGE_SIZE;

  const rawLogs =
    totalFiltered > 0
      ? await prisma.auditLog.findMany({
          where: whereClause,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: PAGE_SIZE,
          skip,
        })
      : [];

  // Fallback resolve nama aktor jika ada baris dengan actorName null
  const missingActorIds = Array.from(
    new Set(rawLogs.filter((l) => !l.actorName && l.actorId).map((l) => l.actorId))
  );
  const actorLookup = new Map<string, string>();
  if (missingActorIds.length > 0) {
    const users = await prisma.user.findMany({
      where: { id: { in: missingActorIds } },
      select: { id: true, name: true },
    });
    for (const u of users) actorLookup.set(u.id, u.name);
  }

  const serializedLogs: AuditLogRow[] = rawLogs.map((log) => ({
    id: log.id,
    actorId: log.actorId,
    actorRole: log.actorRole,
    actorName: log.actorName || actorLookup.get(log.actorId) || `User #${log.actorId.slice(-6)}`,
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId,
    ip: log.ip,
    details: log.details,
    createdAt: log.createdAt.toISOString(),
  }));

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <ScrollText className="w-6 h-6 text-rose-700 dark:text-rose-400" /> Log Audit Sistem
          </h2>
          <p className="text-sm text-body mt-1">
            Riwayat permanen seluruh aksi sensitif (Top-Up, pencairan dana, koreksi nominal, hapus bon, branch, dan keamanan akun).
          </p>
        </div>
        <div className="bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 px-3.5 py-2 rounded-lg text-xs font-semibold border border-rose-200 dark:border-rose-800/70 inline-flex items-center gap-2 self-start sm:self-auto">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          Khusus Super Admin · Read-Only
        </div>
      </div>

      {/* KPI SUMMARY CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card-metric bg-surface border border-line rounded-xl p-4 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Total Log Tercatat
            </p>
            <p className="text-2xl font-bold text-ink mt-1 tabular-nums">
              {totalAllLogs.toLocaleString('id-ID')}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-muted-surface border border-line flex items-center justify-center text-ink">
            <ScrollText className="w-5 h-5" />
          </div>
        </div>

        <div className="card-metric bg-surface border border-line rounded-xl p-4 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Aktivitas Hari Ini (WIB)
            </p>
            <p className="text-2xl font-bold text-ink mt-1 tabular-nums">
              {todayLogsCount.toLocaleString('id-ID')}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 flex items-center justify-center text-blue-700 dark:text-blue-400">
            <Activity className="w-5 h-5" />
          </div>
        </div>

        <div className="card-metric bg-surface border border-line rounded-xl p-4 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Aksi Keuangan &amp; Kas
            </p>
            <p className="text-2xl font-bold text-ink mt-1 tabular-nums">
              {financeLogsCount.toLocaleString('id-ID')}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
            <Wallet className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* TABEL & INSPEKTOR LOG AUDIT */}
      <AuditLogTable
        logs={serializedLogs}
        selectedCategory={selectedCategory}
        initialQuery={queryText}
        totalFiltered={totalFiltered}
      />

      {/* PAGINATION */}
      <Suspense fallback={null}>
        <Pagination totalPages={totalPages} />
      </Suspense>
    </div>
  );
}
