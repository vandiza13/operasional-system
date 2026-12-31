'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getVerifiedSession } from '@/lib/session';
import { parsePositiveAmount } from '@/lib/security';
import { logSecurityEvent } from '@/lib/audit';
import { getSystemBranchConfig, LEGACY_BRANCH_PARAM } from '@/lib/branch';

/**
 * Validasi Role Super Admin (Database-verified via getVerifiedSession)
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
 * Super Admin Menambahkan Top-Up Saldo Tunai Manual (Terisolasi per Branch)
 */
export async function addLedgerEntry(formData: FormData) {
  try {
    const [admin, branchConfig] = await Promise.all([
      verifySuperAdmin(),
      getSystemBranchConfig(),
    ]);
    if (!admin) {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const amountStr = formData.get('amount') as string;
    const description = ((formData.get('description') as string) || '').trim().slice(0, 500);
    const rawBranchParam = ((formData.get('branchId') as string | null) || '').trim();

    if (!amountStr || !description) {
      return { success: false, message: 'Harap melengkapi nominal dan deskripsi catatan kas.' };
    }

    const amount = parsePositiveAmount(amountStr);
    if (amount === null) {
      return { success: false, message: 'Nominal tidak valid (harus angka positif).' };
    }

    let targetBranchId: string | null = null;
    if (branchConfig.multiBranchEnabled) {
      if (!rawBranchParam) {
        return { success: false, message: 'Branch tujuan buku kas wajib dipilih.' };
      }
      if (rawBranchParam === LEGACY_BRANCH_PARAM) {
        targetBranchId = null;
      } else {
        const matched = branchConfig.branches.find((b) => b.id === rawBranchParam);
        if (!matched) {
          return { success: false, message: 'Branch tujuan tidak valid.' };
        }
        targetBranchId = matched.id;
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      const lastLedgers =
        targetBranchId !== null
          ? await tx.$queryRaw<{ balance: any }[]>`
              SELECT balance FROM OperationalLedger
              WHERE branchId = ${targetBranchId}
              ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
            `
          : await tx.$queryRaw<{ balance: any }[]>`
              SELECT balance FROM OperationalLedger
              WHERE branchId IS NULL
              ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
            `;
      const currentBalance = lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;
      const newBalance = currentBalance + amount;

      return tx.operationalLedger.create({
        data: {
          type: 'TOP_UP',
          amount,
          balance: newBalance,
          description,
          createdBy: admin.id,
          branchId: targetBranchId,
        },
        select: { id: true, balance: true },
      });
    });

    await logSecurityEvent({
      actorId: admin.id,
      actorRole: admin.role,
      action: 'LEDGER_ENTRY_ADDED',
      targetType: 'OperationalLedger',
      targetId: created.id,
      details: { amount, newBalance: Number(created.balance), branchId: targetBranchId },
    });

    revalidatePath('/admin');
    revalidatePath('/admin/ledger');
    revalidatePath('/admin/queue');

    return { success: true, message: 'Berhasil melakukan Top-Up saldo kas!' };
  } catch (error) {
    console.error('Error addLedgerEntry:', error);
    return { success: false, message: 'Terjadi kegagalan sistem saat mendaftarkan nilai kas.' };
  }
}

/**
 * Super Admin Menghapus Transaksi Manual di Ledger secara atomik (terisolasi per Branch + tie-breaker timestamp)
 */
export async function deleteLedgerEntry(ledgerId: string) {
  try {
    const admin = await verifySuperAdmin();
    if (!admin) {
      return { success: false, message: 'Akses ditolak. Eksekusi ini terlarang.' };
    }

    const cleanId = (ledgerId || '').trim();
    if (!cleanId) {
      return { success: false, message: 'ID transaksi kas tidak valid.' };
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const targetMeta = await tx.operationalLedger.findUnique({
        where: { id: cleanId },
        select: { branchId: true },
      });
      if (!targetMeta) {
        return { ok: false, message: 'Data Riwayat Kas tidak ditemukan.' };
      }

      const branchId = targetMeta.branchId ?? null;

      // Kunci baris saldo terbaru KHUSUS BRANCH INI untuk serialisasi penuh
      if (branchId !== null) {
        await tx.$queryRaw`
          SELECT id FROM OperationalLedger
          WHERE branchId = ${branchId}
          ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
        `;
      } else {
        await tx.$queryRaw`
          SELECT id FROM OperationalLedger
          WHERE branchId IS NULL
          ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
        `;
      }

      const ledger = await tx.operationalLedger.findUnique({
        where: { id: cleanId },
        select: { id: true, type: true, amount: true, createdAt: true, payoutBatchId: true, branchId: true },
      });

      if (!ledger) {
        return { ok: false, message: 'Data Riwayat Kas tidak ditemukan.' };
      }

      if (ledger.payoutBatchId) {
        return {
          ok: false,
          message:
            'Gagal. Kas ini adalah bukti sah pencairan Batch Laporan Bon. Reset status laporannya melalui menu "Kelola Bon".',
        };
      }

      await tx.operationalLedger.delete({ where: { id: cleanId } });

      const amount = Number(ledger.amount);
      const delta = ledger.type === 'TOP_UP' ? -amount : amount;

      // Kalkulasi ulang HANYA untuk baris di branch yang sama
      if (branchId !== null) {
        await tx.$executeRaw`
          UPDATE OperationalLedger
          SET balance = balance + ${delta}
          WHERE branchId = ${branchId}
            AND (createdAt > ${ledger.createdAt}
                 OR (createdAt = ${ledger.createdAt} AND id > ${ledger.id}))
        `;
      } else {
        await tx.$executeRaw`
          UPDATE OperationalLedger
          SET balance = balance + ${delta}
          WHERE branchId IS NULL
            AND (createdAt > ${ledger.createdAt}
                 OR (createdAt = ${ledger.createdAt} AND id > ${ledger.id}))
        `;
      }

      return { ok: true, message: 'Entri kas berhasil dihapus permanen.', deletedAmount: amount, delta, branchId };
    });

    if (!outcome.ok) {
      return { success: false, message: outcome.message };
    }

    await logSecurityEvent({
      actorId: admin.id,
      actorRole: admin.role,
      action: 'LEDGER_ENTRY_DELETED',
      targetType: 'OperationalLedger',
      targetId: cleanId,
      details: {
        deletedAmount: outcome.deletedAmount,
        balanceDelta: outcome.delta,
        branchId: outcome.branchId,
      },
    });

    revalidatePath('/admin');
    revalidatePath('/admin/ledger');
    revalidatePath('/admin/queue');

    return { success: true, message: outcome.message };
  } catch (error) {
    console.error('Error deleteLedgerEntry:', error);
    return { success: false, message: 'Sistem mengalami error saat menghapus catatan kas.' };
  }
}

/**
 * Super Admin Mengedit Transaksi Manual di Ledger secara atomik (terisolasi per Branch + tie-breaker timestamp)
 */
export async function updateLedgerEntry(formData: FormData) {
  try {
    const admin = await verifySuperAdmin();
    if (!admin) {
      return { success: false, message: 'Akses ditolak.' };
    }

    const id = (formData.get('id') as string)?.trim();
    const amountStr = formData.get('amount') as string;
    const description = ((formData.get('description') as string) || '').trim().slice(0, 500);

    if (!id || !amountStr || !description) {
      return { success: false, message: 'Data tidak lengkap.' };
    }

    const amount = parsePositiveAmount(amountStr);
    if (amount === null) {
      return { success: false, message: 'Nominal tidak valid.' };
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const targetMeta = await tx.operationalLedger.findUnique({
        where: { id },
        select: { branchId: true },
      });
      if (!targetMeta) {
        return { ok: false, message: 'Data Riwayat Kas tidak ditemukan.' };
      }

      const branchId = targetMeta.branchId ?? null;

      if (branchId !== null) {
        await tx.$queryRaw`
          SELECT id FROM OperationalLedger
          WHERE branchId = ${branchId}
          ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
        `;
      } else {
        await tx.$queryRaw`
          SELECT id FROM OperationalLedger
          WHERE branchId IS NULL
          ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
        `;
      }

      const ledger = await tx.operationalLedger.findUnique({
        where: { id },
        select: { id: true, type: true, amount: true, balance: true, createdAt: true, payoutBatchId: true, branchId: true },
      });

      if (!ledger) {
        return { ok: false, message: 'Data Riwayat Kas tidak ditemukan.' };
      }

      if (ledger.payoutBatchId) {
        return {
          ok: false,
          message: 'Kas hasil pencairan Bon otomatis tidak bisa diubah dari halaman ini.',
        };
      }

      const oldAmount = Number(ledger.amount);
      const delta = ledger.type === 'TOP_UP' ? amount - oldAmount : oldAmount - amount;

      await tx.operationalLedger.update({
        where: { id },
        data: {
          amount,
          description,
          balance: Number(ledger.balance) + delta,
        },
      });

      if (branchId !== null) {
        await tx.$executeRaw`
          UPDATE OperationalLedger
          SET balance = balance + ${delta}
          WHERE branchId = ${branchId}
            AND (createdAt > ${ledger.createdAt}
                 OR (createdAt = ${ledger.createdAt} AND id > ${ledger.id}))
        `;
      } else {
        await tx.$executeRaw`
          UPDATE OperationalLedger
          SET balance = balance + ${delta}
          WHERE branchId IS NULL
            AND (createdAt > ${ledger.createdAt}
                 OR (createdAt = ${ledger.createdAt} AND id > ${ledger.id}))
        `;
      }

      return { ok: true, message: 'Perubahan riwayat kas berhasil direkam!', oldAmount, newAmount: amount, delta, branchId };
    });

    if (!outcome.ok) {
      return { success: false, message: outcome.message };
    }

    await logSecurityEvent({
      actorId: admin.id,
      actorRole: admin.role,
      action: 'LEDGER_ENTRY_UPDATED',
      targetType: 'OperationalLedger',
      targetId: id,
      details: {
        oldAmount: outcome.oldAmount,
        newAmount: outcome.newAmount,
        balanceDelta: outcome.delta,
        branchId: outcome.branchId,
      },
    });

    revalidatePath('/admin');
    revalidatePath('/admin/ledger');
    revalidatePath('/admin/queue');

    return { success: true, message: outcome.message };
  } catch (error) {
    console.error('Error updateLedgerEntry:', error);
    return { success: false, message: 'Terjadi kegagalan saat mengedit nilai kas.' };
  }
}
