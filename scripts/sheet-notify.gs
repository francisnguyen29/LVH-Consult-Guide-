/**
 * Zero-cost correction notifier + optional free-tier Gemini triage for
 * "LVH Consult Guide: report a correction (Responses)".
 *
 * Runs free inside Google Sheets forever (human-in-the-loop: never auto-edits the .docx):
 *   1. Open the Responses Google Sheet -> Extensions -> Apps Script.
 *   2. Paste this file, check NOTIFY_EMAIL below, and click Save.
 *   3. (Optional, $0 free tier) Add your Gemini API key for automatic triage & suggested edits:
 *        - Get a free key at https://aistudio.google.com/apikey (no billing card needed).
 *        - In Apps Script: Project Settings (gear icon) -> Script Properties -> Add script property:
 *            Property: GEMINI_API_KEY
 *            Value:    <your free API key>
 *      If GEMINI_API_KEY is not set (or ever hits a limit), the script still sends the normal email.
 *   4. Left sidebar -> Triggers (clock icon) -> Add Trigger:
 *        Function:     onFormSubmit
 *        Event source: From spreadsheet
 *        Event type:   On form submit
 *      Save and approve once.
 *
 * Columns are found by their header, so adding a question to the Form (e.g. a screenshot upload)
 * doesn't break anything. Status and note go in columns headed "Triage status" and "Triage note"
 * (added at the right if missing). Uploaded screenshots are listed in the email as Drive links.
 */

var NOTIFY_EMAIL = "lvhconsultguide@gmail.com, francisnguyen29@gmail.com"; // comma-separated emails allowed
var GUIDE_JSON_URL = "https://lvh-consult-guide.vercel.app/data/guide.json";
var DRIVE_DOC_URL = "https://drive.google.com/file/d/1azyiwWv6TG8F8QMOVBx5d8PVb4TnA756/view";
var GEMINI_MODEL = "gemini-3.8-flash"; // free-tier model; update here if Google rotates model IDs

function onFormSubmit(e) {
  var sheet = (e && e.range) ? e.range.getSheet() : SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  var row = (e && e.range) ? e.range.getRow() : sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h || "").trim(); });
  var vals = sheet.getRange(row, 1, 1, lastCol).getValues()[0];
  function col_(re, fallback) {
    for (var i = 0; i < headers.length; i++) if (re.test(headers[i])) return i;
    return fallback;
  }
  function val_(re, fallback) { var i = col_(re, fallback); return i == null || i < 0 ? "" : vals[i]; }
  // The first four Form columns never move (new questions are added to the right).
  var timestamp = vals[0];
  var page = String(vals[1] || "General").trim();
  var report = String(vals[2] || "").trim();
  var reporter = String(vals[3] || "Anonymous").trim();
  // A file-upload question saves Drive links, comma-separated.
  var shots = String(val_(/screenshot|upload|image|photo|picture|file/i, -1) || "").split(/\s*,\s*/).filter(String);

  var live = lookupCurrentSpec_(page);
  var triage = triageWithGemini_(page, report, live.fullText);

  var status = triage ? triage.category : "Notified";
  var subjectPrefix = triage ? "[" + triage.category + "] " : "";
  var subject = "[LVH Consult Guide] " + subjectPrefix + page;

  var lines = [
    "A JMO submitted a correction report.",
    "",
    "Page:      " + page,
    "Reported:  " + timestamp,
    "From:      " + (reporter || "Anonymous"),
    "",
    "What they reported:",
    report,
    ""
  ];
  if (shots.length) {
    lines.push("Screenshots (in the Form's Drive folder):");
    shots.forEach(function (u) { lines.push("  " + u); });
    lines.push("");
  }

  if (triage) {
    lines.push("Suggested triage (Gemini — review before editing):");
    lines.push("  Category: " + triage.category);
    lines.push("  Summary:  " + triage.summary);
    if (triage.before || triage.after) {
      lines.push("  Before:   " + (triage.before || "(new line)"));
      lines.push("  After:    " + (triage.after || "(remove / clarify)"));
    }
    if (triage.action) {
      lines.push("  Next:     " + triage.action);
    }
    lines.push("");
  }

  lines.push("What the live site currently shows for this page:");
  lines.push(live.contactsText);
  lines.push("");
  lines.push("---");
  lines.push("1. If the Word guide needs updating, edit it here (next Monday's 06:00 sync publishes it,");
  lines.push("   or run Actions -> Weekly sync -> Run workflow on GitHub to publish in 2 minutes):");
  lines.push("   " + DRIVE_DOC_URL);
  lines.push("");
  lines.push("2. Track or mark resolved in the Responses Sheet (row " + row + "):");
  lines.push("   " + SpreadsheetApp.getActiveSpreadsheet().getUrl());

  MailApp.sendEmail(NOTIFY_EMAIL, subject, lines.join("\n"));

  var stamp = Utilities.formatDate(new Date(), "Australia/Sydney", "yyyy-MM-dd HH:mm");
  var note = triage ? (triage.summary + " (" + stamp + ")") : ("Email sent " + stamp);
  var sc = col_(/^triage status$|^status$/i, -1), nc = col_(/^triage note$|^note$/i, -1);
  if (sc < 0) { sc = lastCol; sheet.getRange(1, sc + 1).setValue("Triage status"); lastCol++; }
  if (nc < 0) { nc = lastCol; sheet.getRange(1, nc + 1).setValue("Triage note"); }
  sheet.getRange(row, sc + 1).setValue(status);
  sheet.getRange(row, nc + 1).setValue(note);
}

function triageWithGemini_(page, report, currentText) {
  var apiKey = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY");
  if (!apiKey || !report) return null;

  var systemPrompt = [
    "You triage user correction reports for the Liverpool Hospital JMO Consult Guide.",
    "Compare the user's report against the live page text and respond with ONLY valid JSON:",
    "{",
    '  "category": "Content update" | "App bug" | "Already fixed" | "Needs clarification",',
    '  "summary": "one short plain-English sentence",',
    '  "before": "exact current line from the live page if a Word doc line should change, else empty string",',
    '  "after": "exact suggested replacement line for the Word doc if clearly specified, else empty string",',
    '  "action": "brief suggested next step for the RMO maintainer (e.g. verify number with registrar before editing .docx)"',
    "}",
    "Never invent phone numbers or clinical facts not stated in the report or live text."
  ].join("\n");

  var userPrompt = [
    "Page: " + page,
    "User report: " + report,
    "",
    "Live guide text for this page:",
    currentText
  ].join("\n");

  try {
    var res = UrlFetchApp.fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "post",
      contentType: "application/json",
      headers: { "x-goog-api-key": apiKey.trim() },
      payload: JSON.stringify({
        model: GEMINI_MODEL,
        system_instruction: systemPrompt,
        input: userPrompt,
        response_mime_type: "application/json"
      }),
      muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 200) return null;

    var data = JSON.parse(res.getContentText());
    var text = extractInteractionText_(data);
    if (!text) return null;
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    var parsed = JSON.parse(text);
    if (!parsed || !parsed.category) return null;
    return {
      category: String(parsed.category || "Notified"),
      summary: String(parsed.summary || ""),
      before: String(parsed.before || ""),
      after: String(parsed.after || ""),
      action: String(parsed.action || "")
    };
  } catch (err) {
    return null; // Never block the notification email if Gemini fails or quota is reached
  }
}

function extractInteractionText_(data) {
  if (!data) return "";
  if (Array.isArray(data.steps)) {
    for (var i = data.steps.length - 1; i >= 0; i--) {
      var step = data.steps[i];
      if (step && step.type === "model_output" && Array.isArray(step.content)) {
        var parts = step.content.filter(function (c) { return c && c.type === "text" && c.text; })
          .map(function (c) { return c.text; });
        if (parts.length) return parts.join("\n");
      }
    }
  }
  if (Array.isArray(data.outputs)) {
    for (var j = data.outputs.length - 1; j >= 0; j--) {
      if (data.outputs[j] && data.outputs[j].text) return data.outputs[j].text;
    }
  }
  return "";
}

function lookupCurrentSpec_(page) {
  try {
    var res = UrlFetchApp.fetch(GUIDE_JSON_URL, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) {
      return { contactsText: "(Could not fetch live guide.json)", fullText: "(Could not fetch live guide.json)" };
    }
    var guide = JSON.parse(res.getContentText());
    var low = page.toLowerCase();
    var spec = (guide.specialties || []).filter(function (s) {
      return s.name.toLowerCase() === low || s.id === low;
    })[0];
    if (!spec) {
      return { contactsText: "(General / non-specialty page)", fullText: "(General / non-specialty page)" };
    }

    var contactLines = [], c = spec.contacts || {};
    [["inHours", "In hours"], ["afterHours", "After hours"], ["pathway", "eMR / pathway"]].forEach(function (pair) {
      var b = c[pair[0]];
      if (b && b.lines && b.lines.length) {
        contactLines.push((b.label || pair[1]) + ":");
        b.lines.forEach(function (l) { contactLines.push("  - " + l); });
      }
    });
    (c.extra || []).forEach(function (b) {
      if (b && b.lines && b.lines.length) {
        contactLines.push((b.label || "Other") + ":");
        b.lines.forEach(function (l) { contactLines.push("  - " + l); });
      }
    });

    var fullLines = contactLines.slice();
    if (spec.notes && spec.notes.length) {
      fullLines.push("Notes:");
      spec.notes.forEach(function (n) { fullLines.push("  - " + n); });
    }
    (spec.sections || []).forEach(function (sec) {
      fullLines.push(sec.title + ":");
      (sec.items || []).forEach(function (it) { fullLines.push("  - " + it); });
      (sec.notes || []).forEach(function (n) { fullLines.push("  * " + n); });
    });

    return {
      contactsText: contactLines.join("\n") || "(No contact lines)",
      fullText: fullLines.join("\n") || "(No content)"
    };
  } catch (err) {
    return { contactsText: "(Lookup error: " + err + ")", fullText: "(Lookup error: " + err + ")" };
  }
}
