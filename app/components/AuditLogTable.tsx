'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  X,
  ScrollText,
  Clock,
  User,
  Globe,
  ChevronRight,
  Shield,
  Hash,
  Info,
} from 'lucide-react';
import ModalPortal from './ModalPortal';
import { triggerRouteProgress } from './MotionPrimitives';
import {
  AUDIT_CATEGORIES,
  formatDetailValue,
  getAuditActionMeta,
  parseAuditDetails,
  summarizeAuditLog,
  type AuditBadgeTone,
  type AuditCategoryKey,
} from '@/lib/audit-catalog';

export interface AuditLogRow {
  id: string;
  actorId: string;
  actorRole: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string | null;
  ip: string | null;
  details: string | null;
  createdAt: string;
}

const TONE_BADGE_CLASSES: Record<AuditBadgeTone, string> = {
  emerald:
    'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
  blue:
    'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/70',
  amber:
    'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
  rose:
    'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/70',
  neutral:
    'bg-muted-surface text-body border-line',
};

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  TECHNICIAN: 'Teknisi',
};

export default function AuditLogTable({
  logs,
  selectedCategory,
  initialQuery,
  totalFiltered,
}: {
  logs: AuditLogRow[];
  selectedCategory: AuditCategoryKey;
  initialQuery: string;
  totalFiltered: number;
}) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [inspectLog, setInspectLog] = useState<AuditLogRow | null>(null);

  const navigateWithFilters = (nextCategory: AuditCategoryKey, nextQuery: string) => {
    const params = new URLSearchParams();
    if (nextCategory !== 'ALL') params.set('category', nextCategory);
    if (nextQuery.trim()) params.set('q', nextQuery.trim());
    const qs = params.toString();
    triggerRouteProgress();
    router.push(qs ? `/admin/audit?${qs}` : '/admin/audit');
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigateWithFilters(selectedCategory, searchInput);
  };

  const clearSearch = () => {
    setSearchInput('');
    navigateWithFilters(selectedCategory, '');
  };

  const formatDateTimeWIB = (iso: string, withSeconds = false) => {
    const d = new Date(iso);
    const datePart = d.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });
    const timePart = d.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      ...(withSeconds ? { second: '2-digit' } : {}),
      hour12: false,
      timeZone: 'Asia/Jakarta',
    });
    return `${datePart}, ${timePart} WIB`;
  };

  const inspectDetailsObj = inspectLog ? parseAuditDetails(inspectLog.details) : null;
  const inspectMeta = inspectLog ? getAuditActionMeta(inspectLog.action) : null;

  return (
    <div className="space-y-4">
      {/* FILTER KATEGORI & PENCARIAN */}
      <div className="bg-surface border border-line rounded-xl p-3.5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {AUDIT_CATEGORIES.map((cat) => {
            const isActive = selectedCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => navigateWithFilters(cat.key, searchInput)}
                className={`btn-tactile px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors shrink-0 ${
                  isActive
                    ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F3F3EE] dark:text-[#141413] dark:border-[#F3F3EE]'
                    : 'bg-subtle text-body border-line-strong hover:bg-muted-surface hover:text-ink'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari nama pelaku, aksi, ID target, nominal, atau alamat IP..."
              className="w-full pl-10 pr-9 py-2 bg-subtle border border-line-strong rounded-lg text-sm text-ink placeholder:text-faint outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors"
            />
            {searchInput && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Hapus pencarian"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="btn-tactile px-4 py-2 rounded-lg bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-xs font-semibold transition-colors shrink-0"
          >
            Cari Log
          </button>
        </form>

        <p className="text-[11px] text-muted font-medium tabular-nums">
          Menampilkan <strong className="text-ink">{logs.length}</strong> dari{' '}
          <strong className="text-ink">{totalFiltered}</strong> catatan audit sesuai filter
        </p>
      </div>

      {/* EMPTY STATE */}
      {logs.length === 0 ? (
        <div className="bg-surface border border-line rounded-xl p-14 text-center shadow-[0_1px_2px_rgba(20,20,19,0.04)]">
          <div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-muted-surface border border-line flex items-center justify-center text-muted">
            <ScrollText className="w-6 h-6" />
          </div>
          <p className="text-ink font-bold text-base">Belum Ada Catatan Audit</p>
          <p className="text-muted text-sm mt-1 max-w-md mx-auto">
            {initialQuery || selectedCategory !== 'ALL'
              ? 'Tidak ada log audit yang cocok dengan kata kunci atau kategori yang dipilih.'
              : 'Setiap aksi sensitif (Top-Up, pencairan dana, persetujuan/koreksi bon, perubahan branch, dan reset password) akan tercatat otomatis di sini.'}
          </p>
          {(initialQuery || selectedCategory !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                navigateWithFilters('ALL', '');
              }}
              className="btn-tactile mt-4 px-4 py-2 rounded-lg bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-xs font-semibold transition-colors"
            >
              Reset Filter
            </button>
          )}
        </div>
      ) : (
        <>
          {/* DESKTOP TABLE */}
          <div className="hidden md:block bg-surface border border-line rounded-xl shadow-[0_1px_2px_rgba(20,20,19,0.04)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-subtle border-b border-line text-[11px] font-semibold text-muted uppercase tracking-wider">
                    <th className="py-3 px-4">Waktu (WIB)</th>
                    <th className="py-3 px-4">Pelaku</th>
                    <th className="py-3 px-4">Aksi</th>
                    <th className="py-3 px-4">Ringkasan Detail</th>
                    <th className="py-3 px-4">IP</th>
                    <th className="py-3 px-4 text-right">Inspeksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {logs.map((row) => {
                    const meta = getAuditActionMeta(row.action);
                    const summary = summarizeAuditLog(
                      row.action,
                      row.targetType,
                      row.targetId,
                      row.details
                    );
                    return (
                      <tr
                        key={row.id}
                        onClick={() => setInspectLog(row)}
                        className="hover:bg-subtle/80 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 text-xs text-body whitespace-nowrap tabular-nums">
                          {formatDateTimeWIB(row.createdAt)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-ink truncate max-w-[180px]">
                              {row.actorName}
                            </p>
                            <p className="text-[11px] text-muted font-medium">
                              {ROLE_LABELS[row.actorRole] ?? row.actorRole}
                            </p>
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
                              TONE_BADGE_CLASSES[meta.tone]
                            }`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-ink max-w-[340px]">
                          <p className="truncate font-medium" title={summary}>
                            {summary}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-[11px] text-muted font-mono whitespace-nowrap">
                          {row.ip || '-'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setInspectLog(row);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-subtle hover:bg-muted-surface border border-line text-xs font-semibold text-ink transition-colors"
                          >
                            Detail <ChevronRight className="w-3.5 h-3.5 text-muted" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* MOBILE NATIVE CARDS */}
          <div className="md:hidden space-y-2.5">
            {logs.map((row) => {
              const meta = getAuditActionMeta(row.action);
              const summary = summarizeAuditLog(
                row.action,
                row.targetType,
                row.targetId,
                row.details
              );
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => setInspectLog(row)}
                  className="btn-tactile w-full text-left bg-surface border border-line rounded-xl p-3.5 shadow-[0_1px_2px_rgba(20,20,19,0.04)] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                        TONE_BADGE_CLASSES[meta.tone]
                      }`}
                    >
                      {meta.label}
                    </span>
                    <span className="text-[11px] text-muted tabular-nums">
                      {formatDateTimeWIB(row.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-ink line-clamp-2 leading-relaxed">
                    {summary}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-muted pt-1 border-t border-line">
                    <span className="inline-flex items-center gap-1.5 font-medium text-body truncate">
                      <User className="w-3 h-3 shrink-0" />
                      {row.actorName} ({ROLE_LABELS[row.actorRole] ?? row.actorRole})
                    </span>
                    <ChevronRight className="w-4 h-4 shrink-0 text-muted" />
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* OPSI A NATIVE BOTTOM SHEET / MODAL DETAIL LOG AUDIT */}
      {inspectLog && inspectMeta && (
        <ModalPortal onClose={() => setInspectLog(null)}>
          <div
            onClick={() => setInspectLog(null)}
            className="luxury-backdrop-in fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl w-full max-w-lg shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden"
            >
              {/* Mobile Grabber Handle */}
              <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-line-strong" />
              </div>

              {/* Header */}
              <div className="px-5 sm:px-6 pt-3 pb-4 sm:py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${
                        TONE_BADGE_CLASSES[inspectMeta.tone]
                      }`}
                    >
                      {inspectMeta.label}
                    </span>
                    <span className="text-[11px] font-mono text-muted">{inspectLog.action}</span>
                  </div>
                  <p className="text-xs text-muted tabular-nums flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    {formatDateTimeWIB(inspectLog.createdAt, true)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectLog(null)}
                  aria-label="Tutup detail log"
                  className="w-9 h-9 rounded-xl bg-subtle border border-line flex items-center justify-center text-muted hover:text-ink shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
                {/* Metadata Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="bg-subtle border border-line rounded-xl p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
                      <User className="w-3 h-3" /> Pelaku
                    </p>
                    <p className="text-sm font-bold text-ink mt-1 truncate">{inspectLog.actorName}</p>
                    <p className="text-[11px] text-muted mt-0.5 flex items-center gap-1">
                      <Shield className="w-3 h-3" />
                      {ROLE_LABELS[inspectLog.actorRole] ?? inspectLog.actorRole}
                    </p>
                  </div>

                  <div className="bg-subtle border border-line rounded-xl p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
                      <Globe className="w-3 h-3" /> Alamat IP
                    </p>
                    <p className="text-sm font-bold font-mono text-ink mt-1">
                      {inspectLog.ip || 'Tidak tercatat'}
                    </p>
                    <p className="text-[11px] text-muted mt-0.5 truncate font-mono">
                      Log ID: {inspectLog.id}
                    </p>
                  </div>
                </div>

                {/* Target */}
                <div className="bg-subtle border border-line rounded-xl p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
                      <Hash className="w-3 h-3" /> Target Objek
                    </p>
                    <p className="text-xs font-bold text-ink mt-1">
                      {inspectLog.targetType}
                      {inspectLog.targetId ? (
                        <span className="font-mono font-medium text-muted ml-1.5">
                          ({inspectLog.targetId})
                        </span>
                      ) : null}
                    </p>
                  </div>
                </div>

                {/* Detail Payload */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5" /> Rincian Perubahan / Data
                  </p>
                  {inspectDetailsObj && Object.keys(inspectDetailsObj).length > 0 ? (
                    <div className="bg-subtle border border-line rounded-xl divide-y divide-line overflow-hidden">
                      {Object.entries(inspectDetailsObj).map(([k, v]) => (
                        <div
                          key={k}
                          className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-1 sm:gap-4 text-xs"
                        >
                          <span className="font-semibold text-muted shrink-0 font-mono text-[11px]">
                            {k}
                          </span>
                          <span className="font-semibold text-ink sm:text-right break-all tabular-nums">
                            {formatDetailValue(k, v)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted italic bg-subtle border border-line rounded-xl p-3.5">
                      Tidak ada rincian tambahan pada catatan ini.
                    </p>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 sm:px-6 pt-3 pb-safe-lg sm:py-3.5 border-t border-line bg-subtle shrink-0">
                <button
                  type="button"
                  onClick={() => setInspectLog(null)}
                  className="btn-tactile w-full h-11 sm:h-10 rounded-xl sm:rounded-lg bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] text-xs font-semibold transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
