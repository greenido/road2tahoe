import type {
  ChainControlLevel,
  VerdictCode,
  VerdictTone,
} from '../types/tahoe';

export function ChainBadge({
  level,
  size = 'md',
}: {
  level: ChainControlLevel;
  size?: 'sm' | 'md';
}) {
  const styles: Record<ChainControlLevel, string> = {
    'R-0':
      'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    'R-1':
      'bg-amber-500/20 text-amber-200 border-amber-400/50',
    'R-2':
      'bg-orange-500/25 text-orange-200 border-orange-400/60',
    'R-3':
      'bg-rose-500/25 text-rose-200 border-rose-400/60',
    CLOSED:
      'bg-red-600/30 text-red-100 border-red-400/80',
    UNKNOWN:
      'bg-slate-700/40 text-slate-200 border-slate-400/70 border-dashed',
  };

  const sizeClass =
    size === 'sm'
      ? 'px-1.5 py-0.5 text-[0.625rem]'
      : 'px-2.5 py-0.5 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-bold tracking-wide whitespace-nowrap ${sizeClass} ${styles[level]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          level === 'R-0'
            ? 'bg-emerald-400'
            : level === 'UNKNOWN'
              ? 'bg-slate-300'
              : level === 'R-1'
              ? 'bg-amber-400'
              : level === 'R-2'
                ? 'bg-orange-400'
                : 'bg-red-400 animate-pulse'
        }`}
      />
      {level === 'R-0' ? 'R-0 CLEAR' : level === 'UNKNOWN' ? 'NO DATA' : level}
    </span>
  );
}

export function VerdictBadge({
  code,
  tone,
}: {
  code: VerdictCode;
  tone: VerdictTone;
}) {
  const toneStyles: Record<VerdictTone, string> = {
    ok: 'bg-emerald-500 text-slate-950 border-emerald-300',
    caution: 'bg-amber-400 text-slate-950 border-amber-200',
    warning: 'bg-orange-500 text-white border-orange-300',
    danger: 'bg-red-600 text-white border-red-300',
    unknown: 'bg-slate-200 text-slate-950 border-slate-400 border-dashed',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-extrabold tracking-wider uppercase shadow-sm whitespace-nowrap ${toneStyles[tone]}`}
    >
      {code}
    </span>
  );
}
