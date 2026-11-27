/**
 * Security utilities for URL validation, financial input sanitization,
 * spreadsheet formula-injection protection, IP extraction, and environment guards.
 */

const ALLOWED_BLOB_HOST_SUFFIX = '.blob.vercel-storage.com';
const MAX_DECIMAL_AMOUNT = 9_999_999_999.99; // Matches Prisma Decimal(12, 2)

/**
 * Validates that a URL is an HTTPS Vercel Blob URL.
 * Optionally enforces that the blob pathname belongs to a specific user's namespace (`claims/<userId>/`).
 */
export function isValidBlobUrl(raw: unknown, requiredUserId?: string): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;

  const host = parsed.hostname.toLowerCase();
  const isVercelBlobHost =
    host === 'blob.vercel-storage.com' || host.endsWith(ALLOWED_BLOB_HOST_SUFFIX);
  if (!isVercelBlobHost) return false;

  if (parsed.pathname.includes('..') || parsed.pathname.includes('\\')) return false;

  if (requiredUserId) {
    const expectedPrefix = `/claims/${requiredUserId}/`;
    if (!parsed.pathname.startsWith(expectedPrefix)) {
      return false;
    }
  }

  return true;
}

/**
 * Validates safe HTTP(S) URLs for client-side navigation/fallback opening.
 * Rejects javascript:, data:, vbscript:, file:, etc.
 */
export function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Parses and validates a positive finite monetary amount fitting Prisma Decimal(12, 2).
 */
export function parsePositiveAmount(raw: unknown, max: number = MAX_DECIMAL_AMOUNT): number | null {
  if (raw === null || raw === undefined) return null;
  const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(num) || num <= 0 || num > max) return null;
  return Math.round(num * 100) / 100;
}

/**
 * Neutralizes Spreadsheet / Excel Formula Injection (CSV/XLSX Injection, CWE-1236)
 * by prefixing strings starting with =, +, -, @, tab, or carriage return with a single quote.
 */
export function sanitizeExcelCell(value: unknown): string {
  if (value === null || value === undefined) return '-';
  const str = String(value);
  if (!str) return '-';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Extracts client IP safely from proxy headers (Vercel / reverse proxy aware).
 */
export function extractClientIp(headersList: Headers): string {
  const vercelIp = headersList.get('x-vercel-forwarded-for');
  if (vercelIp) {
    const first = vercelIp.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = headersList.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  const forwarded = headersList.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  return '127.0.0.1';
}

/**
 * Gates destructive/bootstrap admin routes (/api/reset, /api/super, seed reset).
 * Disabled in production unless explicitly opted-in via ALLOW_DANGEROUS_DB_RESET=true.
 */
export function isDangerousAdminRouteEnabled(): boolean {
  if (process.env.NODE_ENV !== 'production') return true;
  return process.env.ALLOW_DANGEROUS_DB_RESET === 'true';
}
