import { Home, Mountain } from 'lucide-react';
import type { TripDirection } from '../types/tahoe';

interface TripDirectionToggleProps {
  value: TripDirection;
  onChange: (next: TripDirection) => void;
}

const OPTIONS: { id: TripDirection; label: string; icon: typeof Home }[] = [
  { id: 'to_tahoe', label: 'To Tahoe', icon: Mountain },
  { id: 'home', label: 'Heading home', icon: Home },
];

/** Chain controls differ by direction; this picks which side of each pass counts. */
export function TripDirectionToggle({ value, onChange }: TripDirectionToggleProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Trip direction"
      className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1"
    >
      {OPTIONS.map(({ id, label, icon: Icon }) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            data-testid={`trip-direction-${id}`}
            onClick={() => onChange(id)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold transition ${
              active
                ? 'bg-sky-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
