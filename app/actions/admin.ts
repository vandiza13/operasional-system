// app/actions/admin.ts

'use server'

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';
import { ExpenseStatus, TransactionType } from '@prisma/client';
import { getVerifiedSession } from '@/lib/session';

// ============================================================================
// 1. FUNGSI PERSETUJUAN (VERIFIKASI SATU PER SATU)
// ============================================================================

export async function approveReimbursement(formData: FormData) {
  const id = formData.get('id') as string;
  const newAmount = formData.get('amount') as string;

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }
    const adminId = session.userId;

    await prisma.expense.update({
      where: { id },
      data: {
        status: 'APPROVED',
        approvedAt: new Date(),
        approvedById: adminId, // Di sini Foreign Key opsional (nullable), jadi lebih aman, tapi sebaiknya validasi juga.
        amount: newAmount ? parseFloat(newAmount) : undefined,
      }
    });
    revalidatePath('/admin');
    return { success: true, message: 'Expense approved successfully' };
  } catch (error) {
    console.error('Failed to approve:', error);
    return { success: false, message: 'Failed to approve expense' };
  }
}

export async function rejectReimbursement(formData: FormData) {
  const id = formData.get('id') as string;
  const reason = formData.get('reason') as string;

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }

    const expense = await prisma.expense.findUnique({ where: { id } });
    if (!expense) {
      return { success: false, message: 'Expense not found' };
    }

    const currentDesc = expense.description || '';
    const newDescription = reason
      ? `${currentDesc}\n\nREJECTED: ${reason}`.trim()
      : currentDesc;

    await prisma.expense.update({
      where: { id },
      data: {
        status: 'REJECTED',
        description: newDescription
      }
    });
    revalidatePath('/admin');
    return { success: true, message: 'Expense rejected successfully' };
  } catch (error) {
    console.error('Failed to reject:', error);
    return { success: false, message: 'Failed to reject expense' };
  }
}

// ============================================================================
// 2. FUNGSI SALDO & PENCAIRAN (DENGAN VALIDASI DATABASE)
// ============================================================================

export async function getCurrentBalance() {
  try {
    const lastLedger = await prisma.operationalLedger.findFirst({
      orderBy: { createdAt: 'desc' }
    });
    return lastLedger ? Number(lastLedger.balance) : 0;
  } catch (error) {
    console.error("Failed to fetch balance:", error);
    return 0;
  }
}

export async function topUpLedger(formData: FormData) {
  const amountStr = formData.get('amount') as string;
  const description = formData.get('description') as string;

  try {
    const amount = parseFloat(amountStr);
    if (!amount || amount <= 0) return { success: false, message: 'Nominal tidak valid!' };

    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }
    const adminId = session.userId;

    // ðŸ”¥ VALIDASI: Pastikan Admin benar-benar ada di Database
    const adminUser = await prisma.user.findUnique({ where: { id: adminId } });
    if (!adminUser) {
      return { success: false, message: 'Akun Admin tidak valid. Mohon logout dan login ulang.' };
    }

    await prisma.$transaction(async (tx) => {
      // P0: Gunakan SELECT FOR UPDATE untuk mencegah Race Condition saat Top Up
      const lastLedgers = await tx.$queryRaw<{balance: any}[]>`SELECT balance FROM OperationalLedger ORDER BY createdAt DESC LIMIT 1 FOR UPDATE`;
      const currentBalance = lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;
      const newBalance = currentBalance + amount;

      await tx.operationalLedger.create({
        data: {
          type: TransactionType.TOP_UP,
          amount: amount,
          balance: newBalance,
          description: description || 'Top-Up Saldo Operasional',
          createdBy: adminUser.id // Gunakan ID yang tervalidasi
        }
      });
    });

    revalidatePath('/admin');
    return { success: true, message: `Saldo berhasil ditambah: Rp ${amount.toLocaleString('id-ID')}` };
  } catch (error: any) {
    console.error('Failed to Top-Up:', error);
    return { success: false, message: 'Gagal menambah saldo. Terjadi kesalahan sistem.' };
  }
}

export async function payoutTechnician(formData: FormData) {
  const technicianId = formData.get('technicianId') as string;
  const expenseIdsStr = formData.get('expenseIds') as string;
  const paymentReference = ((formData.get('paymentReference') as string | null) || '').trim() || null;

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }
    const adminId = session.userId;

    const adminUser = await prisma.user.findUnique({
      where: { id: adminId },
      select: { id: true } 
    });

    if (!adminUser) {
      return { success: false, message: 'Akun Admin tidak valid/dihapus. Mohon logout dan login ulang.' };
    }

    // P1: Validasi tipe input strict
    let expenseIds: string[] = [];
    try {
        if (expenseIdsStr) {
            const parsed = JSON.parse(expenseIdsStr);
            if (!Array.isArray(parsed)) throw new Error("Invalid type");
            // Validasi tambahan agar elemen array hanya string
            if (!parsed.every(id => typeof id === 'string')) throw new Error("Invalid array items");
            expenseIds = parsed;
        }
    } catch (e) {
        return { success: false, message: 'Data pemilihan bon tidak valid.' };
    }

    if (expenseIds.length === 0) {
        return { success: false, message: 'Minimal pilih 1 bon untuk dicairkan.' };
    }

    const result = await prisma.$transaction(async (tx) => {
      // a. Cari bon approved HANYA YANG DIPILIH SAJA (id in expenseIds)
      const approvedExpenses = await tx.expense.findMany({
        where: { 
            userId: technicianId, 
            status: ExpenseStatus.APPROVED,
            id: { in: expenseIds } // ðŸ”¥ Filter Ajaib
        }
      });

      if (approvedExpenses.length === 0) {
        throw new Error('Tidak ada bon valid yang siap dicairkan.');
      }

      // b. Hitung total dari bon yang dipilih
      const totalPayout = approvedExpenses.reduce((sum, exp) => sum + Number(exp.amount), 0);

      // P0: Gunakan SELECT FOR UPDATE untuk mencegah Race Condition Pencairan
      const lastLedgers = await tx.$queryRaw<{balance: any}[]>`SELECT balance FROM OperationalLedger ORDER BY createdAt DESC LIMIT 1 FOR UPDATE`;
      const currentBalance = lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;

      if (currentBalance < totalPayout) {
        throw new Error(`Saldo Operasional tidak cukup! (Sisa: Rp ${currentBalance.toLocaleString('id-ID')})`);
      }

      // d. Buat Batch Pencairan
      const payoutBatch = await tx.payoutBatch.create({
        data: {
          technicianId: technicianId,
          totalAmount: totalPayout,
          paidById: adminUser.id, 
        }
      });

      // e. Potong Buku Kas
      const newBalance = currentBalance - totalPayout;
      const refSuffix = paymentReference ? ` [Ref: ${paymentReference}]` : '';
      await tx.operationalLedger.create({
        data: {
          type: TransactionType.DISBURSEMENT,
          amount: totalPayout,
          balance: newBalance,
          description: `Pencairan gabungan (${approvedExpenses.length} Bon) untuk Teknisi${refSuffix}`,
          createdBy: adminUser.id, 
          payoutBatchId: payoutBatch.id
        }
      });

      // f. Update status Bon yang dicairkan saja
      const validExpenseIds = approvedExpenses.map(e => e.id);
      await tx.expense.updateMany({
        where: { id: { in: validExpenseIds } },
        data: {
          status: ExpenseStatus.PAID,
          paidAt: new Date(),
          payoutBatchId: payoutBatch.id,
          ...(paymentReference ? { paymentReference } : {})
        }
      });

      return { totalPayout, count: approvedExpenses.length };
    });

    revalidatePath('/admin');
    revalidatePath('/admin/queue');
    return { success: true, message: `Berhasil mencairkan Rp ${result.totalPayout.toLocaleString('id-ID')} (${result.count} Bon)` };

  } catch (error: any) {
    console.error('Failed to Payout:', error);
    // P2: Sanitasi error response
    const errorMessage = error instanceof Error && error.message.includes('Saldo Operasional tidak cukup') 
      ? error.message 
      : 'Sistem gagal memproses pencairan. Terjadi kesalahan internal.';
    return { success: false, message: errorMessage };
  }
}

// ============================================================================
// 3. MANAJEMEN PENGGUNA (TETAP SAMA)
// ============================================================================

export async function createTechnician(formData: FormData) {
  const name = formData.get('name') as string;
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;
  const nik = formData.get('nik') as string;
  const phone = formData.get('phone') as string;
  const position = formData.get('position') as string;

  if (!name || !email || !password) {
    return { success: false, message: 'Name, email, and password are required' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) return { success: false, message: 'Email already registered in the system' };

    if (nik) {
      const existingNik = await prisma.user.findUnique({ where: { nik } });
      if (existingNik) return { success: false, message: 'Employee NIK already registered' };
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    await prisma.user.create({
      data: {
        name, email, password: hashedPassword, role: 'TECHNICIAN', nik: nik || null, phone: phone || null, position: position || null
      }
    });

    revalidatePath('/admin/technicians');
    return { success: true, message: `Technician ${name} account created successfully` };
  } catch (error) {
    console.error('Failed to create technician:', error);
    return { success: false, message: 'System error while creating account' };
  }
}

export async function editTechnician(formData: FormData) {
  const id = formData.get('id') as string;
  const name = formData.get('name') as string;
  const email = formData.get('email') as string;
  const nik = formData.get('nik') as string;
  const phone = formData.get('phone') as string;
  const position = formData.get('position') as string;

  if (!id || !name || !email) return { success: false, message: 'Incomplete data' };

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }
    const existing = await prisma.user.findFirst({ where: { email: email, id: { not: id } } });
    if (existing) return { success: false, message: 'Email already used by another user' };

    if (nik) {
      const existingNik = await prisma.user.findFirst({ where: { nik: nik, id: { not: id } } });
      if (existingNik) return { success: false, message: 'NIK already registered by another user' };
    }

    await prisma.user.update({
      where: { id },
      data: { name, email, nik: nik || null, phone: phone || null, position: position || null }
    });

    revalidatePath('/admin/technicians');
    return { success: true, message: 'Technician data updated successfully' };
  } catch (error) {
    console.error('Error updating technician:', error);
    return { success: false, message: 'Failed to update technician' };
  }
}

export async function resetTechnicianPassword(formData: FormData) {
  const id = formData.get('id') as string;
  const newPassword = formData.get('newPassword') as string;

  if (!id || !newPassword || newPassword.length < 6) return { success: false, message: 'New password must be at least 6 characters' };

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id },
      data: {
        password: hashedPassword,
        failedLoginAttempts: 0,
        lockUntil: null,
        isLocked: false,
      }
    });

    revalidatePath('/admin/technicians');
    revalidatePath('/admin/users');
    return { success: true, message: 'Password teknisi berhasil direset dan kunci akun dibuka.' };
  } catch (error) {
    console.error('Error resetting technician password:', error);
    return { success: false, message: 'Failed to reset technician password' };
  }
}

export async function unlockTechnicianAccount(formData: FormData) {
  const id = formData.get('id') as string;
  if (!id) return { success: false, message: 'ID teknisi tidak valid.' };

  try {
    const session = await getVerifiedSession();
    if (!session || (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN')) {
      return { success: false, message: 'Unauthorized access.' };
    }

    await prisma.user.update({
      where: { id },
      data: {
        failedLoginAttempts: 0,
        lockUntil: null,
        isLocked: false,
      }
    });

    revalidatePath('/admin/technicians');
    revalidatePath('/admin/users');
    return { success: true, message: 'Akun teknisi berhasil dibuka kembali!' };
  } catch (error) {
    console.error('Error unlocking technician account:', error);
    return { success: false, message: 'Gagal membuka kunci akun teknisi.' };
  }
}
