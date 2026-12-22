import {
  ALargeSmall,
  Camera,
  Compass,
  Link2,
  Map as MapIcon,
  Mountain,
  RefreshCw,
  Route,
  ShieldCheck,
} from 'lucide-react';
import { ORIGIN_PRESETS } from '../data/corridors';
import { nextTextSize, TEXT_SIZES } from '../lib/prefs';
import { SIMULATOR_SCENARIOS } from '../lib/simulator';
import { formatAge, formatPacificTime } from '../lib/time';
import { VEHICLE_DRIVETRAIN_OPTIONS } from '../lib/verdict';
import type {
  ActiveTab,
  FeedHealth,
  FeedHealthStatus,
  OriginId,
  SimulatorMode,
  TextSize,
  VehicleDrivetrain,
  VehicleProfile,
} from '../types/tahoe';

interface StickyHeaderProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  originId: OriginId;
  /** Whether a home location has been saved. */
  hasHome: boolean;
  gpsStatus: 'idle' | 'locating' | 'ready' | 'error';
  onChangeOrigin: (origin: OriginId | 'set_home') => void;
  /** null until the driver has picked a car. */
  vehicle: VehicleProfile | null;
  onChangeDrivetrain: (drivetrain: VehicleDrivetrain) => void;
  onToggleChains: () => void;
  simulatorMode: SimulatorMode;
  onOpenSimulatorTab: () => void;
  lastSyncedAt: Date | null;
  feedHealth: FeedHealth;
  isRefreshing: boolean;
  onRefresh: () => void;
  textSize: TextSize;
  onCycleTextSize: () => void;
}

const HEALTH_PILL: Record<
  FeedHealthStatus,
  { label: string; pill: string; dot: string; title: string }
> = {
  loading: {
    label: 'SYNCING',
    pill: 'border-slate-500/60 bg-slate-800 text-slate-200',
    dot: 'bg-slate-300 animate-pulse',
    title: 'Loading Caltrans + NOAA feeds',
  },
  live: {
    label: 'LIVE',
    pill: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25',
    dot: 'bg-emerald-400 animate-pulse',
    title: 'Live Caltrans + NOAA feeds active (tap to open Storm Simulator)',
  },
  partial: {
    label: 'PARTIAL',
    pill: 'border-amber-300 bg-amber-400/90 text-slate-950',
    dot: 'bg-slate-950',
    title: 'Some live feeds failed to load — affected roads show NO DATA',
  },
  stale: {
    label: 'STALE',
    pill: 'border-amber-300 bg-amber-400/90 text-slate-950',
    dot: 'bg-slate-950',
    title: 'Live data is out of date — refresh before you drive',
  },
  offline: {
    label: 'OFFLINE',
    pill: 'border-red-300 bg-red-600 text-white',
    dot: 'bg-white',
    title: 'Cannot reach Caltrans — showing the last data we have',
  },
};

const DESKTOP_TABS: { id: ActiveTab; label: string; icon: typeof Route }[] = [
  { id: 'routes', label: 'Routes', icon: Route },
  { id: 'cams', label: 'Cams', icon: Camera },
  { id: 'map', label: 'Map', icon: MapIcon },
  { id: 'prep', label: 'Prep & Sim', icon: ShieldCheck },
];

export function StickyHeader({
  activeTab,
  onSelectTab,
  originId,
  hasHome,
  gpsStatus,
  onChangeOrigin,
  vehicle,
  onChangeDrivetrain,
  onToggleChains,
  simulatorMode,
  onOpenSimulatorTab,
  lastSyncedAt,
  feedHealth,
  isRefreshing,
  onRefresh,
  textSize,
  onCycleTextSize,
}: StickyHeaderProps) {
  const isLive = simulatorMode === 'live';
  const simMeta =
    SIMULATOR_SCENARIOS.find((s) => s.id === simulatorMode) ??
    SIMULATOR_SCENARIOS[0];
  const health = HEALTH_PILL[feedHealth.status];
  const textSizeLabel = TEXT_SIZES.find((s) => s.id === textSize)?.label;
  const nextTextSizeLabel = TEXT_SIZES.find(
    (s) => s.id === nextTextSize(textSize),
  )?.label;

  return (
    <header
      data-testid="sticky-header"
      className="sticky top-0 z-40 border-b border-slate-800/90 bg-slate-950/95 backdrop-blur-md"
    >
      <div className="@container mx-auto max-w-7xl px-3 py-1.5 space-y-1.5">
        {/* Row 1: Brand + Live/Sim pill + Desktop Tabs + Timestamp & Refresh */}
        {/* Wraps onto two lines when a large text size leaves no room on phones */}
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300">
              <Mountain className="h-3.5 w-3.5" />
            </div>
            {/* Phones show just the icon: there's no room for the name beside the controls */}
            <span className="hidden sm:inline truncate text-sm font-extrabold tracking-tight text-white">
              Road 2 Tahoe
            </span>
            <button
              type="button"
              data-testid="feed-health-pill"
              onClick={onOpenSimulatorTab}
              title={
                isLive
                  ? health.title
                  : 'Storm Simulator active (tap to change or return to Live)'
              }
              className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[0.6875rem] font-extrabold tracking-wider uppercase transition ${
                isLive
                  ? health.pill
                  : 'border-amber-300 bg-amber-400 text-slate-950 shadow-sm hover:bg-amber-300'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isLive ? health.dot : 'bg-slate-950'
                }`}
              />
              {isLive ? health.label : simMeta.shortBadge}
            </button>
          </div>

          {/* Desktop Navigation Tabs */}
          <nav
            aria-label="Desktop primary navigation"
            className="hidden md:flex items-center gap-1 rounded-lg bg-slate-900 p-0.5 border border-slate-800"
          >
            {DESKTOP_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? 'bg-sky-500 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Sync Timestamp + Real Refresh Button */}
          <div className="ml-auto flex items-center gap-1.5 shrink-0">
            <span
              data-testid="sync-timestamp"
              className="text-xs font-medium text-slate-400 tabular-nums"
            >
              {lastSyncedAt ? formatPacificTime(lastSyncedAt) : 'Syncing...'}
              {lastSyncedAt && feedHealth.ageMinutes !== null && (
                <span
                  className={
                    feedHealth.status === 'stale' || feedHealth.status === 'offline'
                      ? 'text-amber-300 font-bold'
                      : ''
                  }
                >
                  {' · '}
                  {formatAge(feedHealth.ageMinutes)}
                </span>
              )}
            </span>
            <button
              type="button"
              data-testid="text-size-button"
              onClick={onCycleTextSize}
              aria-label={`Text size: ${textSizeLabel}. Change to ${nextTextSizeLabel}`}
              title={`Text size: ${textSizeLabel} (tap for ${nextTextSizeLabel})`}
              className={`inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-lg border px-2.5 text-[0.8125rem] font-semibold transition ${
                textSize === 'normal'
                  ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400/60 hover:text-white'
                  : 'border-sky-400/60 bg-sky-500/20 text-sky-200'
              }`}
            >
              <ALargeSmall className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">{textSizeLabel}</span>
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Refresh live road and weather feeds"
              className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-[0.8125rem] font-semibold text-slate-200 hover:border-sky-400/60 hover:text-white disabled:opacity-60 transition"
            >
              <RefreshCw
                className={`h-4 w-4 text-sky-400 ${
                  isRefreshing ? 'animate-spin' : ''
                }`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        {/* Row 2: Compact Origin + Vehicle Drivetrain + Carrying Chains quick-picker.
            Measured in rem, so larger text sizes move Chains to its own line before the
            two pickers get too narrow to read. */}
        <div className="grid grid-cols-2 @min-[21rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_auto] items-center gap-1.5">
          <div className="relative flex items-center">
            <Compass className="pointer-events-none absolute left-2.5 h-4 w-4 text-sky-400" />
            <select
              aria-label="Departure origin"
              value={originId}
              onChange={(e) =>
                onChangeOrigin(e.target.value as OriginId | 'set_home')
              }
              className="h-11 w-full appearance-none rounded-lg border border-slate-800 bg-slate-900 pl-8 pr-2 text-[0.8125rem] font-medium text-slate-100 focus:border-sky-400 focus:outline-none"
            >
              {/* Short names: the select is ~100px wide on a phone */}
              {ORIGIN_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.shortLabel}
                </option>
              ))}
              {hasHome && <option value="home">Home</option>}
              <option value="gps">
                {gpsStatus === 'locating'
                  ? 'Locating…'
                  : gpsStatus === 'ready'
                    ? 'My location'
                    : 'Use my location'}
              </option>
              <option value="set_home">
                {hasHome ? 'Set home to here' : 'Save here as home'}
              </option>
            </select>
          </div>

          <div className="relative flex items-center">
            <select
              aria-label="Vehicle drivetrain and tires"
              value={vehicle?.drivetrain ?? ''}
              onChange={(e) =>
                onChangeDrivetrain(e.target.value as VehicleDrivetrain)
              }
              className="h-11 w-full appearance-none rounded-lg border border-slate-800 bg-slate-900 px-2.5 text-[0.8125rem] font-medium text-slate-100 focus:border-sky-400 focus:outline-none"
            >
              {!vehicle && (
                <option value="" disabled>
                  Your car?
                </option>
              )}
              {VEHICLE_DRIVETRAIN_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onToggleChains}
            disabled={!vehicle}
            aria-pressed={vehicle?.carryingChains ?? false}
            title={
              vehicle
                ? 'Toggle whether you are carrying tire chains or cables in your trunk'
                : 'Pick your car first'
            }
            className={`col-span-2 @min-[21rem]:col-span-1 inline-flex h-11 items-center justify-center gap-1 rounded-lg border px-2.5 text-[0.8125rem] font-bold whitespace-nowrap transition disabled:opacity-60 ${
              vehicle?.carryingChains
                ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Link2 className="h-4 w-4" />
            <span>
              {!vehicle ? 'Chains?' : vehicle.carryingChains ? 'Chains ✓' : 'No Chains'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
