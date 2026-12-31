'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getVerifiedSession } from '@/lib/session';
import { logSecurityEvent } from '@/lib/audit';

const RESERVED_BRANCH_NAMES = new Set(['all', 'semua', 'legacy', 'pusat', 'pusat / sebelum multi-branch']);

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
 * Aktifkan / Nonaktifkan Mode Multi-Branch (SUPER_ADMIN ONLY)
 */
export async function toggleMultiBranchMode(formData: FormData) {
  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const enabled = formData.get('enabled') === 'true';

    if (enabled) {
      const activeCount = await prisma.branch.count({ where: { isActive: true } });
      if (activeCount === 0) {
        return {
          success: false,
          message: 'Tambahkan minimal 1 branch aktif (mis. Bekasi atau Karawang) sebelum mengaktifkan Mode Multi-Branch.',
        };
      }
    }

    await prisma.systemSetting.upsert({
      where: { id: 'default' },
      create: { id: 'default', multiBranchEnabled: enabled },
      update: { multiBranchEnabled: enabled },
    });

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
    const trimmedName = rawName.trim().replace(/\s+/g, ' ');

    if (!trimmedName || trimmedName.length < 2) {
      return { success: false, message: 'Nama branch minimal 2 karakter.' };
    }
    if (trimmedName.length > 80) {
      return { success: false, message: 'Nama branch maksimal 80 karakter.' };
    }
    if (RESERVED_BRANCH_NAMES.has(trimmedName.toLowerCase())) {
      return { success: false, message: 'Nama tersebut dicadangkan sistem. Gunakan nama cabang lain.' };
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
    const trimmedName = rawName.trim().replace(/\s+/g, ' ');

    if (!id || !trimmedName || trimmedName.length < 2) {
      return { success: false, message: 'ID dan nama branch minimal 2 karakter wajib diisi.' };
    }
    if (trimmedName.length > 80) {
      return { success: false, message: 'Nama branch maksimal 80 karakter.' };
    }
    if (RESERVED_BRANCH_NAMES.has(trimmedName.toLowerCase())) {
      return { success: false, message: 'Nama tersebut dicadangkan sistem. Gunakan nama cabang lain.' };
    }

    const allBranches = await prisma.branch.findMany({
      where: { id: { not: id } },
      select: { id: true, name: true },
    });
    const duplicate = allBranches.find((b) => b.name.toLowerCase() === trimmedName.toLowerCase());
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
    console.error('Error updating branch:', error);
    return { success: false, message: 'Gagal memperbarui branch.' };
  }
}

/**
 * Aktifkan / Nonaktifkan Branch (SUPER_ADMIN ONLY)
 */
export async function toggleBranchStatus(formData: FormData) {
  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const id = (formData.get('id') as string)?.trim();
    if (!id) return { success: false, message: 'ID branch tidak valid.' };

    const [branch, setting] = await Promise.all([
      prisma.branch.findUnique({ where: { id }, select: { id: true, name: true, isActive: true } }),
      prisma.systemSetting.findUnique({ where: { id: 'default' }, select: { multiBranchEnabled: true } }),
    ]);

    if (!branch) return { success: false, message: 'Branch tidak ditemukan.' };

    // Cegah menonaktifkan satu-satunya branch aktif saat mode Multi-Branch ON
    if (branch.isActive && setting?.multiBranchEnabled) {
      const otherActive = await prisma.branch.count({ where: { isActive: true, id: { not: id } } });
      if (otherActive === 0) {
        return {
          success: false,
          message: 'Tidak dapat menonaktifkan branch terakhir yang aktif saat Mode Multi-Branch menyala.',
        };
      }
    }

    await prisma.branch.update({
      where: { id },
      data: { isActive: !branch.isActive },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'BRANCH_STATUS_TOGGLED',
      targetType: 'Branch',
      targetId: id,
      details: { name: branch.name, isActive: !branch.isActive },
    });

    revalidateBranchPaths();
    return {
      success: true,
      message: `Branch "${branch.name}" berhasil ${branch.isActive ? 'dinonaktifkan' : 'diaktifkan'}.`,
    };
  } catch (error) {
    console.error('Error toggling branch status:', error);
    return { success: false, message: 'Gagal mengubah status branch.' };
  }
}

/**
 * Hapus Branch Permanen (SUPER_ADMIN ONLY — hanya jika belum dipakai bon / kas / pencairan)
 */
export async function deleteBranch(formData: FormData) {
  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const id = (formData.get('id') as string)?.trim();
    if (!id) return { success: false, message: 'ID branch tidak valid.' };

    const [branch, setting, expenseCount, ledgerCount, payoutCount] = await Promise.all([
      prisma.branch.findUnique({ where: { id }, select: { id: true, name: true, isActive: true } }),
      prisma.systemSetting.findUnique({ where: { id: 'default' }, select: { multiBranchEnabled: true } }),
      prisma.expense.count({ where: { branchId: id } }),
      prisma.operationalLedger.count({ where: { branchId: id } }),
      prisma.payoutBatch.count({ where: { branchId: id } }),
    ]);

    if (!branch) return { success: false, message: 'Branch tidak ditemukan.' };

    if (expenseCount > 0 || ledgerCount > 0 || payoutCount > 0) {
      return {
        success: false,
        message: `Branch "${branch.name}" tidak dapat dihapus karena memiliki ${expenseCount} bon & ${ledgerCount} transaksi kas. Nonaktifkan saja agar data sejarah tetap aman.`,
      };
    }

    if (branch.isActive && setting?.multiBranchEnabled) {
      const otherActive = await prisma.branch.count({ where: { isActive: true, id: { not: id } } });
      if (otherActive === 0) {
        return {
          success: false,
          message: 'Tidak dapat menghapus branch aktif terakhir saat Mode Multi-Branch menyala.',
        };
      }
    }

    await prisma.branch.delete({ where: { id } });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'BRANCH_DELETED',
      targetType: 'Branch',
      targetId: id,
      details: { name: branch.name },
    });

    revalidateBranchPaths();
    return { success: true, message: `Branch "${branch.name}" berhasil dihapus.` };
  } catch (error) {
    console.error('Error deleting branch:', error);
    return { success: false, message: 'Gagal menghapus branch.' };
  }
}
