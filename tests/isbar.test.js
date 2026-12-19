// Node test for the on-phone call builder (site/isbar.js). Made-up story only.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ctx = { window: {} };
for (const f of ["words.js", "medwords.js", "isbar.js"]) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../site/" + f), "utf8"), ctx);
}
const ISBAR = ctx.window.ISBAR;
const copy = (x) => JSON.parse(JSON.stringify(x));

const story = [
  "Hi, I'm Alex, the PGY2 covering 4B.",
  "I'm calling about a 72 yo man in bed 12 with new chest pain since 0300.",
  "He has a background of IHD with PCI in 2019 and T2DM.",
  "He is on apixaban for AF.",
  "On exam HR 112, BP 96/60, sats 94% on RA.",
  "ECG shows new ST depression in V4-6 and trop is 85.",
  "I'm concerned this is NSTEMI.",
  "Could you please review him in the next hour?",
].join(" ");

test("sorts a story into ISBAR boxes", () => {
  const r = copy(ISBAR.sort(story));
  assert.match(r.i, /PGY2/);
  assert.match(r.s, /chest pain/);
  assert.match(r.b, /IHD/);
  assert.match(r.b, /apixaban/);
  assert.match(r.a, /HR 112/);
  assert.match(r.a, /ST depression/);
  assert.match(r.a, /NSTEMI/);
  assert.match(r.r, /review him/);
});

test("keeps every sentence, word for word", () => {
  const r = copy(ISBAR.sort(story));
  const all = ["i", "s", "b", "a", "r"].map((k) => r[k]).filter(Boolean).join(" ");
  for (const sen of ISBAR.sentences(story)) assert.ok(all.includes(sen), sen);
  assert.strictEqual(all.replace(/\s+/g, " "), story);  // punctuated story: nothing added
});

test("a sentence with no keywords follows the one before", () => {
  const r = copy(ISBAR.sort("On exam HR 120. He looks unwell to me and grey."));
  assert.match(r.a, /looks unwell/);
});

test("dictation without full stops is split and sorted", () => {
  const r = copy(ISBAR.sort("64 year old woman bed 4 widespread rash and fever started allopurinol 3 weeks ago background CKD and hypertension temp 38.6 eosinophils 2.1 ALT 240 worried about DRESS could you advise on steroids"));
  assert.match(r.s, /widespread rash/);
  assert.match(r.b, /allopurinol/);
  assert.match(r.b, /CKD/);
  assert.match(r.a, /eosinophils/);
  assert.match(r.a, /DRESS/);
  assert.match(r.r, /^Could you advise on steroids\?$/);
});

test("splitting keeps every word in order", () => {
  const story = "bed 4 rash and fever started allopurinol 3 weeks ago background CKD temp 38.6 worried about DRESS could you advise";
  assert.strictEqual(copy(ISBAR.sentences(story)).join(" "), story);
});

test("short phrases are not split", () => {
  assert.deepStrictEqual(copy(ISBAR.sentences("Bloods pending could you review")), ["Bloods pending could you review"]);
});

test("what has been stopped or given goes to Background", () => {
  const r = copy(ISBAR.sort("On exam temp 38. Allopurinol has been stopped."));
  assert.match(r.b, /stopped/);
});

test("empty story gives empty boxes", () => {
  assert.deepStrictEqual(copy(ISBAR.sort("")), { i: "", s: "", b: "", a: "", r: "" });
});

test("does not split decimals or times", () => {
  assert.deepStrictEqual(copy(ISBAR.sentences("K 3.2 and Hb 90. Lactate 4.1.")), ["K 3.2 and Hb 90.", "Lactate 4.1."]);
});

test("missing lists guide items not yet mentioned, verbatim", () => {
  const items = ["12-lead ECG and comparison", "Serial troponin when indicated", "FBC, EUC, CMP (Mg)", "CXR"];
  const m = copy(ISBAR.missing(items, "ECG done. FBC normal."));
  assert.deepStrictEqual(m, ["Serial troponin when indicated", "CXR"]);
});

test("missing matches whole words only", () => {
  assert.deepStrictEqual(copy(ISBAR.missing(["CXR"], "CXRAY pending")), ["CXR"]);
  assert.deepStrictEqual(copy(ISBAR.missing(["HbA1c and lipids if ACS"], "hba1c 7.1")), []);
});

test("short and long forms count as mentioned", () => {
  const items = ["Serial troponin when indicated", "Cardiology Letters, Previous Echocardiograms", "Blood culture"];
  assert.deepStrictEqual(copy(ISBAR.missing(items, "trop 85, echo last year, cultures sent")), []);
});

test("clean: spoken numbers become digits", () => {
  const c = (t) => ISBAR.clean(t);
  assert.strictEqual(c("temp thirty eight point six"), "Temp 38.6");
  assert.strictEqual(c("HR one hundred and four"), "HR 104");
  assert.strictEqual(c("BP one twenty over eighty"), "BP 120/80");
  assert.strictEqual(c("sats ninety four percent"), "Sats 94%");
  assert.strictEqual(c("HR one ten"), "HR 110");
  assert.strictEqual(c("potassium three point two"), "Potassium 3.2");
  assert.strictEqual(c("seventy two year old in bed four"), "72 year old in bed 4");
  assert.strictEqual(c("two litres of fluid"), "2 litres of fluid");
});

test("clean: lone small numbers in ordinary speech are left alone", () => {
  assert.strictEqual(ISBAR.clean("no one else noticed, one of the nurses"), "No one else noticed, one of the nurses");
  assert.strictEqual(ISBAR.clean("last menstrual period was"), "Last menstrual period was");
});

test("clean: spoken punctuation, spelled letters and mishears", () => {
  assert.strictEqual(ISBAR.clean("E C G shows ST depression and trope is eighty five full stop could you review question mark"),
    "ECG shows ST depression and trop is 85. Could you review?");
  assert.strictEqual(ISBAR.clean("bed four new line background of IHD comma CKD"), "Bed 4\nBackground of IHD, CKD");
});

test("clean leaves typed text alone", () => {
  const t = "72 yo man. BP 120/80, sats 94%. Could you review?";
  assert.strictEqual(ISBAR.clean(t), t);
});

const corpus = require("./isbar_corpus.js");
test("labelled sentences sort into the right box (" + corpus.length + " made-up examples)", () => {
  const wrong = corpus.filter(([t, k]) => {
    const r = copy(ISBAR.sort(t));
    return Object.keys(r).find((x) => r[x]) !== k;
  });
  assert.deepStrictEqual(wrong, []);
});

test("any mention of advice goes to Recommendation", () => {
  for (const t of ["I'm calling for advice about a 72 year old man with AF.",
    "Advice re timing of surgery please.", "Renal advised holding the ACE inhibitor."]) {
    assert.strictEqual(copy(ISBAR.sort(t)).r, t, t);
  }
});

test("a finding and a request in one sentence are split", () => {
  const cases = [
    ["I'm worried about DRESS and would like advice on steroids.", "a", "I'm worried about DRESS.", "Would like advice on steroids."],
    ["Her Hb is 72, could you review her today?", "a", "Her Hb is 72.", "Could you review her today?"],
    ["He's on apixaban, can you advise when to restart it?", "b", "He's on apixaban.", "Can you advise when to restart it?"],
    ["Hi, I'm Alex the PGY2, could you help me with a patient?", "i", "Hi, I'm Alex, the PGY2.", "Could you help me with a patient?"],
  ];
  for (const [t, k, first, ask] of cases) {
    const r = copy(ISBAR.sort(t));
    assert.strictEqual(r[k], first, t);
    assert.strictEqual(r.r, ask, t);
  }
});

test("dictated run-on: request phrases split cleanly, no stray words", () => {
  const r = copy(ISBAR.sort("64 year old woman bed 4 widespread rash and fever started allopurinol 3 weeks ago background CKD temp 38.6 worried about DRESS would like advice on steroids"));
  assert.strictEqual(r.r, "Would like advice on steroids.");
  assert.strictEqual(r.b, "Started allopurinol 3 weeks ago. Background CKD.");
  assert.match(r.a, /Worried about DRESS\.$/);
});

test("vocabulary: made-up sentences for every specialty sort into the right box", () => {
  const bySpecialty = require("./isbar_specialties.js");
  const wrong = [];
  for (const [name, list] of Object.entries(bySpecialty)) {
    for (const [text, box] of list) {
      const r = ISBAR.sort(ISBAR.clean(text));
      const got = Object.keys(r).find((k) => r[k]);
      if (got !== box) wrong.push(`${name}: expected ${box}, got ${got}: ${text}`);
    }
  }
  assert.deepStrictEqual(wrong, []);
  assert.ok(Object.keys(bySpecialty).length >= 33);
});

test("full made-up consults (ortho, rheum, O&G), typed and dictated, land in the right boxes", () => {
  const cases = [
    ["Hi, I'm Sam, the PGY2 on the surgical ward. I'm calling about an 84 year old woman in bed 12 who fell from standing onto her right hip this afternoon. Background of AF on apixaban, CKD stage 3 and osteoporosis. She lives alone and mobilises with a frame. On exam her right leg is shortened and externally rotated, neurovascularly intact distally. X-ray shows a displaced neck of femur fracture. I think she needs a hemiarthroplasty. Could you review her and accept her under ortho?",
      { i: "I'm Sam", s: "I'm calling about", b: "osteoporosis", a: "needs a hemiarthroplasty", r: "accept her" }],
    ["hi it's sam the pgy2 calling about an 84 year old lady bed 12 fell from standing onto her right hip this afternoon background AF on apixaban CKD and osteoporosis lives alone with a frame on exam right leg shortened and externally rotated neurovascularly intact x-ray shows displaced neck of femur fracture could you review her and accept under ortho",
      { i: "pgy2", s: "fell from standing", b: "apixaban", a: "externally rotated", r: "accept under ortho" }],
    ["hi it's alex the med reg calling about a 58 year old man hot swollen left knee since yesterday background gout CKD hypertension on allopurinol temp 37.9 knee has a large effusion can't weight bear CRP 180 worried about septic arthritis versus gout would you be able to aspirate the joint tonight, or should we wait for ortho",
      { i: "med reg", s: "hot swollen left knee", b: "allopurinol", a: "septic arthritis", r: "aspirate the joint tonight" }],
    ["hi it's jo the ED RMO calling about a 29 year old woman G2P1 lower abdominal pain and PV bleeding since this morning LMP 7 weeks ago previous caesarean in 2021 no allergies she is pale HR 112 BP 98/60 tender left iliac fossa with guarding ultrasound shows no IUP with free fluid concerned about a ruptured ectopic could you come and see her urgently",
      { i: "ED RMO", s: "PV bleeding", b: "no allergies", a: "free fluid", r: "come and see her" }],
  ];
  for (const [story, want] of cases) {
    const r = ISBAR.sort(ISBAR.clean(story));
    for (const k of Object.keys(want)) assert.ok(r[k].toLowerCase().includes(want[k].toLowerCase()), `${k} should include "${want[k]}": ${JSON.stringify(r)}`);
    assert.ok(!/\bor\.|\bno\./i.test(Object.values(r).join(" ")), "no stray 'or.' / 'no.'");
  }
});

test("rare consults for every specialty (in order, jumbled, missing parts) sort sensibly", () => {
  const wrong = [];
  for (const [name, kind, story, want, empty] of require("./isbar_rare.js")) {
    const r = ISBAR.sort(ISBAR.clean(story));
    for (const [k, words] of Object.entries(want)) {
      for (const w of words) if (!r[k].toLowerCase().includes(w.toLowerCase())) wrong.push(`${name} (${kind}): ${k} lacks "${w}"`);
    }
    for (const k of empty) if (r[k]) wrong.push(`${name} (${kind}): ${k} should be empty`);
  }
  assert.deepStrictEqual(wrong, []);
});

test("spelling: misheard and misspelt medical words are fixed", () => {
  const cases = [
    ["started on a picks a ban yesterday", "apixaban"], ["trope onion was 850", "troponin"], ["apixiban", "apixaban"],
    ["hemoglobin is 72", "haemoglobin"], ["bilateral edema", "oedema"], ["three days of diarrhea", "diarrhoea"],
    ["on rivoroxaban", "rivaroxaban"], ["on clozepine", "clozapine"], ["pembrolizamab", "pembrolizumab"],
    ["on enoxaparine", "enoxaparin"], ["atrial fibrilation", "fibrillation"], ["on meropenum", "meropenem"],
    ["creatinin 140", "creatinine"], ["levetiracetum", "levetiracetam"], ["started allopurinal", "allopurinol"],
    ["on tick a grellor", "ticagrelor"], ["on metro nidazole", "metronidazole"], ["noradrenalin 15", "noradrenaline"],
  ];
  for (const [heard, want] of cases) {
    const r = ISBAR.spell(heard);
    assert.ok(r.text.includes(want), `${heard} -> ${r.text}`);
    assert.ok(r.fixes.length >= 1);
  }
  assert.strictEqual(ISBAR.spell("Hemoglobin 72").text, "Haemoglobin 72");   // keeps the capital
});

test("spelling: correct text, names, places and shorthand are left alone", () => {
  const texts = [
    ...require("./isbar_corpus.js").map((x) => x[0]),
    ...Object.values(require("./isbar_specialties.js")).flat().map((x) => x[0]),
    ...require("./isbar_rare.js").map((x) => x[2]),
    "Hi it is Priya Nguyen calling from Liverpool, Campbelltown, Bankstown and Fairfield",
    "obs bloods trops sats lytes endone panadol targin keppra lasix bd tds prn mane nocte nbm idc picc hba1c ctpa nstemi rosc",
    "thrombolysis haemorrhagic hypotension perfusion sedation secretions laceration deviated stent sternal dysphagia urticarial",
    "with the stone size depression in could psych see him embolise him",
  ];
  for (const t of texts) assert.strictEqual(JSON.stringify(ISBAR.spell(t).fixes), "[]", t);
});

test("boxes read as sentences: capitals, commas, question marks, no leading 'and'", () => {
  const r = copy(ISBAR.sort(ISBAR.clean("hi it's priya the ed rmo calling about a 34 year old woman 2 weeks postpartum with new chest pain background ckd and af ecg shows st depression in v2 to v4 crp 140 potassium 2.9 hb 98 egfr 40 i think this is scad could you review her")));
  assert.strictEqual(r.i, "Hi, it's Priya, the ED RMO.");
  assert.match(r.s, /^Calling about a 34 year old woman,? 2 weeks postpartum with new chest pain\.$/);
  assert.match(r.b, /CKD and AF/);
  assert.match(r.a, /ECG shows ST depression in V2 to V4/);
  assert.match(r.a, /CRP 140, potassium 2\.9, Hb 98, eGFR 40/);
  assert.match(r.a, /I think this is scad\.$/);
  assert.strictEqual(r.r, "Could you review her?");
  // typed text with its own punctuation is left as written
  const typed = "Hi, I'm Alex, the PGY2 covering 6C tonight. He has a background of IHD with a stent in 2019, T2DM and CKD.";
  const t = copy(ISBAR.sort(typed));
  assert.strictEqual(t.i, "Hi, I'm Alex, the PGY2 covering 6C tonight.");
  assert.strictEqual(t.b, "He has a background of IHD with a stent in 2019, T2DM and CKD.");
  // never "And, ..." or "On, exam"
  for (const v of Object.values(copy(ISBAR.sort("on exam right leg shortened and externally rotated neurovascularly intact and would like advice on analgesia")))) {
    assert.ok(!/^(On|And), /.test(v), v);
  }
});

test("iPhone-style dictation: hyphenated age, fall, femur, smoking land sensibly", () => {
  const sp = ISBAR.spell(ISBAR.clean("63-year-old lady who had a four from home independent ADL's left leg is internally rotated. X-ray shows neck of female fracture. 10 cigarettes a day"));
  const r = copy(ISBAR.sort(sp.text));
  assert.match(r.s, /^63-year-old lady who had a fall from home\.$/);
  assert.match(r.b, /Independent ADL's/);
  assert.match(r.b, /10 cigarettes a day/);
  assert.match(r.a, /Left leg is internally rotated\./);
  assert.match(r.a, /neck of femur fracture/);
  assert.strictEqual(ISBAR.spell("had a full blood count and a full recovery").fixes.length, 0);
});

test("iPhone capitals without full stops start new parts; 'in situ'; 'Review for' is an ask", () => {
  const t = ISBAR.spell(ISBAR.clean("63 year-old lady with a fall at home she is independent with her ADLs She has a left hip replacement institute On examination Her leg is internally rotated and straightened. And shortened She has a history of heart failure and diabetes smokes 10 cigarettes a day for the last 20 years Neurovascularly intact Review for reduction")).text;
  const r = ISBAR.sort(t);
  assert.strictEqual(r.s, "63 year-old lady with a fall at home.");
  assert.match(r.b, /left hip replacement in situ\./);
  assert.match(r.b, /10 cigarettes a day for the last 20 years\./);
  assert.strictEqual(r.a, "On examination, her leg is internally rotated and straightened and shortened. Neurovascularly intact.");
  assert.strictEqual(r.r, "Review for reduction.");
});

test("iPhone dictation: stray capitals, results after 'shows', medicines in Background, sound-alike drugs", () => {
  const go = (t) => copy(ISBAR.sort(ISBAR.spell(ISBAR.clean(t)).text));
  let r = go("Hi it's Sam the ED registrar I'm calling about a 72-year-old man in bed 12 With chest pain since this morning He has a background of IHD and diabetes He is on aspirin and Metformin On examination he is sweaty HR 110 BP 90 on 60 Troponin is 450 Could you please come and review him urgently");
  assert.match(r.s, /bed 12 with chest pain/);
  assert.strictEqual(r.b, "He has a background of IHD and diabetes. He is on aspirin and metformin.");
  assert.match(r.a, /^On examination, he is sweaty/);
  r = go("58-year-old male with a bloody nose for 2 hours He's on a pick sabin for AF We have tried pressure Can you see him in ED");
  assert.strictEqual(r.b, "He's on apixaban for AF. We have tried pressure.");
  r = go("Calling about a 30-year-old woman 8 weeks pregnant With PV bleeding Her beta HCG is 1500 Ultrasound shows no intrauterine pregnancy Can you review her please");
  assert.match(r.s, /woman 8 weeks pregnant with PV bleeding/);
  assert.match(r.a, /Her beta hCG is 1500\. Ultrasound shows no intrauterine pregnancy/);
  r = go("Patient is an 80-year-old lady With confusion She has dementia at baseline Sodium is 118 She is on hydrochlorothiazide I was hoping for advice");
  assert.strictEqual(r.b, "She has dementia at baseline. She is on hydrochlorothiazide.");
  assert.strictEqual(r.a, "Sodium is 118.");
});

test("iPhone dictation of an ortho consult reads as a script", () => {
  const sp = ISBAR.spell(ISBAR.clean("35 year-old man hit by car left arm pain Obvious deformity intending of the humourous Extreme pain And swelling x-ray shows a common nude midshaft funeral fracture On examination compartments are soft neurovascular intact disability I open wounds No background history Smokes a pack a day for 15 years Review for Advice if needs reduction now versus place in slab and consider operation"));
  const r = copy(ISBAR.sort(sp.text));
  assert.strictEqual(r.s, "35 year-old man hit by car left arm pain.");
  assert.strictEqual(r.b, "No background history. Smokes a pack a day for 15 years.");
  assert.strictEqual(r.a, "Obvious deformity and tenderness of the humerus. Extreme pain and swelling. X-ray shows a comminuted midshaft humeral fracture. On examination compartments are soft, neurovascularly intact distally. No open wounds.");
  assert.strictEqual(r.r, "Review for advice if needs reduction now versus place in slab and consider operation.");
});

test("polish: dictated shorthand becomes full sentences, medical words unchanged", () => {
  const go = (t) => copy(ISBAR.sort(ISBAR.spell(ISBAR.clean(t)).text, { polish: true }));
  let r = go("35 year-old man hit by car left arm pain Obvious deformity intending of the humourous Extreme pain And swelling x-ray shows a common nude midshaft funeral fracture On examination compartments are soft neurovascular intact disability I open wounds No background history Smokes a pack a day for 15 years Review for Advice if needs reduction now versus place in slab and consider operation");
  assert.strictEqual(r.s, "A 35-year-old man who was hit by a car, presenting with left arm pain.");
  assert.strictEqual(r.b, "He has no background history. He has smoked a pack a day for 15 years.");
  assert.strictEqual(r.a, "There is obvious deformity and tenderness of the humerus. He has extreme pain and swelling. X-ray shows a comminuted midshaft humeral fracture. On examination, compartments are soft, neurovascularly intact distally. There are no open wounds.");
  assert.strictEqual(r.r, "Could you please review him and advise whether he needs reduction now, or placement in a slab, and whether to consider an operation?");
  r = go("63 year-old lady with a fall at home She has a left hip replacement in situ Neurovascularly intact Review for reduction");
  assert.strictEqual(r.s, "A 63-year-old lady with a fall at home.");
  assert.match(r.a, /She is neurovascularly intact\./);
  assert.strictEqual(r.r, "Could you please review her for reduction?");
  // Already-good sentences are left alone.
  r = go("Hi it's Sam the ED registrar. He has a background of IHD. Could you please come and review him urgently?");
  assert.strictEqual(r.b, "He has a background of IHD.");
  assert.strictEqual(r.r, "Could you please come and review him urgently?");
});
