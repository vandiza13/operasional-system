'use server'

import prisma from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { getMonthRangeWIB } from '@/lib/date-wib';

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
        }
      };
    }

    // ==========================================
    // 2. DATA KEUANGAN (TERKENA FILTER BULAN) & ANTREAN FIFO PER TEKNISI
    // ==========================================
    const [pending, approved, paid, approvedQueue] = await Promise.all([
      prisma.expense.aggregate({
        _sum: { amount: true },
        where: { userId, status: 'PENDING', ...dateFilter }
      }),
      prisma.expense.aggregate({
        _sum: { amount: true },
        where: { userId, status: 'APPROVED', ...dateFilter }
      }),
      prisma.expense.aggregate({
        _sum: { amount: true },
        where: { userId, status: 'PAID', ...dateFilter }
      }),
      // Antrean bersifat sepanjang masa (FIFO), dikelompokkan per teknisi persis seperti /admin/queue
      prisma.expense.findMany({
        where: { status: 'APPROVED' },
        orderBy: { approvedAt: 'asc' },
        select: { userId: true }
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
      queuePosition
    };
  } catch (error) {
    console.error('Error fetching stats:', error);
    return null;
  }
}

// ============================================================================
// FUNGSI BARU: AMBIL RIWAYAT KLAIM TEKNISI (DENGAN FEEDBACK REJECT)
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

    // Filter bulan (sama seperti getTechnicianStats)
    let dateFilter = {};
    if (month) {
      const { startDate, endDate } = getMonthRangeWIB(month);
      dateFilter = {
        expenseDate: {
          gte: startDate,
          lte: endDate,
        }
      };
    }

    const expenses = await prisma.expense.findMany({
      where: {
        userId,
        ...dateFilter
      },
      include: {
        category: {
          select: { name: true }
        },
        branch: {
          select: { id: true, name: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    // Parse rejection reason dari description
    const claims: ClaimHistory[] = expenses.map(expense => {
      let rejectionReason: string | null = null;

      // Cek apakah ada prefix "REJECTED:" di description
      if (expense.description && expense.description.includes('REJECTED:')) {
        const match = expense.description.match(/REJECTED:\s*(.+?)(?:\n|$)/);
        if (match) {
          rejectionReason = match[1].trim();
        }
      }

      const cleanDescription = (expense.description || '')
        .replace(/REJECTED:\s*.+?(\n|$)/, '')
        .trim();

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
        createdAt: expense.createdAt
      };
    });

    return claims;
  } catch (error) {
    console.error('Error fetching technician claims:', error);
    return null;
  }
}
