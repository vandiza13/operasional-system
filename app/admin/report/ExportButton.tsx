'use client'

import { useState } from 'react';
import { Loader2, FileSpreadsheet } from 'lucide-react';

export default function ExportButton({
  startDate,
  endDate,
  status
}: {
  startDate: string;
  endDate: string;
  status: string;
}) {
  const [isDownloading, setIsDownloading] = useState(false);

  const handleExport = () => {
    setIsDownloading(true);

    let exportUrl = `/api/export?status=${status}`;
    if (startDate && endDate) {
      exportUrl += `&startDate=${startDate}&endDate=${endDate}`;
    }

    window.location.href = exportUrl;
    setTimeout(() => setIsDownloading(false), 3000);
  };

  return (
    <button
      type="button"
      onClick={handleExport}
      disabled={isDownloading || !startDate || !endDate}
      className={`h-[44px] px-4 rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 w-full sm:w-auto ${
        isDownloading || !startDate || !endDate
          ? 'bg-muted-surface text-faint border border-line cursor-not-allowed'
          : 'bg-emerald-700 hover:bg-emerald-800 text-white'
      }`}
    >
      {isDownloading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" /> Mengekstrak...
        </>
      ) : (
        <>
          <FileSpreadsheet className="w-4 h-4" /> Download Excel
        </>
      )}
    </button>
  );
}
