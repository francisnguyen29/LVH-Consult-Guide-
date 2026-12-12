"""Convert the Consult & Referral Guide .docx into data/guide.json.

Usage:
    python converter/convert.py GUIDE.docx data/guide.json [--modified ISO8601]

The parser is driven by heading styles (Heading 1 / Heading 2), not by line
positions. Text is reproduced verbatim apart from redaction (see redact.py).
Anything it cannot classify is kept in an "Other" section or in notes: no
text is ever dropped silently.
"""
import argparse
import datetime as dt
import json
import re
import sys
from pathlib import Path

import docx
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph

sys.path.insert(0, str(Path(__file__).parent))
from redact import Redactor  # noqa: E402

GROUP_MARKERS = {
    "MEDICAL": "medical",
    "SURGICAL": "surgical",
    "CRITICAL CARE": "critical",
    "OTHER": "other",
}

# Matched by prefix, case-insensitive, because the guide adds suffixes
# such as "Before contacting (requesting a consult)".
SECTION_KINDS = [
    ("define the consult", "define"),
    ("before calling", "history"),
    ("examination", "exam"),
    ("results", "results"),
    ("urgent issues", "urgent"),
]
STANDARD_KINDS = [k for _, k in SECTION_KINDS]

REFER_H1 = "making a good consult"
INDEX_H1 = "specialty index"
RESOURCES_H2 = "resources"

_MD_ESCAPE = re.compile(r"\\([\\`*_{}\[\]()#+\-.!<>|])")


_INVISIBLE = re.compile("[\u200b\u200c\u200d\u2060\ufeff\u00ad]")


def clean(text):
    text = _MD_ESCAPE.sub(r"\1", text)
    text = _INVISIBLE.sub("", text)
    text = text.replace("\u00a0", " ").replace("\t", " ")
    return re.sub(r"[ ]{2,}", " ", text).strip()


def slugify(name):
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s or "section"


def heading_level(p):
    style = (p.style.name if p.style is not None else "") or ""
    m = re.match(r"heading\s*(\d)", style, re.I)
    if m:
        return int(m.group(1))
    if style.lower() == "title":
        return 0
    # Fallback: explicit outline level on the paragraph.
    ppr = p._p.pPr
    if ppr is not None:
        lvl = ppr.find(qn("w:outlineLvl"))
        if lvl is not None:
            return int(lvl.get(qn("w:val"))) + 1
    return None


# ---- raw XML reading ----------------------------------------------------
# Word files can wrap content in content controls (w:sdt), smart tags, custom
# XML, hyperlinks, fields or nested tables. Reading the XML directly means none
# of that text is skipped.
W_P, W_TBL, W_TR, W_TC = qn("w:p"), qn("w:tbl"), qn("w:tr"), qn("w:tc")
_WRAPPERS = {qn("w:sdt"), qn("w:sdtContent"), qn("w:customXml"), qn("w:smartTag"),
             qn("w:ins"), qn("w:hyperlink"), qn("w:fldSimple")}
_SKIP = {qn("w:del"), qn("w:moveFrom"), qn("w:instrText"), qn("w:delText"),
         qn("w:sdtPr"), qn("w:sdtEndPr"), qn("w:pPr"), qn("w:rPr"), qn("w:tblPr"),
         qn("w:trPr"), qn("w:tcPr"), qn("w:tblGrid")}


def para_text(p_el):
    """All visible text of a paragraph, with line breaks as \\n."""
    out = []

    def walk(el):
        for ch in el:
            tag = ch.tag
            if tag in _SKIP:
                continue
            if tag == qn("w:t"):
                out.append(ch.text or "")
            elif tag == qn("w:tab"):
                out.append(" ")
            elif tag in (qn("w:br"), qn("w:cr")):
                out.append("\n")
            elif tag == W_P:          # a paragraph inside a text box
                walk(ch)
                out.append("\n")
            else:
                walk(ch)
    walk(p_el)
    return "".join(out)


def _children(el, wanted):
    """Direct children with a wanted tag, looking through wrapper elements."""
    for ch in el:
        if ch.tag in wanted:
            yield ch
        elif ch.tag in _WRAPPERS:
            yield from _children(ch, wanted)


def cell_lines(tc):
    """One entry per paragraph and per line break (nested tables included)."""
    lines = []
    for el in _children(tc, {W_P, W_TBL}):
        if el.tag == W_P:
            pieces = para_text(el).split("\n")
        else:
            pieces = [x for row in table_rows(el) for cell in row for x in cell]
        for piece in pieces:
            piece = clean(piece)
            if piece:
                lines.append(piece)
    return lines


def table_rows(tbl):
    rows = []
    for tr in _children(tbl, {W_TR}):
        cells = [cell_lines(tc) for tc in _children(tr, {W_TC})]
        cells = [c for c in cells if c]  # empty / merged-continuation cells
        if cells:
            rows.append(cells)
    return rows


def _unwrap_layout_table(rows, tbl):
    """A one-cell table that only holds another table: use the inner one."""
    tcs = [tc for tr in _children(tbl, {W_TR}) for tc in _children(tr, {W_TC})]
    if len(tcs) == 1:
        inner = list(_children(tcs[0], {W_TBL}))
        if len(inner) == 1 and not any(clean(para_text(p)) for p in _children(tcs[0], {W_P})):
            return table_rows(inner[0])
    return rows


def iter_blocks(document):
    """Yield ("h", level, text) | ("p", None, text) | ("table", None, rows)."""
    for child in _children(document.element.body, {W_P, W_TBL}):
        if child.tag == W_P:
            p = Paragraph(child, document)
            level = heading_level(p)
            for piece in para_text(child).split("\n"):
                text = clean(piece)
                if not text:
                    continue
                if level is not None:
                    yield ("h", level, text)
                    break  # a heading is one block even if it has line breaks
                yield ("p", None, text)
        else:
            yield ("table", None, _unwrap_layout_table(table_rows(child), child))


def section_kind(title):
    t = title.lower()
    for prefix, kind in SECTION_KINDS:
        if t.startswith(prefix):
            return kind
    return "other"


def looks_like_contacts(rows):
    labels = [(r[0][0] if r and r[0] else "").lower() for r in rows]
    return any(l.startswith(("in hours", "after hours")) for l in labels)


def is_footnote(text):
    return text.startswith("*")


class Builder:
    def __init__(self, redactor):
        self.r = redactor
        self.title = None
        self.refer = {"sections": [], "isbar": []}
        self.index = {}
        self.specialties = []
        self.resources = []
        self.preamble = []
        self.mode = "preamble"
        self.cur = None        # current specialty
        self.sec = None        # current section dict (refer or specialty)
        self.index_group = None
        self.pending_group = None

    # -- helpers ---------------------------------------------------------
    def _new_specialty(self, name):
        sid = base = slugify(name)
        n = 2
        while any(s["id"] == sid for s in self.specialties):
            sid = f"{base}-{n}"
            n += 1
        self.cur = {
            "id": sid,
            "name": name,
            "group": self.pending_group,
            "contacts": {"inHours": None, "afterHours": None, "pathway": None, "extra": []},
            "sections": [],
            "notes": [],
        }
        self.pending_group = None
        self.sec = None
        self.specialties.append(self.cur)

    def _contacts_table(self, rows):
        c = self.cur["contacts"]
        for cells in rows:
            first = list(cells[0]) if cells else []
            label = first.pop(0) if first else ""
            while first and first[0].startswith("("):   # "In hours" / "(0830-1700)"
                label += " " + first.pop(0)
            lines = [self.r(x) for x in first + [x for cell in cells[1:] for x in cell]]
            lines = [x for x in lines if x]
            entry = {"label": self.r(label), "lines": lines}
            low = label.lower()
            if low.startswith("in hours") and c["inHours"] is None:
                c["inHours"] = entry
            elif low.startswith("after hours") and c["afterHours"] is None:
                c["afterHours"] = entry
            elif (low.startswith("emr") or "pathway" in low) and c["pathway"] is None:
                c["pathway"] = entry
            else:
                c["extra"].append(entry)

    def _other_table_into_section(self, rows):
        """A table we don't recognise: keep every cell as text."""
        target = self.sec if self.sec is not None else self._other_section()
        for cells in rows:
            text = " — ".join(" ".join(cell) for cell in cells if cell)
            if text:
                target["items"].append(self.r(text))

    def _other_section(self):
        sec = {"title": "Other", "kind": "other", "items": [], "notes": []}
        self.cur["sections"].append(sec)
        self.sec = sec
        return sec

    # -- block handlers --------------------------------------------------
    def heading(self, level, text):
        low = text.lower()
        if level <= 1:
            if level == 0 or (self.title is None and self.mode == "preamble" and text.isupper()):
                self.title = text
                return
            if low == REFER_H1:
                self.mode, self.sec = "refer", None
                return
            if low == INDEX_H1:
                self.mode = "index"
                return
            self.mode = "specialty"
            self._new_specialty(self.r(text))
            return

        # level 2+ headings
        if self.mode == "refer":
            kind = "isbar" if low.startswith("isbar") else "refer"
            self.sec = {"title": text, "kind": kind, "items": []}
            self.refer["sections"].append(self.sec)
        elif self.mode == "index":
            self.index_group = text
            self.index.setdefault(text, [])
        elif self.mode in ("specialty", "resources"):
            if low == RESOURCES_H2:
                self.mode, self.sec = "resources", None
                return
            if self.mode == "resources":
                # A heading after Resources but before a new H1: keep it.
                self.resources.append(text)
                return
            self.sec = {"title": self.r(text), "kind": section_kind(text), "items": [], "notes": []}
            self.cur["sections"].append(self.sec)
        else:
            self.preamble.append(text)

    def paragraph(self, text, next_block):
        if self.mode in ("specialty", "resources", "index") and text.upper() in GROUP_MARKERS \
                and next_block is not None and next_block[0] == "h" and next_block[1] <= 1:
            self.pending_group = GROUP_MARKERS[text.upper()]
            return
        if self.mode == "preamble":
            if self.title is None:
                self.title = text
            else:
                self.preamble.append(text)
        elif self.mode == "refer":
            if self.sec is None:
                self.sec = {"title": "Other", "kind": "refer", "items": []}
                self.refer["sections"].append(self.sec)
            self.sec["items"].append(self.r(text))
        elif self.mode == "index":
            self.index.setdefault(self.index_group or "", []).append(text)
        elif self.mode == "resources":
            self.resources.append(text)
        elif self.mode == "specialty":
            text = self.r(text)
            if self.sec is None:
                self.cur["notes"].append(text)
            elif is_footnote(text):
                self.sec["notes"].append(text)
            else:
                self.sec["items"].append(text)

    def table(self, rows):
        if self.mode == "refer" and self.sec is not None and self.sec["kind"] == "isbar":
            for cells in rows:
                head = " ".join(cells[0]) if cells else ""
                body = [self.r(x) for cell in cells[1:] for x in cell]
                m = re.match(r"^\s*([A-Z])\s*[—–-]\s*(.+)$", head)
                letter, label = (m.group(1), m.group(2).strip()) if m else (head[:1], head)
                self.refer["isbar"].append({"letter": letter, "label": label, "lines": body})
            return
        if self.mode == "specialty":
            no_contacts = all(v is None for k, v in self.cur["contacts"].items() if k != "extra")
            if no_contacts and (self.sec is None or looks_like_contacts(rows)):
                self._contacts_table(rows)
            else:
                self._other_table_into_section(rows)
            return
        if self.mode == "refer":
            target = self.sec or {"title": "Other", "kind": "refer", "items": []}
            if self.sec is None:
                self.refer["sections"].append(target)
                self.sec = target
            for cells in rows:
                target["items"].append(self.r(" — ".join(" ".join(c) for c in cells if c)))
            return
        # Tables elsewhere (preamble/resources) are kept as text.
        dest = self.resources if self.mode == "resources" else self.preamble
        for cells in rows:
            dest.append(" — ".join(" ".join(c) for c in cells if c))


def convert(docx_path, source_modified=None, redactor=None, report=None):
    redactor = redactor or Redactor()
    document = docx.Document(str(docx_path))
    blocks = list(iter_blocks(document))
    b = Builder(redactor)
    log = {}
    for i, (kind, level, payload) in enumerate(blocks):
        nxt = blocks[i + 1] if i + 1 < len(blocks) else None
        if kind == "h":
            b.heading(level, payload)
        elif kind == "p":
            b.paragraph(payload, nxt)
        else:
            b.table(payload)
        if b.cur is not None:
            key = b.cur["id"]
            if kind == "h":
                desc = f"Heading {level}: {payload[:70]}"
            elif kind == "p":
                desc = f"paragraph: {payload[:70]}"
            else:
                desc = f"table, {len(payload)} rows: " + " | ".join(
                    (r[0][0][:30] if r and r[0] else "?") for r in payload[:4])
            log.setdefault(key, []).append(desc)

    for s in b.specialties:
        if s["group"] is None:
            s["group"] = "other"
            s["groupMissing"] = True  # surfaced by the guards

    data = {
        "title": redactor(b.title or ""),
        "source_modified": source_modified,
        "synced_at": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "howToRefer": b.refer,
        "specialties": b.specialties,
        "resources": [redactor(x) for x in b.resources],
        "preamble": [redactor(x) for x in b.preamble],
        "index": {k: [redactor(x) for x in v] for k, v in b.index.items()},
    }
    if report is not None:
        for s_ in b.specialties:
            c = s_["contacts"]
            if not (c["inHours"] and c["inHours"]["lines"]) or not (c["afterHours"] and c["afterHours"]["lines"]):
                report.append(f"### {s_['name']}: what the converter saw\n")
                # Blocks logged under the previous specialty belong to the run up to this heading.
                report.extend(f"- {d}" for d in log.get(s_["id"], [])[:25])
                report.append("")
    return data


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("docx")
    ap.add_argument("out")
    ap.add_argument("--modified", help="Drive modifiedTime (ISO 8601)")
    ap.add_argument("--redactions", help="path to redactions.yml")
    ap.add_argument("--report", help="write a structure report for specialties without contacts")
    a = ap.parse_args(argv)
    from redact import load_names
    red = Redactor(load_names(a.redactions)) if a.redactions else Redactor()
    report = []
    data = convert(a.docx, a.modified, red, report)
    if a.report:
        Path(a.report).write_text("\n".join(report), encoding="utf-8")
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {out}: {len(data['specialties'])} specialties")


if __name__ == "__main__":
    main()
