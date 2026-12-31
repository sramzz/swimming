import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  parseRijksoverheidSchoolHolidays,
  schoolYearsToHarvest,
  toAmsterdamIsoDate,
} from '@/ingestion/school-holidays-parser';

const fixture: unknown = JSON.parse(
  fs.readFileSync(
    path.resolve(process.cwd(), 'tests/fixtures/rijksoverheid/schoolholidays-2026-2027.json'),
    'utf-8'
  )
);

describe('parseRijksoverheidSchoolHolidays', () => {
  const items = parseRijksoverheidSchoolHolidays(fixture);
  const find = (name: string, region: string) =>
    items.find((i) => i.vacationName === name && i.region === region);

  it('returns every vacation for all three regions, expanding "heel Nederland"', () => {
    // 5 vacations x 3 regions
    expect(items).toHaveLength(15);
    for (const name of ['Herfstvakantie', 'Kerstvakantie', 'Voorjaarsvakantie', 'Meivakantie', 'Zomervakantie']) {
      expect(items.filter((i) => i.vacationName === name).map((i) => i.region).sort()).toEqual([
        'midden',
        'noord',
        'zuid',
      ]);
    }
    expect(items.every((i) => i.schoolYear === '2026-2027')).toBe(true);
  });

  it('converts instants to Amsterdam calendar dates', () => {
    expect(find('Herfstvakantie', 'noord')).toMatchObject({ startDate: '2026-10-10', endDate: '2026-10-18' });
    expect(find('Kerstvakantie', 'noord')).toMatchObject({ startDate: '2026-12-19', endDate: '2027-01-03' });
  });

  it('throws on missing content, vacations or regions', () => {
    expect(() => parseRijksoverheidSchoolHolidays({})).toThrow(/content/);
    expect(() => parseRijksoverheidSchoolHolidays({ content: [{ schoolyear: '2026-2027' }] })).toThrow(
      /vacations/
    );
    expect(() =>
      parseRijksoverheidSchoolHolidays({
        content: [{ schoolyear: '2026-2027', vacations: [{ type: 'Herfstvakantie' }] }],
      })
    ).toThrow(/regions/);
  });
});

describe('toAmsterdamIsoDate', () => {
  it('uses the Europe/Amsterdam calendar day', () => {
    expect(toAmsterdamIsoDate('2026-10-18T21:59:00.000Z')).toBe('2026-10-18');
    expect(toAmsterdamIsoDate('2027-01-03T22:59:00.000Z')).toBe('2027-01-03');
    expect(toAmsterdamIsoDate('2026-12-31T23:30:00.000Z')).toBe('2027-01-01');
  });
});

describe('schoolYearsToHarvest', () => {
  it.each([
    ['2026-08-01T12:00:00Z', ['2026-2027', '2027-2028']],
    ['2026-12-31T12:00:00Z', ['2026-2027', '2027-2028']],
    ['2027-01-15T12:00:00Z', ['2026-2027', '2027-2028']],
    ['2027-07-31T12:00:00Z', ['2026-2027', '2027-2028']],
    ['2027-08-01T12:00:00Z', ['2027-2028', '2028-2029']],
  ])('%s -> current and next school year', (today, expected) => {
    expect(schoolYearsToHarvest(new Date(today))).toEqual(expected);
  });
});
