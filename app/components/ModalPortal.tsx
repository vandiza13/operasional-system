'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface ModalPortalProps {
  children: React.ReactNode;
  onClose?: () => void;
}

/**
 * Merender modal/lightbox langsung ke document.body via React Portal
 * agar position: fixed selalu tepat di tengah viewport (tidak terperangkap
 * oleh ancestor yang memiliki backdrop-blur, transform, atau overflow-hidden).
 */
export default function ModalPortal({ children, onClose }: ModalPortalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);

    // Reference-counted body scroll lock (aman untuk modal bertumpuk seperti Detail + Lightbox)
    const currentCount = Number(document.body.dataset.modalCount || '0');
    document.body.dataset.modalCount = String(currentCount + 1);
    document.body.style.overflow = 'hidden';

    return () => {
      const nextCount = Math.max(0, Number(document.body.dataset.modalCount || '1') - 1);
      if (nextCount === 0) {
        delete document.body.dataset.modalCount;
        document.body.style.overflow = '';
      } else {
        document.body.dataset.modalCount = String(nextCount);
      }
    };
  }, []);

  useEffect(() => {
    if (!onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!mounted) return null;

  return createPortal(
    <div className="contents" onClick={(e) => e.stopPropagation()}>
      {children}
    </div>,
    document.body
  );
}
