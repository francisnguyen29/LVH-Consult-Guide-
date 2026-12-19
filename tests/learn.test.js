// Learning word fixes from "Tidy with AI" (site/isbar.js learnable/addLearned, api/learn.js,
// scripts/make_learned.js). Made-up words and stories only.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

function load() {
  const ctx = { window: {} };
  for (const f of ["words.js", "medwords.js", "isbar.js"]) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../site/" + f), "utf8"), ctx);
  }
  return ctx.window.ISBAR;
}
const plain = (x) => JSON.parse(JSON.stringify(x));

test("learnable keeps medical fixes and refuses names, numbers and ordinary words", () => {
  const I = load();
  const got = plain(I.learnable([
    ["Funeral  fracture", "humeral fracture"],     // kept
    ["a pick sabin", "apixaban"],                  // kept
    ["heart", "apixaban"],                         // ordinary word: never rewritten
    ["apixaban", "rivaroxaban"],                   // already a medical word: never rewritten
    ["humeral fracture", "femoral fracture"],      // all medical words: never rewritten
    ["trope 450", "troponin 450"],                 // digits
    ["jon smyth", "John Smith"],                   // fix not medical
    ["left arm fracture", "right arm fracture"],   // never changes side
    ["no fracture", "fracture"],                   // never drops a negative
    ["hypo kaleemia", "hyperkalaemia"],            // never flips hypo/hyper
    ["banana split", "apixaban"],                  // doesn't sound alike
    ["x", "x"], "bad", null
  ]));
  assert.deepStrictEqual(got, [["funeral fracture", "humeral fracture"], ["a pick sabin", "apixaban"]]);
});

test("a learnt fix is used offline by spell, keeps case, and correct words are untouched", () => {
  const I = load();
  assert.strictEqual(I.spell("Started on gentle mice in today").text, "Started on gentle mice in today");
  I.addLearned([["gentle mice in", "gentamicin"], ["heart", "apixaban"]]);
  const r = plain(I.spell("Gentle mice in given. Started on gentle  mice in today. Heart sounds dual."));
  assert.strictEqual(r.text, "Gentamicin given. Started on gentamicin today. Heart sounds dual.");
  assert.ok(r.fixes.some((f) => f[0] === "Gentle mice in" && f[1] === "Gentamicin"));
  assert.strictEqual(I.spell("Humeral fracture of the left arm").text, "Humeral fracture of the left arm");
});

test("api/learn is off without a token and checks callers", async () => {
  const learn = require("../api/learn.js");
  const call = (req) => new Promise((ok) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { ok({ status: this.statusCode, body: JSON.parse(b) }); } };
    learn(Object.assign({ headers: {} }, req), res);
  });
  delete process.env.LEARN_GITHUB_TOKEN;
  assert.deepStrictEqual((await call({ method: "GET" })).body, { ready: false });
  assert.strictEqual((await call({ method: "POST", body: { pairs: [["a", "b"]] } })).body.saved, 0);

  process.env.LEARN_GITHUB_TOKEN = "test-token";
  const posted = [];
  global.fetch = async (url, opts) => {
    posted.push({ url, method: opts.method, body: opts.body });
    const json = /\/issues\?/.test(url) ? [{ number: 7 }] : { id: 1 };
    return { ok: true, status: 200, json: async () => json };
  };
  const bad = await call({ method: "POST", headers: { origin: "https://evil.example", host: "lvh.example" }, body: { pairs: [] } });
  assert.strictEqual(bad.status, 403);
  const ok = await call({ method: "POST", headers: { origin: "https://lvh.example", host: "lvh.example" },
    body: { pairs: [["funeral fracture", "humeral fracture"], ["call 0400 000 000", "x"], ["story", "x".repeat(200)]] } });
  assert.deepStrictEqual(ok.body, { saved: 1 });
  const comment = posted.find((p) => /\/issues\/7\/comments$/.test(p.url));
  assert.ok(comment, "posts one comment on the issue");
  assert.match(JSON.parse(comment.body).body, /\[\["funeral fracture","humeral fracture"\]\]/);
  delete process.env.LEARN_GITHUB_TOKEN;
});

test("make_learned adds a pair only after 2 reports and only if it passes the check", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-"));
  const f = path.join(dir, "c.json");
  const c = (pairs) => ({ body: "```json\n" + JSON.stringify(pairs) + "\n```" });
  fs.writeFileSync(f, JSON.stringify([
    c([["funeral fracture", "humeral fracture"], ["heart", "apixaban"]]),
    c([["funeral fracture", "humeral fracture"], ["heart", "apixaban"]]),
    c([["a pick sabin", "apixaban"]]),
    { body: "not json" }
  ]));
  const out = execFileSync("node", [path.join(__dirname, "../scripts/make_learned.js"), f, path.join(dir, "none.json")], { encoding: "utf8" });
  const ctx = { window: {} };
  vm.runInNewContext(out, ctx);
  assert.deepStrictEqual(plain(ctx.window.LEARNED_WORDS), [["funeral fracture", "humeral fracture"]]);
});

test("the shipped learned.js loads and every pair passes the check", () => {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../site/learned.js"), "utf8"), ctx);
  const list = plain(ctx.window.LEARNED_WORDS);
  assert.ok(Array.isArray(list));
  assert.deepStrictEqual(plain(load().learnable(list)), list);
});
