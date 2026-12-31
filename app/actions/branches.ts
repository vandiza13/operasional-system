'use server';

import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { getVerifiedSession } from '@/lib/session';
import { logSecurityEvent } from '@/lib/audit';

const RESERVED_BRANCH_NAMES = new Set(['all', 'semua', 'legacy', 'pusat', 'pusat / sebelum multi-branch']);
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

function sanitizeBranchName(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().replace(/\s+/g, ' ');
}

function validateBranchName(name: string): string | null {
  if (!name || name.length < 2) return 'Nama branch minimal 2 karakter.';
  if (name.length > 80) return 'Nama branch maksimal 80 karakter.';
  if (FORMULA_PREFIX_RE.test(name)) {
    return 'Nama branch tidak boleh diawali karakter simbol (=, +, -, @).';
  }
  if (RESERVED_BRANCH_NAMES.has(name.toLowerCase())) {
    return 'Nama tersebut dicadangkan sistem. Gunakan nama cabang lain.';
  }
  return null;
}

function revalidateBranchPaths() {
  revalidatePath('/admin');
  revalidatePath('/admin/branches');
  revalidatePath('/admin/approval');
  revalidatePath('/admin/queue');
  revalidatePath('/admin/ledger');
  revalidatePath('/admin/manage');
  revalidatePath('/admin/report');
  revalidatePath('/submit');
}

/**
 * Ambil konfigurasi Multi-Branch & daftar branch aktif untuk form teknisi / client.
 */
export async function getBranchConfigForClient() {
  try {
    const session = await getVerifiedSession();
    if (!session) {
      return { success: false, multiBranchEnabled: false, branches: [] as { id: string; name: string }[] };
    }

    const [setting, branches] = await Promise.all([
      prisma.systemSetting.findUnique({
        where: { id: 'default' },
        select: { multiBranchEnabled: true },
      }),
      prisma.branch.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
    ]);

    return {
      success: true,
      multiBranchEnabled: Boolean(setting?.multiBranchEnabled),
      branches,
    };
  } catch (error) {
    console.error('Error fetching branch config for client:', error);
    return { success: false, multiBranchEnabled: false, branches: [] as { id: string; name: string }[] };
  }
}

/**
 * Aktifkan / Nonaktifkan Mode Multi-Branch (SUPER_ADMIN ONLY — Atomic lock)
 */
export async function toggleMultiBranchMode(formData: FormData) {
  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const enabled = formData.get('enabled') === 'true';

    const outcome = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT IGNORE INTO SystemSetting (id, multiBranchEnabled, updatedAt)
        VALUES ('default', false, NOW())
      `;
      await tx.$queryRaw`
        SELECT id FROM SystemSetting WHERE id = 'default' FOR UPDATE
      `;

      if (enabled) {
        const activeCount = await tx.branch.count({ where: { isActive: true } });
        if (activeCount === 0) {
          return {
            ok: false,
            message: 'Tambahkan minimal 1 branch aktif (mis. Bekasi atau Karawang) sebelum mengaktifkan Mode Multi-Branch.',
          };
        }
      } else {
        // Cegah mematikan Multi-Branch saat masih ada bon PENDING/APPROVED milik cabang khusus
        // agar antrean pencairan dan saldo kas per cabang tidak pernah tertukar
        const openBranchedCount = await tx.expense.count({
          where: {
            branchId: { not: null },
            status: { in: ['PENDING', 'APPROVED'] },
          },
        });
        if (openBranchedCount > 0) {
          return {
            ok: false,
            message: `Masih ada ${openBranchedCount} bon aktif (PENDING/APPROVED) yang terikat ke branch khusus. Selesaikan verifikasi/pencairan terlebih dahulu sebelum mematikan Mode Multi-Branch agar saldo kas tidak tertukar.`,
          };
        }
      }

      await tx.systemSetting.update({
        where: { id: 'default' },
        data: { multiBranchEnabled: enabled },
      });

      return { ok: true };
    });

    if (!outcome.ok) {
      return { success: false, message: outcome.message || 'Gagal mengubah mode Multi-Branch.' };
    }

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'MULTI_BRANCH_MODE_UPDATED',
      targetType: 'SystemSetting',
      targetId: 'default',
      details: { multiBranchEnabled: enabled },
    });

    revalidateBranchPaths();

    return {
      success: true,
      message: enabled
        ? 'Mode Multi-Branch berhasil DIAKTIFKAN. Operasional & saldo kas kini dipisah per branch.'
        : 'Mode Multi-Branch DINONAKTIFKAN. Sistem kembali ke mode satu divisi.',
    };
  } catch (error) {
    console.error('Error toggling multi-branch mode:', error);
    return { success: false, message: 'Gagal mengubah mode Multi-Branch.' };
  }
}

/**
 * Tambah Branch Baru (SUPER_ADMIN ONLY)
 */
export async function createBranch(formData: FormData) {
  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const rawName = (formData.get('name') as string) || '';
    const trimmedName = sanitizeBranchName(rawName);
    const validationErr = validateBranchName(trimmedName);
    if (validationErr) {
      return { success: false, message: validationErr };
    }

    const allBranches = await prisma.branch.findMany({ select: { id: true, name: true } });
    const duplicate = allBranches.find((b) => b.name.toLowerCase() === trimmedName.toLowerCase());
    if (duplicate) {
      return { success: false, message: `Branch "${trimmedName}" sudah terdaftar!` };
    }

    const created = await prisma.branch.create({
      data: { name: trimmedName, isActive: true },
      select: { id: true },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'BRANCH_CREATED',
      targetType: 'Branch',
      targetId: created.id,
      details: { name: trimmedName },
    });

    revalidateBranchPaths();
    return { success: true, message: `Branch "${trimmedName}" berhasil ditambahkan.` };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return { success: false, message: 'Nama branch tersebut sudah terdaftar!' };
    }
    console.error('Error creating branch:', error);
    return { success: false, message: 'Gagal menambahkan branch baru.' };
  }
}

/**
 * Ubah Nama Branch (SUPER_ADMIN ONLY)
 */
export async function updateBranch(formData: FormData) {
  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const id = (formData.get('id') as string)?.trim();
    const rawName = (formData.get('name') as string) || '';
    const trimmedName = sanitizeBranchName(rawName);

    if (!id) {
      return { success: false, message: 'ID branch tidak valid.' };
    }
    const validationErr = validateBranchName(trimmedName);
    if (validationErr) {
      return { success: false, message: validationErr };
    }

    const [existingTarget, otherBranches] = await Promise.all([
      prisma.branch.findUnique({ where: { id }, select: { id: true } }),
      prisma.branch.findMany({ where: { id: { not: id } }, select: { id: true, name: true } }),
    ]);

    if (!existingTarget) {
      return { success: false, message: 'Branch tidak ditemukan.' };
    }

    const duplicate = otherBranches.find((b) => b.name.toLowerCase() === trimmedName.toLowerCase());
    if (duplicate) {
      return { success: false, message: `Branch "${trimmedName}" sudah ada!` };
    }

    await prisma.branch.update({
      where: { id },
      data: { name: trimmedName },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'BRANCH_UPDATED',
      targetType: 'Branch',
      targetId: id,
      details: { name: trimmedName },
    });

    revalidateBranchPaths();
    return { success: true, message: 'Nama branch berhasil diperbarui.' };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return { success: false, message: 'Nama branch tersebut sudah digunakan!' };
    }
    console.error('Error updating branch:', error);
    return { success: false, message: 'Gagal memperbarui branch.' };
  }
}

/**
 * Aktifkan / Nonaktifkan Branch (SUPER_ADMIN ONLY — Atomic lock anti 0-active-branch race)
 */
export async function toggleBranchStatus(formData: FormData) {
  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const id = (formData.get('id') as string)?.trim();
    if (!id) return { success: false, message: 'ID branch tidak valid.' };

    const outcome = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT IGNORE INTO SystemSetting (id, multiBranchEnabled, updatedAt)
        VALUES ('default', false, NOW())
      `;
      await tx.$queryRaw`
        SELECT id FROM SystemSetting WHERE id = 'default' FOR UPDATE
      `;
      await tx.$queryRaw`
        SELECT id FROM Branch WHERE id = ${id} FOR UPDATE
      `;

      const [branch, setting] = await Promise.all([
        tx.branch.findUnique({ where: { id }, select: { id: true, name: true, isActive: true } }),
        tx.systemSetting.findUnique({ where: { id: 'default' }, select: { multiBranchEnabled: true } }),
      ]);

      if (!branch) return { ok: false, message: 'Branch tidak ditemukan.' };

      if (branch.isActive && setting?.multiBranchEnabled) {
        const otherActive = await tx.branch.count({ where: { isActive: true, id: { not: id } } });
        if (otherActive === 0) {
          return {
            ok: false,
            message: 'Tidak dapat menonaktifkan branch terakhir yang aktif saat Mode Multi-Branch menyala.',
          };
        }
      }

      const nextActive = !branch.isActive;
      await tx.branch.update({
        where: { id },
        data: { isActive: nextActive },
      });

      return { ok: true, name: branch.name, nextActive };
    });

    if (!outcome.ok) {
      return { success: false, message: outcome.message || 'Gagal mengubah status branch.' };
    }

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'BRANCH_STATUS_TOGGLED',
      targetType: 'Branch',
      targetId: id,
      details: { name: outcome.name, isActive: outcome.nextActive },
    });

    revalidateBranchPaths();
    return {
      success: true,
      message: `Branch "${outcome.name}" berhasil ${outcome.nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`,
    };
  } catch (error) {
    console.error('Error toggling branch status:', error);
    return { success: false, message: 'Gagal mengubah status branch.' };
  }
}

/**
 * Hapus Branch Permanen (SUPER_ADMIN ONLY — Atomic lock mencegah ON DELETE SET NULL race condition)
 */
export async function deleteBranch(formData: FormData) {
  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const id = (formData.get('id') as string)?.trim();
    if (!id) return { success: false, message: 'ID branch tidak valid.' };

    const outcome = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT IGNORE INTO SystemSetting (id, multiBranchEnabled, updatedAt)
        VALUES ('default', false, NOW())
      `;
      await tx.$queryRaw`
        SELECT id FROM SystemSetting WHERE id = 'default' FOR UPDATE
      `;
      await tx.$queryRaw`
        SELECT id FROM Branch WHERE id = ${id} FOR UPDATE
      `;

      const [branch, setting, expenseCount, ledgerCount, payoutCount] = await Promise.all([
        tx.branch.findUnique({ where: { id }, select: { id: true, name: true, isActive: true } }),
        tx.systemSetting.findUnique({ where: { id: 'default' }, select: { multiBranchEnabled: true } }),
        tx.expense.count({ where: { branchId: id } }),
        tx.operationalLedger.count({ where: { branchId: id } }),
        tx.payoutBatch.count({ where: { branchId: id } }),
      ]);

      if (!branch) return { ok: false, message: 'Branch tidak ditemukan.' };

      if (expenseCount > 0 || ledgerCount > 0 || payoutCount > 0) {
        return {
          ok: false,
          message: `Branch "${branch.name}" tidak dapat dihapus karena memiliki ${expenseCount} bon & ${ledgerCount} transaksi kas. Nonaktifkan saja agar data sejarah tetap aman.`,
        };
      }

      if (branch.isActive && setting?.multiBranchEnabled) {
        const otherActive = await tx.branch.count({ where: { isActive: true, id: { not: id } } });
        if (otherActive === 0) {
          return {
            ok: false,
            message: 'Tidak dapat menghapus branch aktif terakhir saat Mode Multi-Branch menyala.',
          };
        }
      }

      await tx.branch.delete({ where: { id } });
      return { ok: true, name: branch.name };
    });

    if (!outcome.ok) {
      return { success: false, message: outcome.message || 'Gagal menghapus branch.' };
    }

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'BRANCH_DELETED',
      targetType: 'Branch',
      targetId: id,
      details: { name: outcome.name },
    });

    revalidateBranchPaths();
    return { success: true, message: `Branch "${outcome.name}" berhasil dihapus.` };
  } catch (error) {
    console.error('Error deleting branch:', error);
    return { success: false, message: 'Gagal menghapus branch.' };
  }
}
