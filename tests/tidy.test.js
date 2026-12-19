// "Tidy with AI": identifiers are removed on the phone and in api/tidy.js, the function refuses
// without a key, and the Gemini answer is turned into ISBAR boxes. No network: fetch is stubbed.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const vm = require("vm");
const path = require("path");

const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ["words", "medwords", "isbar"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "../site/" + f + ".js"), "utf8"), ctx);
const ISBAR = ctx.ISBAR;
const api = require("../api/tidy.js");

const STORY = "Calling about Mrs Jane Citizen MRN 1234567 DOB 01/02/1950 in bed 4 mobile 0400 000 000 email test@example.com 72 year old with chest pain HR 110 trope onion 450";

test("scrub removes identifiers, keeps the clinical story (phone and server agree)", () => {
  const r = ISBAR.scrub(STORY);
  for (const bad of ["Jane", "Citizen", "1234567", "01/02/1950", "0400 000 000", "test@example.com"]) {
    assert.ok(!r.text.includes(bad), bad + " still in: " + r.text);
    assert.ok(!api.scrub(STORY).includes(bad), bad + " still in server scrub");
  }
  assert.match(r.text, /72 year old with chest pain HR 110/);
  assert.match(r.text, /bed 4/);
  assert.ok(r.removed.length >= 5);
  assert.strictEqual(ISBAR.scrub("HR 110 BP 90/60 Hb 72 lactate 6.2").removed.length, 0);
});

test("newNumbers flags numbers the AI added", () => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(ISBAR.newNumbers("HR 110 BP 90/60", { i: "", s: "", b: "", a: "HR 110, BP 90/60, temp 38.5", r: "" }))), ["38.5"]);
  assert.strictEqual(ISBAR.newNumbers("seventy two year old", { s: "72-year-old", i: "", b: "", a: "", r: "" }).length, 0);
});

function call(method, body, env) {
  const old = process.env.GEMINI_API_KEY;
  if (env) process.env.GEMINI_API_KEY = env; else delete process.env.GEMINI_API_KEY;
  return new Promise((resolve) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(t) { resolve({ code: this.statusCode, body: JSON.parse(t) }); } };
    api({ method, body, headers: { host: "x", origin: "https://x", "x-forwarded-for": Math.random().toString() } }, res);
  }).finally(() => { if (old) process.env.GEMINI_API_KEY = old; else delete process.env.GEMINI_API_KEY; });
}

test("api: hidden without a key, refuses other sites", async () => {
  assert.deepStrictEqual((await call("GET")).body, { ready: false });
  assert.strictEqual((await call("POST", { story: "72 year old with chest pain" })).code, 503);
  const old = process.env.GEMINI_API_KEY; process.env.GEMINI_API_KEY = "k";
  const r = await new Promise((resolve) => {
    const res = { setHeader() {}, end(t) { resolve(this.statusCode); } };
    api({ method: "POST", body: { story: "72 year old with chest pain" }, headers: { host: "x", origin: "https://evil.example" } }, res);
  });
  if (old) process.env.GEMINI_API_KEY = old; else delete process.env.GEMINI_API_KEY;
  assert.strictEqual(r, 403);
});

test("api: sends only the scrubbed story, returns boxes", async () => {
  const realFetch = global.fetch;
  let sent = "";
  global.fetch = async (url, opts) => {
    sent = opts.body;
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ i: "", s: "A 72-year-old man with chest pain.", b: "", a: "HR 110.", r: "", fixed: [["trope onion", "troponin"]] }) }] } }] }) };
  };
  try {
    const r = await call("POST", { story: STORY, specialty: "Cardiology" }, "k");
    assert.strictEqual(r.code, 200);
    assert.strictEqual(r.body.s, "A 72-year-old man with chest pain.");
    assert.deepStrictEqual(r.body.fixed, [["trope onion", "troponin"]]);
    for (const bad of ["Jane", "1234567", "01/02/1950", "0400 000 000"]) assert.ok(!sent.includes(bad), bad + " was sent");
  } finally { global.fetch = realFetch; }
});

test("scrub leaves ordinary words after 'miss', 'ms' etc alone", () => {
  for (const t of ["did not miss the bus", "QRS 120 ms wide", "nephrology Ms review"]) {
    assert.strictEqual(ISBAR.scrub(t).text.includes("[removed]"), t === "nephrology Ms review" ? false : false, t);
  }
});

test("api: a busy model (503) is retried on the fallback model", async () => {
  const realFetch = global.fetch;
  const urls = [];
  global.fetch = async (url) => {
    urls.push(url);
    if (urls.length === 1) return { ok: false, status: 503, json: async () => ({ error: { status: "UNAVAILABLE", message: "busy" } }) };
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"i":"","s":"ok","b":"","a":"","r":""}' }] } }] }) };
  };
  try {
    const r = await call("POST", { story: "72 year old with chest pain", specialty: "Cardiology" }, "k");
    assert.strictEqual(r.code, 200);
    assert.strictEqual(r.body.s, "ok");
    assert.strictEqual(urls.length, 2);
    assert.notStrictEqual(urls[0], urls[1]);
  } finally { global.fetch = realFetch; }
});
