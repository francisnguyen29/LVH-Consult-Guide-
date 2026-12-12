"""Tappable phone numbers.

Rule (confirmed by Francis): every number starting with 8 can be dialled.
- A 5-digit extension starting with 8 (also after "SD") gets EXT_PREFIX in
  front and is dialled as a Sydney (02) number: 86636 -> tel:0287386636.
- An 8-digit number that already starts with EXT_PREFIX just gets 02 in front.
- Everything else (pagers 4xxxx/5xxxx, 4-digit speed dials, 2222) stays plain.

site/app.js has the same rule; both are checked against tests/tel_cases.json.
"""
import re

EXT_PREFIX = "873"

_TOKEN = re.compile(r"(?<!\d)(" + EXT_PREFIX + r"\d{5}|8\d{4})(?!\d)")


def tel_for(number: str):
    """Return the tel: URI for a bare digit string, or None if it isn't tappable."""
    if len(number) == 5 and number.startswith("8"):
        return "tel:02" + EXT_PREFIX + number
    if len(number) == 8 and number.startswith(EXT_PREFIX):
        return "tel:02" + number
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
