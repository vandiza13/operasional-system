'use client'

import { useState } from 'react';
import { payoutTechnician } from '@/app/actions/admin';
import toast from 'react-hot-toast';
import { Hourglass, Banknote } from 'lucide-react';
import ConfirmModal from '@/app/components/ConfirmModal';

export default function PayoutForm({
  technicianId,
  formattedAmount,
  isDisabled
}: {
  technicianId: string;
  formattedAmount: string;
  isDisabled: boolean;
}) {
  const [isLoading, setIsLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function executePayout() {
    setIsLoading(true);
    const formData = new FormData();
    formData.append('technicianId', technicianId);

    const loadingToast = toast.loading('Memproses pencairan dana...');

    try {
      const res = await payoutTechnician(formData);
      toast.dismiss(loadingToast);

      if (res.success) {
        toast.success(res.message || 'Pencairan berhasil');
        setConfirmOpen(false);
      } else {
        toast.error(res.message || 'Gagal mencairkan dana.');
      }
    } catch {
      toast.dismiss(loadingToast);
      toast.error('Terjadi kesalahan sistem.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        disabled={isDisabled || isLoading}
        className={`w-full px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-2 ${
          isDisabled || isLoading
            ? 'bg-muted-surface text-faint border border-line cursor-not-allowed'
            : 'bg-emerald-700 hover:bg-emerald-800 text-white'
        }`}
      >
        {isLoading ? <Hourglass className="w-4 h-4" /> : <Banknote className="w-4 h-4" />}
        {isLoading ? 'Memproses...' : `Cairkan ${formattedAmount}`}
      </button>

      <ConfirmModal
        open={confirmOpen}
        title="Konfirmasi Pencairan Dana"
        subtitle={`Nominal: ${formattedAmount}`}
        description={`Yakin ingin mencairkan ${formattedAmount} untuk teknisi ini?`}
        variant="emerald"
        confirmText="Cairkan Sekarang"
        loading={isLoading}
        onConfirm={executePayout}
        onClose={() => setConfirmOpen(false)}
      />
    </div>
  );
}
