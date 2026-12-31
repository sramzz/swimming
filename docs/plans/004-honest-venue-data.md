# Honest Venue Data (Spec 004) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every value on zwemkaart.nl is either sourced (source + date) or visibly labelled as an indication; status claims without a source are removed; "now"-type statements are computed in the visitor's browser.

**Architecture:** Pure rules live in `src/domain/` (trust classification, label filter, photo labelling, "now" view, unsourced-claim scanner) and are tested first. Pages and islands only call those rules. A small JSON payload per venue page feeds one shared, cached module script that fills a reserved badge slot and a below-the-fold holiday banner. Official school holidays come from the Rijksoverheid open-data API through an ingestion CLI into local SQLite; public holidays are computed. A 16th `audit:seo` check scans every built page for unsourced claims.

**Tech Stack:** Astro 5 SSG, Preact islands, Tailwind, TypeScript strict, Vitest, better-sqlite3 (build), Cloudflare Worker + D1 (runtime API only).

**Spec:** [`docs/specs/004-honest-venue-data.md`](../specs/004-honest-venue-data.md)

## Global Constraints

- TDD per AGENTS.md: a failing Vitest test before each change; `src/domain/` and `src/ingestion/` stay pure (no network, filesystem or DB).
- `pnpm lint` and `pnpm typecheck`: 0 errors, 0 warnings, no `any`.
- No new official-sounding wording on unsourced content: "officieel", "actueel", "live", "geverifieerd" (spec §5).
- No URL, canonical or title-keyword changes (SEO recovery). Meta-description rewording only.
- Venue page HTML growth ≤ 3 KB gzipped (baseline: `dist/zwembad/amsterdam/het-marnix-amsterdam/index.html`, 66,398 bytes raw on 2026-12-30). Shared "now" script ≤ 3 KB gzipped (target 2 KB), emitted as a `/_astro/*.js` file, not inlined.
- No layout shift on mobile (85% of traffic): the badge has a reserved line in the static HTML; the holiday banner is inserted below the fold (inside the timetable section).
- `pnpm build` reads local SQLite only. No remote D1 writes in this plan; the `lead_requests` table and its stored row stay untouched.
- `pnpm test` appends a row to `database-context/run-history.md`; remove it before every commit (`sed -i '' '/_national_ingest/d' database-context/run-history.md` for that date's row, confirm with `git diff --quiet database-context/run-history.md`).
- Commit per task on branch `fix/seo-crawlability-and-trust`. The owner approved committing and deploying this work (2026-12-31); deploy once at the end, after the full gate.
- Dates shown to visitors use Dutch long form in Europe/Amsterdam ("9 november 2026").

## Review Focus

1. **Visitor not in the Netherlands, or a DST change day**: the badge must use Europe/Amsterdam time, not the device zone. Pinned in Task 4 (`2026-12-31T23:30:00Z` is 1 January in Amsterdam, a public holiday; `2027-03-28T01:30:00Z` is 03:30 CEST).
2. **JavaScript off or the script fails**: the timetable is still in the HTML, the badge line stays empty at its reserved height, nothing shifts. Pinned in Task 7 (dist test: slot present, empty, fixed min-height).
3. **Missing or malformed payload** (venue without slots, truncated JSON): the script does nothing and throws nothing. Pinned in Task 4 (`parseVenueNowPayload` returns `null`).
4. **Stale build**: a schedule verified at build but older than 14 days at view time must turn orange; holidays past the payload's coverage just show no banner. Pinned in Task 4.
5. **Venue without an official website**: notes and CTAs must not render a "↗" link that goes nowhere (POLA). Pinned in Task 3 (`scheduleNoteNl`, `priceNoteNl` with `websiteUrl: null`).

---

### Task 1: Redirect `/zwembad/castricum/egmond`

**Files:**
- Modify: `src/data/legacy-url-redirects.json`
- Test: `tests/domain/legacy-redirects.test.ts`

**Interfaces:** Consumes `resolveLegacyRedirect(pathname: string): string | null` (existing).

- [ ] **Step 1: Write the failing test** in `tests/domain/legacy-redirects.test.ts`:
  `it('sends the ambiguous old Egmond beach page to the Egmond aan Zee hub', () => expect(resolveLegacyRedirect('/zwembad/castricum/egmond')).toBe('/steden/egmond-aan-zee'))`.
- [ ] **Step 2: Run** `pnpm vitest run tests/domain/legacy-redirects.test.ts`. Expected: FAIL, received `null`.
- [ ] **Step 3: Add** `"/zwembad/castricum/egmond": "/steden/egmond-aan-zee"` to the JSON map (8 Egmond beaches exist in `bergen-nh` and the old URL has no spot id, so the hub is the only honest target; precedent: `heemskerk/castricum → /steden/castricum`).
- [ ] **Step 4: Run** `pnpm vitest run tests/domain/legacy-redirects.test.ts tests/domain/moved-venue-redirects.test.ts`. Expected: PASS (the existing "every target is current" test also covers the new target).
- [ ] **Step 5: Commit** with the spec and this plan: `git add docs/specs/004-honest-venue-data.md docs/plans/004-honest-venue-data.md src/data/legacy-url-redirects.json tests/domain/legacy-redirects.test.ts && git commit -m "fix(seo): 301 the ambiguous castricum/egmond URL to the Egmond aan Zee hub"`. Set spec status to "Approved 2026-12-31" first.

### Task 2: Venue data needed for trust (queries)

**Files:**
- Modify: `src/db/queries.ts` (`VenueDetail`, `getVenueByCityAndSlug`, new `listSchoolVacationsForRegion`)
- Test: `tests/db/queries.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ScheduleVerificationState = 'VERIFIED_PUBLISHED' | 'CONFIRMED_REGULAR' | 'UNCONFIRMED_FALLBACK';
  export interface RegularSchedulePeriod { verification_state: ScheduleVerificationState; verified_at: string | null }
  export type WaterQualityState = 'CLEAN_APPROVED' | 'WARNING_BLAUWALG' | 'WARNING_ZWEMMERSJEUK' | 'NEGATIVE_SWIM_ADVICE' | 'SWIMMING_BAN';
  export interface ZwemwaterQuality { state: WaterQualityState; harvested_at: string }
  // VenueDetail gains:
  regular_period: RegularSchedulePeriod | null;   // highest-priority REGULAR_WINTER/REGULAR_SUMMER period
  water_quality: ZwemwaterQuality | null;          // current outdoor_conditions row, only when source_authority = 'ZWEMWATER_NL'
  export interface SchoolVacationWindow { name: string; from: string; to: string } // ISO dates, inclusive
  export function listSchoolVacationsForRegion(db: SqliteDatabase, region: 'noord' | 'midden' | 'zuid', fromIsoDate: string): SchoolVacationWindow[]; // end_date >= fromIsoDate, ordered by start_date
  ```

- [ ] **Step 1: Write failing tests** (same in-memory seeded DB setup as the existing tests in the file):
  - `regular_period` for `de-mirandabad` equals `{ verification_state: 'VERIFIED_PUBLISHED', verified_at: '2026-10-01T10:00:00Z' }`.
  - after inserting a current `outdoor_conditions` row `(source_authority 'ZWEMWATER_NL', water_quality_state 'WARNING_BLAUWALG', measured_at '2026-11-09T20:37:18.038Z')` for a venue, `water_quality` equals `{ state: 'WARNING_BLAUWALG', harvested_at: '2026-11-09T20:37:18.038Z' }`; a `RIJKSWATERSTAAT` row yields `null`.
  - `listSchoolVacationsForRegion` returns only the region's rows with `to >= fromIsoDate`, sorted by `from`.
- [ ] **Step 2: Run** `pnpm vitest run tests/db/queries.test.ts`. Expected: FAIL (properties undefined / function missing).
- [ ] **Step 3: Implement** the two extra selects in `getVenueByCityAndSlug` (extend the existing `outdoor_conditions` select with `water_quality_state, measured_at, source_authority`) and `listSchoolVacationsForRegion`.
- [ ] **Step 4: Run** the file again. Expected: PASS. Run `pnpm typecheck`: 0/0.
- [ ] **Step 5: Commit** `feat(data): expose schedule verification, Zwemwater quality and school holidays to pages`.

### Task 3: Trust rules, label filter, honest photo labels, copy helpers (pure)

**Files:**
- Create: `src/domain/data-trust.ts`
- Modify: `src/domain/venue-photos.ts`
- Test: `tests/domain/data-trust.test.ts`, `tests/domain/venue-photos.test.ts`

**Interfaces:**
- Consumes: `RegularSchedulePeriod` (Task 2).
- Produces (all in `src/domain/data-trust.ts` unless noted):
  ```ts
  export const SCHEDULE_FRESH_DAYS = 14;
  export type DataTrust = { level: 'VERIFIED'; verifiedAt: string; sourceLabel: string } | { level: 'UNVERIFIED' };
  export function isFreshVerification(verifiedAt: string | null, nowMs: number): boolean;
  export function classifyScheduleTrust(period: RegularSchedulePeriod | null, nowIso: string, sourceLabel: string): DataTrust;
  export function sourceLabelFromUrl(url: string | null): string;         // 'sportfondsen.nl' (no www); null → 'website van het zwembad'
  export function formatDutchDate(isoInstantOrDate: string): string;      // Europe/Amsterdam, '9 november 2026'
  export function isShowableVenueLabel(label: string | null | undefined, venueType: string): boolean;
  export function venueTypeLabelNl(venueType: string): string;
  export function scheduleNoteNl(trust: DataTrust, operatorName: string | null, websiteUrl: string | null): { tone: 'VERIFIED' | 'UNVERIFIED'; textNl: string; href: string | null };
  export function priceNoteNl(websiteUrl: string | null): { textNl: string; href: string | null };
  export function waitlistIndicationNl(minWeeks: number, maxWeeks: number): string;
  // src/domain/venue-photos.ts
  export interface VenueHeroPhoto { url: string; alt_nl: string; badge_nl?: string; is_stock: boolean }
  export function isStockPhotoUrl(url: string): boolean;  // true unless url is in VERIFIED_VENUE_PHOTO_URLS (Ruling F: only checked photos count as venue photos)
  export function galleryLabelNl(photos: VenueHeroPhoto[], venueName: string): string;
  ```

- [ ] **Step 1: Write failing tests** with these exact expectations:
  - `classifyScheduleTrust({verification_state:'VERIFIED_PUBLISHED', verified_at:'2026-12-20T08:00:00Z'}, '2026-12-31T12:00:00Z', 'x.nl')` → `{ level:'VERIFIED', verifiedAt:'2026-12-20T08:00:00Z', sourceLabel:'x.nl' }`; same with `verified_at:'2026-12-01T08:00:00Z'` → `{ level:'UNVERIFIED' }`; `CONFIRMED_REGULAR` with a date → UNVERIFIED; `null` → UNVERIFIED.
  - `isShowableVenueLabel`: false for `'Populairste Keuze'`, `'Direct Beschikbaar'`, `'NRZ Licentiehouder'`, `'Keurmerk Veilig & Schoon'`, `'Gemeente Amsterdam Keurmerk'`, `'KNZB Topsportlocatie'`, `'Grootste Zwembad van Breda'`, `'Mooiste Zwembad van de Wereld (AIT Award)'`, `null`, `''`; true for `'Verwarmd Buitenbad'`, `'Subtropisch Zwemparadijs'`, `'Zoutelektrolyse (Huidvriendelijk)'`, `'Rijksmonument 1932'`, `'50m Wedstrijdbad & Recreatiebad'`; `'Officiële Zwemplek'`, `'Negatief Zwemadvies'`, `'Waarschuwing Blauwalg'`, `'Zwemverbod'`, `'EU Waterkwaliteit: goed'` true for `OPEN_WATER_NATURAL` and false for `INDOOR_ONLY`.
    Rule: Zwemwater allowlist first (open water only: those five exact labels and `/^EU Waterkwaliteit: /`), then deny `/offici|erken|certific|gecontroleerd|keurmerk|licentie|nrz|knzb|topsport|populair|direct beschikbaar|live|actue|mooiste|grootste|beste|award/i`.
  - `venueTypeLabelNl`: `INDOOR_ONLY` → `'Overdekt zwembad'`, `INDOOR_AND_OUTDOOR` → `'Zwembad met binnen- en buitenbad'`, `OUTDOOR_SEASONAL_POOL` → `'Openluchtbad'`, `SUBTROPICAL_PARADISE` → `'Subtropisch zwembad'`, `BOUTIQUE_SWIM_SCHOOL_POOL` → `'Zwemschool met eigen bad'`, `OPEN_WATER_NATURAL` → `'Zwemwaterlocatie'`.
  - `scheduleNoteNl({level:'UNVERIFIED'}, 'Sportfondsen', 'https://x.nl')` → `{ tone:'UNVERIFIED', textNl:'Rooster niet gecontroleerd — check de actuele tijden op de website van Sportfondsen ↗', href:'https://x.nl' }`; with `(…, null, null)` → `textNl:'Rooster niet gecontroleerd — check de tijden bij het zwembad'`, `href:null`; verified → `textNl:'Gecontroleerd op 20 december 2026, bron: x.nl'`.
  - `priceNoteNl('https://x.nl')` → `{ textNl:'Indicatie, niet gecontroleerd — actuele prijzen op de website ↗', href:'https://x.nl' }`; `priceNoteNl(null)` → `{ textNl:'Indicatie, niet gecontroleerd — check de prijzen bij het zwembad', href:null }`.
  - `waitlistIndicationNl(6,6)` → `'Indicatie wachttijd: ± 6 weken (niet gecontroleerd)'`; `(6,14)` → `'Indicatie wachttijd: ± 6–14 weken (niet gecontroleerd)'`.
  - `formatDutchDate('2026-11-09T20:37:18.038Z')` → `'9 november 2026'`.
  - Photos: `parseVenuePhotos` on a venue whose `hero_photos_json` holds one stock and one `/images/venues/official/x.webp` photo returns the stock one as `{ is_stock:true, alt_nl:'Sfeerbeeld, geen foto van {name}', badge_nl:'Sfeerbeeld' }` and the official one as `{ is_stock:false, alt_nl:'Foto van {name}' }` without a badge; the generator path (no JSON) is labelled the same way. `galleryLabelNl(allStock,'X')` → `"Sfeerbeelden, geen foto's van X"`; with any official photo → `"Foto's van X"`.
- [ ] **Step 2: Run** `pnpm vitest run tests/domain/data-trust.test.ts tests/domain/venue-photos.test.ts`. Expected: FAIL (module missing / old labels).
- [ ] **Step 3: Implement.** Labelling is applied at the end of `parseVenuePhotos` for both paths so cards, venue pages and the homepage JSON all inherit it. `formatDutchDate` uses `Intl.DateTimeFormat('nl-NL', { timeZone:'Europe/Amsterdam', day:'numeric', month:'long', year:'numeric' })`.
- [ ] **Step 4: Run** the two files, then `pnpm test`. Expected: PASS (fix any existing photo-test expectations that asserted old alt text, and say so in the commit body).
- [ ] **Step 5: Commit** `feat(trust): pure trust, label and photo-honesty rules`.

### Task 4: "Now" logic for the browser (pure)

**Files:**
- Create: `src/domain/venue-now.ts`
- Modify: `src/machines/schedule-resolver.ts` (two unverified banner texts)
- Test: `tests/domain/venue-now.test.ts`, `tests/machines/schedule-resolver.test.ts`

**Interfaces:**
- Consumes: `evaluateCurrentOpenStatus(slots, clock)` (`src/domain/open-status.ts`), `resolveVenueScheduleAndAlerts(input)` (`src/machines/schedule-resolver.ts`), `isFreshVerification` (Task 3), `SchoolVacationWindow` and `RegularSchedulePeriod` (Task 2).
- Produces:
  ```ts
  export interface VenueNowPayload {
    slots: Array<{ day: number; start: string; end: string; label: string }>;
    verifiedAt: string | null;                 // only for VERIFIED_PUBLISHED regular periods
    region: 'noord' | 'midden' | 'zuid';
    vacations: SchoolVacationWindow[];
    holidays: Array<{ date: string; name: string }>;
  }
  export interface AmsterdamNow { isoDate: string; isoDayOfWeek: number; timeHHMM: string }
  export function toAmsterdamNow(now: Date): AmsterdamNow;
  export function computeDutchPublicHolidays(year: number): Array<{ date: string; name: string }>;
  export function buildVenueNowPayload(input: { slots: Array<{ day_of_week: number; start_time: string; end_time: string; label_nl: string }>; regularPeriod: RegularSchedulePeriod | null; region: 'noord' | 'midden' | 'zuid'; vacations: SchoolVacationWindow[]; buildIsoDate: string }): VenueNowPayload; // holidays: build year + next year, date >= buildIsoDate
  export function parseVenueNowPayload(text: string | null): VenueNowPayload | null;
  export interface VenueNowView { badge: { tone: 'VERIFIED' | 'UNVERIFIED'; textNl: string }; bannerNl: string | null }
  export function buildVenueNowView(payload: VenueNowPayload, now: Date): VenueNowView;
  ```

- [ ] **Step 1: Write failing tests** (payload fixture: Wednesday slot `{day:3,start:'07:00',end:'09:30',label:'Banenzwemmen'}`, region `noord`, vacation `{name:'Kerstvakantie',from:'2026-12-19',to:'2027-01-03'}`, holidays from `computeDutchPublicHolidays(2026/2027)`):
  - `computeDutchPublicHolidays(2026)` contains `{date:'2026-04-03',name:'Goede Vrijdag'}`, `'2026-04-05' Eerste Paasdag`, `'2026-04-06' Tweede Paasdag`, `'2026-04-27' Koningsdag`, `'2026-05-05' Bevrijdingsdag`, `'2026-05-14' Hemelvaartsdag`, `'2026-05-24' Eerste Pinksterdag`, `'2026-05-25' Tweede Pinksterdag`, `'2026-01-01' Nieuwjaarsdag`, `'2026-12-25' Eerste Kerstdag`, `'2026-12-26' Tweede Kerstdag` (11 entries); `computeDutchPublicHolidays(2025)` has Koningsdag on `'2025-04-26'` (27 April was a Sunday). Easter via the anonymous Gregorian algorithm.
  - `toAmsterdamNow(new Date('2026-12-31T23:30:00Z'))` → `{isoDate:'2027-01-01', isoDayOfWeek:5, timeHHMM:'00:30'}`; `toAmsterdamNow(new Date('2027-03-28T01:30:00Z'))` → `timeHHMM:'03:30'`.
  - Weekday morning outside holidays (`2027-01-13T07:15:00Z`, Wednesday 08:15 Amsterdam), unverified → badge `{tone:'UNVERIFIED', textNl:'Waarschijnlijk open tot 09:30 — check de website'}`, `bannerNl:null`. Earlier (`06:00Z`) → `'Waarschijnlijk open vanaf 07:00 — check de website'`. Sunday evening (`2027-01-17T18:00:00Z`) → `'Waarschijnlijk gesloten vandaag — check de website'`.
  - Verified 3 days before now → `{tone:'VERIFIED', textNl:'Open tot 09:30'}` / `'Vandaag open vanaf 07:00'` / `'Vandaag gesloten'`; verified 15 days before → UNVERIFIED wording.
  - Inside Kerstvakantie (`2026-12-30T09:00:00Z`) → `bannerNl:'Let op: het is Kerstvakantie (Regio Noord). Aangepaste tijden mogelijk — check de website van het zwembad.'` and the badge tone is UNVERIFIED even when the regular schedule is fresh (spec 002: holiday without verified roster = 🟠).
  - Koningsdag (`2027-04-27T08:00:00Z`) → `bannerNl:'Let op: vandaag is het Koningsdag. Aangepaste tijden mogelijk — check de website van het zwembad.'`.
  - `parseVenueNowPayload('{"slots":')` → `null`; `parseVenueNowPayload(null)` → `null`; valid JSON missing `slots` → `null`.
  - `buildVenueNowPayload` with `regularPeriod {CONFIRMED_REGULAR, verified_at:'…'}` → `verifiedAt:null`; holidays all `>= buildIsoDate`.
  - Update `tests/machines/schedule-resolver.test.ts` expectations for the two unverified banners to the copy above.
- [ ] **Step 2: Run** `pnpm vitest run tests/domain/venue-now.test.ts tests/machines/schedule-resolver.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `buildVenueNowView`: Amsterdam now → `findActive` holiday (exact date) / vacation (`from <= isoDate <= to`) → call `resolveVenueScheduleAndAlerts({ todayIsoDate, isOutdoorOrOpenWater:false, vacationRegion, publicHolidayNameNl, activeVacationNameNl, knmiAlert:null, outdoorWaterQualityState:'CLEAN_APPROVED', outdoorWaterTempCelsius:null, periods:[] })` for the banner (keep `bannerSeverity !== 'NONE'` rule); badge from `evaluateCurrentOpenStatus(slots, { isoDayOfWeek, currentTimeHHMM })` state with the copy above; tone VERIFIED only if `isFreshVerification(verifiedAt, now.getTime())` and no holiday/vacation is active. In the resolver, change only the `HOLIDAY_UNCONFIRMED_FALLBACK` and `VACATION_UNCONFIRMED_FALLBACK` texts.
- [ ] **Step 4: Run** both files, then `pnpm lint && pnpm typecheck`. Expected: PASS, 0/0.
- [ ] **Step 5: Commit** `feat(now): compute open status and holiday notices from the visitor's clock (pure)`.

### Task 5: Official school holidays into SQLite

**Files:**
- Create: `src/ingestion/school-holidays-parser.ts`, `src/cli/harvest-school-holidays.ts`, `tests/fixtures/rijksoverheid/schoolholidays-2026-2027.json` (verbatim API response saved 2026-12-31), `tests/ingestion/school-holidays-parser.test.ts`
- Modify: `src/ingestion/open-apis.ts` (`syncSchoolVacations`), `src/db/seed.ts` (drop the hard-coded autumn rows), `package.json` (script `"harvest:holidays": "tsx src/cli/harvest-school-holidays.ts"`), `tests/ingestion/open-apis.test.ts`

**Interfaces:**
- Consumes: `SchoolVacationItem` (`src/ingestion/open-apis.ts`).
- Produces:
  ```ts
  export function toAmsterdamIsoDate(isoInstant: string): string;
  export function parseRijksoverheidSchoolHolidays(json: unknown): SchoolVacationItem[]; // throws on missing content/vacations/regions
  export function schoolYearsToHarvest(today: Date): [string, string]; // Aug–Dec 2026 and Jan–Jul 2027 → ['2026-2027','2027-2028'] / ['2026-2027','2027-2028']; Aug 2027 → ['2027-2028','2028-2029']
  export async function syncSchoolVacations(db: SqliteDatabase, fetcher: () => Promise<SchoolVacationItem[]>): Promise<{ syncedCount: number }>; // fetcher now required
  ```
  Source URL: `https://opendata.rijksoverheid.nl/v1/infotypes/schoolholidays/schoolyear/{YYYY-YYYY}?output=json`.

- [ ] **Step 1: Write failing tests:**
  - Parsing the fixture gives 21 items for 2026-2027 (Herfst/Voorjaar/Zomer × 3 regions + Kerst/Mei "heel Nederland" expanded to 3 each); names trimmed (`'Herfstvakantie'`); Herfst noord `{startDate:'2026-10-10', endDate:'2026-10-18'}`; Kerst noord `{startDate:'2026-12-19', endDate:'2027-01-03'}` (end `2027-01-03T22:59:00.000Z` is 23:59 Amsterdam); `schoolYear:'2026-2027'`.
  - `toAmsterdamIsoDate('2026-10-18T21:59:00.000Z')` → `'2026-10-18'`; `('2027-01-03T22:59:00.000Z')` → `'2027-01-03'`.
  - `parseRijksoverheidSchoolHolidays({})` throws.
  - `syncSchoolVacations` replaces all rows of the fetched school year (seed a stale `'2026-herfst-noord'` row with `school_year '2026-2027'`, sync, expect it gone and 21 rows present); a fetcher that rejects or returns `[]` leaves existing rows untouched and rejects.
- [ ] **Step 2: Run** `pnpm vitest run tests/ingestion/school-holidays-parser.test.ts tests/ingestion/open-apis.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Sync: one transaction — `DELETE FROM nl_school_vacations WHERE school_year IN (…fetched years)` then insert (existing id scheme `${schoolYear}-${name.toLowerCase()}-${region}`, `scrape_trigger_date` = start − 14 days). CLI: fetch both years with global `fetch` (20 s timeout), parse, sync; on any error log via `createRunLogger`, exit 1, write nothing. Remove the `nl_school_vacations` insert from `seed.ts` (it re-created wrong dates; the `nl_public_holidays` insert stays, it is no longer read).
- [ ] **Step 4: Run** the tests, then `pnpm harvest:holidays` against `data/allezwembaden.sqlite`. Expected: tests PASS; `sqlite3 data/allezwembaden.sqlite "select count(*) from nl_school_vacations"` → 42, and no row with id `2026-herfst-%`.
- [ ] **Step 5: Commit** `feat(ingestion): official school holidays from Rijksoverheid open data`.

### Task 6: Honest SEO text and structured data

**Files:**
- Modify: `src/domain/seo-aggregator.ts`, callers in `src/pages/zwembad/[stad]/[slug].astro`, `src/pages/steden/[stad]/index.astro`, `src/pages/steden/[stad]/[intent].astro` (only argument changes)
- Test: `tests/domain/seo-aggregator.test.ts`

**Interfaces:**
- `VenueJsonLdInput`: remove `minPriceCents`; add `isAccessibleForFree: boolean | null` (sourced only: `zwemwaterMeta ? !zwemwaterMeta.isPaidAccess : null`); `images` receives only non-stock photo URLs. No `offers` key is ever emitted (no verified prices exist; piece 3 re-adds it with provenance).
- `amenityFeature` only for `SALT_ELECTROLYSIS` (`'Zoutelektrolyse'`), `UV_LOW_CHLORINE` (`'UV / chloorarm'`), `NATURAL_UNTREATED` (`'Natuurwater (onbehandeld)'`); omitted for `TRADITIONAL_CHLORINE` (the ingest default, `inferWaterTreatmentFromText`).
- `CitySeoSummaryInput`: drop `cheapestVenueName`.

- [ ] **Step 1: Write failing tests** (exact strings):
  - pool description: `` `Banenzwemmen, openingstijden, entreeprijzen en zwemles bij ${q}${addressPart} in ${place}. Met indicatieve tijden en prijzen en een directe link naar de website van het zwembad.` ``
  - open-water description: `` `Zwemwaterkwaliteit, blauwalg-meldingen en voorzieningen van ${q}${addressPart} in ${place}, met gegevens van Zwemwater.nl.` ``
  - zwemles facet: `` `Vergelijk ${n} zwembaden en zwemscholen voor Zwem-ABC in ${d}, met indicaties van wachttijden en lestarieven.` ``; buitenwater facet: `` `Ontdek ${n} zwemwaterlocaties en buitenbaden in ${d}, met waarschuwingen en waterkwaliteit van Zwemwater.nl.` `` (banenzwemmen facet unchanged; all titles unchanged).
  - city summary price sentence: `` `Een los entreekaartje kost ca. ${formatEuroCentsNl(c)} (indicatie, niet gecontroleerd).` ``; wait sentence only when `shortestWaitlistWeeks > 0`: `` `Indicatie: de kortste wachttijd voor Zwemdiploma A in ${d} is ca. ${n} weken (niet gecontroleerd).` ``; no output contains "momenteel".
  - JSON-LD: no `offers`; `isAccessibleForFree` absent when input is `null`; no `amenityFeature` for `TRADITIONAL_CHLORINE`.
- [ ] **Step 2: Run** `pnpm vitest run tests/domain/seo-aggregator.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** and update the three call sites (venue page passes `photos.filter(p => !p.is_stock).map(p => p.url)`).
- [ ] **Step 4: Run** the file, `pnpm test`, `pnpm typecheck`. Expected: PASS, 0/0.
- [ ] **Step 5: Commit** `fix(seo): meta descriptions and JSON-LD carry only sourced claims`.

### Task 7: Venue page — "now" in the browser, no frozen clock

**Files:**
- Create: `src/lib/venue-now-client.ts`, `tests/pages/venue-now-markup.test.ts`, `src/domain/unsourced-claims.ts`, `tests/domain/unsourced-claims.test.ts`, `tests/pages/no-unsourced-claims.test.ts` (dist scan with the same scanner; Task 11 also wires it into `audit:seo`)
- Modify: `src/pages/zwembad/[stad]/[slug].astro`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces:
  ```ts
  // src/lib/venue-now-client.ts (DOM glue, not pure)
  export function hydrateVenueNow(doc: Document, now?: Date): void; // reads #venue-now-data, fills [data-venue-now-badge] and [data-venue-now-banner]; silent no-op on null payload or missing slots
  // src/domain/unsourced-claims.ts (pure)
  export const UNSOURCED_CLAIM_PHRASES: readonly string[];
  export function findUnsourcedClaims(html: string): string[]; // phrases found, case-sensitive substring match, deduplicated
  ```
  `UNSOURCED_CLAIM_PHRASES` (spec §7 plus what the code survey found): `'Vandaag'`, `'is actief'`, `'Officiële tarieven'`, `'Actuele bassin'`, `'sensordata'`, `'Live Wachttijd'`, `'Officieel Erkend'`, `'98% Schoon'`, `'Populairste Keuze'`, `'Reserveer Tijdslot'`, `'NRZ Licentiehouder'`, `'Erkend door NRZ'`, `'Gecertificeerde'`, `'Voldoet aan alle'`, `'Direct instromen'`, `'Officiële data'`, `'momenteel'`, `'Watertemp:'`, `'Aangesloten bij'`, `'Direct plek'`, `'iplomagarantie'`, `'Meest gekozen'`, `'Gecontroleerd Zwemwater'`, `'Rijkswaterstaat Synchroon'`.

- [ ] **Step 1: Write failing tests:**
  - `tests/domain/unsourced-claims.test.ts`: `findUnsourcedClaims('<p>Vandaag gesloten</p><p>Officiële tarieven 2026.</p>')` → `['Vandaag','Officiële tarieven']`; clean HTML → `[]`.
  - `tests/pages/no-unsourced-claims.test.ts`: reads built HTML from `dist/` (same "skip when not built" pattern as `tests/domain/no-unsourced-ratings.test.ts`), one `describe` per group — venue pages, hub pages (`/steden`, `/provincies`), homepage, other pages — each `expect(offenders).toEqual([])` where offenders are `route: claims`. Stays red until Tasks 8–10; each task turns its group green.
  - `tests/pages/venue-now-markup.test.ts` on built pages: `het-marnix-amsterdam` has an element with `data-venue-now-badge` that is empty and has class `min-h-[28px]`; contains `<script type="application/json" id="venue-now-data">` whose text passes `parseVenueNowPayload`; references a `/_astro/*.js` module whose file contains `venue-now-data` and whose gzip size ≤ 3072 bytes; an `OUTDOOR_SEASONAL_POOL` page with an unverified schedule shows `Seizoensbad — check de website voor openingsdatum en tijden` and has no payload; an `OPEN_WATER_NATURAL` page has no payload.
- [ ] **Step 2: Run** `pnpm vitest run tests/domain/unsourced-claims.test.ts tests/pages/venue-now-markup.test.ts` (against the current `dist/`). Expected: FAIL.
- [ ] **Step 3: Implement** the scanner, then the page:
  - Remove the frozen `resolveVenueScheduleAndAlerts(…'2026-10-21'…)` and `evaluateCurrentOpenStatus(…{isoDayOfWeek:3,currentTimeHHMM:'08:15'})` calls and the `AlertBanner` above the header.
  - Header: replace the `● {openStatus.badgeNl}` pill with its own line `<div data-venue-now-badge class="min-h-[28px] …"></div>` above the badge row (empty in HTML); for `OUTDOOR_SEASONAL_POOL` with UNVERIFIED trust render the static note there instead and emit no payload. No payload either for venues without slots (open water).
  - Payload (query the vacations before the frontmatter's `db.close()`): `buildVenueNowPayload({ slots: venue.slots, regularPeriod: venue.regular_period, region: vacationRegion, vacations: listSchoolVacationsForRegion(db, vacationRegion, buildIsoDate), buildIsoDate })` with `buildIsoDate = new Date().toISOString().slice(0, 10)`; serialized with `JSON.stringify(...).replace(/</g, '\\u003c')` into `<script type="application/json" id="venue-now-data" set:html={…}>`.
  - Banner slot `<div data-venue-now-banner role="status" hidden></div>` as the first child of the `#banenzwemmen` section (below the fold on mobile and desktop).
  - One processed `<script>` in the page: `import { hydrateVenueNow } from '../../../lib/venue-now-client'; hydrateVenueNow(document);` (separate from the existing lightbox script so it is bundled as a shared file).
  - Static water banner for open water: when `venue.water_quality` is not `CLEAN_APPROVED`, render `AlertBanner` (`CRITICAL` for `NEGATIVE_SWIM_ADVICE`/`SWIMMING_BAN`, `WARNING` otherwise) with `` `Zwemwater.nl meldde op ${formatDutchDate(harvested_at)}: ${label}. Zwemwater.nl controleert het water alleen in het zwemseizoen (1 mei – 30 september).` `` (`harvested_at` is when we first saw this state — ingest keeps it unchanged while the state is unchanged — so the copy says "meldde op", never "stand") where label is Zwemwater.nl's own short status (`zwemwaterMeta.recentMeasurementStatusNl`, first letter capitalised, e.g. `Waarschuwing`, `Negatief zwemadvies`, `Zwemverbod`, `Nader onderzoek`) unless it is empty or `In orde`; then fall back to `Negatief zwemadvies` (NEGATIVE_SWIM_ADVICE), `Zwemverbod` (SWIMMING_BAN) or plain `Waarschuwing` (WARNING_BLAUWALG / WARNING_ZWEMMERSJEUK — the ingest maps generic warnings and "nader onderzoek" to WARNING_BLAUWALG, so never say "blauwalg" from the enum alone). Put this in `data-trust.ts` with a unit test (`waterQualityNoticeNl(state: WaterQualityState, harvestedAt: string, sourceStatusNl: string | null): { severity: 'WARNING' | 'CRITICAL'; textNl: string } | null`, `null` for clean; tests: `('WARNING_BLAUWALG', '2026-11-09T20:37:18.038Z', 'Nader onderzoek')` → WARNING with `Zwemwater.nl meldde op 9 november 2026: Nader onderzoek. …`; `('WARNING_BLAUWALG', …, 'In orde')` → label `Waarschuwing`; `('SWIMMING_BAN', …, 'zwemverbod')` → CRITICAL, label `Zwemverbod`).
- [ ] **Step 4: Run** `pnpm build`, then the two test files. Expected: PASS. Open the Marnix page with `pnpm preview` at 390×844 and confirm the badge fills its reserved line without moving the h1 (take a screenshot before and after the script runs; the h1 `offsetTop` must not change).
- [ ] **Step 5: Commit** `feat(venue): open status and holiday notice computed in the browser`.

### Task 8: Venue page content — label estimates, remove status claims

**Files:**
- Modify: `src/pages/zwembad/[stad]/[slug].astro`
- Test: `tests/pages/no-unsourced-claims.test.ts` (venue group)

**Interfaces:** Consumes Task 3 helpers (`scheduleNoteNl`, `priceNoteNl`, `waitlistIndicationNl`, `isShowableVenueLabel`, `venueTypeLabelNl`, `galleryLabelNl`, `formatDutchDate`) and `classifyScheduleTrust` with `sourceLabelFromUrl(venue.scraper_source_url ?? venue.official_website_url)`.

- [ ] **Step 1: Confirm red:** `pnpm vitest run tests/pages/no-unsourced-claims.test.ts -t "venue pages"` fails listing venue claims.
- [ ] **Step 2: Make these changes** (spec §6.4–6.8, §6.9 venue items):
  - Header row: `featured_badge_nl` and `municipal_keurmerk_label` render only if `isShowableVenueLabel(label, venue.venue_type)`; "Officiële KNZB & NRZ Zwemlesaanbieder" → `Zwemlessen` (same `is_nrz_licensed` flag).
  - Host header: h2 → `isOpenWater ? 'Officiële zwemwaterlocatie (Zwemwater.nl)' : venueTypeLabelNl(venue.venue_type)`; "Beheerd door …" only when `operator_name` is set, without the "Erkend door NRZ / Gecontroleerd volgens…" suffix; drop the ✓ overlay on the 🏊 icon.
  - Highlights strip: keep only data-backed items — water treatment for `SALT_ELECTROLYSIS`/`UV_LOW_CHLORINE` ("volgens de omschrijving van het zwembad"), `Rolstoellift aanwezig` when `has_wheelchair_lift === 1`, `Zwemlessen` when `is_nrz_licensed === 1`; drop the type-generic items ("25m & 50m Banen", "Verwarmd Doelgroepen…", "Elk heel uur actieve golfslag…", open-water generic items). Render the strip only if at least one item remains.
  - Basins: heading `Baden & watertemperatuur` with subtitle `Richtwaarden, niet gemeten`; remove the pulsing "Actuele bassin- & sensordata"; basin line `` `${len}m bad • ${lanes} banen (richtwaarde)` ``; temperature shown as `ca. 28°C`; treatment card only for SALT/UV/NATURAL, without "Optimaal" and "Voldoet aan alle…".
  - Timetable: under the h2 render `scheduleNoteNl(trust, venue.operator_name, venue.official_website_url)` (🟠/🟢 prefix by tone; link when `href`).
  - Tariffs: replace "Officiële tarieven 2026." with `priceNoteNl(venue.official_website_url)` (+ the existing municipal-pass sentence); stop rendering tariff `badge_nl` ("Meest gekozen" is invented).
  - Lessons: remove the "Licentie Nationale Zwemdiploma's" chip and the "Diplomagarantie" step chip; intro → `Het Zwem-ABC (diploma A, B en C) is het nationale zwemdiploma. Vraag bij het zwembad naar lesdagen, prijzen en wachttijden.`; each offering card: drop `direct_spots_note_nl` (pulsing ingest default), heading "Live Wachttijd…" gone, text `waitlistIndicationNl(min, max)`.
  - Open-water dossier: "EU 4-Jaars Waterkwaliteit" card only when the class is known (no "Goedgekeurd zwemwater" fallback); "Controle Status" card adds `Bron: Zwemwater.nl (gemeld op {formatDutchDate(venue.water_quality.harvested_at)})`.
  - Photos: carousel `aria-label` and lightbox heading use `galleryLabelNl(photos, venue.name)` (lightbox: `Fotogalerij – {galleryLabel} ({n})`).
  - Free access (Ruling M): any "gratis" wording (e.g. "Openbaar & Gratis toegankelijk") only when `isExplicitlyFreeAccess(<Zwemwater fee text>)` (Task 6); otherwise show Zwemwater's own fee text with `Bron: Zwemwater.nl`, or nothing.
- [ ] **Step 3: Run** `pnpm build && pnpm vitest run tests/pages/no-unsourced-claims.test.ts -t "venue pages" tests/pages/venue-now-markup.test.ts`. Expected: PASS.
- [ ] **Step 4: Check weight:** `gzip -c dist/zwembad/amsterdam/het-marnix-amsterdam/index.html | wc -c` versus the baseline gzip size measured from the pre-change build (record both in the commit body). Expected: growth ≤ 3,072 bytes.
- [ ] **Step 5: Commit** `fix(venue): label estimates and drop unsourced status claims on venue pages`.

### Task 9: Booking widget honest, waitlist form and `/api/leads` removed, operator e-mail button

**Files:**
- Modify: `src/components/islands/StickyBookingWidgetIsland.tsx`, `src/machines/sticky-widget-machine.ts`, `src/api/handlers.ts`, `src/worker.ts`, `src/db/queries.ts` (remove `findShortestWaitlistOfferingsNearPc4`), `src/pages/aanbieder.astro`, venue page props
- Test: `tests/api/worker.test.ts`, `tests/api/handlers.test.ts`, `tests/machines/sticky-widget-machine.test.ts`, `tests/db/seed-and-queries.test.ts`, `tests/pages/navigation-and-links-audit.test.ts`

**Interfaces:**
- `StickyWidgetStatus` becomes `'TAB_CALCULATOR_IDLE'` only; events keep `SET_Counts`; `WaitlistLeadInputSchema`, `buildLeadIdempotencyKey`, `handleSubmitWaitlistLeadCommand`, `findShortestWaitlistOfferingsNearPc4` are deleted (no remaining callers).
- `src/pages/aanbieder.astro` gets `const PARTNER_CONTACT_EMAIL = 'sramzzhelper@gmail.com';` used as `mailto:${PARTNER_CONTACT_EMAIL}?subject=${encodeURIComponent('Locatieprofiel op Zwemkaart.nl')}`.

- [ ] **Step 1: Write failing tests:**
  - worker: `POST /api/leads` with a valid body → status 404 and body `{ error: 'Endpoint not found' }`; the two old lead tests are replaced by this one.
  - navigation test: `aanbieder.astro` contains `mailto:` and no longer contains `/api/leads` or `partner-signup-form`.
  - machine: `transitionStickyWidget` has no `SWITCH_TAB` handling (delete the zwemles tests; keep the counter and `calculateTicketBreakdown` tests).
- [ ] **Step 2: Run** those files. Expected: FAIL (route still returns 400/200; page still has the form).
- [ ] **Step 3: Implement:**
  - Worker: delete the `POST /api/leads` block (unknown API paths already fall through to the 404 JSON). Handlers/queries/machine: delete the dead lead code and its tests.
  - Widget: remove the tab picker, the whole zwemles form, the "Datum & Tijdslot" select and `selectedTimeSlot` state, the "Reserveringskosten € 0,00 (Gratis)" line, the "Gecontroleerd Zwemwater volgens keurmerk" callout and the "Officiële gemeentelijke & zwembadtarieven zonder toeslag" line. Price header `ca. € 7,50` with sub-label `per losse entree (indicatie)`; add a small `Indicatie, niet gecontroleerd` caption above "Totaalbedrag"; CTA text `Tickets en tijden op de officiële website`. Open-water mode: no `'Gecontroleerd'` fallback for an unknown quality class (row hidden); "Gratis toegang" only when `isExplicitlyFreeAccess(<fee text>)` is true (Ruling M; pass a boolean prop from the page); footer line → `Bron: Zwemwater.nl`. Remove the now-unused `officialZwemlesUrl`, `defaultPc4`, `ratingScore`, `ratingCount` props and their venue-page arguments.
  - `/aanbieder`: replace the form and its script with a `Mail ons over uw locatie` button (`mailto:` above); remove "Ons redactieteam verifieert uw aanvraag binnen 1 werkdag"; intro → `Zwemkaart.nl toont ruim 1.600 zwemlocaties in Nederland. Wilt u de foto's, roosters, tarieven of zwemleswachttijden van uw locatie aanvullen of corrigeren? Mail ons, dan nemen we contact met u op.`; tile "1. Actuele Zwem-ABC Wachtlijst" → `1. Zwem-ABC wachttijden`; "NRZ Licentie Nationale Zwemdiploma's" in tile 3 → `uw zwemlesaanbod`; meta description → `Vul de openingstijden, tarieven en Zwem-ABC wachttijden van uw zwembad of zwemschool aan op Zwemkaart.nl.`
- [ ] **Step 4: Run** `pnpm test && pnpm lint && pnpm typecheck`. Expected: PASS, 0/0.
- [ ] **Step 5: Commit** `fix(trust): remove the fake waitlist form and /api/leads; honest booking widget; operator e-mail`.

### Task 10: Cards, hubs, homepage, header, footer

**Files:**
- Modify: `src/components/VenueCard.astro`, `src/components/islands/SearchAndFilterIsland.tsx`, `src/domain/homepage-venues.ts`, `src/pages/index.astro`, `src/components/Header.astro`, `src/components/Footer.astro`, `src/pages/404.astro`, `src/pages/steden/index.astro`, `src/components/islands/ListingMapIsland.tsx`
- Test: `tests/domain/homepage-venues.test.ts`, `tests/pages/no-unsourced-claims.test.ts` (hub, homepage, other groups)

**Interfaces:** Consumes `isShowableVenueLabel`, `galleryLabelNl`.

- [ ] **Step 1: Write the failing test:** `homepage-venues` delivers `featured_badge_nl: null` for a venue whose badge is `'Populairste Keuze'` and keeps `'Verwarmd Buitenbad'`; `municipal_keurmerk_label: null` for `'Keurmerk Veilig & Schoon'`. Confirm the hub/homepage/other groups of `no-unsourced-claims` are red.
- [ ] **Step 2: Run** `pnpm vitest run tests/domain/homepage-venues.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement:**
  - Both card renderers: badge only if `isShowableVenueLabel`; drop the `'Populairste Keuze'` style branch; temperature chip `🌡️ ca. {t}°C (richtwaarde)` only when a temperature exists (no `28.0` fallback, no "Binnen open"/"Golfslagbad actief"); open-water chip `Natuurwater • Zwemwater.nl`; zwemles chip `Zwemlessen` (no "Direct plek!", no waiting weeks); price `ca. € x` instead of `Vanaf € x`; zwemles price `ca. € x / maand (indicatie)` without "incl. diplomagarantie"; carousel `aria-label` from `galleryLabelNl`.
  - Water treatment wording (Ruling O): `ListingMapIsland.tsx` chip '🌊 Schoon' → '🌊 Natuurwater'; `SearchAndFilterIsland.tsx` filter label 'Natuurwater (Onbehandeld / Schoon)' → 'Natuurwater (onbehandeld)'.
  - Map preview card (`ListingMapIsland.tsx`): carousel `aria-label` from `galleryLabelNl(photos, venue.name)` instead of "Foto's van {name}"; add the venue type to the line under the name (`{neighbourhood} · {venueTypeLabelNl(venue_type)}`), because the photo chip (`mapCardChipNl`) now reads "Sfeerbeeld" for stock photos; apply the same price/temperature rules as the cards if it shows them.
  - Search island: remove the `SHORTEST_WAITLIST` sort mode and its chip (every venue's minimum is 0, so the sort does nothing); filter label → `Met zwemlessen`; section label "Keurmerken & Toegankelijkheid" → `Zwemles & toegankelijkheid`.
  - `homepage-venues.ts`: apply the label filter when building the delivered rows.
  - Homepage: delete the "OFFICIAL ACCREDITATION TRUST BANNER" `<aside>` (Officieel Erkend Platform, Aangesloten bij KNZB & NRZ, 98% Schoon, Rijkswaterstaat Synchroon); "alle N gecontroleerde binnenbaden" → `alle N binnenbaden`.
  - Header: "Standaard • Officiële data" → `Standaard`. Footer: "NRZ Zwem-ABC Wachtlijsten" → `Zwemles & wachttijden`. 404 and `/steden` intro: keep "officieel buitenzwemwater" (the Zwemwater register is the source) but drop any "actuele"/"gecontroleerde" wording if present.
- [ ] **Step 4: Run** `pnpm build && pnpm test`. Expected: PASS, including all four `no-unsourced-claims` groups.
- [ ] **Step 5: Commit** `fix(trust): honest cards, hubs, homepage, header and footer`.

### Task 11: Audit gate, docs, full verification, deploy

**Files:**
- Modify: `src/cli/audit-dist-seo.ts` (16th check), `tests/cli/audit-dist-seo-weight.test.ts` (report fixture), `AGENTS.md` ("15" → "16"), `docs/lessons/seo-and-cwv.md`, `docs/specs/004-honest-venue-data.md` (status "Implemented 2026-12-31")

**Interfaces:** `DistSeoAuditReport` gains `unsourcedClaims: Array<{ url: string; claim: string }>`; `hasAuditFailures` fails on any entry; the console report prints them like `badTextTokens`.

- [ ] **Step 1: Write the failing test** in `tests/cli/audit-dist-seo-weight.test.ts`: a report with `unsourcedClaims: [{ url: '/x', claim: 'Vandaag' }]` makes `hasAuditFailures` return `true`.
- [ ] **Step 2: Run** it. Expected: FAIL (property unknown / returns false).
- [ ] **Step 3: Implement** the check in `auditDistDirectory` using `findUnsourcedClaims(html)` for every HTML file (skip `<script type="speculationrules">` blocks). Add Lesson 8 to `docs/lessons/seo-and-cwv.md`: "Unsourced claims and frozen clocks" — what happened (frozen 2026-10-21 clock, invented badges, fake lead form), prevention (`findUnsourcedClaims` as audit check 16; estimates labelled; time-relative text only in the browser).
- [ ] **Step 4: Full gate** in order, each with 0 warnings/errors: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm audit:seo` (16/16, ≥ 4,800 indexable pages). Then mobile check at 390×844 with `pnpm preview`: Marnix page (badge line, no horizontal overflow, banner inside the timetable section during Kerstvakantie), one seasonal outdoor pool, one open-water spot with a Zwemwater warning, homepage cards. Remove the run-history row.
- [ ] **Step 5: Commit** `chore(audit): fail the build on unsourced claims (audit check 16)`.
- [ ] **Step 6: Deploy** (pre-approved for this work): `pnpm cf:profile:check` then `pnpm cf:deploy`. Live-check through `curl --resolve zwemkaart.nl:443:104.21.48.1` (the local ISP blocks the other two Cloudflare IPs): Marnix page 200, contains `venue-now-data`, no claim phrase; `/zwembad/castricum/egmond` → 301 `/steden/egmond-aan-zee`; `POST /api/leads` → 404; `/aanbieder` contains `mailto:`. Push the branch.
