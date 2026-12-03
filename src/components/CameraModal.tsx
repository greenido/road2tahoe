import { useEffect, useState } from 'react';
import { ExternalLink, Mountain, RefreshCw, X } from 'lucide-react';
import { buildCacheBustedImageUrl } from '../lib/caltrans';
import type { NormalizedCamera } from '../types/tahoe';

interface CameraModalProps {
  camera: NormalizedCamera | null;
  refreshBucket: number;
  onClose: () => void;
  onRefreshNow: () => void;
}

export function CameraModal({
  camera,
  refreshBucket,
  onClose,
  onRefreshNow,
}: CameraModalProps) {
  const [showPreviousFrame, setShowPreviousFrame] = useState(false);

  useEffect(() => {
    setShowPreviousFrame(false);
  }, [camera?.id]);

  useEffect(() => {
    if (!camera) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [camera, onClose]);

  if (!camera) return null;

  const activeUrl =
    showPreviousFrame && camera.previousImageUrl
      ? buildCacheBustedImageUrl(camera.previousImageUrl, refreshBucket)
      : buildCacheBustedImageUrl(camera.imageUrl, refreshBucket);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Live camera ${camera.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="rounded bg-sky-500/20 px-2 py-0.5 text-xs font-bold text-sky-300">
                {camera.route}
              </span>
              <h2 className="truncate text-sm sm:text-base font-extrabold text-white">
                {camera.name}
              </h2>
            </div>
            <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1 text-sky-300 font-medium">
                <Mountain className="h-3.5 w-3.5" />
                {camera.elevationFt.toLocaleString()} ft
              </span>
              <span>•</span>
              <span>Milepost {camera.milepost.toFixed(1)}</span>
              {camera.county && (
                <>
                  <span>•</span>
                  <span>{camera.county} Co.</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera modal"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative bg-slate-950 aspect-video">
          <img
            src={activeUrl}
            alt={camera.name}
            className="h-full w-full object-contain"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            {camera.previousImageUrl && (
              <button
                type="button"
                onClick={() => setShowPreviousFrame((prev) => !prev)}
                className={`rounded-lg border px-2.5 py-1.5 font-semibold transition ${
                  showPreviousFrame
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-800 text-slate-200 hover:border-slate-500'
                }`}
              >
                {showPreviousFrame ? 'Viewing Prior Frame' : 'Compare Prior Frame'}
              </button>
            )}
            <button
              type="button"
              onClick={onRefreshNow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200 hover:border-sky-400"
            >
              <RefreshCw className="h-3.5 w-3.5 text-sky-400" />
              Reload Frame
            </button>
          </div>

          <a
            href={camera.imageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-sky-300 hover:text-sky-200"
          >
            Direct Caltrans JPEG
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
