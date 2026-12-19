// Shared learning for the call builder's offline spell fixer. After "Tidy with AI", the phone posts
// the word pairs the AI corrected (e.g. ["funeral fracture","humeral fracture"]) - never the story.
// This function checks them and adds them as one comment on the "learned-words" GitHub issue.
// The weekly .github/workflows/learn.yml then adds pairs reported by at least 2 tidies to
// site/learned.js, so every phone fixes them offline. Nothing else is stored or logged.
//
// Settings (Vercel -> Project -> Settings -> Environment Variables), optional:
//   LEARN_GITHUB_TOKEN  fine-grained GitHub token for this repository only, permission Issues: Read and write.
//                       Without it, learning stays on each phone only.
//   LEARN_REPO          defaults to lvhconsultguide/LVH-Consult-Guide-
"use strict";

const REPO = process.env.LEARN_REPO || "lvhconsultguide/LVH-Consult-Guide-";
const LABEL = "learned-words";
const PER_MINUTE = 6;
const hits = new Map();

// Loose shape check; the strict medical-word check runs again in scripts/make_learned.js.
function cleanPairs(pairs) {
  if (!Array.isArray(pairs)) return [];
  const out = [], seen = new Set();
  for (const p of pairs.slice(0, 20)) {
    if (!Array.isArray(p) || p.length !== 2) continue;
    const heard = String(p[0]).toLowerCase().replace(/\s+/g, " ").trim();
    const fix = String(p[1]).replace(/\s+/g, " ").trim();
    if (!heard || !fix || heard === fix.toLowerCase()) continue;
    if (/[^a-z' -]/.test(heard) || /[^A-Za-z' -]/.test(fix)) continue;
    if (heard.length > 50 || fix.length > 60 || heard.split(" ").length > 5 || fix.split(" ").length > 6) continue;
    if (seen.has(heard)) continue;
    seen.add(heard); out.push([heard, fix]);
  }
  return out.slice(0, 10);
}

async function gh(path, opts, token) {
  const res = await fetch("https://api.github.com/repos/" + REPO + path, Object.assign({}, opts, {
    headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json",
      "Content-Type": "application/json", "User-Agent": "lvh-consult-guide" },
    signal: AbortSignal.timeout(8000)
  }));
  if (!res.ok) { const e = new Error("github " + res.status); e.status = res.status; throw e; }
  return res.json();
}

async function issueNumber(token) {
  const open = await gh("/issues?state=open&per_page=1&labels=" + LABEL, { method: "GET" }, token);
  if (open.length) return open[0].number;
  const made = await gh("/issues", { method: "POST", body: JSON.stringify({ title: "Learned words (from Tidy with AI)", labels: [LABEL],
    body: "Word fixes reported by the app after \"Tidy with AI\" (word pairs only, never stories). " +
      "The Learn words workflow adds pairs reported at least twice to site/learned.js. Don't close this issue." }) }, token);
  return made.number;
}

async function handler(req, res) {
  const token = process.env.LEARN_GITHUB_TOKEN;
  if (req.method === "GET") return send(res, 200, { ready: !!token });
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });
  if (!token) return send(res, 200, { saved: 0, ready: false });

  const origin = req.headers.origin || "";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  if (!origin || origin.replace(/^https?:\/\//, "") !== host) return send(res, 403, { error: "Not allowed." });

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "?";
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (list.length >= PER_MINUTE) return send(res, 429, { error: "Too many requests." });
  list.push(now); hits.set(ip, list);

  let body;
  try { body = await readBody(req); } catch (e) { return send(res, 400, { error: "Bad request." }); }
  const pairs = cleanPairs(body.pairs);
  if (!pairs.length) return send(res, 200, { saved: 0 });
  try {
    const n = await issueNumber(token);
    await gh("/issues/" + n + "/comments", { method: "POST", body: JSON.stringify({ body: "```json\n" + JSON.stringify(pairs) + "\n```" }) }, token);
    return send(res, 200, { saved: pairs.length });
  } catch (e) {
    console.error("learn failed:", e.status || e.name);
    return send(res, 502, { error: "Couldn't save." });
  }
}

function readBody(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  if (typeof req.body === "string") return Promise.resolve(JSON.parse(req.body));
  return new Promise((ok, bad) => {
    let s = "";
    req.on("data", (c) => { s += c; if (s.length > 20000) { bad(new Error("too big")); req.destroy(); } });
    req.on("end", () => { try { ok(JSON.parse(s || "{}")); } catch (e) { bad(e); } });
    req.on("error", bad);
  });
}

function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}

module.exports = handler;
module.exports.cleanPairs = cleanPairs;
