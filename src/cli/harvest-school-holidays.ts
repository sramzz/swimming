import path from 'node:path';
import { createDatabase, applyDetailedSchema } from '../db/client';
import { syncSchoolVacations, type SchoolVacationItem } from '../ingestion/open-apis';
import {
  parseRijksoverheidSchoolHolidays,
  schoolYearsToHarvest,
} from '../ingestion/school-holidays-parser';
import { createRunLogger } from '../lib/logger';

const API_BASE = 'https://opendata.rijksoverheid.nl/v1/infotypes/schoolholidays/schoolyear';

async function fetchSchoolYear(schoolYear: string): Promise<SchoolVacationItem[]> {
  const url = `${API_BASE}/${schoolYear}?output=json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const items = parseRijksoverheidSchoolHolidays(await res.json());
  if (items.some((item) => item.schoolYear !== schoolYear)) {
    throw new Error(`Response for ${url} contains another school year`);
  }
  return items;
}

const dbPath = path.resolve(process.cwd(), 'data/allezwembaden.sqlite');
const logger = createRunLogger({ runId: `${new Date().toISOString().slice(0, 10)}_school_holidays` });

try {
  const schoolYears = schoolYearsToHarvest(new Date());
  logger.info('HOLIDAYS_FETCH', 'Fetching Rijksoverheid school holidays', {
    schoolYears: schoolYears.join(','),
  });
  const items = (await Promise.all(schoolYears.map(fetchSchoolYear))).flat();

  const db = createDatabase(dbPath);
  try {
    applyDetailedSchema(db);
    const { syncedCount } = await syncSchoolVacations(db, async () => items);
    logger.info('HOLIDAYS_COMPLETE', 'School holidays synced', { syncedCount, dbPath });
    console.log(`Synced ${syncedCount} school vacation rows (${schoolYears.join(', ')}) into ${dbPath}`);
  } finally {
    db.close();
  }
} catch (err) {
  const reason = err instanceof Error ? err.message : String(err);
  logger.error('HOLIDAYS_FAILED', 'School holiday harvest failed; nothing written', { reason });
  console.error(`School holiday harvest failed: ${reason}`);
  process.exit(1);
}
