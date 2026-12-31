'use client'

import { useRouter, useSearchParams } from 'next/navigation';
import { useState, useRef, useEffect } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { BarChart3, Calendar, ChevronDown } from 'lucide-react';
import { LUXURY_EASE, triggerRouteProgress } from '@/app/components/MotionPrimitives';

export default function ReportFilter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const formatDateForInput = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const currentStartDate = searchParams.get('startDate') || '';
  const currentEndDate = searchParams.get('endDate') || '';
  const currentStatus = searchParams.get('status') || 'APPROVED';

  const [startDate, setStartDate] = useState(currentStartDate);
  const [endDate, setEndDate] = useState(currentEndDate);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function applyFilters(sd: string, ed: string, st: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (sd) params.set('startDate', sd);
    if (ed) params.set('endDate', ed);
    params.set('status', st);
    params.delete('month');

    const nextQs = params.toString();
    if (nextQs !== searchParams.toString()) {
      triggerRouteProgress();
    }
    router.push(`?${nextQs}`);
    setIsOpen(false);
  }

  function handleApplyFilter() {
    applyFilters(startDate, endDate, currentStatus);
  }

  function handleStatusChange(e: React.ChangeEvent<HTMLSelectElement>) {
    applyFilters(currentStartDate, currentEndDate, e.target.value);
  }

  function handleQuickSelectWeek() {
    const today = new Date();
    const day = today.getDay();
    const diffToLastFriday = day >= 5 ? day - 5 : day + 2;

    const lastFriday = new Date(today);
    lastFriday.setDate(today.getDate() - diffToLastFriday);

    const nextThursday = new Date(lastFriday);
    nextThursday.setDate(lastFriday.getDate() + 6);

    const sd = formatDateForInput(lastFriday);
    const ed = formatDateForInput(nextThursday);

    setStartDate(sd);
    setEndDate(ed);
    applyFilters(sd, ed, currentStatus);
  }

  function handleQuickSelectMonth() {
    const now = new Date();
    const sd = formatDateForInput(new Date(now.getFullYear(), now.getMonth(), 1));
    const ed = formatDateForInput(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    setStartDate(sd);
    setEndDate(ed);
    applyFilters(sd, ed, currentStatus);
  }

  const formatDisplayDate = (dateString: string) => {
    if (!dateString) return '';
    const [y, m, d] = dateString.split('-');
    return `${d}/${m}/${y}`;
  };

  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
      {/* FILTER STATUS */}
      <div className="bg-surface px-3.5 h-[44px] rounded-lg border border-line-strong flex items-center gap-2.5 hover:bg-subtle transition-colors">
        <BarChart3 className="w-4 h-4 text-muted shrink-0" />
        <select
          value={currentStatus}
          onChange={handleStatusChange}
          aria-label="Filter status bon"
          className="bg-transparent text-sm text-ink font-semibold focus:outline-none cursor-pointer pr-2 w-full"
        >
          <option value="ALL">Semua Status</option>
          <option value="APPROVED">Disetujui (APPROVED)</option>
          <option value="PAID">Dibayar (PAID)</option>
          <option value="PENDING">Menunggu (PENDING)</option>
          <option value="REJECTED">Ditolak (REJECTED)</option>
        </select>
      </div>

      {/* FILTER TANGGAL */}
      <div ref={containerRef} className="relative z-20 w-full sm:w-auto h-[44px]">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="bg-surface hover:bg-subtle transition-colors px-3.5 h-full rounded-lg border border-line-strong flex items-center gap-2.5 cursor-pointer select-none w-full sm:w-auto min-w-[215px]"
        >
          <Calendar className="w-4 h-4 text-muted shrink-0" />

          <div className="text-sm text-ink font-semibold flex-1 text-left tabular-nums">
            {currentStartDate && currentEndDate
              ? `${formatDisplayDate(currentStartDate)} - ${formatDisplayDate(currentEndDate)}`
              : 'Pilih Rentang Waktu'}
          </div>

          <ChevronDown className={`w-4 h-4 text-muted transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
        </button>

        <AnimatePresence>
        {isOpen && (
          <m.div
            key="report-filter-popover"
            initial={{ opacity: 0, y: -5, scale: 0.975 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: LUXURY_EASE }}
            style={{ transformOrigin: 'top right' }}
            className="absolute top-full mt-2 left-0 sm:left-auto sm:right-0 w-80 bg-surface border border-line rounded-xl shadow-[0_12px_32px_rgba(20,20,19,0.12)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.5)] p-4 z-50"
          >
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-body mb-1">Dari Tanggal</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full bg-surface border border-line-strong text-ink rounded-lg px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-ink focus:ring-2 focus:ring-ink/10"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-body mb-1">Sampai Tanggal</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full bg-surface border border-line-strong text-ink rounded-lg px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-ink focus:ring-2 focus:ring-ink/10"
                />
              </div>

              <button
                type="button"
                onClick={handleApplyFilter}
                disabled={!startDate || !endDate}
                className="w-full bg-[#141413] hover:bg-[#2A2A27] dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] disabled:bg-line disabled:text-faint text-white py-2.5 rounded-lg text-sm font-semibold transition-colors"
              >
                Terapkan Tanggal
              </button>

              <div className="h-px bg-line w-full" />

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleQuickSelectWeek}
                  className="w-full bg-subtle hover:bg-muted-surface text-ink py-2 rounded-lg text-xs font-semibold border border-line transition-colors"
                >
                  Siklus Minggu Ini (Jum-Kam)
                </button>
                <button
                  type="button"
                  onClick={handleQuickSelectMonth}
                  className="w-full bg-subtle hover:bg-muted-surface text-ink py-2 rounded-lg text-xs font-semibold border border-line transition-colors"
                >
                  Siklus Bulan Ini
                </button>
              </div>
            </div>
          </m.div>
        )}
        </AnimatePresence>
      </div>
    </div>
  );
}
