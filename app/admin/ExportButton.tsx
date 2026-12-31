'use client'

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Loader2, FileSpreadsheet } from 'lucide-react';
import { getCurrentMonthWIB } from '@/lib/date-wib';

export default function ExportButton({ branchParam = null }: { branchParam?: string | null }) {
  const searchParams = useSearchParams();
  const [isDownloading, setIsDownloading] = useState(false);

  const handleExport = () => {
    setIsDownloading(true);

    // Ambil startDate/endDate atau parameter month + branch dari Dashboard
    const startDate = searchParams.get('startDate') || '';
    const endDate = searchParams.get('endDate') || '';
    const month = searchParams.get('month') || getCurrentMonthWIB();
    const activeBranch = branchParam || searchParams.get('branch') || '';

    let exportUrl = `/api/export?status=APPROVED`;
    if (startDate && endDate) {
      exportUrl += `&startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;
    } else if (month) {
      exportUrl += `&month=${encodeURIComponent(month)}`;
    }
    if (activeBranch) {
      exportUrl += `&branch=${encodeURIComponent(activeBranch)}`;
    }

    // Trigger download langsung ke API
    window.location.href = exportUrl;

    setTimeout(() => setIsDownloading(false), 3000);
  };

  return (
    <button
      type="button"
      onClick={handleExport}
      disabled={isDownloading}
      className={`btn-tactile bg-surface hover:bg-muted-surface text-ink border border-line-strong px-4 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center gap-2 disabled:opacity-75 disabled:cursor-wait ${
        isDownloading ? 'btn-loading-sheen' : ''
      }`}
    >
      {isDownloading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin text-body" /> Mengunduh...
        </>
      ) : (
        <>
          <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" /> Export Excel
        </>
      )}
    </button>
  );
}
