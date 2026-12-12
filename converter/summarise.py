"""Describe what changed between two guide.json files.

Usage:
    python converter/summarise.py OLD.json NEW.json [--changelog CHANGELOG.md]

Prints "NO_CHANGE" if only the sync timestamp differs; otherwise prints a
commit-message body and, with --changelog, adds it to the top of CHANGELOG.md.
"""
import argparse
import datetime as dt
import json
import sys
from pathlib import Path

IGNORED = {"synced_at"}


def _strip(d):
    return {k: v for k, v in d.items() if k not in IGNORED}


def summarise(old, new):
    if old is not None and _strip(old) == _strip(new):
        return None
    old_specs = {s["id"]: s for s in (old or {}).get("specialties", [])}
    new_specs = {s["id"]: s for s in new.get("specialties", [])}
    added = [new_specs[i]["name"] for i in new_specs if i not in old_specs]
    removed = [old_specs[i]["name"] for i in old_specs if i not in new_specs]
    contacts = [new_specs[i]["name"] for i in new_specs
                if i in old_specs and new_specs[i]["contacts"] != old_specs[i]["contacts"]]
    content = [new_specs[i]["name"] for i in new_specs
               if i in old_specs and new_specs[i]["contacts"] == old_specs[i]["contacts"]
               and new_specs[i] != old_specs[i]]
    lines = []
    if old is None:
        lines.append(f"First sync: {len(new_specs)} specialties.")
    if added:
        lines.append("Specialties added: " + ", ".join(added))
    if removed:
        lines.append("Specialties removed: " + ", ".join(removed))
    if contacts:
        lines.append("Contacts changed: " + ", ".join(contacts))
    if content:
        lines.append("Other content changed: " + ", ".join(content))
    if old is not None and _strip(old)["howToRefer"] != new["howToRefer"]:
        lines.append("How to refer page changed")
    if not lines:
        lines.append("Minor changes (dates, resources or index only)")
    return "\n".join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("old")
    ap.add_argument("new")
    ap.add_argument("--changelog")
    a = ap.parse_args(argv)
    old = json.loads(Path(a.old).read_text(encoding="utf-8")) if Path(a.old).exists() else None
    new = json.loads(Path(a.new).read_text(encoding="utf-8"))
    body = summarise(old, new)
    if body is None:
        print("NO_CHANGE")
        return 0
    print(body)
    if a.changelog:
        p = Path(a.changelog)
        existing = p.read_text(encoding="utf-8") if p.exists() else "# Changelog\n"
        today = dt.date.today().isoformat()
        src = new.get("source_modified") or "unknown"
        entry = f"## {today} (guide edited {src[:10]})\n\n" + "\n".join(f"- {l}" for l in body.splitlines()) + "\n\n"
        i = existing.find("\n## ")
        if i == -1:
            updated = existing.rstrip("\n") + "\n\n" + entry
        else:
            updated = existing[: i + 1] + entry + existing[i + 1:]
        p.write_text(updated.rstrip("\n") + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
