import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { CameraModal } from './components/CameraModal';
import { CamsTab } from './components/CamsTab';
import { FeedStatusBanner } from './components/FeedStatusBanner';
import { MapTab } from './components/MapTab';
import { MobileNavBar } from './components/MobileNavBar';
import { PrepTab } from './components/PrepTab';
import { RoutesTab } from './components/RoutesTab';
import { SimulatorBanner } from './components/SimulatorBanner';
import { StickyHeader } from './components/StickyHeader';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useTahoeConditions } from './hooks/useTahoeConditions';
import {
  isOriginId,
  isResortIdOrNull,
  isTextSize,
  isTripDirection,
  isVehicleProfile,
  nextTextSize,
  TEXT_SIZES,
} from './lib/prefs';
import { evaluateAllResorts } from './lib/resortRoutes';
import type {
  ActiveTab,
  CameraCorridorFilter,
  Coordinates,
  CorridorId,
  NormalizedCamera,
  OriginId,
  ResortId,
  SimulatorMode,
  TextSize,
  TripDirection,
  VehicleDrivetrain,
  VehicleProfile,
} from './types/tahoe';

const DEFAULT_VEHICLE: VehicleProfile = {
  drivetrain: 'awd_snow',
  carryingChains: true,
};

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('routes');
  const [originId, setOriginId] = useLocalStorage<OriginId>(
    'r2t_origin_v1',
    'los_altos',
    isOriginId,
  );
  const [vehicle, setVehicle] = useLocalStorage<VehicleProfile>(
    'r2t_vehicle_v1',
    DEFAULT_VEHICLE,
    isVehicleProfile,
  );
  const [tripDirection, setTripDirection] = useLocalStorage<TripDirection>(
    'r2t_trip_direction_v1',
    'to_tahoe',
    isTripDirection,
  );
  const [selectedResortId, setSelectedResortId] =
    useLocalStorage<ResortId | null>('r2t_resort_v1', null, isResortIdOrNull);
  const [textSize, setTextSize] = useLocalStorage<TextSize>(
    'r2t_text_size_v1',
    'normal',
    isTextSize,
  );

  // Every size in the UI is in rem, so scaling the root enlarges all of it.
  // Layout effect: applied before paint, so a saved size never flashes small.
  useLayoutEffect(() => {
    const scale = TEXT_SIZES.find((s) => s.id === textSize)?.scale ?? 1;
    const root = document.documentElement;
    root.style.fontSize = scale === 1 ? '' : `${scale * 100}%`;
    return () => {
      root.style.fontSize = '';
    };
  }, [textSize]);
  const [simulatorMode, setSimulatorMode] = useState<SimulatorMode>('live');
  const [camFilter, setCamFilter] = useState<CameraCorridorFilter>('all');
  const [focusedMapCorridor, setFocusedMapCorridor] =
    useState<CorridorId | null>(null);
  const [zoomedCamera, setZoomedCamera] = useState<NormalizedCamera | null>(
    null,
  );

  const [gpsCoords, setGpsCoords] = useState<Coordinates | null>(null);
  const [gpsStatus, setGpsStatus] = useState<
    'idle' | 'locating' | 'ready' | 'error'
  >('idle');

  const handleOriginChange = useCallback(
    (nextOrigin: OriginId) => {
      if (nextOrigin !== 'gps') {
        setOriginId(nextOrigin);
        return;
      }

      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsStatus('error');
        setOriginId('los_altos');
        return;
      }

      setOriginId('gps');
      setGpsStatus('locating');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setGpsCoords({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
          });
          setGpsStatus('ready');
        },
        () => {
          setGpsStatus('error');
          setOriginId('los_altos');
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
      );
    },
    [setOriginId],
  );

  const handleDrivetrainChange = useCallback(
    (drivetrain: VehicleDrivetrain) => {
      setVehicle((prev) => ({ ...prev, drivetrain }));
    },
    [setVehicle],
  );

  const handleToggleChains = useCallback(() => {
    setVehicle((prev) => ({
      ...prev,
      carryingChains: !prev.carryingChains,
    }));
  }, [setVehicle]);

  const {
    corridors,
    alerts,
    outlookByPassId,
    allCameras,
    passLevelsByPassId,
    passWeatherByPassId,
    isLoading,
    isRefreshing,
    lastSyncedAt,
    feedHealth,
    cameraRefreshBucket,
    secondsUntilCamRefresh,
    refreshAll,
    refreshCamerasNow,
  } = useTahoeConditions({
    originId,
    gpsCoords,
    vehicle,
    simulatorMode,
    tripDirection,
  });

  const resortStatuses = useMemo(
    () =>
      evaluateAllResorts({
        corridors,
        vehicle,
        originId,
        gpsCoords,
        tripDirection,
      }),
    [corridors, vehicle, originId, gpsCoords, tripDirection],
  );

  const handleSelectResort = useCallback(
    (id: ResortId | null) => {
      setSelectedResortId(id);
      setActiveTab('routes');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [setSelectedResortId],
  );

  const handleOpenCorridorCams = useCallback(
    (filter: CameraCorridorFilter) => {
      setCamFilter(filter);
      setActiveTab('cams');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [],
  );

  const handleFocusCorridorMap = useCallback((corridorId: CorridorId) => {
    setFocusedMapCorridor(corridorId);
    setActiveTab('map');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-24 md:pb-8">
      <StickyHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        originId={originId}
        gpsStatus={gpsStatus}
        onChangeOrigin={handleOriginChange}
        vehicle={vehicle}
        onChangeDrivetrain={handleDrivetrainChange}
        onToggleChains={handleToggleChains}
        simulatorMode={simulatorMode}
        onOpenSimulatorTab={() => setActiveTab('prep')}
        lastSyncedAt={lastSyncedAt}
        feedHealth={feedHealth}
        isRefreshing={isRefreshing}
        onRefresh={refreshAll}
        textSize={textSize}
        onCycleTextSize={() => setTextSize(nextTextSize)}
      />

      {simulatorMode === 'live' && (
        <FeedStatusBanner
          feedHealth={feedHealth}
          isRefreshing={isRefreshing}
          onRefresh={refreshAll}
        />
      )}

      <SimulatorBanner
        simulatorMode={simulatorMode}
        onExitSimulator={() => setSimulatorMode('live')}
      />

      <main className="mx-auto max-w-7xl px-3 py-3.5 sm:px-4 sm:py-5">
        {activeTab === 'routes' && (
          <RoutesTab
            corridors={corridors}
            alerts={alerts}
            outlookByPassId={outlookByPassId}
            // A saved snapshot is real (labeled) data: skip the skeleton.
            isLoading={isLoading && lastSyncedAt === null}
            tripDirection={tripDirection}
            onChangeTripDirection={setTripDirection}
            resortStatuses={resortStatuses}
            selectedResortId={selectedResortId}
            onSelectResort={handleSelectResort}
            cameraRefreshBucket={cameraRefreshBucket}
            onZoomCamera={setZoomedCamera}
            onOpenCorridorCams={handleOpenCorridorCams}
            onFocusCorridorMap={handleFocusCorridorMap}
          />
        )}

        {activeTab === 'cams' && (
          <CamsTab
            cameras={allCameras}
            selectedFilter={camFilter}
            onSelectFilter={setCamFilter}
            refreshBucket={cameraRefreshBucket}
            secondsUntilRefresh={secondsUntilCamRefresh}
            onRefreshNow={refreshCamerasNow}
            onZoomCamera={setZoomedCamera}
          />
        )}

        {activeTab === 'map' && (
          <MapTab
            corridors={corridors}
            cameras={allCameras}
            passLevelsByPassId={passLevelsByPassId}
            passWeatherByPassId={passWeatherByPassId}
            resortStatuses={resortStatuses}
            selectedResortId={selectedResortId}
            onSelectResort={handleSelectResort}
            focusedCorridorId={focusedMapCorridor}
            onFocusCorridor={setFocusedMapCorridor}
            cameraRefreshBucket={cameraRefreshBucket}
            onZoomCamera={setZoomedCamera}
          />
        )}

        {activeTab === 'prep' && (
          <PrepTab
            simulatorMode={simulatorMode}
            onChangeSimulatorMode={setSimulatorMode}
          />
        )}
      </main>

      <MobileNavBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        camCount={allCameras.length}
        simulatorActive={simulatorMode !== 'live'}
      />

      <CameraModal
        camera={zoomedCamera}
        refreshBucket={cameraRefreshBucket}
        onClose={() => setZoomedCamera(null)}
        onRefreshNow={refreshCamerasNow}
      />
    </div>
  );
}

export default App;
