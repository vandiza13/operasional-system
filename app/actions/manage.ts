'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getVerifiedSession } from '@/lib/session';
import { del } from '@vercel/blob';
import { isValidBlobUrl, parsePositiveAmount } from '@/lib/security';
import { logSecurityEvent } from '@/lib/audit';

/**
 * Validasi Role Super Admin
 */
async function verifySuperAdmin() {
  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') return null;
    return { id: session.userId, role: session.userRole };
  } catch {
    return null;
  }
}

/**
 * Hapus file Vercel Blob secara aman: hanya URL Vercel Blob sah & tidak dipakai oleh attachment lain.
 */
async function safeDeleteBlobUrls(urls: string[]) {
  const validUrls = Array.from(new Set(urls.filter((url) => isValidBlobUrl(url))));
  if (validUrls.length === 0) return;

  // Pastikan tidak ada ExpenseAttachment lain yang masih mereferensikan URL ini
  const stillReferenced = await prisma.expenseAttachment.findMany({
    where: { fileUrl: { in: validUrls } },
    select: { fileUrl: true },
  });
  const refSet = new Set(stillReferenced.map((r) => r.fileUrl));
  const orphaned = validUrls.filter((u) => !refSet.has(u));

  if (orphaned.length === 0) return;

  try {
    await del(orphaned);
  } catch (blobErr) {
    console.error('Peringatan: Gagal menghapus file dari Vercel Blob:', blobErr);
  }
}

/**
 * Hapus Expense secara permanen (SUPER_ADMIN ONLY) — Atomic in-transaction lookup & lock anti double-refund
 */
export async function deleteExpensePermanent(expenseId: string) {
  try {
    const admin = await verifySuperAdmin();
    if (!admin) {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const cleanId = (expenseId || '').trim();
    if (!cleanId) {
      return { success: false, message: 'ID Klaim tidak valid.' };
    }

    const deletedInfo = await prisma.$transaction(async (tx) => {
      // Kunci ledger terlebih dahulu untuk mencegah race condition double-refund
      const lastLedgers = await tx.$queryRaw<{ balance: any }[]>`
        SELECT balance FROM OperationalLedger ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
      `;

      const expense = await tx.expense.findUnique({
        where: { id: cleanId },
        include: { attachments: { select: { fileUrl: true } } },
      });

      if (!expense) {
        return null;
      }

      if (expense.status === 'PAID' && expense.payoutBatchId) {
        const currentBalance = lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;
        const refundAmount = Number(expense.amount);

        await tx.operationalLedger.create({
          data: {
            type: 'TOP_UP',
            amount: refundAmount,
            balance: currentBalance + refundAmount,
            description: 'Pengembalian dana (Refund) akibat penghapusan permanen bon cair',
            createdBy: admin.id,
          },
        });

        const batch = await tx.payoutBatch.findUnique({ where: { id: expense.payoutBatchId } });
        if (batch) {
          await tx.payoutBatch.update({
            where: { id: expense.payoutBatchId },
            data: {
              totalAmount: Math.max(0, Number(batch.totalAmount) - refundAmount),
            },
          });
        }
      }

      await tx.expense.delete({ where: { id: cleanId } });

      return {
        attachmentUrls: expense.attachments.map((att) => att.fileUrl),
        previousStatus: expense.status,
        amount: Number(expense.amount),
      };
    });

    if (!deletedInfo) {
      return { success: false, message: 'Data klaim tidak ditemukan.' };
    }

    await safeDeleteBlobUrls(deletedInfo.attachmentUrls);

    await logSecurityEvent({
      actorId: admin.id,
      actorRole: admin.role,
      action: 'EXPENSE_DELETED',
      targetType: 'Expense',
      targetId: cleanId,
      details: { previousStatus: deletedInfo.previousStatus, amount: deletedInfo.amount },
    });

    revalidatePath('/admin');
    revalidatePath('/admin/manage');
    revalidatePath('/admin/approval');
    revalidatePath('/admin/queue');
    revalidatePath('/admin/ledger');

    return { success: true, message: 'Data klaim dan file bukti berhasil dihapus permanen.' };
  } catch (error) {
    console.error('Error deleting expense:', error);
    return { success: false, message: 'Terjadi kesalahan sistem saat menghapus data.' };
  }
}

/**
 * Update Data Expense (SUPER_ADMIN ONLY) — Strict amount validation + atomic refund lock
 */
export async function updateExpenseRecord(formData: FormData) {
  try {
    const admin = await verifySuperAdmin();
    if (!admin) {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const id = (formData.get('id') as string)?.trim();
    const categoryId = (formData.get('categoryId') as string)?.trim();
    const description = ((formData.get('description') as string) || '').slice(0, 1000);
    const amountStr = formData.get('amount') as string;
    const kmBeforeStr = (formData.get('kmBefore') as string)?.trim();
    const kmAfterStr = (formData.get('kmAfter') as string)?.trim();
    const status = (formData.get('status') as string)?.trim();
    const vehiclePlate = formData.get('vehiclePlate') as string | null;

    if (!id || !amountStr) {
      return { success: false, message: 'Data tidak lengkap.' };
    }

    const amount = parsePositiveAmount(amountStr);
    if (amount === null) {
      return { success: false, message: 'Nominal tidak valid (harus lebih dari Rp 0).' };
    }

    const parsedKmBefore = kmBeforeStr ? parseInt(kmBeforeStr, 10) : null;
    const parsedKmAfter = kmAfterStr ? parseInt(kmAfterStr, 10) : null;
    if (parsedKmBefore !== null && (!Number.isFinite(parsedKmBefore) || parsedKmBefore < 0)) {
      return { success: false, message: 'Nilai KM Sebelum tidak valid.' };
    }
    if (parsedKmAfter !== null && (!Number.isFinite(parsedKmAfter) || parsedKmAfter < 0)) {
      return { success: false, message: 'Nilai KM Sesudah tidak valid.' };
    }

    const baseUpdateData: any = {
      amount,
      description,
      kmBefore: parsedKmBefore,
      kmAfter: parsedKmAfter,
    };

    if (categoryId) baseUpdateData.categoryId = categoryId;

    if (status && ['PENDING', 'APPROVED', 'PAID', 'REJECTED'].includes(status)) {
      baseUpdateData.status = status;
    }

    if (vehiclePlate !== null) {
      const cleanedPlate = vehiclePlate.trim().slice(0, 20).toUpperCase();
      baseUpdateData.vehiclePlate = cleanedPlate === '' ? null : cleanedPlate;
    }

    const found = await prisma.$transaction(async (tx) => {
      const lastLedgers = await tx.$queryRaw<{ balance: any }[]>`
        SELECT balance FROM OperationalLedger ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
      `;

      const oldExpense = await tx.expense.findUnique({ where: { id } });
      if (!oldExpense) return false;

      const updateData = { ...baseUpdateData };

      if (oldExpense.status === 'PAID' && updateData.status && updateData.status !== 'PAID') {
        if (oldExpense.payoutBatchId) {
          const currentBalance = lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;
          const refundAmount = Number(oldExpense.amount);
          const newBalance = currentBalance + refundAmount;

          await tx.operationalLedger.create({
            data: {
              type: 'TOP_UP',
              amount: refundAmount,
              balance: newBalance,
              description: 'Pengembalian dana (Refund) akibat pembatalan bon cair',
              createdBy: admin.id,
            },
          });

          const batch = await tx.payoutBatch.findUnique({ where: { id: oldExpense.payoutBatchId } });
          if (batch) {
            await tx.payoutBatch.update({
              where: { id: oldExpense.payoutBatchId },
              data: {
                totalAmount: Math.max(0, Number(batch.totalAmount) - refundAmount),
              },
            });
          }

          updateData.payoutBatchId = null;
          updateData.paidAt = null;
        }
      }

      await tx.expense.update({
        where: { id },
        data: updateData,
      });

      return {
        previousStatus: oldExpense.status,
        newStatus: updateData.status ?? oldExpense.status,
        previousAmount: Number(oldExpense.amount),
        newAmount: amount,
      };
    });

    if (!found) {
      return { success: false, message: 'Data tidak ditemukan.' };
    }

    await logSecurityEvent({
      actorId: admin.id,
      actorRole: admin.role,
      action: 'EXPENSE_UPDATED',
      targetType: 'Expense',
      targetId: id,
      details: found,
    });

    revalidatePath('/admin');
    revalidatePath('/admin/manage');
    revalidatePath('/admin/approval');
    revalidatePath('/admin/queue');
    revalidatePath('/admin/ledger');

    return { success: true, message: 'Data klaim berhasil diperbarui.' };
  } catch (error) {
    console.error('Error updating expense:', error);
    return { success: false, message: 'Terjadi kesalahan sistem saat memperbarui data.' };
  }
}

function sanitizeIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(
    new Set(ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim()))
  ).slice(0, 200);
}

/**
 * Bulk Hapus Permanen (SUPER_ADMIN ONLY) — Atomic in-transaction fetch & lock anti double-refund
 */
export async function bulkDeleteExpenses(expenseIds: string[]) {
  try {
    const admin = await verifySuperAdmin();
    if (!admin) {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const validIds = sanitizeIds(expenseIds);
    if (validIds.length === 0) {
      return { success: false, message: 'Pilih minimal 1 bon untuk dihapus.' };
    }

    const txResult = await prisma.$transaction(async (tx) => {
      const lastLedgers = await tx.$queryRaw<{ balance: any }[]>`
        SELECT balance FROM OperationalLedger ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
      `;

      const targetExpenses = await tx.expense.findMany({
        where: { id: { in: validIds } },
        include: { attachments: { select: { fileUrl: true } } },
      });

      if (targetExpenses.length === 0) {
        return null;
      }

      const foundIds = targetExpenses.map((e) => e.id);
      const paidWithBatch = targetExpenses.filter((e) => e.status === 'PAID' && e.payoutBatchId);
      let refundedCount = 0;
      let refundedTotal = 0;

      if (paidWithBatch.length > 0) {
        const currentBalance = lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;
        const totalRefund = paidWithBatch.reduce((sum, e) => sum + Number(e.amount), 0);

        await tx.operationalLedger.create({
          data: {
            type: 'TOP_UP',
            amount: totalRefund,
            balance: currentBalance + totalRefund,
            description: `Pengembalian dana (Refund) dari hapus massal (${paidWithBatch.length} bon cair)`,
            createdBy: admin.id,
          },
        });

        const refundByBatch = new Map<string, number>();
        for (const exp of paidWithBatch) {
          const bId = exp.payoutBatchId!;
          refundByBatch.set(bId, (refundByBatch.get(bId) || 0) + Number(exp.amount));
        }

        for (const [batchId, batchRefund] of refundByBatch.entries()) {
          const batch = await tx.payoutBatch.findUnique({ where: { id: batchId } });
          if (batch) {
            await tx.payoutBatch.update({
              where: { id: batchId },
              data: {
                totalAmount: Math.max(0, Number(batch.totalAmount) - batchRefund),
              },
            });
          }
        }

        refundedCount = paidWithBatch.length;
        refundedTotal = totalRefund;
      }

      await tx.expense.deleteMany({
        where: { id: { in: foundIds } },
      });

      return {
        deletedCount: foundIds.length,
        refundedCount,
        refundedTotal,
        attachmentUrls: targetExpenses.flatMap((exp) => exp.attachments.map((att) => att.fileUrl)),
      };
    });

    if (!txResult) {
      return { success: false, message: 'Data bon tidak ditemukan.' };
    }

    await safeDeleteBlobUrls(txResult.attachmentUrls);

    await logSecurityEvent({
      actorId: admin.id,
      actorRole: admin.role,
      action: 'EXPENSE_BULK_DELETED',
      targetType: 'Expense',
      details: {
        deletedCount: txResult.deletedCount,
        refundedCount: txResult.refundedCount,
        refundedTotal: txResult.refundedTotal,
      },
    });

    revalidatePath('/admin');
    revalidatePath('/admin/manage');
    revalidatePath('/admin/approval');
    revalidatePath('/admin/queue');
    revalidatePath('/admin/ledger');
    revalidatePath('/admin/report');

    const refundNote =
      txResult.refundedCount > 0
        ? ` (Saldo kas otomatis direfund Rp ${txResult.refundedTotal.toLocaleString('id-ID')} dari ${txResult.refundedCount} bon cair)`
        : '';

    return {
      success: true,
      message: `${txResult.deletedCount} data bon & bukti berhasil dihapus permanen.${refundNote}`,
    };
  } catch (error) {
    console.error('Error bulk deleting expenses:', error);
    return { success: false, message: 'Terjadi kesalahan sistem saat menghapus data secara massal.' };
  }
}

/**
 * Bulk Ubah Status Bon (SUPER_ADMIN ONLY) — Atomic in-transaction fetch & lock anti double-refund
 */
export async function bulkUpdateExpenseStatus(expenseIds: string[], newStatus: string) {
  try {
    const admin = await verifySuperAdmin();
    if (!admin) {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const validIds = sanitizeIds(expenseIds);
    if (validIds.length === 0) {
      return { success: false, message: 'Pilih minimal 1 bon untuk diubah statusnya.' };
    }

    if (!['PENDING', 'APPROVED', 'PAID', 'REJECTED'].includes(newStatus)) {
      return { success: false, message: 'Status tujuan tidak valid.' };
    }

    const txResult = await prisma.$transaction(async (tx) => {
      const lastLedgers = await tx.$queryRaw<{ balance: any }[]>`
        SELECT balance FROM OperationalLedger ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
      `;

      const targetExpenses = await tx.expense.findMany({
        where: { id: { in: validIds } },
        select: { id: true, status: true, amount: true, payoutBatchId: true },
      });

      if (targetExpenses.length === 0) {
        return null;
      }

      const foundIds = targetExpenses.map((e) => e.id);
      let refundedCount = 0;
      let refundedTotal = 0;

      if (newStatus !== 'PAID') {
        const paidWithBatch = targetExpenses.filter((e) => e.status === 'PAID' && e.payoutBatchId);

        if (paidWithBatch.length > 0) {
          const currentBalance = lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;
          const totalRefund = paidWithBatch.reduce((sum, e) => sum + Number(e.amount), 0);

          await tx.operationalLedger.create({
            data: {
              type: 'TOP_UP',
              amount: totalRefund,
              balance: currentBalance + totalRefund,
              description: `Pengembalian dana (Refund) dari ubah status massal ke ${newStatus} (${paidWithBatch.length} bon cair)`,
              createdBy: admin.id,
            },
          });

          const refundByBatch = new Map<string, number>();
          for (const exp of paidWithBatch) {
            const bId = exp.payoutBatchId!;
            refundByBatch.set(bId, (refundByBatch.get(bId) || 0) + Number(exp.amount));
          }

          for (const [batchId, batchRefund] of refundByBatch.entries()) {
            const batch = await tx.payoutBatch.findUnique({ where: { id: batchId } });
            if (batch) {
              await tx.payoutBatch.update({
                where: { id: batchId },
                data: {
                  totalAmount: Math.max(0, Number(batch.totalAmount) - batchRefund),
                },
              });
            }
          }

          refundedCount = paidWithBatch.length;
          refundedTotal = totalRefund;
        }
      }

      if (newStatus === 'APPROVED') {
        await tx.expense.updateMany({
          where: { id: { in: foundIds } },
          data: { status: 'APPROVED', payoutBatchId: null, paidAt: null },
        });
        await tx.expense.updateMany({
          where: { id: { in: foundIds }, approvedAt: null },
          data: { approvedAt: new Date(), approvedById: admin.id },
        });
      } else if (newStatus === 'PAID') {
        await tx.expense.updateMany({
          where: { id: { in: foundIds } },
          data: { status: 'PAID' },
        });
        await tx.expense.updateMany({
          where: { id: { in: foundIds }, paidAt: null },
          data: { paidAt: new Date() },
        });
      } else if (newStatus === 'PENDING') {
        await tx.expense.updateMany({
          where: { id: { in: foundIds } },
          data: {
            status: 'PENDING',
            approvedAt: null,
            approvedById: null,
            payoutBatchId: null,
            paidAt: null,
          },
        });
      } else {
        await tx.expense.updateMany({
          where: { id: { in: foundIds } },
          data: {
            status: 'REJECTED',
            payoutBatchId: null,
            paidAt: null,
          },
        });
      }

      return { updatedCount: foundIds.length, refundedCount, refundedTotal };
    });

    if (!txResult) {
      return { success: false, message: 'Data bon tidak ditemukan.' };
    }

    await logSecurityEvent({
      actorId: admin.id,
      actorRole: admin.role,
      action: 'EXPENSE_BULK_STATUS_UPDATED',
      targetType: 'Expense',
      details: {
        newStatus,
        updatedCount: txResult.updatedCount,
        refundedCount: txResult.refundedCount,
        refundedTotal: txResult.refundedTotal,
      },
    });

    revalidatePath('/admin');
    revalidatePath('/admin/manage');
    revalidatePath('/admin/approval');
    revalidatePath('/admin/queue');
    revalidatePath('/admin/ledger');
    revalidatePath('/admin/report');

    const refundNote =
      txResult.refundedCount > 0
        ? ` (Saldo kas otomatis direfund Rp ${txResult.refundedTotal.toLocaleString('id-ID')} dari ${txResult.refundedCount} bon cair)`
        : '';

    return {
      success: true,
      message: `${txResult.updatedCount} bon berhasil diubah statusnya menjadi ${newStatus}.${refundNote}`,
    };
  } catch (error) {
    console.error('Error bulk updating status:', error);
    return { success: false, message: 'Terjadi kesalahan sistem saat mengubah status secara massal.' };
  }
}

/**
 * Bulk Ubah Kategori Bon (SUPER_ADMIN ONLY)
 */
export async function bulkUpdateExpenseCategory(expenseIds: string[], categoryId: string) {
  try {
    const admin = await verifySuperAdmin();
    if (!admin) {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const validIds = sanitizeIds(expenseIds);
    if (validIds.length === 0) {
      return { success: false, message: 'Pilih minimal 1 bon untuk diubah kategorinya.' };
    }

    const cleanCategoryId = (categoryId || '').trim();
    if (!cleanCategoryId) {
      return { success: false, message: 'Kategori tujuan wajib dipilih.' };
    }

    const category = await prisma.expenseCategory.findUnique({
      where: { id: cleanCategoryId },
      select: { id: true, name: true },
    });

    if (!category) {
      return { success: false, message: 'Kategori tujuan tidak ditemukan.' };
    }

    const result = await prisma.expense.updateMany({
      where: { id: { in: validIds } },
      data: { categoryId: category.id },
    });

    await logSecurityEvent({
      actorId: admin.id,
      actorRole: admin.role,
      action: 'EXPENSE_BULK_CATEGORY_UPDATED',
      targetType: 'Expense',
      details: { categoryId: category.id, categoryName: category.name, updatedCount: result.count },
    });

    revalidatePath('/admin');
    revalidatePath('/admin/manage');
    revalidatePath('/admin/report');

    return {
      success: true,
      message: `${result.count} bon berhasil dipindahkan ke kategori "${category.name}".`,
    };
  } catch (error) {
    console.error('Error bulk updating category:', error);
    return { success: false, message: 'Terjadi kesalahan sistem saat mengubah kategori secara massal.' };
  }
}
