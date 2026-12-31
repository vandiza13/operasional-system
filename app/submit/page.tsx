import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getSystemBranchConfig } from '@/lib/branch';
import { getCurrentMonthWIB, getTodayDateWIB } from '@/lib/date-wib';
import { getTechnicianStats, getTechnicianPayouts, getTechnicianActivity } from '@/app/actions/stats';
import SubmitClient from './SubmitClient';

export const dynamic = 'force-dynamic';

export default async function SubmitPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await getVerifiedSession();
  if (!session || !session.userId) {
    redirect('/login');
  }
  if (session.userRole === 'ADMIN' || session.userRole === 'SUPER_ADMIN') {
    redirect('/admin');
  }

  const resolvedParams = await searchParams;
  const rawTab = resolvedParams?.tab?.toLowerCase();
  const initialTab: 'form' | 'stats' | 'history' | 'account' =
    rawTab === 'stats' || rawTab === 'history' || rawTab === 'account' ? rawTab : 'form';

  const initialMonth = getCurrentMonthWIB();
  const initialTodayDate = getTodayDateWIB();

  const [user, categories, branchConfig, stats, payouts, activities] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        email: true,
        nik: true,
        position: true,
        phone: true,
      },
    }),
    prisma.expenseCategory.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
    getSystemBranchConfig(),
    getTechnicianStats(initialMonth),
    getTechnicianPayouts(initialMonth),
    getTechnicianActivity(),
  ]);

  if (!user) {
    redirect('/login');
  }

  return (
    <SubmitClient
      initialProfile={{
        id: user.id,
        name: user.name,
        email: user.email,
        nik: user.nik,
        position: user.position,
        phone: user.phone,
      }}
      initialCategories={categories}
      initialMultiBranchEnabled={branchConfig.multiBranchEnabled}
      initialBranches={branchConfig.activeBranches.map((b) => ({ id: b.id, name: b.name }))}
      initialStats={
        stats ?? {
          pending: 0,
          approved: 0,
          paid: 0,
          pendingCount: 0,
          approvedCount: 0,
          paidCount: 0,
          rejectedCount: 0,
          totalActiveAmount: 0,
          totalActiveCount: 0,
          queuePosition: 0,
          categories: [],
          monthlyTrend: [],
        }
      }
      initialPayouts={payouts ?? []}
      initialActivities={activities ?? []}
      initialMonth={initialMonth}
      initialTodayDate={initialTodayDate}
      initialTab={initialTab}
    />
  );
}
