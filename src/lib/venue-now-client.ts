/** DOM glue for the venue page: fills the server-rendered "now" slots from the visitor's clock. */
import { buildVenueNowView, parseVenueNowPayload } from '../domain/venue-now';

export function hydrateVenueNow(doc: Document, now: Date = new Date()): void {
  const payload = parseVenueNowPayload(doc.getElementById('venue-now-data')?.textContent ?? null);
  if (!payload) return;
  const { badge, bannerNl } = buildVenueNowView(payload, now);

  // Only a verified schedule replaces the static note; that note is true at any time.
  const badgeSlot = doc.querySelector('[data-venue-now-badge]');
  if (badgeSlot && badge) {
    badgeSlot.textContent = badge.textNl;
    badgeSlot.classList.remove('bg-surface-subtle', 'text-text-muted');
    badgeSlot.classList.add('bg-emerald-50', 'text-emerald-800');
  }

  const bannerSlot = doc.querySelector<HTMLElement>('[data-venue-now-banner]');
  if (bannerSlot && bannerNl) {
    bannerSlot.textContent = bannerNl;
    bannerSlot.classList.add('p-4', 'mb-4', 'rounded-xl', 'bg-badge-teal-bg', 'text-primary', 'text-sm', 'font-medium');
    bannerSlot.hidden = false;
  }
}
