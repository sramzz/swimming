# Spec 004 — Honest venue data: label guesses, compute "now" in the browser

* **Date:** 2026-12-11
* **Status:** Implemented 2026-12-31
* **Parent specs:** [`001`](./001-system-and-functional-specification.md) (system), [`002`](./002-banenzwemmen-nu-open.md) (trust rules for schedules)
* **Part of:** SEO recovery step 4. This is piece 1 of 3:
  1. **This spec:** pages show only what we can back up; everything else is visibly labelled.
  2. Honest weekly job: replace the `sync:scheduled` placeholder that reports success without scraping.
  3. Operator scrapers (spec 002 Milestone B), city-first (Amsterdam, Rotterdam, Utrecht, Den Haag), each pool checked **weekly** plus an extra run before school holidays, not daily.

---

## 1. Why

*"Reliable software builds trust — trust is our biggest asset"* (`PHILOSOPHY.md`). Since the November 2026 core update, Google indexes ~1k of ~6k pages. Part of the cause is content that presents invented data as fact. Today, every venue page:

- Is built with a frozen "today": `todayIsoDate: '2026-10-21'`, Wednesday 08:15, and a hard-coded `Herfstvakantierooster 2026` period marked `VERIFIED_PUBLISHED` (`src/pages/zwembad/[stad]/[slug].astro:70-96`). Live on 2026-12-11 the Sloterparkbad page says "Herfstvakantierooster 2026 is actief (Regio Noord)" and "Vandaag gesloten".
- Shows a timetable copied from one weekly template (5,816 slots, 40 distinct combinations; 667 of 668 `schedule_periods` have `verified_at IS NULL`).
- Shows type-default prices under the heading "Officiële tarieven 2026" (~620 of 672 pools use €7.50 / €6.50 / €18.50; child and 10-pass prices are derived).
- Shows type-default pool temperatures under "Actuele bassin- & sensordata".
- Shows derived swim-lesson waiting times ("Gemiddelde wachttijd: 6 tot 6 weken").
- Offers four hard-coded time slots in the booking widget, identical for every pool, that do nothing when chosen.
- For open water, always passes `outdoorWaterQualityState: 'CLEAN_APPROVED'` to the banner logic, so active Zwemwater.nl warnings (e.g. "Negatief zwemadvies") never reach the banner.

The homepage adds "Officieel Erkend Platform" and "Zwemwater.nl Live Kwaliteit: 98% Schoon"; cards add a "Populairste Keuze" badge. None of these have a source.

## 2. Decisions already made (by the owner)

| Question | Decision |
| :--- | :--- |
| Unscraped timetables and prices | **Keep them, visibly labelled** as unverified (option A). Spec 002's 🟠 "Waarschijnlijk open — check de website" is the model. Not hidden. |
| Time-relative text ("vandaag", "nu", "is actief") | **Computed in the visitor's browser** (option 1). Static HTML contains only statements that stay true. |
| Scrapers | Spec 002 stays the plan; city-first; weekly per pool, not daily (pieces 2 and 3, not this spec). |
| Outdoor seasonal pools (227 `OUTDOOR_SEASONAL_POOL`, no stored season) | Unverified ones get a **neutral note instead of the open/closed badge** ("Seizoensbad — check de website voor openingsdatum en tijden"), all year. The labelled timetable stays (option A). No assumed season. |
| Swim-lesson waitlist form | **Remove** the "Zwemles Aanvraag" tab, its form and `POST /api/leads` now. It can return once piece 3 provides real waiting times and there is a real follow-up process. |

### 2.1 The rule that follows from option A *(spec author's call, from the decisions above)*

Unsourced content comes in two kinds, treated differently everywhere on the site:

| Kind | Examples | Treatment |
| :--- | :--- | :--- |
| **Estimates**: a number or time that could be right | timetable slots, prices, pool temperatures, waiting times, lane counts | **Keep, labelled** ("Indicatie", "richtwaarde", 🟠, "ca."), per option A |
| **Status claims**: endorsement, certification, officialness, liveness | "officieel", "erkend", "gecertificeerd", "gecontroleerd", "voldoet aan alle normen", "live", "actueel", "direct instromen mogelijk", "Populairste Keuze" | **Remove or reword** to what the source supports. A label cannot make an endorsement true ("Erkend door NRZ (niet gecontroleerd)" is meaningless) |

Places that cannot carry a label (JSON-LD, `<meta name="description">`, `<title>`) get only sourced values and no status claims.

## 3. Goals

1. Every value shown is either **sourced** (source name + date) or **visibly labelled** as an unverified indication, at the place it is shown.
2. No static HTML on any page contains a claim that depends on the current date or time.
3. Claims that cannot be true or sourced are removed.
4. Structured data (JSON-LD) contains only sourced values: it cannot carry a label.

## 4. Non-goals

- Obtaining real data (piece 3). No scraping in this spec, except the official school-holiday dates (§5.3), which the time logic needs.
- The "Wanneer?" filter and `/data/banenzwemmen-week.json` (spec 002 Milestone A).
- Changing `daily-sync.yml` / `sync.ts` (piece 2).
- Noindexing or pruning pages (SEO step 5).
- Replacing stock photos or the one-photo card (later; this spec only labels them, §5.8).

## 5. Anti-goals (a failure even if it "works")

- Pages that look broken or empty: option A keeps the content.
- Layout shift on mobile (85% of traffic) when the browser fills in the "now" badge.
- Venue page weight growing by more than ~3 KB gzipped; the script must be shared and cached, not inlined per page.
- Any control that looks interactive and does nothing (POLA).
- New wording that sounds official ("officieel", "actueel", "live", "geverifieerd") on anything unsourced.

---

## 6. What changes

### 6.1 Trust classification (pure domain module)

A pure function in `src/domain/` classifies each displayed value as `VERIFIED` (with `verifiedAt` and `sourceLabel`) or `UNVERIFIED`:

- **Schedules:** `VERIFIED` only when the venue's regular `schedule_periods` row is `VERIFIED_PUBLISHED` with `verified_at` ≤ 14 days old at **build time** (spec 002 rule); the browser re-checks age at view time (§6.2).
- **Tariffs, basin temperatures, swim-lesson offerings and waiting times:** no provenance columns exist today, so they are always `UNVERIFIED`. Piece 3 adds provenance (`source_url`, `verified_at`) when a scraper fills them. *(Builder's call: add the columns now or in piece 3; nothing in this spec needs them to be non-null.)*
- **Zwemwater.nl data** (open water: entrance fee, quality class, warnings, season, photos): `VERIFIED`, source "Zwemwater.nl", dated with the last harvest date (if no harvest date is stored, store one; `venues.lastmod_at` is not a harvest date).

### 6.2 "Now" in the browser

- Each venue page embeds a small JSON payload (`<script type="application/json">`) with: the venue's weekly slots, schedule trust (+ `verifiedAt`), its school-holiday region, the school-holiday periods for that region in the current and next school year, and the Dutch public holidays for the next 12 months.
- One shared, bundled script (Astro `<script>`, served once and cached; target ≤ 2 KB gzipped, hard limit 3 KB) computes, using the visitor's clock converted to **Europe/Amsterdam** (DST-safe):
  - **Header badge:** for unverified schedules, 🟠 "Waarschijnlijk open tot 16:30 — check de website" / "Waarschijnlijk gesloten vandaag — check de website"; for verified (≤ 14 days at view time), 🟢 "Open tot 16:30" / "Vandaag gesloten". Uses the existing pure `evaluateCurrentOpenStatus` and `resolveVenueScheduleAndAlerts`.
  - **Outdoor seasonal pools** with unverified schedules: no open/closed badge; the reserved slot shows the static neutral note "Seizoensbad — check de website voor openingsdatum en tijden" (it is not time-relative, so it can live in the static HTML).
  - **Holiday banner:** during a school holiday or public holiday for the venue's region without a verified special roster: "Let op: het is Kerstvakantie (Regio Noord). Aangepaste tijden mogelijk — check de website van het zwembad." (spec 002: holiday without verified roster = 🟠). Nothing outside holidays. A heads-up for a holiday starting within 7 days is the builder's call.
- **No layout shift:** the badge and banner slots have reserved space in the static HTML. Without JavaScript they stay empty; the timetable itself is always in the static HTML.
- Remove the hard-coded `period-herfst`, `todayIsoDate`, `activeVacationNameNl`, `isoDayOfWeek: 3`, `currentTimeHHMM: '08:15'` from the page.

Amended 2026-12-31 (final review): template timetables made the hedged badge wrong on most days; unverified schedules show a static note instead ("Openingstijden niet gecontroleerd — check de website"); only verified schedules get a live badge.

### 6.3 School-holiday and public-holiday dates (real data)

- `nl_school_vacations` holds only three autumn-2026 rows, and `syncSchoolVacations` falls back to hard-coded dates that disagree with the table (Midden: 17–25 Oct in the DB, 24 Oct–1 Nov in code). Replace the fallback with the official Rijksoverheid open-data source for school holidays (current and next school year), fetched by an ingestion CLI into local SQLite. The build reads SQLite only (AGENTS.md: no network in `pnpm build`).
- If the fetch fails, keep the last good rows (never wipe); follow the existing quarantine/alert pattern.
- Public holidays are computed by a pure function (fixed dates + Easter-based dates), not fetched.

### 6.4 Timetable section ("Banenzwemmen & Openingstijden")

- Keep the slots (option A). Under the heading, for unverified: 🟠 "Rooster niet gecontroleerd — check de actuele tijden op de website van {operator of 'het zwembad'} ↗". For verified: 🟢 "Gecontroleerd op {date}, bron: {source}".
- Remove `crowd_indication` wording if shown anywhere (it is invented).

### 6.5 Prices

- Venue page heading text "Officiële tarieven 2026." becomes, for unverified: "Indicatie, niet gecontroleerd — actuele prijzen op de website ↗".
- Remove the invented "Meest gekozen" badge on the 10-badenkaart.
- Province page copy "actuele entreeprijzen" is reworded to not claim currency.
- Booking widget price calculator: keep, labelled "Indicatie".
- JSON-LD: emit `offers.price` only for `VERIFIED` prices (today: none). `isAccessibleForFree` only where sourced (Zwemwater.nl `entranceFeeCode`).

### 6.6 Basins, temperatures and claims about facilities

- "Baden & Watertemperatuur / Actuele bassin- & sensordata" → "Baden & watertemperatuur (richtwaarden, niet gemeten)". No "sensor", "actueel" or "live".
- Type-generic sentences presented as venue facts (e.g. "Elk heel uur actieve golfslag en verwarmd tot 31.0°C.") are removed.
- "NRZ Licentiehouder": `is_nrz_licensed` is inferred from words like "zwemles" in a Zwemindex description, which does not prove an NRZ licence. Show "Zwemlessen" (fact supported by the text) instead of a licence claim. Same for the "Licentie Nationale Zwemdiploma's" chip in the lessons section.
- JSON-LD `amenityFeature` (water treatment): only when inferred from source text, not when defaulted. *(Builder: determine from `inferWaterTreatmentFromText` whether a default was used; if that can't be told apart, omit the feature for chlorine.)*

### 6.7 Swim lessons and waiting times

- "Live Wachttijd & Beschikbaarheid Tracker" and "Gemiddelde wachttijd: X tot Y weken" → "Indicatie wachttijd: ± X weken (niet gecontroleerd)"; collapse "X tot X" to one number; never "live".
- **Waitlist lead form removed** (owner's decision, §2): the widget's "Zwemles Aanvraag" tab, its form, the "top 3 kortste wachttijd" result, and the `POST /api/leads` route in `src/worker.ts` / `src/api/handlers.ts` with their tests. The `lead_requests` table and its 1 stored row are left untouched (no schema or data deletion in this spec; deleting that row needs the owner's explicit OK). A `POST /api/leads` after removal gets the Worker's normal 404/405, not a fake success.

### 6.8 Booking widget, homepage, cards, photos

- **Booking widget:** remove the hard-coded "Datum & Tijdslot" selector (identical for every pool, has no effect). Rename "Reserveer Tijdslot & Koop Tickets" to "Tickets en tijden op de officiële website ↗" (we do not reserve anything).
- **Homepage:** remove "Officieel Erkend Platform" and "Zwemwater.nl Live Kwaliteit: 98% Schoon" (including the pulsing "live" dot).
- **"Populairste Keuze"** badge: removed from `VenueCard.astro` and `SearchAndFilterIsland.tsx` (and from data if it is stored as `featured_badge_nl`).
- **Other `featured_badge_nl` values** stay only if sourced: "Officiële Zwemplek", "Negatief Zwemadvies", "Waarschuwing Blauwalg" (Zwemwater.nl) and venue-type facts such as "Verwarmd Buitenbad", "Subtropisch Zwemparadijs" (from the source category). Treatment badges ("Zoutelektrolyse", "UV-C Chloorarm") stay only if inferred from source text.
- **Stock photos:** where a card or carousel shows a generic stock photo, label it "Sfeerbeeld" (visible caption and alt text "Sfeerbeeld, geen foto van {venue}") instead of "Foto's van {venue}". Official photos keep "Foto van {venue}" with their source.

### 6.9 Beyond the venue page *(scope: site-wide; spec author's call per §2.1)*

The goals apply to every page. Known places outside the venue page (found by the builder check; the dist test in §7 is the safety net for any others):

- **Venue cards** (`VenueCard.astro`, `SearchAndFilterIsland.tsx`, on every hub page): price as "ca. €7,50" for unverified prices; remove "Watertemp 28.0°C" (a hard-coded constant, not even a per-venue guess); waiting time as "ca. X wk" or omitted if the card has no room; remove "Binnen open" if it is a time claim.
- **City hub summaries** (`seo-aggregator.ts`): "kortste wachttijd … bedraagt momenteel circa X weken" → no "momenteel"; phrase as an indication.
- **Meta descriptions and titles**: drop "actuele", "erkende", "officiële" where unsourced (e.g. "Bekijk actuele entreeprijzen…" on venue pages, "actuele wachtlijsten", "erkende zwemscholen" on facet pages). Rewording meta descriptions does not change URLs, titles' keywords or canonicals; it is low risk during SEO recovery.
- **Search filter** "Alleen officiële NRZ Zwem-ABC licentiehouders" → "Met zwemlessen" (same inferred flag as §6.6).
- **Header** "Officiële data" → remove or reword to what is sourced (e.g. "Zwemwater.nl-data voor buitenwater").
- **Venue page items not listed above:** "Erkend door NRZ", "Gecertificeerde NRZ instructeurs met diplomagarantie", "Optimaal / Voldoet aan alle … normen", the pulsing "Direct instromen mogelijk…" (an ingest default), "Gecontroleerd Zwemwater volgens keurmerk" and "Officiële … tarieven zonder toeslag" in the booking widget → remove (status claims). The generic "25m Bassin • 6 banen" fallback → labelled "richtwaarde" or omitted.
- **`/aanbieder`** (pitch to pool operators): may describe what operators *can* publish, but must not state that zwemkaart.nl currently shows live/actual waiting times or temperatures.

### 6.10 Open-water warning banner

- Pass the real Zwemwater.nl state (from `zwemwater_metadata_json.recentMeasurementStatusNl` / `warnings`) instead of the hard-coded `CLEAN_APPROVED`, with "Bron: Zwemwater.nl, stand {harvest date}".
- Outside the bathing season stated in `seasonTextNl`, say that the water is not monitored outside the season instead of implying current quality. Whether "in season" is decided at build or in the browser is the builder's call; if in the browser, it uses the same shared script.

---

## 7. Verification

- TDD per AGENTS.md: pure functions first (Amsterdam-time extraction, open-at-T with trust, holiday-active-at-date, public-holiday calculation, trust classification), each with a failing test before code.
- A dist test (pattern of `tests/domain/no-unsourced-ratings.test.ts`) asserting that no built page contains, outside a labelled/dated context: "Vandaag", "is actief", "Officiële tarieven", "Actuele bassin", "sensordata", "Live Wachttijd", "Officieel Erkend Platform", "98% Schoon", "Populairste Keuze", "Reserveer Tijdslot", "NRZ Licentiehouder", plus the §6.9 status claims ("Erkend door NRZ", "Gecertificeerde", "Voldoet aan alle", "Direct instromen", "Officiële data", "momenteel", "Watertemp 28.0"). The builder may turn the stable subset into a 16th `audit:seo` check.
- JSON-LD test: no `offers` and no unsourced `isAccessibleForFree` when unverified.
- Weight: venue page HTML growth ≤ 3 KB gzipped; shared script ≤ 3 KB gzipped; `audit:seo` stays 15/15 (or 16/16).
- Mobile check (iPhone 12 Pro viewport): no layout shift when the badge appears (CLS 0 for that element), banner readable, no horizontal overflow.
- Manual check with a mocked clock: a weekday morning, a Sunday evening, a date inside Kerstvakantie Regio Noord, Koningsdag, and a DST change day.

## 8. Questions answered by the owner (2026-12-11)

Both are folded into §2; kept here for the record.

1. **Outdoor seasonal pools outside their season** → neutral note, no badge. 227 pools are `OUTDOOR_SEASONAL_POOL`. They carry the same year-round template slots as indoor pools and no stored season (`seasonTextNl` exists only for Zwemwater.nl open water). As written, §6.2 would show "Waarschijnlijk open tot 09:30" on a December morning.
2. **Waitlist lead form** → removed; the stored row stays until the owner decides. *(Note: the form and `POST /api/leads` were removed on 2026-12-31; the background below describes the earlier behaviour.)* Background (booking widget, tab "Zwemles Aanvraag"): it stores parents' e-mail addresses in D1 `lead_requests`, marks them `COMPARISON_SENT`, and confirms "Vergelijking gereed! Wachtlijst-alert geactiveerd", but nothing sends a comparison or alert. The "top 3 kortste wachttijd" it shows is ranked by invented waiting times. Remote D1 holds **1** such lead (checked 2026-12-11). Remove the form and `/api/leads` (and what to do with the stored address), or keep it with honest wording and a real follow-up process (not covered by pieces 1–3)?

## 9. Left to the builder

- Exact Dutch copy within the meanings above; component structure; where the JSON payload is assembled; how the Rijksoverheid response is parsed; whether provenance columns are added now or in piece 3.
