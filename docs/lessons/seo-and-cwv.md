# Lessons Learned: Programmatic SEO, Audit Gates & Cloudflare D1 Quota Discipline

> **Rule ([`PHILOSOPHY.md`](file:///Users/sramzzs4d/Projects-sramzz/swimming/PHILOSOPHY.md#L85)):** *"Every mistake and experiment failed becomes part of a Markdown file, we have a markdown file for different types of mistakes. We pay for a lesson once!"*

---

## Lesson 1: Unconditional Facet Links + Soft-404 Exclusion Create Broken Internal Links (`1,613` Dead Links)

### What Happened
During Milestone 8, [`src/pages/steden/[stad]/[intent].astro`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/pages/steden/[stad]/[intent].astro) and [`src/pages/sitemap.xml.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/pages/sitemap.xml.ts) correctly gated route generation with `shouldGenerateIndexableFacetPage(matching.length >= 1)` so empty `/banenzwemmen`, `/zwemles`, or `/buitenwater` pages were never built. However, [`src/pages/steden/[stad]/index.astro`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/pages/steden/[stad]/index.astro) and `[intent].astro` still rendered all three intent navigation pills unconditionally. Towns with only open-water spots linked to non-existent `/banenzwemmen` and `/zwemles` pages, and towns with only indoor pools linked to non-existent `/buitenwater` pages — producing **`1,613` broken internal links** across `dist/`.

### Prevention Rule (Mandatory)
- **Single Source of Truth Between Link Emitters & `getStaticPaths()`:** Every UI component rendering links to programmatic facet routes MUST filter via `getAvailableCityIntents(venues)` ([`src/domain/seo-aggregator.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/domain/seo-aggregator.ts)), which uses the exact same `matchesIntent` and `shouldGenerateIndexableFacetPage` predicates as `getStaticPaths()` and `sitemap.xml.ts`.

---

## Lesson 2: Province-Suffixed BAG Seats, Homonyms & Multi-Checkpoint Beaches Cause Mass Duplicate Metadata (`113` Titles / `103` Descriptions)

### What Happened
At national scale (`4,800+` pages), three subtle geographic/naming collisions produced **`113` duplicate `<title>` tags** and **`103` duplicate `<meta name="description">` tags**:
1. **Eponymous Municipality Seats with BAG Suffixes:** Kadaster BAG includes province-suffixed seat records like `Beuningen Gld` (`beuningen-gld`), `Hoorn` (`hoorn-nh`), `Beek` (`beek-lb`), and `Voorst` (`voorst-gd-voorst`) alongside the municipality slug (`beuningen`, `hoorn`, `beek`, `voorst`). Checking only `wp.slug !== municipality.slug` emitted duplicate hubs for the same town.
2. **Homonym Villages & Homonym Venues:** Sub-woonplaatsen such as `Buren` in `Ameland` (`buren-fr`) collided in `<title>` / `<meta name="description">` with municipality `Buren` (`buren`), and venues with identical names in different towns (e.g. `De Driesprong` in Zoetermeer vs. Langelille) emitted identical venue `<title>`s. Additionally, `beuningen` (`wpl-1711` in Losser) collided with municipality slug `beuningen` (`GM0209`).
3. **Multi-Checkpoint Rijkswaterstaat Beaches:** Open-water datasets assign identical place names (`Zandvoort`, `Bergen`, `Scheveningen`) to multiple beach checkpoints along the same coastline, yielding identical `<title>`s, slugs, and descriptions.

### Prevention Rule (Mandatory)
- Filter BAG seats using `isDistinctSubWoonplaats` ([`src/db/queries.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/db/queries.ts)) and enforce `municipalitySlugSet` / `isCollidingMunicipalitySlug` guards so municipal slugs always take precedence.
- Generate all city, facet, and venue SEO titles/descriptions through `formatCitySeoDisplayName`, `buildCityHubTitleNl`, `buildCitySeoSummaryNl`, `buildCityIntentSeoMeta`, and `buildVenuePageSeoMeta` ([`src/domain/seo-aggregator.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/domain/seo-aggregator.ts)).
- Disambiguate colliding open-water checkpoints per municipality via `disambiguateMunicipalitySpots` / `disambiguateZwemwaterName` ([`src/cli/ingest-national.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/cli/ingest-national.ts)).

---

## Lesson 3: Cloudflare D1 Free Tier (`100k` Row Writes/Day) Quota Exhaustion vs. Surgical Delta Sync

### What Happened
Cloudflare D1's Free Tier enforces a hard cap of **`100,000` row writes per UTC day** (counting both table rows written and secondary index entry updates). Running full-table `INSERT OR REPLACE` via `src/cli/sync-remote-d1.ts` across all `~21,426` SQLite rows (`venues`, `basins`, `schedule_slots`, `tariffs`, `woonplaatsen`, `postcode_pc4`, etc.) triggered index re-writes on every table and consumed **`106.92k` row writes**, hitting the daily Free Tier write ceiling on a single sync!

Meanwhile, Astro 5 SSG builds (`pnpm build`) read **100% from local SQLite** (`data/allezwembaden.sqlite` via `getBuildDatabase()`) — incurring **`0` remote D1 writes**. Remote Cloudflare D1 is used solely by the edge Worker API endpoints (`/api/health.json`, `/api/clicks`; `/api/leads` was removed on 2026-12-31, see Lesson 8).

### Prevention Rule (Mandatory)
1. **Use `--delta-venues` for Routine Venue/Deduplication Syncs:** Run `pnpm tsx src/cli/sync-remote-d1.ts --delta-venues` (or inspect `.wrangler/d1-delta-sync.sql` first with `--delta-venues --generate-only`). It queries remote D1 read-only (`0` writes), diffs against `data/allezwembaden.sqlite`, and emits only surgical `DELETE` (children $\rightarrow$ `venues`), `UPDATE venues`, and missing `INSERT OR REPLACE` statements — consuming `<1,000` row writes (`<1%` of the daily quota; `0` writes when already in sync).
2. **Never Run Full `cf:d1:sync` After Minor Data Edits:** Reserve full `sync-remote-d1.ts` runs strictly for clean schema bootstrapping or major reference-table migrations (`municipalities`, `woonplaatsen`, `postcode_pc4`), and verify with `--generate-only` first.

---

## Lesson 4: Never Ship `dist/` Without Running the 16-Invariant Post-Build Audit (`pnpm audit:seo`)

### What Happened
Unit tests on pure helpers and single-route template checks did not catch systemic static-build regressions across `4,862` generated HTML files (such as `/aanbieder` lacking JSON-LD, subtle HTML entity apostrophes in `'s-Gravendeel` breaking naive regex extractors, or unlinked intent pills).

### Prevention Rule (Mandatory)
- Always run **`pnpm build && pnpm audit:seo`** ([`src/cli/audit-dist-seo.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/cli/audit-dist-seo.ts)) before `pnpm cf:deploy`.
- The audit enforces zero missing/duplicate titles & descriptions, zero missing `<h1>` / JSON-LD / `og:image`, exact canonical & `sitemap.xml` parity, zero `undefined`/`NaN`/`[object Object]` tokens, zero broken internal links, and no indexable HTML document above `MAX_HTML_BYTES` (1 MiB), and no unsourced claim (Lesson 8) across all `4,862` HTML files.

---

## Lesson 5: A 14.7 MB Homepage Is Invisible to Googlebot (2 MB HTML Fetch Limit)

### What Happened
The homepage passed every venue (~1,600 rows, including heavy Zwemwater.nl metadata) as Preact island props, twice (list + map). The HTML grew to **14.7 MB** with the `<h1>` at byte **7.29 MB**. Googlebot only reads the first 2 MB of an HTML response, so Google saw an almost empty homepage, and mobile visitors downloaded and parsed megabytes before they could interact. No audit measured page weight. Found via Google Search Console in Dec 2026.

### Prevention Rule (Mandatory)
- Never inline a full dataset as island props. Server-render the first page only and lazy-load the rest from a static JSON route with an explicit field allowlist (`selectHomepageInitialVenues` / `toHomepageVenue` in [`src/domain/homepage-venues.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/domain/homepage-venues.ts)). The homepage is now ~0.4 MB (36 KB gzipped).
- `pnpm audit:seo` fails any indexable page above `MAX_HTML_BYTES` (1 MiB, half of Google's limit). Its first run also caught the province hubs, which rendered every venue as a full card (Noord-Holland: 285 cards, 1.77 MB, already live).
- Hub pages show one page of recommended highlights (`selectProvinceHighlights`, 24 venues spread across municipalities), link every child hub for crawlers, and give mobile visitors shortcuts (near me via `HOMEPAGE_NEAR_ME_PATH`, largest municipalities). Province hubs went from up to 1.77 MB to ~0.19 MB. Never add `/page/2` pagination: thin pages compete for crawl budget.

---

## Lesson 6: Never Publish Ratings We Cannot Source (AggregateRating Policy & Trust)

### What Happened
All 673 star ratings were invented: 667 by hashing the venue name in the harvester and 6 hand-typed in the gold-standard seed. They were shown to visitors and emitted as `AggregateRating` review snippets. That violates Google's review-snippet policy (manual-action risk) and our North Star. Removing them also showed that listings were ordered by rating with no tiebreaker, so the order depended on SQLite row order, and that hard-coded `•` separators were left dangling in front of the first meta item.

### Prevention Rule (Mandatory)
- Ratings may only return together with a verifiable source. [`tests/domain/no-unsourced-ratings.test.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/tests/domain/no-unsourced-ratings.test.ts) guards the curated dataset, the build DB and `dist/`.
- Every `ORDER BY` on a non-unique key ends with an explicit tiebreaker (`VENUE_RATING_THEN_NAME_ORDER` in [`src/db/queries.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/db/queries.ts)) so builds stay deterministic.
- Do not offer UI controls (such as a rating sort) that cannot change anything for the current data.

---

## Lesson 7: Renaming Slugs Without 301s Turns Discovered URLs Into 404s

### What Happened
The Nov 2026 deduplication fixed municipalities and disambiguated Zwemwater.nl spot names, which changed venue URLs Google had already discovered. Google Search Console reported 64 URLs as "Not found (404)", wasting scarce crawl budget on a site with no backlinks.

### Prevention Rule (Mandatory)
- Moved and renamed venues are redirected by a general rule, not by hand. The build publishes `/data/venue-paths.json` (every built venue page plus its Zwemwater.nl spot number). For a `/zwembad/{gemeente}/{slug}` path that is not current, [`src/worker.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/worker.ts) sends a single-hop 301 to the venue with the same spot number, or else to the only venue with the same slug ([`src/domain/moved-venue-redirects.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/domain/moved-venue-redirects.ts)). It never guesses between two venues that share a slug. Adding the manual map one Search Console report at a time missed 7 more URLs within a week (Dec 2026).
- [`src/data/legacy-url-redirects.json`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/data/legacy-url-redirects.json) (61 mappings) is checked first and is only needed for what the rule cannot infer: a slug renamed without a spot number, or a path that now belongs on a municipality hub. [`tests/domain/legacy-redirects.test.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/tests/domain/legacy-redirects.test.ts) forbids chains and requires every target to exist in `dist/`; [`tests/domain/moved-venue-redirects.test.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/tests/domain/moved-venue-redirects.test.ts) checks the rule against the build DB and never lets it contradict the manual map.

---

## Lesson 8: Unsourced Claims and Frozen Clocks

### What Happened
Venue pages were built with a hard-coded "today" (Wednesday 2026-10-21, 08:15) and a hard-coded autumn-holiday roster marked verified, so in December they still said "Herfstvakantierooster 2026 is actief" and "Vandaag gesloten". Around that sat invented or default data presented as fact: "Officiële tarieven" from type defaults, "sensordata" nobody measured, badges such as "Populairste Keuze" and "Officieel Erkend Platform", and a swim-lesson waitlist form that stored parents' e-mail addresses and confirmed an alert that nothing ever sent.

### Prevention Rule (Mandatory)
- `pnpm audit:seo` check 16 fails the build when any HTML file contains a phrase from `UNSOURCED_CLAIM_PHRASES` ([`src/domain/unsourced-claims.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/src/domain/unsourced-claims.ts)). Add a phrase there whenever a new unsourced claim is found; [`tests/pages/no-unsourced-claims.test.ts`](file:///Users/sramzzs4d/Projects-sramzz/swimming/tests/pages/no-unsourced-claims.test.ts) checks the same list against `dist/`.
- The phrase list only catches known wording. Estimates (times, prices, temperatures, waiting times) are labelled where they are shown; status claims (official, certified, live) are removed, because a label cannot make them true.
- Static HTML holds only statements that stay true. Time-relative text ("vandaag", "nu", holiday notices) is computed in the visitor's browser in Europe/Amsterdam; never pass a fixed date or time into a page build.
- A form that promises a follow-up needs a real follow-up process before it ships.
