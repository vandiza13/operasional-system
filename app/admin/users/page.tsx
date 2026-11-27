import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import UsersTable from '@/app/components/UsersTable';
import AddUserForm from '@/app/components/AddUserForm';
import { editUser, resetUserPassword, deleteUser, unlockUserAccount } from '@/app/actions/user';
import { getVerifiedSession } from '@/lib/session';
import { logSecurityEvent } from '@/lib/audit';
import { ShieldCheck } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function UsersManagementPage() {
  const session = await getVerifiedSession();
  if (!session) redirect('/login');
  if (session.userRole !== 'SUPER_ADMIN') redirect('/admin');

  const PROTECTED_EMAILS = (process.env.PROTECTED_ADMIN_EMAILS?.split(',') || []).map((e) => e.trim().toLowerCase());

  const users = await prisma.user.findMany({
    orderBy: [
      { role: 'desc' },
      { createdAt: 'desc' }
    ]
  });

  async function addSystemUser(formData: FormData): Promise<{ success: boolean; message: string }> {
    'use server'
    const session = await getVerifiedSession();
    if (!session || session.userRole !== 'SUPER_ADMIN') {
      return { success: false, message: 'Akses ditolak. Hanya Super Admin yang dapat menambah user sistem.' };
    }

    const name = (formData.get('name') as string)?.trim();
    const email = (formData.get('email') as string)?.trim().toLowerCase();
    const password = formData.get('password') as string;
    const role = formData.get('role') as string;

    if (!name || !email || !password || !role) {
      return { success: false, message: 'Semua kolom wajib diisi!' };
    }
    if (name.length > 120 || email.length > 254) {
      return { success: false, message: 'Nama atau email melebihi batas panjang maksimal!' };
    }
    if (!['ADMIN', 'SUPER_ADMIN'].includes(role)) {
      return { success: false, message: 'Role tidak valid!' };
    }
    if (password.length < 8 || password.length > 128) {
      return { success: false, message: 'Password harus antara 8 hingga 128 karakter!' };
    }

    try {
      const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (existing) {
        return { success: false, message: `Email ${email} sudah terdaftar di sistem!` };
      }

      const hashedPassword = await bcrypt.hash(password, 10);

      const created = await prisma.user.create({
        data: { name, email, password: hashedPassword, role: role as any },
        select: { id: true },
      });

      await logSecurityEvent({
        actorId: session.userId,
        actorRole: session.userRole,
        action: 'USER_CREATED',
        targetType: 'User',
        targetId: created.id,
        details: { email, role },
      });

      revalidatePath('/admin/users');
      return { success: true, message: `Akun ${name} berhasil dibuat!` };
    } catch (error) {
      console.error('Gagal membuat user:', error);
      return { success: false, message: 'Terjadi kesalahan sistem saat membuat akun.' };
    }
  }

  async function handleEditUser(formData: FormData) {
    'use server'
    const result = await editUser(formData);
    revalidatePath('/admin/users');
    return result;
  }

  async function handleResetPassword(formData: FormData) {
    'use server'
    const result = await resetUserPassword(formData);
    revalidatePath('/admin/users');
    return result;
  }

  async function handleDeleteUser(formData: FormData) {
    'use server'
    const result = await deleteUser(formData);
    revalidatePath('/admin/users');
    return result;
  }

  async function handleUnlockUser(formData: FormData) {
    'use server'
    const result = await unlockUserAccount(formData);
    revalidatePath('/admin/users');
    return result;
  }

  return (
    <div className="space-y-6">

      {/* HEADER PAGE */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-rose-700 dark:text-rose-400" /> Manajemen Akses User
          </h2>
          <p className="text-sm text-body mt-1">
            Area khusus Super Admin untuk mengelola pendaftaran Admin dan hak akses akun.
          </p>
        </div>
        <div className="bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 px-3.5 py-2 rounded-lg text-sm font-semibold border border-rose-200 dark:border-rose-800/70 self-start sm:self-auto tabular-nums">
          {users.length} Total User
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* KOLOM KIRI: FORM TAMBAH ADMIN */}
        <div className="lg:col-span-5 2xl:col-span-4">
          <AddUserForm addUserAction={addSystemUser} />
        </div>

        {/* KOLOM KANAN: DAFTAR SEMUA USER */}
        <div className="lg:col-span-7 2xl:col-span-8 space-y-4">
          <UsersTable
            users={users}
            editUserAction={handleEditUser}
            resetPasswordAction={handleResetPassword}
            deleteUserAction={handleDeleteUser}
            unlockUserAction={handleUnlockUser}
            protectedEmails={PROTECTED_EMAILS}
          />
        </div>

      </div>
    </div>
  );
}
