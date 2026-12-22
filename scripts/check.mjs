// One round of checks. Reads data/state.json, adds this round, writes it back.
// A component is "down" only after two failed tries; a firewall challenge or a
// 429 says nothing about our health and is stored as "unknown".
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { COMPONENTS, STATUS_URL } from "./components.mjs";

const TIMEOUT_MS = 15_000;
const SLOW_MS = 4_000;
const KEEP_RECENT_MS = 24 * 3600_000;
const KEEP_DAYS = 90;
const UA = "MisterChameleonStatus/1.0 (+https://status.misterchameleon.nl)";

async function get(url) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { headers: { "user-agent": UA, accept: "*/*" }, redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = await res.text();
    return { status: res.status, ms: Date.now() - t0, body, type: res.headers.get("content-type") ?? "", mitigated: res.headers.get("x-vercel-mitigated") };
  } catch (e) {
    return { status: 0, ms: Date.now() - t0, body: "", type: "", error: e?.name ?? "error" };
  }
}

function judge(c, r) {
  if (r.status === 429 || r.mitigated) return "unknown";
  if (r.status < 200 || r.status >= 400) return "down";
  if (c.expect?.text && !r.body.includes(c.expect.text)) return "down";
  if (c.expect?.type && !r.type.includes(c.expect.type)) return "down";
  return r.ms > SLOW_MS ? "degraded" : "operational";
}

async function checkUrl(c) {
  let r = await get(c.url);
  let state = judge(c, r);
  if (state === "down") {
    await new Promise((ok) => setTimeout(ok, 5_000));
    r = await get(c.url);
    state = judge(c, r);
  }
  return { state, ms: r.ms, code: r.status };
}

async function checkPlatform() {
  let r = await get(STATUS_URL);
  if (r.status === 0 || r.status >= 500 && r.status !== 503) { await new Promise((ok) => setTimeout(ok, 5_000)); r = await get(STATUS_URL); }
  if (r.status === 429 || r.mitigated) return null;
  try {
    const json = JSON.parse(r.body);
    return Object.fromEntries((json.components ?? []).map((c) => [c.id, { state: c.state, ms: c.latencyMs }]));
  } catch {
    return r.status === 0 || r.status >= 500 ? "down" : null;
  }
}

const dayOf = (iso) => iso.slice(0, 10);

export async function run(now = new Date()) {
  await mkdir("data", { recursive: true });
  let state;
  try { state = JSON.parse(await readFile("data/state.json", "utf8")); } catch { state = { recent: [], days: {}, incidents: [] }; }

  const at = now.toISOString();
  const platform = await checkPlatform();
  const round = { at, c: {} };
  for (const c of COMPONENTS) {
    if (c.platform) {
      const p = platform === "down" ? { state: "down" } : platform?.[c.id] ?? { state: "unknown" };
      round.c[c.id] = { s: p.state, ...(p.ms != null ? { ms: p.ms } : {}) };
    } else {
      const r = await checkUrl(c);
      round.c[c.id] = { s: r.state, ms: r.ms };
    }
  }

  // Raw rounds for the last 24 hours.
  state.recent = [...state.recent, round].filter((x) => now - Date.parse(x.at) <= KEEP_RECENT_MS);

  // Per day and component: how many rounds ended in each state.
  const d = dayOf(at);
  state.days[d] ??= {};
  for (const [id, v] of Object.entries(round.c)) {
    state.days[d][id] ??= { operational: 0, degraded: 0, down: 0, unknown: 0 };
    state.days[d][id][v.s] = (state.days[d][id][v.s] ?? 0) + 1;
  }
  for (const key of Object.keys(state.days).sort().slice(0, -KEEP_DAYS)) delete state.days[key];

  // Incidents: a component goes down (open) and comes back (closed).
  for (const [id, v] of Object.entries(round.c)) {
    const open = state.incidents.find((i) => i.id === id && !i.end);
    if (v.s === "down" && !open) state.incidents.push({ id, start: at });
    if (v.s === "operational" || v.s === "degraded") { if (open) open.end = at; }
  }
  state.incidents = state.incidents.filter((i) => !i.end || now - Date.parse(i.end) <= KEEP_DAYS * 86400_000);
  state.updatedAt = at;

  await writeFile("data/state.json", JSON.stringify(state));
  return round;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const round = await run();
  console.log(Object.entries(round.c).map(([k, v]) => `${k}=${v.s}${v.ms != null ? `(${v.ms}ms)` : ""}`).join(" "));
}
