import { getVerifiedSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';

import ManageClaimsTable from '@/app/components/ManageClaimsTable';
import MonthFilter from '@/app/admin/MonthFilter';
import BranchSwitcher, { type BranchSwitcherOption } from '@/app/components/BranchSwitcher';
import { Suspense } from 'react';
import { Receipt } from 'lucide-react';
import { getMonthRangeWIB } from '@/lib/date-wib';
import {
  getSystemBranchConfig,
  resolveBranchContext,
  LEGACY_BRANCH_PARAM,
  LEGACY_BRANCH_LABEL,
  ALL_BRANCH_PARAM,
} from '@/lib/branch';

export const dynamic = 'force-dynamic';

export default async function ManageClaimsPage(props: {
  searchParams: Promise<{ month?: string; branch?: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session || !session.userId) {
    redirect('/login');
  }

  if (session.userRole !== 'SUPER_ADMIN') {
    redirect('/admin');
  }

  const searchParams = await props.searchParams;
  const { startDate, endDate } = getMonthRangeWIB(searchParams?.month);
  const branchConfig = await getSystemBranchConfig();
  const branchCtx = resolveBranchContext(branchConfig, searchParams?.branch, { allowAll: true });

  const branchWhere =
    branchConfig.multiBranchEnabled && !branchCtx.isAll ? { branchId: branchCtx.branchId } : {};

  const [allExpenses, activeCategories, legacyCount] = await Promise.all([
    prisma.expense.findMany({
      where: {
        expenseDate: {
          gte: startDate,
          lte: endDate,
        },
        ...branchWhere,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            nik: true,
            phone: true,
          },
        },
        category: {
          select: {
            id: true,
            name: true,
          },
        },
        branch: {
          select: {
            id: true,
            name: true,
          },
        },
        approver: {
          select: {
            name: true,
          },
        },
        attachments: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    }),
    prisma.expenseCategory.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    branchConfig.multiBranchEnabled
      ? prisma.expense.count({ where: { branchId: null } })
      : Promise.resolve(0),
  ]);

  const serializedExpenses = allExpenses.map((exp) => ({
    ...exp,
    amount: Number(exp.amount),
  }));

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
        { param: ALL_BRANCH_PARAM, label: 'Semua Branch', isAll: true },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* HEADER PAGE */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-line pb-5 relative z-20">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <Receipt className="w-6 h-6 text-body" /> Kelola Semua Bon
          </h2>
          <p className="text-sm text-body mt-1">
            Area khusus Super Admin untuk mengedit, mengubah status massal, atau menghapus riwayat bon
            {branchConfig.multiBranchEnabled ? (
              <>
                {' '}— <strong className="text-ink">{branchCtx.branchName}</strong>.
              </>
            ) : (
              '.'
            )}
          </p>
        </div>

        <div className="flex flex-col items-start md:items-end gap-2">
          <Suspense fallback={<div className="h-10 w-40 bg-surface animate-pulse rounded-lg border border-line" />}>
            <MonthFilter />
          </Suspense>
        </div>
      </div>

      {/* SWITCHER BRANCH (HANYA TAMPIL SAAT MULTI-BRANCH AKTIF) */}
      {branchConfig.multiBranchEnabled && (
        <Suspense fallback={null}>
          <BranchSwitcher
            options={branchOptions}
            selectedParam={branchCtx.branchParam}
            helperText="Pembatalan/hapus bon PAID otomatis merefund ke kas branch asal bon"
          />
        </Suspense>
      )}

      {/* KONTEN TABEL */}
      <div className="bg-surface rounded-xl p-4 sm:p-6 border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] relative z-10">
        <Suspense
          fallback={
            <div className="flex justify-center items-center py-12">
              <div className="animate-spin rounded-full h-7 w-7 border-2 border-line border-t-ink" />
            </div>
          }
        >
          <ManageClaimsTable
            expenses={serializedExpenses as any}
            categories={activeCategories}
            multiBranchEnabled={branchConfig.multiBranchEnabled}
            branches={branchConfig.branches}
          />
        </Suspense>
      </div>
    </div>
  );
}
