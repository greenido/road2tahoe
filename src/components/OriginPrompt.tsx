import { Compass, LocateFixed } from 'lucide-react';
import { ORIGIN_PRESETS } from '../data/corridors';
import type { OriginId } from '../types/tahoe';

interface OriginPromptProps {
  onChoose: (origin: OriginId) => void;
}

/** First visit: ask where the drive starts instead of assuming one city. */
export function OriginPrompt({ onChoose }: OriginPromptProps) {
  return (
    <section
      data-testid="origin-prompt"
      aria-label="Where are you starting from?"
      className="rounded-xl border border-sky-400/50 bg-sky-950/40 p-3 space-y-2"
    >
      <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-white">
        <Compass className="h-4 w-4 text-sky-400" />
        Where are you starting from?
      </h2>
      <p className="text-[0.8125rem] text-slate-300">
        Drive times depend on it. You can change it any time at the top.
      </p>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {ORIGIN_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onChoose(preset.id)}
            className="min-h-11 rounded-lg border border-slate-700 bg-slate-900 px-2 text-[0.8125rem] font-semibold text-slate-100 hover:border-sky-400"
          >
            {preset.shortLabel}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChoose('gps')}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-sky-500/50 bg-slate-900 px-2 text-[0.8125rem] font-semibold text-sky-200 hover:border-sky-400"
        >
          <LocateFixed className="h-4 w-4" />
          Use my location
        </button>
      </div>
    </section>
  );
}
