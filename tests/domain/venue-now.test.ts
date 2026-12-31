import { describe, it, expect } from 'vitest';
import {
  buildVenueNowPayload,
  buildVenueNowView,
  computeDutchPublicHolidays,
  parseVenueNowPayload,
  toAmsterdamNow,
  type VenueNowPayload,
} from '@/domain/venue-now';

const DAY_MS = 86_400_000;

const payload: VenueNowPayload = {
  slots: [{ day: 3, start: '07:00', end: '09:30', label: 'Banenzwemmen' }],
  verifiedAt: null,
  region: 'noord',
  vacations: [{ name: 'Kerstvakantie', from: '2026-12-19', to: '2027-01-03' }],
  holidays: [...computeDutchPublicHolidays(2026), ...computeDutchPublicHolidays(2027)],
};

/** Wednesday 2027-01-13, Amsterdam = UTC+1. */
const WED_0815 = new Date('2027-01-13T07:15:00Z');
const WED_0600 = new Date('2027-01-13T05:00:00Z');
const SUN_EVENING = new Date('2027-01-17T18:00:00Z');

const verifiedDaysBefore = (now: Date, days: number): VenueNowPayload => ({
  ...payload,
  verifiedAt: new Date(now.getTime() - days * DAY_MS).toISOString(),
});

describe('computeDutchPublicHolidays', () => {
  it('lists the 11 Dutch public holidays of 2026', () => {
    expect(computeDutchPublicHolidays(2026)).toEqual([
      { date: '2026-01-01', name: 'Nieuwjaarsdag' },
      { date: '2026-04-03', name: 'Goede Vrijdag' },
      { date: '2026-04-05', name: 'Eerste Paasdag' },
      { date: '2026-04-06', name: 'Tweede Paasdag' },
      { date: '2026-04-27', name: 'Koningsdag' },
      { date: '2026-05-05', name: 'Bevrijdingsdag' },
      { date: '2026-05-14', name: 'Hemelvaartsdag' },
      { date: '2026-05-24', name: 'Eerste Pinksterdag' },
      { date: '2026-05-25', name: 'Tweede Pinksterdag' },
      { date: '2026-12-25', name: 'Eerste Kerstdag' },
      { date: '2026-12-26', name: 'Tweede Kerstdag' },
    ]);
  });

  it('moves Koningsdag to Saturday 26 April when the 27th is a Sunday', () => {
    expect(computeDutchPublicHolidays(2025)).toContainEqual({ date: '2025-04-26', name: 'Koningsdag' });
  });
});

describe('toAmsterdamNow', () => {
  it('rolls over to the next Amsterdam day and prints midnight as 00', () => {
    expect(toAmsterdamNow(new Date('2026-12-31T23:30:00Z'))).toEqual({
      isoDate: '2027-01-01',
      isoDayOfWeek: 5,
      timeHHMM: '00:30',
    });
  });

  it('applies summer time after the DST switch', () => {
    expect(toAmsterdamNow(new Date('2027-03-28T01:30:00Z')).timeHHMM).toBe('03:30');
  });

  it('keeps summer time until the October switch', () => {
    expect(toAmsterdamNow(new Date('2027-10-31T00:30:00Z')).timeHHMM).toBe('02:30');
    expect(toAmsterdamNow(new Date('2027-10-31T01:30:00Z')).timeHHMM).toBe('02:30');
  });

  it('numbers Sunday as 7', () => {
    expect(toAmsterdamNow(SUN_EVENING).isoDayOfWeek).toBe(7);
  });
});

describe('buildVenueNowView', () => {
  const TUE_1230 = new Date('2027-01-12T11:30:00Z');

  it.each([WED_0815, WED_0600, SUN_EVENING, TUE_1230])('shows no badge for an unverified schedule at %s', (now) => {
    expect(buildVenueNowView(payload, now)).toEqual({ badge: null, bannerNl: null });
  });

  it('shows no badge on a template Tuesday without slots', () => {
    expect(buildVenueNowView(payload, TUE_1230).badge).toBeNull();
  });

  it('shows no badge and the holiday banner on Eerste Kerstdag, even inside the Kerstvakantie', () => {
    expect(buildVenueNowView(payload, new Date('2026-12-25T10:00:00Z'))).toEqual({
      badge: null,
      bannerNl: 'Let op: vandaag is het Eerste Kerstdag. Aangepaste tijden mogelijk — check de website van het zwembad.',
    });
  });

  it.each([
    [WED_0815, 'Open tot 09:30'],
    [WED_0600, 'Vandaag open vanaf 07:00'],
    [SUN_EVENING, 'Vandaag gesloten'],
  ])('states a freshly verified schedule plainly at %s', (now, textNl) => {
    expect(buildVenueNowView(verifiedDaysBefore(now, 3), now)).toEqual({ badge: { textNl }, bannerNl: null });
  });

  it('shows no badge once the verification is 15 days old', () => {
    expect(buildVenueNowView(verifiedDaysBefore(WED_0815, 15), WED_0815).badge).toBeNull();
  });

  describe('joins slots that touch or overlap before reading the end time', () => {
    /** Saturday 2027-01-16, Amsterdam = UTC+1. */
    const SAT_0900 = new Date('2027-01-16T08:00:00Z');
    const withSaturday = (slots: Array<[string, string]>): VenueNowPayload => ({
      ...verifiedDaysBefore(SAT_0900, 3),
      slots: slots.map(([start, end]) => ({ day: 6, start, end, label: 'Banenzwemmen' })),
    });

    it.each([
      [[['08:30', '10:30'], ['10:30', '16:00']], 'Open tot 16:00'],
      [[['10:30', '16:00'], ['08:30', '10:30']], 'Open tot 16:00'],
      [[['08:00', '12:00'], ['11:00', '13:00']], 'Open tot 13:00'],
      [[['08:00', '12:00'], ['09:00', '10:00']], 'Open tot 12:00'],
      [[['08:00', '10:00'], ['10:30', '12:00']], 'Open tot 10:00'],
      [[['07:00', '08:00'], ['09:30', '12:00']], 'Vandaag open vanaf 09:30'],
    ] as Array<[Array<[string, string]>, string]>)('%j at 09:00 gives %s', (slots, textNl) => {
      expect(buildVenueNowView(withSaturday(slots), SAT_0900).badge).toEqual({ textNl });
    });
  });

  it('warns during a school vacation and distrusts even a fresh regular schedule', () => {
    const now = new Date('2026-12-30T07:15:00Z');
    expect(buildVenueNowView(verifiedDaysBefore(now, 3), now)).toEqual({
      badge: null,
      bannerNl:
        'Let op: het is Kerstvakantie (Regio Noord). Aangepaste tijden mogelijk — check de website van het zwembad.',
    });
    expect(buildVenueNowView(payload, new Date('2026-12-30T09:00:00Z')).bannerNl).toBe(
      'Let op: het is Kerstvakantie (Regio Noord). Aangepaste tijden mogelijk — check de website van het zwembad.'
    );
  });

  it.each([
    ['midden', 'Regio Midden'],
    ['zuid', 'Regio Zuid'],
  ] as const)('names the %s vacation region', (region, label) => {
    const view = buildVenueNowView({ ...payload, region }, new Date('2026-12-30T09:00:00Z'));
    expect(view.bannerNl).toContain(`(${label})`);
  });

  it('warns on a public holiday and shows no badge, even for a fresh schedule', () => {
    const now = new Date('2027-04-27T08:00:00Z');
    expect(buildVenueNowView(verifiedDaysBefore(now, 3), now)).toEqual({
      badge: null,
      bannerNl: 'Let op: vandaag is het Koningsdag. Aangepaste tijden mogelijk — check de website van het zwembad.',
    });
  });

  it('never words a guess', () => {
    const texts = Array.from({ length: 24 * 7 }, (_, hour) => new Date(Date.UTC(2027, 0, 11, hour))).flatMap((now) =>
      [payload, verifiedDaysBefore(now, 3)].map((p) => buildVenueNowView(p, now).badge?.textNl ?? '')
    );
    expect(texts.filter((text) => text.includes('Waarschijnlijk'))).toEqual([]);
    expect(new Set(texts.map((text) => text.replace(/\d\d:\d\d/, 'HH:MM')))).toEqual(
      new Set(['', 'Open tot HH:MM', 'Vandaag open vanaf HH:MM', 'Vandaag gesloten'])
    );
  });
});

describe('buildVenueNowPayload', () => {
  const input = {
    slots: [{ day_of_week: 3, start_time: '07:00', end_time: '09:30', label_nl: 'Banenzwemmen' }],
    regularPeriod: {
      verification_state: 'VERIFIED_PUBLISHED' as const,
      verified_at: '2026-12-28T10:00:00Z',
    },
    region: 'noord' as const,
    vacations: payload.vacations,
    buildIsoDate: '2026-12-26',
  };

  it('maps slots and keeps the verification date of a published period', () => {
    const built = buildVenueNowPayload(input);
    expect(built.slots).toEqual(payload.slots);
    expect(built.verifiedAt).toBe('2026-12-28T10:00:00Z');
    expect(built.region).toBe('noord');
    expect(built.vacations).toEqual(payload.vacations);
  });

  it.each([
    { verification_state: 'CONFIRMED_REGULAR' as const, verified_at: '2026-12-28T10:00:00Z' },
    null,
  ])('drops the verification date for %o', (regularPeriod) => {
    expect(buildVenueNowPayload({ ...input, regularPeriod }).verifiedAt).toBeNull();
  });

  it('embeds holidays from the build date through the next year', () => {
    const { holidays } = buildVenueNowPayload(input);
    expect(holidays[0]).toEqual({ date: '2026-12-26', name: 'Tweede Kerstdag' });
    expect(holidays.every((h) => h.date >= '2026-12-26')).toBe(true);
    expect(holidays.at(-1)).toEqual({ date: '2027-12-26', name: 'Tweede Kerstdag' });
  });
});

describe('parseVenueNowPayload', () => {
  it('round-trips a serialised payload', () => {
    expect(parseVenueNowPayload(JSON.stringify(payload))).toEqual(payload);
  });

  it.each([
    null,
    '{"slots":',
    'null',
    '[]',
    JSON.stringify({ ...payload, slots: undefined }),
    JSON.stringify({ ...payload, slots: [{ day: '3', start: '07:00', end: '09:30', label: 'x' }] }),
    JSON.stringify({ ...payload, verifiedAt: 1 }),
    JSON.stringify({ ...payload, region: 'west' }),
    JSON.stringify({ ...payload, vacations: [null] }),
    JSON.stringify({ ...payload, holidays: {} }),
  ])('returns null for %s', (text) => {
    expect(parseVenueNowPayload(text)).toBeNull();
  });
});
