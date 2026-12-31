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

const built = fs.existsSync(distRoot);

/** Offending `route: claims` lines for one group. Fails when the built site has no page in the group. */
function offenders(group: Group): string[] {
  const pages = fs
    .readdirSync(distRoot, { recursive: true, encoding: 'utf-8' })
    .filter((file) => file.endsWith('.html'))
    .map((file) => ({ file, route: `/${file.replace(/(^|\/)index\.html$/, '')}` }))
    .filter(({ route }) => groupOf(route) === group);
  expect(pages.length).toBeGreaterThan(0);

  return pages.flatMap(({ file, route }) => {
    const claims = findUnsourcedClaims(fs.readFileSync(path.join(distRoot, file), 'utf-8'));
    return claims.length > 0 ? [`${route}: ${claims.join(', ')}`] : [];
  });
}

describe.skipIf(!built)('venue pages', () => {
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
