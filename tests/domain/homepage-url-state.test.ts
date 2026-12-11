import { describe, it, expect } from 'vitest';
import { HOMEPAGE_NEAR_ME_PATH, readHomepageUrlState } from '@/domain/homepage-venues';

/**
 * Hub pages (such as provinces) send mobile visitors to the homepage's existing "Dichtbij mij"
 * search instead of rendering hundreds of cards. The homepage reads its deep-link state from the
 * URL; this keeps that parsing pure and testable.
 */
describe('homepage URL state (readHomepageUrlState)', () => {
  it('reads the search, city and category deep links the homepage already supports', () => {
    expect(readHomepageUrlState('?q=marnix&stad=amsterdam&cat=BINNEN')).toEqual({
      query: 'marnix',
      citySlug: 'amsterdam',
      category: 'BINNEN',
      nearMe: false,
    });
  });

  it('starts the "Dichtbij mij" sort when a hub page links to the near-me path', () => {
    expect(HOMEPAGE_NEAR_ME_PATH).toBe('/?dichtbij=1');
    const { search } = new URL(HOMEPAGE_NEAR_ME_PATH, 'https://zwemkaart.nl');
    expect(readHomepageUrlState(search).nearMe).toBe(true);
  });

  it('ignores empty values and anything but dichtbij=1', () => {
    expect(readHomepageUrlState('')).toEqual({ query: null, citySlug: null, category: null, nearMe: false });
    expect(readHomepageUrlState('?q=&stad=&cat=&dichtbij=0')).toEqual({
      query: null,
      citySlug: null,
      category: null,
      nearMe: false,
    });
  });
});
