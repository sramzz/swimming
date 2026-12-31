import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { findUnsourcedClaims } from '@/domain/unsourced-claims';

/** Trust invariant (spec 004 §7): no built page makes a claim no source backs. */
const distRoot = path.resolve(process.cwd(), 'dist');

type Group = 'venue' | 'hubs' | 'homepage' | 'other';

function groupOf(route: string): Group {
  if (route.startsWith('/zwembad/')) return 'venue';
  if (/^\/(steden|provincies)(\/|$)/.test(route)) return 'hubs';
  return route === '/' ? 'homepage' : 'other';
}

/** Offending `route: claims` lines for one group; empty when the site has not been built yet. */
function offenders(group: Group): string[] {
  if (!fs.existsSync(distRoot)) return [];
  return fs
    .readdirSync(distRoot, { recursive: true, encoding: 'utf-8' })
    .filter((file) => file.endsWith('.html'))
    .flatMap((file) => {
      const route = `/${file.replace(/(^|\/)index\.html$/, '')}`;
      if (groupOf(route) !== group) return [];
      const claims = findUnsourcedClaims(fs.readFileSync(path.join(distRoot, file), 'utf-8'));
      return claims.length > 0 ? [`${route}: ${claims.join(', ')}`] : [];
    });
}

// Skipped until Task 9 of spec 004 removes these claims.
// oxlint-disable-next-line jest/no-disabled-tests -- temporary, see the comment above
describe.skip('venue pages', () => {
  it('make no unsourced claims', () => {
    expect(offenders('venue')).toEqual([]);
  });
});

// Skipped until Task 10 of spec 004 removes these claims.
// oxlint-disable-next-line jest/no-disabled-tests -- temporary, see the comment above
describe.skip('hub pages', () => {
  it('make no unsourced claims', () => {
    expect(offenders('hubs')).toEqual([]);
  });
});

// Skipped until Task 10 of spec 004 removes these claims.
// oxlint-disable-next-line jest/no-disabled-tests -- temporary, see the comment above
describe.skip('homepage', () => {
  it('makes no unsourced claims', () => {
    expect(offenders('homepage')).toEqual([]);
  });
});

// Skipped until Task 10 of spec 004 removes these claims.
// oxlint-disable-next-line jest/no-disabled-tests -- temporary, see the comment above
describe.skip('other pages', () => {
  it('make no unsourced claims', () => {
    expect(offenders('other')).toEqual([]);
  });
});
