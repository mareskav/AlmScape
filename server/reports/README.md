# Report server

The receiving end of AlmScape's opt-in reports: one Cloudflare Worker and a D1 database. The app does not send
anything yet.

`POST /v1/report` takes one JSON object, at most 8 KB, with exactly the fields listed in `worker.js`. It answers 204,
or an error the app ignores. No install ID, address or time of day is stored; a report carries the day it arrived.
Rows are summed into months and deleted after 90 days.

Limits: 10 requests a minute from one address (counted by Cloudflare, per location), `DAILY_CAP` reports a day, and
`ACCEPT` to switch reception off. These bound the database, not the Workers request quota, which every Worker on the
account shares; a rate limiting rule on the zone stops a simple flood before it reaches the Worker. Anyone can send a
made-up report, so read the numbers as a trend.

## Deploying

By hand, with a custom domain on the account:

1. `wrangler d1 create almscape-reports`, and put the ID in `wrangler.toml` without committing it.
2. `wrangler d1 execute almscape-reports --remote --file schema.sql`
3. `wrangler deploy --domain <host>`

## Reading

```sql
-- Active installs that agreed, by day.
SELECT day, sum(first_day) AS today, sum(first_ever) AS new FROM usage GROUP BY day ORDER BY day DESC LIMIT 30;
-- Load by graphics card and view.
SELECT gpu, view, quality, count(*), avg(fps), avg(cpu), avg(gpu_ms) FROM perf GROUP BY gpu, view, quality;
-- Crashes.
SELECT app, source, type, code, count(*) FROM crash GROUP BY 1, 2, 3, 4 ORDER BY 5 DESC;
```
