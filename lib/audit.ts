import { headers } from 'next/headers';
import prisma from '@/lib/prisma';
import { extractClientIp } from '@/lib/security';

export interface SecurityAuditEvent {
  actorId: string;
  actorRole: string;
  actorName?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN = /password|secret|token|cookie|hash/i;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) continue;
      cleaned[k] = sanitizeValue(v, depth + 1);
    }
    return cleaned;
  }
  return value;
}

function sanitizeAuditDetails(details?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!details) return undefined;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    cleaned[key] = sanitizeValue(value, 1);
  }
  return cleaned;
}

/**
 * Writes a structured JSON security audit entry to server logs AND persists it
 * permanently to the `AuditLog` database table for Super Admin inspection.
 * Never throws so auditing never breaks committed business transactions.
 */
export async function logSecurityEvent(event: SecurityAuditEvent): Promise<void> {
  try {
    let ip = 'unknown';
    try {
      const headersList = await headers();
      ip = extractClientIp(headersList);
    } catch {
      // headers() may be unavailable outside a request context
    }

    const sanitizedDetails = sanitizeAuditDetails(event.details);

    const payload = {
      event: 'SECURITY_AUDIT',
      timestamp: new Date().toISOString(),
      actorId: event.actorId,
      actorRole: event.actorRole,
      action: event.action,
      targetType: event.targetType,
      targetId: event.targetId ?? null,
      ip,
      ...(sanitizedDetails ? { details: sanitizedDetails } : {}),
    };

    console.info('[SECURITY_AUDIT]', JSON.stringify(payload));

    // Resolve actorName snapshot if not explicitly provided
    let resolvedActorName = event.actorName?.trim() || null;
    if (!resolvedActorName && event.actorId) {
      try {
        const actor = await prisma.user.findUnique({
          where: { id: event.actorId },
          select: { name: true },
        });
        resolvedActorName = actor?.name ?? null;
      } catch {
        // Ignore lookup error (e.g., after DB wipe)
      }
    }

    const detailsJson = sanitizedDetails ? JSON.stringify(sanitizedDetails).slice(0, 12000) : null;

    await prisma.auditLog.create({
      data: {
        actorId: event.actorId,
        actorRole: event.actorRole,
        actorName: resolvedActorName,
        action: event.action,
        targetType: event.targetType,
        targetId: event.targetId ?? null,
        ip: ip !== 'unknown' ? ip.slice(0, 64) : null,
        details: detailsJson,
      },
    });
  } catch (err) {
    console.error('[SECURITY_AUDIT_ERROR]', err);
  }
}
