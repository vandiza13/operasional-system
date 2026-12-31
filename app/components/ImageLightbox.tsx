'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import toast from 'react-hot-toast';
import ModalPortal from './ModalPortal';
import { isSafeHttpUrl } from '@/lib/security';

export interface LightboxImageItem {
  url: string;
  title: string;
  filename?: string;
}

interface ImageLightboxProps {
  images: LightboxImageItem[];
  initialIndex?: number;
  onClose: () => void;
  showDownload?: boolean;
}

export default function ImageLightbox({
  images,
  initialIndex = 0,
  onClose,
  showDownload = true,
}: ImageLightboxProps) {
  const [index, setIndex] = useState(Math.min(Math.max(0, initialIndex), Math.max(0, images.length - 1)));
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(1);

  const current = images[index];
  const hasMultiple = images.length > 1;

  const goPrev = () => {
    setRotation(0);
    setZoom(1);
    setIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const goNext = () => {
    setRotation(0);
    setZoom(1);
    setIndex((prev) => (prev + 1) % images.length);
  };

  const handleRotate = () => setRotation((prev) => (prev + 90) % 360);
  const handleToggleZoom = () => setZoom((prev) => (prev === 1 ? 1.75 : prev === 1.75 ? 2.5 : 1));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && hasMultiple) {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight' && hasMultiple) {
        e.preventDefault();
        goNext();
      } else if (e.key === 'r' || e.key === 'R') {
        handleRotate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasMultiple, images.length]);

  const handleDownload = async () => {
    if (!current) return;
    try {
      const response = await fetch(current.url);
      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = current.filename || `${current.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.jpg`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch {
      toast.error('Gagal mengunduh gambar');
      if (isSafeHttpUrl(current.url)) {
        window.open(current.url, '_blank', 'noopener,noreferrer');
      }
    }
  };

  if (!current) return null;

  return (
    <ModalPortal onClose={onClose}>
      <div
        className="luxury-backdrop-in fixed inset-0 z-[200] bg-black/95 flex flex-col items-center justify-between p-3 sm:p-5 select-none"
        onClick={onClose}
      >
        {/* TOP TOOLBAR */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="luxury-modal-in w-full max-w-5xl flex items-center justify-between gap-2 bg-[#141413] border border-white/15 rounded-xl px-3 sm:px-4 py-2.5 shadow-xl shrink-0"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {hasMultiple && (
              <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-[11px] font-black shrink-0">
                {index + 1} / {images.length}
              </span>
            )}
            <h4 className="text-white font-extrabold text-xs sm:text-sm uppercase tracking-wider truncate">
              {current.title}
            </h4>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleRotate}
              title="Putar 90° (R)"
              className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-slate-200 hover:text-white border border-white/10 transition-colors"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleToggleZoom}
              title={zoom > 1 ? 'Reset Zoom' : 'Perbesar'}
              className="px-2.5 py-2 rounded-xl bg-white/5 hover:bg-white/15 text-slate-200 hover:text-white border border-white/10 transition-colors flex items-center gap-1 text-xs font-bold"
            >
              {zoom >= 2.5 ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
              <span className="hidden sm:inline">{zoom}x</span>
            </button>
            {showDownload && !current.url.startsWith('blob:') && (
              <button
                type="button"
                onClick={handleDownload}
                title="Unduh Foto"
                className="p-2 rounded-xl bg-white/5 hover:bg-indigo-500/30 text-slate-200 hover:text-white border border-white/10 transition-colors"
              >
                <Download className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title="Tutup (Esc)"
              className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 hover:text-white border border-rose-500/30 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* MAIN IMAGE VIEWPORT */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative flex-1 w-full max-w-5xl flex items-center justify-center overflow-auto my-3"
        >
          {hasMultiple && (
            <button
              type="button"
              onClick={goPrev}
              aria-label="Foto sebelumnya"
              className="fixed sm:absolute left-3 sm:left-2 top-1/2 -translate-y-1/2 z-20 p-2.5 sm:p-3 rounded-full bg-slate-900/90 hover:bg-indigo-600 text-white border border-white/15 shadow-xl transition-all active:scale-95"
            >
              <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          )}

          <div
            onClick={handleToggleZoom}
            className={`flex items-center justify-center p-2 ${zoom > 1 ? 'cursor-zoom-out' : 'cursor-zoom-in'}`}
          >
            <img
              src={current.url}
              alt={current.title}
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
                transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
              className="luxury-modal-in max-w-[90vw] sm:max-w-[78vw] max-h-[68dvh] object-contain rounded-xl shadow-2xl border border-white/10"
            />
          </div>

          {hasMultiple && (
            <button
              type="button"
              onClick={goNext}
              aria-label="Foto berikutnya"
              className="fixed sm:absolute right-3 sm:right-2 top-1/2 -translate-y-1/2 z-20 p-2.5 sm:p-3 rounded-full bg-slate-900/90 hover:bg-indigo-600 text-white border border-white/15 shadow-xl transition-all active:scale-95"
            >
              <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          )}
        </div>

        {/* BOTTOM THUMBNAIL STRIP */}
        {hasMultiple ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-2 overflow-x-auto max-w-full pb-1 px-2 shrink-0"
          >
            {images.map((img, i) => (
              <button
                key={`${img.url}-${i}`}
                type="button"
                onClick={() => {
                  setRotation(0);
                  setZoom(1);
                  setIndex(i);
                }}
                className={`relative rounded-xl overflow-hidden border-2 transition-all shrink-0 flex items-center gap-2 pr-2.5 bg-slate-900/90 ${
                  i === index
                    ? 'border-indigo-400 shadow-lg shadow-indigo-500/30 scale-105'
                    : 'border-white/10 opacity-65 hover:opacity-100'
                }`}
              >
                <img src={img.url} alt={img.title} className="w-11 h-11 object-cover" />
                <span className="text-[10px] font-bold text-slate-200 whitespace-nowrap max-w-[90px] truncate">
                  {img.title}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500 font-semibold shrink-0">
            Ketuk foto untuk zoom • Tekan Esc atau klik area luar untuk menutup
          </p>
        )}
      </div>
    </ModalPortal>
  );
}
