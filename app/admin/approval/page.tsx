import prisma from '@/lib/prisma';
import { approveReimbursement, rejectReimbursement } from '@/app/actions/admin';
import { revalidatePath } from 'next/cache';
import ApprovalTable from '@/app/components/ApprovalTable';
import Pagination from '@/app/components/Pagination';
import { Suspense } from 'react';
import { Clock } from 'lucide-react';

// WAJIB: Agar Next.js selalu menarik data terbaru
export const dynamic = 'force-dynamic';

export default async function ApprovalPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  // 1. KONFIGURASI PAGINATION
  const resolvedParams = await searchParams;
  const currentPage = Number(resolvedParams?.page) || 1;
  const limit = 10;
  const skip = (currentPage - 1) * limit;

  // 2. AMBIL DATA & TOTAL COUNT SECARA PARALEL
  const [rawPendingList, totalCount] = await Promise.all([
    prisma.expense.findMany({
      where: { status: 'PENDING' },
      orderBy: { expenseDate: 'asc' },
      include: {
        user: true,
        category: { select: { name: true } },
        attachments: true,
      },
      take: limit,
      skip: skip,
    }),
    prisma.expense.count({ where: { status: 'PENDING' } })
  ]);

  const totalPages = Math.ceil(totalCount / limit);

  // 3. SERIALISASI (Konversi Decimal ke Number)
  const pendingList = rawPendingList.map((item) => ({
    ...item,
    amount: item.amount.toNumber(),
  }));

  async function handleApprove(formData: FormData) {
    'use server'
    await approveReimbursement(formData);
    revalidatePath('/admin/approval');
  }

  async function handleReject(formData: FormData) {
    'use server'
    await rejectReimbursement(formData);
    revalidatePath('/admin/approval');
  }

  return (
    <div className="space-y-6">

      {/* HEADER PAGE */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-2xl font-bold text-ink tracking-tight flex items-center gap-2.5">
            <Clock className="w-6 h-6 text-amber-700 dark:text-amber-400" /> Verifikasi Laporan
          </h2>
          <p className="text-sm text-body mt-1">
            Periksa bukti foto struk dan sesuaikan nominal sebelum menyetujui.
          </p>
        </div>
        <div className="bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 px-3.5 py-2 rounded-lg text-sm font-semibold border border-amber-200 dark:border-amber-800/70 flex items-center gap-2 self-start sm:self-auto tabular-nums">
          <span className="w-2 h-2 rounded-full bg-amber-600" />
          {totalCount} Menunggu
        </div>
      </div>

      {/* TABEL DATA */}
      <ApprovalTable
        expenses={pendingList}
        approveAction={handleApprove}
        rejectAction={handleReject}
      />

      {/* KONTROL PAGINATION */}
      <Suspense fallback={null}>
        <Pagination totalPages={totalPages} />
      </Suspense>

    </div>
  );
}
