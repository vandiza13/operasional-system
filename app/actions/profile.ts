'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';
import { getVerifiedSession, createSession } from '@/lib/session';
import { checkPasswordChangeRateLimit } from '@/lib/rate-limit';
import { logSecurityEvent } from '@/lib/audit';

function getProtectedEmails(): string[] {
  return (process.env.PROTECTED_ADMIN_EMAILS?.split(',') || [])
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function isProtectedEmail(email: string): boolean {
  return getProtectedEmails().includes(email.trim().toLowerCase());
}

export async function updateMyProfile(formData: FormData) {
  try {
    const session = await getVerifiedSession();
    if (!session || !session.userId) {
      return { success: false, message: 'Sesi habis, silakan login kembali.' };
    }
    const userId = session.userId;

    const name = ((formData.get('name') as string) || '').trim();
    const email = ((formData.get('email') as string) || '').trim().toLowerCase();

    const nikRaw = formData.get('nik') as string | null;
    const phoneRaw = formData.get('phone') as string | null;
    const positionRaw = formData.get('position') as string | null;

    if (!name || !email) {
      return { success: false, message: 'Nama dan Email wajib diisi!' };
    }
    if (name.length > 120) {
      return { success: false, message: 'Nama maksimal 120 karakter.' };
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { success: false, message: 'Format email tidak valid.' };
    }

    const currentUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true },
    });

    if (!currentUser) {
      return { success: false, message: 'Pengguna tidak ditemukan.' };
    }

    const emailChanged = email !== currentUser.email.trim().toLowerCase();

    // Prevent protected accounts from bypassing PROTECTED_ADMIN_EMAILS via self-service email edit
    if (emailChanged && isProtectedEmail(currentUser.email)) {
      return {
        success: false,
        message: 'Email akun terproteksi tidak dapat diubah demi keamanan sistem.',
      };
    }

    // Check email uniqueness
    const existingEmail = await prisma.user.findFirst({
      where: {
        email,
        id: { not: userId },
      },
      select: { id: true },
    });

    if (existingEmail) {
      return { success: false, message: 'Email tersebut sudah digunakan oleh pengguna lain!' };
    }

    // Validate & normalize optional technician profile fields
    const updateData: {
      name: string;
      email: string;
      nik?: string | null;
      phone?: string | null;
      position?: string | null;
    } = { name, email };

    if (nikRaw !== null) {
      const cleanNik = nikRaw.trim();
      if (cleanNik.length > 32) {
        return { success: false, message: 'NIK maksimal 32 karakter.' };
      }
      if (cleanNik) {
        const existingNik = await prisma.user.findFirst({
          where: { nik: cleanNik, id: { not: userId } },
          select: { id: true },
        });
        if (existingNik) {
          return { success: false, message: 'NIK tersebut sudah digunakan oleh pengguna lain!' };
        }
      }
      updateData.nik = cleanNik || null;
    }

    if (phoneRaw !== null) {
      const cleanPhone = phoneRaw.trim();
      if (cleanPhone.length > 24) {
        return { success: false, message: 'Nomor HP maksimal 24 karakter.' };
      }
      updateData.phone = cleanPhone || null;
    }

    if (positionRaw !== null) {
      const cleanPosition = positionRaw.trim();
      if (cleanPosition.length > 100) {
        return { success: false, message: 'Jabatan maksimal 100 karakter.' };
      }
      updateData.position = cleanPosition || null;
    }

    await prisma.user.update({
      where: { id: userId },
      data: updateData,
    });

    if (emailChanged) {
      await logSecurityEvent({
        actorId: userId,
        actorRole: currentUser.role,
        action: 'PROFILE_EMAIL_CHANGED',
        targetType: 'User',
        targetId: userId,
        details: { previousEmail: currentUser.email, newEmail: email },
      });
    }

    // Refresh session cookie so updated display name appears immediately
    await createSession(userId, name, currentUser.role);

    revalidatePath('/profile');
    revalidatePath('/admin');
    revalidatePath('/submit');

    return { success: true, message: 'Profil berhasil diperbarui!' };
  } catch (error) {
    console.error('Error updating profile:', error);
    return { success: false, message: 'Gagal memperbarui profil. Terjadi kesalahan server.' };
  }
}

export async function updateMyPassword(formData: FormData) {
  try {
    const session = await getVerifiedSession();
    if (!session || !session.userId) {
      return { success: false, message: 'Sesi habis, silakan login kembali.' };
    }
    const userId = session.userId;

    // Rate-limit password change attempts to block current-password brute forcing
    const rl = await checkPasswordChangeRateLimit(userId);
    if (!rl.success) {
      return {
        success: false,
        message: 'Terlalu banyak percobaan ubah password. Silakan coba lagi dalam beberapa menit.',
      };
    }

    const currentPassword = (formData.get('currentPassword') as string) || '';
    const newPassword = (formData.get('newPassword') as string) || '';
    const confirmPassword = (formData.get('confirmPassword') as string) || '';

    if (!currentPassword || !newPassword || !confirmPassword) {
      return { success: false, message: 'Semua kolom password wajib diisi!' };
    }

    if (currentPassword.length > 128) {
      return { success: false, message: 'Password Saat Ini salah!' };
    }

    if (newPassword !== confirmPassword) {
      return { success: false, message: 'Password Baru & Konfirmasi Password tidak cocok!' };
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return { success: false, message: 'Password baru harus antara 8 hingga 128 karakter!' };
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true, password: true },
    });

    if (!user) {
      return { success: false, message: 'Pengguna tidak ditemukan.' };
    }

    const isPasswordValid = await bcrypt.compare(currentPassword, user.password);
    if (!isPasswordValid) {
      return { success: false, message: 'Password Saat Ini salah!' };
    }

    if (isProtectedEmail(user.email) && user.role === 'SUPER_ADMIN') {
      return {
        success: false,
        message: 'Akun Super Admin yang dilindungi tidak dapat diubah passwordnya dari panel ini.',
      };
    }

    const hashedNewPassword = await bcrypt.hash(newPassword, 10);

    await prisma.user.update({
      where: { id: userId },
      data: { password: hashedNewPassword },
    });

    await logSecurityEvent({
      actorId: userId,
      actorRole: user.role,
      action: 'SELF_PASSWORD_CHANGED',
      targetType: 'User',
      targetId: userId,
    });

    return { success: true, message: 'Password berhasil diperbarui!' };
  } catch (error) {
    console.error('Error updating password:', error);
    return { success: false, message: 'Gagal memperbarui password. Terjadi kesalahan server.' };
  }
}
