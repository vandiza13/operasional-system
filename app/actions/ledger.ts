'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getVerifiedSession } from '@/lib/session';
import { parsePositiveAmount } from '@/lib/security';
import { logSecurityEvent } from '@/lib/audit';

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
 * Super Admin Menambahkan Top-Up Saldo Tunai Manual
 */
export async function addLedgerEntry(formData: FormData) {
  try {
    const admin = await verifySuperAdmin();
    if (!admin) {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const amountStr = formData.get('amount') as string;
    const description = ((formData.get('description') as string) || '').trim().slice(0, 500);

    if (!amountStr || !description) {
      return { success: false, message: 'Harap melengkapi nominal dan deskripsi catatan kas.' };
    }

    const amount = parsePositiveAmount(amountStr);
    if (amount === null) {
      return { success: false, message: 'Nominal tidak valid (harus angka positif).' };
    }

    const created = await prisma.$transaction(async (tx) => {
      const lastLedgers = await tx.$queryRaw<{ balance: any }[]>`
        SELECT balance FROM OperationalLedger ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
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
      details: { amount, newBalance: Number(created.balance) },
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
 * Super Admin Menghapus Transaksi Manual di Ledger secara atomik (dengan lock & tie-breaker timestamp)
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
      // Kunci baris saldo terbaru untuk serialisasi penuh dengan pencairan/top-up lain
      await tx.$queryRaw`SELECT id FROM OperationalLedger ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE`;

      const ledger = await tx.operationalLedger.findUnique({
        where: { id: cleanId },
        select: { id: true, type: true, amount: true, createdAt: true, payoutBatchId: true },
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

      // Tie-breaker (createdAt, id) mencegah terlewatnya entri pada milidetik yang sama
      await tx.$executeRaw`
        UPDATE OperationalLedger
        SET balance = balance + ${delta}
        WHERE createdAt > ${ledger.createdAt}
           OR (createdAt = ${ledger.createdAt} AND id > ${ledger.id})
      `;

      return { ok: true, message: 'Entri kas berhasil dihapus permanen.', deletedAmount: amount, delta };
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
      details: { deletedAmount: outcome.deletedAmount, balanceDelta: outcome.delta },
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
 * Super Admin Mengedit Transaksi Manual di Ledger secara atomik (dengan lock & tie-breaker timestamp)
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
      // Kunci baris saldo terbaru untuk serialisasi penuh dengan transaksi lain
      await tx.$queryRaw`SELECT id FROM OperationalLedger ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE`;

      const ledger = await tx.operationalLedger.findUnique({
        where: { id },
        select: { id: true, type: true, amount: true, balance: true, createdAt: true, payoutBatchId: true },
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

      await tx.$executeRaw`
        UPDATE OperationalLedger
        SET balance = balance + ${delta}
        WHERE createdAt > ${ledger.createdAt}
           OR (createdAt = ${ledger.createdAt} AND id > ${ledger.id})
      `;

      return { ok: true, message: 'Perubahan riwayat kas berhasil direkam!', oldAmount, newAmount: amount, delta };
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
      details: { oldAmount: outcome.oldAmount, newAmount: outcome.newAmount, balanceDelta: outcome.delta },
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
