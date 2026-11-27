import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

export const redis =
  redisUrl && redisToken
    ? new Redis({
        url: redisUrl,
        token: redisToken,
      })
    : null;

/**
 * Rate limiter untuk endpoint Login:
 * Maksimal 5 percobaan per 5 menit per IP.
 */
export const loginRateLimit = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(5, '5 m'),
      analytics: true,
      prefix: '@upstash/ratelimit/login',
    })
  : null;

/**
 * Rate limiter umum untuk mencegah spam form / upload / export:
 * Maksimal 20 request per menit per kunci (userId / IP).
 */
export const actionRateLimit = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(20, '1 m'),
      analytics: true,
      prefix: '@upstash/ratelimit/action',
    })
  : null;

/**
 * Rate limiter ketat khusus perubahan password:
 * Maksimal 5 percobaan per 5 menit per userId (mencegah brute-force password saat ini).
 */
export const passwordChangeRateLimit = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(5, '5 m'),
      analytics: true,
      prefix: '@upstash/ratelimit/pwd',
    })
  : null;

let warnedMissingRedisInProd = false;
function warnIfNoRedisInProduction() {
  if (!warnedMissingRedisInProd && process.env.NODE_ENV === 'production' && !redis) {
    warnedMissingRedisInProd = true;
    console.warn(
      '[SECURITY] UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN belum dikonfigurasi di produksi; memakai in-memory rate-limit fallback per-instance.'
    );
  }
}

// In-memory sliding window fallback when Redis is not configured (single instance protection)
type Bucket = { count: number; resetAt: number };
const memoryBuckets = new Map<string, Bucket>();

function checkMemoryRateLimit(key: string, maxRequests: number, windowMs: number) {
  const now = Date.now();
  // Prune occasionally to avoid unbounded map growth
  if (memoryBuckets.size > 2000) {
    for (const [k, b] of memoryBuckets.entries()) {
      if (b.resetAt <= now) memoryBuckets.delete(k);
    }
  }

  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    memoryBuckets.set(key, { count: 1, resetAt });
    return { success: true, limit: maxRequests, remaining: maxRequests - 1, reset: resetAt };
  }

  if (existing.count >= maxRequests) {
    return { success: false, limit: maxRequests, remaining: 0, reset: existing.resetAt };
  }

  existing.count += 1;
  return {
    success: true,
    limit: maxRequests,
    remaining: Math.max(0, maxRequests - existing.count),
    reset: existing.resetAt,
  };
}

export async function checkLoginRateLimit(
  ip: string
): Promise<{ success: boolean; limit: number; remaining: number; reset: number }> {
  if (!loginRateLimit) {
    warnIfNoRedisInProduction();
    return checkMemoryRateLimit(`login:${ip}`, 5, 5 * 60 * 1000);
  }

  try {
    const { success, limit, remaining, reset } = await loginRateLimit.limit(ip);
    return { success, limit, remaining, reset };
  } catch (error) {
    console.error('Login rate limit error:', error);
    return checkMemoryRateLimit(`login:${ip}`, 5, 5 * 60 * 1000);
  }
}

export async function checkActionRateLimit(
  key: string,
  maxPerMinute: number = 20
): Promise<{ success: boolean; limit: number; remaining: number; reset: number }> {
  if (!actionRateLimit) {
    warnIfNoRedisInProduction();
    return checkMemoryRateLimit(`action:${key}`, maxPerMinute, 60 * 1000);
  }

  try {
    const { success, limit, remaining, reset } = await actionRateLimit.limit(key);
    return { success, limit, remaining, reset };
  } catch (error) {
    console.error('Action rate limit error:', error);
    return checkMemoryRateLimit(`action:${key}`, maxPerMinute, 60 * 1000);
  }
}

export async function checkPasswordChangeRateLimit(
  userId: string
): Promise<{ success: boolean; limit: number; remaining: number; reset: number }> {
  if (!passwordChangeRateLimit) {
    warnIfNoRedisInProduction();
    return checkMemoryRateLimit(`pwd:${userId}`, 5, 5 * 60 * 1000);
  }

  try {
    const { success, limit, remaining, reset } = await passwordChangeRateLimit.limit(userId);
    return { success, limit, remaining, reset };
  } catch (error) {
    console.error('Password change rate limit error:', error);
    return checkMemoryRateLimit(`pwd:${userId}`, 5, 5 * 60 * 1000);
  }
}
