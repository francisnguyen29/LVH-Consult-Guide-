"""Describe what changed between two guide.json files.

Usage:
    python converter/summarise.py OLD.json NEW.json [--changelog CHANGELOG.md]

Prints "NO_CHANGE" if only the sync timestamp differs; otherwise prints a
commit-message body and, with --changelog, adds it to the top of CHANGELOG.md.

With --write OUT, saves NEW to OUT with a "changes" block the app shows as
"What changed": which specialties' contact lines were added or removed in this
sync. When nothing changed, the previous sync's "changes" block is kept.
"""
import argparse
import datetime as dt
import json
import sys
from pathlib import Path
from zoneinfo import ZoneInfo

SYDNEY = ZoneInfo("Australia/Sydney")
IGNORED = {"synced_at", "changes"}


def sydney_today():
    return dt.datetime.now(SYDNEY).date()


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


BLOCKS = (("inHours", "In hours"), ("afterHours", "After hours"), ("pathway", "eMR / pathway"))


def _contact_lines(s):
    c = s.get("contacts", {})
    out = []
    for key, title in BLOCKS:
        out += [f"{title}: {line}" for line in (c.get(key) or {}).get("lines", [])]
    for e in c.get("extra") or []:
        out += [f"{e.get('label') or 'Other'}: {line}" for line in e.get("lines", [])]
    return out


def changes(old, new, today=None):
    """What the app shows under "What changed". None for a first sync."""
    if old is None:
        return None
    old_specs = {s["id"]: s for s in old.get("specialties", [])}
    new_specs = {s["id"]: s for s in new.get("specialties", [])}
    contacts = []
    for i, s in new_specs.items():
        if i in old_specs and s["contacts"] != old_specs[i]["contacts"]:
            before, after = _contact_lines(old_specs[i]), _contact_lines(s)
            contacts.append({
                "id": i, "name": s["name"],
                "added": [l for l in after if l not in before],
                "removed": [l for l in before if l not in after],
            })
    return {
        "date": (today or sydney_today()).isoformat(),
        "added": [s["name"] for i, s in new_specs.items() if i not in old_specs],
        "removed": [s["name"] for i, s in old_specs.items() if i not in new_specs],
        "contacts": contacts,
        "other": [s["name"] for i, s in new_specs.items()
                  if i in old_specs and s["contacts"] == old_specs[i]["contacts"]
                  and _strip(s) != _strip(old_specs[i])],
    }


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("old")
    ap.add_argument("new")
    ap.add_argument("--changelog")
    ap.add_argument("--write", help="save NEW here, with the 'changes' block added")
    a = ap.parse_args(argv)
    old = json.loads(Path(a.old).read_text(encoding="utf-8")) if Path(a.old).exists() else None
    new = json.loads(Path(a.new).read_text(encoding="utf-8"))
    body = summarise(old, new)
    if a.write:
        ch = (old or {}).get("changes") if body is None else changes(old, new)
        out = dict(new)
        out.pop("changes", None)
        if ch:
            out["changes"] = ch
        Path(a.write).write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if body is None:
        print("NO_CHANGE")
        return 0
    print(body)
    if a.changelog:
        p = Path(a.changelog)
        existing = p.read_text(encoding="utf-8") if p.exists() else "# Changelog\n"
        today = sydney_today().isoformat()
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
