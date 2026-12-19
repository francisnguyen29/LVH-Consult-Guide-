/* Call builder: sorts a free-text patient story into ISBAR boxes, on the phone.
 * No AI and no network: plain keyword rules, so it is free, offline and private.
 * - sort(story) -> { i, s, b, a, r }: each sentence goes to the box whose
 *   keywords it matches best; a sentence with no keywords follows the one before it
 *   (the first such goes to Situation).
 * - missing(items, text) -> the guide items (verbatim) none of whose key words
 *   appear in the text. A keyword check only: it can miss synonyms.
 * Tested by tests/isbar.test.js.
 */
(function (root) {
  "use strict";
  var KEYS = ["i", "s", "b", "a", "r"];

  // [pattern, weight]. Case-insensitive; \b word edges.
  var RULES = {
    i: [
      [/^(hi|hello|hey|good (morning|afternoon|evening))\b/, 3],
      [/\b(my name is|this is|it'?s|i'?m|i am)\b.{0,40}\b(pgy ?\d|intern|resident|rmo|jmo|reg|registrar|doctor|dr|covering|from|on (call|nights?|the))\b/, 3],
      [/\bpgy ?\d\b|\b(intern|rmo|jmo)\b/, 2],
      [/\bcalling from\b/, 2],
    ],
    s: [
      [/\b(calling (about|regarding|re|for)|i'?m calling|the reason)\b/, 3],
      [/\b\d{1,3}[- ]?(yo|y\/o|y\.o\.|years?[- ]old|yrs?[- ]old|m|f)\b/, 2],
      [/\b(now|today|tonight|currently|this (morning|afternoon|evening)|overnight|acute(ly)?|new|sudden(ly)?|presenting with|has developed|developed)\b/, 1],
    ],
    b: [
      [/\b(background|pmhx|pmh|phx|hx of|history of|known|k\/c|kc|ihd|ckd|copd|t2dm|t1dm|dm2|htn|af|chf|ccf|cabg|pci|stent|cva|tia|osa)\b/, 2],
      [/\b(presented|admitted|admission|day \d+|days? ago|weeks? ago|months? ago|since|previous(ly)?|prior|recent(ly)?|post[- ]?op|surgery|operation|diagnosed|lives|independent|nursing home|rach|baseline|smoker|ex-?smoker|etoh|alcohol|known to|under (the )?\w+ team|came in with|brought in|s\/p|adls?)\b/, 1],
      [/\b(meds|medications?|takes|taking|regular|on (apixaban|rivaroxaban|dabigatran|warfarin|enoxaparin|heparin|aspirin|clopidogrel|ticagrelor|insulin|metformin|prednisone|methotrexate))\b/, 2],
      [/\b(allerg\w*|nkda)\b/, 2],
      [/\b(given|gave|received|started|commenced|treated with)\b/, 1],
      [/\b(stopped|ceased|withheld|held|discontinued|suspended|charted)\b/, 2],
    ],
    a: [
      [/\b(o\/e|on exam(ination)?|examination|exam|obs|observations|vitals)\b/, 2],
      [/\b(hr|bp|rr|spo2|sats?|temp|gcs|bsl|ews|mews|afebrile|febrile|tachy\w*|brady\w*|hypotensive|hypertensive|hypoxic|hypoxaemic|between the flags)\b/, 2],
      [/\b(ecg|trop(onin)?s?|hb|haemoglobin|wcc|crp|lactate|k|na|egfr|creat(inine)?|urea|inr|aptt|plt|platelets|bloods?|fbc|euc|lfts?|cmp|lipase|vbg|abg|ph|pco2|bhcg|cultures?)\b/, 2],
      [/\b(ct|cta|ctpa|cxr|x-?ray|xr|ultrasound|mri|echo|tte|scan|imaging|showed|shows|reported)\b/, 1],
      [/\b(tender|guarding|soft|creps|crackles|wheeze|oedema|pale|clammy|diaphoretic|confused|drowsy|alert|neuro|focal|weakness|looks? (unwell|well|grey|septic)|in pain|pain score|distended|peritonitic|mottled|cool peripheries)\b/, 1],
      [/\b(potassium|sodium|glucose|bgl|ketones|magnesium|phosphate|calcium|albumin|bilirubin|alt|ast|alp|ggt|d-?dimer|bnp|procalcitonin|urine output|uo|fluid balance|news|t waves?|st (elevation|depression)|qtc?|af with|sinus)\b/, 2],
      [/\b(i think|impression|concern(ed|ing)?|likely|suspect(ed)?|query|differential|ddx|worried|unstable|stable|deteriorat\w*)\b/, 2],
      [/\b\d{2,3}\/\d{2,3}\b|\b\d+(\.\d+)? ?(mmol|g\/l|mg\/l|umol|%|bpm)\b/, 2],
    ],
    r: [
      [/\b(could you|would you|can you|could i|can i|please|wondering if|would like|i'?d like|requesting|request|we need|i need you|happy (for|to)|accept|take ?over|transfer|come and see|come see)\b/, 3],
      [/\b(advice|review|recommend\w*|asking|want(ing)? (you|to|advice|a))\b/, 2],
      [/\?\s*$/, 2],
      [/\b(urgent(ly)?|asap|within the hour|today)\b/, 1],
    ],
  };

  // Vocabulary across all the specialties in the guide. Each list is a set of regex
  // pieces matched as whole words; add words here to teach the sorter. Weight in brackets.
  function vocab(list) {
    return new RegExp("\\b(?:" + list.join("|") + ")(?![a-z])");
  }
  var VOCAB = {
    s: [
      // Presenting problems (2)
      [["new( onset)? \\w+", "chest pain", "palpitations?", "shortness of breath", "sob", "syncop\\w*", "collapsed?", "falls?", "fell",
        "seizures?", "seizing", "headache", "vomiting", "haematemesis", "pr bleed(ing)?", "epistaxis", "nosebleed",
        "loss of vision", "vision loss", "urticaria", "anaphyla\\w*", "fallen out", "dislodged", "pulled out",
        "not draining", "blocked", "pedestrian", "mva|mvc|mba", "versus", "bite", "assault(ed)?", "stab\\w*",
        "overdose", "od", "self[- ]harm", "distress(ed)?", "found down", "code blue", "met call", "rapid response"], 2],
      // Timing of the problem (3)
      [["last (known|seen) well", "lkw", "symptom onset", "onset (at|of|was)"], 3],
      // What is being asked for (3)
      [["needs? (a|an|urgent|ipu|approval)", "requires? (a|an|urgent)", "referr(al|ing) for"], 3, /\b(i think|i suspect|likely|probably|impression)\b/],
    ],
    b: [
      // Conditions (2)
      [["hfref", "hfpef", "heart failure", "cardiomyopathy", "icd", "pacemaker", "ppm", "tavi", "avr", "mvr",
        "mechanical( \\w+)? valve", "valve replacement", "as", "ms", "cirrho\\w*", "varices", "hepatitis [abc]", "hep [bc]",
        "ibd", "crohn'?s", "ulcerative colitis", "eskd", "esrd", "dialysis", "haemodialysis", "hd", "pd",
        "transplant(ed)?", "type [12] diabet\\w*", "diabet(es|ic)", "dementia", "parkinson'?s", "epilepsy",
        "multiple sclerosis", "myeloma", "lymphoma", "leuka?emia", "mds", "cancer", "carcinoma", "malignancy",
        "metasta\\w*", "mets", "lupus", "sle", "rheumatoid", "gout", "polymyalgia", "pmr", "vasculitis", "hiv",
        "asthma", "bronchiectasis", "ild", "pulmonary fibrosis", "home oxygen", "schizophreni\\w*", "bipolar",
        "depression", "anxiety", "ptsd", "aaa", "pvd", "pad", "stroke", "dvt", "pe", "hereditary angioedema",
        "g\\d+ ?p\\d+", "primip\\w*", "multip\\w*", "weeks gestation", "gestation", "\\d+ ?\\/40", "pregnan\\w*",
        "glaucoma", "cataracts?", "contact lens(es)?", "osteoporosis", "obes(e|ity)", "bmi",
        "intellectual disability", "autism", "ndis", "cigarettes?", "smok(es|ing|er)", "vap(es|ing)",
        "independent( with)?( (his|her|all))? adl'?s?", "scleroderma", "systemic sclerosis", "lam", "lymphangioleiomyomatosis",
        "melanoma", "vp shunt", "shunt", "small cell", "pancreatitis", "postpartum", "returned from", "travel(led)?"], 2],
      // Medicines and treatments (2)
      [["on (iv|oral|po|sc|im|subcut)", "tacrolimus", "mycophenolate", "cyclosporin", "azathioprine",
        "hydroxychloroquine", "prednisolone", "dexamethasone", "steroids?", "immunosuppress\\w*", "biologics?",
        "adalimumab", "infliximab", "rituximab", "tocilizumab", "chemo(therapy)?", "immunotherapy",
        "pembrolizumab", "nivolumab", "palbociclib", "lenalidomide", "tamoxifen", "letrozole", "radiotherapy",
        "levetiracetam", "keppra", "valproate", "phenytoin", "lamotrigine", "carbamazepine", "lithium",
        "clozapine", "olanzapine", "risperidone", "paliperidone", "quetiapine", "depot", "antipsychotics?",
        "ssris?", "sertraline", "tamsulosin", "finasteride", "insulin pump", "anticoagula\\w*", "doac", "noac",
        "apixaban", "rivaroxaban", "dabigatran", "warfarin", "enoxaparin", "clexane", "statins?", "atorvastatin",
        "beta[- ]blockers?", "metoprolol", "bisoprolol", "furosemide", "frusemide", "spironolactone", "digoxin",
        "amiodarone", "sotalol", "entresto", "sacubitril", "sglt2i?", "empagliflozin", "dapagliflozin",
        "ramipril", "perindopril", "opioids?", "oxycodone", "methadone", "buprenorphine", "suboxone",
        "allopurinol", "colchicine", "denosumab", "bisphosphonates?", "ppi", "pantoprazole", "antiretrovirals?",
        "antibiotics", "abx", "cefazolin", "ceftriaxone", "flucloxacillin", "vancomycin", "meropenem",
        "piptaz", "tazocin", "augmentin", "amoxicillin", "doxycycline", "metronidazole", "gentamicin",
        "fluconazole", "sirolimus", "haloperidol", "ceftazidime"], 2],
      // Operations and procedures (2)
      [["laparotomy", "laparoscop\\w*", "appendicectomy", "cholecystectomy", "hemicolectomy", "whipple",
        "tonsillectomy", "arthroplasty", "tkr", "thr", "orif", "hemiarthroplasty", "craniotomy", "evar",
        "bypass graft", "fem[- ]pop", "amputation", "caesarean", "lscs", "hysterectomy", "mastectomy", "turp",
        "nephrectomy", "embolisation", "banded", "banding", "tips", "ablation", "cardioversion", "stented"], 2],
      // Plans already in place, social and earlier treatment (2)
      [["goals of care", "advance care (directive|plan)", "acd", "not for (intubation|icu|cpr|resus\\w*|met calls?|escalation)",
        "nfr", "resus(citation)? plan", "arp", "mental health act", "scheduled", "community treatment order", "cto",
        "lives (alone|with)", "carer", "frame", "walker", "wheelchair", "pack[- ]years", "ivdu", "illicit",
        "failed", "trial of", "(first|second)[- ]line", "last (week|month|year)", "in \\d{4}", "yesterday",
        "post (\\w+ )?(angiogram|op|procedure|partum|surgery)", "who had", "she was on", "he was on"], 2],
    ],
    a: [
      // Examination findings (2)
      [["jvp", "bibasal", "air entry", "dull(ness)?", "percussion", "shifting dullness", "ascites", "thrill",
        "bruit", "murmur", "facial droop", "dysphasi\\w*", "aphasi\\w*", "dysarthri\\w*", "hemipar\\w*",
        "pronator drift", "petechiae", "purpura", "bruising", "rash", "blister\\w*", "nikolsky", "mucosal",
        "ulcerat\\w*", "erythema\\w*", "swollen", "swelling", "effusion", "pulses?", "dorsalis pedis",
        "posterior tibial", "radial pulse", "cap(illary)? refill", "sensation", "neurovascular(ly)?", "nv intact",
        "shorten(ed)?", "(externally|internally) rotated", "rotated", "deformity", "compartment", "laceration", "unable to (flex|extend|move|weight bear)",
        "stridor", "drooling", "muffled", "trismus", "uvula", "pupils?", "sluggish", "midline shift",
        "seatbelt sign", "primary survey", "secondary survey", "fast( scan)?", "wound", "ooz\\w*", "dehisc\\w*",
        "agitat\\w*", "internal stimuli", "suicidal", "ideation", "hallucinat\\w*", "delusion\\w*", "psychotic",
        "visual acuity", "red eye", "delirium", "delirious", "pulling at lines", "retaining", "retention",
        "bladder scan", "haematuria", "ecog", "performance status", "terminal secretions", "uncontrolled",
        "work of breathing", "accessory muscles", "rebound", "murphy'?s", "hernia", "irreducible", "bowel sounds",
        "ctg", "decelerations", "fundal", "noradrenaline", "norad", "vasopressors?", "inotropes?", "map", "fio2",
        "high flow", "hfnc", "niv", "bipap", "sedation score", "suitable", "eligible", "meets criteria", "pneumothorax", "necrotic", "ulcers?", "crepitus", "passive stretch",
        "out of proportion", "blue toes", "cyanos\\w*", "emboli\\w*", "papillary muscle", "rupture[d]?", "rigid(ity)?",
        "claudication", "weakness", "fournier'?s", "gangrene", "necrotising fasciitis", "blush", "active bleed\\w*",
        "carbapenemase", "cpe", "klebsiella", "pseudomonas", "rhabdo\\w*"], 2],
      // Tests, scores and results (2)
      [["glasgow[- ]blatchford", "blatchford", "curb[- ]?65", "wells", "chads\\w*", "nihss", "qsofa", "mmse",
        "moca", "4at", "abi", "tbsa", "bsa", "tryptase", "ig[gaem]", "complement", "ana", "anca", "dsdna",
        "anti[- ]ccp", "esr", "ck", "urate", "ferritin", "b12", "folate", "tsh", "cortisol", "ammonia", "amylase",
        "neutrophils?", "neutropeni\\w*", "lymphocytes", "blasts", "blood film", "schistocytes", "haptoglobin",
        "ldh", "retic\\w*", "fibrinogen", "cd4", "viral load", "pcr", "swab", "mcs", "msu", "dipstick", "grew",
        "sensitivities", "resistant", "organism", "staph\\w*", "strep\\w*", "e\\.? ?coli", "mrsa", "vre",
        "gram (positive|negative)", "aspirate", "crystals", "birefringent", "lp", "csf", "eeg", "perfusion",
        "penumbra", "mra", "mrcp", "ercp", "gastroscopy", "colonoscopy", "doppler", "duplex", "angiogram",
        "v\\/q", "biopsy", "histo\\w*", "subdural", "extradural", "sah", "haemorrhage", "fracture",
        "displaced", "free (gas|fluid)", "hydronephrosis", "collection", "abscess", "iup", "ectopic",
        "beta[- ]?hcg", "hcg", "cord compression", "score (of|is)? ?\\d"], 2],
    ],
  };
  KEYS.forEach(function (k) {
    (VOCAB[k] || []).forEach(function (group) { RULES[k].push([vocab(group[0]), group[1], group[2]]); });
  });
  // A test name followed by a number ("Hb 72", "neutrophils 0.3", "MAP of 55") is a result.
  var LAB = "(?:hb|haemoglobin|white cell count|wcc|plt|platelets?|neutrophils|crp|k|na|potassium|sodium|creat\\w*|egfr|urea|lactate|trop\\w*|inr|aptt|bgl|bsl|glucose|ketones|ph|pco2|po2|hco3|bicarb|tryptase|ig[gaem]|lipase|bili\\w*|alt|ast|alp|ggt|albumin|ck|cd4|ferritin|tsh|hcg|bnp|ldh|d-?dimer|calcium|magnesium|phosphate|esr|urate|abi|fio2|map|hr|bp|blood pressure|rr|sats?|spo2|temp|fever|gcs|ews|nihss|ecog|salicylate(?: level)?|paracetamol(?: level)?|osmolality|ammonia)";
  var LAB_NUM = LAB + "(?: (?:count|level|of|is|was|are|were|at|now|has|on|risen|rise[ns]?|dropped|drops?|fallen|falls?|down|up|from|low|high))*\\s*(?:to )?\\d";
  RULES.a.push([new RegExp("\\b" + LAB_NUM), 2]);
  // "No background history", "nil past history": Background.
  RULES.b.push([/\b(?:no|nil|nkda|not much)(?: significant| relevant| other)? (?:background|past|medical|pmhx|pmh|history|medical history|comorbidities)\b/, 3]);
  RULES.a.push([/\b(?:haemodynamically|hemodynamically|clinically|systemically) (?:stable|unstable|well|unwell)\b/, 3]);
  RULES.b.push([/\b(?:replacement|replacements|prosthesis|arthroplasty|stent|stents|graft|pacemaker|ppm|icd|shunt|nail|plate|implant|mesh) in situ\b/, 2]);
  // "She is on hydrochlorothiazide": a medicine she takes.
  RULES.b.push([/\b(?:she|he|they|patient|pt)(?: is|'s| are|'re| was) (?:on|taking|started on)\b(?! (?:exam|examination|the ward|ward|bed|room|\d|arrival|review|call|oxygen|o2|\d+ ?l|nor(?:ad\w*)?|adrenaline|inotropes?|pressors?|vasopressors?|metaraminol|dobutamine|milrinone|vasopressin|niv|bipap|cpap|high flow|hfnc|an? \w+ infusion|\w+ infusion))/, 3]);
  // "CT shows ...", "ultrasound showed ...": a result.
  RULES.a.push([/\b(ct|cta|ctpa|ctb|cxr|x-?ray|xr|ultrasound|us|mri|echo|ecg|scan|imaging|bloods|doppler|angiogram|scope|endoscopy|colonoscopy) (shows?|showed|showing|revealed|reveals|demonstrated|demonstrates?|confirmed|confirms|found)\b/, 3]);
  // Doses and sizes are findings ("900 ml on bladder scan", "6 mm stone").
  RULES.a.push([/\b\d+(\.\d+)? ?(mg|mcg|ml|mm|cm|mmhg|litres?|l)(?![a-z])|\b\d+(\.\d+)? ?%/, 1]);

  // Asking for something (advice, review, an opinion, to take over...) always goes to
  // Recommendation, even if the sentence also has findings or history in it.
  var ASK = "(?:(?:could|can|would|will) (?:\\w+ ){0,2}(?:see|review|come|accept|take|assess|advise|scope|embolise|aspirate)|"
    + "(?:we|i) need (?:approval|your|you|an? (?:review|opinion|consult))|is (?:he|she|they|it) (?:suitable|appropriate|ok|okay|safe|eligible)|"
    + "would (?:he|she|they) be suitable|are you happy|could you|can you|would you|will you|could i|can i|could we|can we|should we|should i|do you think|what would you|"
    + "would (?:you|it) be|is it (?:ok|okay|reasonable|safe)|i'?d like|i would like|we'?d like|we would like|would like (?:your|some|advice|a|an|to ask)|i'?d be grateful|i would be grateful|"
    + "(?:i|we) would appreciate|(?:i|we)'?d appreciate|i was hoping|i'?m hoping|hoping for|wondering (?:if|whether)|requesting|i need your|"
    + "please could|please can|please (?:review|see|advise|accept|come)|any advice|advice (?:on|re|regarding|about|for)|"
    + "(?:your|some|for) (?:advice|input|opinion|guidance|thoughts|review|help)|advice|advise[ds]?|advising|happy (?:for you|to accept|to take)|take over|come and see|come see)";
  var ASK_RE = new RegExp("\\b" + ASK + "\\b", "i");
  // Split a sentence before an ask that follows a comma or "and / so / but", so the findings
  // stay where they belong: "Hb 72, could you review her?" -> "Hb 72," + "could you review her?"
  var ASK_SPLIT = new RegExp("(,\\s*|\\s+(?=(?:and|so|but)\\s+" + ASK + "\\b))(?=(?:(?:and|so|but)\\s+)?" + ASK + "\\b)", "gi");

  function splitAsk(part) {
    var out = [], last = 0, m;
    ASK_SPLIT.lastIndex = 0;
    while ((m = ASK_SPLIT.exec(part))) {
      var cut = m.index + m[0].length;
      var left = part.slice(last, m.index);
      if (m.index > 0 && left.trim().split(/\s+/).length >= 2 && !ASK_RE.test(left)) {
        out.push(part.slice(last, m.index + (m[1].indexOf(",") !== -1 ? 1 : 0)).trim());
        last = cut;
      }
      if (m[0].length === 0) ASK_SPLIT.lastIndex++;
    }
    out.push(part.slice(last).trim());
    return out.filter(Boolean);
  }

  // Dictation often comes without full stops. A long stretch with none is split
  // before words that usually start a new part of the story. Only spaces change:
  // every word is kept, in order.
  var CUES = ["background", "pmhx", "pmh", "past medical history", "past history", "history of", "known",
    "she is on", "he is on", "she's on", "he's on", "medications", "meds", "allergic to", "exam",
    "they are on", "on exam", "on examination", "o/e", "obs", "observations", "vitals", "bloods",
    "ecg", "ct", "cxr", "x-ray", "imaging", "temp", "temperature", "i think", "i'm worried", "worried",
    "i'm concerned", "concerned", "likely", "impression", "could you", "would you", "can you",
    "please could", "please can", "please review", "please see", "please come", "please advise", "i'd like", "i would like", "we would like", "requesting", "started", "stopped",
    "ceased", "withheld", "given", "allergic", "allergies", "plan", "i'd be grateful", "would you be able",
    "would like", "any advice", "advice", "i was hoping", "wondering", "should we", "do you think", "is it ok",
    "could i", "can i", "happy for you", "take over", "what would you", "calling about", "calling regarding",
    "i'm calling", "lmp", "last menstrual", "previous", "she is", "he is", "she's", "he's", "she now", "he now", "she has", "he has", "she was", "he was",
    "urine output", "echo", "afebrile", "lives", "is he", "is she", "goals of care", "organism", "failed", "we need",
    "concerned", "i'm concerned", "blood pressure", "bp", "blood film", "externally rotated", "internally rotated",
    "independent", "smokes", "smoker", "neurovascularly intact", "nv intact", "could we", "can we", "motorbike", "pedestrian", "mva", "mvc"];
  // Cues written as patterns: an age ("45 year old"), a gestation ("32 weeks"), a test and its number ("lactate 6.2").
  var CUE_PATTERNS0 = ["\\d+[- ](?:year|yr|yo|weeks?\\b(?! ago))", "(?:could|can|would) (?:\\w+ ){0,2}(?:see|review|come|accept|take|assess|advise)"];
  // [0] numbers (an age, a gestation): only short words block a split before them. [1..] word-like cues.
  var CUE_PATTERNS = [CUE_PATTERNS0[0] + "|\\d+ cigarettes", CUE_PATTERNS0[1], "(?:left|right) (?:leg|arm|hip|knee|ankle|wrist|shoulder|foot|hand) (?:is|was|looks)"];
  // Not after "no / nil / any ...": "no allergies" stays together.
  // Not after "no / nil / any ...": "no allergies" stays together; nor after a word that needs the next one.
  // Numbers (ages, gestations, results) only wait for a few short words: "review her 32 weeks pregnant" splits.
  var CUE_RE = new RegExp("(?<!\\b(?:no|any|known|of|the|his|her|a|an|i'?m|i am|am|was|we'?re|are|who|which|that|to|get|got|"
    + "have|has|need|needs|want|wants|like|for|be|happy|some|your|you|me|us|with|in|after|before|than|is))\\s+(?=(?:"
    + CUES.map(function (c) {
      return c.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
    }).concat(CUE_PATTERNS.slice(1)).join("|") + ")(?![a-z]))"
    + "|(?<!\\b(?:a|an|of|is|was|at|to|from|the|and|or|by|aged?|last|past|over|for|smokes|smoked|smoking|about|around|approximately|approx|only|than|nearly|almost|woman|lady|female|girl|primip|multip|g\\dp\\d))\\s+(?=(?:" + CUE_PATTERNS[0] + "))"
    + "|(?<!\\b(?:a|an|of|is|was|at|to|from|the|and|or|by|his|her|their|my|repeat|serum|urine|beta|b|quantitative))\\s+(?=(?:" + LAB_NUM + "))", "gi");
  var LONG_RUN = 14;   // words without a full stop before we split at cues

  var DANGLING = /\b(and|so|but|then|or|like|for|your|some|any|would|need|needs|want|wants|on|to|of|the|a|an|with|about|is|was)$/i;

  function splitRunOn(part) {
    if (part.split(/\s+/).length < LONG_RUN) return [part];
    var pieces = [], last = 0, m;
    CUE_RE.lastIndex = 0;
    while ((m = CUE_RE.exec(part))) {
      if (m.index > last) { pieces.push(part.slice(last, m.index)); last = m.index + m[0].length; }
      if (m[0].length === 0) CUE_RE.lastIndex++;
    }
    pieces.push(part.slice(last));
    // A piece ending in "and / so / but" hands that word to the next piece; a piece that
    // can't stand alone ("would like", "advice for") is joined back onto the next one.
    var out = [];
    for (var i = 0; i < pieces.length; i++) {
      var cur = pieces[i];
      while (i < pieces.length - 1 && DANGLING.test(cur) && cur.split(/\s+/).length <= 3) {
        cur = cur + " " + pieces[++i];
      }
      var m = i < pieces.length - 1 && cur.match(/^(.*\S)\s+(and|so|but|then|or)$/i);
      if (m) { cur = m[1]; pieces[i + 1] = m[2] + " " + pieces[i + 1]; }
      out.push(cur);
    }
    return out;
  }

  function score(sentence) {
    var low = sentence.toLowerCase(), out = {};
    KEYS.forEach(function (k) {
      // A rule's optional third part: words that switch it off ("I think she needs a ..." is an impression).
      out[k] = RULES[k].reduce(function (n, rule) {
        return n + (rule[0].test(low) && !(rule[2] && rule[2].test(low)) ? rule[1] : 0);
      }, 0);
    });
    return out;
  }

  function classify(sentence, prev) {
    if (ASK_RE.test(sentence) && !RULES.i[0][0].test(sentence.toLowerCase())) return "r";
    // "Review for reduction", "Please assess ...", "... for ortho review": an ask.
    if (/^(?:please\s+)?(?:review|assess|accept|admit)\b(?!\s+(?:of|showed|shows|was|is|by)\b)/i.test(sentence) || /\bfor (?:\w+ ){0,2}review\.?$/i.test(sentence)) return "r";
    var sc = score(sentence), best = null, top = 0;
    KEYS.forEach(function (k) { if (sc[k] > top) { top = sc[k]; best = k; } });
    if (!best) return prev || "s";
    // On a tie, stay with the box the previous sentence went to.
    if (prev && sc[prev] === top) return prev;
    return best;
  }

  // pieces(text) -> [{ t, cut }]: cut = this piece was split out of a longer run by us (a cue word,
  // an ask), not ended by the user's own full stop or new line. Cut pieces can be re-joined with commas.
  // iPhone dictation starts a new sentence with a capital but often leaves out the full stop:
  // "... at home She has ...". A capital on one of these words, straight after a lower-case word,
  // marks a new part of the story.
  var STARTERS = ("she he they her his their on in no nil review please could can would we plan bloods obs exam examination "
    + "background history known today overnight yesterday there this also currently patient afebrile lives mobilises "
    + "independent smokes denies allergic given started imaging impression likely worried concerned neurovascularly neuro "
    + "she's he's it's they're after since now then ultrasound scan troponin trop lactate sodium potassium creatinine "
    + "haemodynamically hemodynamically haemoglobin hemoglobin bloods urine temp temperature sats ecg ct cxr mri echo wcc crp inr lipase").split(" ");
  var STARTER_SET = Object.create(null);
  STARTERS.forEach(function (w) { STARTER_SET[w] = true; });
  var IOS_CAP = new RegExp("(?<=[A-Za-z0-9%)])(?<!\\b(?:[Aa]|[Aa]n|[Tt]he|[Oo]f|[Hh]is|[Hh]er|[Rr]epeat|[Aa]nd|[Oo]r|[Tt]o|Dr|Mr|Mrs|Ms))\\s+(?=(?:" + STARTERS.map(function (w) {
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join("|") + "|I (?:was hoping|would like|would appreciate|was wondering)|I'm (?:calling|hoping|wondering)|I'd (?:like|be grateful|appreciate))(?![A-Za-z']))", "g");
  // An exam lead-in on its own ("On examination") belongs with what follows.
  var LEAD_IN = /^(?:on )?(?:exam|examination)$|^o\/e$/i;
  // Any other capitalised everyday word straight after a lower-case word ("pain Obvious deformity",
  // "swelling X-ray shows") also starts a new part, unless it could be a name ("calling about Sam").
  // Small words the phone capitalises ("pain And swelling") never split; tidyBox lowers them.
  var NAME_BEFORE = /\b(?:about|it'?s|i'?m|am|name|named|called|mr|mrs|ms|miss|dr|prof|patient|pt|re|see|with|by|from|at|in|to|and|or|the|a|an|of|his|her|their|repeat|nurse|doctor|consultant|registrar|reg|son|daughter|wife|husband|partner)$/i;
  var PLACE_WORD = /^(?:east|west|north|south|ward|bed|level|block|tower|hospital|unit|wing|building|street|road|centre|center|house|campus|clinic|private|public|day|team)$/;
  function capSplit(x) {
    var out = [], last = 0, m, re = /(?<=[A-Za-z0-9%)])\s+(?=([A-Z][a-z'-]+)(?![A-Za-z]))/g;
    while ((m = re.exec(x))) {
      var low = m[1].toLowerCase(), before = x.slice(last, m.index);
      var ok = STARTER_SET[low] || (COMMON[low] && !FUNC[low] && !PLACE_WORD.test(low) && !CAPS_MAP[low] && /(?:^|\s)[a-z0-9(][^\s]*$/.test(before) && !STARTER_SET[low] && !NAME_BEFORE.test(before));
      if (STARTER_SET[low] && NAME_BEFORE.test(before) && !/\b(?:and|or)$/i.test(before)) ok = false;
      if (ok && DANGLING.test(before.trim())) ok = false;
      if (ok && before.trim()) { out.push(before); last = m.index + m[0].length; }
    }
    out.push(x.slice(last));
    // the "I was hoping ..." kind of start
    return [].concat.apply([], out.map(function (y) { return y.split(IOS_CAP); }));
  }
  function pieces(text) {
    var out = [];
    String(text || "")
      .split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
      .forEach(function (x0) {
        var first = true;
        capSplit(x0.trim()).forEach(function (x, xi) {
        // a part the phone itself started with a capital is a sentence of its own (not "cut")
        if (xi > 0) first = true;
        // "... rotated and straightened. And shortened": a short "and ..." after a full stop belongs to the sentence before.
        var am = out.length && xi === 0 && x.match(/^and\s+(\S+(?:\s+\S+){0,2})$/i);
        if (am) { out[out.length - 1].t = out[out.length - 1].t.replace(/[.!?]$/, "") + " and " + am[1]; return; }
        splitRunOn(x.trim()).forEach(function (y) {
          splitAsk(y.trim()).forEach(function (z) {
            if (z.trim()) { out.push({ t: z.trim(), cut: !first }); first = false; }
          });
        });
        });
      });
    return mergeLeadIns(out);
  }
  function mergeLeadIns(out) {
    for (var i = out.length - 2; i >= 0; i--) {
      if (LEAD_IN.test(out[i].t.replace(/[.,:]$/, ""))) {
        out[i].t = out[i].t.replace(/[.,:]$/, "") + ", " + out[i + 1].t.replace(/^([A-Z][a-z']*)\b/, function (w) {
          return STARTER_SET[w.toLowerCase()] ? w.toLowerCase() : w;
        });
        out.splice(i + 1, 1);
      }
    }
    return out;
  }
  function sentences(text) { return pieces(text).map(function (p) { return p.t; }); }

  // ---- Tidy: make each box read as plain sentences. Only the user's own text; words are never
  // reworded, only capitals, commas and full stops change (and a leading "and / so" is dropped).
  var CAPS = ("ed icu hdu asu rmo jmo hmo gp ckd eskd copd osa af svt vt vf ihd ccf chf htn t1dm t2dm dka hhs aki uti cva tia "
    + "pci cabg avr mvr tavi icd ppm dvt pe aaa evar orif thr tkr turp lscs stemi nstemi acs lbbb rbbb ecg ews gcs bp hr rr "
    + "cxr ct cta ctpa ctb mri mra mrcp ercp ogd wcc crp inr aptt plt fbc euc lft lfts cmp vbg abg bsl bgl ldh esr ck tsh alt "
    + "ast alp ggt bnp csf lp eeg ecog nihss mrsa vre cpe esbl hiv hcv hbv nfr acd nkda nbm idc picc ngt cvc pca niv hfnc ivc "
    + "svc ctg iup lmp pv pr iv sc po prn bd tds qid ent ir hith ipu met ttp hus dic itp nms rcvs agep sjs luq ruq llq rlq lif "
    + "rif lam sle ra jvp rv lv ef nstemi uo ac ivdu etoh adls adl rach ndis").split(" ");
  var CAPS_MAP = { egfr: "eGFR", hb: "Hb", hba1c: "HbA1c", hcg: "hCG", bhcg: "βhCG", spo2: "SpO2", fio2: "FiO2", pco2: "pCO2",
    po2: "pO2", hco3: "HCO3", pgy: "PGY", na: "Na", mg: "mg", ml: "mL", i: "I", "i'm": "I'm", "i've": "I've", "i'd": "I'd", "i'll": "I'll" };
  CAPS.forEach(function (w) { CAPS_MAP[w] = w.toUpperCase(); });
  var FUNC = Object.create(null);
  "with and for the a an of to in at from but or since who which that was is are were has had have on by".split(" ")
    .forEach(function (w) { FUNC[w] = true; });
  function fixCase(x) {
    x = x.replace(/\b[a-z][a-z0-9']*\b/gi, function (w, off, all) {
      var low = w.toLowerCase();
      if (low === "ph" ) return w;
      // A capital the phone added mid-sentence ("bed 12 With chest pain", "aspirin and Metformin").
      if (off > 0 && /^[A-Z][a-z']+$/.test(w) && !/[.!?:]\s*$/.test(all.slice(0, off)) && low !== "i'm"
        && (FUNC[low] || STARTER_SET[low] || MED[low]
          || (COMMON[low] === 1 && !CAPS_MAP[low] && !PLACE_WORD.test(low) && !NAME_BEFORE.test(all.slice(0, off).trim()) && !/[A-Z][a-z]*\s*$/.test(all.slice(0, off))))) return low;
      if (CAPS_MAP[low] && (w === low || w === w.toUpperCase())) return CAPS_MAP[low];
      if (/^pgy\d$/.test(low)) return low.toUpperCase();
      if (/^v[1-6]$/.test(low)) return low.toUpperCase();
      if (/^g\d+p\d+$/.test(low)) return low.toUpperCase();
      return w;
    });
    return x.replace(/\bph(?= ?\d)/gi, "pH").replace(/\bst(?= (?:elevation|depression|segment|changes))/gi, "ST")
      .replace(/\bt(?= waves?\b| wave inversion)/gi, "T");
  }
  // "hi it's priya the ed rmo" -> "Hi, it's Priya, the ED RMO"
  function tidyIntro(x) {
    x = x.replace(/^(hi|hello|hey|good (?:morning|afternoon|evening))\b,?\s*/i, function (m, g) {
      return g.charAt(0).toUpperCase() + g.slice(1).toLowerCase() + ", ";
    });
    return x.replace(/\b(it'?s|it is|this is|i'?m|i am|my name is|name'?s)\s+([a-z][a-z'-]+)\b(,?)(\s+(?:the|a|an|from|one of)\b)?/i,
      function (m, lead, name, comma, after) {
        if (/^(the|a|an|from|calling|on|one|just|covering|ringing|phoning)$/i.test(name)) return m;
        return lead + " " + name.charAt(0).toUpperCase() + name.slice(1) + (after ? "," + after : comma);
      });
  }
  // Inside a long piece with no punctuation, put a comma where a new part starts ("... thighs, calcium ...").
  var INNER = new RegExp("(?<=[a-z0-9%])\\s+(?=(?:he|she|they)(?:'s| is| was| has| had| can'?t| cannot| looks| now| received| got| also)\\b)", "gi");
  function commas(x) {
    if (/[,;:]/.test(x) || x.split(/\s+/).length < 6) return x;
    x = x.replace(INNER, ", ");
    CUE_RE.lastIndex = 0;
    // A test result or an impression starts a new sentence ("... and swelling. X-ray shows ..."), anything else gets a comma.
    return x.replace(CUE_RE, function (m, off) {
      var before = x.slice(0, off);
      if (!(before.split(/\s+/).length >= 2 && !/[,.]$/.test(before) && !DANGLING.test(before))) return m;
      return /^\s*(?:x-?ray|ct|cxr|ultrasound|mri|echo|ecg|bloods|imaging)\b(?:\s+\w+)?\s+(?:shows?|showed|revealed|demonstrated|confirmed)\b/i.test(x.slice(off)) ? "\u0001" : ", ";
    }).replace(/\u0001(\S)/g, function (m, c) { return ". " + c.toUpperCase(); });
  }
  var NEW_SENTENCE = /^(\d+[- ]?(?:year|yr|yo)|worried|concerned|likely|impression|ddx|plan|exam|i|i'm|i've|i'd|i think|we|we'd|he|she|they|he's|she's|it's|could|can|would|will|please|background|on exam|o\/e|obs|bloods|imaging|ct|echo|x-?ray|known|my|our|there)\b/i;
  var QUESTION = /^((could|can|would|will|should|shall) (you|we|i|someone|somebody|they|he|she|it|\w+ (see|review|come|accept|take|assess|advise))|(is|are|do|does|did) (you|we|it|he|she|they|this|that|there)|what|how|when|where|who|which|any chance)\b/i;
  function tidyBox(list, k) {
    var out = "", prevIdx = -2;
    list.forEach(function (p) {
      var x = commas(fixCase(p.t.trim()));
      if (k === "i") x = tidyIntro(x);
      x = x.replace(/^(?:and|so|but|then)\s+(?=\S)/i, "");   // a piece cut before "and ..." starts cleanly
      var join = out && p.cut && p.idx === prevIdx + 1 && !NEW_SENTENCE.test(x) && !/[!?]$/.test(out)
        && (out.split(/\s+/).length + x.split(/\s+/).length) <= 30;
      if (join) {
        var fw = x.match(/^([A-Z][a-z']*)\b/);
        if (fw && (STARTER_SET[fw[1].toLowerCase()] || (COMMON[fw[1].toLowerCase()] === 1 && !CAPS_MAP[fw[1].toLowerCase()]))) x = x.charAt(0).toLowerCase() + x.slice(1);
        out = out.replace(/[.,]$/, "") + ", " + x.replace(/[.]$/, "");
      } else {
        if (out && !/[.!?]$/.test(out)) out = out.replace(/,$/, "") + (k === "r" && QUESTION.test(lastStart(out)) ? "?" : ".");
        if (!/^.[A-Z]/.test(x)) x = x.charAt(0).toUpperCase() + x.slice(1);   // leave "pH", "eGFR" as they are
        out += (out ? " " : "") + x;
      }
      prevIdx = p.idx;
    });
    if (out && !/[.!?;:]$/.test(out)) out = out.replace(/,$/, "") + (k === "r" && QUESTION.test(lastStart(out)) ? "?" : ".");
    return out;
  }
  function lastStart(out) { var m = out.match(/(?:^|[.!?]\s+)([^.!?]*)$/); return m ? m[1] : out; }

  // ---- Polish: turn dictated shorthand into full sentences, by fixed rules (no AI, nothing sent).
  // Only the user's own words in the boxes; the story they typed stays as it was. Medical words are
  // never changed: we add the small words a sentence needs ("He has", "There is", "who was", "Could you
  // please review him and advise whether ...") and tidy a few shorthand forms ("place in slab").
  function pronouns(story) {
    var t = " " + String(story || "").toLowerCase() + " ";
    var he = (t.match(/\b(man|male|boy|gentleman|gent|he|his|him|he's|husband|father|son)\b/g) || []).length;
    var she = (t.match(/\b(woman|lady|female|girl|she|her|she's|wife|mother|daughter|pregnant|postpartum)\b/g) || []).length;
    if (he > she) return { sub: "he", obj: "him" };
    if (she > he) return { sub: "she", obj: "her" };
    return { sub: "they", obj: "them" };
  }
  var HAS_VERB = /\b(is|are|was|were|has|have|had|be|been|being|shows?|showed|showing|reveals?|revealed|looks?|feels?|seems?|remains?|appears?|presents?|presented|denies|reports?|complains?|smokes|smoked|drinks|lives|takes|uses|needs?|wants?|would|could|can|will|should|did|does|do|got|gets|went|came|fell|hit|says?|said|i'm|i've|i'd|it's|he's|she's|we|i|they|you|lives|walks|mobilises|takes|underwent|started|given|received|tried|attempted)\b|\b\w{3,}ed\b/i;
  var STATE = /^(neurovascularly intact|nv intact|haemodynamically stable|hemodynamically stable|stable|afebrile|febrile|alert|orientated|oriented|confused|drowsy|tachycardic|bradycardic|hypotensive|hypertensive|hypoxic|tachypnoeic|septic|unwell|well|comfortable|independent|clinically \w+|systemically \w+)\b/i;
  function cap(x) { return /^.[A-Z]/.test(x) ? x : x.charAt(0).toUpperCase() + x.slice(1); }
  function polishSentence(x, k, P) {
    var end = (x.match(/[.!?]$/) || ["."])[0];
    x = x.replace(/[.!?]$/, "").trim();
    if (!x) return "";
    var He = cap(P.sub), has = P.sub === "they" ? "have" : "has", is = P.sub === "they" ? "are" : "is";
    // everywhere
    x = x.replace(/\b(\d+)[- ](year|yr)s?[- ]old\b/gi, "$1-year-old")
      .replace(/\b(hit|struck|knocked down) by (car|truck|bus|motorbike|motorcycle|bike|bicycle|vehicle|train|tram|ute|van)\b/gi, "$1 by a $2")
      .replace(/\b(place|placed|put) in (?:a )?(slab|backslab|cast|splint|collar|brace|sling|boot)\b/gi, function (m, v, w) {
        return (/^place$/i.test(v) ? "placement" : v) + " in a " + w; })
      .replace(/\b(now|today|tonight) versus\b/gi, "$1, or")
      .replace(/^(on exam(?:ination)?|o\/e)\s+(?!,)/i, "$1, ");
    if (k === "i") return x + end;
    if (/^\d+-year-old\b/.test(x)) x = "A " + x;
    if (k === "s") {
      x = x.replace(/^(an? \d+-year-old (?:\w+ ){0,2}?(?:man|woman|lady|male|female|boy|girl|gentleman|patient|person))\s+(hit|struck|knocked|found|brought|involved|assaulted|bitten|stabbed|kicked|thrown|ejected|crushed|trapped|transferred|referred)\b/i, "$1 who was $2")
        .replace(/^(an? \d+-year-old (?:\w+ ){0,2}?(?:man|woman|lady|male|female|boy|girl|gentleman|patient|person))\s+(fell|presents|presented|came|collapsed)\b/i, function (m, a, v) {
          return a + " who " + (v.toLowerCase() === "presents" ? "presented" : v); });
      // "... hit by a car left arm pain" -> "... hit by a car, presenting with left arm pain"
      x = x.replace(/(\b(?:car|truck|bus|motorbike|motorcycle|bike|bicycle|vehicle|train|tram|ute|van|fall|home|height|stairs|ladder|roof|horse|assault|work|today|yesterday|overnight|morning|night)\b)\s+(?!(?:and|with|who|which|at|from|in|on|onto|of|while|this|last|yesterday|today)\b)((?:(?:left|right|bilateral|severe|sudden|new|worsening|acute|ongoing|central|lower|upper)\s+)*(?:\w+\s+){0,2}(?:pain|swelling|deformity|injury|injuries|laceration|bleeding|weakness|numbness|headache|bruising|wound|fracture))/i, "$1, presenting with $2");
      return cap(x) + end;
    }
    if (k === "r") {
      x = x.replace(/^(?:please\s+)?review (?:for )?(?:advice|advise)\s+(if|whether|on|re|regarding|about)\b\s*/i, function (m, w) {
        return "Could you please review " + P.obj + " and advise " + (/^(if|whether)$/i.test(w) ? "whether " : "on ");
      }).replace(/^(?:please\s+)?review (?:for|re)\s+/i, "Could you please review " + P.obj + " for ")
        .replace(/^(?:please\s+)?review$/i, "Could you please review " + P.obj)
        .replace(/^(?:advice|advise) (?:on|re|regarding|about|for)\s+/i, "Could I please have your advice on ")
        .replace(/\b(whether|if) (needs|requires|is|has|would|should)\b/gi, function (m, a, v) {
          return "whether " + P.sub + " " + (P.sub === "they" ? ({ needs: "need", requires: "require", is: "are", has: "have" }[v.toLowerCase()] || v) : v); })
        .replace(/,?\s+and consider (?:an? )?(operation|surgery|theatre|fixation|orif|admission|transfer)\b/gi, function (m, w) {
          return ", and whether to consider " + (/^(operation|orif|admission)$/i.test(w) ? (/^(operation|orif|admission)$/i.test(w) && /^[aeio]/i.test(w) ? "an " : "an ") : "") + w; });
      if (/^(could|would|can|will|should|is|are|do|does)\b/i.test(x)) end = "?";
      return cap(x) + end;
    }
    // Background and Assessment: give a subject to sentences that have none.
    if (/^(smokes|drinks|smoked|drank)\b(.*)\bfor (?:the (?:last|past) )?(\d+|many|several|a few) (years|months|decades)$/i.test(x)) {
      x = x.replace(/^(smokes|smoked)\b/i, He + " " + has + " smoked").replace(/^(drinks|drank)\b/i, He + " " + has + " drunk");
    } else if (/^(smokes|drinks|lives|uses|takes|mobilises|walks|denies|reports|complains|works|vapes|injects)\b/i.test(x)) {
      x = He + " " + (P.sub === "they" ? x.replace(/^(\w+?)(e?s)\b/i, "$1").toLowerCase() : x.charAt(0).toLowerCase() + x.slice(1));
    } else if (/^(?:no|nil)(?: significant| relevant| other| known)? (?:background|past|medical|pmhx|pmh|history|comorbidities|medical history|past history|regular medications|medications|allergies)/i.test(x)) {
      x = He + " " + has + " " + x.replace(/^nil\b/i, "no").replace(/^No\b/, "no");
    } else if (STATE.test(x) && !HAS_VERB.test(x.replace(STATE, ""))) {
      x = He + " " + (/\bfor (?:the (?:last|past) )?\d+ (?:hours|days|weeks)\b/i.test(x) ? (P.sub === "they" ? "have" : "has") + " been" : is)
        + " " + x.charAt(0).toLowerCase() + x.slice(1);
    } else if (/^(?:no|nil)\b/i.test(x) && !HAS_VERB.test(x)) {
      var noun = x.replace(/^(?:no|nil)\s+/i, "").split(/\s+(?:and|or|of|in|on|to)\b/)[0];
      x = "There " + (/s$/i.test(noun.split(/\s+/).pop()) ? "are" : "is") + " no " + x.replace(/^(?:no|nil)\s+/i, "");
    } else if (k === "a" && !HAS_VERB.test(x) && x.split(/\s+/).length >= 2 && !/^(hr|bp|rr|sats|spo2|temp|gcs|hb|wcc|crp|lactate|na|k|inr|bsl|bgl|ecg|ct|cxr|x-?ray|ultrasound|mri|echo|bloods|impression|ddx|likely|possible|probable|query|\?)/i.test(x) && !/\d/.test(x)) {
      x = /\b(pain|ache|tenderness to)\b/i.test(x) && !/^(obvious|visible|marked)\b/i.test(x)
        ? He + " " + has + " " + x.charAt(0).toLowerCase() + x.slice(1)
        : "There is " + x.charAt(0).toLowerCase() + x.slice(1);
    }
    return cap(x) + end;
  }
  function polish(box, k, P) {
    if (!box) return box;
    return box.split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map(function (x) { return polishSentence(x, k, P); }).join(" ");
  }

  function sort(story, opts) {
    var out = { i: [], s: [], b: [], a: [], r: [] }, prev = null;
    pieces(story).forEach(function (p, idx) {
      var k = classify(p.t, prev);
      p.idx = idx;
      out[k].push(p);
      prev = k;
    });
    var res = {};
    var P = pronouns(story);
    KEYS.forEach(function (k) { res[k] = tidyBox(out[k], k); if (opts && opts.polish) res[k] = polish(res[k], k, P); });
    return res;
  }


  // ---- Spelling fixer for dictated text (on the phone, no network) -------------------------------
  // The phone's speech engine can't be taught medical words, so it writes near misses ("apixiban"),
  // US spellings ("hemoglobin") or sound-alike English words ("a picks a ban"). We fix them against
  // a medical word list (site/medwords.js plus the guide's own words), and never touch a word on
  // the common-English list (site/words.js). Only the user's own text is changed, never guide text.
  var COMMON = Object.create(null), MED = Object.create(null), SKEL = Object.create(null), MED_LIST = [];
  // Known words are never changed. Medical ones (level 2, e.g. the guide's words) also stop a sound-alike join.
  function addCommon(words, level) { (words || []).forEach(function (w) { w = String(w).toLowerCase(); COMMON[w] = Math.max(COMMON[w] || 0, level || 1); }); }
  function skeleton(w) {
    // How a word sounds, roughly: consonants only, sound-alikes merged ("a picks a ban" = "apixaban").
    w = w.toLowerCase().replace(/[^a-z]/g, "").replace(/ph/g, "f").replace(/x/g, "ks").replace(/ck/g, "k")
      .replace(/c(?=[eiy])/g, "s").replace(/[cq]/g, "k").replace(/z/g, "s");
    return (w.charAt(0) + w.slice(1).replace(/[aeiouyhw]/g, "")).replace(/(.)\1+/g, "$1");
  }
  // Closer than skeleton: vowels kept as one sound ("a pick sabin" = "apixaban").
  function sound(w) {
    return w.toLowerCase().replace(/[^a-z]/g, "").replace(/ph/g, "f").replace(/ck/g, "k").replace(/x/g, "ks")
      .replace(/c(?=[eiy])/g, "s").replace(/[cq]/g, "k").replace(/z/g, "s").replace(/(.)\1+/g, "$1")
      .replace(/[aeiouy]+/g, "a");
  }
  function usVariants(w) {
    // haemoglobin -> hemoglobin, oedema -> edema, catheterise -> catheterize
    var out = [w.replace(/ae/g, "e").replace(/oe/g, "e")];
    if (/is(e|ed|es|ing|ation)$/.test(w)) out.push(w.replace(/is(e|ed|es|ing|ation)$/, "iz$1"));
    return out.filter(function (v) { return v !== w; });
  }
  var US = Object.create(null);
  function addMedical(words, weight, withUS) {
    (words || []).forEach(function (w) {
      w = String(w);
      var low = w.toLowerCase();
      if (!/^[a-z]{4,}$/.test(low)) return;
      if (!MED[low]) {
        MED[low] = { word: low, n: 0 };
        MED_LIST.push(MED[low]);
        if (low.length >= 7) (SKEL[skeleton(low)] = SKEL[skeleton(low)] || []).push(MED[low]);
        if (withUS) usVariants(low).forEach(function (v) { if (v.length >= 5) US[v] = low; });
      }
      MED[low].n += weight || 1;
    });
  }
  // Damerau-Levenshtein distance, giving up past max.
  function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) {
      var low = max + 1;
      for (j = 1; j <= b.length; j++) {
        var c = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        if (d[i][j] < low) low = d[i][j];
      }
      if (low > max) return max + 1;
    }
    return d[a.length][b.length];
  }
  function known(low) { return COMMON[low] || MED[low]; }
  // Different endings of the same word ("ataxic" / "ataxia") are not spelling mistakes.
  var ENDINGS = /^(|s|es|ic|ia|is|y|ies|ed|ing|ive|ion|ions|ous|al|ally|ly|ics|ist)$/;
  function sameStem(a, b) {
    var i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    if (i >= 4 && ENDINGS.test(a.slice(i)) && ENDINGS.test(b.slice(i))) return true;
    // one is the other plus a short ending ("urticarial"), except a missing final e ("creatinin")
    var extra = a.length > b.length ? a.slice(i) : b.slice(i);
    return i === Math.min(a.length, b.length) && extra.length <= 3 && extra !== "e";
  }
  function nearest(low) {
    var max = 1, best = null, bestD = max + 1, tie = false;
    for (var k = 0; k < MED_LIST.length; k++) {
      var m = MED_LIST[k];
      if (sameStem(low, m.word)) continue;
      if (m.word.charAt(0) !== low.charAt(0) && m.word.length < 8) continue;   // short words: first letter must match
      var dd = distance(low, m.word, max);
      if (dd < bestD || (dd === bestD && best && m.n > best.n)) { tie = dd === bestD && best && m.n === best.n; bestD = dd; best = m; }
      else if (dd === bestD && best && m.n === best.n) tie = true;
    }
    return best && bestD <= max && !tie ? best.word : null;
  }
  function keepCase(orig, word) {
    return orig === orig.toUpperCase() && orig.length > 1 ? word.toUpperCase()
      : orig.charAt(0) === orig.charAt(0).toUpperCase() ? word.charAt(0).toUpperCase() + word.slice(1) : word;
  }
  // spell(text) -> { text, fixes: [[heard, fixed], ...] }
  // Mishearings that are real English words, fixed only where the words around them make the meaning clear.
  var PHRASES = [
    [/\b(a|the) (full|four|4|fault|foal|fold|for)(?=[.,]|$| (from|at|on|onto|in|out of|off|down|while|today|yesterday|overnight|this|last|and|with|hip|head|knee|wrist|shoulder|back|leg|arm|mechanical|unwitnessed|witnessed|landing)\b)/gi, "$1 fall"],
    [/\b(neck of|shaft of|head of|fractured|fracture of the|fractured neck of) (female|fema|fama|femme|feemer|for me)\b/gi, "$1 femur"],
    [/\b(female|fema|fama|femme|feemer) (fracture|shaft|head)\b/gi, "femur $2"],
    [/\b(?:and )?intending (of|over|at|to palpation)\b/gi, "and tenderness $1"],
    [/\b(the|left|right|of|proximal|distal|midshaft|mid-shaft|shaft of|neck of|head of|fractured) (humourous|humorous|humerous|humerous|humour us|humor us)\b/gi, "$1 humerus"],
    [/\b(funeral|humoral|humeral|human al|numeral) (fracture|shaft|head|neck|nail)\b/gi, "humeral $2"],
    [/\b(common nude|common nuded|common unit|common united|commonly united|common newted|comminute|comment unity|comma knitted) (midshaft|mid-shaft|distal|proximal|fracture|shaft|humeral|femoral|tibial|radial|intra-articular|displaced)\b/gi, "comminuted $2"],
    [/\b(neurovascular) (intact)\b/gi, "neurovascularly intact"],
    [/\b(intact) (disability|distantly|this tally|distal e|the stately|dist ally)(?: (i|no|know|eye))? (open|closed)\b/gi, "$1 distally. No $4"],
    [/\b(replacement|replacements|prosthesis|arthroplasty|stent|stents|graft|catheter|idc|drain|drains|line|picc|cannula|tube|pacemaker|ppm|icd|nail|plate|screws?|wires?|implant|mesh|shunt) (institute|in city|insitu|in sit you|in situation)\b/gi, "$1 in situ"],
  ];
  // ---- Learning from "Tidy with AI": the word fixes Gemini made ("funeral fracture" -> "humeral
  // fracture") are kept and used offline by spell(). Only safe pairs are kept (learnable()): no digits,
  // short, the fix made of known words with at least one medical word, and a single heard word must not
  // be an everyday word. Sources: this phone's own (localStorage "lvh-learned", app.js) and the shared
  // list site/learned.js (fixes seen on several phones, built by .github/workflows/learn.yml).
  var LEARNED = Object.create(null), LEARNED_RE = null;
  function learnable(pairs) {
    return (pairs || []).filter(function (p) {
      if (!p || p.length !== 2) return false;
      var heard = String(p[0]).toLowerCase().replace(/\s+/g, " ").trim(), fix = String(p[1]).trim();
      if (!heard || !fix || heard === fix.toLowerCase()) return false;
      if (/[^a-z' -]/.test(heard) || /[^A-Za-z' -]/.test(fix)) return false;
      var hw = heard.split(" "), fw = fix.toLowerCase().split(" ");
      if (hw.length > 5 || fw.length > 6 || heard.length > 50 || fix.length > 60) return false;
      if (hw.length === 1 && COMMON[heard]) return false;
      // Never "correct" words that are already right: a heard run made only of medical or guide words stays.
      if (hw.every(function (w) { return MED[w] || COMMON[w] === 2; })) return false;
      if (!fw.every(function (w) { return MED[w] || COMMON[w] || CAPS_MAP[w]; })) return false;
      // A learnt fix is shared with every phone, so it must be a mishearing: it has to sound like what was
      // heard, and may never change side, negation, direction or hypo/hyper.
      if (meaning(heard) !== meaning(fix.toLowerCase())) return false;
      var sh = skeleton(heard.replace(/[ '-]/g, "")), sf = skeleton(fix.replace(/[ '-]/g, "")), max = Math.max(2, Math.floor(sf.length / 3));
      if (distance(sh, sf, max) > max) return false;
      return fw.some(function (w) { return MED[w] || COMMON[w] === 2; });
    }).map(function (p) { return [String(p[0]).toLowerCase().replace(/\s+/g, " ").trim(), String(p[1]).trim()]; });
  }
  var MEANING_RE = /\b(left|right|bilateral|both|no|not|nil|none|non|without|never|denies|negative|positive|increased|decreased|increasing|decreasing|high|low|raised|elevated|upper|lower|above|below|before|after|acute|chronic|anterior|posterior|proximal|distal|open|closed)\b|hypo|hyper/g;
  function meaning(t) { return (t.match(MEANING_RE) || []).sort().join(" "); }
  function addLearned(pairs) {
    learnable(pairs).forEach(function (p) { LEARNED[p[0]] = p[1]; });
    var keys = Object.keys(LEARNED).sort(function (a, b) { return b.length - a.length; });
    LEARNED_RE = keys.length ? new RegExp("\\b(" + keys.map(function (k) {
      return k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
    }).join("|") + ")\\b", "gi") : null;
  }
  function spell(text) {
    text = String(text || "");
    var fixes = [], tokens = [], re = /[A-Za-z][A-Za-z']*/g, m;
    if (LEARNED_RE) {
      text = text.replace(LEARNED_RE, function (whole) {
        var fixed = LEARNED[whole.toLowerCase().replace(/\s+/g, " ")];
        if (!fixed) return whole;
        fixed = keepCase(whole.split(/\s+/)[0], fixed);
        fixes.push([whole, fixed]);
        return fixed;
      });
    }
    PHRASES.forEach(function (ph) {
      text = text.replace(ph[0], function (whole) {
        var fixed = whole.replace(new RegExp(ph[0].source, "i"), ph[1]);
        if (/^[A-Z]/.test(whole)) fixed = fixed.charAt(0).toUpperCase() + fixed.slice(1);
        if (fixed !== whole) fixes.push([whole, fixed]);
        return fixed;
      });
    });
    while ((m = re.exec(text))) tokens.push({ s: m.index, e: m.index + m[0].length, w: m[0] });
    var out = "", pos = 0;
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i], low = t.w.toLowerCase(), done = false;
      // 1. A medical word heard as 2-4 words: "trope onion" -> troponin.
      for (var n = 4; n >= 2 && !done; n--) {
        if (i + n > tokens.length) continue;
        var run = tokens.slice(i, i + n), joined = "", gapOk = true, hasMed = false;
        run.forEach(function (r, k) {
          joined += r.w.toLowerCase();
          if (k && text.slice(run[k - 1].e, r.s) !== " ") gapOk = false;
          if (MED[r.w.toLowerCase()] || (COMMON[r.w.toLowerCase()] === 2)) hasMed = true;   // a real medical word: leave the run
        });
        if (!gapOk || hasMed || joined.length < 7 || /[A-Z]{2}/.test(run.map(function (r) { return r.w; }).join(""))) continue;
        var cands = (SKEL[skeleton(joined)] || []).filter(function (c) {
          return c.word.charAt(0) === joined.charAt(0) && Math.abs(c.word.length - joined.length) <= 3
            && (distance(joined, c.word, 3) <= 3 || sound(joined) === sound(c.word));
        });
        if (cands.length === 1) {
          var heard = text.slice(run[0].s, run[n - 1].e);
          out += text.slice(pos, run[0].s) + keepCase(run[0].w, cands[0].word);
          fixes.push([heard, cands[0].word]);
          pos = run[n - 1].e; i += n - 1; done = true;
        }
      }
      if (done) continue;
      // 2. US spelling of a medical word: hemoglobin -> haemoglobin.
      var fix = US[low] || null;
      // 3. Not a word at all, but close to a medical one: apixiban -> apixaban.
      if (!fix && !known(low) && low.length >= 4 && !(t.w.length <= 5 && t.w === t.w.toUpperCase()) && !/'/.test(low)) fix = nearest(low);
      if (fix && fix !== low) {
        out += text.slice(pos, t.s) + keepCase(t.w, fix);
        fixes.push([t.w, fix]);
        pos = t.e;
      }
    }
    return { text: out + text.slice(pos), fixes: fixes };
  }
  if (root.COMMON_WORDS) addCommon(root.COMMON_WORDS.split(" "));
  if (root.MED_WORDS) addMedical(root.MED_WORDS, 3, true);
  if (root.LEARNED_WORDS) addLearned(root.LEARNED_WORDS);

  var STOP = ("with without from that this have been when where which what will would there their "
    + "they them then than also only into onto over under upon about after before including include "
    + "relevant available possible needing need needed indicated current recent previous prior "
    + "level levels any and the for are not if or of on in to as by eg e.g").split(" ");

  // The words of a guide item worth looking for: abbreviations (2+ capitals or
  // letters with digits, e.g. ECG, HbA1c) and other words of 4+ letters.
  function keyWords(item) {
    return String(item).split(/[^A-Za-z0-9]+/).filter(function (w) {
      if (!w) return false;
      if (STOP.indexOf(w.toLowerCase()) !== -1) return false;
      if (/[A-Z].*[A-Z]/.test(w) || (/[A-Za-z]/.test(w) && /\d/.test(w))) return w.length >= 2;
      return w.length >= 4;
    });
  }

  // A key word counts as mentioned if the text has the same word, a short form of it
  // ("trop" for troponin, "echo" for Echocardiograms), or a longer form of a long word
  // ("cultures" for culture). Abbreviations like CXR only match exactly.
  function mentions(text, word) {
    var key = word.toLowerCase();
    return String(text).toLowerCase().split(/[^a-z0-9]+/).some(function (w) {
      if (!w) return false;
      if (w === key) return true;
      if (w.length >= 4 && /^[a-z]+$/.test(w) && key.indexOf(w) === 0) return true;
      return key.length >= 5 && /^[a-z]+$/.test(key) && w.indexOf(key) === 0;
    });
  }

  function missing(items, text) {
    return (items || []).filter(function (item) {
      var words = keyWords(item);
      return words.length && !words.some(function (w) { return mentions(text || "", w); });
    });
  }

  /* ---------- cleaning up dictated text (on the phone) ----------
   * - spoken punctuation: "full stop", "comma", "question mark", "new line"
   *   ("period" is left alone: it can be clinical, e.g. "last menstrual period")
   * - spoken numbers to digits: "thirty eight point six" -> 38.6,
   *   "one twenty over eighty" -> 120/80, "ninety four percent" -> 94%
   *   (a lone small number like "one" is only changed next to a unit or obs word)
   * - spelled-out letters joined: "E C G" -> ECG; a few common mishears (trope -> trop)
   */
  var SMALL = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
    "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  var TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  // Longest words first, so "eighty" is not read as "eight" + "y".
  var NUM_WORD = "(?:" + SMALL.concat(Object.keys(TENS), ["hundred", "thousand"])
    .sort(function (x, y) { return y.length - x.length; }).join("|") + ")(?![a-z])";
  var NUM_RUN = new RegExp("\\b" + NUM_WORD + "(?:(?:[\\s-]+|\\s+and\\s+)(?:" + NUM_WORD + "|point)\\b)*", "gi");
  var UNIT_AFTER = /^\s*(percent|per cent|%|mg|mcg|g|kg|units?|ml|l|litres?|liters?|mmol|umol|bpm|days?|weeks?|months?|years?|yo|hours?|hrs?|minutes?|mins?|times|over|degrees|am|pm|o'clock)\b/i;
  var WORD_BEFORE = /\b(hr|bp|rr|sats?|temp|gcs|k|na|hb|trop|lactate|crp|wcc|inr|bed|ward|day|stage|grade|pgy|level|room|post-?op day|gravida|para|ews|score)\s*$/i;

  function wordValue(w) {
    var i = SMALL.indexOf(w);
    if (i !== -1) return { v: i, t: i < 10 ? "unit" : "teen" };
    if (TENS[w]) return { v: TENS[w], t: "tens" };
    return { v: w === "hundred" ? 100 : 1000, t: w };
  }

  // Words of one run (no "point") to a number. Handles "one hundred and four",
  // "ninety four", the obs shorthand "one twenty" (= 120) and digit strings ("one one two").
  function wholeNumber(words) {
    var total = 0, cur = 0, last = null;
    words.forEach(function (w) {
      var x = wordValue(w);
      if (x.t === "hundred") cur = (cur || 1) * 100;
      else if (x.t === "thousand") { total += (cur || 1) * 1000; cur = 0; }
      else if (last === "unit" && (x.t === "tens" || x.t === "teen")) cur = cur * 100 + x.v;   // one twenty
      else if (last === "unit" && x.t === "unit") cur = cur * 10 + x.v;                       // one one two
      else if ((last === "tens" || last === "teen") && x.t !== "unit") cur = cur * 100 + x.v;  // nineteen ninety
      else cur += x.v;
      last = x.t;
    });
    return total + cur;
  }

  function spokenNumber(run) {
    var words = run.toLowerCase().replace(/\band\b/g, " ").split(/[\s-]+/).filter(Boolean);
    var p = words.indexOf("point");
    var intWords = p === -1 ? words : words.slice(0, p);
    var decWords = p === -1 ? [] : words.slice(p + 1);
    if (!intWords.length || intWords.indexOf("point") !== -1) return null;
    if (decWords.some(function (w) { var i = SMALL.indexOf(w); return i === -1 || i > 9; })) return null;
    var n = String(wholeNumber(intWords));
    if (decWords.length) n += "." + decWords.map(function (w) { return SMALL.indexOf(w); }).join("");
    return { text: n, words: intWords.length + (decWords.length ? decWords.length + 1 : 0) };
  }

  var MISHEARS = [
    [/\btropes\b/gi, "trops"], [/\btrope\b/gi, "trop"],
    [/\bsat's\b/gi, "sats"], [/\bsatts\b/gi, "sats"],
  ];

  // ---- For "Tidy with AI": the only text that ever leaves the phone, and only when the user taps Send
  // after seeing it. scrub() removes identifiers (titled names, MRNs and long numbers, dates of birth,
  // mobile numbers, emails); api/tidy.js removes them again. newNumbers() lists numbers in the AI's
  // answer that weren't in the story, so the user is told to check them.
  var SCRUB = [
    /\b(?:[Mm]r|[Mm]rs|[Mm]s|Miss|[Mm]x|MR|MRS|MS)\.?\s+[A-Z][a-z'-]+(?:\s+[A-Z][a-z'-]+)?/g,
    /\b(?:mrn|urn|mrn number|medical record number|record number)\s*(?:is|:|number)?\s*[a-z]?\d{4,10}\b/gi,
    /\b\d{6,10}\b/g,
    /\b(?:dob|date of birth|born on|born)\s*(?:is|:)?\s*\d{1,2}[\/.\- ]\d{1,2}[\/.\- ]\d{2,4}\b/gi,
    /\b\d{1,2}[\/.]\d{1,2}[\/.](?:19|20)\d{2}\b/g,
    /(?:\+?61\s?|0)4\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g,
    /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g
  ];
  function scrub(text) {
    var removed = [];
    text = String(text || "");
    SCRUB.forEach(function (re) {
      text = text.replace(re, function (m) { removed.push(m); return "[removed]"; });
    });
    return { text: text, removed: removed };
  }
  function numbersIn(t) {
    return (String(t || "").match(/\d+(?:\.\d+)?/g) || []);
  }
  function newNumbers(story, boxes) {
    var have = Object.create(null);
    numbersIn(clean(story)).concat(numbersIn(story)).forEach(function (n) { have[n] = true; });
    var out = [];
    KEYS.forEach(function (k) {
      numbersIn(boxes[k]).forEach(function (n) { if (!have[n] && out.indexOf(n) === -1) out.push(n); });
    });
    return out;
  }

  function clean(text) {
    var t = String(text || "");
    // spoken punctuation
    t = t.replace(/[ \t]*\b(new (line|paragraph)|next line)\b[ \t,.]*/gi, "\n")
      .replace(/[ \t]*\bfull stop\b/gi, ".")
      .replace(/[ \t]*\bquestion mark\b/gi, "?")
      .replace(/[ \t]*\bcomma\b/gi, ",")
      .replace(/([.?!])(?=[A-Za-z])/g, "$1 ")
      .replace(/([.?!]\s+|\n\s*|^\s*)([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
    // spoken numbers
    t = t.replace(NUM_RUN, function (run, offset, whole) {
      var n = spokenNumber(run);
      if (!n) return run;
      var after = whole.slice(offset + run.length), before = whole.slice(0, offset);
      var big = n.words > 1 || Number(n.text) >= 10;
      if (!big && !UNIT_AFTER.test(after) && !WORD_BEFORE.test(before)) return run;
      return n.text;
    });
    t = t.replace(/(\d)\s+over\s+(\d)/gi, "$1/$2")
      .replace(/(\d)\s*(percent|per cent)\b/gi, "$1%");
    // spelled-out capitals: "E C G" -> "ECG"
    t = t.replace(/\b[A-Z](?: [A-Z]\b){1,4}/g, function (m) { return m.replace(/ /g, ""); });
    MISHEARS.forEach(function (m) { t = t.replace(m[0], m[1]); });
    return t;
  }

  root.ISBAR = { learnable: learnable, addLearned: addLearned, scrub: scrub, newNumbers: newNumbers, sort: sort, missing: missing, sentences: sentences, keyWords: keyWords, clean: clean,
    spell: spell, addMedical: addMedical, addCommon: addCommon };
})(typeof window !== "undefined" ? window : globalThis);
