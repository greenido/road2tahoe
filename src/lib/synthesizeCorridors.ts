import { CORRIDOR_CONFIGS } from '../data/corridors';
import { maxChainLevel, pickSummitCamera } from './caltrans';
import { buildNavigationUrls, computeTravelEstimate } from './routing';
import { getSimulatedWorldState } from './simulator';
import { evaluateVehicleVerdict } from './verdict';
import type {
  ChainControlLevel,
  Coordinates,
  CorridorId,
  CorridorStatus,
  NormalizedCamera,
  NormalizedChainCheckpoint,
  NormalizedCmsSign,
  NormalizedLaneClosure,
  OriginId,
  SierraAlert,
  SimulatorMode,
  SubConnectorStatus,
  SummitWeather,
  VehicleProfile,
} from '../types/tahoe';

const CORRIDOR_TO_PASS_ID: Record<CorridorId, string> = {
  i80: 'donner',
  us50: 'echo',
  sr88: 'carson',
  sr89: 'emerald_bay',
};

function makeFallbackWeather(passId: string): SummitWeather {
  return {
    passId,
    tempF: null,
    windSpeed: '--',
    windDirection: '',
    shortForecast: 'Loading summit forecast...',
    detailedForecast: '',
    precipChance: null,
    periods: [],
    source: 'unavailable',
  };
}

export interface SynthesizeInput {
  simulatorMode: SimulatorMode;
  originId: OriginId;
  gpsCoords: Coordinates | null;
  vehicle: VehicleProfile;
  chainCheckpoints: NormalizedChainCheckpoint[];
  cameras: NormalizedCamera[];
  cmsSigns: NormalizedCmsSign[];
  closures: NormalizedLaneClosure[];
  weatherByPassId: Record<string, SummitWeather>;
  alerts: SierraAlert[];
}

export interface SynthesizedDashboard {
  corridors: CorridorStatus[];
  alerts: SierraAlert[];
  passLevelsByPassId: Record<string, ChainControlLevel>;
  passWeatherByPassId: Record<string, SummitWeather>;
}

export function synthesizeDashboard(
  input: SynthesizeInput,
): SynthesizedDashboard {
  const sim =
    input.simulatorMode === 'live'
      ? null
      : getSimulatedWorldState(input.simulatorMode);

  const effectiveWeatherByPassId: Record<string, SummitWeather> = sim
    ? sim.weatherByPassId
    : input.weatherByPassId;

  const effectiveAlerts = sim ? sim.alerts : input.alerts;

  // Compute SR-267 & SR-89 North sub-connector chain levels for I-80 card
  const sr267Checkpoints = input.chainCheckpoints.filter(
    (cp) => cp.subConnectorId === 'sr267',
  );
  const sr89NorthCheckpoints = input.chainCheckpoints.filter(
    (cp) => cp.subConnectorId === 'sr89_north',
  );

  const liveSr267FullClosed = input.closures.some(
    (c) => c.route === 'SR-267' && c.isFullMainlineClosure,
  );
  const liveSr89NorthFullClosed = input.closures.some(
    (c) => c.route === 'SR-89' && c.corridorId === 'i80' && c.isFullMainlineClosure,
  );

  const sr267Level: ChainControlLevel = sim
    ? sim.subConnectorLevels.sr267
    : liveSr267FullClosed
      ? 'CLOSED'
      : maxChainLevel(sr267Checkpoints.map((c) => c.level));

  const sr89NorthLevel: ChainControlLevel = sim
    ? sim.subConnectorLevels.sr89_north
    : liveSr89NorthFullClosed
      ? 'CLOSED'
      : maxChainLevel(sr89NorthCheckpoints.map((c) => c.level));

  const passLevelsByPassId: Record<string, ChainControlLevel> = {
    brockway: sr267Level,
  };

  const corridors: CorridorStatus[] = CORRIDOR_CONFIGS.map((config) => {
    const mainlineCheckpoints = input.chainCheckpoints.filter(
      (cp) => cp.corridorId === config.id && !cp.subConnectorId,
    );
    const activeCheckpoints = mainlineCheckpoints.filter(
      (cp) => cp.level !== 'R-0',
    );
    const corridorClosures = input.closures.filter(
      (cl) => cl.corridorId === config.id,
    );
    const hasMainlineFullClosure = corridorClosures.some(
      (cl) => cl.isFullMainlineClosure,
    );

    const chainLevel: ChainControlLevel = sim
      ? sim.corridorLevels[config.id]
      : hasMainlineFullClosure
        ? 'CLOSED'
        : maxChainLevel(mainlineCheckpoints.map((cp) => cp.level));

    const passId = CORRIDOR_TO_PASS_ID[config.id];
    passLevelsByPassId[passId] = chainLevel;

    let statusSummary: string;
    if (sim) {
      statusSummary = sim.corridorSummaries[config.id];
    } else if (chainLevel === 'CLOSED') {
      const closedSegment = corridorClosures.find((c) => c.isFullMainlineClosure);
      statusSummary = closedSegment
        ? `Mainline closed from ${closedSegment.beginLocation} to ${closedSegment.endLocation}`
        : activeCheckpoints[0]?.description ?? 'Highway closed by Caltrans';
    } else if (activeCheckpoints.length > 0) {
      const names = [
        ...new Set(activeCheckpoints.slice(0, 3).map((c) => c.locationName)),
      ].join(', ');
      statusSummary = `${chainLevel} active at ${names} (${activeCheckpoints.length} checkpoint${activeCheckpoints.length === 1 ? '' : 's'})`;
    } else {
      statusSummary = `Open pavement — no Caltrans chain controls (${mainlineCheckpoints.length} checkpoints clear)`;
    }

    const verdict = evaluateVehicleVerdict(chainLevel, input.vehicle);
    const travel = computeTravelEstimate(
      config,
      input.originId,
      input.gpsCoords,
      chainLevel,
      corridorClosures,
    );
    const weather =
      effectiveWeatherByPassId[passId] ?? makeFallbackWeather(passId);

    const corridorCms = sim
      ? [
          ...sim.cmsSigns.filter((s) => s.corridorId === config.id),
          ...input.cmsSigns.filter((s) => s.corridorId === config.id).slice(0, 1),
        ]
      : input.cmsSigns.filter((s) => s.corridorId === config.id);

    const corridorCameras = input.cameras.filter(
      (cam) =>
        cam.corridorId === config.id ||
        (config.id === 'sr89' && /hwy 50 at hwy 89/i.test(cam.name)),
    );
    const summitCamera = pickSummitCamera(config.id, input.cameras);
    const { googleMapsUrl, appleMapsUrl } = buildNavigationUrls(
      config,
      input.originId,
      input.gpsCoords,
    );

    const subConnectors: SubConnectorStatus[] =
      config.id === 'i80'
        ? [
            {
              id: 'sr267',
              badge: 'SR-267',
              name: 'Brockway Summit',
              elevationFt: 7199,
              resorts: 'Northstar / Kings Beach',
              chainLevel: sr267Level,
              summary:
                sr267Level === 'R-0'
                  ? 'Clear Truckee → Northstar → Kings Beach'
                  : `${sr267Level} over Brockway Summit`,
              weather: effectiveWeatherByPassId.brockway,
            },
            {
              id: 'sr89_north',
              badge: 'SR-89 N',
              name: 'Truckee → Tahoe City',
              elevationFt: 6246,
              resorts: 'Palisades Tahoe / Alpine Meadows',
              chainLevel: sr89NorthLevel,
              summary:
                sr89NorthLevel === 'R-0'
                  ? 'Clear Truckee → Olympic Valley → Tahoe City'
                  : `${sr89NorthLevel} along Truckee River Canyon`,
            },
          ]
        : [];

    return {
      config,
      chainLevel,
      statusSummary,
      activeCheckpoints,
      verdict,
      travel,
      weather,
      cmsSigns: corridorCms,
      closures: corridorClosures,
      cameras: corridorCameras,
      summitCamera,
      subConnectors,
      googleMapsUrl,
      appleMapsUrl,
    };
  });

  return {
    corridors,
    alerts: effectiveAlerts,
    passLevelsByPassId,
    passWeatherByPassId: effectiveWeatherByPassId,
  };
}
