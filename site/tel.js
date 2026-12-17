/* Tappable phone numbers: the same rule as converter/phones.py.
 * - A 5-digit number starting with 8 gets EXT_PREFIX in front and is dialled
 *   as a Sydney (02) number: 86636 -> tel:0287386636. An 8-digit number already
 *   starting with EXT_PREFIX just gets 02 in front.
 * - Hospital mobiles (04xx xxx xxx, or +61 4xx xxx xxx) are dialled as written.
 * - Everything else (pagers, 4-digit speed dials, 2222) stays text.
 * Both versions are tested against converter/tests/tel_cases.json.
 */
(function (root) {
  "use strict";
  function make(prefix) {
    var re = new RegExp(
      "(^|[^0-9+])(" +
        "\\+61\\s?4[0-9]{2}(?:\\s?[0-9]){6}" +
        "|04[0-9]{2}(?:\\s?[0-9]){6}" +
        "|\\(02\\)\\s?" + prefix + "[0-9]\\s?[0-9]{4}" +
        "|02\\s?" + prefix + "[0-9]\\s?[0-9]{4}" +
        "|" + prefix + "[0-9]\\s?[0-9]{4}" +
        "|8[0-9]{4}" +
      ")(?![0-9])", "g");
    function telFor(num) {
      var d = num.replace(/[\s()]/g, "");
      if (d.indexOf("+61") === 0 && d.length === 12) return "tel:" + d;
      if (d.indexOf("04") === 0 && d.length === 10) return "tel:" + d;
      if (d.length === 5 && d.charAt(0) === "8") return "tel:02" + prefix + d;
      if (d.length === 8 && d.indexOf(prefix) === 0) return "tel:02" + d;
      if (d.length === 10 && d.indexOf("02" + prefix) === 0) return "tel:" + d;
      return null;
    }
    function splitLine(line) {
      var parts = [], pos = 0, m;
      re.lastIndex = 0;
      while ((m = re.exec(line))) {
        var start = m.index + m[1].length, num = m[2], tel = telFor(num);
        if (!tel) continue;
        if (start > pos) parts.push({ text: line.slice(pos, start) });
        parts.push({ text: num, tel: tel });
        pos = start + num.length;
      }
      if (pos < line.length) parts.push({ text: line.slice(pos) });
      return parts;
    }
    return { telFor: telFor, splitLine: splitLine };
  }
  var cfg = root.APP_CONFIG || {};
  root.ConsultTel = make(cfg.EXT_PREFIX || "873");
  root.ConsultTel.make = make;
})(typeof window !== "undefined" ? window : globalThis);
