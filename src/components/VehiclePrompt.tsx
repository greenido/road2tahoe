import { useState } from 'react';
import { Car } from 'lucide-react';
import { VEHICLE_DRIVETRAIN_OPTIONS } from '../lib/verdict';
import type { VehicleDrivetrain, VehicleProfile } from '../types/tahoe';

interface VehiclePromptProps {
  onChoose: (vehicle: VehicleProfile) => void;
}

const CHAIN_OPTIONS = [
  { carrying: true, label: 'Yes, in the car' },
  { carrying: false, label: 'No chains' },
];

function optionClass(selected: boolean) {
  return `min-h-11 rounded-lg border px-2 py-1.5 text-[0.8125rem] font-semibold ${
    selected
      ? 'border-sky-400 bg-sky-500/20 text-sky-100'
      : 'border-slate-700 bg-slate-900 text-slate-100 hover:border-sky-400'
  }`;
}

/**
 * First visit: ask for the car instead of assuming one. Chain rules differ so
 * much by car that a wrong guess would show GO to someone who needs chains.
 * Saves once both questions are answered.
 */
export function VehiclePrompt({ onChoose }: VehiclePromptProps) {
  const [drivetrain, setDrivetrain] = useState<VehicleDrivetrain | null>(null);
  const [carrying, setCarrying] = useState<boolean | null>(null);

  const answer = (
    nextDrivetrain: VehicleDrivetrain | null,
    nextCarrying: boolean | null,
  ) => {
    setDrivetrain(nextDrivetrain);
    setCarrying(nextCarrying);
    if (nextDrivetrain !== null && nextCarrying !== null) {
      onChoose({ drivetrain: nextDrivetrain, carryingChains: nextCarrying });
    }
  };

  return (
    <section
      data-testid="vehicle-prompt"
      aria-label="What are you driving?"
      className="rounded-xl border border-sky-400/50 bg-sky-950/40 p-3 space-y-2"
    >
      <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-white">
        <Car className="h-4 w-4 text-sky-400" />
        What are you driving?
      </h2>
      <p className="text-[0.8125rem] text-slate-300">
        Chain rules depend on it. You can change it any time at the top.
      </p>
      <div role="group" aria-label="Car and tires" className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {VEHICLE_DRIVETRAIN_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={drivetrain === opt.id}
            onClick={() => answer(opt.id, carrying)}
            className={optionClass(drivetrain === opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <p className="text-[0.8125rem] font-semibold text-slate-200">
        Carrying tire chains or cables?
      </p>
      <div role="group" aria-label="Carrying chains" className="grid grid-cols-2 gap-1.5">
        {CHAIN_OPTIONS.map((opt) => (
          <button
            key={opt.label}
            type="button"
            aria-pressed={carrying === opt.carrying}
            onClick={() => answer(drivetrain, opt.carrying)}
            className={optionClass(carrying === opt.carrying)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </section>
  );
}
