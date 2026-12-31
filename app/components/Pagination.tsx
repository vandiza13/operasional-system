'use client'

import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { triggerRouteProgress } from './MotionPrimitives';

export default function Pagination({ totalPages }: { totalPages: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentPage = Number(searchParams.get('page')) || 1;

  const createPageURL = (pageNumber: number | string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('page', pageNumber.toString());
    return `${pathname}?${params.toString()}`;
  };

  const handlePageChange = (page: number) => {
    if (page !== currentPage) {
      triggerRouteProgress();
    }
    router.push(createPageURL(page));
  };

  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-center gap-3 mt-6">
      <button
        type="button"
        onClick={() => handlePageChange(currentPage - 1)}
        disabled={currentPage <= 1}
        className="px-3.5 py-2 bg-surface border border-line rounded-lg text-xs font-semibold text-ink hover:bg-muted-surface disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
      >
        <ChevronLeft className="w-4 h-4" /> Sebelumnya
      </button>

      <span className="text-xs font-medium text-muted tabular-nums">
        Halaman <strong className="text-ink">{currentPage}</strong> dari <strong className="text-ink">{totalPages}</strong>
      </span>

      <button
        type="button"
        onClick={() => handlePageChange(currentPage + 1)}
        disabled={currentPage >= totalPages}
        className="px-3.5 py-2 bg-surface border border-line rounded-lg text-xs font-semibold text-ink hover:bg-muted-surface disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
      >
        Selanjutnya <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}
