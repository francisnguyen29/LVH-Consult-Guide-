// "Tidy with AI" for the call builder. Runs as a Vercel function so the Gemini key never reaches
// the phone. The phone strips identifiers (ISBAR.scrub) and shows the user the exact text before
// sending; this function strips them again, sends only that text to Gemini, and returns ISBAR boxes.
// Nothing is stored or logged here.
//
// Settings (Vercel -> Project -> Settings -> Environment Variables):
//   GEMINI_API_KEY  free key from https://aistudio.google.com/apikey (required; without it the
//                   feature stays hidden in the app)
//   GEMINI_MODEL    optional, defaults to the model below
"use strict";

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
// Tried next when the first is busy (503) or slow. Also free.
const FALLBACK = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite";
const MAX_CHARS = 4000;
const PER_MINUTE = 6;            // per address, best effort (each function instance counts on its own)
const hits = new Map();

const SYSTEM = [
  "You tidy a junior doctor's dictated hospital consult into ISBAR for a phone call to a specialty team in Australia.",
  "The text came from phone speech recognition, so it has no punctuation and may contain misheard medical words.",
  "Rules:",
  "- Use ONLY facts in the text. Never add findings, numbers, diagnoses, medicines, doses, history or requests that are not there.",
  "- Keep every clinical detail and every number exactly as given. Every statement in the text must appear in a box, including negatives (e.g. 'no background history', 'no open wounds', 'no allergies') and examination findings (e.g. tenderness).",
  "- Fix a misheard word only when the medical word is clearly intended (e.g. 'funeral fracture' -> 'humeral fracture', 'a pick sabin' -> 'apixaban').",
  "- Write short, clear full sentences in Australian English spelling, in the doctor's voice, as they would say it on the phone.",
  "- i: who is calling (name, role, team, ward) - leave empty if not said.",
  "- s: one sentence on the patient and why they are calling.",
  "- b: relevant history, medicines, social history, what has been done.",
  "- a: observations, examination, results, and the doctor's impression.",
  "- r: what they are asking the team to do, phrased as a polite request; include urgency only if said.",
  "- Leave a box as an empty string if nothing in the text belongs there.",
  "- Text like [removed] stands for a removed identifier: keep it out of the boxes.",
  "Reply with ONLY JSON: {\"i\":\"\",\"s\":\"\",\"b\":\"\",\"a\":\"\",\"r\":\"\",\"fixed\":[[\"heard\",\"corrected\"]]}"
].join("\n");

// Same idea as ISBAR.scrub in site/isbar.js: remove identifiers even if the phone missed them.
function scrub(t) {
  return String(t || "")
    .replace(/\b(?:[Mm]r|[Mm]rs|[Mm]s|Miss|[Mm]x|MR|MRS|MS)\.?\s+[A-Z][a-z'-]+(?:\s+[A-Z][a-z'-]+)?/g, "[removed]")
    .replace(/\b(?:mrn|urn|mrn number|medical record number|record number)\s*(?:is|:|number)?\s*[a-z]?\d{4,10}\b/gi, "[removed]")
    .replace(/\b\d{6,10}\b/g, "[removed]")
    .replace(/\b(?:dob|date of birth|born on|born)\s*(?:is|:)?\s*\d{1,2}[\/.\- ]\d{1,2}[\/.\- ]\d{2,4}\b/gi, "[removed]")
    .replace(/\b\d{1,2}[\/.]\d{1,2}[\/.](?:19|20)\d{2}\b/g, "[removed]")
    .replace(/(?:\+?61\s?|0)4\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g, "[removed]")
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, "[removed]");
}

function boxText(v) { return typeof v === "string" ? v.trim().slice(0, 1500) : ""; }

async function askGemini(story, specialty, key) {
  try {
    return await askModel(MODEL, story, specialty, key);
  } catch (e) {
    const busy = e.status === 503 || e.status === 500 || e.name === "TimeoutError" || e.name === "SyntaxError";
    if (!busy || !FALLBACK || FALLBACK === MODEL) throw e;
    return askModel(FALLBACK, story, specialty, key);
  }
}

async function askModel(model, story, specialty, key) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: "user", parts: [{ text: "Specialty being called: " + specialty + "\n\nDictated story:\n" + story }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.1 }
    }),
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) {
    let reason = "";
    try { const j = await res.json(); reason = ((j.error || {}).status || "") + " " + String((j.error || {}).message || "").slice(0, 160); } catch (x) {}
    const e = new Error("gemini " + res.status); e.status = res.status; e.reason = reason.trim(); throw e;
  }
  const data = await res.json();
  const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
  const text = parts.map((p) => p.text || "").join("").replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  const j = JSON.parse(text);
  return {
    i: boxText(j.i), s: boxText(j.s), b: boxText(j.b), a: boxText(j.a), r: boxText(j.r),
    // only changes to words that really are in the story (the model sometimes copies the example)
    fixed: Array.isArray(j.fixed) ? j.fixed.filter((f) => Array.isArray(f) && f.length === 2
      && story.toLowerCase().includes(String(f[0]).toLowerCase()) && String(f[0]).toLowerCase() !== String(f[1]).toLowerCase()).slice(0, 30)
      .map((f) => [String(f[0]).slice(0, 80), String(f[1]).slice(0, 80)]) : []
  };
}

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body);
  let raw = "";
  for await (const chunk of req) { raw += chunk; if (raw.length > 20000) throw new Error("too big"); }
  return JSON.parse(raw || "{}");
}

async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY;
  if (req.method === "GET") return send(res, 200, { ready: !!key });
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });
  if (!key) return send(res, 503, { error: "AI tidy-up is not set up." });

  // Only this site's own pages may call it.
  const origin = req.headers.origin || "";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  if (origin && host && origin.replace(/^https?:\/\//, "") !== host) return send(res, 403, { error: "Not allowed." });

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "?";
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (list.length >= PER_MINUTE) return send(res, 429, { error: "Too many requests. Wait a minute and try again." });
  list.push(now); hits.set(ip, list);

  let body;
  try { body = await readBody(req); } catch (e) { return send(res, 400, { error: "Bad request." }); }
  const story = scrub(String(body.story || "")).trim().slice(0, MAX_CHARS);
  const specialty = String(body.specialty || "").replace(/[^\w &/,()-]/g, "").slice(0, 80) || "unknown";
  if (story.length < 10) return send(res, 400, { error: "The story is too short." });

  try {
    return send(res, 200, await askGemini(story, specialty, key));
  } catch (e) {
    if (e.status === 429) return send(res, 429, { error: "The free AI limit has been reached for now. Use Sort into ISBAR instead." });
    // Log only the kind of failure, never the story or the AI's answer.
    const code = e.status ? "upstream " + e.status : (e.name === "TimeoutError" || e.name === "AbortError" ? "timeout" : e.name === "SyntaxError" ? "bad-json" : e.name || "error");
    console.error("tidy failed:", code, e.reason || "");
    return send(res, 502, { error: "The AI didn't answer (" + code + "). Use Sort into ISBAR instead.", code: code, reason: e.reason || "" });
  }
}

module.exports = handler;
module.exports.scrub = scrub;
module.exports.askGemini = askGemini;
