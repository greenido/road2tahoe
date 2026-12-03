import { useMemo, useState } from 'react';
import { Camera, RefreshCw, Search } from 'lucide-react';
import { CameraImage } from './CameraImage';
import type { CameraCorridorFilter, NormalizedCamera } from '../types/tahoe';

interface CamsTabProps {
  cameras: NormalizedCamera[];
  selectedFilter: CameraCorridorFilter;
  onSelectFilter: (filter: CameraCorridorFilter) => void;
  refreshBucket: number;
  secondsUntilRefresh: number;
  onRefreshNow: () => void;
  onZoomCamera: (camera: NormalizedCamera) => void;
}

const FILTER_OPTIONS: { id: CameraCorridorFilter; label: string }[] = [
  { id: 'all', label: 'All Passes' },
  { id: 'i80', label: 'I-80 Donner' },
  { id: 'sr267', label: 'SR-267 Brockway' },
  { id: 'us50', label: 'US-50 Echo' },
  { id: 'sr88', label: 'SR-88 Carson' },
  { id: 'sr89', label: 'SR-89 Tahoe' },
];

export function CamsTab({
  cameras,
  selectedFilter,
  onSelectFilter,
  refreshBucket,
  secondsUntilRefresh,
  onRefreshNow,
  onZoomCamera,
}: CamsTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [highElevationOnly, setHighElevationOnly] = useState(false);

  const filteredCameras = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return cameras.filter((cam) => {
      if (selectedFilter !== 'all' && cam.filterGroup !== selectedFilter) {
        return false;
      }
      if (highElevationOnly && cam.elevationFt < 5000 && cam.route !== 'SR-88') {
        return false;
      }
      if (
        query &&
        !`${cam.name} ${cam.nearbyPlace} ${cam.route} ${cam.county}`
          .toLowerCase()
          .includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [cameras, selectedFilter, highElevationOnly, searchQuery]);

  return (
    <section aria-label="Live Tahoe Snow-Zone Webcams" className="space-y-3.5">
      {/* Controls Card: Corridor Filter Pills + 60s Countdown + Search */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-extrabold text-white">
              Live Caltrans Snow-Zone &amp; Summit Cams ({filteredCameras.length})
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <span
              data-testid="cam-refresh-countdown"
              className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[0.6875rem] font-semibold text-slate-300 tabular-nums"
            >
              Auto-refresh in {secondsUntilRefresh}s
            </span>
            <button
              type="button"
              onClick={onRefreshNow}
              className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-sky-500/20 border border-sky-400/50 px-3 text-[0.8125rem] font-bold text-sky-200 hover:bg-sky-500/30 transition"
            >
              <RefreshCw className="h-3 w-3" />
              Reload Stills
            </button>
          </div>
        </div>

        {/* Corridor Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = selectedFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectFilter(opt.id)}
                className={`min-h-11 shrink-0 rounded-full border px-3.5 text-[0.8125rem] font-bold transition ${
                  active
                    ? 'border-sky-400 bg-sky-500 text-slate-950'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Search + High-Sierra >=5,000ft Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by summit, town, or highway (e.g. Donner, Kingvale, Echo)..."
              className="h-11 w-full rounded-lg border border-slate-800 bg-slate-950 pl-9 pr-2.5 text-[0.8125rem] text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setHighElevationOnly((prev) => !prev)}
            aria-pressed={highElevationOnly}
            className={`h-11 rounded-lg border px-3 text-[0.8125rem] font-semibold transition ${
              highElevationOnly
                ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
            }`}
          >
            High Sierra (&ge;5,000 ft)
          </button>
        </div>
      </div>

      {selectedFilter === 'sr88' && (
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-slate-300">
          Note: Caltrans District 10 currently publishes live CWWP2 still feeds up to{' '}
          <strong className="text-white">Pine Grove (2,575 ft)</strong> on SR-88;
          higher-elevation chain status at Peddler Hill, Silver Lake, Kirkwood, and
          Carson Pass (8,574 ft) is tracked directly via the live District 10 chain-control
          feed.
        </div>
      )}

      {/* Camera Grid */}
      {filteredCameras.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-8 text-center text-sm text-slate-400">
          No live Caltrans cameras matched your filter. Try clearing your search or
          selecting All Passes.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredCameras.map((cam, index) => (
            <CameraImage
              key={cam.id}
              camera={cam}
              refreshBucket={refreshBucket}
              onSelect={onZoomCamera}
              eager={index < 4}
            />
          ))}
        </div>
      )}
    </section>
  );
}
