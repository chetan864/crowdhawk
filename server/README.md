# CrowdHawk server

- **Worker `crowdhawk-api`**: paste `dist/crowdhawk-worker.js` into the Cloudflare editor.
- **D1 database `crowdhawk`**, bound as `DB`. Create the tables with `schema.sql`. A database made before version 1.1 needs `upgrade-1.1.sql`, once, before the new server goes online.
- **Cron** `20 2 * * *`: clears old counts, records older than 400 days, and unused pictures.
- **Secret `PADDLE_WEBHOOK_SECRET`**: proves a payment message is from Paddle. Pro goes on sale once this and the two price ids in `worker.js` are set.

Tests: `node --test server/tests/*.test.mjs` (Node 22 or later).

Build: `npx esbuild@0.25.0 server/entry.js --bundle --format=esm --charset=utf8 --outfile=server/dist/crowdhawk-worker.js`

Cloudflare's free plan allows 100,000 requests a day for the whole account, and open visitor pages ask every 25 seconds. Before a busy building relies on it, move to the paid Workers plan.
