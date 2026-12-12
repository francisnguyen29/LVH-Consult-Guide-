"""Builds a SYNTHETIC guide .docx for tests. Never use the real file here.

All names and 04 numbers below are made up.
"""
import sys
from pathlib import Path

import docx
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from redact import Redactor  # noqa: E402

FAKE_NAMES = [("Alex Fakename", "Test Consultant (Mon–Wed)"), ("Sam Notreal", "Test Consultant (Thu–Sun)")]

STANDARD = [
    "Define the consult",
    "Before calling — key history and context",
    "Examination / bedside findings",
    "Results and information to have ready",
    "Urgent issues — escalate immediately",
]


def _cell(cell, lines, soft_break=False):
    p = cell.paragraphs[0]
    if soft_break:
        run = p.add_run(lines[0])
        for line in lines[1:]:
            run.add_break()
            run = p.add_run(line)
        return
    p.text = lines[0]
    for line in lines[1:]:
        cell.add_paragraph(line)


def _contacts(doc, in_label, in_lines, after_lines, pathway, soft_break=False):
    t = doc.add_table(rows=3, cols=2)
    rows = [(in_label, in_lines), ("After hours", after_lines), ("eMR / pathway", [pathway])]
    for row, (label, lines) in zip(t.rows, rows):
        _cell(row.cells[0], [label])
        _cell(row.cells[1], lines, soft_break)


def _standard(doc, name, extra=None):
    for i, h in enumerate(STANDARD):
        doc.add_heading(h, level=2)
        doc.add_paragraph(f"{name} item {i} a")
        doc.add_paragraph(f"{name} item {i} b")
        if extra and i == 3:
            extra()


def build_guide(path, n_generic=28, include_hith=True, drop=()):
    doc = docx.Document()
    doc.add_paragraph("TEST HOSPITAL / JMO SPECIALTY CONSULT & REFERRAL GUIDE")

    doc.add_heading("Making a good consult", level=1)
    doc.add_heading("Before contacting (requesting a consult)", level=2)
    doc.add_paragraph("Check the obs.")
    doc.add_paragraph("Define a ONE-SENTENCE question.")
    doc.add_heading("ISBAR", level=2)
    t = doc.add_table(rows=5, cols=2)
    for row, (head, body) in zip(t.rows, [
        ("I — Identify", ["“Hi, I’m [name].”", "“Story or MRN?”"]),
        ("S — Situation", ["Situation text"]),
        ("B — Background", ["Background text"]),
        ("A — Assessment", ["Assessment text"]),
        ("R — Recommendation", ["Recommendation text"]),
    ]):
        _cell(row.cells[0], [head])
        _cell(row.cells[1], body)
    doc.add_heading("Close the loop", level=2)
    doc.add_paragraph("Read back critical instructions.")
    doc.add_paragraph("Confirm review; re-escalate if no response.")
    doc.add_heading("Urgent versus routine", level=2)
    doc.add_paragraph("A referral does not replace resuscitation, call 2222.")

    doc.add_heading("Specialty index", level=1)
    doc.add_heading("Medical", level=2)
    doc.add_paragraph("Testology")
    doc.add_heading("Surgical", level=2)
    doc.add_paragraph("Fake Surgery")

    # 1. A medical specialty with a mobile, a speed dial and an 8-extension.
    if "testology" not in drop:
        doc.add_paragraph("MEDICAL")
        doc.add_heading("Testology", level=1)
        _contacts(doc, "In hours (0830-1700)",
                  ["Ward Consults: SD 2875 / 0412 345 678", "ED Consults: 49999",
                   "Liverpool Consults: 0498765432", "Birthing: 86636 / 86635"],
                  ["0411111111 or Switch > On-call Test Registrar"], "Nil")
        doc.add_paragraph("*Note: Head and Neck is also known as Testing")
        _standard(doc, "Testology", extra=lambda: doc.add_paragraph("***Urine MCS: fresh sample"))

    # 2. A surgical specialty with soft line breaks in a cell and an odd extra H2.
    doc.add_paragraph("SURGICAL")
    doc.add_heading("Fake Surgery", level=1)
    _contacts(doc, "In hours (dependant on team)", ["All requests: SD 2171", "Trauma: +61 412 000 111"],
              ["As above"], "Nil", soft_break=True)
    _standard(doc, "Fake Surgery")
    doc.add_heading("Other things to organise", level=2)
    doc.add_paragraph("Organise the thing")

    if include_hith:
        doc.add_paragraph("Other")
        doc.add_heading("Home Care (HOME)", level=1)
        _contacts(doc, "In hours (0800-1630)", ["Registrar: SD 2982"], ["Switch > On-call"], "eMR > Ad-Hoc")
        _standard(doc, "Home Care")

    for i in range(n_generic):
        doc.add_paragraph(["MEDICAL", "SURGICAL", "CRITICAL CARE", "Other"][i % 4])
        doc.add_heading(f"Generic {i}", level=1)
        _contacts(doc, "In hours (24 hours)", [f"All requests: SD {2000 + i}"], ["As above"], "Nil")
        _standard(doc, f"Generic {i}")

    # Drug-Approvals-shaped section with fake named people, then Resources.
    doc.add_paragraph("Other")
    doc.add_heading("Drug Approvals", level=1)
    _contacts(doc, "In hours (0800-0800)",
              ["(Mon-Wed) Alex Fakename: SD 2794", "(Thur-Sun) Sam Notreal: SD 2790"],
              ["Switch > On-call Drug Approval Consultant"], "IPU form")
    doc.add_heading("When is an IPU approval needed?", level=2)
    doc.add_paragraph("When outside formulary.")
    doc.add_heading("How to apply", level=2)
    doc.add_paragraph("Apply online.")
    doc.add_heading("Resources", level=2)
    doc.add_paragraph("1. “Consults & Referrals” — Somewhere JMO Central")

    doc.save(path)
    return path


@pytest.fixture
def redactor():
    return Redactor(FAKE_NAMES)


@pytest.fixture
def guide_docx(tmp_path):
    return build_guide(tmp_path / "guide.docx")
