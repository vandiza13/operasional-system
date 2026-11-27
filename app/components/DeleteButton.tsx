'use client';

import { useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import ConfirmModal from './ConfirmModal';

export default function DeleteButton({
  itemId,
  itemName = 'item ini',
  className = '',
}: {
  itemId: string;
  itemName?: string;
  className?: string;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const handleConfirm = () => {
    setConfirmOpen(false);
    const form = buttonRef.current?.closest('form');
    if (form) {
      form.requestSubmit();
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-item-id={itemId}
        className={`px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:bg-rose-950/75 dark:hover:bg-rose-950/80 border border-rose-200 dark:border-rose-800/70 transition-colors inline-flex items-center gap-1.5 ${className}`}
        title={`Hapus ${itemName}`}
        onClick={() => setConfirmOpen(true)}
      >
        <Trash2 className="w-3.5 h-3.5" /> Hapus
      </button>

      <ConfirmModal
        open={confirmOpen}
        title="Konfirmasi Hapus"
        subtitle={itemName}
        variant="danger"
        confirmText="Ya, Hapus"
        description={<p>Yakin ingin menghapus <strong>{itemName}</strong>?</p>}
        onConfirm={handleConfirm}
        onClose={() => setConfirmOpen(false)}
      />
    </>
  );
}
