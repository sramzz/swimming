import { describe, it, expect } from 'vitest';
import {
  isExplicitlyFreeAccess,
  SCHEDULE_FRESH_DAYS,
  classifyScheduleTrust,
  formatDutchDate,
  isFreshVerification,
  isShowableVenueLabel,
  priceNoteNl,
  scheduleNoteNl,
  sourceLabelFromUrl,
  venueTypeLabelNl,
  waitlistIndicationNl,
  waterQualityNoticeNl,
  diplomaTrackLabelNl,
  openWaterChipNl,
  isZwemwaterFreeAccess,
  accessPriceKind,
  venueLabelNl,
  isInferredOperatorName,
  isPaidEntryFeeText,
  waterQualityClassTone,
} from '@/domain/data-trust';

const NOW = '2026-12-31T12:00:00Z';

describe('schedule trust', () => {
  it('is VERIFIED only for a fresh VERIFIED_PUBLISHED period', () => {
    expect(
      classifyScheduleTrust(
        { verification_state: 'VERIFIED_PUBLISHED', verified_at: '2026-12-20T08:00:00Z' },
        NOW,
        'x.nl'
      )
    ).toEqual({ level: 'VERIFIED', verifiedAt: '2026-12-20T08:00:00Z', sourceLabel: 'x.nl' });
  });

  it('is UNVERIFIED when stale, merely regular, undated or missing', () => {
    const unverified = { level: 'UNVERIFIED' };
    expect(
      classifyScheduleTrust(
        { verification_state: 'VERIFIED_PUBLISHED', verified_at: '2026-12-01T08:00:00Z' },
        NOW,
        'x.nl'
      )
    ).toEqual(unverified);
    expect(
      classifyScheduleTrust(
        { verification_state: 'CONFIRMED_REGULAR', verified_at: '2026-12-20T08:00:00Z' },
        NOW,
        'x.nl'
      )
    ).toEqual(unverified);
    expect(
      classifyScheduleTrust({ verification_state: 'VERIFIED_PUBLISHED', verified_at: null }, NOW, 'x.nl')
    ).toEqual(unverified);
    expect(classifyScheduleTrust(null, NOW, 'x.nl')).toEqual(unverified);
  });

  it('keeps a verification fresh for exactly 14 days and rejects junk or future dates', () => {
    const nowMs = Date.parse(NOW);
    expect(SCHEDULE_FRESH_DAYS).toBe(14);
    expect(isFreshVerification('2026-12-17T12:00:00Z', nowMs)).toBe(true);
    expect(isFreshVerification('2026-12-17T11:59:59Z', nowMs)).toBe(false);
    expect(isFreshVerification('2027-03-01T00:00:00Z', nowMs)).toBe(false);
    expect(isFreshVerification('niet bekend', nowMs)).toBe(false);
    expect(isFreshVerification(null, nowMs)).toBe(false);
  });
});

describe('source labels and dates', () => {
  it('shows the hostname without www, with a fallback', () => {
    expect(sourceLabelFromUrl('https://www.sportfondsen.nl/amsterdam')).toBe('sportfondsen.nl');
    expect(sourceLabelFromUrl(null)).toBe('website van het zwembad');
    expect(sourceLabelFromUrl('geen url')).toBe('website van het zwembad');
  });

  it('formats Dutch long dates in Europe/Amsterdam', () => {
    expect(formatDutchDate('2026-11-09T20:37:18.038Z')).toBe('9 november 2026');
    expect(formatDutchDate('2026-11-09T23:30:00Z')).toBe('10 november 2026');
    expect(formatDutchDate('2026-11-09')).toBe('9 november 2026');
  });
});

describe('isShowableVenueLabel', () => {
  it.each([
    'Populairste Keuze',
    'Direct Beschikbaar',
    'NRZ Licentiehouder',
    'Keurmerk Veilig & Schoon',
    'Gemeente Amsterdam Keurmerk',
    'KNZB Topsportlocatie',
    'Grootste Zwembad van Breda',
    'Mooiste Zwembad van de Wereld (AIT Award)',
    null,
    '',
  ])('hides %s', (label) => {
    expect(isShowableVenueLabel(label, 'INDOOR_ONLY')).toBe(false);
    expect(isShowableVenueLabel(label, 'OPEN_WATER_NATURAL')).toBe(false);
  });

  it.each([
    'Verwarmd Buitenbad',
    'Subtropisch Zwemparadijs',
    'Zoutelektrolyse (Huidvriendelijk)',
    'Rijksmonument 1932',
    '50m Wedstrijdbad & Recreatiebad',
  ])('shows %s', (label) => {
    expect(isShowableVenueLabel(label, 'INDOOR_ONLY')).toBe(true);
  });

  it.each([
    'Officiële Zwemplek',
    'Negatief Zwemadvies',
    'Waarschuwing Blauwalg',
    'Zwemverbod',
    'EU Waterkwaliteit: goed',
  ])('shows Zwemwater label %s for open water only', (label) => {
    expect(isShowableVenueLabel(label, 'OPEN_WATER_NATURAL')).toBe(true);
    expect(isShowableVenueLabel(label, 'INDOOR_ONLY')).toBe(false);
  });
});

describe('Dutch copy helpers', () => {
  it.each([
    ['INDOOR_ONLY', 'Overdekt zwembad'],
    ['INDOOR_AND_OUTDOOR', 'Zwembad met binnen- en buitenbad'],
    ['OUTDOOR_SEASONAL_POOL', 'Openluchtbad'],
    ['SUBTROPICAL_PARADISE', 'Subtropisch zwembad'],
    ['BOUTIQUE_SWIM_SCHOOL_POOL', 'Zwemschool met eigen bad'],
    ['OPEN_WATER_NATURAL', 'Zwemwaterlocatie'],
    ['IETS_ANDERS', 'Zwembad'],
  ])('labels venue type %s', (type, label) => {
    expect(venueTypeLabelNl(type)).toBe(label);
  });

  it('writes the schedule note', () => {
    expect(scheduleNoteNl({ level: 'UNVERIFIED' }, 'Sportfondsen', 'https://x.nl')).toEqual({
      tone: 'UNVERIFIED',
      textNl: 'Rooster niet gecontroleerd — check de actuele tijden op de website van Sportfondsen ↗',
      href: 'https://x.nl',
    });
    expect(scheduleNoteNl({ level: 'UNVERIFIED' }, null, null)).toEqual({
      tone: 'UNVERIFIED',
      textNl: 'Rooster niet gecontroleerd — check de tijden bij het zwembad',
      href: null,
    });
    expect(scheduleNoteNl({ level: 'UNVERIFIED' }, null, 'https://x.nl').textNl).toBe(
      'Rooster niet gecontroleerd — check de actuele tijden op de website van het zwembad ↗'
    );
    expect(
      scheduleNoteNl(
        { level: 'VERIFIED', verifiedAt: '2026-12-20T08:00:00Z', sourceLabel: 'x.nl' },
        'Sportfondsen',
        'https://x.nl'
      )
    ).toEqual({
      tone: 'VERIFIED',
      textNl: 'Gecontroleerd op 20 december 2026, bron: x.nl',
      href: 'https://x.nl',
    });
  });

  it('writes the price note', () => {
    expect(priceNoteNl('https://x.nl')).toEqual({
      textNl: 'Indicatie, niet gecontroleerd — actuele prijzen op de website ↗',
      href: 'https://x.nl',
    });
    expect(priceNoteNl(null)).toEqual({
      textNl: 'Indicatie, niet gecontroleerd — check de prijzen bij het zwembad',
      href: null,
    });
  });

  it('writes the waitlist indication', () => {
    expect(waitlistIndicationNl(6, 6)).toBe('Indicatie wachttijd: ± 6 weken (niet gecontroleerd)');
    expect(waitlistIndicationNl(6, 14)).toBe('Indicatie wachttijd: ± 6–14 weken (niet gecontroleerd)');
  });
});

describe('isExplicitlyFreeAccess', () => {
  it.each([
    'OPENBAAR ONBETAALD',
    'Openbaar-onbetaald',
    'Openbaar-onbetaald, maar betaald parkeren',
    'Toegang gratis. Let op: betaald parkeren',
    'Vrij toegankelijk',
    'Vrije Toegang',
    'Openbaar-onbetaal',
    'OPENBAAR ONBETAALD, GEEN ACTIEF TOEZICHT AANWEZIG',
  ])('accepts %j', (feeText) => {
    expect(isExplicitlyFreeAccess(feeText)).toBe(true);
  });

  it.each([
    '',
    null,
    'OPENBAAR BETAALD',
    'SEMI_OPENBAAR ONBETAALD',
    'Openbaar betaald, onbetaald voor Campinggasten.',
    'Alleen voor camping, niet openbaar toegankelijk',
    'LIDMAATSCHAP',
    'Toegang tegen betaling.',
    'TIJDELIJK GESLOTEN !',
    'Allen parkbezoekers',
    'alleen voor vakantiepark, niet openbaar toegankelijk',
    'Openbaar',
  ])('rejects %j', (feeText) => {
    expect(isExplicitlyFreeAccess(feeText)).toBe(false);
  });

  it.each([
    'niet openbaar',
    'alleen',
    'allen ',
    'uitsluitend',
    'camping',
    'parkgasten',
    'parkbezoekers',
    'vakantiepark',
    'lidmaatschap',
    'abonnement',
    'betaling',
    'semi',
    'beperkt',
    'gesloten',
    'sporters',
  ])('lets the restriction %j override free wording', (restriction) => {
    expect(isExplicitlyFreeAccess(`Gratis, ${restriction.toUpperCase()}x`)).toBe(false);
  });
});

describe('waterQualityNoticeNl', () => {
  const harvested = '2026-11-09T20:37:18.038Z';
  const tail = 'Zwemwater.nl controleert het water alleen in het zwemseizoen (1 mei – 30 september).';

  it('quotes the Zwemwater.nl status and the date it was first seen', () => {
    expect(waterQualityNoticeNl('WARNING_BLAUWALG', harvested, 'Nader onderzoek', null)).toEqual({
      severity: 'WARNING',
      textNl: `Zwemwater.nl meldde op 9 november 2026: Nader onderzoek. ${tail}`,
    });
  });

  it('never names blauwalg from the enum alone', () => {
    for (const status of ['In orde', '', null]) {
      expect(waterQualityNoticeNl('WARNING_BLAUWALG', harvested, status, null)?.textNl).toBe(
        `Zwemwater.nl meldde op 9 november 2026: Waarschuwing. ${tail}`
      );
    }
    expect(waterQualityNoticeNl('WARNING_ZWEMMERSJEUK', harvested, null, null)?.textNl).toContain(': Waarschuwing.');
  });

  it('is critical for a swimming ban or negative advice and capitalises the status', () => {
    expect(waterQualityNoticeNl('SWIMMING_BAN', harvested, 'zwemverbod', null)).toEqual({
      severity: 'CRITICAL',
      textNl: `Zwemwater.nl meldde op 9 november 2026: Zwemverbod. ${tail}`,
    });
    expect(waterQualityNoticeNl('SWIMMING_BAN', harvested, null, null)?.textNl).toContain(': Zwemverbod.');
    expect(waterQualityNoticeNl('NEGATIVE_SWIM_ADVICE', harvested, 'In orde', null)).toMatchObject({
      severity: 'CRITICAL',
      textNl: expect.stringContaining(': Negatief zwemadvies.'),
    });
  });

  it('says nothing about clean water', () => {
    expect(waterQualityNoticeNl('CLEAN_APPROVED', harvested, 'In orde', null)).toBeNull();
  });

  it("uses the spot's own swim season from Zwemwater.nl when it has one", () => {
    const season = 'Het seizoen bij deze zwemplek loopt van 23-5 tot 31-8';
    expect(waterQualityNoticeNl('WARNING_BLAUWALG', harvested, 'Nader onderzoek', season)?.textNl).toBe(
      'Zwemwater.nl meldde op 9 november 2026: Nader onderzoek. Zwemwater.nl controleert het water alleen in het zwemseizoen (23 mei – 31 aug).'
    );
  });
});

describe('diplomaTrackLabelNl', () => {
  it.each([
    ['DIPLOMA_A', 'Zwemdiploma A'],
    ['DIPLOMA_B', 'Zwemdiploma B'],
    ['DIPLOMA_C', 'Zwemdiploma C'],
  ])('names %s', (track, label) => {
    expect(diplomaTrackLabelNl(track)).toBe(label);
  });

  it('falls back to Zwemles for an unknown track', () => {
    expect(diplomaTrackLabelNl('ADULT_BEGINNER')).toBe('Zwemles');
  });
});

describe('openWaterChipNl', () => {
  it.each(['Officiële Zwemplek', 'Waarschuwing Blauwalg', 'Negatief Zwemadvies', 'Zwemverbod'])(
    'names Zwemwater.nl for a venue with a Zwemwater.nl badge (%s)',
    (badge) => {
      expect(openWaterChipNl(badge)).toBe('Natuurwater • Zwemwater.nl');
    }
  );

  it.each(['Natuurwater', null, undefined])('names no source without Zwemwater.nl data (%s)', (badge) => {
    expect(openWaterChipNl(badge)).toBe('Natuurwater');
  });
});

describe('isZwemwaterFreeAccess', () => {
  it('is true only when the Zwemwater.nl fee text says free without restriction', () => {
    expect(isZwemwaterFreeAccess('{"entranceFeeCode":"Openbaar onbetaald"}')).toBe(true);
    expect(isZwemwaterFreeAccess('{"entranceFeeCode":"SEMI_OPENBAAR ONBETAALD"}')).toBe(false);
  });

  it.each(['{}', 'not json', 'null', '', null, undefined])('fails closed without fee text (%s)', (json) => {
    expect(isZwemwaterFreeAccess(json)).toBe(false);
  });
});

describe('accessPriceKind', () => {
  it('claims free access only with evidence', () => {
    expect(accessPriceKind('OPEN_WATER_NATURAL', 0, true)).toBe('FREE');
    expect(accessPriceKind('OPEN_WATER_NATURAL', 0, false)).toBe('HIDDEN');
    expect(accessPriceKind('INDOOR_ONLY', 0, false)).toBe('UNKNOWN');
  });

  it('shows nothing for open water without free access', () => {
    expect(accessPriceKind('OPEN_WATER_NATURAL', null, false)).toBe('HIDDEN');
    expect(accessPriceKind('OPEN_WATER_NATURAL', 500, false)).toBe('HIDDEN');
  });

  it('keeps pool prices', () => {
    expect(accessPriceKind('INDOOR_ONLY', 750, false)).toBe('PRICE');
    expect(accessPriceKind('INDOOR_ONLY', null, false)).toBe('UNKNOWN');
  });
});

describe('venueLabelNl', () => {
  it('names a Zwemwater.nl warning without saying blauwalg', () => {
    expect(venueLabelNl('Waarschuwing Blauwalg', 'OPEN_WATER_NATURAL')).toBe('Waarschuwing (Zwemwater.nl)');
  });

  it.each([
    ['Officiële Zwemplek', 'OPEN_WATER_NATURAL'],
    ['EU Waterkwaliteit: goed', 'OPEN_WATER_NATURAL'],
    ['Verwarmd Buitenbad', 'OUTDOOR_SEASONAL_POOL'],
  ])('keeps the showable label %s', (label, venueType) => {
    expect(venueLabelNl(label, venueType)).toBe(label);
  });

  it.each([
    [null, 'OPEN_WATER_NATURAL'],
    ['Populairste Keuze', 'INDOOR_ONLY'],
    ['Waarschuwing Blauwalg', 'INDOOR_ONLY'],
  ])('returns null for %s on %s', (label, venueType) => {
    expect(venueLabelNl(label, venueType)).toBeNull();
  });

  it('keeps open-water gating and the source chip working for the new label', () => {
    expect(isShowableVenueLabel('Waarschuwing (Zwemwater.nl)', 'OPEN_WATER_NATURAL')).toBe(true);
    expect(isShowableVenueLabel('Waarschuwing (Zwemwater.nl)', 'INDOOR_ONLY')).toBe(false);
    expect(openWaterChipNl('Waarschuwing (Zwemwater.nl)')).toBe('Natuurwater • Zwemwater.nl');
  });
});

describe('isInferredOperatorName', () => {
  it.each([
    'Gemeente Amsterdam Sportbedrijf',
    'Gemeente Súdwest-Fryslân Sportbedrijf',
    'Rijkswaterstaat / Waterschap',
    'Rijkswaterstaat / Provincie Noord-Holland',
  ])('recognises the ingest fallback %s', (name) => {
    expect(isInferredOperatorName(name)).toBe(true);
  });

  it.each([null, '', 'Sportfondsen Nederland', 'Optisport', 'Gemeente Eindhoven', 'Provincie Zeeland', 'Gemeente Sportbedrijf'])(
    'keeps %s',
    (name) => {
      expect(isInferredOperatorName(name)).toBe(false);
    }
  );

  it('lets the schedule note fall back to "het zwembad"', () => {
    expect(scheduleNoteNl({ level: 'UNVERIFIED' }, null, 'https://x.nl').textNl).toBe(
      'Rooster niet gecontroleerd — check de actuele tijden op de website van het zwembad ↗'
    );
  });
});

describe('isPaidEntryFeeText', () => {
  it.each([
    'Vrije toegang, betaald parkeren',
    "Openbaar betaald parkeren voor auto's",
    "Openbaar, betaald parkeren voor auto's",
    'Betaald parkeren.',
    'OPENBAAR TOEGANKELIJK, BETAALD PARKEREN',
    'Openbaar-onbetaald, maar betaald parkeren',
    'Toegang gratis. Let op: betaald parkeren',
    'Parkeren is betaald',
    'Gratis entree',
    'Vrije entree, betaald parkeren',
    'OPENBAAR ONBETAALD',
    'Alleen voor campinggasten',
    'Openbaar',
    '',
    null,
  ])('is false for %s', (text) => {
    expect(isPaidEntryFeeText(text)).toBe(false);
  });

  it.each([
    'OPENBAAR BETAALD',
    'Openbaar betaald',
    'Toegang tegen betaling.',
    'SEMI_OPENBAAR BETAALD',
    'BETAALD',
    'Hier wordt entreegeld geheven.',
    'Entreeheffing',
    'Openbaar toegankelijk via kaartjesverkoop',
    'Openbaar betaald, onbetaald voor Campinggasten.',
  ])('is true for %s', (text) => {
    expect(isPaidEntryFeeText(text)).toBe(true);
  });
});

describe('waterQualityClassTone', () => {
  it.each([
    ['uitstekend', 'GOOD'],
    ['goed', 'GOOD'],
    ['aanvaardbaar', 'NEUTRAL'],
    ['slecht', 'POOR'],
    ['EU Waterkwaliteit: uitstekend', 'GOOD'],
    ['EU Waterkwaliteit: aanvaardbaar', 'NEUTRAL'],
    ['EU Waterkwaliteit: slecht', 'POOR'],
    ['EU Waterkwaliteit: Slecht', 'POOR'],
  ])('reads %s as %s', (label, tone) => {
    expect(waterQualityClassTone(label)).toBe(tone);
  });

  it.each(['Keurmerk Veilig & Schoon', 'Rijksmonument 1932', ''])('is null for %s', (label) => {
    expect(waterQualityClassTone(label)).toBeNull();
  });
});
