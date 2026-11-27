import prisma from '@/lib/prisma';
import AddTechnicianForm from '@/app/components/AddTechnicianForm';
import TechniciansTable from '@/app/components/TechniciansTable';
import { editTechnician, resetTechnicianPassword, unlockTechnicianAccount } from '@/app/actions/admin';
import { revalidatePath } from 'next/cache';
import { Users, ClipboardList, Inbox } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function TechniciansPage() {
  const technicians = await prisma.user.findMany({
    where: { role: 'TECHNICIAN' },
    orderBy: { createdAt: 'desc' }
  });

  async function handleEditTechnician(formData: FormData) {
    'use server'
    const result = await editTechnician(formData);
    revalidatePath('/admin/technicians');
    return result;
  }

  async function handleResetPassword(formData: FormData) {
    'use server'
    const result = await resetTechnicianPassword(formData);
    revalidatePath('/admin/technicians');
    return result;
  }

  async function handleUnlockTechnician(formData: FormData) {
    'use server'
    const result = await unlockTechnicianAccount(formData);
    revalidatePath('/admin/technicians');
    return result;
  }

  return (
    <div className="space-y-6">

      {/* HEADER PAGE */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <Users className="w-6 h-6 text-body" /> Manajemen Teknisi
          </h2>
          <p className="text-sm text-body mt-1">
            Daftarkan teknisi baru dan pantau daftar staf lapangan yang aktif.
          </p>
        </div>
        <div className="bg-muted-surface text-ink px-3.5 py-2 rounded-lg text-sm font-semibold border border-line self-start sm:self-auto tabular-nums">
          {technicians.length} Staf Aktif
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* KOLOM KIRI: FORM TAMBAH TEKNISI */}
        <div className="lg:col-span-5 2xl:col-span-4">
          <div className="sticky top-24">
            <AddTechnicianForm />
          </div>
        </div>

        {/* KOLOM KANAN: DAFTAR TEKNISI */}
        <div className="lg:col-span-7 2xl:col-span-8 space-y-4">
          <h3 className="text-base font-bold text-ink flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-muted" /> Daftar Karyawan Lapangan
          </h3>

          {technicians.length === 0 ? (
            <div className="bg-surface border border-dashed border-line-strong rounded-xl p-12 text-center flex flex-col items-center">
              <Inbox className="w-10 h-10 text-faint mb-2" />
              <p className="text-ink font-semibold text-sm mt-1">Belum ada teknisi terdaftar</p>
              <p className="text-muted text-xs mt-1">Silakan daftarkan teknisi pertama Anda melalui form di sebelah kiri.</p>
            </div>
          ) : (
            <TechniciansTable
              technicians={technicians}
              editTechnicianAction={handleEditTechnician}
              resetPasswordAction={handleResetPassword}
              unlockTechnicianAction={handleUnlockTechnician}
            />
          )}
        </div>

      </div>

    </div>
  );
}
