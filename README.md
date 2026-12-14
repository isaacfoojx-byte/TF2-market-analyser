<p align="center">
  <img src="website/assets/logo_transparent_2.png" alt="TFAnalytics logo" width="420">
</p>

<h1 align="center">TFAnalytics</h1>

<p align="center">
  Market intelligence for the Team Fortress 2 economy.
</p>

<p align="center">
  <a href="https://tf-2-market-analyser.vercel.app/"><strong>Open the live app</strong></a>
  &nbsp;|&nbsp;
  <a href="https://github.com/isaacfoojx-byte/TF2-market-analyser/actions/workflows/ci.yml">Continuous integration</a>
</p>

## About

TFAnalytics turns daily Team Fortress 2 price-guide data into an accessible,
historical view of the market. It combines exact Unusual item-effect markets with
the wider backpack.tf community price guide, stores the results in PostgreSQL, and
presents them through a Next.js web app on Vercel with search, price-history charts,
biggest price movers, and a browser watchlist.

The project is designed to help traders, collectors, and curious players investigate
market movement without manually comparing thousands of entries. It provides
decision support rather than guaranteed price predictions or financial advice.

## Key features

- **Two views of the TF2 economy:** exact Unusual item-effect combinations and the
  broader non-Unusual community price guide.
- **Automated daily updates:** GitHub Actions collects, validates, archives, and
  publishes new market snapshots without requiring a personal computer to stay on.
- **Market search:** find any Unusual or community market by name, then page,
  sort, and filter the results.
- **Price history:** a step-line chart of every recorded price change for an exact
  Unusual market or community item variant.
- **Price movers:** the biggest 30-day price rises and falls on the home page.
- **Watchlist:** save markets and at-or-below price targets in your browser.
- **Data-quality safeguards:** reject malformed, duplicated, empty, or suspiciously
  small snapshots before they reach the database.

### Planned for the web app

These are not yet available in the web app:

- Explainable insights: guide-price direction, evidence warnings, and confidence labels.
- Comparisons over custom periods.
- Raw and processed CSV downloads.

## How data reaches the website

```mermaid
flowchart LR
    A[Daily GitHub Actions] -->|import_postgres| P[(PostgreSQL)]
    P -->|pooled connection, DATABASE_URL| R[Next.js server routes on Vercel]
    R --> W[Web pages and JSON API]
```

1. **Publishing to PostgreSQL.** After each daily snapshot passes validation, the
   `Daily market update` and `Daily community price-guide update` workflows run
   `python -m database.import_postgres` for the `unusual` and `community` datasets.
   Each import runs in one transaction and checks its row counts before committing.
2. **What is stored.** `current_prices` keeps one row per market with its latest
   price. `price_observations` gets a new row only when a market's price actually
   changes, so the history stays small but keeps every meaningful price point.
3. **Reading from Vercel.** The Next.js app connects to PostgreSQL on the server
   through a small connection pool, using the `DATABASE_URL` environment variable
   set in Vercel. The variable is never exposed to the browser.
4. **Serving pages.** Server-side code in `web/src/lib/market-repository.ts` queries
   the database for search results, price history, price movers, and watchlist
   prices. The same data is available as JSON:
   - `/api/markets?dataset=unusual&q=hat` for search
   - `/api/markets/[stableId]/history` for one market's price history
   - `/api/watchlist` for current watchlist prices

The daily **Verify PostgreSQL snapshot publication** workflow checks that both
datasets reached the database and marks the run as failed after three failed
attempts.

See [web/README.md](web/README.md) for setting up the database and the web app.

## More documentation

- [Snapshot cleaning](docs/snapshot-cleaning.md)
- [Historical comparisons](docs/historical-comparisons.md)
- [Historical database](docs/historical-database.md) and [storage decision](docs/storage-decision.md)
- [Snapshot archive setup](docs/snapshot-archive.md)
- [Google Sheets setup and migration](docs/google-sheets-publishing.md)

## Technology stack

| Area | Technology | Purpose |
| --- | --- | --- |
| Web app | Next.js, TypeScript, Vercel | Market search, item history, movers, watchlist |
| Database | PostgreSQL (SQLite locally) | Current prices and price-change history |
| Analysis | pandas, NumPy | Cleaning, comparison, aggregation, and scoring |
| Data collection | Requests, backpack.tf API | Daily Unusual and community price-guide data |
| Supporting collection | Selenium, Beautiful Soup | Browser-assisted and HTML parsing utilities |
| Item images | Steam Web API | Official TF2 item-image catalogue |
| Automation | GitHub Actions | Scheduling, validation, archival, and CI |
| Secondary archive | Google Sheets API | Latest snapshot and compact daily summaries |
| Storage | Versioned CSV files, Git | Reproducible historical market data |

## Run the website locally

The committed snapshots are enough to run the website; API credentials are not
needed unless you want to collect new data. Build a local SQLite database from the
snapshots, then start the Next.js app:

```bash
git clone https://github.com/isaacfoojx-byte/TF2-market-analyser.git
cd TF2-market-analyser
python -m venv .venv
python -m pip install -r requirements.txt
python -m database.import_data --processed-root data/processed
cd web
pnpm install
pnpm dev
```

Open `http://localhost:3000`. See [web/README.md](web/README.md) for PostgreSQL
setup and the API routes.

## Run the tests

```bash
python -m unittest discover -s tests -v
```

The web app's browser tests (`pnpm test:smoke` in `web/`) need a PostgreSQL
database loaded with `web/tests/markets.sql`; CI sets one up automatically.

The CI workflow runs the same tests and compiles the Python sources on every push
to `main` and on pull requests.

## Automated data updates

The two main scheduled workflows are:

- `Daily market update` for exact Unusual item-effect markets.
- `Daily community price-guide update` for non-Unusual item variants.

Repository secrets used by the workflows are:

| Secret | Used for |
| --- | --- |
| `BACKPACK_TF_API_KEY` | backpack.tf price requests |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Google Sheets authentication |
| `GOOGLE_SPREADSHEET_ID` | Unusual Latest and Daily History workbook |
| `COMMUNITY_GOOGLE_SPREADSHEET_ID` | Community Latest and Daily History workbook |
| `STEAM_WEB_API_KEY` | TF2 item-image catalogue updates |
| `DATABASE_URL` | Publishing snapshots to PostgreSQL |

Never commit secret values to the repository.

### Google Sheets publishing

Each daily workflow updates a **Latest** tab with the full current snapshot and a
**Daily History** tab with one summary row per date and dataset. Rerunning the same
date updates that summary instead of duplicating it. Full item-level history stays
in the versioned CSV files; daily summaries are not a replacement for item trends.

See [Google Sheets setup and migration](docs/google-sheets-publishing.md) before
activating this change on a full workbook. Existing dated tabs are preserved;
the uploader does not delete or trim them.

## Project structure

```text
analytics/       Snapshot discovery, history, and comparisons
data/            Versioned raw and processed CSV snapshots
insights/        Sentiment, risk, opportunity, and narrative logic
integrations/    Google Sheets publishing
processing/      Data cleaning and price normalization
scraper/         backpack.tf data collection
scripts/         Validation and maintenance commands
tests/           Automated unit tests
database/        SQLite and PostgreSQL import and migration
web/             Next.js web app and JSON API routes (deployed on Vercel)
```

## Data limitations and disclaimer

- Prices are community guide values and may differ from live listings or completed
  trades.
- Historical confidence improves as more daily snapshots are collected.
- Rare markets can move sharply or have limited comparable observations.
- Risk and opportunity labels are transparent heuristics, not promises of profit.

TFAnalytics is an independent educational project. It is not affiliated with or
endorsed by Valve Corporation or backpack.tf, and it does not provide financial
advice.

## Team

Built by Isaac Foo, Koh Min Xuan, and Low Zong Xuan for the Build Beyond Hackathon.
