import { cache } from 'react';
import prisma from '@/lib/prisma';
import {
  LEGACY_BRANCH_PARAM,
  ALL_BRANCH_PARAM,
  LEGACY_BRANCH_LABEL,
  LEGACY_BRANCH_SHORT_LABEL,
  slugifyBranchFilename,
  type BranchSummary,
} from './branch-constants';

export {
  LEGACY_BRANCH_PARAM,
  ALL_BRANCH_PARAM,
  LEGACY_BRANCH_LABEL,
  LEGACY_BRANCH_SHORT_LABEL,
  slugifyBranchFilename,
  type BranchSummary,
};

export interface SystemBranchConfig {
  multiBranchEnabled: boolean;
  branches: BranchSummary[];
  activeBranches: BranchSummary[];
}

export interface ResolvedBranchContext {
  multiBranchEnabled: boolean;
  /** URL query value (`branch.id` | `'LEGACY'` | `'ALL'` | `null` when single-division mode) */
  branchParam: string | null;
  /** Database foreign key value (`branch.id` or `null` for legacy / single-division / ALL) */
  branchId: string | null;
  isLegacy: boolean;
  isAll: boolean;
  branchName: string;
  shortBranchName: string;
}

/**
 * Fetches global Multi-Branch setting and branch list (cached per server request via React.cache).
 */
export const getSystemBranchConfig = cache(async (): Promise<SystemBranchConfig> => {
  const [setting, branches] = await Promise.all([
    prisma.systemSetting.findUnique({
      where: { id: 'default' },
      select: { multiBranchEnabled: true },
    }),
    prisma.branch.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      select: { id: true, name: true, isActive: true },
    }),
  ]);

  const activeBranches = branches.filter((b) => b.isActive);

  return {
    multiBranchEnabled: Boolean(setting?.multiBranchEnabled),
    branches,
    activeBranches,
  };
});

/**
 * Resolves the active branch scope for an Admin page or API request.
 * Guarantees strict financial isolation when `multiBranchEnabled === true`:
 * unless `allowAll` is explicitly enabled (for non-financial audit views),
 * every view resolves to exactly ONE branch or `LEGACY` (never mixed).
 */
export function resolveBranchContext(
  config: SystemBranchConfig,
  rawBranchParam?: string | null,
  options?: {
    allowAll?: boolean;
    preferredBranchParam?: string | null;
  }
): ResolvedBranchContext {
  if (!config.multiBranchEnabled) {
    return {
      multiBranchEnabled: false,
      branchParam: null,
      branchId: null,
      isLegacy: true,
      isAll: false,
      branchName: LEGACY_BRANCH_LABEL,
      shortBranchName: LEGACY_BRANCH_SHORT_LABEL,
    };
  }

  const normalized = (rawBranchParam || '').trim();

  if (options?.allowAll && normalized === ALL_BRANCH_PARAM) {
    return {
      multiBranchEnabled: true,
      branchParam: ALL_BRANCH_PARAM,
      branchId: null,
      isLegacy: false,
      isAll: true,
      branchName: 'Semua Branch',
      shortBranchName: 'Semua',
    };
  }

  if (normalized === LEGACY_BRANCH_PARAM) {
    return {
      multiBranchEnabled: true,
      branchParam: LEGACY_BRANCH_PARAM,
      branchId: null,
      isLegacy: true,
      isAll: false,
      branchName: LEGACY_BRANCH_LABEL,
      shortBranchName: LEGACY_BRANCH_SHORT_LABEL,
    };
  }

  if (normalized) {
    const matched = config.branches.find((b) => b.id === normalized);
    if (matched) {
      return {
        multiBranchEnabled: true,
        branchParam: matched.id,
        branchId: matched.id,
        isLegacy: false,
        isAll: false,
        branchName: matched.name,
        shortBranchName: matched.name,
      };
    }
  }

  // Fallback when no explicit valid param was provided
  if (options?.preferredBranchParam) {
    if (options.preferredBranchParam === LEGACY_BRANCH_PARAM) {
      return {
        multiBranchEnabled: true,
        branchParam: LEGACY_BRANCH_PARAM,
        branchId: null,
        isLegacy: true,
        isAll: false,
        branchName: LEGACY_BRANCH_LABEL,
        shortBranchName: LEGACY_BRANCH_SHORT_LABEL,
      };
    }
    const pref = config.branches.find((b) => b.id === options.preferredBranchParam);
    if (pref) {
      return {
        multiBranchEnabled: true,
        branchParam: pref.id,
        branchId: pref.id,
        isLegacy: false,
        isAll: false,
        branchName: pref.name,
        shortBranchName: pref.name,
      };
    }
  }

  const firstBranch = config.activeBranches[0] ?? config.branches[0] ?? null;
  if (firstBranch) {
    return {
      multiBranchEnabled: true,
      branchParam: firstBranch.id,
      branchId: firstBranch.id,
      isLegacy: false,
      isAll: false,
      branchName: firstBranch.name,
      shortBranchName: firstBranch.name,
    };
  }

  return {
    multiBranchEnabled: true,
    branchParam: LEGACY_BRANCH_PARAM,
    branchId: null,
    isLegacy: true,
    isAll: false,
    branchName: LEGACY_BRANCH_LABEL,
    shortBranchName: LEGACY_BRANCH_SHORT_LABEL,
  };
}

type PrismaTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Mengunci baris induk Branch (atau singleton SystemSetting untuk LEGACY/NULL) dengan FOR UPDATE
 * sebelum membaca/menulis OperationalLedger.
 * Mencegah phantom-lock race condition saat branch baru masih memiliki 0 baris di OperationalLedger,
 * sekaligus memungkinkan transaksi antar branch berbeda berjalan paralel tanpa saling memblokir.
 */
export async function acquireBranchLedgerLock(tx: PrismaTx, branchId: string | null): Promise<number> {
  if (branchId !== null) {
    const lockedBranch = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM Branch WHERE id = ${branchId} FOR UPDATE
    `;
    if (lockedBranch.length === 0) {
      throw new Error('CONFLICT: Branch tujuan tidak ditemukan atau sudah dihapus.');
    }

    const lastLedgers = await tx.$queryRaw<{ balance: any }[]>`
      SELECT balance FROM OperationalLedger
      WHERE branchId = ${branchId}
      ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
    `;
    return lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;
  }

  // Pastikan baris singleton SystemSetting ada lalu kunci sebagai mutex untuk buku kas LEGACY (branchId IS NULL)
  await tx.$executeRaw`
    INSERT IGNORE INTO SystemSetting (id, multiBranchEnabled, updatedAt)
    VALUES ('default', false, NOW())
  `;
  await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM SystemSetting WHERE id = 'default' FOR UPDATE
  `;

  const lastLedgers = await tx.$queryRaw<{ balance: any }[]>`
    SELECT balance FROM OperationalLedger
    WHERE branchId IS NULL
    ORDER BY createdAt DESC, id DESC LIMIT 1 FOR UPDATE
  `;
  return lastLedgers.length > 0 ? Number(lastLedgers[0].balance) : 0;
}
