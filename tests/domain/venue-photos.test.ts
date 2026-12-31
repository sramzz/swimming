import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCuratedPhotosForVenue,
  galleryLabelNl,
  isStockPhotoUrl,
  mapCardChipNl,
  VERIFIED_VENUE_PHOTO_URLS,
  parseVenuePhotos,
} from '@/domain/venue-photos';
import { rankVenuesMultiCityRecommended } from '@/domain/multi-city-ranking';
import { getBuildDatabase } from '@/db/runtime-db';
import { listAllVenues } from '@/db/queries';

describe('Airbnb Aquatic Discovery UI & Self-Hosted Photo Library', () => {
  it('verifies every referenced WebP image physically exists on disk in public/images/venues/', () => {
    const db = getBuildDatabase();
    const venues = listAllVenues(db);
    db.close();

    expect(venues.length).toBeGreaterThanOrEqual(500);
    const checkedUrls = new Set<string>();

    for (const v of venues) {
      const photos = parseVenuePhotos(v);
      expect(photos.length).toBe(5);
      for (const photo of photos) {
        expect(photo.url.startsWith('/images/venues/')).toBe(true);
        expect(photo.url.endsWith('.webp')).toBe(true);
        expect(photo.alt_nl.length).toBeGreaterThan(5);
        checkedUrls.add(photo.url);
      }
    }

    for (const url of checkedUrls) {
      const diskPath = path.resolve(process.cwd(), 'public', url.replace(/^\//, ''));
      expect(fs.existsSync(diskPath)).toBe(true);
      const stat = fs.statSync(diskPath);
      expect(stat.size).toBeGreaterThan(5000);
    }
  });

  it('rotates photos deterministically across slugs so adjacent pools do not repeat the same cover image', () => {
    const openWaterA = buildCuratedPhotosForVenue({
      slug: 'zegerplas-speelvijver',
      name: 'Zegerplas Speelvijver',
      venueType: 'OPEN_WATER_NATURAL',
    });
    const openWaterB = buildCuratedPhotosForVenue({
      slug: 'kralingse-plas',
      name: 'Kralingse Plas',
      venueType: 'OPEN_WATER_NATURAL',
    });
    expect(openWaterA.length).toBe(5);
    expect(openWaterB.length).toBe(5);
    // All 5 photos within a single venue's 5-photo hero grid must be distinct
    const uniqueUrlsA = new Set(openWaterA.map((p) => p.url));
    expect(uniqueUrlsA.size).toBe(5);
  });

  it('guarantees 100% unique primary cover photos across the top 24 multi-city homepage cards (zero repetition)', () => {
    const db = getBuildDatabase();
    const venues = listAllVenues(db);
    db.close();

    const top24 = rankVenuesMultiCityRecommended(venues).slice(0, 24);
    expect(top24.length).toBe(24);
    const primaryPhotoUrls = top24.map((v) => parseVenuePhotos(v)[0]!.url);
    const uniquePrimaryUrls = new Set(primaryPhotoUrls);
    expect(uniquePrimaryUrls.size).toBe(24);
  });

  it('verifies Homepage, Detail Page, City/Province filters, and MapLibre colorful style invariants', () => {
    const indexAstro = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/index.astro'), 'utf-8');
    // Sticky 7-category bar
    expect(indexAstro).toContain('Alle Baden');
    expect(indexAstro).toContain('Zwemles A/B/C');
    expect(indexAstro).toContain('Banenzwemmen');
    expect(indexAstro).toContain('Subtropisch');
    expect(indexAstro).toContain('Buiten &amp; Wetsuit');
    expect(indexAstro).toContain('Herfst Seizoen');
    expect(indexAstro).toContain('Binnenbaden');
    expect(indexAstro).toContain('Wellness');
    // The accreditation banner claimed endorsements no source backs (spec 004)
    expect(indexAstro).not.toContain('Officieel Erkend Platform');
    expect(indexAstro).not.toContain('98% Schoon');

    // SearchAndFilterIsland sorting & seasonal banner
    const searchIsland = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/islands/SearchAndFilterIsland.tsx'),
      'utf-8'
    );
    expect(searchIsland).toContain('Aanbevolen');
    // No rating sort while no venue has a sourced rating (see no-unsourced-ratings.test.ts)
    expect(searchIsland).not.toContain('Hoogste waardering');
    // Every venue's minimum wait is 0, so this sort did nothing
    expect(searchIsland).not.toContain('Kortste wachttijd les');
    expect(searchIsland).not.toContain('SHORTEST_WAITLIST');
    // "Met zwemlessen" and the lessons tab select on offerings, not on a licence flag
    expect(searchIsland).toContain('hasSwimLessons(v)');
    expect(searchIsland).not.toContain('is_nrz_licensed');
    expect(searchIsland).toContain('Watertemperatuur (Warmste)');
    expect(searchIsland).toContain('Zoutelektrolyse (Zoutwater)');
    expect(searchIsland).toContain('Buitenzwemmen stopt niet in de herfst');

    // Detail page 5-photo grid, timeline, and kept LazyGoogleMapIframe
    const detailAstro = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/zwembad/[stad]/[slug].astro'),
      'utf-8'
    );
    expect(detailAstro).toContain("Toon alle foto's ({photos.length})");
    expect(detailAstro).toContain('photo-lightbox-modal');
    expect(detailAstro).toContain('Fase 1: Watergewenning');
    expect(detailAstro).toContain('Fase 4: Diploma C Complete Zwemveiligheid');
    expect(detailAstro).toContain('LazyGoogleMapIframe');

    // City & Province filter pills without split-screen map
    const cityAstro = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/steden/[stad]/index.astro'),
      'utf-8'
    );
    expect(cityAstro).toContain('static-filter-pill');
    expect(cityAstro).not.toContain('ListingMapIsland');

    const provAstro = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/provincies/[provincie].astro'),
      'utf-8'
    );
    // Province hubs show 24 highlights, so pills counting every venue would mislead (see province-hubs.test.ts)
    expect(provAstro).not.toContain('prov-filter-pill');
    expect(provAstro).not.toContain('ListingMapIsland');
  });
});

describe('honest photo labels', () => {
  const venue = { slug: 'testbad', name: 'Testbad', venue_type: 'INDOOR_ONLY' };
  const stored = JSON.stringify([
    {
      url: '/images/venues/lanes-25m-1.webp',
      alt_nl: 'Modern overdekt 25-meter wedstrijdbad',
      badge_nl: '25m Wedstrijdbad',
    },
    {
      url: '/images/venues/official/tikibad-duinrell.webp',
      alt_nl: 'Testbad – Officiële foto zwemaccommodatie',
      badge_nl: 'Officiële Locatiefoto',
    },
  ]);

  it('treats only allowlisted URLs as venue photos', () => {
    expect([...VERIFIED_VENUE_PHOTO_URLS]).toEqual([
      '/images/venues/official/de-mirandabad.webp',
      '/images/venues/official/tikibad-duinrell.webp',
    ]);
    expect(isStockPhotoUrl('/images/venues/official/de-mirandabad.webp')).toBe(false);
    expect(isStockPhotoUrl('/images/venues/official/tikibad-duinrell.webp')).toBe(false);
    expect(isStockPhotoUrl('/images/venues/lanes-25m-1.webp')).toBe(true);
    expect(isStockPhotoUrl('/images/venues/official/other.webp')).toBe(true);
    expect(isStockPhotoUrl('https://example.nl/foto.webp')).toBe(true);
  });

  it.each(['/images/venues/official/other.webp', 'https://example.nl/foto.webp'])(
    'labels unverified stored photo %s as Sfeerbeeld',
    (url) => {
      const json = JSON.stringify([{ url, alt_nl: 'Foto', badge_nl: 'Officiële Locatiefoto' }]);
      expect(parseVenuePhotos({ ...venue, hero_photos_json: json })).toStrictEqual([
        { url, alt_nl: 'Sfeerbeeld, geen foto van Testbad', badge_nl: 'Sfeerbeeld', is_stock: true },
      ]);
    }
  );

  it('labels a generated official/ lead that is not allowlisted as Sfeerbeeld', () => {
    const photos = parseVenuePhotos({ ...venue, slug: 'bijlmer-sportcentrum' });
    expect(photos[0]).toStrictEqual({
      url: '/images/venues/official/bijlmer-sportcentrum.webp',
      alt_nl: 'Sfeerbeeld, geen foto van Testbad',
      badge_nl: 'Sfeerbeeld',
      is_stock: true,
    });
    expect(galleryLabelNl(photos, 'Testbad')).toBe("Sfeerbeelden, geen foto's van Testbad");
  });

  it.each([
    ['OUTDOOR_SEASONAL_POOL', 'Openluchtbad'],
    ['INDOOR_AND_OUTDOOR', 'Zwembad met binnen- en buitenbad'],
    ['SUBTROPICAL_PARADISE', 'Subtropisch zwembad'],
    ['OPEN_WATER_NATURAL', 'Zwemwaterlocatie'],
  ])('map card chip uses the real type %s for a venue photo', (type, label) => {
    const [, venuePhoto] = parseVenuePhotos({ ...venue, hero_photos_json: stored });
    expect(mapCardChipNl(venuePhoto!, type)).toBe(label);
    expect(mapCardChipNl(null, type)).toBe(label);
  });

  it('map card chip says Sfeerbeeld for a stock photo', () => {
    const [stock] = parseVenuePhotos({ ...venue, hero_photos_json: stored });
    expect(mapCardChipNl(stock!, 'SUBTROPICAL_PARADISE')).toBe('Sfeerbeeld');
  });

  it('labels stored photos as stock or venue photo', () => {
    expect(parseVenuePhotos({ ...venue, hero_photos_json: stored })).toStrictEqual([
      {
        url: '/images/venues/lanes-25m-1.webp',
        alt_nl: 'Sfeerbeeld, geen foto van Testbad',
        badge_nl: 'Sfeerbeeld',
        is_stock: true,
      },
      { url: '/images/venues/official/tikibad-duinrell.webp', alt_nl: 'Foto van Testbad', is_stock: false },
    ]);
  });

  it('labels generated galleries the same way', () => {
    const photos = parseVenuePhotos({ ...venue, slug: 'de-mirandabad' });
    expect(photos).toHaveLength(5);
    expect(photos[0]).toStrictEqual({
      url: '/images/venues/official/de-mirandabad.webp',
      alt_nl: 'Foto van Testbad',
      is_stock: false,
    });
    for (const photo of photos.slice(1)) {
      expect(photo).toMatchObject({
        alt_nl: 'Sfeerbeeld, geen foto van Testbad',
        badge_nl: 'Sfeerbeeld',
        is_stock: true,
      });
    }
  });

  it('labels the gallery as a whole', () => {
    const [stock, official] = parseVenuePhotos({ ...venue, hero_photos_json: stored });
    expect(galleryLabelNl([stock!, stock!], 'X')).toBe("Sfeerbeelden, geen foto's van X");
    expect(galleryLabelNl([stock!, official!], 'X')).toBe("Foto's van X");
  });
});
