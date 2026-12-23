import { RESORTS } from '../data/resorts';
import type { Resort, ResortId, TripDirection } from '../types/tahoe';

/**
 * One small page per resort and direction, written at build time. Chat apps
 * read a link's preview from its HTML without running the app, and a static
 * site answers `?resort=…` with the same HTML for every resort. People who
 * open the page are sent straight on to the app.
 *
 * Previews never mention current conditions: they are cached for days.
 */

/** Where the site is published: preview images need a full address. */
export const SITE_URL = 'https://greenido.github.io/road2tahoe/';

const SITE_NAME = 'Road 2 Tahoe';
const DIRECTIONS: TripDirection[] = ['to_tahoe', 'home'];

/** e.g. `to-sugar-bowl.html`. public/sw.js reads these names back. */
export function sharePageName(resort: ResortId, dir: TripDirection): string {
  return `${dir === 'home' ? 'home-from' : 'to'}-${resort.replaceAll('_', '-')}.html`;
}

interface Preview {
  title: string;
  description: string;
  /** Relative to the site root. */
  path: string;
}

export const APP_PREVIEW: Preview = {
  title: 'Road 2 Tahoe — chain controls, webcams and drive times',
  description:
    'See which pass is open to your car: live Caltrans chain controls, Sierra webcams and the snow forecast for I-80, US-50, SR-88 and SR-89.',
  path: '',
};

function routePreview(resort: Resort, dir: TripDirection): Preview {
  return {
    title: dir === 'home' ? `Drive home from ${resort.name}` : `Road to ${resort.name}`,
    description: `Check live chain controls for your car, webcams and drive time ${
      dir === 'home' ? 'before you leave' : `via ${resort.primary.via}`
    }.`,
    path: sharePageName(resort.id, dir),
  };
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function previewTags({ title, description, path }: Preview): string {
  const tags: Array<['property' | 'name', string, string]> = [
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', SITE_NAME],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', SITE_URL + path],
    ['property', 'og:image', `${SITE_URL}preview.jpg`],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['property', 'og:image:alt', 'A night road winding through snowy Sierra peaks to Lake Tahoe'],
    ['name', 'twitter:card', 'summary_large_image'],
  ];
  return tags
    .map(([kind, key, value]) => `<meta ${kind}="${key}" content="${escapeHtml(value)}" />`)
    .join('\n    ');
}

function sharePageHtml(resort: Resort, dir: TripDirection): string {
  const preview = routePreview(resort, dir);
  const target = `./?resort=${resort.id}&dir=${dir}`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(preview.title)} | ${SITE_NAME}</title>
    <meta name="description" content="${escapeHtml(preview.description)}" />
    ${previewTags(preview)}
    <script>location.replace(${JSON.stringify(target)});</script>
  </head>
  <body style="background:#020617;color:#f1f5f9;font-family:system-ui,sans-serif">
    <p><a style="color:#7dd3fc" href="${escapeHtml(target)}">Open ${escapeHtml(preview.title)}</a></p>
  </body>
</html>
`;
}

export function allSharePages(): { fileName: string; source: string }[] {
  return RESORTS.flatMap((resort) =>
    DIRECTIONS.map((dir) => ({
      fileName: sharePageName(resort.id, dir),
      source: sharePageHtml(resort, dir),
    })),
  );
}
