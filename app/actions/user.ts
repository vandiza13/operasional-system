'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { getVerifiedSession } from '@/lib/session';
import { isDangerousAdminRouteEnabled } from '@/lib/security';
import { generateSecureTempPassword } from '@/lib/password';
import { logSecurityEvent } from '@/lib/audit';

const ALLOWED_ROLES = new Set<Role>(['ADMIN', 'SUPER_ADMIN', 'TECHNICIAN']);

function getProtectedEmails(): string[] {
  return (process.env.PROTECTED_ADMIN_EMAILS?.split(',') || [])
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function isProtectedEmail(email: string): boolean {
  return getProtectedEmails().includes(email.trim().toLowerCase());
}

/**
 * GET /api/users - Get all users from database (SUPER_ADMIN ONLY)
 */
export async function getAllUsers() {
  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const users = await prisma.user.findMany({
      orderBy: [{ role: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    return {
      success: true,
      users,
      total: users.length,
    };
  } catch (error) {
    console.error('Error fetching users:', error);
    return {
      success: false,
      message: 'Gagal mengambil data pengguna.',
    };
  }
}

/**
 * POST /api/users - Reset and reseed database with test users (DEV / OPT-IN ONLY + SUPER_ADMIN)
 */
export async function resetAndReseedUsers() {
  try {
    if (!isDangerousAdminRouteEnabled()) {
      return {
        success: false,
        message: 'Fitur reset & seed database dinonaktifkan di environment produksi.',
      };
    }

    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin terverifikasi yang diizinkan.' };
    }

    const superAdminEmail = process.env.SEED_SUPER_ADMIN_EMAIL || 'superadmin@example.com';
    const superAdminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD;
    const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@example.com';
    const adminPassword = process.env.SEED_ADMIN_PASSWORD;
    const techEmail = process.env.SEED_TECH_EMAIL || 'technician@example.com';
    const techPassword = process.env.SEED_TECH_PASSWORD;

    if (!superAdminPassword || !adminPassword || !techPassword) {
      return {
        success: false,
        message: 'Variabel SEED_*_PASSWORD belum dikonfigurasi.',
      };
    }

    await prisma.expenseAttachment.deleteMany({});
    await prisma.operationalLedger.deleteMany({});
    await prisma.payoutBatch.deleteMany({});
    await prisma.expense.deleteMany({});
    await prisma.expenseCategory.deleteMany({});
    await prisma.branch.deleteMany({});
    await prisma.systemSetting.deleteMany({});
    await prisma.user.deleteMany({});

    const hashedSuperAdminPassword = await bcrypt.hash(superAdminPassword, 10);
    const hashedAdminPassword = await bcrypt.hash(adminPassword, 10);
    const hashedTechPassword = await bcrypt.hash(techPassword, 10);

    await prisma.user.create({
      data: {
        name: 'Super Admin',
        email: superAdminEmail,
        password: hashedSuperAdminPassword,
        role: 'SUPER_ADMIN',
      },
    });

    await prisma.user.create({
      data: {
        name: 'Admin User',
        email: adminEmail,
        password: hashedAdminPassword,
        role: 'ADMIN',
      },
    });

    await prisma.user.create({
      data: {
        name: 'Teknisi Satu',
        email: techEmail,
        password: hashedTechPassword,
        role: 'TECHNICIAN',
        nik: '1234567890',
        phone: '081234567890',
        position: 'Teknisi Senior',
      },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'DATABASE_RESET_RESEED',
      targetType: 'Database',
    });

    return {
      success: true,
      message: 'Database berhasil direset dan di-seed ulang.',
      usersCreated: {
        superadmin: { email: superAdminEmail, role: 'SUPER_ADMIN' },
        admin: { email: adminEmail, role: 'ADMIN' },
        technician: { email: techEmail, role: 'TECHNICIAN' },
      },
    };
  } catch (error) {
    console.error('Error resetting users:', error);
    return {
      success: false,
      message: 'Gagal mereset database.',
    };
  }
}

/**
 * Get current user profile from verified session
 */
export async function getCurrentUser() {
  try {
    const session = await getVerifiedSession();
    if (!session || !session.userId) return null;

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        nik: true,
        phone: true,
        position: true,
      },
    });

    return user;
  } catch (error) {
    console.error('Error fetching current user profile:', error);
    return null;
  }
}

/**
 * Edit user data (SUPER_ADMIN ONLY)
 */
export async function editUser(formData: FormData) {
  const id = (formData.get('id') as string)?.trim();
  const name = (formData.get('name') as string)?.trim();
  const email = (formData.get('email') as string)?.trim().toLowerCase();
  const role = (formData.get('role') as string)?.trim() as Role;

  if (!id || !name || !email || !role) {
    return { success: false, message: 'Data pengguna tidak lengkap!' };
  }

  if (name.length > 120 || email.length > 254) {
    return { success: false, message: 'Nama atau email melebihi panjang maksimal!' };
  }

  if (!ALLOWED_ROLES.has(role)) {
    return { success: false, message: 'Hak akses (role) tidak valid!' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, role: true },
    });

    if (!target) {
      return { success: false, message: 'Pengguna tidak ditemukan.' };
    }

    // Prevent self-demotion from SUPER_ADMIN
    if (target.id === session.userId && role !== 'SUPER_ADMIN') {
      return { success: false, message: 'Anda tidak dapat menurunkan hak akses akun Super Admin Anda sendiri.' };
    }

    // Protect critical accounts from email or role tampering
    if (isProtectedEmail(target.email)) {
      if (email !== target.email.toLowerCase() || role !== target.role) {
        return {
          success: false,
          message: 'Email dan hak akses akun Super Admin terproteksi tidak dapat diubah.',
        };
      }
    }

    const existing = await prisma.user.findFirst({
      where: {
        email,
        id: { not: id },
      },
      select: { id: true },
    });

    if (existing) {
      return { success: false, message: 'Email sudah digunakan oleh pengguna lain!' };
    }

    await prisma.user.update({
      where: { id },
      data: { name, email, role },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'USER_UPDATED',
      targetType: 'User',
      targetId: id,
      details: {
        beforeRole: target.role,
        afterRole: role,
        emailChanged: target.email.toLowerCase() !== email,
      },
    });

    revalidatePath('/admin/users');
    return { success: true, message: 'Data pengguna berhasil diperbarui!' };
  } catch (error) {
    console.error('Error updating user:', error);
    return { success: false, message: 'Gagal memperbarui data pengguna.' };
  }
}

/**
 * Reset user password (SUPER_ADMIN ONLY — Server-side CSPRNG temp password)
 */
export async function resetUserPassword(formData: FormData) {
  const id = (formData.get('id') as string)?.trim();

  if (!id) {
    return { success: false, message: 'User ID tidak valid.' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true },
    });

    if (!target) {
      return { success: false, message: 'Pengguna tidak ditemukan.' };
    }

    if (isProtectedEmail(target.email) && target.id !== session.userId) {
      return {
        success: false,
        message: 'Password akun terproteksi tidak dapat direset oleh akun lain.',
      };
    }

    // Generate cryptographically strong temporary password server-side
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
      action: 'USER_PASSWORD_RESET',
      targetType: 'User',
      targetId: id,
    });

    revalidatePath('/admin/users');
    revalidatePath('/admin/technicians');
    return {
      success: true,
      generatedPassword,
      message: 'Password berhasil direset dan kunci akun dibuka!',
    };
  } catch (error) {
    console.error('Error resetting password:', error);
    return { success: false, message: 'Gagal mereset password pengguna.' };
  }
}

/**
 * Unlock user account (SUPER_ADMIN ONLY)
 */
export async function unlockUserAccount(formData: FormData) {
  const id = (formData.get('id') as string)?.trim();

  if (!id) {
    return { success: false, message: 'User ID tidak valid!' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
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
      action: 'USER_UNLOCKED',
      targetType: 'User',
      targetId: id,
    });

    revalidatePath('/admin/users');
    revalidatePath('/admin/technicians');
    return { success: true, message: 'Akun pengguna berhasil dibuka kembali!' };
  } catch (error) {
    console.error('Error unlocking user:', error);
    return { success: false, message: 'Gagal membuka kunci akun pengguna.' };
  }
}

/**
 * Delete user (SUPER_ADMIN ONLY; protected accounts & self cannot be deleted)
 */
export async function deleteUser(formData: FormData) {
  const id = (formData.get('id') as string)?.trim();

  if (!id) {
    return { success: false, message: 'User ID wajib diisi!' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    if (id === session.userId) {
      return { success: false, message: 'Anda tidak dapat menghapus akun Anda sendiri.' };
    }

    const user = await prisma.user.findUnique({
      where: { id },
      select: { email: true, role: true },
    });

    if (!user) {
      return { success: false, message: 'Pengguna tidak ditemukan!' };
    }

    if (isProtectedEmail(user.email)) {
      return {
        success: false,
        message: 'Akun terproteksi tidak dapat dihapus demi keamanan sistem.',
      };
    }

    const expensesCount = await prisma.expense.count({
      where: { userId: id },
    });

    if (expensesCount > 0) {
      return {
        success: false,
        message: `Tidak dapat menghapus user karena masih memiliki ${expensesCount} laporan pengeluaran.`,
      };
    }

    await prisma.user.delete({
      where: { id },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'USER_DELETED',
      targetType: 'User',
      targetId: id,
      details: { email: user.email, role: user.role },
    });

    revalidatePath('/admin/users');
    return { success: true, message: 'Pengguna berhasil dihapus!' };
  } catch (error) {
    console.error('Error deleting user:', error);
    return { success: false, message: 'Gagal menghapus pengguna.' };
  }
}
