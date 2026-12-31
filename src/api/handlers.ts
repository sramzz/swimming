import type { SqliteDatabase } from '../db/client';

export interface HealthCheckResult {
  ok: boolean;
  dbConnected: boolean;
  venuesCount: number;
  timestamp: string;
}

export function handleHealthCheckQuery(db: SqliteDatabase): HealthCheckResult {
  const row = db.prepare('SELECT COUNT(*) as c FROM venues').get() as { c: number };
  return {
    ok: true,
    dbConnected: true,
    venuesCount: row.c,
    timestamp: new Date().toISOString(),
  };
}

export interface RecordClickInput {
  venueId: string;
  clickTargetType:
    | 'OFFICIAL_TICKETS_CALCULATOR'
    | 'OFFICIAL_ZWEMLES_SIGNUP'
    | 'OFFICIAL_WEBSITE'
    | 'GOOGLE_MAPS_ROUTE'
    | 'AFFILIATE_STUB_PRODUCT';
  clickDate?: string;
}

export function handleRecordOutboundClickCommand(
  db: SqliteDatabase,
  input: RecordClickInput
): void {
  const clickDate = input.clickDate ?? new Date().toISOString().slice(0, 10);
  db.prepare(
    `INSERT INTO outbound_click_daily_counts (click_date, venue_id, click_target_type, clicks_count)
     VALUES (@clickDate, @venueId, @clickTargetType, 1)
     ON CONFLICT(click_date, venue_id, click_target_type)
     DO UPDATE SET clicks_count = clicks_count + 1`
  ).run({
    clickDate,
    venueId: input.venueId,
    clickTargetType: input.clickTargetType,
  });
}
