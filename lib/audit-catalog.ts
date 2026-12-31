export type AuditCategoryKey = 'ALL' | 'FINANCE' | 'EXPENSE' | 'SECURITY' | 'SYSTEM';

export type AuditBadgeTone = 'emerald' | 'blue' | 'amber' | 'rose' | 'neutral';

export interface AuditActionMeta {
  label: string;
  category: Exclude<AuditCategoryKey, 'ALL'>;
  tone: AuditBadgeTone;
}

export const AUDIT_CATEGORIES: { key: AuditCategoryKey; label: string }[] = [
  { key: 'ALL', label: 'Semua' },
  { key: 'FINANCE', label: 'Keuangan & Kas' },
  { key: 'EXPENSE', label: 'Verifikasi & Bon' },
  { key: 'SECURITY', label: 'User & Keamanan' },
  { key: 'SYSTEM', label: 'Branch & Sistem' },
];

export const AUDIT_ACTION_META: Record<string, AuditActionMeta> = {
  // Keuangan & Kas
  LEDGER_TOP_UP: { label: 'Top-Up Kas', category: 'FINANCE', tone: 'emerald' },
  PAYOUT_DISBURSEMENT: { label: 'Pencairan Dana', category: 'FINANCE', tone: 'blue' },
  LEDGER_ENTRY_ADDED: { label: 'Tambah Entri Kas', category: 'FINANCE', tone: 'emerald' },
  LEDGER_ENTRY_UPDATED: { label: 'Ubah Entri Kas', category: 'FINANCE', tone: 'amber' },
  LEDGER_ENTRY_DELETED: { label: 'Hapus Entri Kas', category: 'FINANCE', tone: 'rose' },

  // Verifikasi & Bon
  EXPENSE_APPROVED: { label: 'Setujui Bon', category: 'EXPENSE', tone: 'emerald' },
  EXPENSE_BATCH_APPROVED: { label: 'Approve Massal', category: 'EXPENSE', tone: 'emerald' },
  EXPENSE_REJECTED: { label: 'Tolak Bon', category: 'EXPENSE', tone: 'rose' },
  EXPENSE_UPDATED: { label: 'Koreksi / Edit Bon', category: 'EXPENSE', tone: 'amber' },
  EXPENSE_DELETED: { label: 'Hapus Bon', category: 'EXPENSE', tone: 'rose' },
  EXPENSE_BULK_DELETED: { label: 'Hapus Bon Massal', category: 'EXPENSE', tone: 'rose' },
  EXPENSE_BULK_STATUS_UPDATED: { label: 'Ubah Status Massal', category: 'EXPENSE', tone: 'amber' },
  EXPENSE_BULK_CATEGORY_UPDATED: { label: 'Ubah Kategori Massal', category: 'EXPENSE', tone: 'blue' },

  // User & Keamanan
  TECHNICIAN_CREATED: { label: 'Tambah Teknisi', category: 'SECURITY', tone: 'emerald' },
  TECHNICIAN_UPDATED: { label: 'Edit Teknisi', category: 'SECURITY', tone: 'blue' },
  TECHNICIAN_PASSWORD_RESET: { label: 'Reset Password Teknisi', category: 'SECURITY', tone: 'amber' },
  TECHNICIAN_UNLOCKED: { label: 'Buka Kunci Teknisi', category: 'SECURITY', tone: 'emerald' },
  USER_UPDATED: { label: 'Edit User / Role', category: 'SECURITY', tone: 'blue' },
  USER_PASSWORD_RESET: { label: 'Reset Password User', category: 'SECURITY', tone: 'amber' },
  USER_UNLOCKED: { label: 'Buka Kunci User', category: 'SECURITY', tone: 'emerald' },
  USER_DELETED: { label: 'Hapus User', category: 'SECURITY', tone: 'rose' },
  PROFILE_EMAIL_CHANGED: { label: 'Ubah Email Profil', category: 'SECURITY', tone: 'amber' },
  SELF_PASSWORD_CHANGED: { label: 'Ganti Password Mandiri', category: 'SECURITY', tone: 'neutral' },

  // Branch & Sistem
  MULTI_BRANCH_MODE_UPDATED: { label: 'Ubah Mode Multi-Branch', category: 'SYSTEM', tone: 'amber' },
  BRANCH_CREATED: { label: 'Tambah Branch', category: 'SYSTEM', tone: 'emerald' },
  BRANCH_UPDATED: { label: 'Edit Branch', category: 'SYSTEM', tone: 'blue' },
  BRANCH_STATUS_TOGGLED: { label: 'Ubah Status Branch', category: 'SYSTEM', tone: 'amber' },
  BRANCH_DELETED: { label: 'Hapus Branch', category: 'SYSTEM', tone: 'rose' },
  CATEGORY_CREATED: { label: 'Tambah Kategori', category: 'SYSTEM', tone: 'emerald' },
  CATEGORY_UPDATED: { label: 'Edit Kategori', category: 'SYSTEM', tone: 'blue' },
  CATEGORY_STATUS_TOGGLED: { label: 'Ubah Status Kategori', category: 'SYSTEM', tone: 'amber' },
  CATEGORY_DELETED: { label: 'Hapus Kategori', category: 'SYSTEM', tone: 'rose' },
  DATABASE_RESET_RESEED: { label: 'Reset & Reseed DB', category: 'SYSTEM', tone: 'rose' },
  DATABASE_COMPLETE_WIPE: { label: 'Wipe Total DB', category: 'SYSTEM', tone: 'rose' },
};

export function getActionsByCategory(category: AuditCategoryKey): string[] | null {
  if (category === 'ALL') return null;
  return Object.entries(AUDIT_ACTION_META)
    .filter(([, meta]) => meta.category === category)
    .map(([action]) => action);
}

export function getAuditActionMeta(action: string): AuditActionMeta {
  return (
    AUDIT_ACTION_META[action] ?? {
      label: action.replace(/_/g, ' '),
      category: 'SYSTEM',
      tone: 'neutral',
    }
  );
}

const CURRENCY_KEYS = new Set([
  'amount',
  'totalAmount',
  'totalPayout',
  'newBalance',
  'originalAmount',
  'finalAmount',
  'oldAmount',
  'newAmount',
]);

export function formatRpCompact(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(value);
}

export function parseAuditDetails(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export function summarizeAuditLog(
  action: string,
  targetType: string,
  targetId: string | null,
  detailsRaw: string | null
): string {
  const details = parseAuditDetails(detailsRaw);
  if (!details) {
    return targetId ? `${targetType} #${targetId.slice(-8)}` : targetType;
  }

  switch (action) {
    case 'LEDGER_TOP_UP': {
      const amt = typeof details.amount === 'number' ? formatRpCompact(details.amount) : '';
      const bal = typeof details.newBalance === 'number' ? ` · Saldo: ${formatRpCompact(details.newBalance)}` : '';
      return amt ? `Top-Up ${amt}${bal}` : 'Top-Up saldo operasional';
    }
    case 'PAYOUT_DISBURSEMENT': {
      const amt = typeof details.totalPayout === 'number' ? formatRpCompact(details.totalPayout) : '';
      const cnt = typeof details.expenseCount === 'number' ? `${details.expenseCount} bon` : '';
      const ref = typeof details.paymentReference === 'string' && details.paymentReference ? ` · Ref: ${details.paymentReference}` : '';
      return [cnt, amt].filter(Boolean).join(' · ') + ref || 'Pencairan dana teknisi';
    }
    case 'EXPENSE_APPROVED': {
      const tech = typeof details.technicianName === 'string' && details.technicianName ? `${details.technicianName} · ` : '';
      const corrected = Boolean(details.amountCorrected);
      if (
        corrected &&
        typeof details.originalAmount === 'number' &&
        typeof details.finalAmount === 'number'
      ) {
        return `${tech}Koreksi ${formatRpCompact(details.originalAmount)} → ${formatRpCompact(details.finalAmount)}`;
      }
      const amt = typeof details.finalAmount === 'number' ? formatRpCompact(details.finalAmount) : '';
      return `${tech}${amt || 'Disetujui'}`;
    }
    case 'EXPENSE_BATCH_APPROVED': {
      const cnt = typeof details.count === 'number' ? `${details.count} bon` : '';
      const amt = typeof details.totalAmount === 'number' ? formatRpCompact(details.totalAmount) : '';
      return [cnt, amt].filter(Boolean).join(' · ') || 'Persetujuan massal';
    }
    case 'EXPENSE_REJECTED': {
      const tech = typeof details.technicianName === 'string' && details.technicianName ? `${details.technicianName} · ` : '';
      const reason = typeof details.reason === 'string' && details.reason ? details.reason : 'Tanpa alasan';
      return `${tech}${reason}`;
    }
    case 'MULTI_BRANCH_MODE_UPDATED': {
      const enabled = details.multiBranchEnabled;
      return enabled ? 'Mengaktifkan Mode Multi-Branch' : 'Menonaktifkan Mode Multi-Branch';
    }
    case 'BRANCH_CREATED':
    case 'BRANCH_UPDATED':
    case 'BRANCH_DELETED':
    case 'BRANCH_STATUS_TOGGLED': {
      const name = typeof details.name === 'string' ? details.name : typeof details.newName === 'string' ? details.newName : null;
      const active = typeof details.isActive === 'boolean' ? (details.isActive ? 'Aktif' : 'Nonaktif') : null;
      return [name ? `Branch ${name}` : null, active].filter(Boolean).join(' · ') || 'Perubahan branch';
    }
    default: {
      const parts: string[] = [];
      for (const [k, v] of Object.entries(details)) {
        if (v === null || v === undefined || v === '') continue;
        if (Array.isArray(v)) {
          parts.push(`${k}: ${v.length} item`);
        } else if (typeof v === 'number' && CURRENCY_KEYS.has(k)) {
          parts.push(`${k}: ${formatRpCompact(v)}`);
        } else if (typeof v === 'boolean') {
          parts.push(`${k}: ${v ? 'Ya' : 'Tidak'}`);
        } else if (typeof v === 'string' || typeof v === 'number') {
          parts.push(`${k}: ${String(v).slice(0, 48)}`);
        }
        if (parts.length >= 3) break;
      }
      if (parts.length > 0) return parts.join(' · ');
      return targetId ? `${targetType} #${targetId.slice(-8)}` : targetType;
    }
  }
}

export function formatDetailValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'boolean') return value ? 'Ya' : 'Tidak';
  if (typeof value === 'number') {
    return CURRENCY_KEYS.has(key) ? formatRpCompact(value) : value.toLocaleString('id-ID');
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return value.map((v) => String(v)).join(', ');
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}
