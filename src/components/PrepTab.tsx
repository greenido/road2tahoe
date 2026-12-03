import {
  CheckCircle2,
  Circle,
  CloudLightning,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { WINTER_GEAR_CHECKLIST } from '../data/corridors';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { isStringArray } from '../lib/prefs';
import { SIMULATOR_SCENARIOS } from '../lib/simulator';
import type { SimulatorMode } from '../types/tahoe';

interface PrepTabProps {
  simulatorMode: SimulatorMode;
  onChangeSimulatorMode: (mode: SimulatorMode) => void;
}

const LEGAL_CHAIN_RULES = [
  {
    level: 'R-1',
    badgeClass: 'border-amber-400/60 bg-amber-500/20 text-amber-200',
    title: 'Light / Moderate Snow Onset',
    exempt:
      'Passenger vehicles with M+S snow-tread tires (≥ 6/32" tread) OR AWD/4WD vehicles with standard tires.',
    mandatory:
      '2WD vehicles without snow tires MUST install chains on the drive axle. Every vehicle MUST carry chains on board.',
    speedLimit: '30 mph max in chain control zone',
  },
  {
    level: 'R-2',
    badgeClass: 'border-orange-400/60 bg-orange-500/25 text-orange-200',
    title: 'Standard Major Sierra Storm Control',
    exempt:
      '4WD / AWD vehicles equipped with snow-tread tires (M+S or 3PMSF) on ALL FOUR wheels, carrying chains for inspection.',
    mandatory:
      'ALL 2WD vehicles (even with snow tires) and AWD vehicles on summer/non-M+S tires MUST install chains.',
    speedLimit: '25–30 mph max',
  },
  {
    level: 'R-3',
    badgeClass: 'border-rose-400/70 bg-rose-500/25 text-rose-200',
    title: 'Severe Blizzard — Zero Exemptions',
    exempt: 'NONE. No 4WD, AWD, or snow-tire exemptions allowed.',
    mandatory:
      'ALL vehicles without exception must install physical chains. R-3 on I-80 or US-50 usually precedes a full highway closure.',
    speedLimit: '25 mph max',
  },
];

export function PrepTab({
  simulatorMode,
  onChangeSimulatorMode,
}: PrepTabProps) {
  const [checkedGearIds, setCheckedGearIds] = useLocalStorage<string[]>(
    'r2t_winter_gear_v1',
    [],
    isStringArray,
  );

  const toggleItem = (id: string) => {
    setCheckedGearIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const resetChecklist = () => {
    setCheckedGearIds([]);
  };

  const totalCount = WINTER_GEAR_CHECKLIST.length;
  const completedCount = WINTER_GEAR_CHECKLIST.filter((item) =>
    checkedGearIds.includes(item.id),
  ).length;
  const progressPct = Math.round((completedCount / totalCount) * 100);

  return (
    <section
      aria-label="Storm Simulator, Chain Laws, and Winter Gear Prep"
      className="space-y-4"
    >
      {/* 1. Storm Simulator Control Card */}
      <div
        data-testid="storm-simulator-panel"
        className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
              <CloudLightning className="h-4 w-4 text-amber-400" />
              Storm Simulator (Test Vehicle Verdicts Anytime)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              On clear bluebird days, live Caltrans controls are R-0. Switch scenarios
              below to preview how your drivetrain, tires, and chains fare in R-1, R-2,
              R-3, and avalanche closures.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {SIMULATOR_SCENARIOS.map((scenario) => {
            const active = simulatorMode === scenario.id;
            const isLiveCard = scenario.id === 'live';
            return (
              <button
                key={scenario.id}
                type="button"
                data-testid={`sim-option-${scenario.id}`}
                onClick={() => onChangeSimulatorMode(scenario.id)}
                className={`rounded-xl border p-3 text-left transition ${
                  active
                    ? isLiveCard
                      ? 'border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400/50'
                      : 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50'
                    : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white">
                    {scenario.label}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[0.625rem] font-black uppercase ${
                      isLiveCard
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {scenario.shortBadge}
                  </span>
                </div>
                <p className="mt-1.5 text-[0.6875rem] text-slate-400 leading-snug">
                  {scenario.summary}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Caltrans R-1 / R-2 / R-3 Legal Chain Control Guide */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 space-y-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
            <ShieldCheck className="h-4 w-4 text-sky-400" />
            California Chain Control Law (CVC &sect; 27459)
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Entering a signed chain control area, every driver — including AWD/4WD on
            3PMSF snow tires — must legally carry chains or approved traction devices.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {LEGAL_CHAIN_RULES.map((rule) => (
            <div
              key={rule.level}
              className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${rule.badgeClass}`}
                >
                  {rule.level}
                </span>
                <span className="text-[0.6875rem] font-semibold text-slate-400">
                  {rule.speedLimit}
                </span>
              </div>
              <h3 className="text-xs font-bold text-white">{rule.title}</h3>
              <p className="text-[0.6875rem] text-slate-300 leading-snug">
                <strong className="text-emerald-300">Exempt from installing:</strong>{' '}
                {rule.exempt}
              </p>
              <p className="text-[0.6875rem] text-slate-400 leading-snug">
                <strong className="text-amber-300">Required:</strong>{' '}
                {rule.mandatory}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Persistent Winter Gear Checklist */}
      <div
        data-testid="winter-gear-checklist"
        className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-white">
              Sierra Winter Trunk Checklist ({completedCount}/{totalCount})
            </h2>
            <p className="text-xs text-slate-400">
              Saved automatically on this device so you can pack before leaving the
              driveway.
            </p>
          </div>
          <button
            type="button"
            onClick={resetChecklist}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:text-white transition"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-sky-300">{progressPct}% Ready for Snow</span>
            <span className="text-slate-400">
              {completedCount === totalCount
                ? 'All winter gear packed!'
                : `${totalCount - completedCount} remaining`}
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800"
          >
            <div
              style={{ width: `${progressPct}%` }}
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-300"
            />
          </div>
        </div>

        {/* Checklist Items */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {WINTER_GEAR_CHECKLIST.map((item) => {
            const checked = checkedGearIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => toggleItem(item.id)}
                className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition ${
                  checked
                    ? 'border-emerald-500/40 bg-emerald-950/25 text-slate-200'
                    : 'border-slate-800 bg-slate-950/70 text-slate-200 hover:border-slate-700'
                }`}
              >
                {checked ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                )}
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-xs font-medium leading-snug ${
                      checked ? 'line-through text-slate-400' : 'text-slate-100'
                    }`}
                  >
                    {item.label}
                  </p>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[0.625rem] font-semibold text-slate-400">
                      {item.category}
                    </span>
                    {item.essential && (
                      <span className="text-[0.625rem] font-semibold text-sky-400">
                        Essential
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
