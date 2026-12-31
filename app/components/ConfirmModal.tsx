'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, Trash2, X } from 'lucide-react';
import ModalPortal from './ModalPortal';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'primary' | 'emerald' | 'amber';
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export default function ConfirmModal({
  open,
  title,
  subtitle,
  description,
  children,
  confirmText = 'Konfirmasi',
  cancelText = 'Batal',
  variant = 'primary',
  loading = false,
  onConfirm,
  onClose,
}: ConfirmModalProps) {
  if (!open) return null;

  const variantStyles = {
    danger: {
      iconWrap: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/70',
      btn: 'bg-rose-600 hover:bg-rose-700 text-white',
      icon: <Trash2 className="w-5 h-5" />,
    },
    amber: {
      iconWrap: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/70',
      btn: 'bg-amber-600 hover:bg-amber-700 text-white',
      icon: <AlertTriangle className="w-5 h-5" />,
    },
    emerald: {
      iconWrap: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/70',
      btn: 'bg-emerald-700 hover:bg-emerald-800 text-white',
      icon: <CheckCircle2 className="w-5 h-5" />,
    },
    primary: {
      iconWrap: 'bg-muted-surface text-ink border-line',
      btn: 'bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413]',
      icon: <AlertTriangle className="w-5 h-5" />,
    },
  }[variant];

  return (
    <ModalPortal onClose={loading ? undefined : onClose}>
      <div
        onClick={() => { if (!loading) onClose(); }}
        className="luxury-backdrop-in fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl w-full max-w-md shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden"
        >
          {/* Mobile Grabber Handle */}
          <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
            <div className="w-10 h-1 rounded-full bg-line-strong" />
          </div>

          {/* Header */}
          <div className="px-5 sm:px-6 pt-3 pb-4 sm:py-5 border-b border-line flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${variantStyles.iconWrap}`}>
                {variantStyles.icon}
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-ink leading-tight truncate">{title}</h3>
                {subtitle && <p className="text-xs text-muted font-medium mt-0.5 truncate">{subtitle}</p>}
              </div>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="p-1.5 text-muted hover:text-ink rounded-lg hover:bg-muted-surface transition-colors disabled:opacity-50 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-4 overflow-y-auto text-sm text-body leading-relaxed">
            {description && <div>{description}</div>}
            {children}
          </div>

          {/* Footer */}
          <div className="px-5 sm:px-6 pt-3.5 pb-safe-lg sm:py-4 border-t border-line bg-subtle grid grid-cols-2 gap-3 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="btn-tactile w-full h-12 sm:h-auto sm:py-2.5 px-4 bg-surface hover:bg-muted-surface text-ink border border-line-strong font-semibold text-sm rounded-xl sm:rounded-lg transition-colors disabled:opacity-50"
            >
              {cancelText}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={onConfirm}
              className={`btn-tactile w-full h-12 sm:h-auto sm:py-2.5 px-4 font-semibold text-sm rounded-xl sm:rounded-lg transition-colors disabled:opacity-80 disabled:cursor-wait flex items-center justify-center gap-2 ${variantStyles.btn} ${
                loading ? 'btn-loading-sheen' : ''
              }`}
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 rounded-full border-2 border-current/30 border-t-current animate-spin" />
                  Memproses...
                </>
              ) : (
                confirmText
              )}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
