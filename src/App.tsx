import {
  lazy,
  Suspense,
  useCallback,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { CameraModal } from './components/CameraModal';
import { CamsTab } from './components/CamsTab';
import { FeedStatusBanner } from './components/FeedStatusBanner';
import { MapErrorBoundary } from './components/MapErrorBoundary';
import { MobileNavBar } from './components/MobileNavBar';
import { OriginPrompt } from './components/OriginPrompt';
import { PrepTab } from './components/PrepTab';
import { RoutesTab } from './components/RoutesTab';
import { SimulatorBanner } from './components/SimulatorBanner';
import { StickyHeader } from './components/StickyHeader';
import { VehiclePrompt } from './components/VehiclePrompt';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useTahoeConditions } from './hooks/useTahoeConditions';
import {
  isCoordinatesOrNull,
  isOriginId,
  isResortIdOrNull,
  isTextSize,
  isTripDirection,
  isVehicleProfile,
  nextTextSize,
  TEXT_SIZES,
} from './lib/prefs';
import { suggestDeparture } from './lib/bestDeparture';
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

// Leaflet is most of the bundle: load it only when the Map tab is opened, so
// the app starts fast on one bar of signal. A failed lazy() stays failed, so
// trying again needs a new one.
const loadMapTab = () =>
  lazy(() =>
    import('./components/MapTab').then((m) => ({ default: m.MapTab })),
  );

const ORIGIN_KEY = 'r2t_origin_v1';

function hasSavedOrigin(): boolean {
  try {
    return window.localStorage.getItem(ORIGIN_KEY) !== null;
  } catch {
    return true; // No storage: don't nag on every visit.
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('routes');
  const [MapTab, setMapTab] = useState(loadMapTab);
  const [originId, setOriginId] = useLocalStorage<OriginId>(
    ORIGIN_KEY,
    'los_altos',
    isOriginId,
  );
  // First visit: ask where the drive starts instead of assuming Los Altos.
  const [originChosen, setOriginChosen] = useState(hasSavedOrigin);
  const [homeCoords, setHomeCoords] = useLocalStorage<Coordinates | null>(
    'r2t_home_v1',
    null,
    isCoordinatesOrNull,
  );
  /** Planned departure (ms); null = leaving now. Not saved: it's per trip. */
  const [departAt, setDepartAt] = useState<number | null>(null);
  // null until the driver tells us: a guessed car can turn "chains" into "go".
  const [vehicle, setVehicle] = useLocalStorage<VehicleProfile | null>(
    'r2t_vehicle_v1',
    null,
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

  /**
   * 'set_home' saves the current location as home; it isn't an origin itself.
   */
  const handleOriginChange = useCallback(
    (nextOrigin: OriginId | 'set_home') => {
      setOriginChosen(true);
      if (nextOrigin !== 'gps' && nextOrigin !== 'set_home') {
        setOriginId(nextOrigin);
        return;
      }

      const fallback = nextOrigin === 'set_home' ? originId : 'los_altos';
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsStatus('error');
        setOriginId(fallback === 'gps' ? 'los_altos' : fallback);
        return;
      }

      if (nextOrigin === 'gps') setOriginId('gps');
      setGpsStatus('locating');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const here = {
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
          };
          setGpsCoords(here);
          setGpsStatus('ready');
          if (nextOrigin === 'set_home') {
            setHomeCoords(here);
            setOriginId('home');
          }
        },
        () => {
          setGpsStatus('error');
          if (nextOrigin === 'gps') setOriginId('los_altos');
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
      );
    },
    [originId, setOriginId, setHomeCoords],
  );

  // 'home' without saved coordinates (cleared storage) behaves as the default.
  const effectiveOriginId: OriginId =
    originId === 'home' && !homeCoords ? 'los_altos' : originId;
  // Coordinates for a GPS or saved-home start; routing ignores them otherwise.
  const originCoords =
    effectiveOriginId === 'gps'
      ? gpsCoords
      : effectiveOriginId === 'home'
        ? homeCoords
        : null;

  const handleDrivetrainChange = useCallback(
    (drivetrain: VehicleDrivetrain) => {
      // Chains not answered yet: assume none, the cautious side.
      setVehicle((prev) => ({
        carryingChains: prev?.carryingChains ?? false,
        drivetrain,
      }));
    },
    [setVehicle],
  );

  const handleToggleChains = useCallback(() => {
    setVehicle((prev) =>
      prev ? { ...prev, carryingChains: !prev.carryingChains } : prev,
    );
  }, [setVehicle]);

  const {
    corridors,
    alerts,
    outlookByPassId,
    allCameras,
    passLevelsByPassId,
    passWeatherByPassId,
    isLoadingOutlook,
    isLoading,
    isRefreshing,
    lastSyncedAt,
    feedHealth,
    cameraRefreshBucket,
    secondsUntilCamRefresh,
    refreshAll,
    refreshCamerasNow,
  } = useTahoeConditions({
    originId: effectiveOriginId,
    gpsCoords: originCoords,
    vehicle,
    simulatorMode,
    tripDirection,
    departAt,
  });

  const resortStatuses = useMemo(
    () =>
      evaluateAllResorts({
        corridors,
        vehicle,
        originId: effectiveOriginId,
        gpsCoords: originCoords,
        tripDirection,
      }),
    [corridors, vehicle, effectiveOriginId, originCoords, tripDirection],
  );

  const departureSuggestion = useMemo(() => {
    const resort = resortStatuses.find((r) => r.resort.id === selectedResortId);
    const route = resort?.[resort.recommended];
    // No forecast to go by in the simulator (null) or before it loads.
    if (!route || !outlookByPassId) return null;
    return suggestDeparture({
      route,
      originId: effectiveOriginId,
      gpsCoords: originCoords,
      tripDirection,
      departAt,
      now: Date.now(),
      outlookByPassId,
    });
  }, [
    resortStatuses,
    selectedResortId,
    outlookByPassId,
    effectiveOriginId,
    originCoords,
    tripDirection,
    departAt,
  ]);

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
        originId={effectiveOriginId}
        hasHome={homeCoords !== null}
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
        {/* One question at a time, so the answer below stays within reach */}
        {activeTab === 'routes' && (!vehicle || !originChosen) && (
          <div className="mb-3.5">
            {!vehicle ? (
              <VehiclePrompt onChoose={setVehicle} />
            ) : (
              <OriginPrompt onChoose={handleOriginChange} />
            )}
          </div>
        )}

        {activeTab === 'routes' && (
          <RoutesTab
            corridors={corridors}
            alerts={alerts}
            outlookByPassId={outlookByPassId}
            isLoadingOutlook={isLoadingOutlook}
            // A saved snapshot is real (labeled) data: skip the skeleton.
            isLoading={isLoading && lastSyncedAt === null}
            tripDirection={tripDirection}
            onChangeTripDirection={setTripDirection}
            departAt={departAt}
            onChangeDepartAt={setDepartAt}
            departureSuggestion={departureSuggestion}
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
          <MapErrorBoundary onRetry={() => setMapTab(loadMapTab)}>
            <Suspense
              fallback={
                <div
                  data-testid="map-loading"
                  className="h-80 animate-pulse rounded-xl border border-slate-800 bg-slate-900/60"
                />
              }
            >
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
            </Suspense>
          </MapErrorBoundary>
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
