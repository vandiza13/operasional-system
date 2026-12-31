import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getSystemBranchConfig } from '@/lib/branch';
import { getCurrentMonthWIB, getTodayDateWIB } from '@/lib/date-wib';
import { getTechnicianStats } from '@/app/actions/stats';
import SubmitClient from './SubmitClient';

export const dynamic = 'force-dynamic';

export default async function SubmitPage() {
  const session = await getVerifiedSession();
  if (!session || !session.userId) {
    redirect('/login');
  }
  if (session.userRole === 'ADMIN' || session.userRole === 'SUPER_ADMIN') {
    redirect('/admin');
  }

  const initialMonth = getCurrentMonthWIB();
  const initialTodayDate = getTodayDateWIB();

  const [user, categories, branchConfig, stats] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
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
  ]);

  if (!user) {
    redirect('/login');
  }

  return (
    <SubmitClient
      initialProfile={{
        id: user.id,
        name: user.name,
        nik: user.nik,
        position: user.position,
        phone: user.phone,
      }}
      initialCategories={categories}
      initialMultiBranchEnabled={branchConfig.multiBranchEnabled}
      initialBranches={branchConfig.activeBranches.map((b) => ({ id: b.id, name: b.name }))}
      initialStats={stats ?? { pending: 0, approved: 0, paid: 0, queuePosition: 0 }}
      initialMonth={initialMonth}
      initialTodayDate={initialTodayDate}
    />
  );
}
