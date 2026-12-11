import legacyUrlRedirects from '../data/legacy-url-redirects.json';

/**
 * Venue URLs Google had already discovered before the Nov 2026 deduplication (municipality
 * corrections and disambiguated Zwemwater.nl spots), mapped to their current page. Sources are
 * the "Not found (404)" URLs reported by Google Search Console on 2026-12-07 and 2026-12-11; spot renames were
 * matched by Zwemwater.nl spot id, moves by an unchanged slug in the correct municipality.
 * Paths that no longer map to exactly one venue point at the municipality hub instead.
 */
export const LEGACY_URL_REDIRECTS: Readonly<Record<string, string>> = legacyUrlRedirects;

/** Current path for a legacy venue path, or null when the path is not a known legacy URL. */
export function resolveLegacyRedirect(pathname: string): string | null {
  return Object.hasOwn(LEGACY_URL_REDIRECTS, pathname) ? LEGACY_URL_REDIRECTS[pathname] : null;
}
