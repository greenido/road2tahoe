import { describe, expect, it } from 'vitest';
import { RESORTS } from '../src/data/resorts';
import { buildShareUrl, parseSharedTrip } from '../src/lib/share';
import { allSharePages, APP_PREVIEW, previewTags, SITE_URL } from '../src/lib/sharePages';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const meta = (doc: Document, key: string) =>
  doc.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute('content') ?? null;
const pages = allSharePages();

describe('Link preview pages', () => {
  it('exist for the link the share button makes, for every resort and direction', () => {
    const names = pages.map((p) => p.fileName);
    expect(new Set(names).size).toBe(RESORTS.length * 2);
    for (const { id } of RESORTS) {
      for (const dir of ['to_tahoe', 'home'] as const) {
        const url = buildShareUrl({ resort: id, dir }, SITE_URL);
        expect(names).toContain(url.slice(SITE_URL.length));
      }
    }
  });

  it.each(pages.map((p) => [p.fileName, p.source]))('%s opens the app on that trip', (fileName, source) => {
    const doc = parse(source);
    const target = /location\.replace\("([^"]+)"\)/.exec(source)![1];
    // The link for browsers without scripts goes to the same place
    expect(doc.querySelector('a')!.getAttribute('href')).toBe(target);

    const trip = parseSharedTrip(new URL(target, SITE_URL).search);
    expect(trip.resort).toBeDefined();
    // Always stated, or a reader set to "Heading home" would see it reversed
    expect(trip.dir).toBeDefined();
    expect(buildShareUrl({ resort: trip.resort!, dir: trip.dir! }, SITE_URL)).toBe(SITE_URL + fileName);
    expect(meta(doc, 'og:url')).toBe(SITE_URL + fileName);
  });

  it('name the resort and the way you are going', () => {
    const title = (name: string) =>
      meta(parse(pages.find((p) => p.fileName === name)!.source), 'og:title');
    expect(title('to-sugar-bowl.html')).toBe('Road to Sugar Bowl');
    expect(title('home-from-sugar-bowl.html')).toBe('Drive home from Sugar Bowl');
  });

  it('never claim current conditions, which would be stale in a chat', () => {
    for (const { source } of pages) {
      const doc = parse(source);
      const text = `${meta(doc, 'og:title')} ${meta(doc, 'og:description')}`;
      expect(text).not.toMatch(/\bR-[0-3]\b|\bopen\b|\bclosed\b|\bclear\b/i);
    }
  });

  it('use a full image address, which chat apps require, and escape text', () => {
    const doc = parse(previewTags(APP_PREVIEW));
    expect(meta(doc, 'og:image')).toBe('https://greenido.github.io/road2tahoe/preview.jpg');
    expect(meta(doc, 'twitter:card')).toBe('summary_large_image');
    const odd = previewTags({ title: 'A "B" & <C>', description: '', path: '' });
    expect(odd).toContain('content="A &quot;B&quot; &amp; &lt;C&gt;"');
  });
});
