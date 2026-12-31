import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseVenueNowPayload } from '@/domain/venue-now';
import { hydrateVenueNow } from '@/lib/venue-now-client';

const distRoot = path.resolve(process.cwd(), 'dist');
const built = fs.existsSync(path.join(distRoot, 'zwembad'));

function page(route: string): string {
  return fs.readFileSync(path.join(distRoot, route, 'index.html'), 'utf-8');
}

const PAYLOAD = /<script type="application\/json" id="venue-now-data">([\s\S]*?)<\/script>/;

/** The module scripts of a page that read the venue-now payload, with their static imports. */
function venueNowBundle(html: string): string[] {
  const sources = [...html.matchAll(/<script type="module" src="(\/_astro\/[^"]+\.js)"/g)].map((m) => m[1]);
  const entries = sources.filter((src) =>
    fs.readFileSync(path.join(distRoot, src), 'utf-8').includes('venue-now-data')
  );
  const files = new Set(entries.map((src) => path.join(distRoot, src)));
  for (const file of files) {
    const code = fs.readFileSync(file, 'utf-8');
    for (const match of code.matchAll(/(?:from|import)\s*"(\.\/[^"]+\.js)"/g)) {
      files.add(path.join(path.dirname(file), match[1]));
    }
  }
  return [...files];
}

describe.skipIf(!built)('venue page "now" markup', () => {
  const marnix = () => page('zwembad/amsterdam/het-marnix-amsterdam');

  it('reserves an empty badge line for the browser to fill', () => {
    const badge = marnix().match(/<div data-venue-now-badge[^>]*class="([^"]*)"[^>]*>\s*<\/div>/);
    expect(badge?.[1].split(' ')).toContain('min-h-[28px]');
  });

  it('keeps the holiday banner slot hidden inside the timetable section', () => {
    expect(marnix()).toMatch(/<section id="banenzwemmen"[^>]*>\s*<div data-venue-now-banner role="status" hidden/);
  });

  it('embeds a valid payload', () => {
    const payload = parseVenueNowPayload(marnix().match(PAYLOAD)?.[1] ?? null);
    expect(payload?.slots.length).toBeGreaterThan(0);
  });

  it('loads a shared script of at most 3 KB gzipped', () => {
    const files = venueNowBundle(marnix());
    expect(files.length).toBeGreaterThan(0);
    const bytes = files.reduce((sum, file) => sum + zlib.gzipSync(fs.readFileSync(file)).length, 0);
    expect(bytes).toBeLessThanOrEqual(3072);
  });

  it('shows a season note and no payload for an unverified outdoor pool', () => {
    const html = page('zwembad/amsterdam/flevoparkbad-amsterdam');
    expect(html).toContain('Seizoensbad — check de website voor openingsdatum en tijden');
    expect(html).not.toContain('id="venue-now-data"');
    expect(html).not.toContain('data-venue-now-badge');
  });

  it('emits no payload for open water and shows its Zwemwater.nl warning', () => {
    const html = page('zwembad/rotterdam/kralinger-esch');
    expect(html).not.toContain('id="venue-now-data"');
    expect(html).toContain('Zwemwater.nl meldde op ');
  });
});

interface FakeSlot {
  textContent: string;
  hidden: boolean;
  classList: { add: (...names: string[]) => void };
}
const slot = (): FakeSlot => ({ textContent: '', hidden: true, classList: { add: () => undefined } });

function fakeDocument(payload: string | null, badge: FakeSlot | null, banner: FakeSlot | null): Document {
  return {
    getElementById: () => (payload === null ? null : { textContent: payload }),
    querySelector: (selector: string) => (selector.includes('badge') ? badge : banner),
  } as unknown as Document;
}

describe('hydrateVenueNow', () => {
  const payload = JSON.stringify({
    slots: [{ day: 3, start: '07:00', end: '09:00', label: 'Banen' }],
    verifiedAt: null,
    region: 'noord',
    vacations: [{ name: 'Herfstvakantie', from: '2026-10-17', to: '2026-10-25' }],
    holidays: [],
  });
  const wednesdayMorning = new Date('2026-10-21T06:15:00Z');

  it('fills the badge and reveals the vacation banner', () => {
    const badge = slot();
    const banner = slot();
    hydrateVenueNow(fakeDocument(payload, badge, banner), wednesdayMorning);
    expect(badge.textContent).toBe('Waarschijnlijk open tot 09:00 — check de website');
    expect(banner.textContent).toContain('Herfstvakantie');
    expect(banner.hidden).toBe(false);
  });

  it('does nothing without a valid payload or slots', () => {
    const badge = slot();
    hydrateVenueNow(fakeDocument('{}', badge, null), wednesdayMorning);
    expect(badge.textContent).toBe('');
    expect(() => hydrateVenueNow(fakeDocument(payload, null, null), wednesdayMorning)).not.toThrow();
    expect(() => hydrateVenueNow(fakeDocument(null, null, null), wednesdayMorning)).not.toThrow();
  });
});

describe.skipIf(!built)('open-water Zwemwater.nl claims', () => {
  const emptyGrid = /<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">\s*<\/div>/;

  it('claims no Zwemwater.nl registration or source for a venue without its metadata', () => {
    const html = page('zwembad/amsterdam/gaasperplas-open-water');

    expect(html).not.toContain('id="zwemwater-dossier"');
    expect(html).not.toContain('Geregistreerd op Zwemwater.nl');
    expect(html).not.toContain('Officiële zwemwaterlocatie');
    expect(html).not.toContain('Officiële Zwemwater.nl Locatie');
    expect(html).not.toContain('met gegevens van Zwemwater.nl');
    expect(html).not.toMatch(emptyGrid);
  });

  it('keeps the dossier for a venue with metadata', () => {
    const html = page('zwembad/amsterdam/nieuwe-meer-noord');

    expect(html).toContain('id="zwemwater-dossier"');
    expect(html).toContain('Geregistreerd op Zwemwater.nl');
    expect(html).toContain('Officiële zwemwaterlocatie (Zwemwater.nl)');
    expect(html).toContain('met gegevens van Zwemwater.nl');
    expect(html).not.toMatch(emptyGrid);
  });
});
