'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getVerifiedSession } from '@/lib/session';
import { del } from '@vercel/blob';

/**
 * Validasi Role Super Admin
 */
async function verifySuperAdmin() {
    try {
        const session = await getVerifiedSession();
        if (!session || session.userRole !== 'SUPER_ADMIN') return null;

        return { id: session.userId, role: session.userRole };
    } catch (error) {
        return null;
    }
}

/**
 * Hapus Expense secara permanen (hanya untuk SUPER_ADMIN)
 */
export async function deleteExpensePermanent(expenseId: string) {
    try {
        const admin = await verifySuperAdmin();
        if (!admin) {
            return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
        }

        if (!expenseId) {
            return { success: false, message: 'ID Klaim tidak valid.' };
        }

        // [UBAH] 1. Ambil data expense beserta daftar URL attachment-nya
        const expense = await prisma.expense.findUnique({
            where: { id: expenseId },
            include: { attachments: true } // Wajib di-include agar URL file terbaca
        });

        if (!expense) {
            return { success: false, message: 'Data klaim tidak ditemukan.' };
        }

        // 2. Hapus data dari Database + refund saldo otomatis jika bon berstatus PAID & terhubung PayoutBatch
        await prisma.$transaction(async (tx) => {
            if (expense.status === 'PAID' && expense.payoutBatchId) {
                const lastLedgers = await tx.$queryRaw<{ balance: any }[]>`SELECT balance FROM OperationalLedger ORDER BY createdAt DESC LIMIT 1 FOR UPDATE`;
                const currentBalance = lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;
                const refundAmount = Number(expense.amount);

                await tx.operationalLedger.create({
                    data: {
                        type: 'TOP_UP',
                        amount: refundAmount,
                        balance: currentBalance + refundAmount,
                        description: `Pengembalian dana (Refund) akibat penghapusan permanen bon cair`,
                        createdBy: admin.id
                    }
                });

                const batch = await tx.payoutBatch.findUnique({ where: { id: expense.payoutBatchId } });
                if (batch) {
                    await tx.payoutBatch.update({
                        where: { id: expense.payoutBatchId },
                        data: {
                            totalAmount: Math.max(0, Number(batch.totalAmount) - refundAmount)
                        }
                    });
                }
            }

            await tx.expense.delete({
                where: { id: expenseId }
            });
        });

        // 3. [BARU] Bersihkan file fisik di Vercel Blob
        if (expense.attachments && expense.attachments.length > 0) {
            // Saring hanya URL yang di-hosting di Vercel Blob
            const blobUrlsToDelete = expense.attachments
                .map(att => att.fileUrl)
                .filter(url => url.includes('blob.vercel-storage.com'));

            // Jika ada file yang perlu dihapus, eksekusi penghapusan massal
            if (blobUrlsToDelete.length > 0) {
                try {
                    await del(blobUrlsToDelete);
                    console.log('âœ… Berhasil menyapu bersih file sampah dari Vercel Blob:', blobUrlsToDelete.length, 'file');
                } catch (blobErr) {
                    console.error('âš ï¸ Peringatan: Gagal menghapus file dari Vercel Blob (mungkin sudah terhapus):', blobErr);
                    // Kita tidak me-return error ke user karena data di DB sudah berhasil dihapus
                }
            }
        }

        revalidatePath('/admin');
        revalidatePath('/admin/manage');
        revalidatePath('/admin/approval');
        revalidatePath('/admin/queue');

        return { success: true, message: 'Data klaim dan file bukti berhasil dihapus permanen.' };
    } catch (error) {
        console.error('Error deleting expense:', error);
        return { success: false, message: 'Terjadi kesalahan sistem saat menghapus data.' };
    }
}

/**
 * Update Data Expense (hanya untuk SUPER_ADMIN)
 */
export async function updateExpenseRecord(formData: FormData) {
    try {
        const admin = await verifySuperAdmin();
        if (!admin) {
            return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
        }

        const id = formData.get('id') as string;
        const categoryId = formData.get('categoryId') as string;
        const description = formData.get('description') as string;
        const amountStr = formData.get('amount') as string;
        const kmBeforeStr = formData.get('kmBefore') as string;
        const kmAfterStr = formData.get('kmAfter') as string;
        const status = formData.get('status') as string;
        
        // [BARU] Menangkap data Nopol Kendaraan dari form edit Admin
        const vehiclePlate = formData.get('vehiclePlate') as string | null;

        if (!id || !amountStr) {
            return { success: false, message: 'Data tidak lengkap.' };
        }

        const updateData: any = {
            amount: parseFloat(amountStr),
            description: description,
        };

        if (categoryId) updateData.categoryId = categoryId;

        const oldExpense = await prisma.expense.findUnique({ where: { id } });
        if (!oldExpense) {
            return { success: false, message: 'Data tidak ditemukan.' };
        }

        // Status update
        if (status && ['PENDING', 'APPROVED', 'PAID', 'REJECTED'].includes(status)) {
            updateData.status = status;
        }

        // KM Update
        if (kmBeforeStr) {
            updateData.kmBefore = parseInt(kmBeforeStr, 10);
        } else {
            updateData.kmBefore = null; // allow clearing
        }

        if (kmAfterStr) {
            updateData.kmAfter = parseInt(kmAfterStr, 10);
        } else {
            updateData.kmAfter = null; // allow clearing
        }

        // [BARU] Menyimpan data Plat Nomor ke Database
        if (vehiclePlate !== null) {
            // Jika kosong/dihapus, set ke null. Jika ada isi, jadikan huruf besar (Uppercase)
            updateData.vehiclePlate = vehiclePlate.trim() === '' ? null : vehiclePlate.trim().toUpperCase();
        }

        await prisma.$transaction(async (tx) => {
            // [KOREKSI SALDO OTOMATIS]
            // Jika bon yang tadinya SUDAH CAIR (PAID) dikembalikan ke status lain (misal APPROVED/PENDING)
            if (oldExpense.status === 'PAID' && updateData.status && updateData.status !== 'PAID') {
                if (oldExpense.payoutBatchId) {
                    // 1. Kunci dan ambil saldo terakhir
                    const lastLedgers = await tx.$queryRaw<{balance: any}[]>`SELECT balance FROM OperationalLedger ORDER BY createdAt DESC LIMIT 1 FOR UPDATE`;
                    const currentBalance = lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;
                    const refundAmount = Number(oldExpense.amount);
                    const newBalance = currentBalance + refundAmount;
            
                    // 2. Tambah saldo (Refund)
                    await tx.operationalLedger.create({
                        data: {
                            type: 'TOP_UP',
                            amount: refundAmount,
                            balance: newBalance,
                            description: `Pengembalian dana (Refund) akibat pembatalan bon cair`,
                            createdBy: admin.id
                        }
                    });
            
                    // 3. Kurangi nominal di batch pencairan yang lama
                    const batch = await tx.payoutBatch.findUnique({ where: { id: oldExpense.payoutBatchId } });
                    if (batch) {
                        await tx.payoutBatch.update({
                            where: { id: oldExpense.payoutBatchId },
                            data: {
                                totalAmount: Number(batch.totalAmount) - refundAmount
                            }
                        });
                    }
                    
                    // 4. Putuskan hubungan bon dengan batch lama
                    updateData.payoutBatchId = null;
                }
            }

            // Eksekusi pembaruan data bon
            await tx.expense.update({
                where: { id },
                data: updateData
            });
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

/**
 * Helper: Sanitasi array ID expense
 */
function sanitizeIds(ids: unknown): string[] {
    if (!Array.isArray(ids)) return [];
    return Array.from(
        new Set(ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
    );
}

/**
 * Bulk Hapus Permanen (hanya untuk SUPER_ADMIN)
 * Otomatis refund saldo & sesuaikan PayoutBatch jika ada bon PAID yang ikut terhapus,
 * lalu sapu bersih file fisik di Vercel Blob.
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

        const targetExpenses = await prisma.expense.findMany({
            where: { id: { in: validIds } },
            include: { attachments: true }
        });

        if (targetExpenses.length === 0) {
            return { success: false, message: 'Data bon tidak ditemukan.' };
        }

        const foundIds = targetExpenses.map((e) => e.id);
        let refundedCount = 0;
        let refundedTotal = 0;

        await prisma.$transaction(async (tx) => {
            const paidWithBatch = targetExpenses.filter((e) => e.status === 'PAID' && e.payoutBatchId);

            if (paidWithBatch.length > 0) {
                const lastLedgers = await tx.$queryRaw<{ balance: any }[]>`SELECT balance FROM OperationalLedger ORDER BY createdAt DESC LIMIT 1 FOR UPDATE`;
                const currentBalance = lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;
                const totalRefund = paidWithBatch.reduce((sum, e) => sum + Number(e.amount), 0);

                await tx.operationalLedger.create({
                    data: {
                        type: 'TOP_UP',
                        amount: totalRefund,
                        balance: currentBalance + totalRefund,
                        description: `Pengembalian dana (Refund) dari hapus massal (${paidWithBatch.length} bon cair)`,
                        createdBy: admin.id
                    }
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
                                totalAmount: Math.max(0, Number(batch.totalAmount) - batchRefund)
                            }
                        });
                    }
                }

                refundedCount = paidWithBatch.length;
                refundedTotal = totalRefund;
            }

            await tx.expense.deleteMany({
                where: { id: { in: foundIds } }
            });
        });

        // Bersihkan seluruh file foto di Vercel Blob
        const blobUrlsToDelete = targetExpenses
            .flatMap((exp) => exp.attachments.map((att) => att.fileUrl))
            .filter((url) => url.includes('blob.vercel-storage.com'));

        if (blobUrlsToDelete.length > 0) {
            try {
                await del(blobUrlsToDelete);
            } catch (blobErr) {
                console.error('Peringatan: Gagal menghapus sebagian file dari Vercel Blob:', blobErr);
            }
        }

        revalidatePath('/admin');
        revalidatePath('/admin/manage');
        revalidatePath('/admin/approval');
        revalidatePath('/admin/queue');
        revalidatePath('/admin/ledger');
        revalidatePath('/admin/report');

        const refundNote = refundedCount > 0
            ? ` (Saldo kas otomatis direfund Rp ${refundedTotal.toLocaleString('id-ID')} dari ${refundedCount} bon cair)`
            : '';

        return {
            success: true,
            message: `${foundIds.length} data bon & bukti berhasil dihapus permanen.${refundNote}`
        };
    } catch (error) {
        console.error('Error bulk deleting expenses:', error);
        return { success: false, message: 'Terjadi kesalahan sistem saat menghapus data secara massal.' };
    }
}

/**
 * Bulk Ubah Status Bon (hanya untuk SUPER_ADMIN)
 * Otomatis refund saldo kas jika ada bon PAID yang dikembalikan ke status lain.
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

        const targetExpenses = await prisma.expense.findMany({
            where: { id: { in: validIds } },
            select: { id: true, status: true, amount: true, payoutBatchId: true }
        });

        if (targetExpenses.length === 0) {
            return { success: false, message: 'Data bon tidak ditemukan.' };
        }

        const foundIds = targetExpenses.map((e) => e.id);
        let refundedCount = 0;
        let refundedTotal = 0;

        await prisma.$transaction(async (tx) => {
            if (newStatus !== 'PAID') {
                const paidWithBatch = targetExpenses.filter((e) => e.status === 'PAID' && e.payoutBatchId);

                if (paidWithBatch.length > 0) {
                    const lastLedgers = await tx.$queryRaw<{ balance: any }[]>`SELECT balance FROM OperationalLedger ORDER BY createdAt DESC LIMIT 1 FOR UPDATE`;
                    const currentBalance = lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;
                    const totalRefund = paidWithBatch.reduce((sum, e) => sum + Number(e.amount), 0);

                    await tx.operationalLedger.create({
                        data: {
                            type: 'TOP_UP',
                            amount: totalRefund,
                            balance: currentBalance + totalRefund,
                            description: `Pengembalian dana (Refund) dari ubah status massal ke ${newStatus} (${paidWithBatch.length} bon cair)`,
                            createdBy: admin.id
                        }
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
                                    totalAmount: Math.max(0, Number(batch.totalAmount) - batchRefund)
                                }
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
                    data: { status: 'APPROVED', payoutBatchId: null, paidAt: null }
                });
                await tx.expense.updateMany({
                    where: { id: { in: foundIds }, approvedAt: null },
                    data: { approvedAt: new Date(), approvedById: admin.id }
                });
            } else if (newStatus === 'PAID') {
                await tx.expense.updateMany({
                    where: { id: { in: foundIds } },
                    data: { status: 'PAID' }
                });
                await tx.expense.updateMany({
                    where: { id: { in: foundIds }, paidAt: null },
                    data: { paidAt: new Date() }
                });
            } else if (newStatus === 'PENDING') {
                await tx.expense.updateMany({
                    where: { id: { in: foundIds } },
                    data: {
                        status: 'PENDING',
                        approvedAt: null,
                        approvedById: null,
                        payoutBatchId: null,
                        paidAt: null
                    }
                });
            } else {
                // REJECTED
                await tx.expense.updateMany({
                    where: { id: { in: foundIds } },
                    data: {
                        status: 'REJECTED',
                        payoutBatchId: null,
                        paidAt: null
                    }
                });
            }
        });

        revalidatePath('/admin');
        revalidatePath('/admin/manage');
        revalidatePath('/admin/approval');
        revalidatePath('/admin/queue');
        revalidatePath('/admin/ledger');
        revalidatePath('/admin/report');

        const refundNote = refundedCount > 0
            ? ` (Saldo kas otomatis direfund Rp ${refundedTotal.toLocaleString('id-ID')} dari ${refundedCount} bon cair)`
            : '';

        return {
            success: true,
            message: `${foundIds.length} bon berhasil diubah statusnya menjadi ${newStatus}.${refundNote}`
        };
    } catch (error) {
        console.error('Error bulk updating status:', error);
        return { success: false, message: 'Terjadi kesalahan sistem saat mengubah status secara massal.' };
    }
}

/**
 * Bulk Ubah Kategori Bon (hanya untuk SUPER_ADMIN)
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

        if (!categoryId) {
            return { success: false, message: 'Kategori tujuan wajib dipilih.' };
        }

        const category = await prisma.expenseCategory.findUnique({
            where: { id: categoryId },
            select: { id: true, name: true }
        });

        if (!category) {
            return { success: false, message: 'Kategori tujuan tidak ditemukan.' };
        }

        const result = await prisma.expense.updateMany({
            where: { id: { in: validIds } },
            data: { categoryId: category.id }
        });

        revalidatePath('/admin');
        revalidatePath('/admin/manage');
        revalidatePath('/admin/report');

        return {
            success: true,
            message: `${result.count} bon berhasil dipindahkan ke kategori "${category.name}".`
        };
    } catch (error) {
        console.error('Error bulk updating category:', error);
        return { success: false, message: 'Terjadi kesalahan sistem saat mengubah kategori secara massal.' };
    }
}
