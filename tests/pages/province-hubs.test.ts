import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { getBuildDatabase } from '@/db/runtime-db';
import { listAllVenues, type VenueRow } from '@/db/queries';
import {
  PROVINCE_HIGHLIGHT_COUNT,
  rankVenuesMultiCityRecommended,
  selectProvinceHighlights,
} from '@/domain/multi-city-ranking';
import { HOMEPAGE_NEAR_ME_PATH } from '@/domain/homepage-venues';

/**
 * Province hubs used to render every venue in the province as a full card (Noord-Holland: 285
 * cards, 1.77 MB of HTML). Like large marketplaces, a hub now shows a spread of recommended
 * venues, links every municipality hub (each lists all of its venues), and offers mobile-friendly
 * shortcuts: near me and the largest municipalities.
 */

const distRoot = path.resolve(process.cwd(), 'dist', 'provincies');

interface ProvinceFixture {
  slug: string;
  venues: VenueRow[];
  /** Municipalities with venues, largest first (venue count desc, name asc). */
  municipalities: Array<{ slug: string; name: string; venue_count: number }>;
}

function loadProvinces(): ProvinceFixture[] {
  const db = getBuildDatabase();
  const allVenues = listAllVenues(db);
  const provinces = db
    .prepare('SELECT DISTINCT province_slug AS slug FROM municipalities ORDER BY province_slug')
    .all() as Array<{ slug: string }>;
  const fixtures = provinces.map(({ slug }) => {
    const municipalities = db
      .prepare(
        `SELECT m.slug, m.name, COUNT(v.id) AS venue_count
         FROM municipalities m
         JOIN venues v ON v.municipality_slug = m.slug
         WHERE m.province_slug = ?
         GROUP BY m.slug
         ORDER BY venue_count DESC, m.name ASC`
      )
      .all(slug) as Array<{ slug: string; name: string; venue_count: number }>;
    const muniSlugs = new Set(municipalities.map((m) => m.slug));
    return { slug, municipalities, venues: allVenues.filter((v) => muniSlugs.has(v.municipality_slug)) };
  });
  db.close();
  return fixtures;
}

function readProvinceHtml(slug: string): string | null {
  const file = path.join(distRoot, slug, 'index.html');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : null;
}

function cardVenuePaths(html: string): string[] {
  return [...html.matchAll(/<article[^>]*>[\s\S]*?href="(\/zwembad\/[^"]+)"/g)].map((m) => m[1]);
}

function sectionById(html: string, id: string): string {
  const start = html.indexOf(`id="${id}"`);
  if (start === -1) return '';
  return html.slice(start, html.indexOf('</section>', start));
}

describe('province highlights (selectProvinceHighlights)', () => {
  const noordHolland = loadProvinces().find((p) => p.slug === 'noord-holland')!;

  it('takes the first page of the recommended national ranking', () => {
    expect(PROVINCE_HIGHLIGHT_COUNT).toBe(24);
    expect(selectProvinceHighlights(noordHolland.venues).map((v) => v.id)).toEqual(
      rankVenuesMultiCityRecommended(noordHolland.venues)
        .slice(0, PROVINCE_HIGHLIGHT_COUNT)
        .map((v) => v.id)
    );
  });

  it('spreads the highlights across different municipalities', () => {
    const highlights = selectProvinceHighlights(noordHolland.venues);
    expect(new Set(highlights.map((v) => v.municipality_slug)).size).toBe(PROVINCE_HIGHLIGHT_COUNT);
  });
});

describe('built province hub pages', () => {
  const provinces = loadProvinces();
  const built = provinces
    .map((p) => ({ ...p, html: readProvinceHtml(p.slug) }))
    .filter((p): p is ProvinceFixture & { html: string } => p.html !== null);

  const bySlug = <T,>(pick: (p: (typeof built)[number]) => T): Record<string, T> =>
    Object.fromEntries(built.map((p) => [p.slug, pick(p)]));

  it('renders only the recommended highlights as cards', () => {
    expect(bySlug((p) => cardVenuePaths(p.html))).toEqual(
      bySlug((p) =>
        selectProvinceHighlights(p.venues).map((v) => `/zwembad/${v.municipality_slug}/${v.slug}`)
      )
    );
  });

  it('still links every municipality hub that has venues', () => {
    expect(
      bySlug((p) =>
        [...new Set([...sectionById(p.html, 'gemeenten').matchAll(/href="\/steden\/([^"]+)"/g)].map((m) => m[1]))].sort()
      )
    ).toEqual(bySlug((p) => p.municipalities.map((m) => m.slug).sort()));
  });

  it('offers near me and the six largest municipalities as shortcuts after the highlights', () => {
    expect(
      bySlug((p) => {
        const shortcuts = sectionById(p.html, 'zoek-verder');
        return {
          nearMe: shortcuts.includes(`href="${HOMEPAGE_NEAR_ME_PATH}"`),
          municipalities: [...shortcuts.matchAll(/href="\/steden\/([^"]+)"/g)].map((m) => m[1]),
        };
      })
    ).toEqual(
      bySlug((p) => ({ nearMe: true, municipalities: p.municipalities.slice(0, 6).map((m) => m.slug) }))
    );
  });
});
