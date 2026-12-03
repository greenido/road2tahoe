import { useEffect, useState } from 'react';
import { CameraOff, Maximize2, Mountain } from 'lucide-react';
import { buildCacheBustedImageUrl } from '../lib/caltrans';
import type { NormalizedCamera } from '../types/tahoe';

interface CameraImageProps {
  camera: NormalizedCamera;
  refreshBucket: number;
  onSelect?: (camera: NormalizedCamera) => void;
  compact?: boolean;
  eager?: boolean;
}

export function CameraImage({
  camera,
  refreshBucket,
  onSelect,
  compact = false,
  eager = false,
}: CameraImageProps) {
  const [useBackupFrame, setUseBackupFrame] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setUseBackupFrame(false);
    setFailed(false);
  }, [camera.imageUrl, refreshBucket]);

  const rawTargetUrl =
    useBackupFrame && camera.previousImageUrl
      ? camera.previousImageUrl
      : camera.imageUrl;
  const src = buildCacheBustedImageUrl(rawTargetUrl, refreshBucket);

  const handleError = () => {
    if (!useBackupFrame && camera.previousImageUrl) {
      setUseBackupFrame(true);
      return;
    }
    setFailed(true);
  };

  if (failed || !src) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center rounded-lg border border-slate-800 bg-slate-900/90 text-center ${
          compact ? 'h-36 p-3' : 'aspect-video p-4'
        }`}
      >
        <CameraOff className="h-6 w-6 text-slate-500 mb-1.5" />
        <p className="text-xs font-medium text-slate-300">{camera.name}</p>
        <p className="text-[0.6875rem] text-slate-500 mt-0.5">
          Caltrans camera temporarily offline ({camera.elevationFt.toLocaleString()} ft)
        </p>
      </div>
    );
  }

  const Wrapper = onSelect ? 'button' : 'div';

  return (
    <Wrapper
      {...(onSelect
        ? {
            type: 'button' as const,
            onClick: () => onSelect(camera),
            'aria-label': `Zoom live webcam ${camera.name}`,
          }
        : {})}
      className={`group relative block w-full overflow-hidden rounded-lg border border-slate-800 bg-slate-900 text-left focus:outline-none focus:ring-2 focus:ring-sky-400 ${
        compact ? 'h-36 sm:h-40' : 'aspect-video'
      }`}
    >
      {!loaded && (
        <div className="absolute inset-0 animate-pulse bg-slate-800/70" />
      )}
      <img
        src={src}
        alt={`${camera.name} live Caltrans highway camera`}
        loading={eager ? 'eager' : 'lazy'}
        onLoad={() => setLoaded(true)}
        onError={handleError}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/55 to-transparent px-2.5 pt-6 pb-2">
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">
              {camera.name}
            </p>
            <p className="flex items-center gap-1.5 text-[0.625rem] text-slate-300">
              <span className="inline-flex items-center gap-0.5 font-medium text-sky-300">
                <Mountain className="h-3 w-3" />
                {camera.elevationFt.toLocaleString()} ft
              </span>
              <span>•</span>
              <span>MP {camera.milepost.toFixed(1)}</span>
            </p>
          </div>
          {onSelect && (
            <span className="inline-flex items-center gap-1 rounded bg-slate-900/85 px-1.5 py-0.5 text-[0.625rem] font-medium text-slate-200 border border-slate-700/80">
              <Maximize2 className="h-3 w-3 text-sky-400" />
              Zoom
            </span>
          )}
        </div>
      </div>
      <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1.5">
        <span className="rounded bg-slate-950/85 px-1.5 py-0.5 text-[0.625rem] font-bold text-sky-300 border border-slate-700/80">
          {camera.route}
        </span>
        <span className="inline-flex items-center gap-1 rounded bg-slate-950/85 px-1.5 py-0.5 text-[0.625rem] font-medium text-emerald-300 border border-slate-700/80">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          LIVE
        </span>
      </div>
    </Wrapper>
  );
}
