import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { LEGACY_URL_REDIRECTS, resolveLegacyRedirect } from '@/domain/legacy-redirects';

describe('legacy venue URL redirects', () => {
  it('resolves a known renamed venue path to its current path', () => {
    expect(resolveLegacyRedirect('/zwembad/aa-en-hunze/hof-van-saksen')).toBe(
      '/zwembad/aa-en-hunze/hof-van-saksen-rolderveld'
    );
  });

  it('resolves venues that moved municipality, reported by Search Console on 2026-12-11', () => {
    expect({
      deVrolijk: resolveLegacyRedirect('/zwembad/laren/de-vrolijk'),
      hemelrijk: resolveLegacyRedirect('/zwembad/boekel/hemelrijk-grote-plas-noordzijde'),
    }).toEqual({
      deVrolijk: '/zwembad/lochem/de-vrolijk',
      hemelrijk: '/zwembad/maashorst/hemelrijk-grote-plas-noordzijde',
    });
  });

  it('sends the ambiguous old Egmond beach page to the Egmond aan Zee hub', () => {
    expect(resolveLegacyRedirect('/zwembad/castricum/egmond')).toBe('/steden/egmond-aan-zee');
  });

  it('returns null for current, unknown or near-miss paths', () => {
    expect(resolveLegacyRedirect('/zwembad/amsterdam/noorderparkbad')).toBeNull();
    expect(resolveLegacyRedirect('/zwembad/aa-en-hunze/hof-van-saksen-extra')).toBeNull();
    expect(resolveLegacyRedirect('/')).toBeNull();
  });

  it('never chains: no target is itself a redirect source', () => {
    const sources = new Set(Object.keys(LEGACY_URL_REDIRECTS));
    const chained = Object.values(LEGACY_URL_REDIRECTS).filter((target) => sources.has(target));
    expect(chained).toEqual([]);
  });

  it('only uses clean, canonical internal paths', () => {
    const bad = Object.entries(LEGACY_URL_REDIRECTS).filter(
      ([from, to]) =>
        !/^\/zwembad\/[a-z0-9-]+\/[a-z0-9-]+$/.test(from) ||
        !/^\/(zwembad\/[a-z0-9-]+\/[a-z0-9-]+|steden\/[a-z0-9-]+)$/.test(to)
    );
    expect(bad).toEqual([]);
  });

  it('points every redirect at a page that exists in the built site and never shadows a live page', () => {
    const distRoot = path.resolve(process.cwd(), 'dist');
    if (!fs.existsSync(path.join(distRoot, 'index.html'))) {
      return;
    }
    const pageExists = (p: string) => fs.existsSync(path.join(distRoot, p.replace(/^\//, ''), 'index.html'));
    const missingTargets = Object.values(LEGACY_URL_REDIRECTS).filter((to) => !pageExists(to));
    const shadowedLivePages = Object.keys(LEGACY_URL_REDIRECTS).filter((from) => pageExists(from));
    expect(missingTargets).toEqual([]);
    expect(shadowedLivePages).toEqual([]);
  });
});
