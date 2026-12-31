// File: app/actions/database.ts
'use server'

import prisma from '@/lib/prisma';
import { getVerifiedSession } from '@/lib/session';
import { isDangerousAdminRouteEnabled } from '@/lib/security';
import { logSecurityEvent } from '@/lib/audit';

/**
 * GET /api/reset - Cek status database (SUPER_ADMIN ONLY)
 */
export async function checkDatabaseStatus() {
  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak.' };
    }

    const totalUsers = await prisma.user.count();
    const totalExpenses = await prisma.expense.count();

    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
    });

    return {
      success: true,
      statistics: {
        total_users: totalUsers,
        total_expenses: totalExpenses,
      },
      users,
      message: `Database memiliki ${totalUsers} user dan ${totalExpenses} expense`,
    };
  } catch (error) {
    console.error('Database status error:', error);
    return {
      success: false,
      message: 'Gagal mengecek status database.',
    };
  }
}

/**
 * POST /api/reset - Hapus SEMUA data di database (DANGEROUS — SUPER_ADMIN + DEV/OPT-IN ONLY)
 */
export async function completeDeleteAllData() {
  try {
    if (!isDangerousAdminRouteEnabled()) {
      return {
        success: false,
        message: 'Fitur penghapusan total database dinonaktifkan di environment produksi.',
      };
    }

    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak.' };
    }

    const attachmentCount = await prisma.expenseAttachment.deleteMany({});
    const ledgerCount = await prisma.operationalLedger.deleteMany({});
    const payoutCount = await prisma.payoutBatch.deleteMany({});
    const expenseCount = await prisma.expense.deleteMany({});
    const categoryCount = await prisma.expenseCategory.deleteMany({});
    await prisma.branch.deleteMany({});
    await prisma.systemSetting.deleteMany({});
    const userCount = await prisma.user.deleteMany({});

    const deletedRecords = {
      users: userCount.count,
      expenses: expenseCount.count,
      attachments: attachmentCount.count,
      categories: categoryCount.count,
      ledgers: ledgerCount.count,
      payouts: payoutCount.count,
    };

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'DATABASE_COMPLETE_WIPE',
      targetType: 'Database',
      details: deletedRecords,
    });

    return {
      success: true,
      message: `Database berhasil dihapus total!\nHapus user: ${userCount.count}\nHapus expense: ${expenseCount.count}\nHapus attachment: ${attachmentCount.count}\nHapus kategori: ${categoryCount.count}\nHapus ledger: ${ledgerCount.count}\nHapus payout: ${payoutCount.count}`,
      deletedRecords,
    };
  } catch (error) {
    console.error('Delete error:', error);
    return {
      success: false,
      message: 'Gagal menghapus data database.',
    };
  }
}
