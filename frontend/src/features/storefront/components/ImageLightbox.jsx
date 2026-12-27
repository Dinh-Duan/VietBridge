import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';

export default function ImageLightbox({ images = [], initialIndex = 0, alt = '', onClose }) {
  const [index, setIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);
  const total = images.length;

  useEffect(() => {
    setIndex(Math.max(0, Math.min(initialIndex, Math.max(0, total - 1))));
    setZoomed(false);
  }, [initialIndex, total]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
      if (total > 1 && e.key === 'ArrowRight') {
        setIndex((i) => (i + 1) % total);
        setZoomed(false);
      }
      if (total > 1 && e.key === 'ArrowLeft') {
        setIndex((i) => (i - 1 + total) % total);
        setZoomed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, total]);

  if (!total) return null;
  const currentSrc = images[index] || images[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt || 'Image viewer'}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-5xl items-center justify-between gap-3 pb-3 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-xs font-semibold tracking-wide text-slate-300">
          {index + 1} / {total} {alt ? `· ${alt}` : ''}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
            aria-label={zoomed ? 'Zoom out' : 'Zoom in'}
          >
            {zoomed ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
            {zoomed ? '1x' : '2x'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/10 p-2 text-white hover:bg-white/20"
            aria-label="Close lightbox"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div
        className="relative flex max-h-[75vh] w-full max-w-5xl flex-1 items-center justify-center overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {total > 1 && (
          <button
            type="button"
            onClick={() => { setIndex((i) => (i - 1 + total) % total); setZoomed(false); }}
            className="absolute left-2 z-10 rounded-full bg-black/55 p-2.5 text-white hover:bg-black/80"
            aria-label="Previous photo"
          >
            <ChevronLeft size={22} />
          </button>
        )}
        <img
          src={currentSrc}
          alt={alt}
          onClick={() => setZoomed((z) => !z)}
          className={`rounded-xl object-contain transition-transform duration-200 ${
            zoomed ? 'max-h-none w-auto scale-150 cursor-zoom-out' : 'max-h-[72vh] max-w-full cursor-zoom-in'
          }`}
        />
        {total > 1 && (
          <button
            type="button"
            onClick={() => { setIndex((i) => (i + 1) % total); setZoomed(false); }}
            className="absolute right-2 z-10 rounded-full bg-black/55 p-2.5 text-white hover:bg-black/80"
            aria-label="Next photo"
          >
            <ChevronRight size={22} />
          </button>
        )}
      </div>

      {total > 1 && (
        <div
          className="mt-3 flex max-w-4xl flex-wrap justify-center gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          {images.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={() => { setIndex(i); setZoomed(false); }}
              className={`h-14 w-14 overflow-hidden rounded-lg border-2 ${
                i === index ? 'border-white opacity-100' : 'border-transparent opacity-60 hover:opacity-90'
              }`}
            >
              <img src={src} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
