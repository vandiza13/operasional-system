import { SignJWT, jwtVerify } from 'jose';

const DEV_FALLBACK_SECRET = 'dev_only_local_fallback_secret_do_not_use_in_production_32chars';
let warnedDevFallback = false;

function getSecretKeyBytes(): Uint8Array {
  const envSecret = process.env.SESSION_SECRET?.trim();

  if (envSecret && envSecret.length >= 32) {
    return new TextEncoder().encode(envSecret);
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'CRITICAL SECURITY CONFIG: SESSION_SECRET environment variable must be set and at least 32 characters long in production.'
    );
  }

  if (!warnedDevFallback) {
    warnedDevFallback = true;
    console.warn(
      '[SECURITY WARNING] SESSION_SECRET is missing or shorter than 32 chars. Using development-only fallback secret.'
    );
  }

  return new TextEncoder().encode(envSecret || DEV_FALLBACK_SECRET);
}

export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'TECHNICIAN';

export type SessionPayload = {
  userId: string;
  userName: string;
  userRole: UserRole;
};

export async function encrypt(payload: SessionPayload) {
  const key = getSecretKeyBytes();
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(key);
}

export async function decrypt(input: string): Promise<SessionPayload | null> {
  try {
    const key = getSecretKeyBytes();
    const { payload } = await jwtVerify(input, key, {
      algorithms: ['HS256'],
    });
    if (
      typeof payload.userId !== 'string' ||
      typeof payload.userName !== 'string' ||
      typeof payload.userRole !== 'string'
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      userName: payload.userName,
      userRole: payload.userRole as UserRole,
    };
  } catch {
    return null;
  }
}
