// Node test: the browser's tel rule must match the converter's (same cases file).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, "site/config.js"), "utf8"), ctx);
vm.runInNewContext(fs.readFileSync(path.join(root, "site/tel.js"), "utf8"), ctx);
const tel = ctx.window.ConsultTel;
const cases = JSON.parse(fs.readFileSync(path.join(root, "converter/tests/tel_cases.json"), "utf8"));

for (const c of cases) {
  test(c.line, () => {
    const parts = JSON.parse(JSON.stringify(tel.splitLine(c.line))); // copy out of the vm realm
    assert.strictEqual(parts.map((p) => p.text).join(""), c.line);
    assert.deepStrictEqual(parts.filter((p) => p.tel).map((p) => p.tel), c.tels);
  });
}

test("EXT_PREFIX matches converter/phones.py", () => {
  const py = fs.readFileSync(path.join(root, "converter/phones.py"), "utf8");
  const m = py.match(/EXT_PREFIX = "(\d+)"/);
  assert.strictEqual(ctx.window.APP_CONFIG.EXT_PREFIX, m[1]);
});
