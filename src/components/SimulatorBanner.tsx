import { AlertTriangle, Radio } from 'lucide-react';
import { SIMULATOR_SCENARIOS } from '../lib/simulator';
import type { SimulatorMode } from '../types/tahoe';

interface SimulatorBannerProps {
  simulatorMode: SimulatorMode;
  onExitSimulator: () => void;
}

export function SimulatorBanner({
  simulatorMode,
  onExitSimulator,
}: SimulatorBannerProps) {
  if (simulatorMode === 'live') return null;

  const scenario = SIMULATOR_SCENARIOS.find((s) => s.id === simulatorMode);

  return (
    <div
      role="status"
      data-testid="simulator-banner"
      className="border-b-2 border-amber-300 bg-amber-400 text-slate-950"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-extrabold">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            STORM SIMULATOR ACTIVE ({scenario?.label ?? simulatorMode}) — Not real-time road conditions!
          </span>
        </div>
        <button
          type="button"
          onClick={onExitSimulator}
          className="inline-flex items-center gap-1 rounded-md bg-slate-950 px-2.5 py-1 text-xs font-bold text-amber-300 hover:bg-slate-900 transition"
        >
          <Radio className="h-3.5 w-3.5" />
          Return to Live Feeds
        </button>
      </div>
    </div>
  );
}
