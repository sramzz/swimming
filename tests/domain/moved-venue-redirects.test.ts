import { describe, it, expect } from 'vitest';
import { getBuildDatabase } from '@/db/runtime-db';
import { listAllVenues } from '@/db/queries';
import { LEGACY_URL_REDIRECTS } from '@/domain/legacy-redirects';
import {
  createMovedVenueResolver,
  isVenuePagePath,
  parseVenuePathTuples,
  toVenuePathTuple,
  type VenuePathTuple,
} from '@/domain/moved-venue-redirects';

const FIXTURE: VenuePathTuple[] = [
  ['dronten', 'riviera-beach-zuid', '39095'],
  ['den-helder', 'julianadorp-zanddijk-39322', '39322'],
  ['buren', 'de-meent', null],
  ['stichtse-vecht', 'de-meent', null],
  ['amsterdam', 'de-mirandabad', null],
];

describe('moved venue redirects (pure)', () => {
  const resolve = createMovedVenueResolver(FIXTURE);

  it('sends a venue that moved municipality to its current page', () => {
    expect(resolve('/zwembad/elburg/riviera-beach-zuid')).toBe('/zwembad/dronten/riviera-beach-zuid');
  });

  it('sends a renamed Zwemwater.nl spot to its current page by spot number', () => {
    expect(resolve('/zwembad/den-helder/julianadorp-39322')).toBe('/zwembad/den-helder/julianadorp-zanddijk-39322');
  });

  it('leaves current venue pages alone', () => {
    expect(resolve('/zwembad/dronten/riviera-beach-zuid')).toBeNull();
    expect(resolve('/zwembad/buren/de-meent')).toBeNull();
  });

  it('does not guess when two current venues share the slug', () => {
    expect(resolve('/zwembad/utrecht/de-meent')).toBeNull();
  });

  it('returns null for unknown venues and unknown spot numbers', () => {
    expect(resolve('/zwembad/amsterdam/onbekend-bad')).toBeNull();
    expect(resolve('/zwembad/den-helder/julianadorp-99999')).toBeNull();
  });

  it('only handles venue page paths', () => {
    for (const path of ['/', '/steden/dronten', '/zwembad/dronten', '/zwembad/*', '/zwembad/a/riviera-beach-zuid/x']) {
      expect(resolve(path)).toBeNull();
    }
    expect(isVenuePagePath('/zwembad/elburg/riviera-beach-zuid')).toBe(true);
    expect(isVenuePagePath('/zwembad/*')).toBe(false);
    expect(isVenuePagePath('/steden/dronten')).toBe(false);
  });

  it('derives the spot number only from Zwemwater.nl venue ids', () => {
    expect(toVenuePathTuple({ id: 'venue-zw-39322', municipality_slug: 'den-helder', slug: 'julianadorp-zanddijk-39322' }))
      .toEqual(['den-helder', 'julianadorp-zanddijk-39322', '39322']);
    expect(toVenuePathTuple({ id: 'venue-ago-zwembad-diemen', municipality_slug: 'diemen', slug: 'ago-zwembad-diemen' }))
      .toEqual(['diemen', 'ago-zwembad-diemen', null]);
  });

  it('accepts a well-formed index and rejects anything else', () => {
    expect(parseVenuePathTuples(JSON.parse(JSON.stringify(FIXTURE)))).toEqual(FIXTURE);
    expect(parseVenuePathTuples({ venues: FIXTURE })).toBeNull();
    expect(parseVenuePathTuples([['dronten', 'riviera-beach-zuid']])).toBeNull();
    expect(parseVenuePathTuples([['dronten', 'riviera-beach-zuid', 39095]])).toBeNull();
    expect(parseVenuePathTuples('<html>Static Asset</html>')).toBeNull();
  });
});

describe('moved venue redirects (built venue data)', () => {
  const db = getBuildDatabase();
  const tuples = listAllVenues(db).map(toVenuePathTuple);
  db.close();
  const resolve = createMovedVenueResolver(tuples);
  const currentPaths = new Set(tuples.map(([municipality, slug]) => `/zwembad/${municipality}/${slug}`));

  // Seen returning 404 on 2026-12-15: two in Search Console's failed 404 validation, five in Cloudflare request logs
  it('resolves the old venue URLs that still returned 404 after the manual redirects', () => {
    expect({
      westerschouwen: resolve('/zwembad/noord-beveland/westerschouwen-overgang-de-punt'),
      riviera: resolve('/zwembad/elburg/riviera-beach-zuid'),
      grevelingendam: resolve('/zwembad/goeree-overflakkee/grevelingendam-plaat-van-oude-tonge-badstrand'),
      reitdiep: resolve('/zwembad/het-hogeland/reitdiep-garnwerd'),
      wijdeBlik: resolve('/zwembad/wijdemeren/wijde-blik'),
      grunostrand: resolve('/zwembad/groningen/grunostrand-harkstede-camping'),
      julianadorp: resolve('/zwembad/den-helder/julianadorp-39322'),
    }).toEqual({
      westerschouwen: '/zwembad/schouwen-duiveland/westerschouwen-overgang-de-punt',
      riviera: '/zwembad/dronten/riviera-beach-zuid',
      grevelingendam: '/zwembad/schouwen-duiveland/grevelingendam-plaat-van-oude-tonge-badstrand',
      reitdiep: '/zwembad/westerkwartier/reitdiep-garnwerd',
      wijdeBlik: '/zwembad/stichtse-vecht/wijde-blik',
      grunostrand: '/zwembad/midden-groningen/grunostrand-harkstede-camping',
      julianadorp: '/zwembad/den-helder/julianadorp-zanddijk-39322',
    });
  });

  it('never contradicts a manual legacy redirect', () => {
    const contradictions = Object.entries(LEGACY_URL_REDIRECTS).filter(([from, to]) => {
      const resolved = resolve(from);
      return resolved !== null && resolved !== to;
    });
    expect(contradictions).toEqual([]);
  });

  it('never redirects a current venue page and only targets current venue pages', () => {
    const redirectedCurrent = [...currentPaths].filter((path) => resolve(path) !== null);
    expect(redirectedCurrent).toEqual([]);

    const targets = Object.keys(LEGACY_URL_REDIRECTS).map(resolve).filter((target) => target !== null);
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.filter((target) => !currentPaths.has(target))).toEqual([]);
  });
});
