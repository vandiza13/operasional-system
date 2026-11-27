import prisma from '@/lib/prisma';
import { redirect } from 'next/navigation';
import { createCategory, updateCategory, toggleCategoryStatus, deleteCategory } from '@/app/actions/categories';
import { revalidatePath } from 'next/cache';
import CategoriesTable from '@/app/components/CategoriesTable';
import CreateCategoryForm from '@/app/components/CreateCategoryForm';
import { getVerifiedSession } from '@/lib/session';
import { Folder } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function CategoriesPage() {
  const session = await getVerifiedSession();
  if (!session) redirect('/login');
  if (session.userRole !== 'SUPER_ADMIN') redirect('/admin');

  const categories = await prisma.expenseCategory.findMany({
    orderBy: { createdAt: 'desc' }
  });

  async function handleCreateCategory(formData: FormData) {
    'use server'
    const result = await createCategory(formData);
    if (result.success) {
      revalidatePath('/admin/categories');
    }
    return result;
  }

  async function handleUpdateCategory(formData: FormData) {
    'use server'
    const result = await updateCategory(formData);
    if (result.success) {
      revalidatePath('/admin/categories');
    }
    return result;
  }

  async function handleToggleStatus(formData: FormData) {
    'use server'
    const result = await toggleCategoryStatus(formData);
    if (result.success) {
      revalidatePath('/admin/categories');
    }
    return result;
  }

  async function handleDeleteCategory(formData: FormData) {
    'use server'
    const result = await deleteCategory(formData);
    if (result.success) {
      revalidatePath('/admin/categories');
    }
    return result;
  }

  return (
    <div className="space-y-6">

      {/* HEADER PAGE */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <Folder className="w-6 h-6 text-body" /> Manajemen Kategori
          </h2>
          <p className="text-sm text-body mt-1">
            Kelola kategori pengeluaran untuk sistem reimbursement.
          </p>
        </div>
        <div className="bg-muted-surface text-ink px-3.5 py-2 rounded-lg text-sm font-semibold border border-line self-start sm:self-auto tabular-nums">
          {categories.length} Kategori
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* KOLOM KIRI: FORM TAMBAH KATEGORI */}
        <div className="lg:col-span-5 2xl:col-span-4">
          <CreateCategoryForm createAction={handleCreateCategory} />
        </div>

        {/* KOLOM KANAN: DAFTAR KATEGORI */}
        <div className="lg:col-span-7 2xl:col-span-8 space-y-4">
          <CategoriesTable
            categories={categories}
            updateCategoryAction={handleUpdateCategory}
            toggleStatusAction={handleToggleStatus}
            deleteCategoryAction={handleDeleteCategory}
          />
        </div>

      </div>
    </div>
  );
}
