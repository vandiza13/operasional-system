'use server'

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { del } from '@vercel/blob';
import { getSession, getVerifiedSession } from '@/lib/session';
import { AttachmentType, ExpenseStatus } from '@prisma/client';
import { isValidBlobUrl, parsePositiveAmount } from '@/lib/security';
import { checkActionRateLimit } from '@/lib/rate-limit';
import { getSystemBranchConfig } from '@/lib/branch';

/**
 * Hapus blob lama secara aman: pastikan URL valid Vercel Blob & tidak direferensikan attachment lain.
 */
async function safeDeleteOldBlobs(urls: string[]) {
  const validUrls = Array.from(new Set(urls.filter((u) => isValidBlobUrl(u))));
  if (validUrls.length === 0) return;

  const stillReferenced = await prisma.expenseAttachment.findMany({
    where: { fileUrl: { in: validUrls } },
    select: { fileUrl: true },
  });
  const refSet = new Set(stillReferenced.map((r) => r.fileUrl));
  const orphaned = validUrls.filter((u) => !refSet.has(u));

  if (orphaned.length === 0) return;

  try {
    await del(orphaned);
  } catch (blobErr) {
    console.error('Gagal menghapus file lama dari Vercel Blob:', blobErr);
  }
}

// ============================================================================
// SUBMIT REIMBURSEMENT (Strict URL + Namespace + Amount + Rate Limit Validation)
// ============================================================================
export async function submitReimbursement(formData: FormData) {
  try {
    // 1. FAIL-FAST LOCAL JWT CHECK SEBELUM HIT DB / REDIS
    const rawSession = await getSession();
    if (!rawSession || !rawSession.userId) {
      return { success: false, message: 'Sesi habis! Silakan login kembali.' };
    }

    // 2. VALIDASI INPUT LOKAL (0ms — TANPA ROUND-TRIP JARINGAN)
    const amountRaw = formData.get('amount') as string;
    const description = ((formData.get('description') as string) || '').trim().slice(0, 1000);
    const categoryId = (formData.get('categoryId') as string)?.trim();
    const branchIdRaw = ((formData.get('branchId') as string | null) || '').trim() || null;
    const expenseDate = (formData.get('expenseDate') as string)?.trim();

    const kmBeforeStr = (formData.get('kmBefore') as string)?.trim();
    const kmAfterStr = (formData.get('kmAfter') as string)?.trim();
    const kmBefore = kmBeforeStr ? parseInt(kmBeforeStr, 10) : null;
    const kmAfter = kmAfterStr ? parseInt(kmAfterStr, 10) : null;
    const vehiclePlateRaw = (formData.get('vehiclePlate') as string | null) || '';
    const vehiclePlate = vehiclePlateRaw.trim().slice(0, 20).toUpperCase() || null;

    const amount = parsePositiveAmount(amountRaw);
    if (amount === null) return { success: false, message: 'Nominal tidak valid!' };
    const parsedExpenseDate = expenseDate ? new Date(expenseDate) : null;
    if (
      !parsedExpenseDate ||
      Number.isNaN(parsedExpenseDate.getTime()) ||
      parsedExpenseDate.getFullYear() < 2000 ||
      parsedExpenseDate.getFullYear() > 2100
    ) {
      return { success: false, message: 'Tanggal pengeluaran tidak valid!' };
    }
    if (!categoryId) return { success: false, message: 'Kategori wajib dipilih!' };

    if (kmBefore !== null && (!Number.isFinite(kmBefore) || kmBefore < 0)) {
      return { success: false, message: 'KM Sebelum tidak valid!' };
    }
    if (kmAfter !== null && (!Number.isFinite(kmAfter) || kmAfter < 0)) {
      return { success: false, message: 'KM Sesudah tidak valid!' };
    }
    if (kmBefore !== null && kmAfter !== null && kmAfter < kmBefore) {
      return { success: false, message: 'KM Sesudah tidak boleh lebih kecil dari KM Sebelum!' };
    }

    const receiptUrl = (formData.get('receiptUrl') as string)?.trim();
    const evidence1Url = (formData.get('evidence1Url') as string)?.trim();
    const evidence2Url = (formData.get('evidence2Url') as string)?.trim();
    const evidence3Url = ((formData.get('evidence3Url') as string | null) || '').trim() || null;

    if (!receiptUrl || !evidence1Url || !evidence2Url) {
      return { success: false, message: 'URL Foto wajib (Struk & 2 Bukti) tidak ditemukan!' };
    }

    // 3. PARALELKAN VERIFIKASI SESI DB + RATE LIMIT + VALIDASI KATEGORI + KONFIG BRANCH (1 ROUND-TRIP)
    const [session, rl, category, branchConfig] = await Promise.all([
      getVerifiedSession(),
      checkActionRateLimit(`submit:${rawSession.userId}`, 15),
      prisma.expenseCategory.findFirst({
        where: { id: categoryId, isActive: true },
        select: { id: true },
      }),
      getSystemBranchConfig(),
    ]);

    if (!session || !session.userId) {
      return { success: false, message: 'Sesi habis! Silakan login kembali.' };
    }
    const userId = session.userId;

    if (!rl.success) {
      return { success: false, message: 'Terlalu banyak pengiriman dalam 1 menit. Tunggu sebentar.' };
    }

    if (!category) {
      return { success: false, message: 'Kategori tidak ditemukan atau sudah dinonaktifkan.' };
    }

    // Validasi Branch ketika Mode Multi-Branch AKTIF
    let resolvedBranchId: string | null = null;
    if (branchConfig.multiBranchEnabled) {
      if (!branchIdRaw) {
        return { success: false, message: 'Branch / area operasional wajib dipilih!' };
      }
      const matchedBranch = branchConfig.activeBranches.find((b) => b.id === branchIdRaw);
      if (!matchedBranch) {
        return { success: false, message: 'Branch yang dipilih tidak ditemukan atau sudah dinonaktifkan.' };
      }
      resolvedBranchId = matchedBranch.id;
    }

    // 4. VALIDASI KETAT URL GAMBAR (Wajib HTTPS Vercel Blob milik namespace user terverifikasi)
    if (
      !isValidBlobUrl(receiptUrl, userId) ||
      !isValidBlobUrl(evidence1Url, userId) ||
      !isValidBlobUrl(evidence2Url, userId) ||
      (evidence3Url && !isValidBlobUrl(evidence3Url, userId))
    ) {
      return { success: false, message: 'URL lampiran foto tidak sah. Harap unggah ulang melalui formulir.' };
    }

    // 5. INSERT KE DATABASE
    const attachmentsToCreate: { type: AttachmentType; fileUrl: string }[] = [
      { type: AttachmentType.RECEIPT, fileUrl: receiptUrl },
      { type: AttachmentType.EVIDENCE_1, fileUrl: evidence1Url },
      { type: AttachmentType.EVIDENCE_2, fileUrl: evidence2Url },
    ];

    if (evidence3Url) {
      attachmentsToCreate.push({ type: AttachmentType.EVIDENCE_3, fileUrl: evidence3Url });
    }

    await prisma.expense.create({
      data: {
        userId,
        categoryId: category.id,
        branchId: resolvedBranchId,
        amount,
        description,
        vehiclePlate,
        kmBefore,
        kmAfter,
        expenseDate: parsedExpenseDate,
        status: ExpenseStatus.PENDING,
        attachments: {
          create: attachmentsToCreate,
        },
      },
    });

    revalidatePath('/submit');
    revalidatePath('/admin');
    revalidatePath('/admin/approval');
    return { success: true, message: 'Laporan dan bukti berhasil masuk antrian!' };
  } catch (error) {
    console.error('Submit Error:', error);
    return { success: false, message: 'Terjadi kesalahan sistem internal.' };
  }
}

// ============================================================================
// AMBIL DATA SPESIFIK UNTUK DI-EDIT OLEH TEKNISI (OWNER + PENDING ONLY)
// ============================================================================
export async function getClaimForEdit(expenseId: string) {
  try {
    const session = await getVerifiedSession();
    if (!session || !session.userId) return { success: false, message: 'Sesi habis.' };
    const userId = session.userId;

    const expense = await prisma.expense.findFirst({
      where: { id: expenseId, userId },
      include: { attachments: true },
    });

    if (!expense) return { success: false, message: 'Data tidak ditemukan.' };

    if (expense.status !== ExpenseStatus.PENDING) {
      return { success: false, message: 'Klaim ini sudah tidak bisa diedit karena statusnya bukan PENDING.' };
    }

    return {
      success: true,
      expense: {
        ...expense,
        amount: Number(expense.amount),
      },
    };
  } catch (error) {
    console.error('Get Claim Error:', error);
    return { success: false, message: 'Terjadi kesalahan sistem.' };
  }
}

// ============================================================================
// AMBIL DETAIL KLAIM UNTUK RIWAYAT (OWNER ONLY)
// ============================================================================
export async function getClaimDetail(expenseId: string) {
  try {
    const session = await getVerifiedSession();
    if (!session || !session.userId) return { success: false, message: 'Sesi habis.' };
    const userId = session.userId;

    const expense = await prisma.expense.findFirst({
      where: { id: expenseId, userId },
      include: {
        attachments: true,
        category: { select: { name: true } },
        branch: { select: { id: true, name: true } },
      },
    });

    if (!expense) return { success: false, message: 'Data tidak ditemukan.' };

    return {
      success: true,
      expense: {
        ...expense,
        amount: Number(expense.amount),
      },
    };
  } catch (error) {
    console.error('Get Claim Detail Error:', error);
    return { success: false, message: 'Terjadi kesalahan sistem.' };
  }
}

// ============================================================================
// UPDATE DATA KLAIM OLEH TEKNISI (ATOMIC PENDING CHECK + STRICT BLOB VALIDATION)
// ============================================================================
export async function updateReimbursement(expenseId: string, formData: FormData) {
  try {
    const rawSession = await getSession();
    if (!rawSession || !rawSession.userId) {
      return { success: false, message: 'Sesi habis! Silakan login kembali.' };
    }

    const amountRaw = formData.get('amount') as string;
    const description = ((formData.get('description') as string) || '').trim().slice(0, 1000);
    const categoryId = (formData.get('categoryId') as string)?.trim();
    const branchIdRaw = ((formData.get('branchId') as string | null) || '').trim() || null;
    const expenseDate = (formData.get('expenseDate') as string)?.trim();

    const kmBeforeStr = (formData.get('kmBefore') as string)?.trim();
    const kmAfterStr = (formData.get('kmAfter') as string)?.trim();
    const kmBefore = kmBeforeStr ? parseInt(kmBeforeStr, 10) : null;
    const kmAfter = kmAfterStr ? parseInt(kmAfterStr, 10) : null;
    const vehiclePlateRaw = (formData.get('vehiclePlate') as string | null) || '';
    const vehiclePlate = vehiclePlateRaw.trim().slice(0, 20).toUpperCase() || null;

    const amount = parsePositiveAmount(amountRaw);
    if (amount === null) return { success: false, message: 'Nominal tidak valid!' };
    const parsedExpenseDate = expenseDate ? new Date(expenseDate) : null;
    if (
      !parsedExpenseDate ||
      Number.isNaN(parsedExpenseDate.getTime()) ||
      parsedExpenseDate.getFullYear() < 2000 ||
      parsedExpenseDate.getFullYear() > 2100
    ) {
      return { success: false, message: 'Tanggal pengeluaran tidak valid!' };
    }
    if (!categoryId) return { success: false, message: 'Kategori wajib dipilih!' };

    if (kmBefore !== null && (!Number.isFinite(kmBefore) || kmBefore < 0)) {
      return { success: false, message: 'KM Sebelum tidak valid!' };
    }
    if (kmAfter !== null && (!Number.isFinite(kmAfter) || kmAfter < 0)) {
      return { success: false, message: 'KM Sesudah tidak valid!' };
    }
    if (kmBefore !== null && kmAfter !== null && kmAfter < kmBefore) {
      return { success: false, message: 'KM Sesudah tidak boleh lebih kecil dari KM Sebelum!' };
    }

    // Paralelkan verifikasi sesi DB, rate limit, cek kategori, dan konfigurasi branch dalam 1 round-trip
    const [session, rl, validCategory, branchConfig] = await Promise.all([
      getVerifiedSession(),
      checkActionRateLimit(`update:${rawSession.userId}`, 20),
      prisma.expenseCategory.findUnique({
        where: { id: categoryId },
        select: { id: true },
      }),
      getSystemBranchConfig(),
    ]);

    if (!session || !session.userId) {
      return { success: false, message: 'Sesi habis! Silakan login kembali.' };
    }
    const userId = session.userId;

    if (!rl.success) {
      return { success: false, message: 'Terlalu banyak permintaan perubahan. Tunggu sebentar.' };
    }
    if (!validCategory) return { success: false, message: 'Kategori tidak ditemukan.' };

    const newUrls: Record<AttachmentType, string | null> = {
      RECEIPT: ((formData.get('receiptUrl') as string | null) || '').trim() || null,
      EVIDENCE_1: ((formData.get('evidence1Url') as string | null) || '').trim() || null,
      EVIDENCE_2: ((formData.get('evidence2Url') as string | null) || '').trim() || null,
      EVIDENCE_3: ((formData.get('evidence3Url') as string | null) || '').trim() || null,
    };

    // Validasi ketat setiap URL baru milik namespace user ini
    for (const url of Object.values(newUrls)) {
      if (url && !isValidBlobUrl(url, userId)) {
        return { success: false, message: 'URL lampiran foto tidak sah.' };
      }
    }

    const txOutcome = await prisma.$transaction(async (tx) => {
      const existingExpense = await tx.expense.findFirst({
        where: { id: expenseId, userId },
        include: { attachments: true },
      });

      if (!existingExpense) {
        return { ok: false, message: 'Data tidak ditemukan.', oldUrls: [] as string[] };
      }
      if (existingExpense.status !== ExpenseStatus.PENDING) {
        return { ok: false, message: 'Data yang sudah diproses tidak bisa diubah.', oldUrls: [] as string[] };
      }

      // Validasi branch saat mode Multi-Branch aktif (izinkan mempertahankan branch lama jika tidak berubah)
      let nextBranchId: string | null | undefined = undefined;
      if (branchConfig.multiBranchEnabled) {
        if (branchIdRaw) {
          const validBranch = branchConfig.branches.find(
            (b) => b.id === branchIdRaw && (b.isActive || b.id === existingExpense.branchId)
          );
          if (!validBranch) {
            return {
              ok: false,
              message: 'Branch yang dipilih tidak valid atau sudah dinonaktifkan.',
              oldUrls: [] as string[],
            };
          }
          nextBranchId = validBranch.id;
        } else if (existingExpense.branchId) {
          return {
            ok: false,
            message: 'Branch / area operasional wajib dipilih.',
            oldUrls: [] as string[],
          };
        }
      }

      // Atomic check: gagal jika admin keburu menyetujui/menolak di waktu bersamaan
      const updated = await tx.expense.updateMany({
        where: { id: expenseId, userId, status: ExpenseStatus.PENDING },
        data: {
          categoryId,
          ...(nextBranchId !== undefined ? { branchId: nextBranchId } : {}),
          amount,
          description,
          vehiclePlate,
          kmBefore,
          kmAfter,
          expenseDate: parsedExpenseDate,
        },
      });

      if (updated.count !== 1) {
        return { ok: false, message: 'Laporan sudah diproses admin dan tidak bisa diubah.', oldUrls: [] as string[] };
      }

      const oldBlobUrlsToDelete: string[] = [];
      const oldAttachmentsMap = new Map(existingExpense.attachments.map((a) => [a.type, a]));

      for (const [type, newUrl] of Object.entries(newUrls)) {
        if (!newUrl) continue;
        const attType = type as AttachmentType;
        const oldFile = oldAttachmentsMap.get(attType);
        if (oldFile) {
          await tx.expenseAttachment.update({
            where: { id: oldFile.id },
            data: { fileUrl: newUrl },
          });
          if (oldFile.fileUrl !== newUrl && isValidBlobUrl(oldFile.fileUrl)) {
            oldBlobUrlsToDelete.push(oldFile.fileUrl);
          }
        } else {
          await tx.expenseAttachment.create({
            data: { expenseId, type: attType, fileUrl: newUrl },
          });
        }
      }

      return { ok: true, message: 'Perubahan laporan berhasil disimpan!', oldUrls: oldBlobUrlsToDelete };
    });

    if (!txOutcome.ok) {
      return { success: false, message: txOutcome.message };
    }

    await safeDeleteOldBlobs(txOutcome.oldUrls);

    revalidatePath('/submit');
    revalidatePath('/admin');
    revalidatePath('/admin/approval');
    return { success: true, message: txOutcome.message };
  } catch (error) {
    console.error('Update Claim Error:', error);
    return { success: false, message: 'Terjadi kesalahan internal saat menyimpan perubahan.' };
  }
}
