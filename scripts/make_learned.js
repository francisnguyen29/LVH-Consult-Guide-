#!/usr/bin/env node
// Builds site/learned.js from the comments on the "learned-words" issue (posted by api/learn.js).
// A pair goes in once at least MIN_REPORTS different comments (tidies) reported it and it passes the
// app's own check (ISBAR.learnable: the fix must be medical/guide words, the heard words must not be).
// To remove a bad fix: delete the comments that reported it on the issue, then run the workflow again.
// Usage: node scripts/make_learned.js comments.json [guide.json] > site/learned.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const MIN_REPORTS = 2, MAX_PAIRS = 2000;

const comments = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const guidePath = process.argv[3] || path.join(__dirname, "../data/guide.json");

const ctx = { window: {} };
for (const f of ["words.js", "medwords.js", "isbar.js"]) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../site/" + f), "utf8"), ctx);
}
const ISBAR = ctx.window.ISBAR;
if (fs.existsSync(guidePath)) ISBAR.addCommon(fs.readFileSync(guidePath, "utf8").match(/\b[a-z]{4,}\b/g), 2);

const votes = new Map(); // "heard\tfix" -> number of comments
for (const c of comments) {
  const m = /```json\s*([\s\S]*?)```/.exec(String(c.body || ""));
  if (!m) continue;
  let pairs; try { pairs = JSON.parse(m[1]); } catch (e) { continue; }
  const seen = new Set();
  for (const p of ISBAR.learnable(pairs)) {
    const k = p[0] + "\t" + p[1];
    if (seen.has(k)) continue;
    seen.add(k); votes.set(k, (votes.get(k) || 0) + 1);
  }
}
// One fix per heard phrase: the most reported wins.
const best = new Map();
for (const [k, n] of votes) {
  if (n < MIN_REPORTS) continue;
  const [heard, fix] = k.split("\t");
  const cur = best.get(heard);
  if (!cur || n > cur.n) best.set(heard, { fix, n });
}
const out = [...best].sort((a, b) => b[1].n - a[1].n).slice(0, MAX_PAIRS)
  .map(([heard, v]) => [heard, v.fix]).sort((a, b) => a[0].localeCompare(b[0]));

process.stdout.write(
  "/* Word fixes the call builder learnt from \"Tidy with AI\" on several phones: [heard, fixed].\n" +
  " * Built by .github/workflows/learn.yml (scripts/make_learned.js) from the \"learned-words\" issue: a pair is\n" +
  " * added once at least " + MIN_REPORTS + " tidies reported it. Used offline by ISBAR.spell. Don't hand-edit: to remove a\n" +
  " * bad fix, delete the issue comments that reported it and run the workflow again. */\n" +
  "window.LEARNED_WORDS = " + (out.length ? "[\n" + out.map((p) => "  " + JSON.stringify(p)).join(",\n") + "\n]" : "[]") + ";\n");
