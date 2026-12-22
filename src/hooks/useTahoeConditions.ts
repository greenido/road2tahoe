import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CALTRANS_ENDPOINTS,
  CALTRANS_FEED_LABELS,
  fetchAllCaltransFeeds,
  type CaltransFeedKey,
} from '../lib/caltrans';
import { fetchAllNwsData } from '../lib/nws';
import {
  fetchPassOutlooks,
  OUTLOOK_REFRESH_MS,
  type PassOutlook,
} from '../lib/outlook';
import { isPlannedTrip } from '../lib/plan';
import { loadSnapshot, saveSnapshot } from '../lib/snapshot';
import {
  STALE_AFTER_MINUTES,
  synthesizeDashboard,
} from '../lib/synthesizeCorridors';
import type {
  Coordinates,
  FeedHealth,
  NormalizedCamera,
  NormalizedChainCheckpoint,
  NormalizedCmsSign,
  NormalizedLaneClosure,
  OriginId,
  SierraAlert,
  SimulatorMode,
  SummitWeather,
  TripDirection,
  VehicleProfile,
} from '../types/tahoe';

const CAMERA_AUTO_REFRESH_SECONDS = 60;
const FEED_AUTO_REFRESH_MS = 5 * 60 * 1000;
/** Coming back to the app after this long triggers an immediate refresh. */
const RESUME_REFRESH_AFTER_MS = 2 * 60 * 1000;
const AGE_TICK_MS = 30 * 1000;
const ALL_CALTRANS_FEEDS = Object.keys(CALTRANS_ENDPOINTS) as CaltransFeedKey[];

export interface UseTahoeConditionsArgs {
  originId: OriginId;
  gpsCoords: Coordinates | null;
  vehicle: VehicleProfile | null;
  simulatorMode: SimulatorMode;
  tripDirection?: TripDirection;
  /** Planned departure (ms); null or omitted = now. */
  departAt?: number | null;
}

export function useTahoeConditions({
  originId,
  gpsCoords,
  vehicle,
  simulatorMode,
  tripDirection = 'to_tahoe',
  departAt = null,
}: UseTahoeConditionsArgs) {
  // Last good sync from a previous visit: instant first paint, and something to
  // show when the first fetch fails in a dead zone.
  const [snapshot] = useState(() => loadSnapshot());

  const [chainCheckpoints, setChainCheckpoints] = useState<
    NormalizedChainCheckpoint[]
  >(() => snapshot?.chainCheckpoints ?? []);
  const [cameras, setCameras] = useState<NormalizedCamera[]>(
    () => snapshot?.cameras ?? [],
  );
  const [cmsSigns, setCmsSigns] = useState<NormalizedCmsSign[]>(
    () => snapshot?.cmsSigns ?? [],
  );
  const [closures, setClosures] = useState<NormalizedLaneClosure[]>(
    () => snapshot?.closures ?? [],
  );
  const [weatherByPassId, setWeatherByPassId] = useState<
    Record<string, SummitWeather>
  >(() => snapshot?.weatherByPassId ?? {});
  const [liveAlerts, setLiveAlerts] = useState<SierraAlert[]>(
    () => snapshot?.alerts ?? [],
  );
  const [outlookByPassId, setOutlookByPassId] = useState<
    Record<string, PassOutlook>
  >(() => snapshot?.outlookByPassId ?? {});

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(() =>
    snapshot ? new Date(snapshot.savedAt) : null,
  );
  const [feedWarnings, setFeedWarnings] = useState<string[]>([]);
  const [failedFeeds, setFailedFeeds] = useState<CaltransFeedKey[]>(
    () => snapshot?.failedFeeds ?? [],
  );
  const [failedFeedLabels, setFailedFeedLabels] = useState<string[]>(() =>
    (snapshot?.failedFeeds ?? []).map((key) => CALTRANS_FEED_LABELS[key]),
  );
  const [chainRecordedAt, setChainRecordedAt] = useState<Date | null>(() =>
    snapshot?.chainRecordedAt ? new Date(snapshot.chainRecordedAt) : null,
  );
  const [lastAttemptFailed, setLastAttemptFailed] = useState<boolean>(false);
  const [now, setNow] = useState<number>(() => Date.now());

  const [cameraRefreshBucket, setCameraRefreshBucket] = useState<number>(() =>
    Math.floor(Date.now() / 60000),
  );
  const [secondsUntilCamRefresh, setSecondsUntilCamRefresh] = useState<number>(
    CAMERA_AUTO_REFRESH_SECONDS,
  );

  const abortRef = useRef<AbortController | null>(null);
  const lastSyncedRef = useRef<Date | null>(lastSyncedAt);
  const weatherRef = useRef(weatherByPassId);
  weatherRef.current = weatherByPassId;
  const outlookRef = useRef(outlookByPassId);
  outlookRef.current = outlookByPassId;
  /** Last successful snow-outlook pull (ms); it is ~1 MB, so only every 30 min. */
  const outlookFetchedAtRef = useRef<number>(0);

  const refreshAll = useCallback(async (manual = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (manual) {
      setIsRefreshing(true);
    }

    try {
      const outlookDue =
        Date.now() - outlookFetchedAtRef.current > OUTLOOK_REFRESH_MS;
      const [caltrans, nws, outlook] = await Promise.all([
        fetchAllCaltransFeeds(controller.signal),
        fetchAllNwsData(controller.signal),
        outlookDue
          ? fetchPassOutlooks(controller.signal).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (controller.signal.aborted) return;
      setNow(Date.now());
      setFeedWarnings([...caltrans.feedErrors, ...nws.weatherErrors]);

      // Nothing reached us (offline, DNS, captive portal): keep the last good
      // data on screen and let its age speak for itself.
      if (caltrans.failedFeeds.length === ALL_CALTRANS_FEEDS.length) {
        setLastAttemptFailed(true);
        return;
      }

      setLastAttemptFailed(false);
      setChainCheckpoints(caltrans.chainCheckpoints);
      setCameras(caltrans.cameras);
      setCmsSigns(caltrans.cmsSigns);
      setClosures(caltrans.closures);
      setFailedFeeds(caltrans.failedFeeds);
      setChainRecordedAt(caltrans.chainFeedRecordedAt);
      setFailedFeedLabels([
        ...caltrans.failedFeeds.map((key) => CALTRANS_FEED_LABELS[key]),
        ...nws.weatherErrors.map(
          (msg) => `Weather: ${msg.split(':')[0] ?? 'NWS'}`,
        ),
      ]);
      // Keep a pass's previous live forecast if only this fetch of it failed.
      const syncedAt = new Date();
      const prevWeather = weatherRef.current;
      const merged = { ...nws.weatherByPassId };
      for (const [passId, weather] of Object.entries(merged)) {
        if (weather.source === 'unavailable' && prevWeather[passId]?.source === 'live') {
          merged[passId] = prevWeather[passId];
        }
      }
      setWeatherByPassId(merged);
      // Keep any pass's earlier outlook when only this pull of it failed.
      const outlooks = outlook
        ? { ...outlookRef.current, ...outlook.outlookByPassId }
        : outlookRef.current;
      if (outlook && outlook.errors.length === 0) {
        outlookFetchedAtRef.current = Date.now();
      }
      setOutlookByPassId(outlooks);
      saveSnapshot({
        savedAt: syncedAt.toISOString(),
        chainRecordedAt: caltrans.chainFeedRecordedAt?.toISOString() ?? null,
        chainCheckpoints: caltrans.chainCheckpoints,
        cameras: caltrans.cameras,
        cmsSigns: caltrans.cmsSigns,
        closures: caltrans.closures,
        weatherByPassId: merged,
        alerts: nws.alerts,
        failedFeeds: caltrans.failedFeeds,
        outlookByPassId: outlooks,
      });
      setLiveAlerts(nws.alerts);
      lastSyncedRef.current = syncedAt;
      setLastSyncedAt(syncedAt);
      setCameraRefreshBucket(Math.floor(Date.now() / 1000));
      setSecondsUntilCamRefresh(CAMERA_AUTO_REFRESH_SECONDS);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setLastAttemptFailed(true);
        setFeedWarnings([
          (err as Error)?.message ?? 'Network error syncing Tahoe feeds',
        ]);
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  const refreshCamerasNow = useCallback(() => {
    setCameraRefreshBucket(Math.floor(Date.now() / 1000));
    setSecondsUntilCamRefresh(CAMERA_AUTO_REFRESH_SECONDS);
  }, []);

  useEffect(() => {
    void refreshAll(false);
    const feedInterval = window.setInterval(() => {
      void refreshAll(false);
    }, FEED_AUTO_REFRESH_MS);

    // Mobile browsers freeze timers in background tabs: refresh on return.
    const refreshIfOld = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(Date.now());
      const last = lastSyncedRef.current;
      if (!last || Date.now() - last.getTime() > RESUME_REFRESH_AFTER_MS) {
        void refreshAll(false);
      }
    };
    const refreshOnReconnect = () => void refreshAll(false);
    document.addEventListener('visibilitychange', refreshIfOld);
    window.addEventListener('focus', refreshIfOld);
    window.addEventListener('online', refreshOnReconnect);

    return () => {
      window.clearInterval(feedInterval);
      document.removeEventListener('visibilitychange', refreshIfOld);
      window.removeEventListener('focus', refreshIfOld);
      window.removeEventListener('online', refreshOnReconnect);
      abortRef.current?.abort();
    };
  }, [refreshAll]);

  useEffect(() => {
    const ageTick = window.setInterval(() => setNow(Date.now()), AGE_TICK_MS);
    return () => window.clearInterval(ageTick);
  }, []);

  // Data is as old as the older of our last sync and Caltrans' own record time.
  const dataAgeMinutes = useMemo(() => {
    if (!lastSyncedAt) return null;
    const asOf =
      chainRecordedAt && chainRecordedAt < lastSyncedAt
        ? chainRecordedAt
        : lastSyncedAt;
    return Math.max(0, Math.floor((now - asOf.getTime()) / 60000));
  }, [now, lastSyncedAt, chainRecordedAt]);

  const feedHealth: FeedHealth = useMemo(() => {
    let status: FeedHealth['status'];
    if (!lastSyncedAt) status = isLoading ? 'loading' : 'offline';
    else if (lastAttemptFailed) status = 'offline';
    else if (dataAgeMinutes !== null && dataAgeMinutes >= STALE_AFTER_MINUTES)
      status = 'stale';
    else if (failedFeedLabels.length > 0) status = 'partial';
    else status = 'live';
    return {
      status,
      ageMinutes: dataAgeMinutes,
      failedFeeds: failedFeedLabels,
    };
  }, [lastSyncedAt, isLoading, lastAttemptFailed, dataAgeMinutes, failedFeedLabels]);

  useEffect(() => {
    const camTick = window.setInterval(() => {
      setSecondsUntilCamRefresh((prev) => {
        if (prev <= 1) {
          setCameraRefreshBucket(Math.floor(Date.now() / 1000));
          return CAMERA_AUTO_REFRESH_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(camTick);
  }, []);

  const dashboard = useMemo(
    () =>
      synthesizeDashboard({
        simulatorMode,
        originId,
        gpsCoords,
        vehicle,
        chainCheckpoints,
        cameras,
        cmsSigns,
        closures,
        weatherByPassId,
        alerts: liveAlerts,
        tripDirection,
        // Before the first sync every feed is effectively missing.
        failedFeeds: lastSyncedAt ? failedFeeds : ALL_CALTRANS_FEEDS,
        dataAgeMinutes,
        departAt: departAt ?? now,
        planned: isPlannedTrip(departAt, now)
          ? { departAt, now, outlookByPassId }
          : null,
      }),
    [
      departAt,
      now,
      tripDirection,
      failedFeeds,
      dataAgeMinutes,
      lastSyncedAt,
      simulatorMode,
      originId,
      gpsCoords,
      vehicle,
      chainCheckpoints,
      cameras,
      cmsSigns,
      closures,
      weatherByPassId,
      liveAlerts,
      outlookByPassId,
    ],
  );

  return {
    ...dashboard,
    allCameras: cameras,
    // A forecast, not a live reading: the simulator has no storm timeline for it.
    outlookByPassId: simulatorMode === 'live' ? outlookByPassId : null,
    isLoading,
    isRefreshing,
    lastSyncedAt,
    feedWarnings,
    feedHealth,
    cameraRefreshBucket,
    secondsUntilCamRefresh,
    refreshAll: () => refreshAll(true),
    refreshCamerasNow,
  };
}
