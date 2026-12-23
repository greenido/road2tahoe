import { beforeEach, describe, expect, it, vi } from 'vitest';
import SW_SOURCE from '../public/sw.js?raw';
import { RESORTS } from '../src/data/resorts';
import { sharePageName } from '../src/lib/sharePages';

/**
 * Runs public/sw.js in a sandbox with fake Cache Storage, fetch and clients,
 * the way a browser would load it from https://example.com/road-2-tahoe/sw.js.
 */
const SW_URL = 'https://example.com/road-2-tahoe/sw.js';
const abs = (path: string) => new URL(path, SW_URL).href;
const urlOf = (input: unknown) =>
  abs(typeof input === 'string' ? input : String((input as { url: string }).url));

const INDEX_HTML = `<!doctype html><html><head>
<script type="module" crossorigin src="./assets/index-abc123.js"></script>
<link rel="stylesheet" crossorigin href="./assets/index-def456.css">
</head><body><div id="root"></div></body></html>`;

class FakeCache {
  store = new Map<string, Response>();
  matchOptions: unknown[] = [];
  constructor(private readonly network: (input: unknown) => Promise<Response>) {}
  async addAll(requests: string[]) {
    for (const request of requests) {
      const response = await this.network(abs(request));
      if (!response.ok) throw new TypeError(`addAll: ${request} answered ${response.status}`);
      this.store.set(abs(request), response);
    }
  }
  async add(request: string) {
    await this.addAll([request]);
  }
  async put(request: unknown, response: Response) {
    this.store.set(urlOf(request), response);
  }
  async match(request: unknown, options?: unknown) {
    this.matchOptions.push(options);
    return this.store.get(urlOf(request))?.clone();
  }
}

function loadServiceWorker() {
  const routes = new Map<string, () => Response>([
    [abs('./'), () => new Response(INDEX_HTML)],
    [abs('./index.html'), () => new Response(INDEX_HTML)],
    [abs('./manifest.webmanifest'), () => new Response('{"name":"Road 2 Tahoe"}')],
    [abs('./icons/icon.svg'), () => new Response('<svg/>')],
    [abs('./icons/icon-192.png'), () => new Response('png')],
    [abs('./assets/index-abc123.js'), () => new Response('import("./MapTab-xyz789.js")')],
    [abs('./assets/MapTab-xyz789.js'), () => new Response('export const MapTab = 1')],
    [abs('./assets/index-def456.css'), () => new Response('body{}')],
  ]);
  let offline = false;
  const network = vi.fn(async (input: unknown, _init?: RequestInit) => {
    if (offline) throw new TypeError('Failed to fetch');
    const route = routes.get(urlOf(input));
    return route ? route() : new Response('not found', { status: 404 });
  });

  const cacheMap = new Map<string, FakeCache>();
  const caches = {
    open: vi.fn(async (name: string) => {
      if (!cacheMap.has(name)) cacheMap.set(name, new FakeCache(network));
      return cacheMap.get(name)!;
    }),
    keys: async () => [...cacheMap.keys()],
    delete: vi.fn(async (name: string) => cacheMap.delete(name)),
    match: async (request: unknown, options?: unknown) => {
      for (const cache of cacheMap.values()) {
        const hit = await cache.match(request, options);
        if (hit) return hit;
      }
      return undefined;
    },
  };

  const listeners = new Map<string, (event: unknown) => void>();
  const self = {
    location: new URL(SW_URL),
    addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
  };
  // The worker's globals are parameters here, so it never sees the test's own fetch or caches.
  new Function('self', 'caches', 'fetch', 'Response', 'URL', SW_SOURCE)(
    self,
    caches,
    network,
    Response,
    URL,
  );

  async function lifecycle(type: 'install' | 'activate') {
    const pending: Promise<unknown>[] = [];
    listeners.get(type)!({ waitUntil: (p: Promise<unknown>) => pending.push(p) });
    await Promise.all(pending);
  }

  /** Dispatches a fetch event; returns the response, or null when the SW stays out of it. */
  async function request(url: string, init: { mode?: string; method?: string } = {}) {
    let responded = null as Promise<Response> | null;
    const background: Promise<unknown>[] = [];
    listeners.get('fetch')!({
      request: { url: abs(url), method: init.method ?? 'GET', mode: init.mode ?? 'cors' },
      respondWith: (p: Promise<Response>) => {
        responded = p;
      },
      waitUntil: (p: Promise<unknown>) => background.push(p),
    });
    const response = responded ? await responded : null;
    await Promise.all(background);
    return { response, background };
  }

  return {
    self,
    caches,
    network,
    routes,
    shell: () => cacheMap.get('r2t-shell-v1')!,
    setOffline: (value: boolean) => {
      offline = value;
    },
    lifecycle,
    request,
  };
}

let sw: ReturnType<typeof loadServiceWorker>;

beforeEach(() => {
  sw = loadServiceWorker();
});

describe('Service worker install', () => {
  it('pre-caches the app shell, the bundles index.html points at, and their lazy chunks', async () => {
    await sw.lifecycle('install');
    expect([...sw.shell().store.keys()].sort()).toEqual(
      [
        './',
        './index.html',
        './manifest.webmanifest',
        './icons/icon.svg',
        './icons/icon-192.png',
        './assets/index-abc123.js',
        './assets/index-def456.css',
        './assets/MapTab-xyz789.js',
      ]
        .map(abs)
        .sort(),
    );
    // index.html is read fresh, not from the HTTP cache, to find the current bundles
    expect(sw.network).toHaveBeenCalledWith('./index.html', { cache: 'no-store' });
    expect(sw.self.skipWaiting).toHaveBeenCalled();
  });

  it('fails the install (keeping the old worker) when a shell file is missing', async () => {
    sw.routes.delete(abs('./icons/icon-192.png'));
    await expect(sw.lifecycle('install')).rejects.toThrow(/icon-192/);
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
  });

  it('still installs when a lazy chunk is missing (the map just needs signal)', async () => {
    sw.routes.delete(abs('./assets/MapTab-xyz789.js'));
    await sw.lifecycle('install');
    expect(sw.shell().store.has(abs('./assets/index-abc123.js'))).toBe(true);
    expect(sw.self.skipWaiting).toHaveBeenCalled();
  });
});

describe('Service worker activate', () => {
  it('deletes older Road 2 Tahoe caches only, then takes control', async () => {
    await sw.caches.open('r2t-shell-v0');
    await sw.caches.open('r2t-something-else');
    await sw.caches.open('another-app-cache');
    await sw.caches.open('r2t-shell-v1');

    await sw.lifecycle('activate');

    expect((await sw.caches.keys()).sort()).toEqual(['another-app-cache', 'r2t-shell-v1']);
    expect(sw.self.clients.claim).toHaveBeenCalled();
  });
});

describe('Opening the app (navigation)', () => {
  beforeEach(async () => {
    await sw.lifecycle('install');
  });

  it('uses the network first so a new deploy shows up right away', async () => {
    sw.routes.set(abs('./'), () => new Response('<html>new deploy</html>'));
    const { response } = await sw.request('./', { mode: 'navigate' });
    expect(await response!.text()).toBe('<html>new deploy</html>');
    // ...and that becomes the offline copy
    const cached = await sw.shell().match('./index.html');
    expect(await cached!.text()).toBe('<html>new deploy</html>');
  });

  const NEW_HTML = INDEX_HTML.replaceAll('abc123', 'new111');

  it('saves a new deploy with its lazy chunks, so the map works offline after an update', async () => {
    sw.routes.set(abs('./'), () => new Response(NEW_HTML));
    sw.routes.set(abs('./assets/index-new111.js'), () => new Response('import("./MapTab-new222.js")'));
    sw.routes.set(abs('./assets/MapTab-new222.js'), () => new Response('new map'));
    await sw.request('./', { mode: 'navigate' });

    sw.setOffline(true);
    const page = await sw.request('./', { mode: 'navigate' });
    expect(await page.response!.text()).toBe(NEW_HTML);
    const map = await sw.request('./assets/MapTab-new222.js');
    expect(await map.response!.text()).toBe('new map');
  });

  it('keeps the old offline copy when the new bundles could not be saved', async () => {
    sw.routes.set(abs('./'), () => new Response(NEW_HTML)); // its index-new111.js answers 404
    const { response } = await sw.request('./', { mode: 'navigate' });
    expect(await response!.text()).toBe(NEW_HTML);

    sw.setOffline(true);
    const offline = await sw.request('./', { mode: 'navigate' });
    expect(await offline.response!.text()).toBe(INDEX_HTML);
  });

  it('does not download bundles it already has', async () => {
    sw.network.mockClear();
    await sw.request('./', { mode: 'navigate' });
    expect(sw.network).toHaveBeenCalledTimes(1);
  });

  it('falls back to the cached shell with no signal', async () => {
    sw.setOffline(true);
    const { response } = await sw.request('./?tab=prep', { mode: 'navigate' });
    expect(await response!.text()).toBe(INDEX_HTML);
  });

  it('never replaces the offline shell with an error page', async () => {
    sw.routes.set(abs('./'), () => new Response('Bad gateway', { status: 502 }));
    const { response } = await sw.request('./', { mode: 'navigate' });
    expect(response!.status).toBe(502);

    sw.setOffline(true);
    const offline = await sw.request('./', { mode: 'navigate' });
    expect(await offline.response!.text()).toBe(INDEX_HTML);
  });

  it('returns a network error when offline with nothing cached', async () => {
    const fresh = loadServiceWorker();
    fresh.setOffline(true);
    const { response } = await fresh.request('./', { mode: 'navigate' });
    expect(response!.type).toBe('error');
  });
});

describe('Opening a shared link', () => {
  beforeEach(async () => {
    await sw.lifecycle('install');
    sw.network.mockClear();
  });

  it.each(
    RESORTS.flatMap((r) => (['to_tahoe', 'home'] as const).map((dir) => [sharePageName(r.id, dir), r.id, dir])),
  )('%s goes straight to the app, even with no signal', async (page, resort, dir) => {
    sw.setOffline(true);
    const { response } = await sw.request(`./${page}`, { mode: 'navigate' });
    expect(response!.headers.get('location')).toBe(abs(`./?resort=${resort}&dir=${dir}`));
    expect(sw.network).not.toHaveBeenCalled();
  });

  it('never replaces the offline copy of the app', async () => {
    await sw.request('./to-palisades.html', { mode: 'navigate' });
    expect(await (await sw.shell().match('./index.html'))!.text()).toBe(INDEX_HTML);
  });
});

describe('App files (assets)', () => {
  beforeEach(async () => {
    await sw.lifecycle('install');
    sw.network.mockClear();
    sw.shell().matchOptions = [];
  });

  it('serves hashed bundles from the cache without touching the network', async () => {
    const { response } = await sw.request('./assets/index-abc123.js');
    expect(await response!.text()).toBe('import("./MapTab-xyz789.js")');
    expect(sw.network).not.toHaveBeenCalled();
  });

  it('matches cached files ignoring Vary (bundles load with crossorigin)', async () => {
    await sw.request('./assets/index-def456.css');
    expect(sw.shell().matchOptions).toEqual([{ ignoreVary: true }]);
  });

  it('serves other cached files at once and refreshes them in the background', async () => {
    sw.routes.set(abs('./manifest.webmanifest'), () => new Response('{"name":"v2"}'));
    const { response, background } = await sw.request('./manifest.webmanifest');
    expect(await response!.text()).toBe('{"name":"Road 2 Tahoe"}');
    expect(background).toHaveLength(1);
    const updated = await sw.shell().match('./manifest.webmanifest');
    expect(await updated!.text()).toBe('{"name":"v2"}');
  });

  it('fetches and caches a file it has not seen, but not a failed one', async () => {
    sw.routes.set(abs('./assets/chunk-new.js'), () => new Response('chunk'));
    const ok = await sw.request('./assets/chunk-new.js');
    expect(await ok.response!.text()).toBe('chunk');
    expect(sw.shell().store.has(abs('./assets/chunk-new.js'))).toBe(true);

    const missing = await sw.request('./assets/gone.js');
    expect(missing.response!.status).toBe(404);
    expect(sw.shell().store.has(abs('./assets/gone.js'))).toBe(false);
  });

  it('returns a network error for an uncached file when offline', async () => {
    sw.setOffline(true);
    const { response } = await sw.request('./assets/never-seen.js');
    expect(response!.type).toBe('error');
  });
});

describe('Requests the service worker must not touch', () => {
  it.each([
    'https://cwwp2.dot.ca.gov/data/d3/cc/ccStatusD03.json',
    'https://api.weather.gov/alerts/active?area=CA',
    'https://tile.openstreetmap.org/10/170/395.png',
  ])('leaves live data alone: %s', async (url) => {
    const { response } = await sw.request(url);
    expect(response).toBeNull();
  });

  it('leaves non-GET requests alone', async () => {
    const { response } = await sw.request('./api/anything', { method: 'POST' });
    expect(response).toBeNull();
  });
});
