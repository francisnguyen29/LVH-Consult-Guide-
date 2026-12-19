#!/usr/bin/env node
/* Pre-render pages for search engines, run by scripts/build.sh after _site/ is assembled.
 *
 *   _site/<id>.html   one static page per specialty, served at /<id> (vercel.json cleanUrls)
 *   _site/index.html  home page gets a canonical link and a plain list of specialty links
 *   _site/sitemap.xml every page, lastmod = the guide's Drive modified date
 *   _site/robots.txt  allow all, points at the sitemap
 *
 * Text comes from data/guide.json word for word (escaped, never rewritten). The page
 * markup uses the app's own classes, and app.js takes over once it loads, so people
 * arriving from Google get the normal interactive app at the same address.
 * No dependencies: plain Node. Usage: node scripts/prerender.js _site [SITE_URL]
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const out = process.argv[2] || "_site";
const SITE = (process.argv[3] || process.env.SITE_URL || "https://lvh-consult-guide.vercel.app").replace(/\/+$/, "");
const root = path.join(__dirname, "..");
const guide = JSON.parse(fs.readFileSync(path.join(out, "data/guide.json"), "utf8"));

// The tap-to-call rule, exactly as the browser runs it.
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, "site/config.js"), "utf8"), ctx);
vm.runInNewContext(fs.readFileSync(path.join(root, "site/tel.js"), "utf8"), ctx);
const CFG = ctx.window.APP_CONFIG || {};
const splitLine = ctx.window.ConsultTel.splitLine;
const SWITCH = (CFG.SWITCH_NUMBER || "").replace(/\s/g, "");
const OTHER_SWITCHES = Object.keys(CFG.OTHER_SWITCHES || {}).map((name) => ({
  name, num: String(CFG.OTHER_SWITCHES[name] || "").replace(/\s/g, ""), re: new RegExp("\\b" + name + "\\b", "i"),
})).filter((x) => x.num);
const OTHER_HOSP = /\b(fairfield|campbelltown|bankstown|bowral|camden)\b/i;
const DESK_ONLY_RE = /\b([45]\d{4}|SD\s*\d{4}|2222)\b/i;

const GROUP_LABEL = { medical: "Medical", surgical: "Surgical", critical: "Critical care", other: "Other" };
const DISCLAIMER = "Unofficial guide for Liverpool Hospital JMOs. Not endorsed by SWSLHD or NSW Health. " +
  "Content comes from the JMO Specialty Consult & Referral Guide and updates weekly; it may be out of date. " +
  "Always follow local policy and senior advice. For an unwell patient, call a MET (2222).";
// Addresses already used by the site's own files.
const RESERVED = new Set(["index", "data", "icons", "fonts", "sitemap", "robots", "sw", "app", "config", "tel", "styles",
  "manifest", "apple-touch-icon", "apple-touch-icon-precomposed", "about", "refer"]);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const PHONE_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>';
const CHEVRON_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"/></svg>';

const fmtDial = (num) => num.length === 10 ? ` (${num.slice(0, 2)}) ${num.slice(2, 6)} ${num.slice(6)}` : ` ${num}`;
function lineSwitches(line) {
  const hits = [];
  for (const sw of OTHER_SWITCHES) {
    const m = sw.re.exec(line);
    if (m) hits.push({ name: sw.name, num: sw.num, idx: m.index });
  }
  if (hits.length) return hits.sort((a, b) => a.idx - b.idx);
  if (OTHER_HOSP.test(line)) return [];
  return SWITCH ? [{ name: "Liverpool", num: SWITCH }] : [];
}
function switchHtml(text, targets) {
  if (!targets || !targets.length) return esc(text);
  const re = /\bswitch(?:board)?\b/gi;
  let out = "", pos = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > pos) out += esc(text.slice(pos, m.index));
    if (targets.length === 1) {
      const t = targets[0];
      out += `<a class="tel" href="tel:${esc(t.num)}" aria-label="${esc("Call " + t.name + " switchboard, dials" + fmtDial(t.num))}">${PHONE_SVG}${esc(m[0])}</a>`;
    } else {
      out += targets.map((t) =>
        `<a class="tel" href="tel:${esc(t.num)}" aria-label="${esc("Call " + t.name + " switchboard, dials" + fmtDial(t.num))}">${PHONE_SVG}${esc(t.name + " " + m[0])}</a>`
      ).join(" / ");
    }
    pos = m.index + m[0].length;
  }
  if (pos < text.length) out += esc(text.slice(pos));
  return out;
}
function rich(line) {
  const targets = lineSwitches(line);
  return splitLine(line).map((p) => {
    if (!p.tel) return switchHtml(p.text, targets);
    let label = "Call " + p.text;
    if (p.tel.indexOf("tel:02") === 0 && p.text.replace(/\D/g, "").length === 5) {
      label += ", dials (02) " + p.tel.slice(6, 10) + " " + p.tel.slice(10);
    }
    return `<a class="tel" href="${esc(p.tel)}" aria-label="${esc(label)}">${PHONE_SVG}${esc(p.text)}</a>`;
  }).join("");
}
function contactLine(line) {
  const i = line.lastIndexOf(": ");
  if (i > 0 && i < line.length - 2) {
    const label = line.slice(0, i), val = line.slice(i + 2);
    if (/[0-9]/.test(val) && val.length <= 28 && !/[0-9]{4,}/.test(label)) {
      return `<div class="cline"><span class="lbl">${esc(label)}</span><span class="val">${rich(val)}</span></div>`;
    }
  }
  const hasTel = splitLine(line).some((p) => p.tel);
  return `<div class="cline full${hasTel ? " has-tel" : ""}">${rich(line)}</div>`;
}
function contactBlock(entry, title, cls) {
  if (!entry || !entry.lines.length) return "";
  let hours = "";
  if (entry.label && entry.label.toLowerCase().indexOf(title.toLowerCase()) === 0) {
    hours = entry.label.slice(title.length).trim().replace(/^\((.*)\)$/, "$1");
  }
  return `<details class="block ${cls || ""}" open><summary class="card-head"><h2>${esc(title)}</h2>` +
    `<span class="block-meta">${hours ? `<span class="hours">${esc(hours)}</span>` : ""}${CHEVRON_SVG}</span></summary>` +
    `<div class="clines">${entry.lines.map(contactLine).join("")}</div></details>`;
}
const bullets = (items) => items.length ? `<ul class="bullets">${items.map((t) => `<li>${rich(t)}</li>`).join("")}</ul>` : "";
const notes = (list) => (list || []).map((t) => `<p class="note">${rich(t)}</p>`).join("");
const byKind = (s, k) => s.sections.filter((x) => x.kind === k);

function pathwayBlock(entry) {
  if (!entry || !entry.lines.length) return "";
  if (entry.lines.length === 1 && /^nil\.?$/i.test(entry.lines[0].trim())) {
    return `<div class="block pathway pathway-nil"><div class="card-head"><h2>eMR / pathway</h2><span class="nil-val">${esc(entry.lines[0])}</span></div></div>`;
  }
  return contactBlock(entry, "eMR / pathway", "pathway");
}

function specialtyBody(s) {
  const c = s.contacts;
  const allLines = []
    .concat((c.inHours && c.inHours.lines) || [], (c.afterHours && c.afterHours.lines) || [], (c.pathway && c.pathway.lines) || [])
    .concat(...(c.extra || []).map((e) => e.lines || []));
  const hint = allLines.some((l) => DESK_ONLY_RE.test(l))
    ? `<p class="contacts-hint">Pagers (4xxxx/5xxxx), speed dials (SD) and 2222 need a hospital phone — or tap Switch.</p>` : "";
  let html = `<section class="card contacts" aria-label="Who to call">` +
    contactBlock(c.inHours, "In hours") + contactBlock(c.afterHours, "After hours") +
    (c.extra || []).map((e) => contactBlock(e, e.label || "Other")).join("") +
    pathwayBlock(c.pathway) + hint + `</section>`;
  if (s.notes && s.notes.length) html += `<div class="pad">${notes(s.notes)}</div>`;
  const standard = byKind(s, "define").length || byKind(s, "urgent").length;
  if (standard) {
    html += `<section class="card urgent"><h2>Escalate immediately (MET 2222 if unstable)</h2>` +
      byKind(s, "urgent").map((u) => bullets(u.items) + notes(u.notes)).join("") + `</section>`;
    html += `<section class="card define"><h2>Your question in one sentence</h2>` +
      byKind(s, "define").map((d) => d.items.map((t) => `<p>${rich(t)}</p>`).join("") + notes(d.notes)).join("") + `</section>`;
    html += `<details class="card checklist"><summary><h2>Have ready before you call</h2><span class="count-wrap">${CHEVRON_SVG}</span></summary><div>` +
      byKind(s, "results").concat(byKind(s, "exam")).map((sec) =>
        `<p class="subhead">${esc(sec.title)}</p>${bullets(sec.items)}${notes(sec.notes)}`).join("") + `</div></details>`;
    byKind(s, "history").concat(s.sections.filter((x) => x.kind === "other")).forEach((sec) => {
      html += `<section class="card"><h2>${esc(sec.kind === "history" ? "Key history and context" : sec.title)}</h2>` +
        bullets(sec.items) + notes(sec.notes) + `</section>`;
    });
  } else {
    s.sections.forEach((sec) => { html += `<section class="card"><h2>${esc(sec.title)}</h2>${bullets(sec.items)}${notes(sec.notes)}</section>`; });
  }
  return html;
}

function fmtDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "unknown" : d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" });
}
function describe(s) {
  const hours = s.contacts.inHours && s.contacts.inHours.label && (s.contacts.inHours.label.match(/\(([^)]*)\)/) || [])[1];
  const group = (GROUP_LABEL[s.group] || "").toLowerCase();
  let d = `Who to call for a ${s.name} consult at Liverpool Hospital` + (hours ? ` (in hours ${hours})` : "") +
    `, after hours and the eMR pathway, plus what to have ready and when to escalate. Unofficial ${group ? group + " " : ""}JMO guide.`;
  return d.length > 300 ? d.slice(0, 297) + "…" : d;
}

function page({ title, description, canonical, body, extraHead = "" }) {
  return `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta name="theme-color" content="#10335A">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Consult Guide">
<link rel="preload" href="/fonts/inter-latin-wght.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/styles.css">
${extraHead}</head>
<body>
<div id="app">
${body}
</div>
<script src="/config.js"></script>
<script src="/tel.js"></script>
<script src="/words.js"></script>
<script src="/medwords.js"></script>
<script src="/learned.js"></script>
<script src="/isbar.js"></script>
<script src="/app.js"></script>
</body>
</html>
`;
}
function correctionUrl(subject) {
  let url = CFG.FEEDBACK_URL || "#";
  if (url.includes("PAGE_NAME")) url = url.replace("PAGE_NAME", encodeURIComponent(subject || "General"));
  return url;
}
const footer = (subject) => `<footer class="foot"><p>${esc(DISCLAIMER)}</p>` +
  `<p>Guide last updated ${esc(fmtDate(guide.source_modified))}.</p>` +
  `<div class="links"><a href="${esc(correctionUrl(subject))}" target="_blank" rel="noopener">Report a correction</a>` +
  (CFG.SOURCE_URL ? `<a href="${esc(CFG.SOURCE_URL)}" target="_blank" rel="noopener">Full original guide</a>` : "") +
  `<a href="/#/about">About this guide</a></div></footer>`;

const ids = new Set();
const urls = [{ loc: SITE + "/", lastmod: guide.source_modified }];
for (const s of guide.specialties) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(s.id) || RESERVED.has(s.id) || ids.has(s.id)) {
    throw new Error(`Specialty id "${s.id}" can't be used as a page address`);
  }
  ids.add(s.id);
  const canonical = `${SITE}/${s.id}`;
  const body = `<header class="top"><div class="top-in">` +
    `<div class="top-bar"><a class="back" href="/#/g/${s.group === "surgical" || s.group === "medical" ? s.group : "other"}">All specialties</a>` +
    `<a class="crest-link" href="/#/" aria-label="LVH Consult Guide home"><img class="crest-sm" src="/icons/crest.png" width="28" height="34" alt=""></a></div>` +
    `<span class="group-label">${esc(GROUP_LABEL[s.group] || "")}</span>` +
    `<h1 class="title-lg" id="page-title">${esc(s.name)}</h1></div></header>` +
    `<main class="wrap" id="main">${specialtyBody(s)}${footer(s.name)}</main>`;
  fs.writeFileSync(path.join(out, s.id + ".html"), page({
    title: `${s.name} consult: who to call · LVH Consult Guide`,
    description: describe(s),
    canonical, body,
  }));
  urls.push({ loc: canonical, lastmod: guide.source_modified });
}

// Home: canonical link plus a plain list of every specialty, replaced by the app when it loads.
const indexPath = path.join(out, "index.html");
let index = fs.readFileSync(indexPath, "utf8");
const links = guide.specialties.map((s) => `<li><a href="/${esc(s.id)}">${esc(s.name)}</a></li>`).join("");
index = index.replace("</title>", `</title>\n<link rel="canonical" href="${esc(SITE)}/">`);
index = index.replace(/<div id="app">[\s\S]*?<\/div>/, `<div id="app">
  <main class="wrap" id="main"><h1 class="section-title">Specialties</h1><ul class="grid mt12">${links}</ul>
  <noscript><p class="pad">Search and checklists need JavaScript turned on.</p></noscript></main>
</div>`);
fs.writeFileSync(indexPath, index);

const day = (iso) => (iso && !isNaN(new Date(iso)) ? new Date(iso).toISOString().slice(0, 10) : null);
fs.writeFileSync(path.join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(u.loc)}</loc>${day(u.lastmod) ? `<lastmod>${day(u.lastmod)}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`);
fs.writeFileSync(path.join(out, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`Pre-rendered ${guide.specialties.length} specialty pages, sitemap.xml (${urls.length} URLs) and robots.txt`);
