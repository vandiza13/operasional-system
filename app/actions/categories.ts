'use server'

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { getVerifiedSession } from '@/lib/session';
import { logSecurityEvent } from '@/lib/audit';

export async function getAllCategories() {
  try {
    const session = await getVerifiedSession();
    if (!session) return { success: false, message: 'Unauthorized access.' };

    const categories = await prisma.expenseCategory.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });

    return {
      success: true,
      categories,
      total: categories.length,
    };
  } catch (error) {
    console.error('Error fetching categories:', error);
    return {
      success: false,
      message: 'Gagal mengambil data kategori.',
    };
  }
}

/**
 * Buat kategori baru (SUPER_ADMIN ONLY)
 */
export async function createCategory(formData: FormData) {
  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const name = formData.get('name') as string;
    if (!name || name.trim() === '') {
      return { success: false, message: 'Nama kategori wajib diisi!' };
    }

    const trimmedName = name.trim();
    if (trimmedName.length > 80) {
      return { success: false, message: 'Nama kategori maksimal 80 karakter.' };
    }

    const allCategories = await prisma.expenseCategory.findMany({
      select: { id: true, name: true },
    });

    const existing = allCategories.find(
      (cat) => cat.name.toLowerCase() === trimmedName.toLowerCase()
    );

    if (existing) {
      return { success: false, message: 'Kategori dengan nama tersebut sudah ada!' };
    }

    const created = await prisma.expenseCategory.create({
      data: { name: trimmedName },
      select: { id: true },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'CATEGORY_CREATED',
      targetType: 'ExpenseCategory',
      targetId: created.id,
      details: { name: trimmedName },
    });

    revalidatePath('/admin/categories');
    revalidatePath('/submit');

    return { success: true, message: 'Kategori berhasil ditambahkan!' };
  } catch (error) {
    console.error('Error creating category:', error);
    return { success: false, message: 'Gagal membuat kategori.' };
  }
}

/**
 * Update kategori (SUPER_ADMIN ONLY)
 */
export async function updateCategory(formData: FormData) {
  const id = (formData.get('id') as string)?.trim();
  const name = formData.get('name') as string;

  if (!id || !name || name.trim() === '') {
    return { success: false, message: 'Data tidak lengkap!' };
  }

  const trimmedName = name.trim();
  if (trimmedName.length > 80) {
    return { success: false, message: 'Nama kategori maksimal 80 karakter.' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const allCategories = await prisma.expenseCategory.findMany({
      where: { id: { not: id } },
      select: { id: true, name: true },
    });

    const existing = allCategories.find(
      (cat) => cat.name.toLowerCase() === trimmedName.toLowerCase()
    );

    if (existing) {
      return { success: false, message: 'Kategori dengan nama tersebut sudah ada!' };
    }

    await prisma.expenseCategory.update({
      where: { id },
      data: { name: trimmedName },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'CATEGORY_UPDATED',
      targetType: 'ExpenseCategory',
      targetId: id,
      details: { name: trimmedName },
    });

    revalidatePath('/admin/categories');
    revalidatePath('/submit');

    return { success: true, message: 'Kategori berhasil diupdate!' };
  } catch (error) {
    console.error('Error updating category:', error);
    return { success: false, message: 'Gagal mengupdate kategori.' };
  }
}

/**
 * Toggle status aktif/nonaktif kategori (SUPER_ADMIN ONLY)
 */
export async function toggleCategoryStatus(formData: FormData) {
  const id = (formData.get('id') as string)?.trim();

  if (!id) {
    return { success: false, message: 'ID kategori tidak valid!' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const category = await prisma.expenseCategory.findUnique({
      where: { id },
    });

    if (!category) {
      return { success: false, message: 'Kategori tidak ditemukan!' };
    }

    await prisma.expenseCategory.update({
      where: { id },
      data: { isActive: !category.isActive },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'CATEGORY_STATUS_TOGGLED',
      targetType: 'ExpenseCategory',
      targetId: id,
      details: { isActive: !category.isActive },
    });

    revalidatePath('/admin/categories');
    revalidatePath('/submit');

    return {
      success: true,
      message: `Kategori ${category.isActive ? 'dinonaktifkan' : 'diaktifkan'}!`,
    };
  } catch (error) {
    console.error('Error toggling category:', error);
    return { success: false, message: 'Gagal mengubah status kategori.' };
  }
}

/**
 * Hapus kategori (SUPER_ADMIN ONLY, hanya jika tidak dipakai expense)
 */
export async function deleteCategory(formData: FormData) {
  const id = (formData.get('id') as string)?.trim();

  if (!id) {
    return { success: false, message: 'ID kategori tidak valid!' };
  }

  try {
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
    }

    const expensesUsingCategory = await prisma.expense.count({
      where: { categoryId: id },
    });

    if (expensesUsingCategory > 0) {
      return {
        success: false,
        message: `Kategori tidak bisa dihapus karena sedang digunakan oleh ${expensesUsingCategory} laporan!`,
      };
    }

    await prisma.expenseCategory.delete({
      where: { id },
    });

    await logSecurityEvent({
      actorId: session.userId,
      actorRole: session.userRole,
      action: 'CATEGORY_DELETED',
      targetType: 'ExpenseCategory',
      targetId: id,
    });

    revalidatePath('/admin/categories');
    revalidatePath('/submit');

    return { success: true, message: 'Kategori berhasil dihapus!' };
  } catch (error) {
    console.error('Error deleting category:', error);
    return { success: false, message: 'Gagal menghapus kategori.' };
  }
}
