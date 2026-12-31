import prisma from '@/lib/prisma';
import { redirect } from 'next/navigation';
import { getVerifiedSession } from '@/lib/session';
import BranchesManager, { type BranchRow } from '@/app/components/BranchesManager';
import { Building2 } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function BranchesPage() {
  const session = await getVerifiedSession();
  if (!session) redirect('/login');
  if (session.userRole !== 'SUPER_ADMIN') redirect('/admin');

  const [setting, rawBranches, legacyExpenseCount, legacyLedgerCount] = await Promise.all([
    prisma.systemSetting.findUnique({
      where: { id: 'default' },
      select: { multiBranchEnabled: true },
    }),
    prisma.branch.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      include: {
        _count: {
          select: {
            expenses: true,
            ledgers: true,
            payoutBatches: true,
          },
        },
      },
    }),
    prisma.expense.count({ where: { branchId: null } }),
    prisma.operationalLedger.count({ where: { branchId: null } }),
  ]);

  const branches: BranchRow[] = rawBranches.map((b) => ({
    id: b.id,
    name: b.name,
    isActive: b.isActive,
    expenseCount: b._count.expenses,
    ledgerCount: b._count.ledgers,
    payoutCount: b._count.payoutBatches,
  }));

  const multiBranchEnabled = Boolean(setting?.multiBranchEnabled);

  return (
    <div className="space-y-6">
      {/* HEADER PAGE */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <Building2 className="w-6 h-6 text-rose-700 dark:text-rose-400" /> Pengaturan Branch &amp; Mode
          </h2>
          <p className="text-sm text-body mt-1">
            Area khusus Super Admin untuk mengaktifkan isolasi Multi-Branch dan mengelola daftar cabang.
          </p>
        </div>
        <div className="bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 px-3.5 py-2 rounded-lg text-sm font-semibold border border-rose-200 dark:border-rose-800/70 self-start sm:self-auto tabular-nums">
          {branches.length} Branch Terdaftar
        </div>
      </div>

      <BranchesManager
        multiBranchEnabled={multiBranchEnabled}
        branches={branches}
        legacyExpenseCount={legacyExpenseCount}
        legacyLedgerCount={legacyLedgerCount}
      />
    </div>
  );
}
