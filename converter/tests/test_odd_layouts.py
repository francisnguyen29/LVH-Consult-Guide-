"""Word layouts that hid the contacts table from the first converter.

Each case reshapes one synthetic specialty's contacts table the way Word
sometimes stores it, then checks the converter still finds in-hours and
after-hours lines.
"""
import copy

import docx
from docx.oxml.ns import qn

from conftest import build_guide
from convert import convert


def _text(el):
    return "".join(el.xpath(".//w:t/text()")).strip()


def _h1_table(body, name):
    """Return the contacts table that follows the H1 called `name`."""
    found = False
    for el in body.iterchildren():
        if el.tag == qn("w:p") and _text(el) == name:
            found = True
        elif found and el.tag == qn("w:tbl"):
            return el
    raise AssertionError(name)


def _wrap(el, *tags):
    """Wrap `el` in nested elements, outermost first, in its own place."""
    parent, idx = el.getparent(), el.getparent().index(el)
    outer = inner = el.makeelement(qn(tags[0]), {})
    for t in tags[1:]:
        child = inner.makeelement(qn(t), {})
        inner.append(child)
        inner = child
    parent.remove(el)
    inner.append(el)
    parent.insert(idx, outer)


def _odd_guide(path):
    build_guide(path)
    doc = docx.Document(str(path))
    body = doc.element.body

    # 0: table inside a content control.
    _wrap(_h1_table(body, "Generic 0"), "w:sdt", "w:sdtContent")

    # 1: zero-width space in the label, label runs inside a smart tag.
    t = _h1_table(body, "Generic 1")
    first_p = t.find(".//" + qn("w:p"))
    for r in first_p.findall(qn("w:r")):
        _wrap(r, "w:smartTag")
    t_el = first_p.find(".//" + qn("w:t"))
    t_el.text = "In​ hours (24 hours)"

    # 2: contacts table nested inside a one-cell layout table.
    t = _h1_table(body, "Generic 2")
    parent, idx = t.getparent(), t.getparent().index(t)
    outer = docx.Document().add_table(rows=1, cols=1)._tbl
    cell = outer.find(".//" + qn("w:tc"))
    parent.remove(t)
    cell.insert(len(cell) - 1, t)
    parent.insert(idx, outer)

    # 3: contacts table placed after the first H2 instead of before it.
    t = _h1_table(body, "Generic 3")
    nxt = t.getnext()
    while _text(nxt) != "Define the consult":
        nxt = nxt.getnext()
    t.getparent().remove(t)
    nxt.addnext(t)

    # 4: text split across a tracked deletion and insertion.
    t = _h1_table(body, "Generic 4")
    value_p = t.findall(".//" + qn("w:tc"))[1].find(qn("w:p"))
    run = value_p.find(qn("w:r"))
    deleted = copy.deepcopy(run)
    deleted.find(qn("w:t")).tag = qn("w:delText")
    deleted.find(qn("w:delText")).text = "OLD NUMBER "
    dele = value_p.makeelement(qn("w:del"), {})
    dele.append(deleted)
    run.addprevious(dele)
    _wrap(run, "w:ins")

    doc.save(str(path))
    return path


def test_odd_layouts_still_find_contacts(tmp_path):
    guide = convert(_odd_guide(tmp_path / "odd.docx"))
    by_name = {s["name"]: s for s in guide["specialties"]}
    for i in range(5):
        s = by_name[f"Generic {i}"]
        assert s["contacts"]["inHours"], (i, s["contacts"])
        assert s["contacts"]["afterHours"], (i, s["contacts"])
        assert [x["kind"] for x in s["sections"]][:5] == [
            "define", "history", "exam", "results", "urgent"], i
    assert by_name["Generic 1"]["contacts"]["inHours"]["label"] == "In hours (24 hours)"
    assert by_name["Generic 4"]["contacts"]["inHours"]["lines"] == ["All requests: SD 2004"]


def test_report_lists_specialties_without_contacts(tmp_path):
    path = build_guide(tmp_path / "g.docx")
    doc = docx.Document(str(path))
    t = _h1_table(doc.element.body, "Generic 5")
    t.getparent().remove(t)
    doc.save(str(path))
    report = []
    convert(path, report=report)
    text = "\n".join(report)
    assert "Generic 5" in text and "Heading 2: Define the consult" in text
    assert "Generic 6" not in text
