// What the status page watches. Each check is one HTTP request from the
// GitHub runner. Pages themselves are not fetched: the Vercel firewall shows
// non-browsers a challenge there, and one app serves the website, the customer
// sites and the dashboard, so its health route stands for all three.
// `platform` components come from GET /api/status (database, daily jobs).
// Vercel → Firewall needs a Bypass rule for /api/status and /api/snippet.js;
// without it those read "Onbekend", never "Storing".
export const BASE = "https://www.misterchameleon.nl";

export const COMPONENTS = [
  { id: "app",        name: "Website, klantsites en dashboard", group: "Platform", url: `${BASE}/api/health`, expect: { text: '"ok":true' } },
  { id: "snippet",    name: "Snippet voor eigen sites",         group: "Platform", url: `${BASE}/api/snippet.js`, expect: { type: "javascript" } },
  { id: "cms",        name: "CMS",                              group: "Platform", url: "https://cms.misterchameleon.nl/cp/auth/login", expect: {} },
  { id: "database",   name: "Database",                         group: "Achter de schermen", platform: true },
  { id: "daily-jobs", name: "Nachtelijke taken",                group: "Achter de schermen", platform: true },
];

export const STATUS_URL = `${BASE}/api/status`;
