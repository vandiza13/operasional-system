import prisma from '@/lib/prisma';
import { redirect } from 'next/navigation';
import { getVerifiedSession } from '@/lib/session';
import { getCurrentBalance } from '@/app/actions/admin';
import QueueListClient from './QueueListClient';
import BranchSwitcher, { type BranchSwitcherOption } from '@/app/components/BranchSwitcher';
import { AnimatedCurrency } from '@/app/components/MotionPrimitives';
import { Suspense } from 'react';
import { Landmark } from 'lucide-react';
import {
  getSystemBranchConfig,
  resolveBranchContext,
  LEGACY_BRANCH_PARAM,
  LEGACY_BRANCH_LABEL,
} from '@/lib/branch';

export const dynamic = 'force-dynamic';

export default async function QueuePage({
  searchParams,
}: {
  searchParams: Promise<{ branch?: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session || !session.userId) redirect('/login');
  if (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN') redirect('/submit');

  const resolvedParams = await searchParams;
  const branchConfig = await getSystemBranchConfig();

  // Hitung jumlah bon APPROVED per branch untuk badge BranchSwitcher
  const approvedBranchCounts = new Map<string, number>();
  let legacyApprovedCount = 0;
  let preferredBranchParam: string | null = null;

  if (branchConfig.multiBranchEnabled) {
    const grouped = await prisma.expense.groupBy({
      by: ['branchId'],
      where: { status: 'APPROVED' },
      _count: { _all: true },
    });
    for (const g of grouped) {
      if (g.branchId === null) {
        legacyApprovedCount = g._count._all;
      } else {
        approvedBranchCounts.set(g.branchId, g._count._all);
      }
    }
    const firstWithQueue = branchConfig.branches.find((b) => (approvedBranchCounts.get(b.id) ?? 0) > 0);
    if (firstWithQueue) preferredBranchParam = firstWithQueue.id;
    else if (legacyApprovedCount > 0) preferredBranchParam = LEGACY_BRANCH_PARAM;
  }

  const branchCtx = resolveBranchContext(branchConfig, resolvedParams?.branch, {
    preferredBranchParam,
  });
  const branchWhere = branchConfig.multiBranchEnabled ? { branchId: branchCtx.branchId } : {};
  const balanceBranchId = branchConfig.multiBranchEnabled ? branchCtx.branchId : null;

  // 1. Ambil data bon & saldo kas terisolasi per branch secara paralel
  const [approvedQueue, currentBalance] = await Promise.all([
    prisma.expense.findMany({
      where: { status: 'APPROVED', ...branchWhere },
      orderBy: { approvedAt: 'asc' },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            nik: true,
            phone: true,
          },
        },
        attachments: true,
      },
    }),
    getCurrentBalance(balanceBranchId),
  ]);

  // 2. Konsolidasi Bon per Teknisi & SERIALISASI DATA
  // (Jika mode single-division dan masih ada bon lama dari branch berbeda, pisahkan key per teknisi+branch agar pencairan tak pernah mencampur kas!)
  const groupedPayouts = approvedQueue.reduce((acc, curr) => {
    const groupKey = `${curr.userId}::${curr.branchId ?? 'LEGACY'}`;
    if (!acc[groupKey]) {
      acc[groupKey] = {
        groupKey,
        technicianId: curr.userId,
        technicianName: curr.user?.name || 'Anonim',
        technicianNik: curr.user?.nik || '-',
        technicianPhone: curr.user?.phone || '-',
        totalAmount: 0,
        expenses: [],
      };
    }

    acc[groupKey].totalAmount += Number(curr.amount);

    acc[groupKey].expenses.push({
      ...curr,
      amount: Number(curr.amount),
    });
    return acc;
  }, {} as Record<string, { groupKey: string; technicianId: string; technicianName: string; technicianNik: string; technicianPhone: string; totalAmount: number; expenses: any[] }>);

  const payoutsArray = Object.values(groupedPayouts);

  const branchOptions: BranchSwitcherOption[] = branchConfig.multiBranchEnabled
    ? [
        ...branchConfig.branches.map((b) => ({
          param: b.id,
          label: b.name,
          count: approvedBranchCounts.get(b.id) ?? 0,
          isInactive: !b.isActive,
        })),
        ...(legacyApprovedCount > 0 || branchCtx.isLegacy
          ? [
              {
                param: LEGACY_BRANCH_PARAM,
                label: LEGACY_BRANCH_LABEL,
                count: legacyApprovedCount,
                isLegacy: true,
              },
            ]
          : []),
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* HEADER PAGE */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <Landmark className="w-6 h-6 text-blue-700 dark:text-blue-400" /> Antrean Pencairan Dana
          </h2>
          <p className="text-sm text-body mt-1">
            Pilih dan cairkan bon sesuai ketersediaan kas
            {branchConfig.multiBranchEnabled ? (
              <>
                {' '}— Branch <strong className="text-ink">{branchCtx.branchName}</strong>.
              </>
            ) : (
              '. Centang bon untuk menyesuaikan total transfer.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="bg-surface text-body px-3.5 py-2 rounded-lg text-sm font-medium border border-line flex items-center gap-2 tabular-nums">
            <span>Saldo Kas{branchConfig.multiBranchEnabled ? ` ${branchCtx.shortBranchName}` : ''}:</span>
            <AnimatedCurrency
              value={currentBalance}
              className={currentBalance > 0 ? 'text-emerald-700 dark:text-emerald-400 font-bold' : 'text-rose-700 dark:text-rose-400 font-bold'}
            />
          </div>

          <div className="bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 px-3.5 py-2 rounded-lg text-sm font-semibold border border-blue-200 dark:border-blue-800/70 flex items-center gap-2 tabular-nums">
            <span className="relative flex h-2 w-2 shrink-0">
              {payoutsArray.length > 0 && (
                <span className="luxury-status-ring absolute inset-0 rounded-full bg-blue-500" />
              )}
              <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-600" />
            </span>
            {payoutsArray.length} Antrean Teknisi
          </div>
        </div>
      </div>

      {/* SWITCHER BRANCH (HANYA TAMPIL SAAT MULTI-BRANCH AKTIF) */}
      {branchConfig.multiBranchEnabled && (
        <Suspense fallback={null}>
          <BranchSwitcher
            options={branchOptions}
            selectedParam={branchCtx.branchParam}
            helperText="Pencairan memotong saldo kas khusus branch yang dipilih"
          />
        </Suspense>
      )}

      {/* TABEL ANTREAN KONSOLIDASI */}
      <div className="bg-surface rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] overflow-hidden">
        <QueueListClient payoutsArray={payoutsArray} currentBalance={currentBalance} />
      </div>
    </div>
  );
}
