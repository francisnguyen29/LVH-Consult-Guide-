/* LVH Consult Guide: the whole app. Plain JavaScript, no framework, no build.
 *
 * Screens (hash routes, so one cached page works offline):
 *   #/            home (also #/g/medical, #/g/surgical, #/g/other)
 *   #/s/<id>      a specialty
 *   #/refer       How to refer
 *   #/about       About + install instructions
 *
 * All guide text comes from data/guide.json and is inserted as text, never
 * as HTML. Checklist ticks are kept in memory only and reset on leaving.
 */
(function () {
  "use strict";

  var CFG = window.APP_CONFIG || {};
  var DISCLAIMER = "Unofficial guide for Liverpool Hospital JMOs. Not endorsed by SWSLHD or NSW Health. " +
    "Content comes from the JMO Specialty Consult & Referral Guide and updates weekly; it may be out of date. " +
    "Always follow local policy and senior advice. For an unwell patient, call a MET (2222).";
  var GROUP_LABEL = { medical: "Medical", surgical: "Surgical", critical: "Critical care", other: "Other" };
  var TABS = [["medical", "Medical"], ["surgical", "Surgical"], ["other", "Other"]];

  var app = document.getElementById("app");
  var guide = null;
  var state = { tab: "medical", query: "" };

  /* ---------- tiny DOM helper ---------- */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        var v = attrs[k];
        if (v == null || v === false) continue;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = v;
        else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? "" : v);
      }
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(el, x); }); return; }
    el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
  var SVGNS = "http://www.w3.org/2000/svg";
  function icon(name, size, color) {
    var paths = {
      search: ["M20 20l-3.5-3.5", "circle:11,11,7"],
      warn: ["M12 3l10 18H2z", "M12 10v5", "M12 18h.01"],
      back: ["M15 18l-6-6 6-6"],
      chevron: ["M6 9l6 6 6-6"],
      phone: ["M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"],
      external: ["M14 4h6v6", "M20 4l-9 9", "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"],
      book: ["M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z", "M4 21V5"],
      x: ["M18 6L6 18", "M6 6l12 12"],
      star: ["M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"],
      share: ["M12 3v12", "M8 7l4-4 4 4", "M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"],
      mic: ["M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z", "M19 10v1a7 7 0 0 1-14 0v-1", "M12 18v4", "M8 22h8"],
      download: ["M12 3v12", "M7 10l5 5 5-5", "M5 21h14"],
    }[name];
    var s = document.createElementNS(SVGNS, "svg");
    s.setAttribute("width", size || 18); s.setAttribute("height", size || 18);
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none");
    s.setAttribute("stroke", color || "currentColor"); s.setAttribute("stroke-width", "2");
    s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round");
    s.setAttribute("aria-hidden", "true"); s.setAttribute("focusable", "false");
    paths.forEach(function (d) {
      var el;
      if (d.indexOf("circle:") === 0) {
        var c = d.slice(7).split(",");
        el = document.createElementNS(SVGNS, "circle");
        el.setAttribute("cx", c[0]); el.setAttribute("cy", c[1]); el.setAttribute("r", c[2]);
      } else {
        el = document.createElementNS(SVGNS, "path"); el.setAttribute("d", d);
      }
      s.appendChild(el);
    });
    return s;
  }

  /* ---------- phone numbers (rule lives in tel.js) ---------- */
  var splitLine = window.ConsultTel.splitLine;
  var SWITCH = (CFG.SWITCH_NUMBER || "").replace(/\s/g, "");
  var OTHER_SWITCHES = Object.keys(CFG.OTHER_SWITCHES || {}).map(function (name) {
    return { name: name, num: String(CFG.OTHER_SWITCHES[name] || "").replace(/\s/g, ""), re: new RegExp("\\b" + name + "\\b", "i") };
  }).filter(function (x) { return x.num; });
  var OTHER_HOSP = /\b(fairfield|campbelltown|bankstown|bowral|camden)\b/i;
  var DESK_ONLY_RE = /\b([45]\d{4}|SD\s*\d{4}|2222)\b/i;
  function fmtDial(num) {
    return num.length === 10 ? " (" + num.slice(0, 2) + ") " + num.slice(2, 6) + " " + num.slice(6) : " " + num;
  }
  function lineSwitches(line) {
    var hits = [];
    OTHER_SWITCHES.forEach(function (sw) {
      var m = sw.re.exec(line);
      if (m) hits.push({ name: sw.name, num: sw.num, idx: m.index });
    });
    if (hits.length) {
      hits.sort(function (a, b) { return a.idx - b.idx; });
      return hits;
    }
    if (OTHER_HOSP.test(line)) return [];
    return SWITCH ? [{ name: "Liverpool", num: SWITCH }] : [];
  }
  function richText(line) {
    var targets = lineSwitches(line);
    var out = [];
    splitLine(line).forEach(function (p) {
      if (!p.tel) { out = out.concat(switchText(p.text, targets)); return; }
      var label = "Call " + p.text;
      if (p.tel.indexOf("tel:02") === 0 && p.text.replace(/\D/g, "").length === 5) {
        label += ", dials (02) " + p.tel.slice(6, 10) + " " + p.tel.slice(10);
      }
      out.push(h("a", { class: "tel", href: p.tel, "aria-label": label }, icon("phone", 14), p.text));
    });
    return out;
  }
  // "Switch" / "switchboard" -> call button(s) for Liverpool, or for the hospital(s)
  // named on the line (Fairfield, Campbelltown, Bankstown).
  function switchText(text, targets) {
    if (!targets || !targets.length) return [text];
    var out = [], re = /\bswitch(?:board)?\b/gi, pos = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > pos) out.push(text.slice(pos, m.index));
      if (targets.length === 1) {
        var t = targets[0];
        out.push(h("a", { class: "tel", href: "tel:" + t.num, "aria-label": "Call " + t.name + " switchboard, dials" + fmtDial(t.num) },
          icon("phone", 14), m[0]));
      } else {
        targets.forEach(function (t, i) {
          if (i) out.push(" / ");
          out.push(h("a", { class: "tel", href: "tel:" + t.num, "aria-label": "Call " + t.name + " switchboard, dials" + fmtDial(t.num) },
            icon("phone", 14), t.name + " " + m[0]));
        });
      }
      pos = m.index + m[0].length;
    }
    if (pos < text.length) out.push(text.slice(pos));
    return out;
  }
  // "Ward Consults: 49459" -> label + value, when the value looks like a number or route.
  function contactLine(line) {
    var i = line.lastIndexOf(": ");
    if (i > 0 && i < line.length - 2) {
      var label = line.slice(0, i), val = line.slice(i + 2);
      if (/[0-9]/.test(val) && val.length <= 28 && !/[0-9]{4,}/.test(label)) {
        return h("div", { class: "cline" }, h("span", { class: "lbl" }, label), h("span", { class: "val" }, richText(val)));
      }
    }
    var parts = richText(line);
    var hasTel = parts.some(function (x) { return typeof x !== "string"; });
    return h("div", { class: "cline full" + (hasTel ? " has-tel" : "") }, parts);
  }

  /* ---------- helpers ---------- */
  function fmtDate(iso) {
    if (!iso) return "unknown";
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) iso += "T12:00:00Z";
    var d = new Date(iso);
    if (isNaN(d)) return iso;
    return d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" });
  }
  function tabFor(group) { return group === "surgical" || group === "medical" ? group : "other"; }
  function byKind(s, kind) { return s.sections.filter(function (x) { return x.kind === kind; }); }
  function isStandard(s) { return byKind(s, "define").length > 0 || byKind(s, "urgent").length > 0; }
  function bullets(items, cls) {
    return h("ul", { class: cls || "bullets" }, items.map(function (t) { return h("li", null, richText(t)); }));
  }
  function notes(list) {
    return (list || []).map(function (t) { return h("p", { class: "note" }, richText(t)); });
  }
  function correctionLink(subject) {
    var url = CFG.FEEDBACK_URL || "#";
    if (url.indexOf("PAGE_NAME") >= 0) url = url.replace("PAGE_NAME", encodeURIComponent(subject || "General"));
    else if (/github\.com\/.+\/issues\/new/.test(url) && subject) url += encodeURIComponent(subject);
    return h("a", { href: url, target: "_blank", rel: "noopener" }, "Report a correction");
  }
  // "Email a screenshot": a mailto link alone is unreliable on iPhone home-screen apps (it can open
  // the wrong app), so the button opens a small panel with the address, a Copy button and an
  // "Open email app" link. The app itself uploads nothing.
  function screenshotLink(subject, text) {
    var addr = CFG.SCREENSHOT_EMAIL;
    if (!addr) return null;
    var subj = "LVH Consult Guide screenshot: " + (subject || "General");
    var status = h("span", { class: "small shot-status", "aria-live": "polite" });
    var panel = h("div", { class: "shot-panel small", hidden: true },
      h("p", null, "Send your screenshot to ", h("strong", { class: "shot-addr" }, addr),
        " from any email app, with the subject “" + subj + "”. Crop or blur patient names, MRNs, dates of birth and other identifying details first."),
      h("div", { class: "shot-row" },
        h("button", { type: "button", class: "call-btn", onclick: function () {
          var done = function () { status.textContent = "Address copied. Paste it into your email app."; };
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(addr).then(done, function () { status.textContent = "Press and hold the address to copy it."; });
          else status.textContent = "Press and hold the address to copy it.";
        } }, "Copy address"),
        h("a", { class: "call-btn", href: "mailto:" + addr + "?subject=" + encodeURIComponent(subj) }, "Open email app")),
      status);
    var btn = h("button", { type: "button", class: "linkish", "aria-expanded": "false", onclick: function () {
      panel.hidden = !panel.hidden;
      btn.setAttribute("aria-expanded", String(!panel.hidden));
    } }, text || "Email a screenshot");
    return { btn: btn, panel: panel };
  }
  function header(opts) {
    var titleEl = h("h1", { class: opts.big ? "title-lg" : null, tabindex: "-1", id: "page-title" }, opts.title);
    var subEl = opts.sub ? h("p", { class: "sub" }, opts.sub) : null;
    if (!opts.back) {
      return h("header", { class: "top" }, h("div", { class: "top-in" },
        h("div", { class: "brand" },
          h("img", { class: "crest", src: "/icons/crest.png", width: "40", height: "48", alt: "" }),
          h("div", { class: "brand-txt" }, titleEl, subEl)),
        opts.extra || null));
    }
    return h("header", { class: "top" }, h("div", { class: "top-in" },
      h("div", { class: "top-bar" },
        h("a", Object.assign({ class: "back" }, hashLink(opts.back)), icon("back", 16), opts.backText || "All specialties"),
        h("a", Object.assign({ class: "crest-link", "aria-label": "LVH Consult Guide home" }, hashLink("/#/")),
          h("img", { class: "crest-sm", src: "/icons/crest.png", width: "28", height: "34", alt: "" }))),
      opts.label ? h("span", { class: "group-label" }, opts.label) : null,
      titleEl,
      subEl,
      opts.extra || null));
  }
  function footer(subject, onAbout) {
    var shot = screenshotLink(subject);
    return h("footer", { class: "foot" },
      h("p", null, DISCLAIMER),
      h("p", null, "Guide last updated " + fmtDate(guide && guide.source_modified) + "."),
      h("div", { class: "links" }, correctionLink(subject), shot ? shot.btn : null,
        onAbout ? null : h("a", hashLink("/#/about"), "About this guide")),
      shot ? shot.panel : null);
  }
  function sourceLink(text) {
    return CFG.SOURCE_URL ? h("a", { href: CFG.SOURCE_URL, target: "_blank", rel: "noopener" }, text) : null;
  }
  function render(nodes, focusTitle) {
    nowUpdater = null;
    app.textContent = "";
    add(app, h("a", { class: "skip", href: "#main", onclick: function (e) {
      e.preventDefault(); var m = document.getElementById("main");
      if (m) { m.setAttribute("tabindex", "-1"); m.focus(); }
    } }, "Skip to content"));
    add(app, nodes);
    if (focusTitle) {
      var t = document.getElementById("page-title");
      if (t) t.focus({ preventScroll: true });
    }
  }

  /* ---------- links ----------
   * Each specialty also has a pre-rendered page at /<id> (for search engines
   * and people arriving from Google). Inside the app, links keep that real
   * address in href but move within the app, so it stays instant and offline. */
  function goHash(hash) {
    if (location.pathname !== "/" && location.pathname !== "/index.html") {
      history.pushState(null, "", "/" + hash);
      route();
    } else {
      location.hash = hash;
    }
  }
  function hashLink(href) {
    var hash = href.slice(href.indexOf("#"));
    return { href: href, onclick: function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      if (location.pathname !== "/" && location.pathname !== "/index.html") {
        e.preventDefault();
        goHash(hash);
      }
    } };
  }
  function specialtyLink(id) {
    return { href: "/" + id, onclick: function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      e.preventDefault();
      goHash("#/s/" + id);
    } };
  }
  // The route for this URL: the #hash, or for a /<id> page address, that specialty.
  function currentHash() {
    if (location.hash && location.hash !== "#") return location.hash;
    var p = location.pathname.replace(/^\/+|\/+$/g, "").replace(/\.html$/, "");
    return p && p !== "index" ? "#/s/" + p : "#/";
  }

  /* ---------- search ---------- */
  // Search-only clinical synonyms and ward abbreviations (never shown as guide text).
  var SEARCH_ALIASES = [
    ["cardiology", ["cardio", "cards", "acs", "stemi", "nstemi", "af", "afib", "heart failure", "echo", "tte", "toe"]],
    ["respiratory", ["resp", "lungs", "copd", "asthma", "pe", "pleural", "niv", "bipap"]],
    ["gastroenterology", ["gastro", "gi", "liver", "hepatology", "ugi", "pr bleed", "melaena", "melena", "haematemesis", "endoscopy"]],
    ["renal", ["nephrology", "kidneys", "aki", "ckd", "dialysis", "hd", "pd", "transplant"]],
    ["endocrinology", ["endo", "diabetes", "dka", "hhs", "bsl", "insulin", "thyroid", "adrenal"]],
    ["neurology", ["neuro", "stroke", "tia", "seizure", "epilepsy"]],
    ["haematology", ["haem", "hematology", "blood", "anticoagulation", "mtp", "massive transfusion"]],
    ["infectious-diseases", ["id", "ams", "abx", "antibiotics", "antimicrobials", "sepsis", "bacteraemia"]],
    ["geriatric", ["geris", "geriatrics", "aged care", "falls", "delirium", "dementia", "starrs"]],
    ["medical-oncology", ["med onc", "oncology", "cancer", "chemo", "febrile neutropenia"]],
    ["palliative", ["pall care", "palliative", "end of life", "comfort"]],
    ["immunology", ["allergy", "anaphylaxis"]],
    ["rheumatology", ["rheum", "gout", "septic arthritis", "vasculitis"]],
    ["acute-medicine", ["gen med", "general medicine", "amr", "acute med"]],
    ["general-surgery", ["gen surg", "general surgery", "asu", "colorectal", "upper gi", "breast", "head and neck"]],
    ["orthopaedics", ["ortho", "orthopedics", "fracture", "fractures", "nof", "bone", "joint", "spine"]],
    ["urology", ["uro", "retention", "haematuria", "catheter", "renal colic", "kidney stone"]],
    ["ent", ["ent", "ear", "ears", "nose", "throat", "otolaryngology", "epistaxis", "tonsil"]],
    ["vascular", ["vasc", "ischaemic limb", "aneurysm"]],
    ["plastic", ["plastics", "maxfac", "maxfax", "omfs", "faciomaxillary", "facial", "burns", "hand"]],
    ["neurosurgery", ["neurosurg", "ich", "sdh", "sah", "cauda equina", "cord"]],
    ["trauma-surgery", ["trauma", "multitrauma", "rib fractures"]],
    ["cardiothoracic", ["cardiothoracics", "ctvs", "cts", "cabg", "aortic dissection"]],
    ["obstetrics", ["o&g", "obgyn", "o and g", "obs", "gynae", "gynecology", "pregnancy", "maternity", "birthing"]],
    ["intensive-care", ["icu", "itu", "critical care", "hdu", "intubation", "vasopressors"]],
    ["anaesthetics", ["anaesthetics", "anesthetics", "aps", "acute pain", "chronic pain", "epidural", "pca"]],
    ["psychiatry", ["psych", "cl psych", "consult liaison", "mental health", "suicidal", "scheduling"]],
    ["ophthalmology", ["ophthal", "eyes", "eye", "vision", "visual loss", "red eye"]],
    ["dermatology", ["derm", "skin", "rash", "sjs", "tens"]],
    ["interventional-radiology", ["ir", "inr", "radiology", "picc", "drain", "embolisation", "neurointervention"]],
    ["radiation-oncology", ["rad onc", "radiotherapy", "mscc", "cord compression"]],
    ["hospital-in-the-home", ["hith", "rpm", "ambulatory", "home iv"]],
    ["drug-approvals", ["ipu", "restricted abx", "restricted antibiotics", "formulary", "approval"]],
  ];
  function aliasesFor(id) {
    var out = [];
    SEARCH_ALIASES.forEach(function (pair) {
      if (id === pair[0] || id.indexOf(pair[0] + "-") === 0) out = out.concat(pair[1]);
    });
    return out;
  }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  // Short queries (<=3 chars, e.g. "id", "ir", "icu", "ent", "o&g", "car") match at
  // word boundaries (exact word for 1-2 chars, word-start for 3 chars) so "id" doesn't
  // match "consider" and "icu" doesn't match "difficult".
  function matchesTerm(low, term) {
    if (!term) return false;
    if (term.length <= 2) return new RegExp("(^|[^a-z0-9&])" + escRe(term) + "($|[^a-z0-9&])").test(low);
    if (term.length === 3) return new RegExp("(^|[^a-z0-9&])" + escRe(term)).test(low);
    return low.indexOf(term) !== -1;
  }
  var index = [];
  function buildIndex() {
    // The guide's own words (lower case, so not people's names) are never "corrected" by the call builder's spelling fixer.
    if (window.ISBAR && ISBAR.addCommon) ISBAR.addCommon(JSON.stringify(guide).match(/\b[a-z]{4,}\b/g), 2);
    // Learnt fixes are checked against medical and guide words, so load them again now the guide's words are known.
    if (window.ISBAR && ISBAR.addLearned) ISBAR.addLearned((window.LEARNED_WORDS || []).concat(readList(LEARN_KEY)));
    index = guide.specialties.map(function (s) {
      var texts = [];
      ["inHours", "afterHours", "pathway"].forEach(function (k) {
        var c = s.contacts[k]; if (c) texts = texts.concat(c.lines);
      });
      (s.contacts.extra || []).forEach(function (c) { texts = texts.concat(c.lines); });
      s.sections.forEach(function (sec) { texts.push(sec.title); texts = texts.concat(sec.items, sec.notes || []); });
      texts = texts.concat(s.notes || []);
      return { s: s, name: s.name.toLowerCase(), aliases: aliasesFor(s.id), texts: texts };
    });
  }
  function search(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    var words = q.split(/\s+/);
    var out = [];
    index.forEach(function (e) {
      if (matchesTerm(e.name, q)) { out.push({ s: e.s, score: e.name.indexOf(q) === 0 ? 0 : 1 }); return; }
      if (e.aliases.some(function (a) { return a === q || (q.length >= 3 && matchesTerm(a, q)); })) {
        out.push({ s: e.s, score: 1 }); return;
      }
      if (words.length > 1) {
        var headPool = e.name + " " + e.aliases.join(" ");
        if (words.every(function (w) { return matchesTerm(headPool, w); })) {
          out.push({ s: e.s, score: 1 }); return;
        }
      }
      var hit = null;
      for (var i = 0; i < e.texts.length; i++) {
        if (matchesTerm(e.texts[i].toLowerCase(), q)) { hit = e.texts[i]; break; }
      }
      if (!hit && words.length > 1) {
        var all = e.texts.join(" \n ").toLowerCase() + " " + e.name + " " + e.aliases.join(" ");
        if (words.every(function (w) { return matchesTerm(all, w); })) {
          // Prefer the line that contains the most query words.
          var best = "", bestN = 0;
          e.texts.forEach(function (t) {
            var low = t.toLowerCase();
            var n = words.filter(function (w) { return matchesTerm(low, w); }).length;
            if (n > bestN) { best = t; bestN = n; }
          });
          hit = best;
        }
      }
      if (hit !== null) out.push({ s: e.s, score: 2, snippet: hit });
    });
    out.sort(function (a, b) { return a.score - b.score; });
    return out;
  }
  function queryWords(q) {
    return q.trim().toLowerCase().split(/\s+/).filter(Boolean)
      .sort(function (a, b) { return b.length - a.length; });
  }
  // Wrap every occurrence of the phrase, or of each query word, in <mark>.
  function highlight(text, q) {
    var low = text.toLowerCase(), phrase = q.trim().toLowerCase();
    var terms = phrase && low.indexOf(phrase) !== -1 ? [phrase] : queryWords(q);
    var out = [], i = 0;
    while (i < text.length) {
      var at = -1, len = 0;
      terms.forEach(function (t) {
        var j = low.indexOf(t, i);
        if (j !== -1 && (at === -1 || j < at)) { at = j; len = t.length; }
      });
      if (at === -1) { out.push(text.slice(i)); break; }
      if (at > i) out.push(text.slice(i, at));
      out.push(h("mark", null, text.slice(at, at + len)));
      i = at + len;
    }
    return out;
  }
  function snippetNode(text, q) {
    if (!text) return null;
    var low = text.toLowerCase(), phrase = q.trim().toLowerCase();
    var i = low.indexOf(phrase);
    if (i < 0) {
      i = -1;
      queryWords(q).forEach(function (w) { var j = low.indexOf(w); if (j !== -1 && (i === -1 || j < i)) i = j; });
    }
    if (i < 0) return h("span", null, text.slice(0, 110) + (text.length > 110 ? "…" : ""));
    var start = Math.max(0, i - 40), end = Math.min(text.length, i + 90);
    return h("span", null, start > 0 ? "…" : "", highlight(text.slice(start, end), q), end < text.length ? "…" : "");
  }

  /* ---------- add to home screen ---------- */
  var installPrompt = null;   // Android/Chrome's own install dialog, when offered
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); installPrompt = e; });
  function isInstalled() {
    return window.navigator.standalone === true ||
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  }
  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function stepsList() {
    var ios = h("li", null, h("strong", null, "iPhone / iPad (Safari): "),
      "tap the Share button ", h("span", { class: "kbd", role: "img", "aria-label": "Share" }, icon("share", 14)),
      " (on newer iPhones it’s under the ", h("span", { class: "kbd" }, "•••"), " button), scroll down, tap ",
      h("strong", null, "Add to Home Screen"), ", then ", h("strong", null, "Add"), ".");
    var android = h("li", null, h("strong", null, "Android (Chrome): "),
      "tap the ", h("span", { class: "kbd" }, "⋮"), " menu, then ", h("strong", null, "Add to Home screen"),
      " (or ", h("strong", null, "Install app"), "), then ", h("strong", null, "Install"), ".");
    return h("ul", { class: "steps" }, isIOS() ? [ios, android] : [android, ios]);
  }
  function installButton() {
    if (!installPrompt) return null;
    return h("button", { type: "button", class: "btn", onclick: function () {
      var p = installPrompt; installPrompt = null;
      p.prompt();
      p.userChoice.then(function () { route(); }).catch(function () {});
    } }, "Install now");
  }
  // Home: a small, collapsed card. Hidden once the guide is opened from the home screen.
  function installCard() {
    if (isInstalled()) return null;
    return h("details", { class: "card install" },
      h("summary", null, h("span", { class: "install-h" }, icon("download", 18),
        h("span", null, h("strong", null, "Add to your home screen"), h("span", { class: "small" }, "Opens like an app and works with no signal"))),
        icon("chevron", 18)),
      h("div", null, installButton(), stepsList(),
        h("p", { class: "note" }, "Open it from the new icon from then on. It updates itself each week.")));
  }
  // About: the same steps, always shown.
  function installSteps() {
    return h("section", { class: "card prose", id: "install" },
      h("h2", null, "Add to your home screen"),
      h("p", { class: "mt8" }, isInstalled()
        ? "You’re using the home-screen version. It works with no signal and updates itself each week."
        : "Once added, the guide opens like an app, full screen, and works with no signal."),
      isInstalled() ? null : [installButton(), stepsList()]);
  }

  /* ---------- after hours: Sydney time ---------- */
  // Minutes since midnight and weekday (0 = Sunday) in Sydney, whatever the phone's own time zone.
  function sydneyNow() {
    try {
      var parts = new Intl.DateTimeFormat("en-AU", {
        timeZone: "Australia/Sydney", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
        year: "numeric", month: "numeric", day: "numeric",
      }).formatToParts(new Date());
      var get = function (t) { var x = parts.find(function (p) { return p.type === t; }); return x ? x.value : ""; };
      var day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
      return { day: day, mins: (parseInt(get("hour"), 10) % 24) * 60 + parseInt(get("minute"), 10),
        y: +get("year"), m: +get("month"), d: +get("day") };
    } catch (e) {
      var d = new Date();
      return { day: d.getDay(), mins: d.getHours() * 60 + d.getMinutes(), y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
    }
  }
  // NSW public holidays (state-wide ones), worked out for any year: no list to keep up to date.
  function nswHolidays(y) {
    function day(m, d) { return new Date(Date.UTC(y, m - 1, d)); }
    function key(dt) { return (dt.getUTCMonth() + 1) + "-" + dt.getUTCDate(); }
    function plus(dt, n) { return new Date(dt.getTime() + n * 864e5); }
    function nthMonday(m, n) { var d = day(m, 1); while (d.getUTCDay() !== 1) d = plus(d, 1); return plus(d, 7 * (n - 1)); }
    function moved(dt) { var w = dt.getUTCDay(); return w === 6 ? plus(dt, 2) : w === 0 ? plus(dt, 1) : dt; }
    // Easter Sunday (Gregorian computus)
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, dd = Math.floor(b / 4), e = b % 4,
      f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), hh = (19 * a + b - dd - g + 15) % 30,
      i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - hh - k) % 7, mm = Math.floor((a + 11 * hh + 22 * l) / 451),
      em = Math.floor((hh + l - 7 * mm + 114) / 31), ed = ((hh + l - 7 * mm + 114) % 31) + 1;
    var easter = day(em, ed);
    var list = [day(1, 1), moved(day(1, 1)), day(1, 26), moved(day(1, 26)),
      plus(easter, -2), plus(easter, -1), easter, plus(easter, 1),
      day(4, 25), nthMonday(6, 2), nthMonday(10, 1), day(12, 25), day(12, 26)];
    var xmas = day(12, 25).getUTCDay();
    if (xmas === 6) list.push(day(12, 27), day(12, 28));      // Sat: Mon and Tue off
    else if (xmas === 0) list.push(day(12, 27));              // Sun: Boxing Day Mon, plus Tue
    else if (xmas === 5) list.push(day(12, 28));              // Boxing Day Sat: Mon off
    var out = {};
    list.forEach(function (dt) { out[key(dt)] = true; });
    return out;
  }
  function isPublicHoliday(now) { return !!now.y && !!nswHolidays(now.y)[now.m + "-" + now.d]; }
  // The specialty's own in-hours window from its label, e.g. "In hours (0830-1630)".
  // 24-hour services and labels without explicit HHMM-HHMM times (e.g. "dependant on team"
  // or per-service hours on individual lines) return null (no "Now" marker or reordering).
  function hoursWindow(label) {
    label = label || "";
    if (/24\s*h/i.test(label)) return null;
    var m = label.match(/(\d{2})(\d{2})\s*[-–—]\s*(\d{2})(\d{2})/);
    if (!m) return null;
    var start = +m[1] * 60 + +m[2], end = +m[3] * 60 + +m[4];
    if (start === end) return null;
    return { start: start, end: end };
  }
  function isAfterHours(win, now) {
    if (now.day === 0 || now.day === 6 || isPublicHoliday(now)) return true;
    return now.mins < win.start || now.mins >= win.end;
  }
  var nowUpdater = null;
  setInterval(function () { if (nowUpdater && document.visibilityState === "visible") nowUpdater(); }, 60000);
  document.addEventListener("visibilitychange", function () {
    if (nowUpdater && document.visibilityState === "visible") nowUpdater();
  });

  /* ---------- pinned specialties (this phone only) ---------- */
  var PIN_KEY = "lvh-pinned";
  // "Recently viewed" was removed: clear any list older versions saved on this phone.
  try { localStorage.removeItem("lvh-recent"); } catch (e) { /* storage off */ }
  function readList(key) {
    try { var v = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function writeList(key, list) {
    try { if (list.length) localStorage.setItem(key, JSON.stringify(list)); else localStorage.removeItem(key); }
    catch (e) { /* private mode or storage off: just don't remember */ }
  }
  // Word fixes learnt from "Tidy with AI" on this phone: [heard, fixed] pairs only (never the story),
  // used offline by ISBAR.spell. Kept until "Forget learnt words" on About.
  var LEARN_KEY = "lvh-learned", LEARN_MAX = 300;
  if (window.ISBAR && ISBAR.addLearned) ISBAR.addLearned(readList(LEARN_KEY));
  function rememberFixes(pairs) {
    if (!window.ISBAR || !ISBAR.learnable) return [];
    var good = ISBAR.learnable(pairs);
    if (!good.length) return [];
    var list = readList(LEARN_KEY).filter(function (p) {
      return !good.some(function (g) { return g[0] === String(p[0]).toLowerCase(); });
    }).concat(good);
    writeList(LEARN_KEY, list.slice(-LEARN_MAX));
    ISBAR.addLearned(good);
    return good;
  }
  function isPinned(id) { return readList(PIN_KEY).indexOf(id) !== -1; }
  function togglePin(id) {
    var list = readList(PIN_KEY).filter(function (x) { return x !== id; });
    if (list.length === readList(PIN_KEY).length) list.push(id);
    writeList(PIN_KEY, list);
    return list.indexOf(id) !== -1;
  }
  /* ---------- call builder notes (this phone only, deleted after 12 hours) ---------- */
  var CALLS_KEY = "lvh-calls", CALL_TTL_MS = 12 * 36e5;
  var CALL_FIELDS = ["q", "story", "i", "s", "b", "a", "r", "u"];
  function readCalls() {
    var all;
    try { all = JSON.parse(localStorage.getItem(CALLS_KEY) || "{}"); } catch (e) { all = {}; }
    if (!all || typeof all !== "object" || Array.isArray(all)) all = {};
    var now = Date.now(), changed = false;
    Object.keys(all).forEach(function (id) {
      var n = all[id];
      if (!n || typeof n.t !== "number" || now - n.t > CALL_TTL_MS || n.t > now + 6e4) { delete all[id]; changed = true; }
    });
    if (changed) writeCalls(all);
    return all;
  }
  function writeCalls(all) {
    try {
      if (Object.keys(all).length) localStorage.setItem(CALLS_KEY, JSON.stringify(all));
      else localStorage.removeItem(CALLS_KEY);
    } catch (e) { /* private mode or storage off: notes last until the page closes */ }
  }
  function saveCall(id, note) {
    var all = readCalls();
    var empty = CALL_FIELDS.every(function (k) { return !(note[k] || "").trim(); });
    if (empty) delete all[id];
    else { note.t = Date.now(); all[id] = note; }
    writeCalls(all);
  }
  readCalls();   // drop expired notes on every open
  setInterval(readCalls, 10 * 6e4);

  function specialtiesFor(ids) {
    return ids.map(function (id) {
      return guide.specialties.find(function (s) { return s.id === id; });
    }).filter(Boolean);
  }

  /* ---------- freshness and "what changed" ---------- */
  function daysSince(iso) {
    var t = Date.parse(iso || "");
    return isNaN(t) ? null : (Date.now() - t) / 864e5;
  }
  var CHANGES_SHOWN_DAYS = 14;
  function recentChanges() {
    var ch = guide.changes;
    if (!ch) return null;
    var age = daysSince(/^\d{4}-\d{2}-\d{2}$/.test(ch.date) ? ch.date + "T00:00:00Z" : ch.date);
    return age !== null && age <= CHANGES_SHOWN_DAYS + 0.5 ? ch : null;
  }
  function staleWarning() {
    var stale = daysSince(guide.synced_at);
    var limit = CFG.STALE_DAYS || 10;
    if (stale !== null && stale > limit) {
      return h("div", { class: "stale", role: "alert" }, icon("warn", 18),
        h("span", null, h("strong", null, "This copy may be out of date."),
          " It was last checked against the guide on " + fmtDate(guide.synced_at) +
          ". Numbers may have changed. ", sourceLink("Open the full guide")));
    }
    return null;
  }
  function freshness() {
    // The guide's date lives in the footer only; here just a "What changed" link when there is news.
    var items = changeItems();
    if (!items) return null;
    return h("details", { class: "fresh fresh-changes" },
      h("summary", null, h("span", { class: "fresh-link" }, "What changed")),
      h("ul", { class: "bullets" }, items));
  }
  function changeItems() {
    var ch = recentChanges();
    if (!ch || !(ch.contacts.length || ch.added.length || ch.removed.length)) return null;
    var items = [];
    if (ch.contacts.length) items.push(h("li", null, "Contacts changed " + fmtDate(ch.date) + ": ",
      ch.contacts.map(function (c, i) { return [i ? ", " : "", h("a", specialtyLink(c.id), c.name)]; })));
    if (ch.added.length) items.push(h("li", null, "New: " + ch.added.join(", ")));
    if (ch.removed.length) items.push(h("li", null, "Removed: " + ch.removed.join(", ")));
    return items;
  }
  function changeNote(id) {
    var ch = recentChanges();
    var c = ch && ch.contacts.find(function (x) { return x.id === id; });
    if (!c) return null;
    return h("details", { class: "fresh fresh-changes change-note" },
      h("summary", null, "Contacts updated · ", h("span", { class: "fresh-link" }, "What changed")),
      h("div", null,
        c.added.length ? [h("p", { class: "subhead" }, "Now in the guide"), bullets(c.added)] : null,
        c.removed.length ? [h("p", { class: "subhead" }, "No longer in the guide"), h("ul", { class: "bullets was" },
          c.removed.map(function (t) { return h("li", null, t); }))] : null));
  }

  /* ---------- screens ---------- */
  function homeScreen(tab) {
    if (tab) state.tab = tab;
    var input = h("input", {
      type: "search", id: "q", value: state.query, autocomplete: "off", enterkeyhint: "search",
      "aria-label": "Search specialties or problems", placeholder: "Search specialty or problem",
    });
    var body = h("div");
    var main;
    var clear = h("button", {
      type: "button", class: "clear", "aria-label": "Clear search", hidden: !state.query,
      onclick: function (e) { e.preventDefault(); setQuery(""); input.focus(); },
    }, icon("x", 18));
    function setQuery(v) { input.value = v; state.query = v; draw(); }
    function draw() {
      body.textContent = "";
      var searching = !!state.query.trim();
      clear.hidden = !state.query;
      if (main) main.classList.toggle("searching", searching);
      if (state.query.trim()) {
        var res = search(state.query);
        if (!res.length) {
          add(body, h("p", { class: "empty", role: "status" }, "No matches for “" + state.query.trim() + "”. Try a specialty name or a word like ‘PICC’."));
          return;
        }
        add(body, h("p", { class: "section-title", role: "status" }, res.length + (res.length === 1 ? " match" : " matches")));
        add(body, h("ul", { class: "results" }, res.map(function (r) {
          return h("li", null, h("a", specialtyLink(r.s.id),
            h("strong", null, highlight(r.s.name, state.query)),
            snippetNode(r.snippet, state.query) || h("span", null, GROUP_LABEL[r.s.group])));
        })));
        return;
      }
      var tabs = h("div", { class: "tabs", role: "tablist", "aria-label": "Specialty groups" }, TABS.map(function (t) {
        var sel = state.tab === t[0];
        return h("button", {
          role: "tab", id: "tab-" + t[0], "aria-selected": sel ? "true" : "false", "aria-controls": "panel",
          tabindex: sel ? "0" : "-1", type: "button",
          onclick: function () { selectTab(t[0], true); },
          onkeydown: function (e) {
            var i = TABS.findIndex(function (x) { return x[0] === state.tab; });
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              selectTab(TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length][0], true);
            }
          },
        }, t[1]);
      }));
      var pinned = specialtiesFor(readList(PIN_KEY));
      if (pinned.length) {
        add(body, h("section", { class: "recent", "aria-labelledby": "pinned-h" },
          h("div", { class: "recent-head" }, h("h2", { class: "section-title", id: "pinned-h" }, "Pinned")),
          h("ul", { class: "grid recent-list pinned-list" },
            pinned.map(function (s) { return h("li", null, h("a", specialtyLink(s.id), icon("star", 14), s.name)); }))));
      }
      var list = guide.specialties.filter(function (s) { return tabFor(s.group) === state.tab; });
      var grid = h("ul", { class: "grid", id: "panel", role: "tabpanel", "aria-labelledby": "tab-" + state.tab },
        list.map(function (s) { return h("li", null, h("a", specialtyLink(s.id), s.name)); }));
      add(body, [tabs, grid, installCard()]);
    }
    function selectTab(t, focus) {
      state.tab = t;
      history.replaceState(null, "", "/#/g/" + t);
      draw();
      if (focus) { var b = document.getElementById("tab-" + t); if (b) b.focus(); }
    }
    input.addEventListener("input", function () { state.query = input.value; draw(); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && input.value) { e.preventDefault(); setQuery(""); }
    });

    var searchBox = h("label", { class: "search" }, icon("search", 18), input, clear);
    main = h("main", { class: "wrap", id: "main" },
      h("div", { class: "met", role: "note" }, icon("warn", 22),
        h("span", null, h("strong", null, "Unwell patient? MET call 2222."),
          h("span", { class: "met-more" }, h("br"), "A referral never replaces resuscitation."))),
      h("nav", { class: "tiles", "aria-label": "Shortcuts" },
        h("a", Object.assign({ class: "tile" }, hashLink("/#/refer")), h("strong", null, icon("book", 15), "How to refer"), h("span", null, "ISBAR + close the loop")),
        h("a", { class: "tile", href: CFG.DIRECTORY_URL || "https://lvhjmo.org/", target: "_blank", rel: "noopener" },
          h("strong", null, icon("phone", 14), "Phone numbers", icon("external", 13)), h("span", null, "Opens lvhjmo.org"))),
      staleWarning(),
      body,
      freshness(),
      footer(""));
    render([
      header({ title: "LVH Consult Guide", sub: "Who to call, and what to have ready", extra: searchBox }),
      main,
    ]);
    draw();
  }

  function specialtyScreen(id) {
    var s = guide.specialties.find(function (x) { return x.id === id; });
    if (!s) return notFound();
    var c = s.contacts;
    var ticks = 0;

    function contactBlock(entry, title, cls) {
      if (!entry || !entry.lines.length) return null;
      var hours = null;
      if (entry.label && entry.label.toLowerCase().indexOf(title.toLowerCase()) === 0) {
        hours = entry.label.slice(title.length).trim().replace(/^\((.*)\)$/, "$1");
      }
      return h("details", { class: "block " + (cls || ""), open: true },
        h("summary", { class: "card-head" },
          h("h2", null, title),
          h("span", { class: "block-meta" }, hours ? h("span", { class: "hours" }, hours) : null, icon("chevron", 18))),
        h("div", { class: "clines" }, entry.lines.map(contactLine)));
    }

    function pathwayBlock(entry) {
      if (!entry || !entry.lines.length) return null;
      if (entry.lines.length === 1 && /^nil\.?$/i.test(entry.lines[0].trim())) {
        return h("div", { class: "block pathway pathway-nil" },
          h("div", { class: "card-head" }, h("h2", null, "eMR / pathway"), h("span", { class: "nil-val" }, entry.lines[0])));
      }
      return contactBlock(entry, "eMR / pathway", "pathway");
    }

    var inBlock = contactBlock(c.inHours, "In hours");
    var afterBlock = contactBlock(c.afterHours, "After hours");
    var blocks = [inBlock, afterBlock]
      .concat((c.extra || []).map(function (e) { return contactBlock(e, e.label || "Other"); }));
    blocks.push(pathwayBlock(c.pathway));

    var allContactLines = [];
    ["inHours", "afterHours", "pathway"].forEach(function (k) { if (c[k]) allContactLines = allContactLines.concat(c[k].lines); });
    (c.extra || []).forEach(function (e) { allContactLines = allContactLines.concat(e.lines); });
    var hasDeskOnly = allContactLines.some(function (l) { return DESK_ONLY_RE.test(l); });
    if (hasDeskOnly) {
      blocks.push(h("p", { class: "contacts-hint" },
        "Pagers (4xxxx/5xxxx), speed dials (SD) and 2222 need a hospital phone — or tap Switch."));
    }

    var contactsCard = h("section", { class: "card contacts", "aria-label": "Who to call" }, blocks);
    // Mark which block applies right now (Sydney time); after hours and on weekends,
    // the after-hours block moves to the top. Nothing is hidden.
    var win = hoursWindow(c.inHours && c.inHours.label);
    var lastAfter = null;
    function markNow() {
      [inBlock, afterBlock].forEach(function (b) {
        if (!b) return;
        b.classList.remove("is-now");
        var old = b.querySelector(".now"); if (old) old.remove();
      });
      if (!win || !inBlock || !afterBlock) return;
      var after = isAfterHours(win, sydneyNow());
      var cur = after ? afterBlock : inBlock;
      var other = after ? inBlock : afterBlock;
      contactsCard.insertBefore(cur, contactsCard.firstChild);
      cur.classList.add("is-now");
      cur.querySelector(".card-head h2").appendChild(h("span", { class: "now" }, "Now"));
      // Open the active block and collapse the inactive one on first load or when the window flips.
      if (lastAfter !== after) {
        cur.open = true;
        other.open = false;
        lastAfter = after;
      }
    }
    markNow();

    var shareLabel = h("span", null, "Share");
    var shareBtn = h("button", { type: "button", class: "pin", "aria-label": "Share " + s.name + " link",
      onclick: function () {
        var shareUrl = location.origin + "/" + s.id;
        if (navigator.share) {
          navigator.share({ title: s.name + " consult · LVH Consult Guide", url: shareUrl }).catch(function () {});
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareUrl).then(function () {
            shareLabel.textContent = "Link copied";
            setTimeout(function () { shareLabel.textContent = "Share"; }, 2000);
          }).catch(function () {});
        }
      } }, icon("share", 15), shareLabel);
    var pinBtn = h("button", { type: "button", class: "pin", "aria-pressed": isPinned(s.id) ? "true" : "false",
      onclick: function () {
        var on = togglePin(s.id);
        pinBtn.setAttribute("aria-pressed", on ? "true" : "false");
        pinBtn.lastChild.textContent = on ? "Pinned to home" : "Pin to home";
      } }, icon("star", 16), h("span", null, isPinned(s.id) ? "Pinned to home" : "Pin to home"));
    var callCard = null;
    var callBtn = h("button", { type: "button", class: "pin", onclick: function () {
      if (!callCard) return;
      callCard.open = true;
      callCard.scrollIntoView({ behavior: "smooth", block: "start" });
      var q = document.getElementById("call-q");
      if (q) setTimeout(function () { q.focus({ preventScroll: true }); }, 350);
    } }, icon("phone", 15), h("span", null, "Prepare call"));
    var parts = [h("div", { class: "pin-row" }, callBtn, shareBtn, pinBtn), changeNote(s.id), contactsCard];
    if (s.notes && s.notes.length) parts.push(h("div", { class: "pad" }, notes(s.notes)));

    if (isStandard(s)) {
      var urgent = byKind(s, "urgent");
      parts.push(h("section", { class: "card urgent", "aria-labelledby": "urgent-h" },
        h("h2", { id: "urgent-h" }, icon("warn", 18), "Escalate immediately (MET 2222 if unstable)"),
        urgent.map(function (u) { return [bullets(u.items), notes(u.notes)]; })));

      var define = byKind(s, "define");
      parts.push(h("section", { class: "card define", "aria-labelledby": "def-h" },
        h("h2", { id: "def-h" }, "Your question in one sentence"),
        define.map(function (d) { return [d.items.map(function (t) { return h("p", null, richText(t)); }), notes(d.notes)]; })));

      var checkSecs = byKind(s, "results").concat(byKind(s, "exam"));
      var total = checkSecs.reduce(function (n, x) { return n + x.items.length; }, 0);
      var counter = h("span", { class: "count", "aria-live": "polite" }, "0 of " + total + " ticked");
      var boxes = [];
      function updateCount() {
        counter.textContent = ticks === total && total ? "All " + total + " ready" : ticks + " of " + total + " ticked";
        counter.classList.toggle("done", ticks === total && total > 0);
        reset.hidden = ticks === 0;
      }
      var reset = h("button", { type: "button", class: "reset", hidden: true, onclick: function (e) {
        e.preventDefault(); e.stopPropagation();
        boxes.forEach(function (b) { b.checked = false; });
        ticks = 0; updateCount();
        if (callCard) callCard._refresh();
      } }, "Reset");
      var n = 0;
      parts.push(h("details", { class: "card checklist", "aria-labelledby": "chk-h" },
        h("summary", null, h("h2", { id: "chk-h" }, "Have ready before you call"),
          h("span", { class: "count-wrap" }, reset, counter, icon("chevron", 18))),
        h("div", null, checkSecs.map(function (sec) {
          return [h("p", { class: "subhead" }, sec.title),
            h("div", { class: "check" }, sec.items.map(function (t) {
              var idc = "c" + (n++);
              var box = h("input", { type: "checkbox", id: idc, onchange: function (e) {
                ticks += e.target.checked ? 1 : -1;
                updateCount();
                if (callCard) callCard._refresh();
              } });
              box._item = t;
              boxes.push(box);
              return h("label", { for: idc }, box, h("span", null, richText(t)));
            })),
            notes(sec.notes)];
        }))));

      var history_ = byKind(s, "history");
      var extras = s.sections.filter(function (x) { return x.kind === "other"; });
      history_.concat(extras).forEach(function (sec, i) {
        parts.push(h("details", { class: "card" },
          h("summary", null, h("span", null, sec.kind === "history" ? "Key history and context" : sec.title), icon("chevron", 18)),
          h("div", null, bullets(sec.items), notes(sec.notes))));
      });
    } else {
      // Differently shaped entries (e.g. Drug Approvals): show every section as written.
      s.sections.forEach(function (sec) {
        parts.push(h("section", { class: "card" }, h("h2", null, sec.title), bullets(sec.items), notes(sec.notes)));
      });
    }

    callCard = callBuilder(s, function () {
      return (typeof boxes === "undefined" ? [] : boxes).filter(function (b) { return b.checked; }).map(function (b) { return b._item; });
    });
    parts.push(callCard);

    render([
      header({ back: "/#/g/" + tabFor(s.group), label: GROUP_LABEL[s.group] || "", title: s.name, big: true }),
      h("main", { class: "wrap", id: "main" }, parts, footer(s.name)),
    ], true);
    nowUpdater = markNow;   // after render(), which clears it
    document.title = s.name + " consult: who to call · LVH Consult Guide";
  }

  /* "Prepare your call": type or dictate the story, sort it into ISBAR on the phone
   * (site/isbar.js, keyword rules, no AI or network), edit, then read or copy the script. */
  var callResize = null, callHidden = null;
  var URGENCY = ["Now", "Within the hour", "Today", "Non-urgent"];
  function callBuilder(s, ticked) {
    var saved = readCalls()[s.id] || {};
    ticked = ticked || function () { return []; };
    var BOXES = [
      ["i", "Identify", "You (name, role, team) and where the patient is (ward, bed)."],
      ["s", "Situation", "Why you are calling, in one sentence."],
      ["b", "Background", "Relevant history, medicines, what has been done so far."],
      ["a", "Assessment", "Obs, examination, results, and what you think is going on."],
      ["r", "Recommendation", "What you are asking them to do, and how soon."],
    ];
    var fields = {}, areas = [];
    // Boxes grow to fit their text (set through the DOM, which the CSP allows).
    function fit(ta) {
      if (!ta.isConnected) return;
      ta.style.height = "auto";
      ta.style.height = (ta.scrollHeight + 2) + "px";
    }
    function fitAll() { areas.forEach(fit); }
    var hintItems = byKind(s, "history").concat(byKind(s, "exam"), byKind(s, "results"))
      .reduce(function (all, sec) { return all.concat(sec.items); }, []);

    function area(key, label, hint, rows, placeholder) {
      var idc = "call-" + key;
      var ta = h("textarea", { id: idc, rows: String(rows), class: "call-input", placeholder: placeholder || null,
        "aria-describedby": hint ? idc + "-hint" : null, autocapitalize: "sentences", spellcheck: "true",
        oninput: changed });
      ta.value = saved[key] || "";
      fields[key] = ta;
      areas.push(ta);
      return h("div", { class: "call-field" },
        h("label", { for: idc, class: "call-label" }, label),
        hint ? h("p", { class: "small", id: idc + "-hint" }, hint) : null,
        ta);
    }

    // "Your question" first; a button copies the guide's own wording (verbatim) in to start from.
    var defineItems = byKind(s, "define").reduce(function (all, sec) { return all.concat(sec.items); }, []);
    function questionBox() {
      var box = area("q", "Your question", null, 3,
        "e.g. Review of a 72 yo man with suspected NSTEMI for advice on management.");
      if (defineItems.length) {
        add(box, h("div", { class: "call-actions" }, h("button", { type: "button", class: "call-btn", onclick: function () {
          if (fields.q.value.trim() && !window.confirm("Replace your question with the guide's wording?")) return;
          fields.q.value = defineItems.join(" ");
          changed();
          fields.q.focus();
        } }, "Start from the guide's wording")));
      }
      return box;
    }

    // How soon: a small choice that leads the Recommendation line of the script.
    fields.u = { value: URGENCY.indexOf(saved.u) !== -1 ? saved.u : "" };
    var chips = URGENCY.map(function (u) {
      return h("button", { type: "button", class: "call-chip", "aria-pressed": "false", onclick: function () {
        setUrgency(fields.u.value === u ? "" : u);
        changed();
      } }, u);
    });
    function setUrgency(u) {
      fields.u.value = u;
      chips.forEach(function (c) { c.setAttribute("aria-pressed", c.textContent === u ? "true" : "false"); });
    }
    setUrgency(fields.u.value);
    var urgencyRow = h("div", { class: "call-field" },
      h("p", { class: "call-label", id: "call-u-h" }, "How soon?"),
      h("div", { class: "call-chips", role: "group", "aria-labelledby": "call-u-h" }, chips));

    var script = h("div", { class: "call-script", "aria-live": "polite" });
    var gaps = h("div", { class: "call-gaps" });
    var copyLabel = h("span", null, "Copy script");
    var savedNote = h("p", { class: "small call-saved" });
    var timer = null;

    function values() {
      var v = {};
      CALL_FIELDS.forEach(function (k) { v[k] = fields[k].value; });
      return v;
    }
    // The question leads the script; then ISBAR.
    var PARTS = [["q", "My question"]].concat(BOXES);
    function scriptLines() {
      return PARTS.map(function (b) {
        var t = fields[b[0]].value.trim(), label = b[1];
        if (b[0] === "r" && fields.u.value) {
          if (t) label += " (" + fields.u.value.toLowerCase() + ")";
          else t = fields.u.value;
        }
        return t ? [label, t] : null;
      }).filter(Boolean);
    }
    function scriptText() {
      return scriptLines().map(function (l) { return l[0] + ": " + l[1]; }).join("\n\n");
    }
    function refresh() {
      var text = scriptText();
      script.textContent = "";
      if (text) {
        scriptLines().forEach(function (l) { add(script, h("p", null, h("strong", null, l[0] + ": "), l[1])); });
      } else {
        add(script, h("p", { class: "small" }, "Your script appears here as you fill the boxes."));
      }
      copyBtn.hidden = !text;
      readBtn.hidden = !text;
      var all = CALL_FIELDS.map(function (k) { return fields[k].value; }).join(" \n ");
      // Items ticked in "Have ready before you call" count as covered.
      var done = ticked();
      var miss = all.trim() ? ISBAR.missing(hintItems, all).filter(function (t) { return done.indexOf(t) === -1; }) : [];
      var wasOpen = gaps.querySelector("details[open]") !== null;
      gaps.textContent = "";
      // Once something is written, name the ISBAR boxes still empty (a forgotten ask is the usual one).
      var EMPTY_HINT = { i: "Introduction (who you are)", s: "Situation (what is happening now)", b: "Background (relevant history)",
        a: "Assessment (findings and what you think)", r: "Recommendation (what you want from them)" };
      var emptyBoxes = ["i", "s", "b", "a", "r"].filter(function (k) { return !fields[k].value.trim(); });
      if (emptyBoxes.length === 5) emptyBoxes = [];   // nothing sorted yet
      if (emptyBoxes.length) {
        add(gaps, h("p", { class: "small call-empty" }, h("strong", null, "Still empty: "),
          emptyBoxes.map(function (k) { return EMPTY_HINT[k]; }).join(", ") + "."));
      }
      if (miss.length) {
        add(gaps, h("details", { class: "call-missing", open: wasOpen || null },
          h("summary", null, s.name + " also asks for (" + miss.length + " not mentioned or ticked yet)"),
          h("p", { class: "small" }, "Checked by keyword, so it can miss other wording. Ticking an item in “Have ready before you call” also clears it here."),
          bullets(miss)));
      }
      var any = CALL_FIELDS.some(function (k) { return fields[k].value.trim(); });
      clearBtn.hidden = !any;
      savedNote.textContent = any ? "Saved on this phone. Deleted automatically 12 hours after your last edit." : "";
    }
    function changed(e) {
      if (e && e.target) fit(e.target); else fitAll();
      clearTimeout(timer);
      timer = setTimeout(function () { saveCall(s.id, values()); }, 400);
      refresh();
    }

    var sortBtn = h("button", { type: "button", class: "call-btn primary", onclick: function () {
      var story = fields.story.value.trim();
      if (!story) { fields.story.focus(); return; }
      var hasText = BOXES.some(function (b) { return fields[b[0]].value.trim(); });
      if (hasText && !window.confirm("Replace what is in the ISBAR boxes with the sorted story?")) return;
      var sorted = ISBAR.sort(fixSpelling(ISBAR.clean(story)), { polish: true });
      BOXES.forEach(function (b) { fields[b[0]].value = sorted[b[0]]; });
      changed();
      fields.i.focus();
    } }, "Sort into ISBAR");

    // "Tidy with AI": optional, opt-in each time. The phone strips identifiers (ISBAR.scrub), shows the
    // exact text, and only on "Send" posts it to this site's /api/tidy, which asks Google Gemini (free
    // tier) and returns the ISBAR boxes. Hidden unless the site has a key set (GET /api/tidy) and online.
    var aiBtn = h("button", { type: "button", class: "call-btn", hidden: true }, "Tidy with AI");
    var aiPreview = h("p", { class: "ai-preview" });
    var aiMsg = h("p", { class: "small", "aria-live": "polite" });
    var aiSend = h("button", { type: "button", class: "call-btn primary" }, "Send");
    var aiCancel = h("button", { type: "button", class: "call-btn" }, "Cancel");
    var aiPanel = h("div", { class: "ai-panel small", hidden: true },
      h("p", null, h("strong", null, "This exact text will be sent to Google Gemini: "),
        "Google's free service may use it to improve its products, and people at Google may read it. ",
        "Don't include names, MRNs, dates of birth or anything else that identifies the patient."),
      aiPreview,
      h("div", { class: "call-actions" }, aiSend, aiCancel),
      aiMsg);
    var aiText = "";
    function aiClose() { aiPanel.hidden = true; aiMsg.textContent = ""; aiSend.disabled = false; }
    aiCancel.onclick = aiClose;
    aiBtn.onclick = function () {
      var story = fields.story.value.trim();
      if (!story) { fields.story.focus(); return; }
      var sc = ISBAR.scrub(fixSpelling(ISBAR.clean(story)));
      aiText = sc.text;
      aiPreview.textContent = aiText;
      aiMsg.textContent = sc.removed.length ? "Removed before sending: " + sc.removed.join(", ") + "." : "";
      aiPanel.hidden = false;
      aiSend.disabled = false;
      aiSend.focus();
    };
    aiSend.onclick = function () {
      var hasText = BOXES.some(function (b) { return fields[b[0]].value.trim(); });
      if (hasText && !window.confirm("Replace what is in the ISBAR boxes with the AI's version?")) return;
      aiSend.disabled = true;
      aiMsg.textContent = "Asking the AI…";
      var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 30000);
      fetch("/api/tidy", { method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl ? ctl.signal : undefined,
        body: JSON.stringify({ story: aiText, specialty: s.name }) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (x) {
          clearTimeout(timer);
          if (!x.ok) throw new Error((x.j && x.j.error) || "The AI didn't answer.");
          BOXES.forEach(function (b) { fields[b[0]].value = x.j[b[0]] || ""; });
          changed();
          aiPanel.hidden = true;
          var extra = ISBAR.newNumbers(aiText, x.j);
          var fixedList = (x.j.fixed || []).map(function (f) { return f[0] + " → " + f[1]; });
          var learnt = rememberFixes(x.j.fixed);
          // Share the word pairs (only) so every phone can learn them; the site ignores this unless set up.
          if (learnt.length) fetch("/api/learn", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pairs: learnt }) }).catch(function () {});
          live.textContent = "Tidied by AI. Check every box before you call: AI can make mistakes."
            + (fixedList.length ? " Words it changed: " + fixedList.join(", ") + "." : "")
            + (learnt.length ? " Learnt " + learnt.length + " of these for next time, so Sort into ISBAR fixes them offline too." : "")
            + (extra.length ? " Numbers that weren't in your story: " + extra.join(", ") + ". Check or delete them." : "");
          fields.i.focus();
        })
        .catch(function (e) {
          clearTimeout(timer);
          aiSend.disabled = false;
          aiMsg.textContent = (e && e.name === "AbortError" ? "The AI took too long." : (e && e.message) || "The AI didn't answer.")
            + " You can use Sort into ISBAR instead.";
        });
    };
    if (window.fetch && navigator.onLine !== false) {
      fetch("/api/tidy", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j && j.ready) aiBtn.hidden = false; }).catch(function () {});
    }
    // Dictate: the browser's speech recognition (Safari / Chrome). The phone's speech service
    // (Apple or Google) may process the audio, as the keyboard mic does; the app itself sends nothing.
    // Each phrase is cleaned up (ISBAR.clean) and added to the story. Hidden where unsupported.
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var live = h("p", { class: "call-live small", "aria-live": "polite" });
    // Spelling: dictation mishears medical words ("a picks a ban"). ISBAR.spell fixes them on the phone
    // and we list what changed, so nothing is changed silently.
    var spellNote = h("p", { class: "call-fixed small", hidden: true });
    var spellFixes = {};
    function fixSpelling(text) {
      if (!ISBAR.spell) return text;
      var r = ISBAR.spell(text);
      r.fixes.forEach(function (f) { spellFixes[f[0]] = f[1]; });
      var list = Object.keys(spellFixes).map(function (k) { return k + " → " + spellFixes[k]; });
      spellNote.hidden = !list.length;
      spellNote.textContent = list.length ? "Spelling fixed: " + list.join(", ") + ". Check and edit if wrong." : "";
      return r.text;
    }
    var micLabel = h("span", null, "Dictate");
    // One listening session per tap. Every handler checks it still belongs to the current
    // session, so a late "end" from an old session can never break a new one. Nothing restarts
    // by itself (phones refuse to start the mic without a tap).
    var current = null;
    var LISTENING = "Listening… tap Stop when you're done.";
    function setMic(state, msg) {
      micBtn.classList.toggle("listening", state === "listening");
      micBtn.setAttribute("aria-pressed", state === "listening" ? "true" : "false");
      micBtn.disabled = state === "finishing";
      micLabel.textContent = state === "listening" ? "Stop" : state === "finishing" ? "Finishing…" : "Dictate";
      fields.story.readOnly = state !== "idle";   // typing mid-dictation would be overwritten
      live.textContent = msg != null ? msg : state === "listening" ? LISTENING : "";
    }
    // The final text of a session. Some Android versions repeat earlier words in later results,
    // so a result that just extends (or repeats) the one before replaces it instead of adding to it.
    function finalsOf(results) {
      var out = [];
      for (var i = 0; i < results.length; i++) {
        if (!results[i].isFinal) continue;
        var t = String(results[i][0].transcript || "").trim();
        if (!t) continue;
        var prev = out.length ? out[out.length - 1].toLowerCase() : null, low = t.toLowerCase();
        if (prev !== null && low.indexOf(prev) === 0) out[out.length - 1] = t;
        else if (prev !== null && prev.indexOf(low) === 0) continue;
        else out.push(t);
      }
      return out.join(" ");
    }
    function joinStory(base, spoken) {
      var t = fixSpelling(ISBAR.clean(spoken)).trim();
      if (!t) return base;
      t = t.charAt(0).toUpperCase() + t.slice(1);
      var cur = base.replace(/\s+$/, "");
      return cur ? cur + (/[.!?,:;\n]$/.test(cur) ? " " : ". ") + t : t;
    }
    function joinText(a, b) { a = (a || "").trim(); b = (b || "").trim(); return a && b ? a + " " + b : a || b; }
    function showSpoken(session) {
      var spoken = joinText(session.done, joinText(session.finals, session.interim));
      if (!spoken) return;
      session.heard = true;
      fields.story.value = joinStory(session.base, spoken);
      changed({ target: fields.story });
    }
    function endMessage(session) {
      if (session.deaf) {
        return "iPhone dictation needs about a minute to reset after it was last used (an iPhone bug Apple is fixing). "
          + "Try Dictate again in about " + session.wait + " seconds, or close the app fully and reopen it.";
      }
      var err = {
        "not-allowed": "Microphone access is off for this site. Allow it in your phone's settings, or use the mic on your keyboard.",
        "service-not-allowed": "Dictation isn't available here (it often isn't in home-screen apps on iPhone). Use the mic on your keyboard.",
        "network": "Dictation needs a connection on this phone. Use the mic on your keyboard instead.",
        "audio-capture": "The microphone is busy or missing. Try again, or use the mic on your keyboard.",
        "start": "Dictation couldn't start. Tap Dictate again, or use the mic on your keyboard.",
      }[session.error];
      if (err) return err;
      if (session.heard) return APPLE && keep ? "Added to the story. Tap Dictate within 90 seconds to add more." : "Added to the story. Tap Dictate to add more.";
      return "Didn't catch anything. Tap Dictate and try again, or use the mic on your keyboard.";
    }
    function finish(session) {
      if (current !== session) return;
      clearTimeout(session.timer);
      if (session.run) clearTimeout(session.run.deafTimer);
      current = null;
      setMic("idle", endMessage(session));
      kbBtn.hidden = !(session.deaf || session.error || !session.heard);
    }
    // iPhone (iOS 27, WebKit bug 326069, Apple's fix not shipped yet): the first dictation after the
    // app opens works, but once a session ends, later ones in the tab get silent audio until about a
    // minute or two has passed with no dictation. So on Apple devices one session is kept open:
    // Stop only pauses it (words heard while paused are ignored), and Dictate within 90 seconds resumes
    // the same session. After 90 seconds paused, or on leaving the page, the microphone is released.
    // If a new session is deaf anyway, we say how long to wait.
    var APPLE = /Apple/.test(navigator.vendor || "");
    var DEAF_MS = 7000, PAUSE_KEEP_MS = 90000, RESET_MS = 75000;
    var keep = null;   // Apple only: { rec, from, len, paused, release }
    function waitLeft() {
      var since = Date.now() - (window.__lvhMicReleased || 0);
      return since < RESET_MS ? Math.ceil((RESET_MS - since) / 1000) : 0;
    }
    function releaseKeep() {
      if (!keep) return;
      var k = keep;
      keep = null;
      clearTimeout(k.release);
      try { k.rec.abort(); } catch (err) { /* gone */ }
      window.__lvhMicReleased = Date.now();
    }
    function fakeResult(t, isFinal) { var r = [{ transcript: t }]; r.isFinal = isFinal; return r; }
    function afterPrefix(t, skip) {
      var n = 0;
      while (n < t.length && n < skip.length && t.charAt(n).toLowerCase() === skip.charAt(n).toLowerCase()) n++;
      return n >= skip.length - 3 ? t.slice(n) : t.slice(Math.min(t.length, skip.length));
    }
    function startRun(session) {
      var rec;
      try { rec = new SR(); } catch (err) { session.error = "start"; finish(session); return; }
      var run = { rec: rec, sound: false, ended: false, deafTimer: null, from: 0, len: 0, paused: false, release: null };
      session.run = run;
      if (APPLE) keep = run;
      rec.lang = "en-AU";
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      function active() { return current && current.run === run && !run.paused; }
      function heardSound() { run.sound = true; clearTimeout(run.deafTimer); }
      rec.onsoundstart = rec.onspeechstart = function () { if (active()) heardSound(); };
      rec.onresult = function (e) {
        run.len = e.results.length;
        run.results = e.results;
        if (!active()) return;
        heardSound();
        var sess = current, list = [];
        for (var i = run.from; i < e.results.length; i++) {
          var r = e.results[i], t = String(r[0].transcript || "");
          // On resume, an unfinished result may carry on: drop the part that was there before.
          if (i === run.from && run.skip) t = afterPrefix(t, run.skip);
          list.push(fakeResult(t, r.isFinal));
        }
        sess.finals = finalsOf(list);
        var interim = "";
        list.forEach(function (r) { if (!r.isFinal) interim += r[0].transcript; });
        sess.interim = interim.trim();
        // Words show in the story as they are heard (iPhone often only marks them final at the end).
        showSpoken(sess);
        live.textContent = LISTENING;
      };
      rec.onerror = function (e) {
        if (current && current.run === run && e.error !== "aborted" && e.error !== "no-speech") current.error = e.error;
      };
      rec.onend = function () {
        run.ended = true;
        clearTimeout(run.deafTimer);
        clearTimeout(run.release);
        if (keep === run) { keep = null; window.__lvhMicReleased = Date.now(); }
        if (current && current.run === run) finish(current);
      };
      // No sound at all after starting: on iPhone that is the bug (or nobody is talking yet).
      run.deafTimer = setTimeout(function () {
        if (!current || current.run !== run || run.sound) return;
        var sess = current;
        if (!sess.heard && APPLE) { sess.deaf = true; sess.wait = waitLeft() || 60; }
        if (keep === run) releaseKeep(); else { try { rec.abort(); } catch (err) { /* gone */ } }
        finish(sess);
      }, DEAF_MS);
      try { rec.start(); }
      catch (err) { clearTimeout(run.deafTimer); if (keep === run) keep = null; session.error = "start"; finish(session); }
    }
    function startDictation() {
      if (!SR) return;
      var session = { base: fields.story.value, done: "", finals: "", interim: "", heard: false, error: null,
        deaf: false, wait: 0, timer: null, run: null };
      current = session;
      kbBtn.hidden = true;
      setMic("listening");
      if (keep && !keep.ended) {
        // iPhone: resume the session that is already open; only words from now on count.
        clearTimeout(keep.release);
        keep.paused = false;
        keep.from = keep.len;
        keep.skip = "";
        var res = keep.results;
        if (res && keep.len && !res[keep.len - 1].isFinal) {
          keep.from = keep.len - 1;
          keep.skip = String(res[keep.len - 1][0].transcript || "");
        }
        session.run = keep;
        return;
      }
      startRun(session);
    }
    function stopDictation() {
      var session = current;
      if (!session) return;
      var run = session.run;
      if (APPLE && run && keep === run && !run.ended) {
        // Pause instead of ending: ending is what makes the next dictation deaf.
        session.done = joinText(session.done, joinText(session.finals, session.interim));
        run.paused = true;
        run.release = setTimeout(releaseKeep, PAUSE_KEEP_MS);
        finish(session);
        return;
      }
      setMic("finishing");
      if (!run || run.ended) { finish(session); return; }
      try { run.rec.stop(); } catch (err) { /* already stopped */ }
      // Some phones never report the end: stop waiting after 2 seconds (the words are already in).
      session.timer = setTimeout(function () {
        try { run.rec.abort(); } catch (err) { /* gone */ }
        finish(session);
      }, 2000);
    }
    function cancelDictation() {
      var session = current;
      if (session) {
        if (session.run && session.run !== keep) { try { session.run.rec.abort(); } catch (err) { /* gone */ } }
        finish(session);
      }
      releaseKeep();
    }
    // The keyboard's own mic keeps working when the page's dictation doesn't.
    var kbBtn = h("button", { type: "button", class: "call-btn", hidden: true, onclick: function () {
      fields.story.readOnly = false;
      fields.story.focus();
      var n = fields.story.value.length;
      try { fields.story.setSelectionRange(n, n); } catch (err) { /* fine */ }
      live.textContent = "Press the microphone on your keyboard to dictate.";
    } }, icon("mic", 16), "Use keyboard mic");
    var micBtn = SR ? h("button", { type: "button", class: "call-btn mic", "aria-pressed": "false", onclick: function () {
      if (current) stopDictation(); else startDictation();
    } }, icon("mic", 16), micLabel) : null;
    if (SR) {
      window.addEventListener("hashchange", cancelDictation, { once: true });
      // Leaving the app kills the mic on phones, often without telling the page.
      if (callHidden) document.removeEventListener("visibilitychange", callHidden);
      callHidden = function () { if (document.hidden) cancelDictation(); };
      document.addEventListener("visibilitychange", callHidden);
    }

    var copyBtn = h("button", { type: "button", class: "call-btn", onclick: function () {
      var text = scriptText();
      if (!text || !navigator.clipboard) return;
      navigator.clipboard.writeText(text).then(function () {
        copyLabel.textContent = "Copied";
        setTimeout(function () { copyLabel.textContent = "Copy script"; }, 2000);
      }).catch(function () {});
    } }, copyLabel);
    var readBtn = h("button", { type: "button", class: "call-btn", onclick: function () { openReader(); } }, "Read aloud view");
    // Full-screen script in large text to hold during the call; keeps the screen awake where the phone allows.
    function openReader() {
      var lines = scriptLines();
      if (!lines.length) return;
      var lock = null;
      if (navigator.wakeLock && navigator.wakeLock.request) {
        navigator.wakeLock.request("screen").then(function (l) { lock = l; }).catch(function () {});
      }
      var closeBtn = h("button", { type: "button", class: "call-btn primary", onclick: close }, "Close");
      var bigger = h("button", { type: "button", class: "call-btn", "aria-label": "Larger text", onclick: function () {
        panel.classList.toggle("reader-xl");
        bigger.textContent = panel.classList.contains("reader-xl") ? "A−" : "A+";
      } }, "A+");
      var panel = h("div", { class: "reader", role: "dialog", "aria-modal": "true", "aria-labelledby": "reader-h",
        onkeydown: function (e) { if (e.key === "Escape") close(); } },
        h("div", { class: "reader-bar" }, h("h2", { id: "reader-h" }, s.name + " call"), h("span", { class: "reader-btns" }, bigger, closeBtn)),
        h("div", { class: "reader-body" }, lines.map(function (l) {
          return h("p", null, h("strong", null, l[0]), h("br"), l[1]);
        })));
      function close() {
        if (lock) lock.release().catch(function () {});
        panel.remove();
        window.removeEventListener("hashchange", close);
        readBtn.focus();
      }
      window.addEventListener("hashchange", close, { once: true });
      document.getElementById("app").appendChild(panel);
      closeBtn.focus();
    }
    var clearBtn = h("button", { type: "button", class: "call-btn danger", onclick: function () {
      if (!window.confirm("Delete this story and script from this phone?")) return;
      cancelDictation();
      CALL_FIELDS.forEach(function (k) { fields[k].value = ""; });
      spellFixes = {}; spellNote.hidden = true; spellNote.textContent = "";
      aiClose(); live.textContent = "";
      setUrgency("");
      clearTimeout(timer);
      saveCall(s.id, values());
      refresh();
    } }, "Clear all");

    var card = h("details", { class: "card call", open: CALL_FIELDS.some(function (k) { return (saved[k] || "").trim(); }) || null },
      h("summary", null, h("h2", { id: "call-h" }, "Prepare your call (ISBAR)"), icon("chevron", 18)),
      h("div", null,
        h("p", { class: "note mt4" }, "Start with your question, then type or dictate the story in any order and sort it into ISBAR."),
        questionBox(),
        area("story", "The story", null, 6, "e.g. 72 yo man, bed 12, new chest pain since 3am. Background IHD… On exam HR 112… Could you review?"),
        h("div", { class: "call-actions" }, micBtn, kbBtn, sortBtn, aiBtn),
        aiPanel,
        live,
        spellNote,
        BOXES.map(function (b) { return area(b[0], b[0].toUpperCase() + " · " + b[1], b[2], 2); }),
        urgencyRow,
        gaps,
        h("p", { class: "subhead" }, "Your script"),
        script,
        h("div", { class: "call-actions" }, readBtn, copyBtn, clearBtn),
        savedNote));
    card.addEventListener("toggle", function () { if (card.open) fitAll(); });
    if (callResize) window.removeEventListener("resize", callResize);
    callResize = fitAll;
    window.addEventListener("resize", callResize);
    card._refresh = refresh;
    refresh();
    requestAnimationFrame(fitAll);
    return card;
  }

  function referScreen() {
    var r = guide.howToRefer;
    var parts = [];
    r.sections.forEach(function (sec) {
      var low = sec.title.toLowerCase();
      if (sec.kind === "isbar") {
        parts.push(h("h2", { class: "section-title" }, sec.title));
        parts.push(h("ol", { class: "isbar" }, r.isbar.map(function (row) {
          return h("li", null, h("span", { class: "letter", "aria-hidden": "true" }, row.letter),
            h("div", { class: "txt" }, h("strong", null, row.label + ". "),
              row.lines.map(function (l, i) { return i === 0 ? l : [h("br"), l]; })));
        })));
        if (sec.items.length) parts.push(h("section", { class: "card" }, bullets(sec.items)));
      } else if (low.indexOf("close the loop") === 0) {
        parts.push(h("section", { class: "card", "aria-labelledby": "ctl" },
          h("h2", { id: "ctl" }, sec.title),
          h("div", { class: "check" }, sec.items.map(function (t, i) {
            return h("label", { for: "l" + i }, h("input", { type: "checkbox", id: "l" + i }), h("span", null, t));
          }))));
      } else if (low.indexOf("urgent") === 0) {
        parts.push(h("section", { class: "card urgent" }, h("h2", null, icon("warn", 18), sec.title), bullets(sec.items)));
      } else {
        parts.push(h("section", { class: "card" }, h("h2", null, sec.title), bullets(sec.items)));
      }
    });
    render([
      header({ back: "/#/", title: "How to refer", sub: "ISBAR, closing the loop, and urgent versus routine" }),
      h("main", { class: "wrap", id: "main" }, parts, footer("How to refer")),
    ], true);
    document.title = "How to refer · LVH Consult Guide";
  }

  function aboutScreen() {
    render([
      header({ back: "/#/", backText: "Home", title: "About this guide" }),
      h("main", { class: "wrap", id: "main" },
        h("section", { class: "card prose" },
          h("h2", null, "What this is"),
          h("p", { class: "mt8" }, "A phone-friendly version of the JMO Specialty Consult & Referral Guide for Liverpool Hospital: who to call for each specialty, the eMR pathway, what to have ready, and when to escalate. For general phone numbers, use ",
            h("a", { href: CFG.DIRECTORY_URL || "https://lvhjmo.org/", target: "_blank", rel: "noopener" }, "lvhjmo.org"), "."),
          h("p", null, DISCLAIMER),
          CFG.SOURCE_URL ? h("p", null, "If something here looks incomplete, ", sourceLink("open the full original guide"), ".") : null,
          CFG.MAINTAINER ? h("p", null, "Maintained by " + CFG.MAINTAINER + ".",
            CFG.CONTACT ? [" Contact: ", /@/.test(CFG.CONTACT)
              ? h("a", { href: "mailto:" + CFG.CONTACT }, CFG.CONTACT) : CFG.CONTACT, "."] : null) : null),
        h("section", { class: "card prose" },
          h("h2", null, "How it updates"),
          h("p", { class: "mt8" }, "The guide’s author edits the original document. Each Monday morning this site copies the latest version, checks nothing is missing, and only then publishes it. Wording is reproduced from the guide, not rewritten."),
          h("p", null, "Last copied from the guide on " + fmtDate(guide.synced_at) + "."),
          h("p", null, "If you’ve added it to your home screen, it updates itself: new content and fixes appear the next time you open it. There’s no need to remove and re-add it."),
          h("p", null, "Numbers with a phone icon can be tapped to call: 04 hospital mobiles, and extensions starting with 8 (they dial (02) 873 + the extension). Pagers and speed dials can’t be dialled from a mobile."),
          h("p", null, "Wherever the guide says “Switch”, tap it to call the hospital switchboard. Outside a specialty’s listed hours, all weekend and on NSW public holidays, its after-hours contacts move to the top and are marked “Now” (Sydney time). Local arrangements can differ, so check the hours shown."),
          h("p", null, "Checklist ticks are not saved and no data about you or your patients is collected. There are no cookies or analytics. Specialties you pin are remembered on this phone only to list them on the home page. A story you type in “Prepare your call” is kept on this phone only and deleted automatically 12 hours after your last edit, or when you tap Clear all. The app sends nothing anywhere, except when you tap “Tidy with AI” and then Send: that sends the text shown to you (with names, MRNs, dates of birth, mobile numbers and emails removed) to Google Gemini’s free service, which may use it to improve Google’s products. Words the AI corrected (for example “funeral fracture” → “humeral fracture”) are remembered on this phone so “Sort into ISBAR” fixes them offline next time, and those word pairs only (never your story) are shared so the app can learn them for everyone. If you dictate (the Dictate button or your keyboard’s mic), your phone’s speech service may process the audio on Apple’s or Google’s servers.")),
        learntCard(),
        installSteps(),
        guide.resources && guide.resources.length ? h("section", { class: "card prose" },
          h("h2", null, "Resources"),
          h("p", { class: "small mt4" }, "As listed in the guide."),
          h("ul", { class: "plain" }, guide.resources.map(function (t) { return h("li", null, t); }))) : null,
        footer("", true)),
    ], true);
    document.title = "About · LVH Consult Guide";
  }

  // About: how many word fixes this phone has learnt, with a button to forget them.
  function learntCard() {
    var n = readList(LEARN_KEY).length;
    if (!n) return null;
    var note = h("p", { class: "small" }, "This phone has learnt " + n + " word fix" + (n === 1 ? "" : "es") + " from “Tidy with AI”.");
    var btn = h("button", { type: "button", class: "linkish", onclick: function () {
      try { localStorage.removeItem(LEARN_KEY); } catch (e) {}
      note.textContent = "Forgotten. Close and reopen the app to stop using them.";
      btn.remove();
    } }, "Forget learnt words");
    return h("section", { class: "card prose" }, h("h2", null, "Learnt words"), note, btn);
  }

  function notFound() {
    render([header({ back: "/#/", title: "Not found" }),
      h("main", { class: "wrap", id: "main" }, h("p", { class: "empty" }, "That page isn’t in the guide any more. ", h("a", hashLink("/#/"), "Go to all specialties")))], true);
    document.title = "Not found · LVH Consult Guide";
  }

  /* ---------- router ---------- */
  function route() {
    var hash = currentHash();
    var m;
    if (!guide) return;
    if ((m = hash.match(/^#\/s\/(.+)$/))) specialtyScreen(decodeURIComponent(m[1]));
    else if (hash === "#/refer") referScreen();
    else if (hash === "#/about") aboutScreen();
    else if ((m = hash.match(/^#\/g\/(medical|surgical|other)$/))) { document.title = "LVH Consult Guide"; homeScreen(m[1]); }
    else { document.title = "LVH Consult Guide"; homeScreen(); }
    if (!/^#\/(g\/)?$/.test(hash) && hash !== "#/" && hash.indexOf("#/g/") !== 0) window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);
  window.addEventListener("popstate", route);

  /* ---------- start ---------- */
  var startedAt = Date.now();
  var lastGuideCheck = 0;
  function loadGuide() {
    lastGuideCheck = Date.now();
    return fetch("/data/guide.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  // Keep pre-rendered /<id> specialty HTML visible while guide.json loads instead of flashing blank.
  if (!app.querySelector(".contacts")) {
    render(h("p", { class: "loading" }, "Loading the guide…"));
  }
  loadGuide()
    .then(function (data) { guide = data; buildIndex(); route(); })
    .catch(function () {
      if (app.querySelector(".contacts")) return;
      render(h("div", { class: "pad" }, h("p", { class: "loading" },
        "The guide couldn’t be loaded. Check your connection and try again. Once it has loaded once, it works offline.")));
    });

  /* ---------- staying up to date without reinstalling ----------
   * The home-screen app is the website, so it updates itself:
   * - New guide content: guide.json is fetched fresh on every open, and again
   *   when the app comes back to the front after 15 minutes. New content is
   *   swapped in quietly and shows on the next screen (or straight away on
   *   the home list), so nobody loses their place mid-page.
   * - New app version: the service worker is checked on open and whenever the
   *   app comes back to the front. When a new version has installed, the page
   *   reloads straight away if it was only just opened; otherwise it reloads
   *   the next time the app is brought back to the front. */
  var reloadPending = false;
  function refreshGuide() {
    if (!guide || Date.now() - lastGuideCheck < 15 * 60 * 1000) return;
    loadGuide().then(function (data) {
      if (!data || data.synced_at === guide.synced_at && data.source_modified === guide.source_modified) return;
      guide = data; buildIndex();
      var hash = currentHash();
      if ((hash === "#/" || hash.indexOf("#/g/") === 0) && !state.query.trim()) route();
    }).catch(function () {});
  }

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("/sw.js").then(function (reg) {
      if (!reg) return;
      if (hadController) reg.update().catch(function () {});   // look for a new version on every open
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState !== "visible") return;
        if (reloadPending) { location.reload(); return; }
        reg.update().catch(function () {});
        refreshGuide();
      });
      // Phones can keep an app open for days; check now and then while it's in use.
      setInterval(function () {
        if (document.visibilityState === "visible") reg.update().catch(function () {});
      }, 60 * 60 * 1000);
    }).catch(function () {});
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!hadController) { hadController = true; return; }   // first install: nothing to refresh
      if (reloadPending) return;
      if (Date.now() - startedAt < 10000) location.reload();
      else reloadPending = true;
    });
  }

})();
