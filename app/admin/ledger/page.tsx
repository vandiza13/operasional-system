import { getVerifiedSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';

import ManageLedgerTable from '@/app/components/ManageLedgerTable';
import BranchSwitcher, { type BranchSwitcherOption } from '@/app/components/BranchSwitcher';
import { AnimatedCurrency } from '@/app/components/MotionPrimitives';
import { Suspense } from 'react';
import { Wallet } from 'lucide-react';
import {
  getSystemBranchConfig,
  resolveBranchContext,
  LEGACY_BRANCH_PARAM,
  LEGACY_BRANCH_LABEL,
} from '@/lib/branch';

export const dynamic = 'force-dynamic';

export default async function ManageLedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ branch?: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session || !session.userId) {
    redirect('/login');
  }

  if (session.userRole !== 'SUPER_ADMIN') {
    redirect('/admin');
  }

  const resolvedParams = await searchParams;
  const branchConfig = await getSystemBranchConfig();
  const branchCtx = resolveBranchContext(branchConfig, resolvedParams?.branch);
  const ledgerBranchId = branchConfig.multiBranchEnabled ? branchCtx.branchId : null;

  const [ledgerHistory, legacyLedgerCount] = await Promise.all([
    prisma.operationalLedger.findMany({
      where: { branchId: ledgerBranchId },
      include: {
        admin: {
          select: { name: true },
        },
        payoutBatch: {
          select: { id: true },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    branchConfig.multiBranchEnabled
      ? prisma.operationalLedger.count({ where: { branchId: null } })
      : Promise.resolve(0),
  ]);

  const currentActualBalance = ledgerHistory.length > 0 ? Number(ledgerHistory[0].balance) : 0;

  const serializedLedgers = ledgerHistory.map((entry) => ({
    ...entry,
    amount: entry.amount.toString(),
    balance: entry.balance.toString(),
  }));

  const branchOptions: BranchSwitcherOption[] = branchConfig.multiBranchEnabled
    ? [
        ...branchConfig.branches.map((b) => ({
          param: b.id,
          label: b.name,
          isInactive: !b.isActive,
        })),
        ...(legacyLedgerCount > 0 || branchCtx.isLegacy
          ? [{ param: LEGACY_BRANCH_PARAM, label: LEGACY_BRANCH_LABEL, isLegacy: true }]
          : []),
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <Wallet className="w-6 h-6 text-body" /> Manajemen Saldo Kas
          </h2>
          <p className="text-sm text-body mt-1">
            Wewenang Super Admin untuk mencatat dana masuk (Top-Up) &amp; mengaudit histori mutasi kas
            {branchConfig.multiBranchEnabled ? (
              <>
                {' '}— Branch <strong className="text-ink">{branchCtx.branchName}</strong>.
              </>
            ) : (
              '.'
            )}
          </p>
        </div>

        <div className="card-metric bg-surface text-ink px-5 py-3.5 rounded-xl border border-line-strong shadow-[0_1px_2px_rgba(20,20,19,0.04)] md:min-w-[260px]">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-0.5">
            {branchConfig.multiBranchEnabled
              ? `Saldo Kas — ${branchCtx.shortBranchName}`
              : 'Total Saldo Kas Tersedia'}
          </p>
          <p className="text-2xl font-bold text-ink tabular-nums tracking-tight">
            <AnimatedCurrency value={currentActualBalance} />
          </p>
        </div>
      </div>

      {/* SWITCHER BRANCH (HANYA TAMPIL SAAT MULTI-BRANCH AKTIF) */}
      {branchConfig.multiBranchEnabled && (
        <Suspense fallback={null}>
          <BranchSwitcher
            options={branchOptions}
            selectedParam={branchCtx.branchParam}
            helperText="Setiap branch memiliki buku kas & saldo aktual yang sepenuhnya terpisah"
          />
        </Suspense>
      )}

      <div className="bg-surface rounded-xl p-4 sm:p-6 border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
        <Suspense
          fallback={
            <div className="flex justify-center items-center py-12">
              <div className="animate-spin rounded-full h-7 w-7 border-2 border-line border-t-ink" />
            </div>
          }
        >
          <ManageLedgerTable
            ledgers={serializedLedgers as any}
            currentBalance={currentActualBalance}
            multiBranchEnabled={branchConfig.multiBranchEnabled}
            branchParam={branchCtx.branchParam}
            branchName={branchCtx.branchName}
          />
        </Suspense>
      </div>
    </div>
  );
}
