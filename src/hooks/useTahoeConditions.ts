import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchAllCaltransFeeds } from '../lib/caltrans';
import { fetchAllNwsData } from '../lib/nws';
import { synthesizeDashboard } from '../lib/synthesizeCorridors';
import type {
  Coordinates,
  NormalizedCamera,
  NormalizedChainCheckpoint,
  NormalizedCmsSign,
  NormalizedLaneClosure,
  OriginId,
  SierraAlert,
  SimulatorMode,
  SummitWeather,
  VehicleProfile,
} from '../types/tahoe';

const CAMERA_AUTO_REFRESH_SECONDS = 60;
const FEED_AUTO_REFRESH_MS = 5 * 60 * 1000;

export interface UseTahoeConditionsArgs {
  originId: OriginId;
  gpsCoords: Coordinates | null;
  vehicle: VehicleProfile;
  simulatorMode: SimulatorMode;
}

export function useTahoeConditions({
  originId,
  gpsCoords,
  vehicle,
  simulatorMode,
}: UseTahoeConditionsArgs) {
  const [chainCheckpoints, setChainCheckpoints] = useState<
    NormalizedChainCheckpoint[]
  >([]);
  const [cameras, setCameras] = useState<NormalizedCamera[]>([]);
  const [cmsSigns, setCmsSigns] = useState<NormalizedCmsSign[]>([]);
  const [closures, setClosures] = useState<NormalizedLaneClosure[]>([]);
  const [weatherByPassId, setWeatherByPassId] = useState<
    Record<string, SummitWeather>
  >({});
  const [liveAlerts, setLiveAlerts] = useState<SierraAlert[]>([]);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [feedWarnings, setFeedWarnings] = useState<string[]>([]);

  const [cameraRefreshBucket, setCameraRefreshBucket] = useState<number>(() =>
    Math.floor(Date.now() / 60000),
  );
  const [secondsUntilCamRefresh, setSecondsUntilCamRefresh] = useState<number>(
    CAMERA_AUTO_REFRESH_SECONDS,
  );

  const abortRef = useRef<AbortController | null>(null);

  const refreshAll = useCallback(async (manual = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (manual) {
      setIsRefreshing(true);
    }

    try {
      const [caltrans, nws] = await Promise.all([
        fetchAllCaltransFeeds(controller.signal),
        fetchAllNwsData(controller.signal),
      ]);

      if (controller.signal.aborted) return;

      setChainCheckpoints(caltrans.chainCheckpoints);
      setCameras(caltrans.cameras);
      setCmsSigns(caltrans.cmsSigns);
      setClosures(caltrans.closures);
      setWeatherByPassId(nws.weatherByPassId);
      setLiveAlerts(nws.alerts);
      setFeedWarnings([...caltrans.feedErrors, ...nws.weatherErrors]);
      setLastSyncedAt(new Date());
      setCameraRefreshBucket(Math.floor(Date.now() / 1000));
      setSecondsUntilCamRefresh(CAMERA_AUTO_REFRESH_SECONDS);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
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

    return () => {
      window.clearInterval(feedInterval);
      abortRef.current?.abort();
    };
  }, [refreshAll]);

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
      }),
    [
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
    ],
  );

  return {
    ...dashboard,
    allCameras: cameras,
    isLoading,
    isRefreshing,
    lastSyncedAt,
    feedWarnings,
    cameraRefreshBucket,
    secondsUntilCamRefresh,
    refreshAll: () => refreshAll(true),
    refreshCamerasNow,
  };
}
