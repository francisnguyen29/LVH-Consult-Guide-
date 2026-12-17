/**
 * Zero-cost, zero-AI correction notifier for "LVH Consult Guide: report a correction (Responses)".
 *
 * Replaces any paid AI scheduled task. Runs free inside Google Sheets forever:
 *   1. Open the Responses Google Sheet -> Extensions -> Apps Script.
 *   2. Paste this file, set NOTIFY_EMAIL below to the current JMO maintainer(s), and click Save.
 *   3. Left sidebar -> Triggers (clock icon) -> Add Trigger:
 *        Function: onFormSubmit
 *        Event source: From spreadsheet
 *        Event type: On form submit
 *      Save and approve once.
 */

var NOTIFY_EMAIL = "lvhconsultguide@gmail.com, francisnguyen29@gmail.com"; // comma-separated emails allowed
var GUIDE_JSON_URL = "https://lvh-consult-guide.vercel.app/data/guide.json";
var DRIVE_DOC_URL = "https://drive.google.com/file/d/1azyiwWv6TG8F8QMOVBx5d8PVb4TnA756/view";

function onFormSubmit(e) {
  var sheet = (e && e.range) ? e.range.getSheet() : SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  var row = (e && e.range) ? e.range.getRow() : sheet.getLastRow();
  var vals = sheet.getRange(row, 1, 1, 5).getValues()[0];
  var timestamp = vals[0], page = String(vals[1] || "General").trim();
  var report = String(vals[2] || "").trim(), reporter = String(vals[3] || "Anonymous").trim();

  var currentText = lookupCurrentLines_(page);
  var subject = "[LVH Consult Guide] Correction reported: " + page;
  var body = [
    "A JMO submitted a correction report.",
    "",
    "Page:      " + page,
    "Reported:  " + timestamp,
    "From:      " + (reporter || "Anonymous"),
    "",
    "What they reported:",
    report,
    "",
    "What the live site currently shows for this page:",
    currentText,
    "",
    "---",
    "1. If the Word guide needs updating, edit it here (next Monday's 06:00 sync publishes it,",
    "   or run Actions -> Weekly sync -> Run workflow on GitHub to publish in 2 minutes):",
    "   " + DRIVE_DOC_URL,
    "",
    "2. Track or mark resolved in the Responses Sheet (row " + row + "):",
    "   " + SpreadsheetApp.getActiveSpreadsheet().getUrl()
  ].join("\n");

  MailApp.sendEmail(NOTIFY_EMAIL, subject, body);
  // Record status in column F so maintainers can see it was notified.
  sheet.getRange(row, 6, 1, 2).setValues([["Notified", "Email sent " + Utilities.formatDate(new Date(), "Australia/Sydney", "yyyy-MM-dd HH:mm")]]);
}

function lookupCurrentLines_(page) {
  try {
    var res = UrlFetchApp.fetch(GUIDE_JSON_URL, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return "(Could not fetch live guide.json)";
    var guide = JSON.parse(res.getContentText());
    var low = page.toLowerCase();
    var spec = (guide.specialties || []).filter(function (s) {
      return s.name.toLowerCase() === low || s.id === low;
    })[0];
    if (!spec) return "(General / non-specialty page)";
    var out = [], c = spec.contacts || {};
    [["inHours", "In hours"], ["afterHours", "After hours"], ["pathway", "eMR / pathway"]].forEach(function (pair) {
      var b = c[pair[0]];
      if (b && b.lines && b.lines.length) {
        out.push((b.label || pair[1]) + ":");
        b.lines.forEach(function (l) { out.push("  - " + l); });
      }
    });
    return out.join("\n") || "(No contact lines)";
  } catch (err) {
    return "(Lookup error: " + err + ")";
  }
}
