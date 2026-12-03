import { describe, expect, it } from 'vitest';
import { evaluateVehicleVerdict } from '../src/lib/verdict';
import type {
  ChainControlLevel,
  VehicleDrivetrain,
  VerdictCode,
} from '../src/types/tahoe';

describe('Vehicle traction verdict matrix (R-0 / R-1 / R-2 / R-3 / CLOSED)', () => {
  const matrix: Array<
    [ChainControlLevel, VehicleDrivetrain, boolean, VerdictCode]
  > = [
    // R-0: All vehicles GO
    ['R-0', '2wd', false, 'GO'],
    ['R-0', '2wd', true, 'GO'],
    ['R-0', '2wd_snow', false, 'GO'],
    ['R-0', '2wd_snow', true, 'GO'],
    ['R-0', 'awd', false, 'GO'],
    ['R-0', 'awd', true, 'GO'],
    ['R-0', 'awd_snow', false, 'GO'],
    ['R-0', 'awd_snow', true, 'GO'],

    // R-1: Snow tires or AWD exempt if carrying chains; 2WD without snow tires must chain up
    ['R-1', '2wd', false, 'TURN BACK'],
    ['R-1', '2wd', true, 'INSTALL CHAINS'],
    ['R-1', '2wd_snow', false, 'CARRY CHAINS'],
    ['R-1', '2wd_snow', true, 'GO'],
    ['R-1', 'awd', false, 'CARRY CHAINS'],
    ['R-1', 'awd', true, 'GO'],
    ['R-1', 'awd_snow', false, 'CARRY CHAINS'],
    ['R-1', 'awd_snow', true, 'GO'],

    // R-2: Only AWD/4WD + M+S snow tires + carrying chains is exempt from installing
    ['R-2', '2wd', false, 'TURN BACK'],
    ['R-2', '2wd', true, 'INSTALL CHAINS'],
    ['R-2', '2wd_snow', false, 'TURN BACK'],
    ['R-2', '2wd_snow', true, 'INSTALL CHAINS'],
    ['R-2', 'awd', false, 'TURN BACK'],
    ['R-2', 'awd', true, 'INSTALL CHAINS'],
    ['R-2', 'awd_snow', false, 'CARRY CHAINS'],
    ['R-2', 'awd_snow', true, 'GO'],

    // R-3: Mandatory chains on ALL vehicles without exception
    ['R-3', '2wd', false, 'TURN BACK'],
    ['R-3', '2wd', true, 'INSTALL CHAINS'],
    ['R-3', '2wd_snow', false, 'TURN BACK'],
    ['R-3', '2wd_snow', true, 'INSTALL CHAINS'],
    ['R-3', 'awd', false, 'TURN BACK'],
    ['R-3', 'awd', true, 'INSTALL CHAINS'],
    ['R-3', 'awd_snow', false, 'TURN BACK'],
    ['R-3', 'awd_snow', true, 'INSTALL CHAINS'],

    // CLOSED: Impassable for every vehicle
    ['CLOSED', '2wd', false, 'ROAD CLOSED'],
    ['CLOSED', '2wd', true, 'ROAD CLOSED'],
    ['CLOSED', '2wd_snow', false, 'ROAD CLOSED'],
    ['CLOSED', '2wd_snow', true, 'ROAD CLOSED'],
    ['CLOSED', 'awd', false, 'ROAD CLOSED'],
    ['CLOSED', 'awd', true, 'ROAD CLOSED'],
    ['CLOSED', 'awd_snow', false, 'ROAD CLOSED'],
    ['CLOSED', 'awd_snow', true, 'ROAD CLOSED'],
  ];

  it.each(matrix)(
    'returns %s + %s (carryingChains=%s) => %s',
    (chainLevel, drivetrain, carryingChains, expectedCode) => {
      const result = evaluateVehicleVerdict(chainLevel, {
        drivetrain,
        carryingChains,
      });
      expect(result.code).toBe(expectedCode);
    },
  );
});
