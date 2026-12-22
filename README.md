# Mister Chameleon status

The public status page at **status.misterchameleon.nl**: a static page on
GitHub Pages, so it stays up when the platform is down.

- `scripts/components.mjs`: what is watched.
- `scripts/check.mjs`: one round of checks. A component is "Storing" only after
  two failed tries, 5 seconds apart. A Vercel firewall challenge or a 429 is
  stored as "Onbekend" and never counts against the uptime.
- `scripts/build.mjs`: renders `site/` (index.html, status.json, CNAME).
- `.github/workflows/check.yml`: measure, keep the history on
  the `data` branch (last 24 hours of rounds, 90 days of daily counts,
  outages), publish.

**The clock is cron-job.org**, not GitHub's own schedule: GitHub ran
"every 5 minutes" schedules only every few hours. A cron-job.org job (the
owner's account) POSTs every 5 minutes to
`/repos/jmulders/mister-chameleon-status/actions/workflows/check.yml/dispatches`
with `{"ref":"main"}` and a fine-grained token (this repo, Actions: read and
write, one year). When the token expires, cron-job.org mails a failure and the
page says "De metingen lopen achter" after 20 minutes. The GitHub schedule stays
as a backup.

The platform side is `GET /api/status` in jmulders/mister-chameleon (database
and daily jobs). In Vercel → Firewall → Rules, `/api/status` and
`/api/snippet.js` need a **Bypass**, else the runner gets a challenge and those
components read "Onbekend".

Run locally: `node scripts/check.mjs && node scripts/build.mjs`, open
`site/index.html`. Tests: `node test.mjs`.
