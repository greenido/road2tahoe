import { useRef, type KeyboardEvent } from 'react';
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
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);

  // ARIA radio group: arrows move and select; only the checked option is in the Tab order.
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (index + step + OPTIONS.length) % OPTIONS.length;
    onChange(OPTIONS[next].id);
    buttonsRef.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Trip direction"
      className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1"
    >
      {OPTIONS.map(({ id, label, icon: Icon }, index) => {
        const active = value === id;
        return (
          <button
            key={id}
            ref={(el) => {
              buttonsRef.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onKeyDown={(event) => handleKeyDown(event, index)}
            data-testid={`trip-direction-${id}`}
            onClick={() => onChange(id)}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-bold transition ${
              active
                ? 'bg-sky-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
