import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';

import ManageLedgerTable from '@/app/components/ManageLedgerTable';
import { Suspense } from 'react';
import { Wallet } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function ManageLedgerPage() {
  const session = await getSession();
  if (!session || !session.userId) {
    redirect('/login');
  }
  const userId = session.userId;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true }
  });

  if (!user || user.role !== 'SUPER_ADMIN') {
    redirect('/admin');
  }

  const ledgerHistory = await prisma.operationalLedger.findMany({
    include: {
      admin: {
        select: { name: true }
      },
      payoutBatch: {
        select: { id: true }
      }
    },
    orderBy: {
      createdAt: 'desc'
    }
  });

  const currentActualBalance = ledgerHistory.length > 0 ? Number(ledgerHistory[0].balance) : 0;

  const serializedLedgers = ledgerHistory.map(entry => ({
    ...entry,
    amount: entry.amount.toString(),
    balance: entry.balance.toString()
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <Wallet className="w-6 h-6 text-body" /> Manajemen Saldo Kas
          </h2>
          <p className="text-sm text-body mt-1">
            Wewenang Super Admin untuk mencatat dana masuk (Top-Up) & mengaudit histori mutasi kas.
          </p>
        </div>

        <div className="bg-surface text-ink px-5 py-3.5 rounded-xl border border-line-strong shadow-[0_1px_2px_rgba(20,20,19,0.04)] md:min-w-[260px]">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-0.5">Total Saldo Kas Tersedia</p>
          <p className="text-2xl font-bold text-ink tabular-nums tracking-tight">
            {new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(currentActualBalance)}
          </p>
        </div>
      </div>

      <div className="bg-surface rounded-xl p-4 sm:p-6 border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
        <Suspense fallback={
          <div className="flex justify-center items-center py-12">
            <div className="animate-spin rounded-full h-7 w-7 border-2 border-line border-t-ink" />
          </div>
        }>
          <ManageLedgerTable ledgers={serializedLedgers as any} currentBalance={currentActualBalance} />
        </Suspense>
      </div>
    </div>
  );
}
