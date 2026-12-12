"""Redaction: runs on every string before anything is written.

- Australian mobile numbers are removed together with the separator next to
  them ("SD 2875 / 0400000001" -> "SD 2875"; "0400000002 or Switch > ..." ->
  "Switch > ..."). A line left with no number becomes "... via Switch".
- Named individuals are replaced with a role. The real names live in the
  repository secret REDACTIONS_YML (so they never appear in the public repo);
  converter/redactions.yml has the same format and can hold extra entries.
- Extensions, pagers, speed dials, 2222 and "Switch" are left alone.
"""
import os
import re
from pathlib import Path

import yaml

# 04xx xxx xxx, 04xxxxxxxx, +61 4xx xxx xxx, 61 4..., any spacing between digits.
MOBILE = r"(?<![\d+])(?:\+\s?61|61|0)\s?4(?:[\s-]?\d){8}(?!\d)"
_SEP = r"(?:\s*/\s*|\s+or\s+)"

_RULES = [
    re.compile(_SEP + MOBILE, re.I),         # "SD 2875 / 04..."  "x or 04..."
    re.compile(MOBILE + _SEP, re.I),         # "04... / SD 2875"  "04... or Switch"
    re.compile(r"\s*" + MOBILE, re.I),       # bare
]

# Used by the leak check: anything that still looks like a mobile.
LEAK_PATTERNS = [
    re.compile(r"04\d{2}\s?\d{3}\s?\d{3}"),
    re.compile(r"\+?61\s?4"),
    re.compile(MOBILE),
]

DEFAULT_MAP = Path(__file__).with_name("redactions.yml")


def parse_names(text):
    data = yaml.safe_load(text or "") or {}
    names = []
    for entry in data.get("names") or []:
        name = str(entry.get("name") or "").strip()
        role = str(entry.get("role") or "").strip()
        if name and role:
            names.append((name, role))
    return names


def load_names(path=DEFAULT_MAP, env="REDACTIONS_YML"):
    """Names from the committed file plus the private list in $REDACTIONS_YML."""
    names = parse_names(Path(path).read_text(encoding="utf-8")) if path and Path(path).exists() else []
    return names + parse_names(os.environ.get(env, ""))


def _name_pattern(name):
    words = [re.escape(w) for w in name.split()]
    return re.compile(r"\b" + r"\s+".join(words) + r"\b", re.I)


class Redactor:
    def __init__(self, names=None):
        self.names = load_names() if names is None else names
        self._name_res = [(_name_pattern(n), r) for n, r in self.names]

    def mobiles(self, text):
        removed = False
        for rule in _RULES:
            text, n = rule.subn("", text)
            removed = removed or n > 0
        if removed:
            text = re.sub(r"[ \t]{2,}", " ", text).strip()
            text = re.sub(r"\s*/\s*$", "", text)
            if not re.search(r"\d{4,}", text) and not re.search(r"switch", text, re.I):
                if not text:
                    text = "via Switch"
                elif text.endswith(":"):
                    text += " via Switch"
                else:
                    text += ": via Switch"
        return text

    def people(self, text):
        for pat, role in self._name_res:
            text = pat.sub(role, text)
        return text

    def __call__(self, text):
        return self.people(self.mobiles(text))
