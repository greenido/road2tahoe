import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isCameraListFresh, loadCameraList, saveCameraList } from '../lib/cameraList';
import {
  CALTRANS_FEED_LABELS,
  CAMERA_FEEDS,
  CHAIN_FEEDS,
  fetchCaltransFeeds,
  ROAD_FEEDS,
  withGatewayCameras,
  type CaltransFeedKey,
  type LiveCaltransSnapshot,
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
/** Chain controls get the connection to themselves for up to this long. */
const CHAIN_HEAD_START_MS = 8 * 1000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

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
  const [savedCameraList] = useState(() => loadCameraList());
  const [cameras, setCameras] = useState<NormalizedCamera[]>(() =>
    withGatewayCameras(savedCameraList?.cameras ?? []),
  );
  const [cmsSigns, setCmsSigns] = useState<NormalizedCmsSign[]>(
    () => snapshot?.cmsSigns ?? [],
  );
  const [closures, setClosures] = useState<NormalizedLaneClosure[]>(
    () => snapshot?.closures ?? [],
  );
  /** Chain levels are newer than the closures on screen; the rest is on its way. */
  const [closuresPending, setClosuresPending] = useState<boolean>(false);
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
  const [failedFeeds, setFailedFeeds] = useState<CaltransFeedKey[]>(
    () => snapshot?.failedFeeds ?? [],
  );
  const [failedWeather, setFailedWeather] = useState<string[]>([]);
  const failedFeedLabels = useMemo(
    () => [...failedFeeds.map((key) => CALTRANS_FEED_LABELS[key]), ...failedWeather],
    [failedFeeds, failedWeather],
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
  const outlookRef = useRef(outlookByPassId);
  const alertsRef = useRef(liveAlerts);
  /** When the closures on screen were loaded (ms). */
  const closuresAtRef = useRef<number>(snapshot ? Date.parse(snapshot.savedAt) : 0);
  /** When the webcam list was last downloaded (ms). */
  const camerasAtRef = useRef<number | null>(savedCameraList?.savedAt ?? null);
  /** Last successful snow-outlook pull (ms); it is ~1 MB, so only every 30 min. */
  const outlookFetchedAtRef = useRef<number>(0);

  /**
   * Loads in the order a driver needs it, so weak signal is spent on chain
   * controls first: chain levels, then signs and closures (weather alongside,
   * from another server), then the webcam list if it is due. Each part goes on
   * screen as soon as it arrives.
   */
  const refreshAll = useCallback(async (manual = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;

    if (manual) {
      setIsRefreshing(true);
    }

    /** Records which of these feeds failed, leaving the others as they were. */
    const noteFailures = (keys: CaltransFeedKey[], failed: CaltransFeedKey[]) =>
      setFailedFeeds((prev) => [...prev.filter((k) => !keys.includes(k)), ...failed]);

    const showChains = (chains: LiveCaltransSnapshot) => {
      const syncedAt = new Date();
      setNow(syncedAt.getTime());
      setLastAttemptFailed(false);
      setChainCheckpoints(chains.chainCheckpoints);
      setChainRecordedAt(chains.chainFeedRecordedAt);
      noteFailures(CHAIN_FEEDS, chains.failedFeeds);
      // Closures from the last few minutes still count; older ones don't.
      setClosuresPending(
        syncedAt.getTime() - closuresAtRef.current > STALE_AFTER_MINUTES * 60_000,
      );
      lastSyncedRef.current = syncedAt;
      setLastSyncedAt(syncedAt);
      return syncedAt;
    };

    const loadRoads = async () => {
      const chainRequest = fetchCaltransFeeds(CHAIN_FEEDS, signal);
      const chainsShown = chainRequest.then((chains) => {
        // Both failed: maybe there is no signal at all. Decide with the rest in.
        if (signal.aborted || chains.failedFeeds.length === CHAIN_FEEDS.length) return null;
        return showChains(chains);
      });
      await Promise.race([chainsShown, wait(CHAIN_HEAD_START_MS)]);
      if (signal.aborted) return null;
      const [chains, roads, shownAt] = await Promise.all([
        chainRequest,
        fetchCaltransFeeds(ROAD_FEEDS, signal),
        chainsShown,
      ]);
      if (signal.aborted) return null;

      // Nothing reached us (offline, DNS, captive portal): keep the last good
      // data on screen and let its age speak for itself.
      if (!shownAt && roads.failedFeeds.length === ROAD_FEEDS.length) {
        setNow(Date.now());
        setLastAttemptFailed(true);
        return null;
      }
      const syncedAt = shownAt ?? showChains(chains);
      setCmsSigns(roads.cmsSigns);
      setClosures(roads.closures);
      setClosuresPending(false);
      if (!roads.failedFeeds.some((key) => key.startsWith('lcs'))) {
        closuresAtRef.current = Date.now();
      }
      noteFailures(ROAD_FEEDS, roads.failedFeeds);
      setCameraRefreshBucket(Math.floor(Date.now() / 1000));
      setSecondsUntilCamRefresh(CAMERA_AUTO_REFRESH_SECONDS);
      return {
        savedAt: syncedAt.toISOString(),
        chainRecordedAt: chains.chainFeedRecordedAt?.toISOString() ?? null,
        chainCheckpoints: chains.chainCheckpoints,
        cmsSigns: roads.cmsSigns,
        closures: roads.closures,
        failedFeeds: [...chains.failedFeeds, ...roads.failedFeeds],
      };
    };

    const loadWeather = async () => {
      const nws = await fetchAllNwsData(signal);
      if (signal.aborted) return;
      // Keep a pass's previous live forecast if only this fetch of it failed.
      const prevWeather = weatherRef.current;
      const merged = { ...nws.weatherByPassId };
      for (const [passId, weather] of Object.entries(merged)) {
        if (weather.source === 'unavailable' && prevWeather[passId]?.source === 'live') {
          merged[passId] = prevWeather[passId];
        }
      }
      weatherRef.current = merged;
      setWeatherByPassId(merged);
      // Likewise, a failed request must not take a storm warning off the screen.
      if (nws.alerts) {
        alertsRef.current = nws.alerts;
        setLiveAlerts(nws.alerts);
      }
      setFailedWeather(nws.weatherErrors.map((msg) => `Weather: ${msg.split(':')[0] ?? 'NWS'}`));
    };

    const loadOutlook = async () => {
      if (Date.now() - outlookFetchedAtRef.current <= OUTLOOK_REFRESH_MS) return;
      const outlook = await fetchPassOutlooks(signal);
      if (signal.aborted) return;
      if (outlook.errors.length === 0) outlookFetchedAtRef.current = Date.now();
      // Keep any pass's earlier outlook when only this pull of it failed.
      outlookRef.current = { ...outlookRef.current, ...outlook.outlookByPassId };
      setOutlookByPassId(outlookRef.current);
    };

    const loadCameraFeeds = async () => {
      if (isCameraListFresh(camerasAtRef.current)) return;
      const list = await fetchCaltransFeeds(CAMERA_FEEDS, signal);
      if (signal.aborted) return;
      noteFailures(CAMERA_FEEDS, list.failedFeeds);
      if (list.failedFeeds.length === 0) {
        camerasAtRef.current = Date.now();
        saveCameraList({ savedAt: camerasAtRef.current, cameras: list.cameras });
        setCameras(withGatewayCameras(list.cameras));
      } else {
        // Part of a list is only better than nothing.
        setCameras((prev) => (prev.length > 0 ? prev : withGatewayCameras(list.cameras)));
      }
    };

    const [roads] = await Promise.all([loadRoads(), loadWeather(), loadOutlook()]);
    if (signal.aborted) return;
    if (roads) {
      saveSnapshot({
        ...roads,
        weatherByPassId: weatherRef.current,
        alerts: alertsRef.current,
        outlookByPassId: outlookRef.current,
      });
    }
    setIsLoading(false);
    setIsRefreshing(false);
    if (roads) await loadCameraFeeds();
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
    // First visit: not LIVE until everything but the webcams has arrived.
    if (isLoading && !snapshot) status = 'loading';
    else if (!lastSyncedAt) status = 'offline';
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
  }, [snapshot, lastSyncedAt, isLoading, lastAttemptFailed, dataAgeMinutes, failedFeedLabels]);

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
        failedFeeds: lastSyncedAt ? failedFeeds : CHAIN_FEEDS,
        closuresPending,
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
      closuresPending,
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
    isLoadingOutlook: isLoading && Object.keys(outlookByPassId).length === 0,
    isLoading,
    isRefreshing,
    lastSyncedAt,
    feedHealth,
    cameraRefreshBucket,
    secondsUntilCamRefresh,
    refreshAll: () => refreshAll(true),
    refreshCamerasNow,
  };
}
