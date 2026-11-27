import prisma from '@/lib/prisma';
import { getCurrentBalance } from '@/app/actions/admin';
import QueueListClient from './QueueListClient';
import { Landmark } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function QueuePage() {
  // 1. Ambil data bon
  const approvedQueue = await prisma.expense.findMany({
    where: { status: 'APPROVED' },
    orderBy: { approvedAt: 'asc' },
    include: { user: true, attachments: true },
  });

  // 2. Ambil Informasi Saldo
  const currentBalance = await getCurrentBalance();

  // 3. Konsolidasi Bon per Teknisi & SERIALISASI DATA
  const groupedPayouts = approvedQueue.reduce((acc, curr) => {
    const techId = curr.userId;
    if (!acc[techId]) {
      acc[techId] = {
        technicianId: techId,
        technicianName: curr.user?.name || 'Anonim',
        technicianNik: curr.user?.nik || '-',
        technicianPhone: curr.user?.phone || '-',
        totalAmount: 0,
        expenses: []
      };
    }

    acc[techId].totalAmount += Number(curr.amount);

    const serializedExpense = {
      ...curr,
      amount: Number(curr.amount)
    };

    acc[techId].expenses.push(serializedExpense);
    return acc;
  }, {} as Record<string, { technicianId: string, technicianName: string, technicianNik: string, technicianPhone: string, totalAmount: number, expenses: any[] }>);

  const payoutsArray = Object.values(groupedPayouts);

  const formatRupiah = (angka: number) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(angka);

  return (
    <div className="space-y-6">
      {/* HEADER PAGE */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <Landmark className="w-6 h-6 text-blue-700 dark:text-blue-400" /> Antrean Pencairan Dana
          </h2>
          <p className="text-sm text-body mt-1">
            Pilih dan cairkan bon sesuai ketersediaan kas. Centang bon untuk menyesuaikan total transfer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="bg-surface text-body px-3.5 py-2 rounded-lg text-sm font-medium border border-line flex items-center gap-2 tabular-nums">
            <span>Saldo Kas:</span>
            <span className={currentBalance > 0 ? 'text-emerald-700 dark:text-emerald-400 font-bold' : 'text-rose-700 dark:text-rose-400 font-bold'}>
              {formatRupiah(currentBalance)}
            </span>
          </div>

          <div className="bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 px-3.5 py-2 rounded-lg text-sm font-semibold border border-blue-200 dark:border-blue-800/70 flex items-center gap-2 tabular-nums">
            <span className="w-2 h-2 rounded-full bg-blue-600" />
            {payoutsArray.length} Antrean Teknisi
          </div>
        </div>
      </div>

      {/* TABEL ANTREAN KONSOLIDASI */}
      <div className="bg-surface rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] overflow-hidden">
        <QueueListClient payoutsArray={payoutsArray} currentBalance={currentBalance} />
      </div>
    </div>
  );
}
