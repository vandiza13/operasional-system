'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { m } from 'motion/react';
import { Building2, Archive, Loader2 } from 'lucide-react';
import { LUXURY_SPRING } from './MotionPrimitives';

export interface BranchSwitcherOption {
  param: string;
  label: string;
  count?: number;
  isLegacy?: boolean;
  isAll?: boolean;
  isInactive?: boolean;
}

export default function BranchSwitcher({
  options,
  selectedParam,
  title = 'Branch Operasional',
  helperText,
  resetParams = ['page'],
}: {
  options: BranchSwitcherOption[];
  selectedParam: string | null;
  title?: string;
  helperText?: string;
  resetParams?: string[];
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const switcherId = useId();
  const pillLayoutId = `branch-switcher-pill-${switcherId}`;
  const [pendingParam, setPendingParam] = useState<string | null>(null);

  // Bersihkan status loading optimistik saat URL/server selesai pindah branch
  useEffect(() => {
    setPendingParam(null);
  }, [selectedParam, searchParams]);

  if (options.length === 0) return null;

  const activeParam = pendingParam ?? selectedParam;

  const buildHref = (param: string) => {
    const next = new URLSearchParams(searchParams.toString());
    next.set('branch', param);
    for (const key of resetParams) {
      next.delete(key);
    }
    const qs = next.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };

  return (
    <div className="bg-surface border border-line rounded-xl p-3.5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-body">
          <Building2 className="w-4 h-4 text-muted shrink-0" />
          <span>{title}</span>
          <span className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 text-[10px] font-semibold px-2 py-0.5 rounded-md">
            Multi-Branch Aktif
          </span>
        </div>
        {helperText && <p className="text-[11px] text-muted">{helperText}</p>}
      </div>

      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
        {options.map((opt) => {
          const isActive = activeParam === opt.param;
          const isSwitchingToThis = pendingParam === opt.param && selectedParam !== opt.param;
          return (
            <Link
              key={opt.param}
              href={buildHref(opt.param)}
              onClick={() => {
                if (opt.param !== selectedParam) {
                  setPendingParam(opt.param);
                }
              }}
              className={`relative btn-tactile px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors shrink-0 inline-flex items-center gap-2 ${
                isActive
                  ? 'text-white dark:text-[#141413] border-transparent'
                  : opt.isLegacy
                    ? 'bg-subtle text-muted border-line hover:bg-muted-surface hover:text-ink'
                    : 'bg-subtle text-body border-line-strong hover:bg-muted-surface hover:text-ink'
              } ${isSwitchingToThis ? 'btn-loading-sheen' : ''}`}
            >
              {isActive && (
                <m.span
                  layoutId={pillLayoutId}
                  transition={LUXURY_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-lg bg-[#141413] dark:bg-[#F3F3EE] border border-[#141413] dark:border-[#F3F3EE]"
                />
              )}
              {isSwitchingToThis ? (
                <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin relative z-10" />
              ) : opt.isLegacy ? (
                <Archive className="w-3.5 h-3.5 shrink-0 opacity-80 relative z-10" />
              ) : null}
              <span className="relative z-10">
                {opt.label}
                {opt.isInactive ? ' (Nonaktif)' : ''}
              </span>
              {typeof opt.count === 'number' && (
                <span
                  className={`relative z-10 px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white dark:bg-[#141413]/15 dark:text-[#141413]'
                      : 'bg-surface text-ink border border-line'
                  }`}
                >
                  {opt.count}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
