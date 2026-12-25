# Probiex Drops

Lightweight Cloudflare Pages developer resource drop platform for `@probiex007`, with built-in Cloudflare Pages Functions (`/api/track` and `/api/stats`) and optional Cloudflare D1 persistence.

## How the Flow Works

1. A visitor clicks a drop link from X (for example, `/agent-guardrails?campaign=launch1`).
2. The page shows what is inside the kit, including its file structure.
3. The visitor can paste the X post URL they came from (optional campaign attribution; extracts the status ID without claiming follow verification).
4. A prominent **Follow `@probiex007`** button opens X's follow intent in a new tab while keeping the resource open to everyone.
5. Clicking **Continue to free resource** reveals the direct ZIP download, optional GitHub repository link, and quick-start command.

## Project Layout

```text
probiex-drops/
├── public/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── resources.js
│   ├── logo.svg
│   ├── _redirects
│   ├── _headers
│   └── resources/
│       └── agent-guardrails-kit.zip
├── functions/
│   └── api/
│       ├── track.js
│       └── stats.js
├── migrations/
│   └── 0001_init.sql
├── scripts/
│   └── dev-server.mjs
├── tests/
│   └── probiex-drops.test.mjs
├── wrangler.toml
└── package.json
```

## Run Locally (Zero Dependencies)

```bash
npm test
npm run dev
```

Open:
- `http://127.0.0.1:8788/` (catalog of all drops)
- `http://127.0.0.1:8788/agent-guardrails?campaign=launch1` (first live drop)
- `http://127.0.0.1:8788/api/stats` (local campaign funnel JSON)

## Deploy to Cloudflare Pages (Free Tier)

1. Create a public GitHub repo named `probiex-drops` and copy this directory into it.
2. In Cloudflare Dashboard -> Workers & Pages -> Create -> Pages -> Connect to Git.
3. Configure build settings:
   - Framework preset: `None`
   - Build command: leave empty
   - Build output directory: `public`
4. Deploy. Cloudflare Pages serves static files from `public/`, handles `/<slug>` via `public/_redirects`, and mounts `functions/api/track.js` and `functions/api/stats.js` automatically.

### Optional: Enable Persistent D1 Analytics

```bash
npx wrangler d1 create probiex-drops-analytics
npx wrangler d1 execute probiex-drops-analytics --file=./migrations/0001_init.sql
```

Uncomment the `[[d1_databases]]` block in `wrangler.toml`, paste your `database_id`, and optionally set an `ADMIN_TOKEN` secret in Cloudflare Pages Settings so `/api/stats` requires `Authorization: Bearer <ADMIN_TOKEN>`.

## Add a New Drop

Edit `public/resources.js`, append a new entry to `DROPS`, place any downloadable ZIP in `public/resources/`, and push to GitHub. Your new drop is immediately live at `/<slug>`.
