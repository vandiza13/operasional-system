'use server'

import prisma from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { createSession, deleteSession } from '@/lib/session';
import { headers } from 'next/headers';
import { checkLoginRateLimit } from '@/lib/rate-limit';
import { extractClientIp } from '@/lib/security';

// Dummy bcrypt hash used when user does not exist to equalize timing and prevent user enumeration
const DUMMY_BCRYPT_HASH = '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

export async function loginUser(formData: FormData) {
  const headersList = await headers();
  const ip = extractClientIp(headersList);

  const rateLimit = await checkLoginRateLimit(ip);
  if (!rateLimit.success) {
    return { success: false, message: 'Terlalu banyak percobaan login. Silakan coba lagi dalam 5 menit.' };
  }

  const rawEmail = formData.get('email');
  const rawPassword = formData.get('password');

  if (typeof rawEmail !== 'string' || typeof rawPassword !== 'string') {
    return { success: false, message: 'Email dan password wajib diisi.' };
  }

  const email = rawEmail.trim().toLowerCase();
  const password = rawPassword;

  if (!email || email.length > 254 || !password || password.length > 128) {
    return { success: false, message: 'Email atau password tidak valid.' };
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      return { success: false, message: 'Email atau password salah!' };
    }

    if (user.isLocked) {
      return { success: false, message: 'Akun Anda terkunci. Silakan hubungi Admin Operasional.', isLocked: true };
    }

    if (user.lockUntil && user.lockUntil > new Date()) {
      return {
        success: false,
        message: 'Akun sementara dikunci karena terlalu banyak percobaan gagal.',
        lockUntil: user.lockUntil.toISOString(),
        isLocked: false,
      };
    }

    const isPasswordMatch = await bcrypt.compare(password, user.password);

    if (!isPasswordMatch) {
      const failedAttempts = user.failedLoginAttempts + 1;
      let lockUntil = null;
      let isLocked = false;

      if (failedAttempts === 3) {
        lockUntil = new Date(Date.now() + 3 * 60 * 1000);
      } else if (failedAttempts === 4) {
        lockUntil = new Date(Date.now() + 5 * 60 * 1000);
      } else if (failedAttempts >= 5) {
        isLocked = true;
      }

      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: failedAttempts, lockUntil, isLocked },
      });

      if (isLocked) {
        return { success: false, message: 'Akun Anda terkunci. Silakan hubungi Admin Operasional.', isLocked: true };
      }
      if (lockUntil) {
        return {
          success: false,
          message: 'Terlalu banyak percobaan gagal. Akun sementara dikunci.',
          lockUntil: lockUntil.toISOString(),
          isLocked: false,
        };
      }

      return { success: false, message: 'Email atau password salah!' };
    }

    if (user.failedLoginAttempts > 0 || user.lockUntil || user.isLocked) {
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockUntil: null, isLocked: false },
      });
    }

    await createSession(user.id, user.name, user.role);

    return { success: true, role: user.role, message: 'Login berhasil!' };
  } catch (error) {
    console.error('Login error:', error);
    return { success: false, message: 'Terjadi kesalahan sistem.' };
  }
}

export async function logoutUser() {
  await deleteSession();
}
