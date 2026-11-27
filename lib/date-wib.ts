/**
 * Helper tanggal & bulan terkunci ke WIB (Asia/Jakarta, UTC+7)
 * Aman digunakan di Client Component maupun Server Component.
 */

export function getCurrentMonthWIB(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? String(now.getUTCFullYear());
  const month = parts.find((p) => p.type === 'month')?.value ?? String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getTodayDateWIB(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? String(now.getUTCFullYear());
  const month = parts.find((p) => p.type === 'month')?.value ?? String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = parts.find((p) => p.type === 'day')?.value ?? String(now.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format angka ribuan ala Indonesia (contoh: "150000" -> "150.000")
 */
export function formatThousandsID(raw: string | number): string {
  const digits = String(raw).replace(/[^0-9]/g, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Ambil digit murni dari string berformat ribuan ("150.000" -> "150000")
 */
export function parseDigitsOnly(raw: string): string {
  return raw.replace(/[^0-9]/g, '');
}

export function getMonthRangeWIB(monthStr?: string | null): {
  year: number;
  monthIndex: number;
  monthKey: string;
  startDate: Date;
  endDate: Date;
} {
  const target = monthStr && /^\d{4}-\d{2}$/.test(monthStr) ? monthStr : getCurrentMonthWIB();
  const [yearStr, mStr] = target.split('-');
  const year = parseInt(yearStr, 10);
  const monthIndex = parseInt(mStr, 10) - 1;

  // Jam 00:00:00.000 WIB = 17:00:00.000 UTC hari sebelumnya
  const startDate = new Date(Date.UTC(year, monthIndex, 1, -7, 0, 0, 0));
  // Jam 23:59:59.999 WIB = 16:59:59.999 UTC hari terakhir bulan tsb
  const endDate = new Date(Date.UTC(year, monthIndex + 1, 0, 23 - 7, 59, 59, 999));

  return { year, monthIndex, monthKey: target, startDate, endDate };
}
