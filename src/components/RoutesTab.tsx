import { useState } from 'react';
import { flushSync } from 'react-dom';
import { AlertTriangle, ExternalLink, PhoneCall, ShieldAlert } from 'lucide-react';
import { PassOverviewCard } from './PassOverviewCard';
import { CorridorCard } from './CorridorCard';
import { ResortPicker } from './ResortPicker';
import { DeparturePlanner } from './DeparturePlanner';
import { formatBlockTime, type PassOutlook } from '../lib/outlook';
import { ResortRouteCard } from './ResortRouteCard';
import { TripDirectionToggle } from './TripDirectionToggle';
import { DepartureSuggestionLine } from './DepartureSuggestionLine';
import { DepartureTimePicker } from './DepartureTimePicker';
import type { DepartureSuggestion } from '../lib/bestDeparture';
import type {
  CameraCorridorFilter,
  CorridorId,
  CorridorStatus,
  NormalizedCamera,
  ResortId,
  ResortStatus,
  SierraAlert,
  TripDirection,
} from '../types/tahoe';

interface RoutesTabProps {
  corridors: CorridorStatus[];
  alerts: SierraAlert[];
  outlookByPassId: Record<string, PassOutlook> | null;
  isLoadingOutlook: boolean;
  isLoading: boolean;
  tripDirection: TripDirection;
  onChangeTripDirection: (next: TripDirection) => void;
  departAt: number | null;
  onChangeDepartAt: (next: number | null) => void;
  /** Needs a resort: without one there is no route to time. */
  departureSuggestion: DepartureSuggestion | null;
  resortStatuses: ResortStatus[];
  selectedResortId: ResortId | null;
  onSelectResort: (id: ResortId | null) => void;
  cameraRefreshBucket: number;
  onZoomCamera: (cam: NormalizedCamera) => void;
  onOpenCorridorCams: (filter: CameraCorridorFilter) => void;
  onFocusCorridorMap: (corridorId: CorridorId) => void;
}

export function RoutesTab({
  corridors,
  alerts,
  outlookByPassId,
  isLoadingOutlook,
  isLoading,
  tripDirection,
  onChangeTripDirection,
  departAt,
  onChangeDepartAt,
  departureSuggestion,
  resortStatuses,
  selectedResortId,
  onSelectResort,
  cameraRefreshBucket,
  onZoomCamera,
  onOpenCorridorCams,
  onFocusCorridorMap,
}: RoutesTabProps) {
  const selectedResort =
    resortStatuses.find((r) => r.resort.id === selectedResortId) ?? null;
  const usedCorridorIds = selectedResort
    ? [
        selectedResort.primary.route.corridorId,
        selectedResort.alternate?.route.corridorId,
      ]
    : [];

  // On phones the cards start closed, except the pass you're told to take.
  // `toggled` holds the ones the driver opened or closed by hand.
  const [toggled, setToggled] = useState<Partial<Record<CorridorId, boolean>>>({});
  const suggestedCorridorId =
    selectedResort?.[selectedResort.recommended]?.route.corridorId;
  const isOpen = (id: CorridorId) => toggled[id] ?? id === suggestedCorridorId;
  const setOpen = (id: CorridorId, open: boolean) =>
    setToggled((prev) => ({ ...prev, [id]: open }));

  const selectResort = (id: ResortId | null) => {
    setToggled({}); // a new destination starts from its own pass
    onSelectResort(id);
  };
  const openAndShowCorridor = (id: CorridorId) => {
    // Opened first: a closed card may be too near the bottom to scroll to.
    flushSync(() => setOpen(id, true));
    document
      .getElementById(`corridor-${id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // With a resort picked, plan around its roads only (suggested route first).
  const plannerCorridorIds = selectedResort
    ? [
        selectedResort[selectedResort.recommended]?.route.corridorId,
        ...usedCorridorIds,
      ].filter((id, i, all): id is CorridorId => !!id && all.indexOf(id) === i)
    : corridors.map((c) => c.config.id);
  const plannerCorridors = plannerCorridorIds
    .map((id) => corridors.find((c) => c.config.id === id))
    .filter((c): c is CorridorStatus => !!c);

  // Active NOAA / NWS Sierra alerts, shown under the answer card.
  const alertsBanner =
    alerts.length > 0 ? (
      <div
        data-testid="sierra-alerts-banner"
        className="rounded-xl border border-rose-500/50 bg-rose-950/40 p-3 text-rose-100 space-y-1.5"
      >
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-rose-300">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>
            {alerts.length} Active NOAA Sierra Weather Alert
            {alerts.length === 1 ? '' : 's'}
          </span>
        </div>
        {alerts.slice(0, 2).map((alert) => (
          <div key={alert.id} className="text-xs leading-snug">
            <strong className="text-white">{alert.event}:</strong>{' '}
            {alert.onset && alert.ends ? (
              <span data-testid="alert-window">
                {formatBlockTime(alert.onset)} → {formatBlockTime(alert.ends)}.{' '}
              </span>
            ) : null}
            {alert.headline}
          </div>
        ))}
      </div>
    ) : null;

  return (
    <section aria-label="Tahoe Corridor Comparison" className="space-y-3.5">
      <ResortPicker value={selectedResortId} onChange={selectResort} />
      <TripDirectionToggle
        value={tripDirection}
        onChange={onChangeTripDirection}
      />
      <DepartureTimePicker value={departAt} onChange={onChangeDepartAt} />
      {departureSuggestion && !isLoading && (
        <DepartureSuggestionLine
          suggestion={departureSuggestion}
          departAt={departAt}
          onChoose={onChangeDepartAt}
        />
      )}

      {/* Corridor Comparison Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {alertsBanner && <div className="lg:col-span-2">{alertsBanner}</div>}
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-80 animate-pulse rounded-xl border border-slate-800 bg-slate-900/60 p-4"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <div className="lg:col-span-2">
            {selectedResort ? (
              <ResortRouteCard
                status={selectedResort}
                onClear={() => selectResort(null)}
              />
            ) : (
              <PassOverviewCard
                corridors={corridors}
                onOpenCorridor={openAndShowCorridor}
              />
            )}
          </div>
          {alertsBanner && <div className="lg:col-span-2">{alertsBanner}</div>}
          <div className="lg:col-span-2">
            <DeparturePlanner
              corridors={plannerCorridors}
              outlookByPassId={outlookByPassId}
              isLoading={isLoadingOutlook}
              tripDirection={tripDirection}
            />
          </div>
          {corridors.map((status) => (
            <CorridorCard
              key={status.config.id}
              status={status}
              highlighted={usedCorridorIds.includes(status.config.id)}
              open={isOpen(status.config.id)}
              onToggle={() => setOpen(status.config.id, !isOpen(status.config.id))}
              onSelectResort={selectResort}
              cameraRefreshBucket={cameraRefreshBucket}
              onZoomCamera={onZoomCamera}
              onOpenCorridorCams={onOpenCorridorCams}
              onFocusCorridorMap={onFocusCorridorMap}
            />
          ))}
        </div>
      )}

      {/* Official Emergency & Caltrans Footer Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-2.5 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span>
            Always obey on-highway Caltrans &amp; CHP signage over any app feed.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-semibold">
          <a
            href="tel:18004277623"
            className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            1-800-427-7623 (CHIN)
          </a>
          <a
            href="https://quickmap.dot.ca.gov/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
          >
            Caltrans QuickMap
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="https://roads.dot.ca.gov/?roadnumber=80,50,88,89,267"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
          >
            roads.dot.ca.gov
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    </section>
  );
}
