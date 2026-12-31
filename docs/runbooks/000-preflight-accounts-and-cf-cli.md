# Runbook 000: Pre-Flight Setup — Accounts, GitHub, Environment & Cloudflare `cf` CLI

> **Audience:** Team Lead & Junior Developers
> **When to Read:** **Before** starting [Milestone 1 (`docs/plans/milestone-1-foundation-and-db.md`)](file:///Users/sramzzs4d/Projects-sramzz/swimming/docs/plans/milestone-1-foundation-and-db.md).

---

## 1. TL;DR: What Do Juniors Actually Need on Day 1?

We designed **AlleZwembaden.nl** so a junior developer can complete **100% of local coding and TDD testing (Milestones 1 through 5) with ZERO paid accounts and ZERO credit cards**.

| Service / Tool | Needed for Local Coding & Tests? | Needed for Staging / Prod Deploy? | Cost / API Key Status |
| :--- | :--- | :--- | :--- |
| **Git & GitHub Account** | **YES** (clone, branch, PR) | **YES** (GitHub Actions CI/CD) | Free (Collaborator access to repo) |
| **Node.js `>= 22.18.0` & `pnpm`** | **YES** (`cf` CLI requires Node 22.18+) | **YES** | Free local install |
| **Cloudflare `cf` CLI** | **YES** (`pnpm add -g cf`) | **YES** (`cf deploy`, `cf d1`) | Free CLI (`cloudflare.config.ts`) |
| **Cloudflare Account** | **NO** for unit/integration tests (uses local SQLite); **YES** for `cf d1` / `cf deploy` | **YES** (1 shared team account) | Free Workers/Pages/D1 tier (€0.00) |
| **Cloudflare Turnstile** | **Uses Official Dummy Test Keys** in `.env.example` | **YES** (provisioned via `cf`) | Free (Unlimited widgets) |
| **Maps (PDOK / OpenFreeMap / Google Embed)** | **NO API key needed** | **NO API key needed** | 100% Free & Keyless |
| **Dutch Open APIs (Rijksoverheid / RWS / KNMI)** | **NO API key needed** (mocked in Vitest, public JSON in CLI) | **NO API key needed** | 100% Free Public APIs |
| **Webhook Alerts (`ntfy.sh` / Discord / Slack)** | Optional (`ntfy.sh` needs no signup!) | **YES** (`ALERT_WEBHOOK_URL`) | Free (`https://ntfy.sh/ any-topic`) |

---

## 2. Installing & Using the New Cloudflare `cf` CLI

**Important Rule:** For everything Cloudflare-related (D1 databases, Workers/Pages, Turnstile, DNS, deployments), we use Cloudflare's new unified, agent-friendly **`cf` CLI** and typed **`cloudflare.config.ts`** (not legacy ad-hoc `wrangler.toml` workflows).

### Step 2.1: Install Node 22.18+ and the `cf` CLI
The `cf` CLI requires **Node.js `>= 22.18.0`** (Bun is not supported for `cloudflare.config.ts`).

```bash
# 1. Verify Node.js version is >= 22.18.0
node -v

# 2. Enable pnpm via Corepack
corepack enable
corepack prepare pnpm@latest --activate

# 3. Install the new Cloudflare `cf` CLI globally
pnpm add --global cf

# 4. Verify `cf` is installed (Note: if `cf` conflicts with another binary on your OS, use `cloudflare`)
cf --version
```

### Step 2.2: How Juniors Discover Any `cf` Command (`cf cli search`)
You never have to guess Cloudflare CLI flags. The `cf` CLI has a built-in natural-language search engine that works **offline without credentials**:

```bash
# Find how to create a D1 database
cf cli search "create a new D1 database"

# Find how to execute SQL against D1
cf cli search "execute sql query on D1"

# Find how to manage Turnstile widgets
cf cli search "create turnstile widget"

# List DNS zones or Workers
cf cli search "list zones"
```

### Step 2.3: ⚠️ CRITICAL — Multi-Account Isolation on This PC (`--profile allezwembaden`)

> [!CAUTION]
> **This PC already has a `"default"` profile in the `cf` CLI logged into a DIFFERENT Cloudflare account!**
> **NEVER run `cf auth login` or `cf deploy` without `--profile allezwembaden`**, or you will overwrite or deploy into the wrong Cloudflare account.

Instead, we use `cf` CLI's **Named Directory-Bound Auth Profiles**:

```bash
# 1. Inspect existing profiles on this PC (you will see "default" is already used)
npx cf auth list

# 2. Create a dedicated named profile ONLY for AlleZwembaden.nl (opens browser to log into the AlleZwembaden Cloudflare account)
npx cf auth create allezwembaden

# 3. Bind the "allezwembaden" profile permanently to this project directory (/Users/sramzzs4d/Projects-sramzz/swimming)
npx cf auth activate allezwembaden .

# 4. Verify the active profile for this project directory and check the guardrail script
npx cf auth whoami --profile allezwembaden
pnpm cf:profile:check
```

### Step 2.4: Core `cf` Commands Used in This Project (Always Scoped to `--profile allezwembaden`)

```bash
# Start local Vite/Cloudflare development server reading cloudflare.config.ts
pnpm cf:dev             # Runs: cf dev --profile allezwembaden

# Build the production bundle
pnpm cf:build           # Runs: cf build --profile allezwembaden

# Verify profile guardrail & Deploy to Cloudflare
pnpm cf:deploy          # Runs: tsx src/cli/verify-cf-profile.ts && cf deploy --profile allezwembaden

# Create or list the D1 SQLite database in the AlleZwembaden Cloudflare account
npx cf d1 create --profile allezwembaden
npx cf d1 list --profile allezwembaden
```

---

## 3. Local Environment Variables (`.env.example` $\rightarrow$ `.env`)

When a junior clones the repo, they copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Here is what goes inside `.env.example` (already safe to commit because it uses Cloudflare's official Turnstile dummy keys and a local SQLite file):

```dotenv
# 1. Local SQLite Database Path (mirrors Cloudflare D1 locally for Vitest & CLI)
LOCAL_SQLITE_PATH="./.data/allezwembaden-local.sqlite"

# 2. Cloudflare Turnstile Keys
# Official Cloudflare Always-Pass Dummy Keys for localhost & automated tests:
# Docs: https://developers.cloudflare.com/turnstile/troubleshooting/testing/
PUBLIC_TURNSTILE_SITE_KEY="1x00000000000000000000AA"
TURNSTILE_SECRET_KEY="1x0000000000000000000000000000000AA"

# 3. Webhook Alert Endpoint (Quarantine Gate & Scraper Anomalies)
# Zero-signup option for local testing: open https://ntfy.sh/allezwembaden-dev-test in your browser!
ALERT_WEBHOOK_URL="https://ntfy.sh/allezwembaden-dev-test"

# 4. Headless Browser CDP Endpoint (Optional — only for Milestone 5 Step 2 escalation)
# Start Lightpanda (`lightpanda serve --port 9222`) or Obscura locally when needed
BROWSER_CDP_URL="http://127.0.0.1:9222"
```

---

## 4. GitHub Workflow & Branching Rules for Juniors

To prevent juniors from breaking `main` or overwriting each other's work:

1. **Never push directly to `main`.**
2. **One Branch per Milestone Task (or Milestone):**
   - Branch naming convention: `feat/m1-t1-workspace`, `feat/m1-t2-logger`, `feat/m2-t1-schedule-fsm`, etc.
3. **Update the Plan Checkboxes in Your Commit:**
   - When you finish a task and meet every item in its **Definition of Done (`✅ DoD`)**, change `- [ ]` to `- [x]` in both `docs/plans/milestone-X-*.md` and `docs/plans/000-master-implementation-plan.md` and include that markdown update in your Git commit.
4. **Pull Request Checklist:**
   - Before requesting review from a Senior/Lead, run:
     ```bash
     pnpm harvest:holidays
     pnpm test
     pnpm build
     pnpm vitest run tests/pages
     ```
   - `pnpm harvest:holidays` must run before a build on a fresh database: the venue pages embed the school holidays.
   - `pnpm vitest run tests/pages` after the build tests the shipped `dist/`; before a build those tests skip.
   - Paste the terminal output of `pnpm test` into your Pull Request description.

---

## 5. Project Owner (Your Side) One-Time Action Checklist

Juniors can complete **100% of Milestone 6 locally** without needing you. You (the Project Owner) only need to step in when ready to connect the live Cloudflare account and GitHub Actions secrets:

### A. On This PC (Cloudflare `cf` CLI Multi-Account Binding — 2 Minutes)
Because `npx cf auth list` on this PC currently has `"default"` bound to your other Cloudflare account, run these 3 commands once when you want to link the **AlleZwembaden** Cloudflare account:
- [ ] **1. Create the isolated `allezwembaden` profile:**
  ```bash
  npx cf auth create allezwembaden
  ```
  *(Log into the AlleZwembaden Cloudflare account in the browser prompt — this leaves your `"default"` profile untouched!)*
- [ ] **2. Bind `allezwembaden` to `/Users/sramzzs4d/Projects-sramzz/swimming`:**
  ```bash
  npx cf auth activate allezwembaden .
  pnpm cf:profile:check
  ```
- [ ] **3. Provision the D1 Database under the `allezwembaden` profile:**
  ```bash
  npx cf d1 create --profile allezwembaden
  ```
  *(Copy the returned `database_id` into `cloudflare.config.ts`)*

### B. On GitHub (`https://github.com/sramzz/swimming` — 2 Minutes)
Your Git remote is already configured (`origin -> https://github.com/sramzz/swimming.git`). Once Milestone 6 is committed:
- [ ] **1. Push `main` to GitHub:** `git push -u origin main`
- [ ] **2. Add Repository Secrets (`Settings -> Secrets and variables -> Actions`):**
  - **`CLOUDFLARE_API_TOKEN`** *(Required for automatic Cloudflare deployments — must be named `CLOUDFLARE_API_TOKEN`)*
  - **`ALERT_WEBHOOK_URL`** *(Optional — for Telegram Bot alerts, paste `https://api.telegram.org/bot<YOUR_BOT_TOKEN>/sendMessage?chat_id=<YOUR_CHAT_ID>`)*
  - **`UPTIME_KUMA_PUSH_URL`** *(Configured for Uptime Kuma Push Monitor: `https://uptimekuma.sramzz.com/api/push/Bjx5aTLohznySqFmPVHi17bMQTcG02AO?status=up&msg=OK&ping=`)*

---

## 6. How to Connect Telegram & Your Self-Hosted Uptime Kuma

We support **both** your self-hosted Uptime Kuma (`https://uptimekuma.sramzz.com`) and Telegram natively:

* **Uptime Kuma Dashboard:** [https://uptimekuma.sramzz.com/dashboard](https://uptimekuma.sramzz.com/dashboard)
* **Monitor Group (`Zwemkaart.nl`):** [https://uptimekuma.sramzz.com/dashboard/5](https://uptimekuma.sramzz.com/dashboard/5)

### 1. Self-Hosted Uptime Kuma — Website & DB Readiness Monitor (`/api/health`)
* **Monitor Link:** [https://uptimekuma.sramzz.com/dashboard/6](https://uptimekuma.sramzz.com/dashboard/6)
* **Monitor Type:** `HTTP(s)`
* **Friendly Name:** `Zwemkaart.nl - Website & Edge API`
* **URL:** `https://zwemkaart.nl/api/health`
* **Heartbeat Interval:** `60` seconds (Retries: `2`)
* **Group:** `Zwemkaart.nl`

### 2. Self-Hosted Uptime Kuma — Daily Scraper Push Monitor (`UPTIME_KUMA_PUSH_URL`)
To track the daily `05:15 UTC` scraper cron job inside Uptime Kuma:
* **Monitor Link:** [https://uptimekuma.sramzz.com/dashboard/7](https://uptimekuma.sramzz.com/dashboard/7)
* **Monitor Type:** `Push`
* **Friendly Name:** `Zwemkaart.nl - Daily Ingestion Sync`
* **Heartbeat Interval:** `108000` seconds (30 hours) (Retries: `1`)
* **Group:** `Zwemkaart.nl`
* **Push URL:** `https://uptimekuma.sramzz.com/api/push/Bjx5aTLohznySqFmPVHi17bMQTcG02AO?status=up&msg=OK&ping=`
  *(Configured as GitHub Actions secret `UPTIME_KUMA_PUSH_URL`)*
* When a scrape completes cleanly, `pingUptimeKumaHeartbeat` pings with `status=up&msg=OK&ping=...`.
* When a scrape is quarantined, `createMultiChannelAlertSender` automatically pings with `?status=down&msg=...` to raise alerts.

### 3. Direct Telegram Bot Alert (`ALERT_WEBHOOK_URL`)
If you also want the full multi-line Quarantine report (including the exact Mac recovery command `pnpm sync:venue --slug=... --inspect`) sent straight to a Telegram chat:
1. Message `@BotFather` on Telegram $\rightarrow$ `/newbot` to get your `<BOT_TOKEN>`.
2. Get your `<CHAT_ID>` (e.g., via `@userinfobot`).
3. Set the GitHub Actions secret **`ALERT_WEBHOOK_URL`** to:
   ```text
   https://api.telegram.org/bot<BOT_TOKEN>/sendMessage?chat_id=<CHAT_ID>
   ```
   Our `createMultiChannelAlertSender` in `src/ingestion/alert-dispatcher.ts` automatically detects `api.telegram.org/bot` and formats the JSON body `{ chat_id, text }` for Telegram!
