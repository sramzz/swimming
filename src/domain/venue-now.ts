/** "Is it open now?" computed from the visitor's clock. Pure: no I/O, no DOM. Ships to the browser. */
import type { RegularSchedulePeriod, SchoolVacationWindow } from '../db/queries';
import { resolveVenueScheduleAndAlerts } from '../machines/schedule-resolver';
import { isFreshVerification } from './data-trust';
import { evaluateCurrentOpenStatus, type OpenStatusEvaluation } from './open-status';

type Region = 'noord' | 'midden' | 'zuid';
type Holiday = { date: string; name: string };

export interface VenueNowPayload {
  slots: Array<{ day: number; start: string; end: string; label: string }>;
  /** Only set for VERIFIED_PUBLISHED regular periods. */
  verifiedAt: string | null;
  region: Region;
  vacations: SchoolVacationWindow[];
  holidays: Holiday[];
}

export interface AmsterdamNow {
  isoDate: string;
  isoDayOfWeek: number; // 1 = Monday .. 7 = Sunday
  timeHHMM: string;
}

export interface VenueNowView {
  badge: { tone: 'VERIFIED' | 'UNVERIFIED'; textNl: string };
  bannerNl: string | null;
}

export function toAmsterdamNow(now: Date): AmsterdamNow {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Amsterdam',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const isoDate = `${part('year')}-${part('month')}-${part('day')}`;
  return {
    isoDate,
    isoDayOfWeek: new Date(`${isoDate}T00:00:00Z`).getUTCDay() || 7,
    timeHHMM: `${part('hour')}:${part('minute')}`,
  };
}

/** `month` is 1-based; `day` may overflow into the next month. */
function isoDay(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

/** Anonymous Gregorian (Meeus/Jones/Butcher) algorithm; returns the day of March (may exceed 31). */
function easterDayOfMarch(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  return h + l - 7 * m + 22;
}

export function computeDutchPublicHolidays(year: number): Holiday[] {
  const easter = easterDayOfMarch(year);
  const fromEaster = (offset: number) => isoDay(year, 3, easter + offset);
  const koningsdagIsSunday = new Date(Date.UTC(year, 3, 27)).getUTCDay() === 0;
  return [
    { date: isoDay(year, 1, 1), name: 'Nieuwjaarsdag' },
    { date: fromEaster(-2), name: 'Goede Vrijdag' },
    { date: fromEaster(0), name: 'Eerste Paasdag' },
    { date: fromEaster(1), name: 'Tweede Paasdag' },
    { date: isoDay(year, 4, koningsdagIsSunday ? 26 : 27), name: 'Koningsdag' },
    { date: isoDay(year, 5, 5), name: 'Bevrijdingsdag' },
    { date: fromEaster(39), name: 'Hemelvaartsdag' },
    { date: fromEaster(49), name: 'Eerste Pinksterdag' },
    { date: fromEaster(50), name: 'Tweede Pinksterdag' },
    { date: isoDay(year, 12, 25), name: 'Eerste Kerstdag' },
    { date: isoDay(year, 12, 26), name: 'Tweede Kerstdag' },
  ].sort((x, y) => x.date.localeCompare(y.date));
}

export function buildVenueNowPayload(input: {
  slots: Array<{ day_of_week: number; start_time: string; end_time: string; label_nl: string }>;
  regularPeriod: RegularSchedulePeriod | null;
  region: Region;
  vacations: SchoolVacationWindow[];
  buildIsoDate: string;
}): VenueNowPayload {
  const year = Number(input.buildIsoDate.slice(0, 4));
  const period = input.regularPeriod;
  return {
    slots: input.slots.map((s) => ({ day: s.day_of_week, start: s.start_time, end: s.end_time, label: s.label_nl })),
    verifiedAt: period?.verification_state === 'VERIFIED_PUBLISHED' ? period.verified_at : null,
    region: input.region,
    vacations: input.vacations,
    holidays: [...computeDutchPublicHolidays(year), ...computeDutchPublicHolidays(year + 1)].filter(
      (h) => h.date >= input.buildIsoDate
    ),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isListOf(value: unknown, stringKeys: string[], numberKeys: string[] = []): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        isRecord(item) &&
        stringKeys.every((key) => typeof item[key] === 'string') &&
        numberKeys.every((key) => typeof item[key] === 'number')
    )
  );
}

function isVenueNowPayload(value: unknown): value is VenueNowPayload {
  if (!isRecord(value)) return false;
  const { slots, verifiedAt, region, vacations, holidays } = value;
  return (
    isListOf(slots, ['start', 'end', 'label'], ['day']) &&
    (verifiedAt === null || typeof verifiedAt === 'string') &&
    (region === 'noord' || region === 'midden' || region === 'zuid') &&
    isListOf(vacations, ['name', 'from', 'to']) &&
    isListOf(holidays, ['date', 'name'])
  );
}

export function parseVenueNowPayload(text: string | null): VenueNowPayload | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    return isVenueNowPayload(value) ? value : null;
  } catch {
    return null;
  }
}

function badgeTextNl({ activeSlot, nextSlotToday }: OpenStatusEvaluation, verified: boolean): string {
  const hedge = (text: string) => `Waarschijnlijk ${text} — check de website`;
  if (activeSlot) {
    return verified ? `Open tot ${activeSlot.end_time}` : hedge(`open tot ${activeSlot.end_time}`);
  }
  if (nextSlotToday) {
    const text = `open vanaf ${nextSlotToday.start_time}`;
    return verified ? `Vandaag ${text}` : hedge(text);
  }
  return verified ? 'Vandaag gesloten' : hedge('gesloten vandaag');
}

export function buildVenueNowView(payload: VenueNowPayload, now: Date): VenueNowView {
  const { isoDate, isoDayOfWeek, timeHHMM } = toAmsterdamNow(now);
  const holiday = payload.holidays.find((h) => h.date === isoDate) ?? null;
  const vacation = payload.vacations.find((v) => v.from <= isoDate && isoDate <= v.to) ?? null;

  const resolution = resolveVenueScheduleAndAlerts({
    todayIsoDate: isoDate,
    isOutdoorOrOpenWater: false,
    vacationRegion: payload.region,
    publicHolidayNameNl: holiday?.name ?? null,
    activeVacationNameNl: vacation?.name ?? null,
    knmiAlert: null,
    outdoorWaterQualityState: 'CLEAN_APPROVED',
    outdoorWaterTempCelsius: null,
    periods: [],
  });

  const status = evaluateCurrentOpenStatus(
    payload.slots.map((s) => ({
      day_of_week: s.day,
      activity_type: 'BANENZWEMMEN',
      label_nl: s.label,
      start_time: s.start,
      end_time: s.end,
    })),
    { isoDayOfWeek, currentTimeHHMM: timeHHMM }
  );

  // A holiday or vacation may change the roster, so the regular schedule is not evidence then.
  const verified = !holiday && !vacation && isFreshVerification(payload.verifiedAt, now.getTime());

  return {
    badge: { tone: verified ? 'VERIFIED' : 'UNVERIFIED', textNl: badgeTextNl(status, verified) },
    bannerNl: resolution.bannerSeverity !== 'NONE' ? resolution.bannerNl : null,
  };
}
