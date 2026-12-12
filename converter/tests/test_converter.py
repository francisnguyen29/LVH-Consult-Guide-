import json
from pathlib import Path

import pytest

from conftest import FAKE_NAMES, build_guide
from convert import convert
from guards import check
from phones import split_line, tel_for
from redact import Redactor
from summarise import summarise

TEL_CASES = json.loads((Path(__file__).with_name("tel_cases.json")).read_text(encoding="utf-8"))


def by_id(data, sid):
    return next(s for s in data["specialties"] if s["id"] == sid)


# ---------- redaction ----------------------------------------------------

@pytest.mark.parametrize("raw,expected", [
    ("Trauma (0700-1530): SD 2875 / 0400000001", "Trauma (0700-1530): SD 2875"),
    ("Ward Consults: SD 2100 / 0400 000 005", "Ward Consults: SD 2100"),
    ("0400000002 or Switch > On-call AT", "Switch > On-call AT"),
    ("Massive Transfusion Protocol: 0400000003", "Massive Transfusion Protocol: via Switch"),
    ("Community AT: +61 407 662 141", "Community AT: via Switch"),
    ("0412345678", "via Switch"),
    ("SD 2617/ 0400000004", "SD 2617"),
    ("Ward Consults: 49459", "Ward Consults: 49459"),
    ("Stroke Call*: 2222", "Stroke Call*: 2222"),
    ("Birthing: 86636 / 86635", "Birthing: 86636 / 86635"),
])
def test_mobile_redaction(raw, expected):
    assert Redactor([])(raw) == expected


def test_name_redaction():
    r = Redactor(FAKE_NAMES)
    assert r("(Mon-Wed) Alex  Fakename: SD 2794") == "(Mon-Wed) Test Consultant (Mon–Wed): SD 2794"
    assert r("sam notreal") == "Test Consultant (Thu–Sun)"


def test_names_come_from_file_and_secret(tmp_path, monkeypatch):
    from redact import DEFAULT_MAP, load_names
    assert load_names(DEFAULT_MAP, env="NO_SUCH_VAR") == []  # the public file holds no real names
    f = tmp_path / "r.yml"
    f.write_text("names:\n  - name: Pat Public\n    role: Role A\n")
    monkeypatch.setenv("REDACTIONS_YML", "names:\n  - name: Alex Fakename\n    role: Role B\n")
    assert load_names(f) == [("Pat Public", "Role A"), ("Alex Fakename", "Role B")]


# ---------- tel rule -----------------------------------------------------

@pytest.mark.parametrize("case", TEL_CASES, ids=[c["line"] for c in TEL_CASES])
def test_tel_rule(case):
    parts = split_line(case["line"])
    assert "".join(p["text"] for p in parts) == case["line"]  # text untouched
    assert [p["tel"] for p in parts if "tel" in p] == case["tels"]


def test_tel_for():
    assert tel_for("86636") == "tel:0287386636"
    assert tel_for("49459") is None
    assert tel_for("2875") is None


# ---------- conversion ---------------------------------------------------

def test_structure(guide_docx, redactor):
    data = convert(guide_docx, "2026-12-10T00:38:48Z", redactor)
    assert data["source_modified"] == "2026-12-10T00:38:48Z"
    assert len(data["specialties"]) == 32
    assert [s["kind"] for s in data["howToRefer"]["sections"]] == ["refer", "isbar", "refer", "refer"]
    isbar = data["howToRefer"]["isbar"]
    assert [r["letter"] for r in isbar] == list("ISBAR")
    assert isbar[0]["label"] == "Identify"
    assert isbar[0]["lines"] == ["“Hi, I’m [name].”", "“Story or MRN?”"]

    t = by_id(data, "testology")
    assert t["group"] == "medical"
    assert t["contacts"]["inHours"]["label"] == "In hours (0830-1700)"
    assert t["contacts"]["inHours"]["lines"] == [
        "Ward Consults: SD 2875", "ED Consults: 49999",
        "Liverpool Consults: via Switch", "Birthing: 86636 / 86635"]
    assert t["contacts"]["afterHours"]["lines"] == ["Switch > On-call Test Registrar"]
    assert [s["kind"] for s in t["sections"]] == ["define", "history", "exam", "results", "urgent"]
    assert t["notes"] == ["*Note: Head and Neck is also known as Testing"]
    results = t["sections"][3]
    assert results["notes"] == ["***Urine MCS: fresh sample"]
    assert "***Urine MCS: fresh sample" not in results["items"]

    assert by_id(data, "generic-2")["group"] == "critical"


def test_soft_breaks_split_into_lines(guide_docx, redactor):
    data = convert(guide_docx, None, redactor)
    lines = by_id(data, "fake-surgery")["contacts"]["inHours"]["lines"]
    assert lines == ["All requests: SD 2171", "Trauma: via Switch"]


def test_unknown_content_is_kept(guide_docx, redactor):
    data = convert(guide_docx, None, redactor)
    fs = by_id(data, "fake-surgery")
    extra = fs["sections"][-1]
    assert extra == {"title": "Other things to organise", "kind": "other",
                     "items": ["Organise the thing"], "notes": []}


def test_drug_approvals_and_resources(guide_docx, redactor):
    data = convert(guide_docx, None, redactor)
    da = by_id(data, "drug-approvals")
    assert [s["title"] for s in da["sections"]] == ["When is an IPU approval needed?", "How to apply"]
    assert da["contacts"]["inHours"]["lines"] == [
        "(Mon-Wed) Test Consultant (Mon–Wed): SD 2794", "(Thur-Sun) Test Consultant (Thu–Sun): SD 2790"]
    assert data["resources"] == ["1. “Consults & Referrals” — Somewhere JMO Central"]


def test_no_leaks_in_output(guide_docx, redactor):
    text = json.dumps(convert(guide_docx, None, redactor), ensure_ascii=False)
    for bad in ["0412", "0498765432", "0411111111", "+61", "Fakename", "Notreal"]:
        assert bad not in text


# ---------- guards -------------------------------------------------------

def test_guards_pass_on_good_output(guide_docx, redactor):
    data = convert(guide_docx, None, redactor)
    assert check(data, data, names=FAKE_NAMES) == []


def test_guard_too_few_specialties(tmp_path, redactor):
    data = convert(build_guide(tmp_path / "g.docx", n_generic=10), None, redactor)
    assert any("specialties found" in r for r in check(data, names=FAKE_NAMES))


def test_guard_big_drop_needs_manual_run(tmp_path, redactor):
    old = convert(build_guide(tmp_path / "a.docx", n_generic=34), None, redactor)
    new = convert(build_guide(tmp_path / "b.docx", n_generic=29), None, redactor)
    reasons = check(new, old, names=FAKE_NAMES)
    assert any("disappeared" in r for r in reasons)
    assert not any("disappeared" in r for r in check(new, old, allow_big_drop=True, names=FAKE_NAMES))


def test_guard_dropped_but_still_in_index(tmp_path, redactor):
    old = convert(build_guide(tmp_path / "a.docx"), None, redactor)
    new = convert(build_guide(tmp_path / "b.docx", drop=("testology",), n_generic=29), None, redactor)
    assert any("still listed in the Specialty index" in r for r in check(new, old, names=FAKE_NAMES))


def test_guard_missing_contacts_and_sections(guide_docx, redactor):
    data = convert(guide_docx, None, redactor)
    t = by_id(data, "testology")
    t["contacts"]["afterHours"] = None
    t["sections"] = t["sections"][:4]
    by_id(data, "generic-0")["sections"][0]["items"] = []
    reasons = check(data, names=FAKE_NAMES)
    assert "Testology: no after-hours contact" in reasons
    assert "Testology: missing standard section 'urgent'" in reasons
    assert "Generic 0: standard section 'define' is empty" in reasons


def test_guard_how_to_refer(guide_docx, redactor):
    data = convert(guide_docx, None, redactor)
    data["howToRefer"]["isbar"].pop()
    data["howToRefer"]["sections"].pop()
    reasons = check(data, names=FAKE_NAMES)
    assert any("ISBAR has 4 rows" in r for r in reasons)
    assert any("urgent versus routine" in r for r in reasons)


def test_guard_leak_check(guide_docx, redactor, tmp_path):
    data = convert(guide_docx, None, redactor)
    data["specialties"][0]["notes"].append("call 0412 345 678")
    assert any("mobile-like" in r for r in check(data, names=FAKE_NAMES))
    data["specialties"][0]["notes"][-1] = "ask Alex Fakename"
    assert any("Alex Fakename" in r for r in check(data, names=FAKE_NAMES))
    site = tmp_path / "site"
    site.mkdir()
    (site / "index.html").write_text("<p>+61 4</p>")
    data["specialties"][0]["notes"].pop()
    assert any("index.html" in r for r in check(data, site_dir=site, names=FAKE_NAMES))


def test_guard_size_change(guide_docx, redactor):
    data = convert(guide_docx, None, redactor)
    size = len(json.dumps(data, ensure_ascii=False).encode())
    assert check(data, prev_size=size, names=FAKE_NAMES) == []
    assert any("size changed" in r for r in check(data, prev_size=size * 3, names=FAKE_NAMES))


# ---------- change summary ----------------------------------------------

def test_summary(guide_docx, redactor):
    a = convert(guide_docx, "x", redactor)
    b = json.loads(json.dumps(a))
    b["synced_at"] = "later"
    assert summarise(a, b) is None
    b["specialties"][0]["contacts"]["inHours"]["lines"][0] = "Ward Consults: SD 9999"
    b["specialties"].pop()
    out = summarise(a, b)
    assert "Contacts changed: Testology" in out
    assert "Specialties removed: Drug Approvals" in out
