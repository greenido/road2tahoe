import { Clock } from 'lucide-react';
import { isPlannedTrip } from '../lib/plan';

interface DepartureTimePickerProps {
  /** null = leaving now. */
  value: number | null;
  onChange: (next: number | null) => void;
  now?: number;
}

/** `datetime-local` value (device wall time) for an instant. */
function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Pick when you're leaving; the forecast and typical traffic for then apply. */
export function DepartureTimePicker({
  value,
  onChange,
  now = Date.now(),
}: DepartureTimePickerProps) {
  const later = value !== null;
  return (
    <div data-testid="departure-time-picker" className="space-y-1">
      <div className="flex items-center gap-1.5">
        <Clock className="h-4 w-4 shrink-0 text-sky-400" />
        <span className="text-[0.8125rem] font-semibold text-slate-300">Leaving</span>
        <button
          type="button"
          aria-pressed={!later}
          onClick={() => onChange(null)}
          className={`min-h-11 rounded-lg border px-3 text-[0.8125rem] font-bold ${
            later
              ? 'border-slate-700 bg-slate-900 text-slate-300'
              : 'border-sky-400/60 bg-sky-500/20 text-sky-100'
          }`}
        >
          Now
        </button>
        <input
          type="datetime-local"
          aria-label="Departure date and time"
          value={later ? toLocalInput(value) : ''}
          min={toLocalInput(now)}
          onChange={(e) => {
            const ms = e.target.value ? new Date(e.target.value).getTime() : NaN;
            onChange(Number.isFinite(ms) && ms > now ? ms : null);
          }}
          className={`h-11 min-w-0 flex-1 rounded-lg border bg-slate-900 px-2 text-[0.8125rem] text-slate-100 [color-scheme:dark] focus:border-sky-400 focus:outline-none ${
            later ? 'border-sky-400/60' : 'border-slate-700'
          }`}
        />
      </div>
      {later && (
        <p className="text-xs text-slate-400">
          {isPlannedTrip(value, now)
            ? 'Verdicts and times use the snow forecast and typical traffic for then. Chain levels and signs are as of now.'
            : 'Leaving within the hour, so current chain controls apply.'}
        </p>
      )}
    </div>
  );
}
