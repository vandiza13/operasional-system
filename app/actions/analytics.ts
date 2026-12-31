'use server';

import prisma from '@/lib/prisma';
import { ExpenseStatus } from '@prisma/client';
import { getVerifiedSession } from '@/lib/session';
import { getMonthRangeWIB } from '@/lib/date-wib';
import { getSystemBranchConfig, LEGACY_BRANCH_PARAM } from '@/lib/branch';

export interface TechnicianClaimDetailRow {
  id: string;
  expenseDate: string;
  createdAt: string;
  amount: number;
  status: string;
  categoryName: string;
  branchName: string | null;
  description: string | null;
  vehiclePlate: string | null;
}

export interface TechnicianClaimDetailResult {
  success: boolean;
  message?: string;
  technician?: {
    id: string;
    name: string;
    nik: string | null;
    position: string | null;
    phone: string | null;
  };
  totalAmount?: number;
  totalCount?: number;
  categorySummary?: { name: string; total: number; count: number; percent: number }[];
  claims?: TechnicianClaimDetailRow[];
}

export async function getAnalyticsTechnicianClaims(params: {
  technicianId: string;
  monthKey: string;
  scope: 'realized' | 'all';
  branchParam: string;
}): Promise<TechnicianClaimDetailResult> {
  const technicianId = params.technicianId?.trim();
  if (!technicianId) {
    return { success: false, message: 'ID teknisi tidak valid.' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }

    const [{ startDate, endDate }, branchConfig, technician] = await Promise.all([
      Promise.resolve(getMonthRangeWIB(params.monthKey)),
      getSystemBranchConfig(),
      prisma.user.findUnique({
        where: { id: technicianId },
        select: { id: true, name: true, nik: true, position: true, phone: true },
      }),
    ]);

    if (!technician) {
      return { success: false, message: 'Data teknisi tidak ditemukan.' };
    }

    let branchFilter: { branchId?: string | null } = {};
    if (branchConfig.multiBranchEnabled && params.branchParam && params.branchParam !== 'ALL') {
      if (params.branchParam === LEGACY_BRANCH_PARAM) {
        branchFilter = { branchId: null };
      } else {
        const matched = branchConfig.branches.find((b) => b.id === params.branchParam);
        if (matched) {
          branchFilter = { branchId: matched.id };
        }
      }
    }

    const includedStatuses: ExpenseStatus[] =
      params.scope === 'all'
        ? [ExpenseStatus.PENDING, ExpenseStatus.APPROVED, ExpenseStatus.PAID]
        : [ExpenseStatus.APPROVED, ExpenseStatus.PAID];

    const rows = await prisma.expense.findMany({
      where: {
        userId: technicianId,
        status: { in: includedStatuses },
        expenseDate: { gte: startDate, lte: endDate },
        ...branchFilter,
      },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        expenseDate: true,
        createdAt: true,
        amount: true,
        status: true,
        description: true,
        vehiclePlate: true,
        category: { select: { name: true } },
        branch: { select: { name: true } },
      },
    });

    const totalAmount = rows.reduce((sum, r) => sum + Number(r.amount), 0);
    const catMap = new Map<string, { total: number; count: number }>();
    for (const r of rows) {
      const name = r.category?.name ?? 'Lainnya';
      const amt = Number(r.amount);
      const prev = catMap.get(name);
      if (prev) {
        prev.total += amt;
        prev.count += 1;
      } else {
        catMap.set(name, { total: amt, count: 1 });
      }
    }

    const categorySummary = Array.from(catMap.entries())
      .map(([name, stats]) => ({
        name,
        total: stats.total,
        count: stats.count,
        percent: totalAmount > 0 ? (stats.total / totalAmount) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);

    return {
      success: true,
      technician,
      totalAmount,
      totalCount: rows.length,
      categorySummary,
      claims: rows.map((r) => ({
        id: r.id,
        expenseDate: r.expenseDate.toISOString(),
        createdAt: r.createdAt.toISOString(),
        amount: Number(r.amount),
        status: r.status,
        categoryName: r.category?.name ?? 'Lainnya',
        branchName: r.branch?.name ?? null,
        description: r.description ?? null,
        vehiclePlate: r.vehiclePlate ?? null,
      })),
    };
  } catch (error) {
    console.error('Failed to fetch analytics technician claims:', error);
    return { success: false, message: 'Gagal memuat rincian klaim teknisi.' };
  }
}
