import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Layers, Mountain } from 'lucide-react';
import {
  PASS_ELEVATION_BENCHMARKS,
  SR267_POLYLINE,
} from '../data/corridors';
import { buildCacheBustedImageUrl } from '../lib/caltrans';
import { ChainBadge } from './Badges';
import type {
  ChainControlLevel,
  CorridorId,
  CorridorStatus,
  NormalizedCamera,
  ResortId,
  ResortStatus,
  SummitWeather,
} from '../types/tahoe';

interface MapTabProps {
  corridors: CorridorStatus[];
  cameras: NormalizedCamera[];
  passLevelsByPassId: Record<string, ChainControlLevel>;
  passWeatherByPassId: Record<string, SummitWeather>;
  resortStatuses: ResortStatus[];
  selectedResortId: ResortId | null;
  onSelectResort: (id: ResortId) => void;
  focusedCorridorId: CorridorId | null;
  onFocusCorridor: (id: CorridorId | null) => void;
  cameraRefreshBucket: number;
  onZoomCamera: (camera: NormalizedCamera) => void;
}

function getChainHexColor(level: ChainControlLevel): string {
  switch (level) {
    case 'R-0':
      return '#10b981';
    case 'R-1':
      return '#f59e0b';
    case 'R-2':
      return '#f97316';
    case 'R-3':
      return '#f43f5e';
    case 'CLOSED':
      return '#dc2626';
    case 'UNKNOWN':
      return '#94a3b8';
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createPassDivIcon(
  highway: string,
  level: ChainControlLevel,
  tempF: number | null,
): L.DivIcon {
  const bg = getChainHexColor(level);
  const tempLabel = tempF !== null ? `${tempF}°F` : '';
  const html = `
    <div style="display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:9999px;background:#0f172a;border:2px solid ${bg};color:#f8fafc;font-size:0.625rem;font-weight:800;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.55);">
      <span style="width:7px;height:7px;border-radius:9999px;background:${bg};display:inline-block;"></span>
      <span>${escapeHtml(highway)}</span>
      <span style="color:#7dd3fc;">${escapeHtml(level === 'UNKNOWN' ? 'NO DATA' : level)}</span>
      ${tempLabel ? `<span style="color:#cbd5e1;">${escapeHtml(tempLabel)}</span>` : ''}
    </div>
  `;
  return L.divIcon({
    html,
    className: 'tahoe-pass-div-icon',
    iconSize: [108, 24],
    iconAnchor: [54, 12],
  });
}

/** Resort pin, filled with the chain-level color of the route we'd suggest. */
function createResortDivIcon(level: ChainControlLevel, selected: boolean): L.DivIcon {
  const size = selected ? 34 : 26;
  const html = `
    <div style="width:${size}px;height:${size}px;border-radius:9999px;background:${getChainHexColor(level)};border:${selected ? 3 : 2}px solid ${selected ? '#ffffff' : '#0f172a'};display:flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(0,0,0,0.55);">
      <svg xmlns="http://www.w3.org/2000/svg" width="${size / 2}" height="${size / 2}" viewBox="0 0 24 24" fill="none" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="m8 3 4 8 5-5 5 15H2L8 3z"/>
      </svg>
    </div>
  `;
  return L.divIcon({
    html,
    className: 'tahoe-resort-div-icon',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function createCameraDivIcon(): L.DivIcon {
  const html = `
    <div style="width:20px;height:20px;border-radius:6px;background:#1e293b;border:1.5px solid #38bdf8;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.45);">
      <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
        <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/>
        <circle cx="12" cy="13" r="3"/>
      </svg>
    </div>
  `;
  return L.divIcon({
    html,
    className: 'tahoe-cam-div-icon',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

const CORRIDOR_BOUNDS: Record<CorridorId | 'all', [[number, number], [number, number]]> = {
  all: [
    [38.55, -121.25],
    [39.42, -119.88],
  ],
  i80: [
    [39.05, -121.02],
    [39.4, -120.02],
  ],
  us50: [
    [38.7, -120.85],
    [38.98, -119.92],
  ],
  sr88: [
    [38.35, -120.82],
    [38.76, -119.93],
  ],
  sr89: [
    [38.76, -120.26],
    [39.35, -119.92],
  ],
};

export function MapTab({
  corridors,
  cameras,
  passLevelsByPassId,
  passWeatherByPassId,
  resortStatuses,
  selectedResortId,
  onSelectResort,
  focusedCorridorId,
  onFocusCorridor,
  cameraRefreshBucket,
  onZoomCamera,
}: MapTabProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const onZoomCameraRef = useRef(onZoomCamera);
  onZoomCameraRef.current = onZoomCamera;
  const onSelectResortRef = useRef(onSelectResort);
  onSelectResortRef.current = onSelectResort;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [39.02, -120.32],
      zoom: 9,
      scrollWheelZoom: false,
      zoomControl: true,
    });

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri &mdash; Caltrans CWWP2 &amp; NOAA NWS',
        maxZoom: 16,
      },
    ).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    overlayGroupRef.current = group;

    const raf = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });

    return () => {
      window.cancelAnimationFrame(raf);
      map.remove();
      mapRef.current = null;
      overlayGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // 1. Corridor Polylines (white casing + status color core)
    for (const status of corridors) {
      const color = getChainHexColor(status.chainLevel);
      L.polyline(status.config.polyline, {
        color: '#0f172a',
        weight: 8,
        opacity: 0.85,
      }).addTo(group);

      L.polyline(status.config.polyline, {
        color,
        weight: 5,
        opacity: 0.95,
        dashArray: status.chainLevel === 'CLOSED' || status.chainLevel === 'UNKNOWN' ? '8 8' : undefined,
      })
        .bindPopup(
          `<div style="min-width:180px">
            <div style="font-weight:800;font-size:0.8125rem">${escapeHtml(status.config.name)}</div>
            <div style="font-size:0.6875rem;color:#7dd3fc;margin-top:2px">${escapeHtml(status.chainLevel === 'UNKNOWN' ? 'NO DATA' : status.chainLevel)} • ${escapeHtml(status.verdict.code)}</div>
            <div style="font-size:0.6875rem;color:#cbd5e1;margin-top:4px">${escapeHtml(status.statusSummary)}</div>
          </div>`,
        )
        .addTo(group);
    }

    // SR-267 Brockway connector polyline
    const sr267Level = passLevelsByPassId.brockway ?? 'UNKNOWN';
    L.polyline(SR267_POLYLINE, {
      color: '#0f172a',
      weight: 7,
      opacity: 0.85,
    }).addTo(group);
    L.polyline(SR267_POLYLINE, {
      color: getChainHexColor(sr267Level),
      weight: 4.5,
      opacity: 0.95,
    })
      .bindPopup(
        `<div><strong>SR-267 Brockway Summit (7,199 ft)</strong><br/><span style="font-size:0.6875rem;color:#7dd3fc">Status: ${escapeHtml(sr267Level === 'UNKNOWN' ? 'NO DATA' : sr267Level)}</span></div>`,
      )
      .addTo(group);

    // 2. Ski Resort Pins, colored by the suggested route's chain level
    for (const status of resortStatuses) {
      const { resort } = status;
      const route =
        status.recommended === 'alternate' && status.alternate
          ? status.alternate
          : status.primary;
      const levelLabel = route.chainLevel === 'UNKNOWN' ? 'NO DATA' : route.chainLevel;
      const popup = document.createElement('div');
      popup.style.minWidth = '190px';
      popup.innerHTML = `
        <div style="font-weight:800;font-size:0.8125rem">${escapeHtml(resort.name)}</div>
        <div style="font-size:0.6875rem;color:#94a3b8;margin-top:2px">Base ${resort.baseElevationFt.toLocaleString()} ft</div>
        <div style="font-size:0.6875rem;color:#7dd3fc;margin-top:4px">${escapeHtml(route.route.via)}</div>
        <div style="font-size:0.6875rem;color:#cbd5e1;margin-top:2px">${escapeHtml(levelLabel)} • ${escapeHtml(route.verdict.code)} • ${escapeHtml(route.formattedDuration)}</div>
        <a href="${escapeHtml(resort.conditionsUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:6px;font-size:0.75rem;color:#7dd3fc;font-weight:700">Snow report ↗</a>
      `;
      const routeBtn = document.createElement('button');
      routeBtn.type = 'button';
      routeBtn.textContent = 'Route me here';
      routeBtn.style.cssText =
        'display:block;margin-top:8px;width:100%;min-height:44px;border-radius:8px;background:#0ea5e9;color:#020617;font-size:0.8125rem;font-weight:800;cursor:pointer;border:none;';
      routeBtn.addEventListener('click', () => {
        onSelectResortRef.current(resort.id);
      });
      popup.appendChild(routeBtn);

      L.marker([resort.coords.lat, resort.coords.lon], {
        icon: createResortDivIcon(route.chainLevel, resort.id === selectedResortId),
        zIndexOffset: resort.id === selectedResortId ? 1000 : 0,
      })
        .bindPopup(popup)
        .addTo(group);
    }

    // 3. High-Sierra Camera Pins (inline SVG DivIcon)
    const mapCams = cameras.filter(
      (c) =>
        c.latitude !== 0 &&
        c.longitude !== 0 &&
        (c.elevationFt >= 5000 || c.route === 'SR-88'),
    );
    for (const cam of mapCams.slice(0, 18)) {
      const imgUrl = buildCacheBustedImageUrl(cam.imageUrl, cameraRefreshBucket);
      const marker = L.marker([cam.latitude, cam.longitude], {
        icon: createCameraDivIcon(),
      });
      const popupContainer = document.createElement('div');
      popupContainer.style.minWidth = '200px';
      popupContainer.innerHTML = `
        <div style="font-weight:700;font-size:0.75rem;margin-bottom:4px">${escapeHtml(cam.name)}</div>
        <div style="font-size:0.625rem;color:#94a3b8;margin-bottom:6px">${escapeHtml(cam.route)} • ${cam.elevationFt.toLocaleString()} ft • MP ${cam.milepost.toFixed(1)}</div>
        <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(cam.name)}" style="width:100%;height:112px;object-fit:cover;border-radius:6px;border:1px solid #334155;" />
      `;
      const zoomBtn = document.createElement('button');
      zoomBtn.type = 'button';
      zoomBtn.textContent = 'Open Fullscreen Cam';
      zoomBtn.style.cssText =
        'margin-top:6px;width:100%;padding:4px 8px;border-radius:6px;background:#0ea5e9;color:#020617;font-size:0.6875rem;font-weight:700;cursor:pointer;border:none;';
      zoomBtn.addEventListener('click', () => {
        onZoomCameraRef.current(cam);
      });
      popupContainer.appendChild(zoomBtn);

      marker.bindPopup(popupContainer).addTo(group);
    }

    // 4. Summit / Pass Benchmarks (inline SVG/HTML pill DivIcon)
    for (const pass of PASS_ELEVATION_BENCHMARKS) {
      const level = passLevelsByPassId[pass.id] ?? 'UNKNOWN';
      const weather = passWeatherByPassId[pass.id];
      L.marker([pass.coords.lat, pass.coords.lon], {
        icon: createPassDivIcon(pass.highway, level, weather?.tempF ?? null),
        zIndexOffset: 500,
      })
        .bindPopup(
          `<div style="min-width:175px">
            <div style="font-weight:800;font-size:0.8125rem">${escapeHtml(pass.name)} (${pass.elevationFt.toLocaleString()} ft)</div>
            <div style="font-size:0.6875rem;color:#7dd3fc;margin-top:2px">${escapeHtml(pass.highway)} • Chain Control: ${escapeHtml(level)}</div>
            <div style="font-size:0.6875rem;color:#cbd5e1;margin-top:3px">${
              weather?.tempF != null
                ? `${weather.tempF}°F • Wind ${escapeHtml(weather.windSpeed)} • ${escapeHtml(weather.shortForecast)}`
                : 'Live NOAA summit station'
            }</div>
          </div>`,
        )
        .addTo(group);
    }
  }, [
    corridors,
    cameras,
    passLevelsByPassId,
    passWeatherByPassId,
    resortStatuses,
    selectedResortId,
    cameraRefreshBucket,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const key = focusedCorridorId ?? 'all';
    const bounds = CORRIDOR_BOUNDS[key];
    try {
      map.fitBounds(bounds, { padding: [24, 24] });
    } catch {
      // Safe no-op in headless/jsdom 0x0 containers
    }
  }, [focusedCorridorId]);

  const maxElevation = 9000;

  return (
    <section
      aria-label="Interactive Tahoe Corridor Map and Pass Elevations"
      className="space-y-4"
    >
      {/* Corridor Quick-Focus Bar + Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-3">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <Layers className="h-4 w-4 text-sky-400 shrink-0 mr-1" />
          {(
            [
              { id: null, label: 'All Passes' },
              { id: 'i80', label: 'I-80 / SR-267' },
              { id: 'us50', label: 'US-50 Echo' },
              { id: 'sr88', label: 'SR-88 Carson' },
              { id: 'sr89', label: 'SR-89 Emerald Bay' },
            ] as const
          ).map((btn) => {
            const active = focusedCorridorId === btn.id;
            return (
              <button
                key={btn.label}
                type="button"
                onClick={() => onFocusCorridor(btn.id)}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                  active
                    ? 'border-sky-400 bg-sky-500 text-slate-950'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        {/* Chain Color Legend */}
        <div className="flex items-center gap-2.5 text-[0.6875rem] text-slate-300">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            R-0
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            R-1
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
            R-2
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
            R-3 / Closed
          </span>
        </div>
      </div>

      {/* Main Layout: Interactive Map + Pass Elevation Comparison Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 overflow-hidden rounded-xl border border-slate-800 bg-slate-900 shadow-lg">
          <div
            ref={containerRef}
            data-testid="tahoe-leaflet-map"
            className="h-[370px] sm:h-[440px] w-full"
          />
        </div>

        {/* Pass Elevation Comparison Chart */}
        <div
          data-testid="pass-elevation-chart"
          className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900/90 p-4 space-y-3.5"
        >
          <div>
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-white">
              <Mountain className="h-4 w-4 text-sky-400" />
              Sierra Pass Elevation Comparison
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Higher summits catch snow earlier and experience stronger ridge winds.
              Tap any pass to focus the map.
            </p>
          </div>

          <div className="space-y-3">
            {PASS_ELEVATION_BENCHMARKS.map((pass) => {
              const level = passLevelsByPassId[pass.id] ?? 'UNKNOWN';
              const weather = passWeatherByPassId[pass.id];
              const pct = Math.min(
                100,
                Math.round((pass.elevationFt / maxElevation) * 100),
              );
              const barColor =
                level === 'R-0'
                  ? 'from-sky-500 to-emerald-400'
                  : level === 'UNKNOWN'
                    ? 'from-slate-600 to-slate-400'
                    : level === 'R-1'
                    ? 'from-amber-500 to-amber-300'
                    : level === 'R-2'
                      ? 'from-orange-600 to-orange-400'
                      : 'from-red-600 to-rose-400';

              return (
                <button
                  key={pass.id}
                  type="button"
                  onClick={() => {
                    onFocusCorridor(pass.corridorId);
                    mapRef.current?.setView(
                      [pass.coords.lat, pass.coords.lon],
                      11,
                    );
                  }}
                  className="block w-full rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-left hover:border-sky-400/50 transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-extrabold text-sky-300 mr-1.5">
                        {pass.highway}
                      </span>
                      <span className="text-xs font-bold text-white">
                        {pass.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-extrabold text-slate-200 tabular-nums">
                        {pass.elevationFt.toLocaleString()} ft
                      </span>
                      <ChainBadge level={level} size="sm" />
                    </div>
                  </div>

                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full bg-gradient-to-r ${barColor}`}
                    />
                  </div>

                  <div className="mt-1.5 flex items-center justify-between text-[0.6875rem] text-slate-400">
                    <span>
                      {weather?.tempF != null
                        ? `${weather.tempF}°F • ${weather.shortForecast}`
                        : 'NOAA Summit Point'}
                    </span>
                    <span>
                      {weather?.windSpeed && weather.windSpeed !== '--'
                        ? `Wind ${weather.windSpeed}`
                        : ''}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
