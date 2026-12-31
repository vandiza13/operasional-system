'use client'

import { useRouter, useSearchParams } from 'next/navigation';
import { useState, useRef, useEffect } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { getCurrentMonthWIB } from '@/lib/date-wib';
import { LUXURY_EASE, triggerRouteProgress } from '@/app/components/MotionPrimitives';

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export default function MonthFilter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Ambil bulan dari URL, jika tidak ada gunakan bulan saat ini (WIB)
  const currentMonthParam = searchParams.get('month') || getCurrentMonthWIB();
  const [yearStr, monthStr] = currentMonthParam.split('-');

  // State local untuk display menu dropdown
  const [selectedYear, setSelectedYear] = useState(parseInt(yearStr, 10));

  useEffect(() => {
    const parsedYear = parseInt(yearStr, 10);
    if (!Number.isNaN(parsedYear)) {
      setSelectedYear(parsedYear);
    }
  }, [yearStr]);

  // Menutup menu jika user klik area luar
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleSelectMonth(monthIndex: number) {
    const monthFormatted = (monthIndex + 1).toString().padStart(2, '0');
    const newValue = `${selectedYear}-${monthFormatted}`;

    const params = new URLSearchParams(searchParams.toString());
    params.set('month', newValue);
    if (newValue !== currentMonthParam) {
      triggerRouteProgress();
    }
    router.push(`?${params.toString()}`);
    setIsOpen(false);
  }

  const monthName = MONTHS[parseInt(monthStr, 10) - 1];

  return (
    <div ref={containerRef} className="relative z-20">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="btn-tactile bg-surface hover:bg-subtle transition-colors px-3.5 py-2 rounded-lg border border-line-strong flex items-center gap-2.5 cursor-pointer select-none"
      >
        <Calendar className="w-4 h-4 text-body" />

        <div className="flex items-center gap-1.5 text-sm text-ink font-semibold tabular-nums">
          <span>{monthName}</span>
          <span className="text-line-strong">/</span>
          <span>{yearStr}</span>
        </div>

        <ChevronDown className={`w-4 h-4 text-muted transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
      {isOpen && (
        <m.div
          key="month-filter-popover"
          initial={{ opacity: 0, y: -5, scale: 0.975 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={{ duration: 0.16, ease: LUXURY_EASE }}
          style={{ transformOrigin: 'top right' }}
          className="absolute top-full mt-2 left-0 sm:left-auto sm:right-0 w-72 bg-surface border border-line rounded-xl shadow-[0_12px_32px_rgba(20,20,19,0.12)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.5)] p-3.5 z-50"
        >
          <div className="flex items-center justify-between mb-3 bg-subtle border border-line p-1 rounded-lg">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setSelectedYear(prev => prev - 1); }}
              className="p-1.5 hover:bg-muted-surface rounded-md transition-colors text-body hover:text-ink"
              aria-label="Tahun sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-bold text-sm text-ink tabular-nums px-3">{selectedYear}</span>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setSelectedYear(prev => prev + 1); }}
              className="p-1.5 hover:bg-muted-surface rounded-md transition-colors text-body hover:text-ink"
              aria-label="Tahun berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {MONTHS.map((m, idx) => {
              const isCurrentSelected = selectedYear === parseInt(yearStr, 10) && idx === parseInt(monthStr, 10) - 1;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={(e) => { e.stopPropagation(); handleSelectMonth(idx); }}
                  className={`btn-tactile py-2 text-xs font-semibold rounded-lg transition-colors ${
                    isCurrentSelected
                      ? 'bg-ink text-canvas'
                      : 'bg-subtle text-body hover:bg-muted-surface hover:text-ink'
                  }`}
                >
                  {m.substring(0, 3)}
                </button>
              );
            })}
          </div>
        </m.div>
      )}
      </AnimatePresence>
    </div>
  );
}
