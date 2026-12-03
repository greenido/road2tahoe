import { MountainSnow } from 'lucide-react';
import { CORRIDOR_CONFIGS } from '../data/corridors';
import { resortsForCorridor } from '../data/resorts';
import type { ResortId } from '../types/tahoe';

interface ResortPickerProps {
  value: ResortId | null;
  onChange: (next: ResortId | null) => void;
}

/** Pick a resort to get the best road to it; "All passes" compares corridors. */
export function ResortPicker({ value, onChange }: ResortPickerProps) {
  return (
    <label className="relative flex items-center">
      <span className="sr-only">Destination resort</span>
      <MountainSnow className="pointer-events-none absolute left-3 h-5 w-5 text-sky-400" />
      <select
        data-testid="resort-picker"
        value={value ?? ''}
        onChange={(e) => onChange((e.target.value || null) as ResortId | null)}
        className="h-12 w-full appearance-none rounded-lg border border-sky-500/40 bg-slate-900 pl-11 pr-3 text-[0.9375rem] font-bold text-white focus:border-sky-400 focus:outline-none"
      >
        <option value="">Where are you skiing? (compare all passes)</option>
        {CORRIDOR_CONFIGS.map((corridor) => {
          const resorts = resortsForCorridor(corridor.id);
          if (resorts.length === 0) return null;
          return (
            <optgroup key={corridor.id} label={`${corridor.badge} · ${corridor.passName}`}>
              {resorts.map((resort) => (
                <option key={resort.id} value={resort.id}>
                  {resort.name}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
    </label>
  );
}
