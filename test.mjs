// node test.mjs: checks the rules that decide colours and percentages.
import assert from "node:assert/strict";
import { dayState, uptime, render } from "./scripts/build.mjs";

assert.equal(dayState(undefined), "nodata");
assert.equal(dayState({ operational: 0, degraded: 0, down: 0, unknown: 12 }), "nodata");
assert.equal(dayState({ operational: 288, degraded: 0, down: 0, unknown: 0 }), "operational");
assert.equal(dayState({ operational: 287, degraded: 0, down: 1, unknown: 0 }), "degraded");
assert.equal(dayState({ operational: 280, degraded: 2, down: 0, unknown: 0 }), "degraded");
assert.equal(dayState({ operational: 286, degraded: 0, down: 2, unknown: 0 }), "down");

const days = { "2026-12-21": { app: { operational: 98, degraded: 1, down: 1, unknown: 50 } } };
assert.equal(uptime(days, "app"), 99);      // unknown rounds do not count against us
assert.equal(uptime(days, "cms"), null);

const html = render({ recent: [], days: {}, incidents: [{ id: "app", start: "2026-12-21T10:00:00Z" }], updatedAt: null }, new Date("2026-12-22T00:00:00Z"));
assert.match(html, /storing sinds/);
assert.match(html, /Alle systemen werken|Er is een storing/);
assert.equal((html.match(/<script/g) ?? []).length, 1, "one small inline script, for the stale warning");
assert.match(html, /data-updated=""/);
console.log("ok");
