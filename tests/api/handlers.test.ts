import { describe, it, expect } from 'vitest';
import { createDatabase, applyDetailedSchema } from '@/db/client';
import { seedInitialDataset } from '@/db/seed';
import {
  handleHealthCheckQuery,
  handleRecordOutboundClickCommand,
} from '@/api/handlers';

describe('Edge API Handlers: Health & Click Telemetry', () => {
  it('returns healthy status from handleHealthCheckQuery', () => {
    const db = createDatabase(':memory:');
    applyDetailedSchema(db);
    seedInitialDataset(db);

    const health = handleHealthCheckQuery(db);
    expect(health.ok).toBe(true);
    expect(health.venuesCount).toBeGreaterThanOrEqual(6);
    db.close();
  });

  it('increments daily outbound click counts per venue and target type', () => {
    const db = createDatabase(':memory:');
    applyDetailedSchema(db);
    seedInitialDataset(db);

    handleRecordOutboundClickCommand(db, {
      venueId: 'venue-de-mirandabad',
      clickTargetType: 'OFFICIAL_TICKETS_CALCULATOR',
      clickDate: '2026-10-21',
    });
    handleRecordOutboundClickCommand(db, {
      venueId: 'venue-de-mirandabad',
      clickTargetType: 'OFFICIAL_TICKETS_CALCULATOR',
      clickDate: '2026-10-21',
    });

    const row = db
      .prepare(
        `SELECT clicks_count FROM outbound_click_daily_counts
         WHERE venue_id = 'venue-de-mirandabad' AND click_date = '2026-10-21'`
      )
      .get() as { clicks_count: number };
    expect(row.clicks_count).toBe(2);
    db.close();
  });
});
