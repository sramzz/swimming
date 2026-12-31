import { z } from 'zod';
import type { SchoolVacationItem } from './open-apis';

const REGIONS = ['noord', 'midden', 'zuid'] as const;

const trimmed = z.string().trim().min(1);

const responseSchema = z.object({
  content: z
    .array(
      z.object({
        schoolyear: z.string().trim().regex(/^\d{4}-\d{4}$/),
        vacations: z
          .array(
            z.object({
              type: trimmed,
              regions: z
                .array(
                  z.object({
                    region: z.string().trim().pipe(z.enum([...REGIONS, 'heel Nederland'])),
                    startdate: trimmed,
                    enddate: trimmed,
                  })
                )
                .min(1),
            })
          )
          .min(1),
      })
    )
    .min(1),
});

const amsterdamDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Amsterdam',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Calendar date ('YYYY-MM-DD') of an instant in Europe/Amsterdam. */
export function toAmsterdamIsoDate(isoInstant: string): string {
  return amsterdamDate.format(new Date(isoInstant));
}

/** Parses a Rijksoverheid `schoolholidays/schoolyear` response. Throws on an unexpected shape. */
export function parseRijksoverheidSchoolHolidays(json: unknown): SchoolVacationItem[] {
  return responseSchema.parse(json).content.flatMap(({ schoolyear, vacations }) =>
    vacations.flatMap(({ type, regions }) =>
      regions.flatMap(({ region, startdate, enddate }) =>
        (region === 'heel Nederland' ? REGIONS : [region]).map((r) => ({
          schoolYear: schoolyear,
          vacationName: type,
          region: r,
          startDate: toAmsterdamIsoDate(startdate),
          endDate: toAmsterdamIsoDate(enddate),
        }))
      )
    )
  );
}

/** The current and next school year; a school year starts in August. */
export function schoolYearsToHarvest(today: Date): [string, string] {
  const [year, month] = toAmsterdamIsoDate(today.toISOString()).split('-').map(Number);
  const start = month >= 8 ? year : year - 1;
  return [`${start}-${start + 1}`, `${start + 1}-${start + 2}`];
}
