# Road 2 Tahoe

<p align="center">
  <img src="docs/images/hero.svg" alt="Road 2 Tahoe — a night road winding through snowy Sierra peaks to Lake Tahoe" width="100%">
</p>

Fast, mobile-first road conditions, live **Caltrans CWWP2** chain controls & Sierra webcams, **NOAA / NWS** mountain pass weather, and personal vehicle traction verdicts for Bay Area & NorCal drivers heading to Lake Tahoe.

**100% client-side static SPA — zero API keys, zero backend servers required.** Configured with `base: './'` in `vite.config.ts` and inline SVG Leaflet markers so the exact same `dist/` bundle works at:
- Local MAMP: `http://localhost:8888/road-2-tahoe/dist/` (or `/Applications/MAMP/htdocs/road-2-tahoe/dist/index.html`)
- GitHub Pages subpath: `https://greenido.github.io/road2tahoe/`
- Root domain `/` or Vite dev server `http://localhost:5173/`

---

## Screenshots

<table>
  <tr>
    <td width="68%" valign="top"><img src="docs/images/screenshot-desktop.png" alt="Desktop: Routes tab comparing I-80, US-50 and SR-89 with the easiest pass right now, chain status, summit weather and Caltrans message signs"></td>
    <td width="32%" valign="top"><img src="docs/images/screenshot-mobile.png" alt="Mobile: Routes tab with the easiest pass card, per-corridor chain status and bottom tab bar"></td>
  </tr>
  <tr>
    <td align="center"><sub>Desktop — corridor comparison with live chain controls, summit weather &amp; CMS signs</sub></td>
    <td align="center"><sub>Mobile — easiest pass for your car, one thumb away</sub></td>
  </tr>
</table>

---

## Features (v1)

1. **Slim Mobile Sticky Header (`<110px`):**
   - **Origin Selector:** Los Altos, San Jose, San Mateo, San Francisco, San Rafael, Oakland, Walnut Creek, Sacramento and Davis, plus **my location** (GPS) and a saved **Home** (`localStorage` persisted). First-time visitors are asked where they start instead of getting a default city.
   - **Vehicle & Traction Quick-Picker:** `2WD`, `2WD + M+S Snow Tires`, `AWD/4WD`, `AWD/4WD + M+S Snow Tires` + `Carrying Chains` toggle (`localStorage` persisted). First-time visitors are asked what they drive; until then, roads under chain controls show `PICK CAR` instead of a guess.
   - **Live vs. Simulator Badge + Manual Refresh:** Unmistakable `LIVE` vs `SIM` status pill and real `America/Los_Angeles` (`PST`/`PDT`) sync timestamp.
2. **Routes Tab (Default):**
   - Side-by-side corridor comparison (on phones each pass folds to its status, with the pass on your suggested route open; tap one to open it) for:
     - **I-80 Donner Pass (`7,259 ft`)** + **SR-267 Brockway Summit (`7,199 ft` — Northstar)** & **SR-89 North (`6,246 ft` — Palisades Tahoe / Sugar Bowl / Boreal)**
     - **US-50 Echo Summit (`7,382 ft`)** — Heavenly, Sierra-at-Tahoe, South Lake Tahoe
     - **SR-88 Carson Pass / Spur (`8,574 ft`)** — Kirkwood, with prominent winter GPS trap warning to avoid the unplowed **Mormon Emigrant Trail** (routes safely via Jackson & Pine Grove)
     - **SR-89 Emerald Bay / West Shore (`6,800 ft`)** — Tahoe City ↔ Emerald Bay ↔ Meyers / Luther Pass connector & avalanche chute visibility
   - Instant vehicle eligibility verdict (`GO`, `CARRY CHAINS`, `INSTALL CHAINS`, `TURN BACK`, `ROAD CLOSED`, or `NO DATA` when a feed failed or the data is over 20 minutes old), condition-adjusted drive time & mileage (chain delays, lane work, holds and spinouts read from Caltrans overhead signs, and typical traffic for your departure time), live summit weather, overhead CMS highway signs for your direction of travel (closures and delays first, then chain controls and ice; safety campaigns and travel times last), inline summit webcam preview, and 1-tap **Google Maps**, **Apple Maps** & **Waze** launch.
   - **Resort picker** (Palisades, Alpine, Northstar, Sugar Bowl, Boreal, Homewood, Heavenly, Sierra-at-Tahoe, Kirkwood): main + backup route to the lot, last-stretch chain status (e.g. SR-267 for Northstar), drive time to the lot, official snow-report link, and color-coded map pins. The backup is suggested when it is better for your car.
   - **Pass status for your car** overview of every pass (no ranking until you pick a resort, since each pass ends somewhere different), and a **To Tahoe / Heading home** toggle that uses the matching direction's chain controls and reverses navigation.
   - **When to leave:** a 7-day strip per pass from the NWS gridpoint forecast (snow level vs. summit elevation, snowfall, 50+ mph gusts) with plain advice such as "Snow likely at Donner Summit from Fri 7 PM — leave Los Altos by about Fri 4 PM" or "Expected to ease around Sat 10 AM". Narrows to your resort's roads once one is picked; NWS alerts show when they start and end.
   - **Leaving later?** Pick a departure time (more than an hour out) and verdicts switch from today's chain controls to the snow forecast for when you cross the pass (`SNOW LIKELY`, `SNOW POSSIBLE`, `NO SNOW DUE`, or `NO FORECAST` past about 7 days), still flagging roads that are closed or under controls now. Drive times leave out today's signs and lane work, and add typical traffic for then: Friday-afternoon getaway, Saturday-morning ski rush, the Sunday drive home, and MLK / Presidents' Day / Thanksgiving / holiday-week peaks. It's a typical-traffic model, not live traffic; Google Maps and Waze are one tap away for that.
   - **Best time to leave:** with a resort picked, the app compares every hour from 5 AM to 9 PM (the next 24 hours, or the day you picked) using the same snow forecast and typical traffic, and offers a better time one tap away when it avoids likely snow or saves at least 15 minutes. No suggestion without a forecast, or while the road is closed.
   - **Share a route:** the share button on the resort card sends a link such as `to-palisades.html` or `home-from-palisades.html` that opens the same resort and direction, with its own title and picture in chat apps. Those pages are written at build time (`src/lib/sharePages.ts`) and never mention current conditions, since previews are cached; older `?resort=…&dir=…` links still work. It never includes your car, start point or location.
   - **Installable & offline-ready:** add to the home screen; the app shell is cached by a service worker and the last good sync is kept on the device (clearly labeled with its age) for Sierra dead zones. The map (Leaflet) loads only when you open the Map tab, so the app starts faster on weak signal, and is still pre-cached for offline use, including after each new deploy. If it can't load, the rest of the app keeps working.
3. **Cams Tab:**
   - Corridor-filtered live Caltrans snow-zone & summit webcams ordered by elevation/milepost, 60-second cache-busted auto-refresh countdown, graceful offline-camera fallback, and tap-to-zoom lightbox modal with prior-frame comparison.
4. **Map Tab:**
   - Interactive **Leaflet** topographic corridor map (color-coded by live/simulated chain status, summit pills, resort pins, clickable live camera popups) + **Sierra Pass Elevation Comparison Chart** (`Donner 7,259 ft`, `Brockway 7,199 ft`, `Echo 7,382 ft`, `Carson Pass 8,574 ft`, `Emerald Bay 6,800 ft`).
5. **Prep & Simulator Tab:**
   - **Storm Simulator** (`Live Caltrans + NOAA/NWS` vs `R-1 Light Snow`, `R-2 Major Sierra Storm`, `R-3 Blizzard & Pass Closures`) with a high-contrast global warning banner across all tabs whenever active, California `R-1 / R-2 / R-3` legal chain rules (`CVC § 27459`), and a persistent `localStorage` **Sierra Winter Trunk Checklist**.

---

## Live Public Data Feeds (CORS-Enabled, Zero API Keys)

- **Caltrans CWWP2 (Districts 3, 4 & 10):**
  - Chain Controls: `ccStatusD03.json`, `ccStatusD10.json`
  - Highway Webcams: `cctvStatusD03.json`, `cctvStatusD10.json` (the list, once a day; images are always live)
  - Changeable Message Signs: `cmsStatusD03.json`, `cmsStatusD10.json`
  - Active 10-97 Lane & Mainline Closures: `lcsStatusD03.json`, `lcsStatusD10.json`
- **NOAA / National Weather Service (`https://api.weather.gov`):**
  - Active CA Sierra winter weather alerts (`/alerts/active?area=CA`)
  - Summit point & grid forecasts for Donner Summit, Brockway Summit, Echo Summit, Carson Pass, and Emerald Bay
  - Raw gridpoint data (`/gridpoints/{wfo}/{x},{y}`: snow level, snowfall, gusts) for the When to leave planner, pulled every 30 minutes

---

## Quick Start (local)

```bash
cd /Applications/MAMP/htdocs/road-2-tahoe
npm install

# Vite dev server with HMR at http://localhost:5173
npm run dev

# TypeScript checks and the Vitest + React Testing Library suite
npm run typecheck
npm test

# Nightly contract check against the real Caltrans and NWS feeds
npm run test:live

# Production static bundle into ./dist
npm run build
```

`dist/` is build output and is not committed. After `npm run build`, MAMP can serve it directly, since asset paths are relative (`base: './'`):
- `http://localhost:8888/road-2-tahoe/dist/` (or `http://localhost/road-2-tahoe/dist/`, depending on your MAMP Apache port)

---

## Deploy (`https://greenido.github.io/road2tahoe/`)

Every push to `main` deploys through GitHub Actions (`.github/workflows/deploy-pages.yml`): `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, then `dist/` is published to GitHub Pages. Pull requests run the same checks in `ci.yml`, and `live-feeds.yml` runs the live feed contract check every morning.
