import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { getBuildDatabase } from '@/db/runtime-db';
import { listAllVenues } from '@/db/queries';

/**
 * Trust invariant: we never publish star ratings we cannot source.
 *
 * Until December 2026 every rating was invented — 667 by hashing the venue name
 * (`computeDeterministicRating` in the harvester) and 6 typed into the gold-standard seed — and
 * shown to visitors and to Google as AggregateRating review snippets. That violates Google's
 * review snippet policy (risking a manual action) and our own North Star. Ratings may only return
 * together with a verifiable source.
 */
/** Built venue detail pages; empty when the site has not been built yet. */
function builtVenuePages(): Array<{ route: string; html: string }> {
  const distRoot = path.resolve(process.cwd(), 'dist', 'zwembad');
  if (!fs.existsSync(distRoot)) {
    return [];
  }
  const pages: Array<{ route: string; html: string }> = [];
  for (const city of fs.readdirSync(distRoot)) {
    const cityDir = path.join(distRoot, city);
    if (!fs.statSync(cityDir).isDirectory()) continue;
    for (const slug of fs.readdirSync(cityDir)) {
      const file = path.join(cityDir, slug, 'index.html');
      if (fs.existsSync(file)) {
        pages.push({ route: `/zwembad/${city}/${slug}`, html: fs.readFileSync(file, 'utf-8') });
      }
    }
  }
  return pages;
}

describe('no unsourced star ratings', () => {
  it('ships no invented ratings in the curated pool dataset', () => {
    const pools = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'src/data/curated-pools.json'), 'utf-8')
    ) as Array<{ slug: string; rating_score: number | null; rating_count: number }>;

    const withRating = pools.filter((p) => p.rating_score !== null || p.rating_count !== 0);
    expect(withRating.map((p) => p.slug)).toEqual([]);
  });

  it('stores no ratings for any venue in the build database', () => {
    const db = getBuildDatabase();
    const rated = listAllVenues(db).filter((v) => v.rating_score !== null || v.rating_count !== 0);
    db.close();
    expect(rated.map((v) => v.slug)).toEqual([]);
  });

  it('emits no AggregateRating structured data in the built site', () => {
    const offenders = builtVenuePages()
      .filter((page) => page.html.includes('AggregateRating'))
      .map((page) => page.route);
    expect(offenders).toEqual([]);
  });

  it('leaves no dangling separator where the rating used to lead the venue meta row', () => {
    const danglingSeparator = /<\/h1>\s*<div class="flex flex-wrap[^"]*">\s*<span[^>]*>•<\/span>/;
    const offenders = builtVenuePages()
      .filter((page) => danglingSeparator.test(page.html))
      .map((page) => page.route);
    expect(offenders).toEqual([]);
  });

  it('offers no rating sort on the homepage while no venue has a sourced rating', () => {
    const homepage = path.resolve(process.cwd(), 'dist', 'index.html');
    if (!fs.existsSync(homepage)) {
      return;
    }
    // A sort control that cannot change the order breaks the principle of least astonishment.
    expect(fs.readFileSync(homepage, 'utf-8').includes('Hoogste waardering')).toBe(false);
  });
});
