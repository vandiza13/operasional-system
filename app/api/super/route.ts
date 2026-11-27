import prisma from '@/lib/prisma';
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getVerifiedSession } from '@/lib/session';
import { isDangerousAdminRouteEnabled } from '@/lib/security';

// Blokir GET untuk mencegah state-changing CSRF / browser prefetch
export async function GET() {
  return NextResponse.json(
    { success: false, error: 'Method Not Allowed. Gunakan POST dengan otorisasi yang sah.' },
    { status: 405, headers: { Allow: 'POST' } }
  );
}

export async function POST() {
  try {
    if (!isDangerousAdminRouteEnabled()) {
      return NextResponse.json(
        { success: false, error: 'Endpoint bootstrap Super Admin dinonaktifkan di environment produksi.' },
        { status: 403 }
      );
    }

    const totalUsers = await prisma.user.count();

    if (totalUsers > 0) {
      const session = await getVerifiedSession();
      if (!session) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }
      if (session.userRole !== 'SUPER_ADMIN') {
        return NextResponse.json({ success: false, error: 'Forbidden: Super Admin only' }, { status: 403 });
      }
    }

    const superEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
    const superPassword = process.env.SUPER_ADMIN_PASSWORD;

    if (!superEmail || !superPassword) {
      return NextResponse.json(
        {
          success: false,
          error: 'Konfigurasi SUPER_ADMIN_EMAIL dan SUPER_ADMIN_PASSWORD belum lengkap.',
        },
        { status: 500 }
      );
    }

    const hashedPassword = await bcrypt.hash(superPassword, 10);

    await prisma.user.upsert({
      where: { email: superEmail },
      update: {
        password: hashedPassword,
        role: 'SUPER_ADMIN',
        name: 'Super Admin Vandiza',
        failedLoginAttempts: 0,
        lockUntil: null,
        isLocked: false,
      },
      create: {
        name: 'Super Admin Vandiza',
        email: superEmail,
        password: hashedPassword,
        role: 'SUPER_ADMIN',
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Akun Super Admin berhasil dibuat/diperbarui.',
    });
  } catch (error) {
    console.error('Super admin bootstrap error:', error);
    return NextResponse.json({ success: false, error: 'Terjadi kesalahan internal.' }, { status: 500 });
  }
}
