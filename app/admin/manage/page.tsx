import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';

import ManageClaimsTable from '@/app/components/ManageClaimsTable';
import MonthFilter from '@/app/admin/MonthFilter';
import { Suspense } from 'react';
import { Receipt } from 'lucide-react';
import { getMonthRangeWIB } from '@/lib/date-wib';

export const dynamic = 'force-dynamic';

export default async function ManageClaimsPage(props: { searchParams: Promise<{ month?: string }> }) {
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

  const searchParams = await props.searchParams;
  const { startDate, endDate } = getMonthRangeWIB(searchParams?.month);

  const allExpenses = await prisma.expense.findMany({
    where: {
      expenseDate: {
        gte: startDate,
        lte: endDate,
      }
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          nik: true,
          phone: true,
        }
      },
      category: {
        select: {
          id: true,
          name: true
        }
      },
      approver: {
        select: {
          name: true
        }
      },
      attachments: true
    },
    orderBy: {
      createdAt: 'desc'
    }
  });

  const activeCategories = await prisma.expenseCategory.findMany({
    where: { isActive: true },
    select: { id: true, name: true },
    orderBy: { name: 'asc' }
  });

  const serializedExpenses = allExpenses.map(exp => ({
    ...exp,
    amount: Number(exp.amount),
  }));

  return (
    <div className="space-y-6">

      {/* HEADER PAGE */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-line pb-5 relative z-40">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <Receipt className="w-6 h-6 text-body" /> Kelola Semua Bon
          </h2>
          <p className="text-sm text-body mt-1">
            Area khusus Super Admin untuk mengedit, mengubah status massal, atau menghapus riwayat bon.
          </p>
        </div>

        <div className="flex flex-col items-start md:items-end gap-2">
          <Suspense fallback={<div className="h-10 w-40 bg-surface animate-pulse rounded-lg border border-line" />}>
            <MonthFilter />
          </Suspense>
        </div>
      </div>

      {/* KONTEN TABEL */}
      <div className="bg-surface rounded-xl p-4 sm:p-6 border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] relative z-10">
        <Suspense fallback={
          <div className="flex justify-center items-center py-12">
            <div className="animate-spin rounded-full h-7 w-7 border-2 border-line border-t-ink" />
          </div>
        }>
          <ManageClaimsTable
            expenses={serializedExpenses as any}
            categories={activeCategories}
          />
        </Suspense>
      </div>

    </div>
  );
}
