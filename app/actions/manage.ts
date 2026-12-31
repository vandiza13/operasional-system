'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getVerifiedSession } from '@/lib/session';
import { del } from '@vercel/blob';
import { isValidBlobUrl, parsePositiveAmount } from '@/lib/security';
import { logSecurityEvent } from '@/lib/audit';
import { acquireBranchLedgerLock, getSystemBranchConfig, LEGACY_BRANCH_PARAM } from '@/lib/branch';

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
 * Refund atomik ke Buku Kas KHUSUS branch asal bon (kunci FOR UPDATE per branchId).
 */
async function refundToBranchLedger(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  branchId: string | null,
  refundAmount: number,
  description: string,
  adminId: string
) {
  const currentBalance = await acquireBranchLedgerLock(tx, branchId);

  await tx.operationalLedger.create({
    data: {
      type: 'TOP_UP',
      amount: refundAmount,
      balance: currentBalance + refundAmount,
      description,
      createdBy: adminId,
      branchId,
    },
  });
}

/**
 * Hapus Expense secara permanen (SUPER_ADMIN ONLY) — Atomic in-transaction lookup & per-branch refund lock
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
      const expense = await tx.expense.findUnique({
        where: { id: cleanId },
        include: { attachments: { select: { fileUrl: true } } },
      });

      if (!expense) {
        return null;
      }

      if (expense.status === 'PAID' && expense.payoutBatchId) {
        const refundAmount = Number(expense.amount);
        await refundToBranchLedger(
          tx,
          expense.branchId ?? null,
          refundAmount,
          'Pengembalian dana (Refund) akibat penghapusan permanen bon cair',
          admin.id
        );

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
        branchId: expense.branchId ?? null,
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
      details: {
        previousStatus: deletedInfo.previousStatus,
        amount: deletedInfo.amount,
        branchId: deletedInfo.branchId,
      },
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
 * Update Data Expense (SUPER_ADMIN ONLY) — Strict amount validation + atomic per-branch refund lock
 */
export async function updateExpenseRecord(formData: FormData) {
  try {
    const [admin, branchConfig] = await Promise.all([
      verifySuperAdmin(),
      getSystemBranchConfig(),
    ]);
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
    const rawBranchParam = formData.get('branchId') as string | null;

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

    let nextBranchId: string | null | undefined = undefined;
    if (rawBranchParam !== null) {
      const cleaned = rawBranchParam.trim();
      if (cleaned === '' || cleaned === LEGACY_BRANCH_PARAM) {
        nextBranchId = null;
      } else {
        const matched = branchConfig.branches.find((b) => b.id === cleaned);
        if (!matched) {
          return { success: false, message: 'Branch tujuan tidak valid.' };
        }
        nextBranchId = matched.id;
      }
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

    const outcome = await prisma.$transaction(async (tx) => {
      const oldExpense = await tx.expense.findUnique({ where: { id } });
      if (!oldExpense) return { ok: false, message: 'Data tidak ditemukan.' };

      const updateData = { ...baseUpdateData };
      const effectiveStatus = updateData.status ?? oldExpense.status;

      // Jangan izinkan pindah branch pada bon yang tetap berstatus PAID agar histori kas branch tidak timpang
      if (
        nextBranchId !== undefined &&
        nextBranchId !== (oldExpense.branchId ?? null) &&
        oldExpense.status === 'PAID' &&
        effectiveStatus === 'PAID'
      ) {
        return {
          ok: false,
          message:
            'Bon berstatus PAID tidak dapat dipindahkan branch-nya. Ubah status ke PENDING/APPROVED dulu agar dana dikembalikan ke kas branch asal.',
        };
      }

      // Jangan izinkan mengubah nominal bon PAID secara langsung agar buku kas & payout batch tetap sinkron 100%
      if (
        oldExpense.status === 'PAID' &&
        effectiveStatus === 'PAID' &&
        Math.abs(amount - Number(oldExpense.amount)) > 0.001
      ) {
        return {
          ok: false,
          message:
            'Nominal bon berstatus PAID tidak dapat diubah langsung. Ubah status ke APPROVED/PENDING dulu agar dana direfund ke kas branch asal, lalu koreksi dan cairkan ulang.',
        };
      }

      if (oldExpense.status === 'PAID' && updateData.status && updateData.status !== 'PAID') {
        if (oldExpense.payoutBatchId) {
          const refundAmount = Number(oldExpense.amount);
          await refundToBranchLedger(
            tx,
            oldExpense.branchId ?? null,
            refundAmount,
            'Pengembalian dana (Refund) akibat pembatalan bon cair',
            admin.id
          );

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

      if (nextBranchId !== undefined) {
        updateData.branchId = nextBranchId;
      }

      await tx.expense.update({
        where: { id },
        data: updateData,
      });

      return {
        ok: true,
        previousStatus: oldExpense.status,
        newStatus: effectiveStatus,
        previousAmount: Number(oldExpense.amount),
        newAmount: amount,
        branchId: nextBranchId !== undefined ? nextBranchId : oldExpense.branchId ?? null,
      };
    });

    if (!outcome.ok) {
      return { success: false, message: outcome.message || 'Data tidak ditemukan.' };
    }

    await logSecurityEvent({
      actorId: admin.id,
      actorRole: admin.role,
      action: 'EXPENSE_UPDATED',
      targetType: 'Expense',
      targetId: id,
      details: {
        previousStatus: outcome.previousStatus,
        newStatus: outcome.newStatus,
        previousAmount: outcome.previousAmount,
        newAmount: outcome.newAmount,
        branchId: outcome.branchId,
      },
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
 * Bulk Hapus Permanen (SUPER_ADMIN ONLY) — Atomic per-branch refund lock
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
        // Kelompokkan refund per branchId agar setiap branch menerima pengembalian kasnya sendiri
        const refundByBranch = new Map<string | null, { total: number; count: number }>();
        for (const exp of paidWithBatch) {
          const bKey = exp.branchId ?? null;
          const prev = refundByBranch.get(bKey);
          if (prev) {
            prev.total += Number(exp.amount);
            prev.count += 1;
          } else {
            refundByBranch.set(bKey, { total: Number(exp.amount), count: 1 });
          }
        }

        const sortedBranchEntries = Array.from(refundByBranch.entries()).sort(([a], [b]) =>
          (a ?? '').localeCompare(b ?? '')
        );

        for (const [branchId, info] of sortedBranchEntries) {
          await refundToBranchLedger(
            tx,
            branchId,
            info.total,
            `Pengembalian dana (Refund) dari hapus massal (${info.count} bon cair)`,
            admin.id
          );
          refundedTotal += info.total;
          refundedCount += info.count;
        }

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
 * Bulk Ubah Status Bon (SUPER_ADMIN ONLY) — Atomic per-branch refund lock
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
      const targetExpenses = await tx.expense.findMany({
        where: { id: { in: validIds } },
        select: { id: true, status: true, amount: true, payoutBatchId: true, branchId: true },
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
          const refundByBranch = new Map<string | null, { total: number; count: number }>();
          for (const exp of paidWithBatch) {
            const bKey = exp.branchId ?? null;
            const prev = refundByBranch.get(bKey);
            if (prev) {
              prev.total += Number(exp.amount);
              prev.count += 1;
            } else {
              refundByBranch.set(bKey, { total: Number(exp.amount), count: 1 });
            }
          }

          const sortedBranchEntries = Array.from(refundByBranch.entries()).sort(([a], [b]) =>
            (a ?? '').localeCompare(b ?? '')
          );

          for (const [branchId, info] of sortedBranchEntries) {
            await refundToBranchLedger(
              tx,
              branchId,
              info.total,
              `Pengembalian dana (Refund) dari ubah status massal ke ${newStatus} (${info.count} bon cair)`,
              admin.id
            );
            refundedTotal += info.total;
            refundedCount += info.count;
          }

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
