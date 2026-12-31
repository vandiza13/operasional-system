'use client'

import { useState } from 'react';
import toast from 'react-hot-toast';
import { topUpLedger } from '@/app/actions/admin';
import { Plus, Landmark, X, Loader2 } from 'lucide-react';
import ModalPortal from '@/app/components/ModalPortal';
import { formatThousandsID, parseDigitsOnly } from '@/lib/date-wib';

export default function TopUpModal({
  multiBranchEnabled = false,
  branchParam = null,
  branchName,
}: {
  multiBranchEnabled?: boolean;
  branchParam?: string | null;
  branchName?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [amount, setAmount] = useState('');

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) {
      toast.error('Nominal harus lebih dari Rp 0');
      return;
    }

    setIsLoading(true);
    const formData = new FormData(e.currentTarget);
    formData.set('amount', amount);
    if (multiBranchEnabled && branchParam) {
      formData.set('branchId', branchParam);
    }
    const res = await topUpLedger(formData);

    if (res.success) {
      toast.success(res.message);
      setAmount('');
      setIsOpen(false);
    } else {
      toast.error(res.message);
    }
    setIsLoading(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="btn-tactile bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] px-4 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center gap-2"
      >
        <Plus className="w-4 h-4" /> Catat Dana Masuk
      </button>

      {isOpen && (
        <ModalPortal onClose={isLoading ? undefined : () => setIsOpen(false)}>
          <div
            onClick={() => { if (!isLoading) setIsOpen(false); }}
            className="luxury-backdrop-in fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="luxury-sheet-in bg-surface border-t sm:border border-line rounded-t-[28px] sm:rounded-2xl px-5 pt-3 pb-safe-lg sm:p-6 w-full max-w-md max-h-[90dvh] overflow-y-auto shadow-[0_-12px_36px_rgba(20,20,19,0.18)] sm:shadow-[0_20px_50px_rgba(20,20,19,0.16)] relative"
            >
              <div className="sm:hidden pb-3 flex justify-center">
                <div className="w-10 h-1 rounded-full bg-line-strong" />
              </div>
              <div className="flex items-start justify-between gap-3 mb-5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-muted-surface border border-line flex items-center justify-center text-ink">
                    <Landmark className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-ink">
                      Top-Up Saldo Kas{multiBranchEnabled && branchName ? ` — ${branchName}` : ''}
                    </h3>
                    <p className="text-xs text-muted mt-0.5">
                      {multiBranchEnabled && branchName
                        ? `Dana masuk dicatat khusus ke Buku Kas ${branchName}.`
                        : 'Catat dana operasional masuk dari pusat.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 text-muted hover:text-ink hover:bg-muted-surface rounded-lg transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-body mb-1.5">Nominal (Rp)</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted font-semibold text-sm">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatThousandsID(amount)}
                      onChange={(e) => setAmount(parseDigitsOnly(e.target.value))}
                      name="amount"
                      required
                      placeholder="10.000.000"
                      className="w-full bg-surface border border-line-strong text-ink pl-10 pr-4 py-2.5 rounded-lg focus:outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 font-semibold tabular-nums placeholder:text-faint"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-body mb-1.5">Keterangan / Sumber Dana</label>
                  <input
                    type="text"
                    name="description"
                    required
                    placeholder="Contoh: Dana Operasional Februari"
                    className="w-full bg-surface border border-line-strong text-ink px-3.5 py-2.5 rounded-lg focus:outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 text-sm placeholder:text-faint"
                  />
                </div>

                <div className="flex gap-2.5 pt-3 border-t border-line">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => setIsOpen(false)}
                    className="btn-tactile flex-1 h-12 sm:h-auto sm:py-2.5 bg-surface hover:bg-muted-surface text-ink border border-line-strong px-4 rounded-xl sm:rounded-lg text-sm font-semibold transition-colors disabled:opacity-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading}
                    className={`btn-tactile flex-1 h-12 sm:h-auto sm:py-2.5 bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] px-4 rounded-xl sm:rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-80 disabled:cursor-wait ${
                      isLoading ? 'btn-loading-sheen' : ''
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Menyimpan...
                      </>
                    ) : (
                      'Simpan Saldo'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
}
