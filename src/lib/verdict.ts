import type {
  ChainControlLevel,
  VehicleDrivetrain,
  VehicleProfile,
  VehicleVerdict,
} from '../types/tahoe';

export const VEHICLE_DRIVETRAIN_OPTIONS: {
  id: VehicleDrivetrain;
  label: string;
  shortLabel: string;
}[] = [
  { id: '2wd', label: '2WD (All-Season / Summer)', shortLabel: '2WD' },
  { id: '2wd_snow', label: '2WD + M+S Snow Tires', shortLabel: '2WD + Snow' },
  { id: 'awd', label: 'AWD / 4WD (Standard Tires)', shortLabel: 'AWD/4WD' },
  {
    id: 'awd_snow',
    label: 'AWD / 4WD + M+S Snow Tires',
    shortLabel: 'AWD + M+S',
  },
];

/** `vehicle` is null until the driver has told us what they drive. */
export function evaluateVehicleVerdict(
  chainLevel: ChainControlLevel,
  vehicle: VehicleProfile | null,
): VehicleVerdict {
  if (chainLevel === 'UNKNOWN') {
    return {
      code: 'NO DATA',
      tone: 'unknown',
      headline: 'Chain status unavailable — do not assume clear',
      detail:
        'We could not load current Caltrans chain controls for this route. Check roads.dot.ca.gov or call 1-800-427-7623 before you drive.',
      maxSpeedMph: null,
    };
  }

  if (chainLevel === 'CLOSED') {
    return {
      code: 'ROAD CLOSED',
      tone: 'danger',
      headline: 'Highway closed — impassable',
      detail:
        'Caltrans has closed this pass due to severe snow, spinouts, or avalanche control. Do not bypass highway gates.',
      maxSpeedMph: null,
    };
  }

  // Clear, closed and unknown roads read the same for every car.
  if (chainLevel === 'R-0') {
    return {
      code: 'GO',
      tone: 'ok',
      headline: 'Clear — no chain controls in effect',
      detail: vehicle?.carryingChains
        ? 'No active chain restrictions. Chains on board if Sierra weather shifts.'
        : 'Open pavement reported. Carrying chains is still recommended Nov–May in the Sierra.',
      maxSpeedMph: null,
    };
  }

  // Never guess the car: the wrong guess turns "install chains" into "go".
  if (!vehicle) {
    return {
      code: 'PICK CAR',
      tone: 'caution',
      headline: `${chainLevel} chain controls in effect`,
      detail:
        'What you need depends on your car, tires and chains. Pick them to see if you can get through.',
      maxSpeedMph: chainLevel === 'R-3' ? 25 : 30,
    };
  }

  const { drivetrain, carryingChains } = vehicle;

  if (chainLevel === 'R-1') {
    const hasSnowTiresOrAwd =
      drivetrain === '2wd_snow' ||
      drivetrain === 'awd' ||
      drivetrain === 'awd_snow';

    if (hasSnowTiresOrAwd && carryingChains) {
      return {
        code: 'GO',
        tone: 'ok',
        headline: 'R-1 exempt — proceed through checkpoint',
        detail:
          'Snow-tread tires (M+S) or AWD/4WD are exempt from installing chains in R-1 when chains are carried on board.',
        maxSpeedMph: 30,
      };
    }

    if (hasSnowTiresOrAwd && !carryingChains) {
      return {
        code: 'CARRY CHAINS',
        tone: 'caution',
        headline: 'Must carry chains to enter R-1 zone',
        detail:
          'Your tires/drivetrain skip installation in R-1, but Caltrans legally requires every vehicle to carry chains (CVC § 27459).',
        maxSpeedMph: 30,
      };
    }

    if (carryingChains) {
      return {
        code: 'INSTALL CHAINS',
        tone: 'warning',
        headline: 'Chain up required at R-1 checkpoint',
        detail:
          '2WD vehicles without M+S snow tires must install chains or cables on the drive axle in R-1 (25–30 mph max).',
        maxSpeedMph: 30,
      };
    }

    return {
      code: 'TURN BACK',
      tone: 'danger',
      headline: 'Cannot pass checkpoint without chains',
      detail:
        '2WD without snow tires requires installed chains in R-1, and you have no chains on board. Stop in foothills to buy chains.',
      maxSpeedMph: null,
    };
  }

  if (chainLevel === 'R-2') {
    if (drivetrain === 'awd_snow' && carryingChains) {
      return {
        code: 'GO',
        tone: 'ok',
        headline: 'R-2 exempt — AWD/4WD + M+S + chains carried',
        detail:
          '4WD/AWD with M+S snow tires on all 4 wheels and chains in the trunk are waived through R-2 checkpoints.',
        maxSpeedMph: 30,
      };
    }

    if (drivetrain === 'awd_snow' && !carryingChains) {
      return {
        code: 'CARRY CHAINS',
        tone: 'caution',
        headline: 'Carry chains required at R-2 screening',
        detail:
          'AWD/4WD + M+S skips chaining up in R-2, but Caltrans checkpoints turn back AWD vehicles not carrying backup chains.',
        maxSpeedMph: 30,
      };
    }

    if (carryingChains) {
      return {
        code: 'INSTALL CHAINS',
        tone: 'warning',
        headline: 'Install chains at R-2 chain-up area',
        detail:
          drivetrain === 'awd'
            ? 'AWD/4WD without M+S snow tires must install chains in R-2. Max speed 25–30 mph.'
            : 'All 2WD vehicles must install chains on drive wheels in R-2, even with snow tires. Max speed 25–30 mph.',
        maxSpeedMph: 30,
      };
    }

    return {
      code: 'TURN BACK',
      tone: 'danger',
      headline: 'Turn back or buy chains before snow line',
      detail:
        drivetrain === 'awd'
          ? 'R-2 requires M+S snow tires on AWD/4WD plus carried chains, or chains installed. Pick up chains before checkpoint.'
          : 'R-2 requires chains installed on all 2WD vehicles. You will be turned around at the checkpoint without chains.',
      maxSpeedMph: null,
    };
  }

  // R-3: Chains required on ALL vehicles without exception
  if (carryingChains) {
    return {
      code: 'INSTALL CHAINS',
      tone: 'warning',
      headline: 'Mandatory chains on ALL vehicles (R-3)',
      detail:
        'R-3 eliminates all AWD/4WD and snow-tire exemptions. Every vehicle must install chains; highway closure is often imminent.',
      maxSpeedMph: 25,
    };
  }

  return {
    code: 'TURN BACK',
    tone: 'danger',
    headline: 'Turn back — R-3 allows zero exemptions',
    detail:
      'Every vehicle must install chains in R-3 regardless of AWD or snow tires, and you are not carrying chains.',
    maxSpeedMph: null,
  };
}

/**
 * Replaces a green verdict while the closure list is still loading: chain
 * levels arrive first, and GO must not turn into ROAD CLOSED seconds later.
 */
export const CHECKING_CLOSURES_VERDICT: VehicleVerdict = {
  code: 'CHECKING',
  tone: 'unknown',
  headline: 'Checking for road closures…',
  detail: 'Chain levels are in. The Caltrans closure list is still loading.',
  maxSpeedMph: null,
};

/**
 * Replaces a verdict built from old data. The last known level is kept in the
 * headline so the driver still has context, but nothing reads as a green light.
 */
export function staleVerdict(
  lastKnownLevel: ChainControlLevel,
  ageMinutes: number,
): VehicleVerdict {
  const age =
    ageMinutes < 120
      ? `${Math.floor(ageMinutes)} min`
      : `${Math.floor(ageMinutes / 60)} hr`;
  const lastKnown =
    lastKnownLevel === 'UNKNOWN'
      ? 'unknown'
      : lastKnownLevel === 'R-0'
        ? 'clear (R-0)'
        : lastKnownLevel;
  return {
    code: 'NO DATA',
    tone: 'unknown',
    headline: `Data is ${age} old — last known ${lastKnown}`,
    detail:
      'Sierra conditions change fast. Refresh, and confirm on roads.dot.ca.gov or 1-800-427-7623 before you drive.',
    maxSpeedMph: null,
  };
}
