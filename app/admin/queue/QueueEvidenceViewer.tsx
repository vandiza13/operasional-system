'use client';

import { useState } from 'react';
import { Camera } from 'lucide-react';
import ImageLightbox, { type LightboxImageItem } from '@/app/components/ImageLightbox';

const LABEL_MAP: Record<string, string> = {
  RECEIPT: 'Foto Bon / Struk',
  EVIDENCE_1: 'KM Sebelum',
  EVIDENCE_2: 'KM Sesudah',
  EVIDENCE_3: 'Eviden Tambahan',
};

export default function QueueEvidenceViewer({ attachments }: { attachments: any[] }) {
  const [isOpen, setIsOpen] = useState(false);

  if (!attachments || attachments.length === 0) {
    return (
      <span className="text-[10px] text-muted italic border border-line bg-surface px-1.5 py-0.5 rounded">
        Tanpa Foto
      </span>
    );
  }

  const images: LightboxImageItem[] = attachments.map((att) => ({
    url: att.fileUrl,
    title: LABEL_MAP[att.type] || att.type.replace('_', ' '),
    filename: `${att.type}_${att.id}.jpg`,
  }));

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsOpen(true);
        }}
        className="px-2 py-0.5 bg-surface hover:bg-muted-surface text-ink text-[10px] font-semibold rounded border border-line-strong transition-colors inline-flex items-center gap-1"
      >
        <Camera className="w-3 h-3 text-body" /> Cek Bukti ({attachments.length})
      </button>

      {isOpen && (
        <ImageLightbox
          images={images}
          initialIndex={0}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
