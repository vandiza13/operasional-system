import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import ExcelJS from 'exceljs';
import { ExpenseStatus } from '@prisma/client';
import { getVerifiedSession } from '@/lib/session';
import { getMonthRangeWIB } from '@/lib/date-wib';
import { sanitizeExcelCell, isValidBlobUrl } from '@/lib/security';
import { checkActionRateLimit } from '@/lib/rate-limit';
import {
  getSystemBranchConfig,
  resolveBranchContext,
  LEGACY_BRANCH_PARAM,
  LEGACY_BRANCH_LABEL,
  slugifyBranchFilename,
} from '@/lib/branch';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = new Set<string>(Object.values(ExpenseStatus));
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 366;
const MAX_EXPORT_ROWS = 10_000;

export async function GET(req: NextRequest) {
  try {
    // 1. CEK OTENTIKASI & OTORISASI ADMIN (TERVERIFIKASI DB)
    const session = await getVerifiedSession();
    if (!session || !session.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const rl = await checkActionRateLimit(`export:${session.userId}`, 10);
    if (!rl.success) {
      return NextResponse.json({ error: 'Terlalu banyak permintaan ekspor. Coba lagi dalam 1 menit.' }, { status: 429 });
    }

    // 2. VALIDASI PARAMETER TANGGAL, BULAN & STATUS
    const { searchParams } = new URL(req.url);
    const startDateParam = searchParams.get('startDate')?.trim() || null;
    const endDateParam = searchParams.get('endDate')?.trim() || null;
    const monthParam = searchParams.get('month')?.trim() || null;
    const statusParam = searchParams.get('status')?.trim() || null;
    const branchParam = searchParams.get('branch')?.trim() || null;

    const branchConfig = await getSystemBranchConfig();
    if (
      branchConfig.multiBranchEnabled &&
      branchParam &&
      branchParam !== LEGACY_BRANCH_PARAM &&
      !branchConfig.branches.some((b) => b.id === branchParam)
    ) {
      return NextResponse.json({ error: 'Parameter branch tidak valid.' }, { status: 400 });
    }
    const branchCtx = resolveBranchContext(branchConfig, branchParam);

    let startDate: Date;
    let endDate: Date;

    if (startDateParam && endDateParam) {
      if (!ISO_DATE_RE.test(startDateParam) || !ISO_DATE_RE.test(endDateParam)) {
        return NextResponse.json({ error: 'Format tanggal tidak valid (gunakan YYYY-MM-DD).' }, { status: 400 });
      }
      startDate = new Date(`${startDateParam}T00:00:00+07:00`);
      endDate = new Date(`${endDateParam}T23:59:59+07:00`);
      if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || startDate > endDate) {
        return NextResponse.json({ error: 'Rentang tanggal tidak valid.' }, { status: 400 });
      }
      const diffDays = (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24);
      if (diffDays > MAX_RANGE_DAYS) {
        return NextResponse.json({ error: 'Rentang tanggal maksimal 366 hari per ekspor.' }, { status: 400 });
      }
    } else {
      const range = getMonthRangeWIB(monthParam);
      startDate = range.startDate;
      endDate = range.endDate;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const whereClause: any = {
      expenseDate: {
        gte: startDate,
        lte: endDate,
      },
      ...(branchConfig.multiBranchEnabled ? { branchId: branchCtx.branchId } : {}),
    };

    if (statusParam && statusParam !== 'ALL') {
      const statuses = statusParam
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter((s) => VALID_STATUSES.has(s));

      if (statuses.length === 0) {
        return NextResponse.json({ error: 'Parameter status tidak valid.' }, { status: 400 });
      }
      whereClause.status = statuses.length === 1 ? statuses[0] : { in: statuses };
    }

    // 3. TARIK DATA DARI DATABASE (DIBATASI MAX ROWS)
    const expenses = await prisma.expense.findMany({
      where: whereClause,
      include: {
        user: { select: { name: true, nik: true, position: true, phone: true } },
        category: { select: { name: true } },
        branch: { select: { name: true } },
        approver: { select: { name: true } },
        attachments: {
          where: { type: 'RECEIPT' },
          select: { fileUrl: true },
        },
      },
      orderBy: [
        { expenseDate: 'asc' },
        { createdAt: 'asc' },
      ],
      take: MAX_EXPORT_ROWS,
    });

    // 4. BUAT WORKBOOK EXCEL
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Laporan Pengeluaran');

    sheet.columns = [
      { header: 'No', key: 'no', width: 5 },
      { header: 'Tanggal Bon', key: 'date', width: 14 },
      { header: 'Waktu Input', key: 'createdAt', width: 22 },
      ...(branchConfig.multiBranchEnabled ? [{ header: 'Branch', key: 'branch', width: 20 }] : []),
      { header: 'Nama Teknisi', key: 'technician', width: 25 },
      { header: 'NIK', key: 'nik', width: 15 },
      { header: 'Posisi/Jabatan', key: 'position', width: 20 },
      { header: 'No. HP', key: 'phone', width: 15 },
      { header: 'Kategori', key: 'category', width: 20 },
      { header: 'Keterangan / No Tiket', key: 'description', width: 40 },
      { header: 'Plat Kendaraan', key: 'vehiclePlate', width: 18 },
      { header: 'KM Sebelum', key: 'kmBefore', width: 15 },
      { header: 'KM Sesudah', key: 'kmAfter', width: 15 },
      { header: 'Nominal (Rp)', key: 'amount', width: 20 },
      { header: 'Status', key: 'status', width: 15 },
      { header: 'Disetujui Oleh', key: 'approver', width: 20 },
      { header: 'Link Bukti (Struk)', key: 'receipt_url', width: 45 },
    ];

    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF141413' },
    };

    const formatDateOnlyWIB = (d: Date) => {
      const day = d.toLocaleString('en-GB', { day: '2-digit', timeZone: 'Asia/Jakarta' });
      const month = d.toLocaleString('en-GB', { month: '2-digit', timeZone: 'Asia/Jakarta' });
      const yearStr = d.toLocaleString('en-GB', { year: 'numeric', timeZone: 'Asia/Jakarta' });
      return `${day}/${month}/${yearStr}`;
    };

    const formatDateTimeWIB = (d: Date) => {
      const dateStr = formatDateOnlyWIB(d);
      const timeStr = d.toLocaleString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Jakarta',
      });
      return `${dateStr} ${timeStr} WIB`;
    };

    // 5. ISI DATA BARIS PER BARIS (DENGAN SANITASI EXCEL FORMULA INJECTION)
    expenses.forEach((item, index) => {
      const formattedExpenseDate = formatDateOnlyWIB(new Date(item.expenseDate));
      const formattedCreatedAt = formatDateTimeWIB(new Date(item.createdAt));

      const rawReceiptUrl = item.attachments.length > 0 ? item.attachments[0].fileUrl : '';
      const safeReceiptUrl = isValidBlobUrl(rawReceiptUrl) ? rawReceiptUrl : '-';

      const row = sheet.addRow({
        no: index + 1,
        date: formattedExpenseDate,
        createdAt: formattedCreatedAt,
        ...(branchConfig.multiBranchEnabled
          ? { branch: sanitizeExcelCell(item.branch?.name || LEGACY_BRANCH_LABEL) }
          : {}),
        technician: sanitizeExcelCell(item.user?.name || 'Unknown'),
        nik: sanitizeExcelCell(item.user?.nik || '-'),
        position: sanitizeExcelCell(item.user?.position || '-'),
        phone: sanitizeExcelCell(item.user?.phone || '-'),
        category: sanitizeExcelCell(item.category?.name || '-'),
        description: sanitizeExcelCell(item.description || '-'),
        vehiclePlate: sanitizeExcelCell(item.vehiclePlate || '-'),
        kmBefore: item.kmBefore ?? '-',
        kmAfter: item.kmAfter ?? '-',
        amount: Number(item.amount),
        status: item.status,
        approver: sanitizeExcelCell(item.approver?.name || '-'),
        receipt_url: sanitizeExcelCell(safeReceiptUrl),
      });

      row.getCell('amount').numFmt = '"Rp" #,##0';

      const statusCell = row.getCell('status');
      if (item.status === 'PAID') {
        statusCell.font = { color: { argb: 'FF10B981' }, bold: true };
      } else if (item.status === 'PENDING') {
        statusCell.font = { color: { argb: 'FFF59E0B' }, bold: true };
      } else if (item.status === 'REJECTED') {
        statusCell.font = { color: { argb: 'FFEF4444' }, bold: true };
      }
    });

    const totalRow = sheet.addRow({
      description: 'TOTAL PENGELUARAN:',
      amount: expenses.reduce((sum, item) => sum + Number(item.amount), 0),
    });
    totalRow.font = { bold: true };
    totalRow.getCell('amount').numFmt = '"Rp" #,##0';

    const buffer = await workbook.xlsx.writeBuffer();
    const formatDateForFile = (d: Date) =>
      d
        .toLocaleDateString('id-ID', {
          year: '2-digit',
          month: '2-digit',
          day: '2-digit',
          timeZone: 'Asia/Jakarta',
        })
        .replace(/[^0-9]/g, '');
    const branchFilePart = branchConfig.multiBranchEnabled
      ? `-${slugifyBranchFilename(branchCtx.shortBranchName)}`
      : '';
    const fileName = `Laporan-OpsClaim${branchFilePart}-${formatDateForFile(startDate)}-${formatDateForFile(endDate)}.xlsx`;

    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('Export Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
