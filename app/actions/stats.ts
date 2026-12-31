'use server'

import prisma from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getMonthRangeWIB } from '@/lib/date-wib';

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

export async function getTechnicianStats(month?: string) {
  try {
    const session = await getVerifiedSession();
    if (!session || !session.userId) return null;
    const userId = session.userId;

    // ==========================================
    // 1. LOGIKA FILTER BULAN (DIKUNCI KE WIB / UTC+7)
    // ==========================================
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

    // ==========================================
    // 2. DATA KEUANGAN (TERKENA FILTER BULAN), HITUNGAN REJECTED & ANTREAN FIFO
    // ==========================================
    const [pending, approved, paid, rejectedCount, approvedQueue] = await Promise.all([
      prisma.expense.aggregate({
        _sum: { amount: true },
        where: { userId, status: 'PENDING', ...dateFilter },
      }),
      prisma.expense.aggregate({
        _sum: { amount: true },
        where: { userId, status: 'APPROVED', ...dateFilter },
      }),
      prisma.expense.aggregate({
        _sum: { amount: true },
        where: { userId, status: 'PAID', ...dateFilter },
      }),
      prisma.expense.count({
        where: { userId, status: 'REJECTED', ...dateFilter },
      }),
      // Antrean bersifat sepanjang masa (FIFO), dikelompokkan per teknisi persis seperti /admin/queue
      prisma.expense.findMany({
        where: { status: 'APPROVED' },
        orderBy: { approvedAt: 'asc' },
        select: { userId: true },
      }),
    ]);

    const uniqueTechQueue: string[] = [];
    for (const item of approvedQueue) {
      if (!uniqueTechQueue.includes(item.userId)) {
        uniqueTechQueue.push(item.userId);
      }
    }

    const techIdx = uniqueTechQueue.indexOf(userId);
    const queuePosition = techIdx >= 0 ? techIdx + 1 : 0;

    return {
      pending: Number(pending._sum.amount || 0),
      approved: Number(approved._sum.amount || 0),
      paid: Number(paid._sum.amount || 0),
      rejectedCount,
      queuePosition,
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
