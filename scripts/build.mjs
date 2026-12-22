// Builds site/ from data/state.json: index.html (no scripts needed to read it),
// status.json for machines, and the CNAME for GitHub Pages.
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { COMPONENTS } from "./components.mjs";

const DAYS = 90;
const LABEL = { operational: "Werkt", degraded: "Verstoord", down: "Storing", unknown: "Onbekend" };
const ICON  = { operational: "✓", degraded: "!", down: "✕", unknown: "?" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** How a day looked: ten minutes or more of storing counts as a storing day. */
export function dayState(counts) {
  if (!counts) return "nodata";
  const known = counts.operational + counts.degraded + counts.down;
  if (known === 0) return "nodata";
  if (counts.down >= 2) return "down";
  if (counts.down === 1 || counts.degraded > 0) return "degraded";
  return "operational";
}

export function uptime(days, id) {
  let up = 0, known = 0;
  for (const d of Object.values(days)) {
    const c = d[id]; if (!c) continue;
    up += c.operational + c.degraded; known += c.operational + c.degraded + c.down;
  }
  return known ? (up / known) * 100 : null;
}

const RANK = { operational: 0, unknown: 0, degraded: 1, down: 2 };

export function currentState(state) {
  const last = state.recent.at(-1);
  const per = Object.fromEntries(COMPONENTS.map((c) => [c.id, last?.c[c.id]?.s ?? "unknown"]));
  const worst = Object.values(per).reduce((w, s) => (RANK[s] > RANK[w] ? s : w), "operational");
  return { per, worst };
}

function dutchDate(iso) {
  return new Date(iso + (iso.length === 10 ? "T12:00:00Z" : "")).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" });
}
function dutchTime(iso) {
  return new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
}
function duration(a, b) {
  const m = Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} u ${m % 60} min`;
}

export function render(state, now = new Date()) {
  const { per, worst } = currentState(state);
  const banner = { operational: "Alle systemen werken", unknown: "Alle systemen werken", degraded: "Een deel van het platform is verstoord", down: "Er is een storing" }[worst];
  const bannerState = worst === "unknown" ? "operational" : worst;

  const dayKeys = [];
  for (let i = DAYS - 1; i >= 0; i--) dayKeys.push(new Date(now.getTime() - i * 86400_000).toISOString().slice(0, 10));

  const groups = [...new Set(COMPONENTS.map((c) => c.group))];
  const rows = groups.map((g) => {
    const items = COMPONENTS.filter((c) => c.group === g).map((c) => {
      const s = per[c.id];
      const up = uptime(state.days, c.id);
      const bars = dayKeys.map((k, i) => {
        const counts = state.days[k]?.[c.id];
        const ds = dayState(counts);
        const tip = ds === "nodata" ? `${dutchDate(k)}: geen metingen`
          : `${dutchDate(k)}: ${({ operational: "geen storing", degraded: "verstoord of kort onderbroken", down: "storing" })[ds]}`;
        return `<li class="bar ${ds}${i < DAYS - 30 ? " old" : ""}" title="${esc(tip)}"><span class="sr">${esc(tip)}</span></li>`;
      }).join("");
      return `<section class="comp">
  <div class="head"><h3>${esc(c.name)}</h3><span class="pill ${s}"><span aria-hidden="true">${ICON[s]}</span> ${LABEL[s]}</span></div>
  <ol class="bars" aria-label="${esc(c.name)}, de afgelopen ${DAYS} dagen">${bars}</ol>
  <div class="foot"><span><span class="wide">${DAYS} dagen</span><span class="narrow">30 dagen</span> geleden</span><span>${up == null ? "nog geen metingen" : `${up.toFixed(2).replace(".", ",")}% beschikbaar`}</span><span>vandaag</span></div>
</section>`;
    }).join("\n");
    return `<h2>${esc(g)}</h2>\n${items}`;
  }).join("\n");

  const nameOf = Object.fromEntries(COMPONENTS.map((c) => [c.id, c.name]));
  const incidents = [...state.incidents].sort((a, b) => b.start.localeCompare(a.start)).slice(0, 20);
  const incidentHtml = incidents.length === 0
    ? `<p class="muted">Geen storingen in de afgelopen ${DAYS} dagen.</p>`
    : `<ul class="incidents">${incidents.map((i) => `<li><strong>${esc(nameOf[i.id] ?? i.id)}</strong>: ${i.end
        ? `storing van ${dutchTime(i.start)} tot ${dutchTime(i.end)} (${duration(i.start, i.end)}), opgelost`
        : `storing sinds ${dutchTime(i.start)}, we werken eraan`}</li>`).join("")}</ul>`;

  return `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="120">
<title>Status · Mister Chameleon</title>
<meta name="description" content="Actuele status van het Mister Chameleon platform: website, klantsites, snippet, dashboard en CMS.">
<link rel="stylesheet" href="style.css">
</head>
<body>
<header class="top"><a class="brand" href="https://www.misterchameleon.nl/">Mister Chameleon</a><span class="muted">Status</span></header>
<main>
<div class="banner ${bannerState}" role="status" id="banner" data-updated="${esc(state.updatedAt ?? "")}"><span class="dot" aria-hidden="true">${ICON[bannerState]}</span><div><p class="title">${banner}</p><p class="sub">Laatst gecontroleerd ${state.updatedAt ? dutchTime(state.updatedAt) : "nog niet"}. We meten elke paar minuten.</p></div></div>
${rows}
<h2>Storingen</h2>
${incidentHtml}
<p class="legend"><span><span class="key operational"></span> geen storing</span><span><span class="key degraded"></span> verstoord of kort onderbroken</span><span><span class="key down"></span> storing (10 minuten of langer)</span><span><span class="key nodata"></span> geen metingen</span></p>
</main>
<script>
// Older than 20 minutes: the checks are behind, so do not claim all is well.
(function(){var b=document.getElementById("banner"),u=Date.parse(b.dataset.updated||"");
if(!u||Date.now()-u<20*60e3)return;b.className="banner unknown";
b.querySelector(".dot").textContent="?";b.querySelector(".title").textContent="De metingen lopen achter";})();
</script>
<footer class="muted">Deze pagina staat los van het platform, zodat ze ook bij een storing bereikbaar blijft. <a href="status.json">status.json</a></footer>
</body>
</html>
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let state;
  try { state = JSON.parse(await readFile("data/state.json", "utf8")); } catch { state = { recent: [], days: {}, incidents: [] }; }
  await mkdir("site", { recursive: true });
  await writeFile("site/index.html", render(state));
  const { per, worst } = currentState(state);
  await writeFile("site/status.json", JSON.stringify({ state: worst, updatedAt: state.updatedAt ?? null, components: per }, null, 2));
  await copyFile("static/style.css", "site/style.css");
  await writeFile("site/CNAME", "status.misterchameleon.nl\n");
  console.log("built site/");
}
