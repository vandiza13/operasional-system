// app/actions/admin.ts

'use server'

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';
import { ExpenseStatus, TransactionType } from '@prisma/client';
import { getVerifiedSession } from '@/lib/session';
import { parsePositiveAmount } from '@/lib/security';
import { generateSecureTempPassword } from '@/lib/password';
import { logSecurityEvent } from '@/lib/audit';
import { formatMonthLabelID, getCurrentMonthWIB, getMonthRangeWIB } from '@/lib/date-wib';
import { acquireBranchLedgerLock, getSystemBranchConfig, LEGACY_BRANCH_LABEL, LEGACY_BRANCH_PARAM } from '@/lib/branch';

/**
 * Cek apakah masih ada bon PENDING pada bulan kalender WIB yang lebih lama dari bon target.
 * Berlaku global lintas branch (termasuk data Pusat / Sebelum Multi-Branch) agar tidak ada bon
 * bulan lalu yang terlewat di cabang mana pun sebelum bulan baru diproses.
 */
async function findOlderPendingMonthInfo(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  targetExpenseDate: Date,
  multiBranchEnabled: boolean
): Promise<{ monthLabel: string; branchLabel: string | null } | null> {
  const targetMonthKey = getCurrentMonthWIB(targetExpenseDate);
  const { startDate: targetMonthStart } = getMonthRangeWIB(targetMonthKey);

  const olderPending = await tx.expense.findFirst({
    where: {
      status: ExpenseStatus.PENDING,
      expenseDate: { lt: targetMonthStart },
    },
    orderBy: { expenseDate: 'asc' },
    select: {
      expenseDate: true,
      branchId: true,
      branch: { select: { name: true } },
    },
  });

  if (!olderPending) return null;
  const monthLabel = formatMonthLabelID(getCurrentMonthWIB(olderPending.expenseDate));
  const branchLabel = multiBranchEnabled
    ? (olderPending.branch?.name ?? LEGACY_BRANCH_LABEL)
    : null;
  return { monthLabel, branchLabel };
}

// ============================================================================
// 1. FUNGSI PERSETUJUAN (VERIFIKASI SATU PER SATU — ATOMIC PENDING & URUT BULAN)
// ============================================================================

export async function approveReimbursement(formData: FormData) {
  const id = (formData.get('id') as string)?.trim();
  const newAmountRaw = formData.get('amount') as string | null;

  if (!id) {
    return { success: false, message: 'ID laporan tidak valid.' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }

    let validatedAmount: number | undefined = undefined;
    if (newAmountRaw !== null && newAmountRaw.trim() !== '') {
      const parsed = parsePositiveAmount(newAmountRaw);
      if (parsed === null) {
        return { success: false, message: 'Nominal koreksi tidak valid (harus lebih dari Rp 0).' };
      }
      validatedAmount = parsed;
    }

    const branchConfig = await getSystemBranchConfig();

    const outcome = await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          amount: true,
          userId: true,
          expenseDate: true,
          branchId: true,
          user: { select: { name: true } },
        },
      });

      if (!expense || expense.status !== ExpenseStatus.PENDING) {
        return { ok: false as const, message: 'Laporan tidak ditemukan atau sudah diproses sebelumnya.' };
      }

      // Kunci tutup buku berurutan global (termasuk bon bulan lalu di branch lain / Pusat)
      const olderInfo = await findOlderPendingMonthInfo(
        tx,
        expense.expenseDate,
        branchConfig.multiBranchEnabled
      );
      if (olderInfo) {
        const branchSuffix = olderInfo.branchLabel ? ` (${olderInfo.branchLabel})` : '';
        return {
          ok: false as const,
          message: `Terkunci: Masih ada laporan pending di bulan ${olderInfo.monthLabel}${branchSuffix}. Selesaikan verifikasi bulan tersebut terlebih dahulu.`,
        };
      }

      // Atomic state transition: ONLY approve if currently PENDING (prevents re-approving PAID claims)
      const updated = await tx.expense.updateMany({
        where: { id, status: ExpenseStatus.PENDING },
        data: {
          status: ExpenseStatus.APPROVED,
          approvedAt: new Date(),
          approvedById: session.userId,
          ...(validatedAmount !== undefined ? { amount: validatedAmount } : {}),
        },
      });

      if (updated.count !== 1) {
        return { ok: false as const, message: 'Laporan tidak ditemukan atau sudah diproses sebelumnya.' };
      }

      const originalAmount = Number(expense.amount);
      const finalAmount = validatedAmount !== undefined ? validatedAmount : originalAmount;

      return {
        ok: true as const,
        message: 'Laporan berhasil disetujui.',
        audit: {
          technicianId: expense.userId,
          technicianName: expense.user?.name ?? null,
          originalAmount,
          finalAmount,
          amountCorrected: validatedAmount !== undefined && validatedAmount !== originalAmount,
          branchId: expense.branchId,
        },
      };
    });

    if (!outcome.ok) {
      return { success: false, message: outcome.message };
    }

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'EXPENSE_APPROVED',
      targetType: 'Expense',
      targetId: id,
      details: outcome.audit,
    });

    revalidatePath('/admin');
    revalidatePath('/admin/approval');
    revalidatePath('/admin/queue');
    return { success: true, message: outcome.message };
  } catch (error) {
    console.error('Failed to approve:', error);
    return { success: false, message: 'Gagal menyetujui laporan.' };
  }
}

export async function batchApproveReimbursements(expenseIds: string[]) {
  if (!Array.isArray(expenseIds) || expenseIds.length === 0) {
    return { success: false, message: 'Pilih minimal 1 laporan untuk disetujui.' };
  }

  const cleanIds = Array.from(
    new Set(
      expenseIds
        .filter((id): id is string => typeof id === 'string')
        .map((id) => id.trim())
        .filter((id) => id.length > 0)
    )
  );

  if (cleanIds.length === 0) {
    return { success: false, message: 'ID laporan yang dipilih tidak valid.' };
  }
  if (cleanIds.length > 50) {
    return { success: false, message: 'Maksimal 50 laporan dapat disetujui dalam satu batch.' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }

    const branchConfig = await getSystemBranchConfig();

    const outcome = await prisma.$transaction(async (tx) => {
      const pendingExpenses = await tx.expense.findMany({
        where: {
          id: { in: cleanIds },
          status: ExpenseStatus.PENDING,
        },
        select: {
          id: true,
          amount: true,
          expenseDate: true,
          branchId: true,
          userId: true,
        },
      });

      if (pendingExpenses.length === 0) {
        return { ok: false as const, message: 'Tidak ada laporan pending yang valid untuk disetujui.' };
      }

      if (pendingExpenses.length !== cleanIds.length) {
        return {
          ok: false as const,
          message: 'Sebagian laporan sudah diproses sebelumnya. Silakan muat ulang halaman lalu coba lagi.',
        };
      }

      // Validasi kunci tutup buku berurutan global terhadap bon dengan tanggal terbaru di batch
      let newestExpenseDate = pendingExpenses[0].expenseDate;
      for (const exp of pendingExpenses) {
        if (exp.expenseDate > newestExpenseDate) {
          newestExpenseDate = exp.expenseDate;
        }
      }

      const olderInfo = await findOlderPendingMonthInfo(
        tx,
        newestExpenseDate,
        branchConfig.multiBranchEnabled
      );
      if (olderInfo) {
        const branchSuffix = olderInfo.branchLabel ? ` (${olderInfo.branchLabel})` : '';
        return {
          ok: false as const,
          message: `Terkunci: Masih ada laporan pending di bulan ${olderInfo.monthLabel}${branchSuffix}. Selesaikan verifikasi bulan tersebut terlebih dahulu.`,
        };
      }

      const validIds = pendingExpenses.map((e) => e.id);
      const updated = await tx.expense.updateMany({
        where: {
          id: { in: validIds },
          status: ExpenseStatus.PENDING,
        },
        data: {
          status: ExpenseStatus.APPROVED,
          approvedAt: new Date(),
          approvedById: session.userId,
        },
      });

      if (updated.count !== validIds.length) {
        throw new Error('CONFLICT: Sebagian laporan berubah status saat diproses. Silakan muat ulang.');
      }

      const totalAmount = pendingExpenses.reduce((sum, e) => sum + Number(e.amount), 0);
      const branchIds = Array.from(new Set(pendingExpenses.map((e) => e.branchId ?? null)));

      return {
        ok: true as const,
        count: validIds.length,
        totalAmount,
        validIds,
        branchIds,
      };
    });

    if (!outcome.ok) {
      return { success: false, message: outcome.message };
    }

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'EXPENSE_BATCH_APPROVED',
      targetType: 'Expense',
      targetId: null,
      details: {
        count: outcome.count,
        totalAmount: outcome.totalAmount,
        expenseIds: outcome.validIds,
        branchIds: outcome.branchIds,
      },
    });

    revalidatePath('/admin');
    revalidatePath('/admin/approval');
    revalidatePath('/admin/queue');
    return {
      success: true,
      count: outcome.count,
      totalAmount: outcome.totalAmount,
      message: `${outcome.count} laporan (Rp ${outcome.totalAmount.toLocaleString('id-ID')}) berhasil disetujui sekaligus.`,
    };
  } catch (error) {
    console.error('Failed to batch approve:', error);
    if (error instanceof Error && error.message.startsWith('CONFLICT:')) {
      return { success: false, message: error.message.replace(/^CONFLICT:\s*/, '') };
    }
    return { success: false, message: 'Gagal menyetujui laporan secara massal.' };
  }
}

export async function rejectReimbursement(formData: FormData) {
  const id = (formData.get('id') as string)?.trim();
  const reason = ((formData.get('reason') as string) || '').trim().slice(0, 500);

  if (!id) {
    return { success: false, message: 'ID laporan tidak valid.' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }

    const branchConfig = await getSystemBranchConfig();

    const outcome = await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          amount: true,
          userId: true,
          description: true,
          expenseDate: true,
          branchId: true,
          user: { select: { name: true } },
        },
      });

      if (!expense || expense.status !== ExpenseStatus.PENDING) {
        return { ok: false as const, message: 'Laporan tidak ditemukan atau sudah diproses sebelumnya.' };
      }

      // Kunci tutup buku berurutan global (termasuk bon bulan lalu di branch lain / Pusat)
      const olderInfo = await findOlderPendingMonthInfo(
        tx,
        expense.expenseDate,
        branchConfig.multiBranchEnabled
      );
      if (olderInfo) {
        const branchSuffix = olderInfo.branchLabel ? ` (${olderInfo.branchLabel})` : '';
        return {
          ok: false as const,
          message: `Terkunci: Masih ada laporan pending di bulan ${olderInfo.monthLabel}${branchSuffix}. Selesaikan verifikasi bulan tersebut terlebih dahulu.`,
        };
      }

      const currentDesc = expense.description || '';
      const newDescription = reason
        ? `${currentDesc}\n\nREJECTED: ${reason}`.trim()
        : currentDesc;

      const updated = await tx.expense.updateMany({
        where: { id, status: ExpenseStatus.PENDING },
        data: {
          status: ExpenseStatus.REJECTED,
          description: newDescription,
        },
      });

      if (updated.count !== 1) {
        return { ok: false as const, message: 'Laporan tidak ditemukan atau sudah diproses sebelumnya.' };
      }

      return {
        ok: true as const,
        message: 'Laporan berhasil ditolak.',
        audit: {
          technicianId: expense.userId,
          technicianName: expense.user?.name ?? null,
          amount: Number(expense.amount),
          reason: reason || null,
          branchId: expense.branchId,
        },
      };
    });

    if (!outcome.ok) {
      return { success: false, message: outcome.message };
    }

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'EXPENSE_REJECTED',
      targetType: 'Expense',
      targetId: id,
      details: outcome.audit,
    });

    revalidatePath('/admin');
    revalidatePath('/admin/approval');
    return { success: true, message: outcome.message };
  } catch (error) {
    console.error('Failed to reject:', error);
    return { success: false, message: 'Gagal menolak laporan.' };
  }
}

// ============================================================================
// 2. FUNGSI SALDO & PENCAIRAN (DENGAN OTORISASI & LOCKING ATOMIK ANTI DOUBLE-PAYOUT)
// ============================================================================

export async function getCurrentBalance(branchId: string | null = null) {
  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return 0;
    }

    const lastLedger = await prisma.operationalLedger.findFirst({
      where: { branchId: branchId ?? null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return lastLedger ? Number(lastLedger.balance) : 0;
  } catch (error) {
    console.error('Failed to fetch balance:', error);
    return 0;
  }
}

export async function topUpLedger(formData: FormData) {
  const amountStr = formData.get('amount') as string;
  const description = ((formData.get('description') as string) || '').trim().slice(0, 500);
  const rawBranchParam = ((formData.get('branchId') as string | null) || '').trim();

  try {
    const amount = parsePositiveAmount(amountStr);
    if (amount === null) return { success: false, message: 'Nominal tidak valid!' };

    const [session, branchConfig] = await Promise.all([
      getVerifiedSession(),
      getSystemBranchConfig(),
    ]);
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }

    let targetBranchId: string | null = null;
    if (branchConfig.multiBranchEnabled) {
      if (!rawBranchParam) {
        return { success: false, message: 'Branch tujuan Top-Up wajib dipilih!' };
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

    const createdLedger = await prisma.$transaction(async (tx) => {
      const currentBalance = await acquireBranchLedgerLock(tx, targetBranchId);
      const newBalance = currentBalance + amount;

      return tx.operationalLedger.create({
        data: {
          type: TransactionType.TOP_UP,
          amount,
          balance: newBalance,
          description: description || 'Top-Up Saldo Operasional',
          createdBy: session.userId,
          branchId: targetBranchId,
        },
        select: { id: true, balance: true },
      });
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'LEDGER_TOP_UP',
      targetType: 'OperationalLedger',
      targetId: createdLedger.id,
      details: { amount, newBalance: Number(createdLedger.balance), branchId: targetBranchId },
    });

    revalidatePath('/admin');
    revalidatePath('/admin/ledger');
    revalidatePath('/admin/queue');
    return { success: true, message: `Saldo berhasil ditambah: Rp ${amount.toLocaleString('id-ID')}` };
  } catch (error) {
    console.error('Failed to Top-Up:', error);
    if (error instanceof Error && error.message.startsWith('CONFLICT:')) {
      return { success: false, message: error.message.replace(/^CONFLICT:\s*/, '') };
    }
    return { success: false, message: 'Gagal menambah saldo. Terjadi kesalahan sistem.' };
  }
}

export async function payoutTechnician(formData: FormData) {
  const technicianId = (formData.get('technicianId') as string)?.trim();
  const expenseIdsStr = formData.get('expenseIds') as string;
  const paymentReference = ((formData.get('paymentReference') as string | null) || '').trim().slice(0, 120) || null;

  if (!technicianId) {
    return { success: false, message: 'ID teknisi tidak valid.' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }

    let expenseIds: string[] = [];
    try {
      if (expenseIdsStr) {
        const parsed = JSON.parse(expenseIdsStr);
        if (!Array.isArray(parsed)) throw new Error('Invalid type');
        if (!parsed.every((id) => typeof id === 'string' && id.trim().length > 0)) {
          throw new Error('Invalid array items');
        }
        expenseIds = Array.from(new Set(parsed.map((id) => id.trim())));
      }
    } catch {
      return { success: false, message: 'Data pemilihan bon tidak valid.' };
    }

    if (expenseIds.length === 0) {
      return { success: false, message: 'Minimal pilih 1 bon untuk dicairkan.' };
    }

    const result = await prisma.$transaction(async (tx) => {
      // 0. Tentukan branch target dari bon terpilih & pastikan tidak mencampur 2 branch dalam 1 pencairan
      const branchScopeRows = await tx.expense.findMany({
        where: {
          userId: technicianId,
          status: ExpenseStatus.APPROVED,
          id: { in: expenseIds },
        },
        select: { branchId: true },
      });

      if (branchScopeRows.length === 0) {
        throw new Error('CONFLICT: Tidak ada bon valid yang siap dicairkan.');
      }

      const uniqueBranchIds = new Set(branchScopeRows.map((r) => r.branchId ?? null));
      if (uniqueBranchIds.size > 1) {
        throw new Error('CONFLICT: Bon dari branch berbeda tidak boleh dicairkan dalam satu transaksi.');
      }
      const targetBranchId = branchScopeRows[0].branchId ?? null;

      // 1. Kunci baris induk branch + saldo terbaru KHUSUS BRANCH INI sebelum membaca ulang bon (isolasi kas + anti double-payout)
      const currentBalance = await acquireBranchLedgerLock(tx, targetBranchId);

      // 2. Ambil bon APPROVED KHUSUS BRANCH INI setelah kunci aktif
      const approvedExpenses = await tx.expense.findMany({
        where: {
          userId: technicianId,
          status: ExpenseStatus.APPROVED,
          branchId: targetBranchId,
          id: { in: expenseIds },
        },
        select: { id: true, amount: true },
      });

      if (approvedExpenses.length === 0) {
        throw new Error('CONFLICT: Tidak ada bon valid yang siap dicairkan.');
      }

      const totalPayout = approvedExpenses.reduce((sum, exp) => sum + Number(exp.amount), 0);

      if (currentBalance < totalPayout) {
        throw new Error(`Saldo Operasional tidak cukup! (Sisa: Rp ${currentBalance.toLocaleString('id-ID')})`);
      }

      // 3. Buat Batch Pencairan terikat ke branch target
      const payoutBatch = await tx.payoutBatch.create({
        data: {
          technicianId,
          totalAmount: totalPayout,
          paidById: session.userId,
          branchId: targetBranchId,
        },
      });

      // 4. Atomic claim update: wajib pastikan status masih APPROVED & branchId cocok 100%
      const validExpenseIds = approvedExpenses.map((e) => e.id);
      const updatedExpenses = await tx.expense.updateMany({
        where: {
          id: { in: validExpenseIds },
          userId: technicianId,
          status: ExpenseStatus.APPROVED,
          branchId: targetBranchId,
        },
        data: {
          status: ExpenseStatus.PAID,
          paidAt: new Date(),
          payoutBatchId: payoutBatch.id,
          ...(paymentReference ? { paymentReference } : {}),
        },
      });

      if (updatedExpenses.count !== validExpenseIds.length) {
        throw new Error('CONFLICT: Sebagian bon sudah dicairkan atau berubah status. Silakan muat ulang.');
      }

      // 5. Potong Buku Kas KHUSUS BRANCH INI
      const newBalance = currentBalance - totalPayout;
      const refSuffix = paymentReference ? ` [Ref: ${paymentReference}]` : '';
      await tx.operationalLedger.create({
        data: {
          type: TransactionType.DISBURSEMENT,
          amount: totalPayout,
          balance: newBalance,
          description: `Pencairan gabungan (${approvedExpenses.length} Bon) untuk Teknisi${refSuffix}`,
          createdBy: session.userId,
          payoutBatchId: payoutBatch.id,
          branchId: targetBranchId,
        },
      });

      return { payoutBatchId: payoutBatch.id, totalPayout, count: approvedExpenses.length, newBalance, targetBranchId };
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'PAYOUT_DISBURSEMENT',
      targetType: 'PayoutBatch',
      targetId: result.payoutBatchId,
      details: {
        technicianId,
        branchId: result.targetBranchId,
        totalPayout: result.totalPayout,
        expenseCount: result.count,
        newBalance: result.newBalance,
        paymentReference,
      },
    });

    revalidatePath('/admin');
    revalidatePath('/admin/queue');
    revalidatePath('/admin/ledger');
    return {
      success: true,
      message: `Berhasil mencairkan Rp ${result.totalPayout.toLocaleString('id-ID')} (${result.count} Bon)`,
    };
  } catch (error) {
    console.error('Failed to Payout:', error);
    if (error instanceof Error) {
      if (error.message.includes('Saldo Operasional tidak cukup')) {
        return { success: false, message: error.message };
      }
      if (error.message.startsWith('CONFLICT:')) {
        return { success: false, message: error.message.replace(/^CONFLICT:\s*/, '') };
      }
    }
    return { success: false, message: 'Sistem gagal memproses pencairan. Terjadi kesalahan internal.' };
  }
}

// ============================================================================
// 3. MANAJEMEN TEKNISI (DIBATASI KETAT HANYA UNTUK TARGET ROLE === 'TECHNICIAN')
// ============================================================================

export async function createTechnician(formData: FormData) {
  const name = (formData.get('name') as string)?.trim();
  const email = (formData.get('email') as string)?.trim().toLowerCase();
  const password = formData.get('password') as string;
  const nik = ((formData.get('nik') as string) || '').trim();
  const phone = ((formData.get('phone') as string) || '').trim();
  const position = ((formData.get('position') as string) || '').trim();

  if (!name || !email || !password) {
    return { success: false, message: 'Nama, email, dan password wajib diisi.' };
  }
  if (name.length > 120 || email.length > 254 || nik.length > 32 || phone.length > 24 || position.length > 100) {
    return { success: false, message: 'Panjang salah satu kolom melebihi batas maksimal yang diizinkan.' };
  }
  if (password.length < 8 || password.length > 128) {
    return { success: false, message: 'Password harus antara 8 hingga 128 karakter.' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }

    const existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existingUser) return { success: false, message: 'Email sudah terdaftar di sistem.' };

    if (nik) {
      const existingNik = await prisma.user.findUnique({ where: { nik }, select: { id: true } });
      if (existingNik) return { success: false, message: 'NIK karyawan sudah terdaftar.' };
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const created = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
        role: 'TECHNICIAN',
        nik: nik || null,
        phone: phone || null,
        position: position || null,
      },
      select: { id: true },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'TECHNICIAN_CREATED',
      targetType: 'User',
      targetId: created.id,
      details: { email },
    });

    revalidatePath('/admin/technicians');
    return { success: true, message: `Akun teknisi ${name} berhasil didaftarkan.` };
  } catch (error) {
    console.error('Failed to create technician:', error);
    return { success: false, message: 'Terjadi kesalahan sistem saat membuat akun.' };
  }
}

export async function editTechnician(formData: FormData) {
  const id = (formData.get('id') as string)?.trim();
  const name = (formData.get('name') as string)?.trim();
  const email = (formData.get('email') as string)?.trim().toLowerCase();
  const nik = ((formData.get('nik') as string) || '').trim();
  const phone = ((formData.get('phone') as string) || '').trim();
  const position = ((formData.get('position') as string) || '').trim();

  if (!id || !name || !email) return { success: false, message: 'Data tidak lengkap.' };
  if (name.length > 120 || email.length > 254 || nik.length > 32 || phone.length > 24 || position.length > 100) {
    return { success: false, message: 'Panjang salah satu kolom melebihi batas maksimal yang diizinkan.' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }

    // RBAC target verification: ONLY allow editing TECHNICIAN accounts via this action
    const target = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
    if (!target || target.role !== 'TECHNICIAN') {
      return { success: false, message: 'Akses ditolak. Akun target bukan teknisi.' };
    }

    const existing = await prisma.user.findFirst({ where: { email, id: { not: id } }, select: { id: true } });
    if (existing) return { success: false, message: 'Email sudah digunakan oleh pengguna lain.' };

    if (nik) {
      const existingNik = await prisma.user.findFirst({ where: { nik, id: { not: id } }, select: { id: true } });
      if (existingNik) return { success: false, message: 'NIK sudah digunakan oleh pengguna lain.' };
    }

    await prisma.user.update({
      where: { id },
      data: { name, email, nik: nik || null, phone: phone || null, position: position || null },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'TECHNICIAN_UPDATED',
      targetType: 'User',
      targetId: id,
      details: { email },
    });

    revalidatePath('/admin/technicians');
    return { success: true, message: 'Data teknisi berhasil diperbarui.' };
  } catch (error) {
    console.error('Error updating technician:', error);
    return { success: false, message: 'Gagal memperbarui data teknisi.' };
  }
}

export async function resetTechnicianPassword(formData: FormData) {
  const id = (formData.get('id') as string)?.trim();

  if (!id) {
    return { success: false, message: 'ID teknisi tidak valid.' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }

    // RBAC target verification: prevent ADMIN from resetting ADMIN/SUPER_ADMIN passwords
    const target = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
    if (!target || target.role !== 'TECHNICIAN') {
      return { success: false, message: 'Akses ditolak. Hanya akun teknisi yang dapat direset di menu ini.' };
    }

    // Always generate a cryptographically strong temporary password server-side (never trust client value)
    const generatedPassword = generateSecureTempPassword(12);
    const hashedPassword = await bcrypt.hash(generatedPassword, 10);
    await prisma.user.update({
      where: { id },
      data: {
        password: hashedPassword,
        failedLoginAttempts: 0,
        lockUntil: null,
        isLocked: false,
      },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'TECHNICIAN_PASSWORD_RESET',
      targetType: 'User',
      targetId: id,
    });

    revalidatePath('/admin/technicians');
    revalidatePath('/admin/users');
    return {
      success: true,
      generatedPassword,
      message: 'Password teknisi berhasil direset dan kunci akun dibuka.',
    };
  } catch (error) {
    console.error('Error resetting technician password:', error);
    return { success: false, message: 'Gagal mereset password teknisi.' };
  }
}

export async function unlockTechnicianAccount(formData: FormData) {
  const id = (formData.get('id') as string)?.trim();
  if (!id) return { success: false, message: 'ID teknisi tidak valid.' };

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }

    const target = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
    if (!target || target.role !== 'TECHNICIAN') {
      return { success: false, message: 'Akses ditolak. Akun target bukan teknisi.' };
    }

    await prisma.user.update({
      where: { id },
      data: {
        failedLoginAttempts: 0,
        lockUntil: null,
        isLocked: false,
      },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'TECHNICIAN_UNLOCKED',
      targetType: 'User',
      targetId: id,
    });

    revalidatePath('/admin/technicians');
    revalidatePath('/admin/users');
    return { success: true, message: 'Akun teknisi berhasil dibuka kembali!' };
  } catch (error) {
    console.error('Error unlocking technician account:', error);
    return { success: false, message: 'Gagal membuka kunci akun teknisi.' };
  }
}
