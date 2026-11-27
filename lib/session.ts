import { cookies } from 'next/headers';
import { cache } from 'react';
import { Role } from '@prisma/client';
import prisma from '@/lib/prisma';
import { encrypt, decrypt } from './session-crypto';

export async function createSession(userId: string, userName: string, userRole: Role) {
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
  const session = await encrypt({ userId, userName, userRole: userRole as any });

  const cookieStore = await cookies();
  cookieStore.set('session', session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    expires,
    sameSite: 'lax',
    path: '/',
  });
}

export async function deleteSession() {
  const cookieStore = await cookies();
  cookieStore.delete('session');
}

export async function getSession() {
  const cookieStore = await cookies();
  const session = cookieStore.get('session')?.value;
  if (!session) return null;
  return await decrypt(session);
}

/**
 * Authoritative session verification backed by real-time database lookup (cached per request).
 * Immediately rejects deleted, permanently locked, or temporarily locked users,
 * and always returns the current role & name from the database instead of stale JWT claims.
 */
export const getVerifiedSession = cache(async () => {
  const session = await getSession();
  if (!session || !session.userId) return null;

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        role: true,
        isLocked: true,
        lockUntil: true,
      },
    });

    if (!user) return null;
    if (user.isLocked) return null;
    if (user.lockUntil && user.lockUntil > new Date()) return null;

    return {
      userId: user.id,
      userName: user.name,
      userRole: user.role as Role,
    };
  } catch (error) {
    console.error('Session verification DB error:', error);
    return null;
  }
});
