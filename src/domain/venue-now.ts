/** "Is it open now?" computed from the visitor's clock. Pure: no I/O, no DOM. Ships to the browser. */
import type { RegularSchedulePeriod, SchoolVacationWindow } from '../db/queries';
import { isFreshVerification } from './data-trust';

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
  /** Only for a fresh, verified schedule outside holidays; otherwise the page keeps its static note. */
  badge: { textNl: string } | null;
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

type TimeRange = { start: string; end: string };

/** The day's slots in start order, with back-to-back or overlapping slots joined into one. */
function mergedSlotsOn(slots: VenueNowPayload['slots'], day: number): TimeRange[] {
  const merged: TimeRange[] = [];
  for (const { start, end } of slots.filter((s) => s.day === day).sort((a, b) => a.start.localeCompare(b.start))) {
    const last = merged.at(-1);
    if (last && start <= last.end) {
      if (end > last.end) last.end = end;
    } else {
      merged.push({ start, end });
    }
  }
  return merged;
}

function badgeTextNl(slots: TimeRange[], timeHHMM: string): string {
  const active = slots.find((s) => s.start <= timeHHMM && timeHHMM < s.end);
  if (active) return `Open tot ${active.end}`;
  const next = slots.find((s) => s.start > timeHHMM);
  return next ? `Vandaag open vanaf ${next.start}` : 'Vandaag gesloten';
}

const CHECK_WEBSITE_NL = 'Aangepaste tijden mogelijk — check de website van het zwembad.';

export function buildVenueNowView(payload: VenueNowPayload, now: Date): VenueNowView {
  const { isoDate, isoDayOfWeek, timeHHMM } = toAmsterdamNow(now);
  const holiday = payload.holidays.find((h) => h.date === isoDate);
  const vacation = payload.vacations.find((v) => v.from <= isoDate && isoDate <= v.to);
  const region = payload.region.charAt(0).toUpperCase() + payload.region.slice(1);
  const bannerNl = holiday
    ? `Let op: vandaag is het ${holiday.name}. ${CHECK_WEBSITE_NL}`
    : vacation
      ? `Let op: het is ${vacation.name} (Regio ${region}). ${CHECK_WEBSITE_NL}`
      : null;

  // A holiday or vacation may change the roster, so the regular schedule is not evidence then.
  const verified = !bannerNl && isFreshVerification(payload.verifiedAt, now.getTime());

  return {
    badge: verified ? { textNl: badgeTextNl(mergedSlotsOn(payload.slots, isoDayOfWeek), timeHHMM) } : null,
    bannerNl,
  };
}
