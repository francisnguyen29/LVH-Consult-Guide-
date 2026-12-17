"""Redaction: runs on every string before anything is written.

- Named individuals are replaced with a role. The real names live in the
  repository secret REDACTIONS_YML (so they never appear in the public repo);
  converter/redactions.yml has the same format and can hold extra entries.
- Phone numbers are left exactly as written: the 04 numbers in the guide are
  hospital-issued phones, not personal mobiles (confirmed by Francis).
"""
import os
import re
from pathlib import Path

try:
    import yaml
except ImportError:  # allows guards.py / phones.py to run without pip packages when no YAML map is used
    yaml = None

DEFAULT_MAP = Path(__file__).with_name("redactions.yml")


def _fallback_parse(text):
    names, cur_name = [], None
    for raw in (text or "").splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line or line == "names:":
            continue
        m_name = re.match(r"^-\s*name:\s*(.+)$", line)
        if m_name:
            cur_name = m_name.group(1).strip().strip("'\"")
            continue
        m_role = re.match(r"^role:\s*(.+)$", line)
        if m_role and cur_name:
            role = m_role.group(1).strip().strip("'\"")
            if cur_name and role:
                names.append((cur_name, role))
            cur_name = None
    return names


def parse_names(text):
    if yaml is None:
        return _fallback_parse(text)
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

    def people(self, text):
        for pat, role in self._name_res:
            text = pat.sub(role, text)
        return text

    def __call__(self, text):
        return self.people(text)
