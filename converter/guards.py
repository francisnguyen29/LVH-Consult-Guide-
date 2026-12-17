"""Checks that must pass before a sync is published.

Usage:
    python converter/guards.py NEW.json [--previous OLD.json] [--site DIR] [--allow-big-drop]

Exits 0 if everything passes. Otherwise prints "GUARD FAILED: <reason>" lines
and exits 1. The first reason is used as the GitHub issue title.
"""
import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from redact import load_names  # noqa: E402

STANDARD_KINDS = ["define", "history", "exam", "results", "urgent"]
MIN_SPECIALTIES = 30
MAX_DROP = 3
SIZE_TOLERANCE = 0.40
REFER_SECTIONS = ["before contacting", "isbar", "close the loop", "urgent versus routine"]
TEXT_SUFFIXES = {".html", ".js", ".css", ".json", ".webmanifest", ".txt", ".md", ".svg"}


def is_drug_approvals(s):
    return s["id"].startswith("drug-approval")


def _norm(name):
    return "".join(ch for ch in name.lower() if ch.isalnum())


def leak_reasons(text, names, where):
    out = []
    low = text.lower()
    for name, _ in names:
        if name.lower() in low:
            out.append(f"Leak check: redacted name '{name}' found in {where}")
    return out


def contact_lines(s):
    """Every contact line of a specialty, with the block label it sits under."""
    c = s.get("contacts", {})
    blocks = [c.get(k) for k in ("inHours", "afterHours", "pathway")] + list(c.get("extra") or [])
    return [(b.get("label") or "", line) for b in blocks if b for line in b.get("lines", [])]


HOURS_RE = re.compile(r"(\d{2})(\d{2})\s*[-–—]\s*(\d{2})(\d{2})")
DIGIT_RUN = re.compile(r"(?<![\d+])(\+?\d[\d ]*\d)(?![\d])")
SHORT_NUM = re.compile(r"\b(\d{4,5})\b")


def _one_digit_apart(a, b):
    return len(a) == len(b) and sum(x != y for x, y in zip(a, b)) == 1


def _number_problem(run):
    """Why a run of digits can't be a phone, extension, pager or speed dial, or None if it's fine."""
    run = run.strip()
    d = run.replace(" ", "")
    if d.startswith("+"):
        return None if d.startswith("+614") and len(d) == 12 else "odd +61 number"
    if d.startswith("04"):
        return None if len(d) == 10 else f"mobile with {len(d)} digits"
    if d.startswith("02") and len(d) > 5:
        return None if len(d) == 10 else f"02 landline with {len(d)} digits"
    if d.startswith("873") and len(d) > 5:
        return None if len(d) == 8 else f"873 landline with {len(d)} digits"
    if len(d) <= 5 or all(len(x) <= 5 for x in run.split()):
        return None                        # extensions, pagers, speed dials, times, or several of them
    if len(d) == 8 and d.startswith("873"):
        return None
    if len(d) == 10 and d.startswith("0"):
        return None                        # full landline
    return f"{len(d)}-digit number"


def content_checks(specs):
    """Checks on the wording itself. Returns (failures, warnings).

    Failures stop the sync, so the site keeps the last good copy: an in-hours time the
    app can't read, or a number that can't be a real phone or extension.
    Warnings are reported but don't stop it (the author's own punctuation or possible near-miss).
    """
    fails, warns = [], []
    for s in specs:
        c = s.get("contacts") or {}
        label = (c.get("inHours") or {}).get("label") or ""
        if re.search(r"\d", label) and not re.search(r"24\s*h", label, re.I):
            # Guard against 5-digit typos like 0830-17000 before matching HHMM-HHMM.
            bad_token = re.search(r"\d{5,}", label)
            m = None if bad_token else HOURS_RE.search(label)
            if not m:
                fails.append(f"{s['name']}: can't read the in-hours times '{label}' (expected e.g. 0800-1700)")
            else:
                h1, m1, h2, m2 = map(int, m.groups())
                if h1 > 24 or h2 > 24 or m1 > 59 or m2 > 59:
                    fails.append(f"{s['name']}: in-hours times '{label}' aren't real times")
        in_nums = {n for line in (c.get("inHours") or {}).get("lines", []) for n in SHORT_NUM.findall(line)}
        for line in (c.get("afterHours") or {}).get("lines", []):
            if "as above" in line.lower():
                for n in SHORT_NUM.findall(line):
                    if n not in in_nums:
                        close = sorted(x for x in in_nums if _one_digit_apart(n, x))
                        if close:
                            warns.append(f"{s['name']}: after-hours says 'as above' with '{n}', "
                                         f"which isn't in in-hours (did you mean '{close[0]}'?)")
        for lbl, line in contact_lines(s):
            for run in DIGIT_RUN.findall(line):
                why = _number_problem(run)
                if why:
                    fails.append(f"{s['name']}: '{run.strip()}' looks like a mistyped number ({why}) in '{line}'")
            if line.count("(") != line.count(")") or line.count("[") != line.count("]"):
                warns.append(f"{s['name']}: unbalanced brackets in '{line}'")
    return fails, warns


def check(new, previous=None, new_text=None, prev_size=None, site_dir=None,
          allow_big_drop=False, names=None):
    names = load_names() if names is None else names
    reasons = []
    specs = new.get("specialties", [])

    if len(specs) < MIN_SPECIALTIES:
        reasons.append(f"Only {len(specs)} specialties found (need at least {MIN_SPECIALTIES})")

    for s in specs:
        c = s.get("contacts", {})
        if not (c.get("inHours") or {}).get("lines"):
            reasons.append(f"{s['name']}: no in-hours contact")
        if not (c.get("afterHours") or {}).get("lines"):
            reasons.append(f"{s['name']}: no after-hours contact")
        if s.get("groupMissing"):
            reasons.append(f"{s['name']}: no MEDICAL/SURGICAL/CRITICAL CARE/Other marker line above it")
        if not is_drug_approvals(s):
            kinds = {}
            for sec in s.get("sections", []):
                kinds.setdefault(sec["kind"], []).extend(sec["items"])
            for k in STANDARD_KINDS:
                if k not in kinds:
                    reasons.append(f"{s['name']}: missing standard section '{k}'")
                elif not kinds[k]:
                    reasons.append(f"{s['name']}: standard section '{k}' is empty")

    fails, _ = content_checks(specs)
    reasons += fails

    refer = new.get("howToRefer", {})
    titles = [sec["title"].lower() for sec in refer.get("sections", [])]
    for want in REFER_SECTIONS:
        if not any(t.startswith(want) for t in titles):
            reasons.append(f"How to refer: missing section '{want}'")
    if len(refer.get("isbar", [])) != 5:
        reasons.append(f"How to refer: ISBAR has {len(refer.get('isbar', []))} rows (expected 5)")

    if previous:
        old = {s["id"]: s["name"] for s in previous.get("specialties", [])}
        now = {s["id"] for s in specs}
        removed = [old[i] for i in old if i not in now]
        if len(removed) > MAX_DROP and not allow_big_drop:
            reasons.append(f"{len(removed)} specialties disappeared ({', '.join(removed)}); "
                           f"run the sync by hand with 'allow big drop' if this is intended")
        index_names = {_norm(n) for items in new.get("index", {}).values() for n in items}
        for name in removed:
            if _norm(name) in index_names:
                reasons.append(f"'{name}' disappeared but is still listed in the Specialty index (possible misparse)")

    if new_text is None:
        new_text = json.dumps(new, ensure_ascii=False)
    if prev_size:
        size = len(new_text.encode("utf-8"))
        if abs(size - prev_size) > SIZE_TOLERANCE * prev_size:
            reasons.append(f"guide.json size changed from {prev_size} to {size} bytes (more than ±40%)")

    reasons += leak_reasons(new_text, names, "guide.json")
    if site_dir:
        for f in sorted(Path(site_dir).rglob("*")):
            if f.is_file() and f.suffix in TEXT_SUFFIXES:
                reasons += leak_reasons(f.read_text(encoding="utf-8", errors="ignore"), names, str(f))
    return reasons


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("new")
    ap.add_argument("--previous")
    ap.add_argument("--site")
    ap.add_argument("--allow-big-drop", action="store_true")
    a = ap.parse_args(argv)
    new_text = Path(a.new).read_text(encoding="utf-8")
    prev = prev_size = None
    if a.previous and Path(a.previous).exists():
        prev_bytes = Path(a.previous).read_bytes()
        prev, prev_size = json.loads(prev_bytes), len(prev_bytes)
    new = json.loads(new_text)
    reasons = check(new, prev, new_text, prev_size, a.site, a.allow_big_drop)
    for w in content_checks(new.get("specialties", []))[1]:
        print(f"GUARD WARNING: {w}")
    for r in reasons:
        print(f"GUARD FAILED: {r}")
    if reasons:
        return 1
    print("All guards passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
