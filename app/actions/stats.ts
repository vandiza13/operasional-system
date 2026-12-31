'use server'

import prisma from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { formatMonthLabelID, getCurrentMonthWIB, getMonthRangeWIB } from '@/lib/date-wib';

export interface TechnicianCategoryBreakdown {
  id: string;
  name: string;
  total: number;
  count: number;
  percent: number;
}

export interface TechnicianMonthlyTrendPoint {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  total: number;
  count: number;
  isSelected: boolean;
}

export interface TechnicianStats {
  pending: number;
  approved: number;
  paid: number;
  pendingCount: number;
  approvedCount: number;
  paidCount: number;
  rejectedCount: number;
  totalActiveAmount: number;
  totalActiveCount: number;
  queuePosition: number;
  categories: TechnicianCategoryBreakdown[];
  monthlyTrend: TechnicianMonthlyTrendPoint[];
}

function buildLastSixMonthKeys(anchorYear: number, anchorMonthIndex: number): string[] {
  const keys: string[] = [];
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(Date.UTC(anchorYear, anchorMonthIndex - offset, 1));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    keys.push(`${y}-${m}`);
  }
  return keys;
}

function extractRejectionInfo(description: string | null) {
  let rejectionReason: string | null = null;
  if (description && description.includes('REJECTED:')) {
    const match = description.match(/REJECTED:\s*(.+?)(?:\n|$)/);
    if (match) rejectionReason = match[1].trim();
  }
  const cleanDescription = (description || '')
    .replace(/REJECTED:\s*.+?(\n|$)/, '')
    .trim();
  return { rejectionReason, cleanDescription };
}

export async function getTechnicianStats(month?: string): Promise<TechnicianStats | null> {
  try {
    const session = await getVerifiedSession();
    if (!session || !session.userId) return null;
    const userId = session.userId;

    // ==========================================
    // 1. RENTANG BULAN TERPILIH & 6 BULAN TERAKHIR (WIB / UTC+7)
    // ==========================================
    const { year, monthIndex, monthKey: selectedMonthKey, startDate, endDate } =
      getMonthRangeWIB(month);
    const sixMonthKeys = buildLastSixMonthKeys(year, monthIndex);
    const sixMonthStart = getMonthRangeWIB(sixMonthKeys[0]).startDate;

    // ==========================================
    // 2. 3 QUERY PARALEL RINGAN (BULAN AKTIF, TREN 6 BULAN, ANTREAN FIFO)
    // ==========================================
    const [monthExpenses, sixMonthExpenses, approvedQueue] = await Promise.all([
      prisma.expense.findMany({
        where: {
          userId,
          expenseDate: { gte: startDate, lte: endDate },
        },
        select: {
          amount: true,
          status: true,
          categoryId: true,
          category: { select: { name: true } },
        },
      }),
      prisma.expense.findMany({
        where: {
          userId,
          status: { in: ['PENDING', 'APPROVED', 'PAID'] },
          expenseDate: { gte: sixMonthStart, lte: endDate },
        },
        select: {
          expenseDate: true,
          amount: true,
        },
      }),
      // Antrean bersifat sepanjang masa (FIFO), dikelompokkan per teknisi persis seperti /admin/queue
      prisma.expense.findMany({
        where: { status: 'APPROVED' },
        orderBy: { approvedAt: 'asc' },
        select: { userId: true },
      }),
    ]);

    let pending = 0;
    let approved = 0;
    let paid = 0;
    let pendingCount = 0;
    let approvedCount = 0;
    let paidCount = 0;
    let rejectedCount = 0;

    const catMap = new Map<string, { name: string; total: number; count: number }>();

    for (const exp of monthExpenses) {
      const amt = Number(exp.amount);
      if (exp.status === 'PENDING') {
        pending += amt;
        pendingCount += 1;
      } else if (exp.status === 'APPROVED') {
        approved += amt;
        approvedCount += 1;
      } else if (exp.status === 'PAID') {
        paid += amt;
        paidCount += 1;
      } else if (exp.status === 'REJECTED') {
        rejectedCount += 1;
        continue;
      }

      // Breakdown kategori hanya menghitung bon aktif (PENDING + APPROVED + PAID)
      const prev = catMap.get(exp.categoryId);
      if (prev) {
        prev.total += amt;
        prev.count += 1;
      } else {
        catMap.set(exp.categoryId, {
          name: exp.category?.name || 'Lainnya',
          total: amt,
          count: 1,
        });
      }
    }

    const totalActiveAmount = pending + approved + paid;
    const totalActiveCount = pendingCount + approvedCount + paidCount;

    const categories: TechnicianCategoryBreakdown[] = Array.from(catMap.entries())
      .map(([id, s]) => ({
        id,
        name: s.name,
        total: s.total,
        count: s.count,
        percent: totalActiveAmount > 0 ? (s.total / totalActiveAmount) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);

    const trendMap = new Map<string, { total: number; count: number }>();
    for (const k of sixMonthKeys) trendMap.set(k, { total: 0, count: 0 });
    for (const exp of sixMonthExpenses) {
      const key = getCurrentMonthWIB(exp.expenseDate);
      const bucket = trendMap.get(key);
      if (bucket) {
        bucket.total += Number(exp.amount);
        bucket.count += 1;
      }
    }

    const monthlyTrend: TechnicianMonthlyTrendPoint[] = sixMonthKeys.map((key) => {
      const stats = trendMap.get(key) ?? { total: 0, count: 0 };
      return {
        monthKey: key,
        shortLabel: formatMonthLabelID(key, true).split(' ')[0],
        fullLabel: formatMonthLabelID(key),
        total: stats.total,
        count: stats.count,
        isSelected: key === selectedMonthKey,
      };
    });

    const uniqueTechQueue: string[] = [];
    for (const item of approvedQueue) {
      if (!uniqueTechQueue.includes(item.userId)) {
        uniqueTechQueue.push(item.userId);
      }
    }

    const techIdx = uniqueTechQueue.indexOf(userId);
    const queuePosition = techIdx >= 0 ? techIdx + 1 : 0;

    return {
      pending,
      approved,
      paid,
      pendingCount,
      approvedCount,
      paidCount,
      rejectedCount,
      totalActiveAmount,
      totalActiveCount,
      queuePosition,
      categories,
      monthlyTrend,
    };
  } catch (error) {
    console.error('Error fetching stats:', error);
    return null;
  }
}

// ============================================================================
// RIWAYAT KLAIM TEKNISI (DENGAN FEEDBACK REJECT)
// ============================================================================

export interface ClaimHistory {
  id: string;
  expenseDate: Date;
  categoryId: string;
  categoryName: string;
  branchId: string | null;
  branchName: string | null;
  amount: number;
  status: string;
  description: string | null;
  cleanDescription: string;
  vehiclePlate: string | null;
  kmBefore: number | null;
  kmAfter: number | null;
  rejectionReason: string | null;
  createdAt: Date;
}

export async function getTechnicianClaims(month?: string): Promise<ClaimHistory[] | null> {
  try {
    const session = await getVerifiedSession();
    if (!session || !session.userId) return null;
    const userId = session.userId;

    let dateFilter = {};
    if (month) {
      const { startDate, endDate } = getMonthRangeWIB(month);
      dateFilter = {
        expenseDate: {
          gte: startDate,
          lte: endDate,
        },
      };
    }

    const expenses = await prisma.expense.findMany({
      where: {
        userId,
        ...dateFilter,
      },
      include: {
        category: {
          select: { name: true },
        },
        branch: {
          select: { id: true, name: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const claims: ClaimHistory[] = expenses.map((expense) => {
      const { rejectionReason, cleanDescription } = extractRejectionInfo(expense.description);

      return {
        id: expense.id,
        expenseDate: expense.expenseDate,
        categoryId: expense.categoryId,
        categoryName: expense.category.name,
        branchId: expense.branch?.id ?? null,
        branchName: expense.branch?.name ?? null,
        amount: Number(expense.amount),
        status: expense.status,
        description: expense.description,
        cleanDescription,
        vehiclePlate: expense.vehiclePlate,
        kmBefore: expense.kmBefore,
        kmAfter: expense.kmAfter,
        rejectionReason,
        createdAt: expense.createdAt,
      };
    });

    return claims;
  } catch (error) {
    console.error('Error fetching technician claims:', error);
    return null;
  }
}

// ============================================================================
// SLIP / RIWAYAT PENCAIRAN (PAYOUT BATCH PER TRANSFER UNTUK TEKNISI)
// ============================================================================

export interface PayoutSlipItem {
  id: string;
  categoryName: string;
  expenseDate: Date;
  description: string;
  amount: number;
}

export interface PayoutSlip {
  id: string;
  createdAt: Date;
  totalAmount: number;
  branchName: string | null;
  paidByName: string;
  paymentReference: string | null;
  expenseCount: number;
  items: PayoutSlipItem[];
}

export async function getTechnicianPayouts(month?: string): Promise<PayoutSlip[] | null> {
  try {
    const session = await getVerifiedSession();
    if (!session || !session.userId) return null;
    const userId = session.userId;

    let dateFilter = {};
    if (month) {
      const { startDate, endDate } = getMonthRangeWIB(month);
      dateFilter = {
        createdAt: {
          gte: startDate,
          lte: endDate,
        },
      };
    }

    const batches = await prisma.payoutBatch.findMany({
      where: {
        technicianId: userId,
        ...dateFilter,
      },
      include: {
        branch: { select: { name: true } },
        admin: { select: { name: true } },
        expenses: {
          where: { userId },
          include: {
            category: { select: { name: true } },
          },
          orderBy: { expenseDate: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    return batches
      .filter((b) => Number(b.totalAmount) > 0 || b.expenses.length > 0)
      .map((batch) => {
        const firstRef =
          batch.expenses.find((e) => e.paymentReference && e.paymentReference.trim())?.paymentReference?.trim() ||
          null;

        const items: PayoutSlipItem[] = batch.expenses.map((exp) => ({
          id: exp.id,
          categoryName: exp.category.name,
          expenseDate: exp.expenseDate,
          description: extractRejectionInfo(exp.description).cleanDescription || 'Tanpa deskripsi',
          amount: Number(exp.amount),
        }));

        const computedTotal =
          items.length > 0
            ? items.reduce((sum, item) => sum + item.amount, 0)
            : Number(batch.totalAmount);

        return {
          id: batch.id,
          createdAt: batch.createdAt,
          totalAmount: computedTotal,
          branchName: batch.branch?.name ?? null,
          paidByName: batch.admin?.name || 'Admin Operasional',
          paymentReference: firstRef,
          expenseCount: items.length,
          items,
        };
      });
  } catch (error) {
    console.error('Error fetching technician payouts:', error);
    return null;
  }
}

// ============================================================================
// PUSAT AKTIVITAS & NOTIFIKASI TERBARU TEKNISI (APPROVED / PAID / REJECTED)
// ============================================================================

export interface TechnicianActivityItem {
  id: string;
  status: 'APPROVED' | 'PAID' | 'REJECTED';
  amount: number;
  categoryName: string;
  branchName: string | null;
  rejectionReason: string | null;
  paymentReference: string | null;
  updatedAt: Date;
  expenseDate: Date;
}

export async function getTechnicianActivity(): Promise<TechnicianActivityItem[] | null> {
  try {
    const session = await getVerifiedSession();
    if (!session || !session.userId) return null;
    const userId = session.userId;

    const recent = await prisma.expense.findMany({
      where: {
        userId,
        status: { in: ['APPROVED', 'PAID', 'REJECTED'] },
      },
      include: {
        category: { select: { name: true } },
        branch: { select: { name: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 12,
    });

    return recent.map((exp) => ({
      id: exp.id,
      status: exp.status as 'APPROVED' | 'PAID' | 'REJECTED',
      amount: Number(exp.amount),
      categoryName: exp.category.name,
      branchName: exp.branch?.name ?? null,
      rejectionReason: extractRejectionInfo(exp.description).rejectionReason,
      paymentReference: exp.paymentReference || null,
      updatedAt: exp.updatedAt,
      expenseDate: exp.expenseDate,
    }));
  } catch (error) {
    console.error('Error fetching technician activity:', error);
    return null;
  }
}
