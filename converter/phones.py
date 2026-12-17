"""Tappable phone numbers.

Rules (confirmed by Francis):
- A 5-digit extension starting with 8 (also after "SD") gets EXT_PREFIX in
  front and is dialled as a Sydney (02) number: 86636 -> tel:0287386636.
- An 8-digit number that already starts with EXT_PREFIX just gets 02 in front.
- Hospital mobiles (04xx xxx xxx, with or without spaces, or +61 4xx xxx xxx)
  are dialled as written: "0412 345 678" -> tel:0412345678.
- Everything else (pagers 4xxxx/5xxxx, 4-digit speed dials, 2222) stays plain.

site/tel.js has the same rule; both are checked against tests/tel_cases.json.
"""
import re

EXT_PREFIX = "873"

_TOKEN = re.compile(
    r"(?<![\d+])("
    r"\+61\s?4\d{2}(?:\s?\d){6}"                 # +61 4xx xxx xxx
    r"|04\d{2}(?:\s?\d){6}"                      # 04xx xxx xxx / 04xxxxxxxx
    r"|\(02\)\s?" + EXT_PREFIX + r"\d\s?\d{4}"   # (02) 8738 6636 / (02) 87386636
    r"|02\s?" + EXT_PREFIX + r"\d\s?\d{4}"       # 02 8738 6636 / 0287386636
    r"|" + EXT_PREFIX + r"\d\s?\d{4}"            # 8738 6636 / 87386636
    r"|8\d{4}"                                   # 8xxxx extension
    r")(?!\d)"
)


def tel_for(number: str):
    """Return the tel: URI for a number as written, or None if it isn't tappable."""
    digits = re.sub(r"[\s()]", "", number)
    if digits.startswith("+61") and len(digits) == 12:
        return "tel:" + digits
    if digits.startswith("04") and len(digits) == 10:
        return "tel:" + digits
    if len(digits) == 5 and digits.startswith("8"):
        return "tel:02" + EXT_PREFIX + digits
    if len(digits) == 8 and digits.startswith(EXT_PREFIX):
        return "tel:02" + digits
    if len(digits) == 10 and digits.startswith("02" + EXT_PREFIX):
        return "tel:" + digits
    return None


def split_line(line: str):
    """Split a contact line into [{"text": ..., "tel": ...}] parts.

    Text is never changed; only tappable numbers get a "tel" key.
    """
    parts, pos = [], 0
    for m in _TOKEN.finditer(line):
        tel = tel_for(m.group(1))
        if not tel:
            continue
        if m.start() > pos:
            parts.append({"text": line[pos:m.start()]})
        parts.append({"text": m.group(1), "tel": tel})
        pos = m.end()
    if pos < len(line):
        parts.append({"text": line[pos:]})
    return parts
