import { PASS_ELEVATION_BENCHMARKS } from '../data/corridors';
import type {
  ForecastPeriodSummary,
  PassMetadata,
  SierraAlert,
  SummitWeather,
} from '../types/tahoe';

export const NWS_CA_ALERTS_URL =
  'https://api.weather.gov/alerts/active?area=CA';

const SIERRA_AREA_PATTERN =
  /el dorado|placer|nevada|alpine|amador|calaveras|tuolumne|mono|sierra|tahoe|truckee|donner|lassen/i;

const WINTER_HAZARD_EVENT_PATTERN =
  /winter|snow|blizzard|wind|freeze|frost|ice|avalanche|flood|storm|cold|squall|fog/i;

const resolvedForecastUrlCache = new Map<string, string>();

export function normalizeNwsForecast(
  passId: string,
  rawJson: Record<string, any>,
): SummitWeather {
  const periods = Array.isArray(rawJson?.properties?.periods)
    ? rawJson.properties.periods
    : [];

  if (periods.length === 0) {
    return {
      passId,
      tempF: null,
      windSpeed: 'Calm',
      windDirection: '',
      shortForecast: 'Forecast unavailable',
      detailedForecast: 'NOAA NWS summit forecast periods were empty.',
      precipChance: null,
      periods: [],
      source: 'unavailable',
    };
  }

  const normalizedPeriods: ForecastPeriodSummary[] = periods
    .slice(0, 4)
    .map((p: Record<string, any>) => {
      const rawTemp = Number(p.temperature);
      const unit = String(p.temperatureUnit ?? 'F').toUpperCase();
      const tempF = Number.isFinite(rawTemp)
        ? unit === 'C'
          ? Math.round((rawTemp * 9) / 5 + 32)
          : Math.round(rawTemp)
        : 32;

      const rawPop = p.probabilityOfPrecipitation?.value;
      const precipChance =
        typeof rawPop === 'number' && Number.isFinite(rawPop)
          ? Math.round(rawPop)
          : null;

      return {
        name: String(p.name ?? 'Current'),
        temperatureF: tempF,
        windSpeed: String(p.windSpeed ?? 'Calm').trim(),
        windDirection: String(p.windDirection ?? '').trim(),
        shortForecast: String(p.shortForecast ?? 'Clear').trim(),
        precipChance,
        isDaytime: Boolean(p.isDaytime ?? true),
      };
    });

  const current = normalizedPeriods[0];

  return {
    passId,
    tempF: current.temperatureF,
    windSpeed: current.windSpeed,
    windDirection: current.windDirection,
    shortForecast: current.shortForecast,
    detailedForecast: String(periods[0]?.detailedForecast ?? current.shortForecast).trim(),
    precipChance: current.precipChance,
    periods: normalizedPeriods,
    source: 'live',
  };
}

export function normalizeNwsAlerts(
  rawJson: Record<string, any>,
): SierraAlert[] {
  const features = Array.isArray(rawJson?.features) ? rawJson.features : [];
  const alerts: SierraAlert[] = [];

  for (const feature of features) {
    const props = feature?.properties;
    if (!props) continue;

    const areaDesc = String(props.areaDesc ?? '');
    const event = String(props.event ?? '');
    const headline = String(props.headline ?? event);

    if (
      !SIERRA_AREA_PATTERN.test(areaDesc) &&
      !SIERRA_AREA_PATTERN.test(headline)
    ) {
      continue;
    }

    if (!WINTER_HAZARD_EVENT_PATTERN.test(event)) {
      continue;
    }

    alerts.push({
      id: String(props.id ?? feature.id ?? `${event}-${areaDesc}`),
      event,
      severity: String(props.severity ?? 'Moderate'),
      headline,
      areaDesc,
      onset: props.onset ? String(props.onset) : null,
      ends: props.ends ? String(props.ends) : null,
      expires: props.expires ? String(props.expires) : null,
      instruction: String(props.instruction ?? '').trim(),
    });
  }

  return alerts;
}

async function fetchPassForecast(
  pass: PassMetadata,
  signal?: AbortSignal,
): Promise<SummitWeather> {
  const headers = { Accept: 'application/geo+json' };
  let forecastUrl = resolvedForecastUrlCache.get(pass.id);

  if (!forecastUrl) {
    try {
      const pointsUrl = `https://api.weather.gov/points/${pass.coords.lat},${pass.coords.lon}`;
      const pointsRes = await fetch(pointsUrl, { headers, signal });
      if (pointsRes.ok) {
        const pointsJson = (await pointsRes.json()) as Record<string, any>;
        if (typeof pointsJson?.properties?.forecast === 'string') {
          const resolvedUrl: string = pointsJson.properties.forecast;
          forecastUrl = resolvedUrl;
          resolvedForecastUrlCache.set(pass.id, resolvedUrl);
        }
      }
    } catch {
      // Fall back cleanly to the verified NWS gridpoint URL for this summit
    }
  }

  const targetUrl = forecastUrl ?? pass.nwsGridForecastUrl;
  const forecastRes = await fetch(targetUrl, { headers, signal });
  if (!forecastRes.ok) {
    throw new Error(`NWS forecast HTTP ${forecastRes.status} for ${pass.name}`);
  }
  const forecastJson = (await forecastRes.json()) as Record<string, any>;
  return normalizeNwsForecast(pass.id, forecastJson);
}

export interface LiveNwsSnapshot {
  weatherByPassId: Record<string, SummitWeather>;
  alerts: SierraAlert[];
  weatherErrors: string[];
}

export async function fetchAllNwsData(
  signal?: AbortSignal,
): Promise<LiveNwsSnapshot> {
  const weatherByPassId: Record<string, SummitWeather> = {};
  const weatherErrors: string[] = [];

  const passPromises = PASS_ELEVATION_BENCHMARKS.map(async (pass) => ({
    passId: pass.id,
    weather: await fetchPassForecast(pass, signal),
  }));

  const alertsPromise = fetch(NWS_CA_ALERTS_URL, {
    headers: { Accept: 'application/geo+json' },
    signal,
  }).then(async (res) => {
    if (!res.ok) throw new Error(`NWS alerts HTTP ${res.status}`);
    return normalizeNwsAlerts((await res.json()) as Record<string, any>);
  });

  const [passResults, alertsResult] = await Promise.all([
    Promise.allSettled(passPromises),
    Promise.allSettled([alertsPromise]),
  ]);

  for (let i = 0; i < passResults.length; i += 1) {
    const res = passResults[i];
    const pass = PASS_ELEVATION_BENCHMARKS[i];
    if (res.status === 'fulfilled') {
      weatherByPassId[pass.id] = res.value.weather;
    } else {
      weatherErrors.push(`${pass.name}: ${res.reason?.message ?? 'failed'}`);
      weatherByPassId[pass.id] = {
        passId: pass.id,
        tempF: null,
        windSpeed: '--',
        windDirection: '',
        shortForecast: 'Weather unavailable',
        detailedForecast: 'Unable to reach api.weather.gov for this summit.',
        precipChance: null,
        periods: [],
        source: 'unavailable',
      };
    }
  }

  const alerts =
    alertsResult[0].status === 'fulfilled' ? alertsResult[0].value : [];
  if (alertsResult[0].status === 'rejected') {
    weatherErrors.push(
      `NWS Alerts: ${alertsResult[0].reason?.message ?? 'failed'}`,
    );
  }

  return {
    weatherByPassId,
    alerts,
    weatherErrors,
  };
}
