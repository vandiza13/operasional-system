import { headers } from 'next/headers';
import { extractClientIp } from '@/lib/security';

export interface SecurityAuditEvent {
  actorId: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN = /password|secret|token|cookie|hash/i;

function sanitizeAuditDetails(details?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!details) return undefined;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    cleaned[key] = value;
  }
  return cleaned;
}

/**
 * Writes a structured JSON security audit entry to server logs.
 * Designed for log aggregation (Vercel Logs / SIEM) and ready to wire to a DB AuditLog table.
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

    const payload = {
      event: 'SECURITY_AUDIT',
      timestamp: new Date().toISOString(),
      actorId: event.actorId,
      actorRole: event.actorRole,
      action: event.action,
      targetType: event.targetType,
      targetId: event.targetId ?? null,
      ip,
      ...(event.details ? { details: sanitizeAuditDetails(event.details) } : {}),
    };

    console.info('[SECURITY_AUDIT]', JSON.stringify(payload));
  } catch (err) {
    console.error('[SECURITY_AUDIT_ERROR]', err);
  }
}
