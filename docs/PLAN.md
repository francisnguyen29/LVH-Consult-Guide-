# LVH Consult Guide: implementation plan

Source: `LVH-Consult-Guide-design.md` (12 Dec 2026) and the three mockup screens
(Home, Specialty/Cardiology, How to refer). The build follows the order in §12 of the spec.

## What the real document looks like (checked against the live file's text, not committed)

- 32 specialty H1s, each preceded by a marker paragraph (`MEDICAL`, `SURGICAL`,
  `CRITICAL CARE`, `Other`). The index H2 is "Critical care / other". It is
  only used as a cross-check.
- The H2 titles carry suffixes, e.g. "Before contacting (requesting a consult)", so
  sections are matched by **prefix** and not by exact title.
- Footnotes can sit between the contacts table and the first H2 (HITH `*Some patients…`).
- Drug Approvals ends with an H2 "Resources". It is lifted out to the About page and is not
  rendered as a Drug Approvals section.
- The 04 numbers in the guide are hospital-issued phones, not personal mobiles (confirmed by
  Francis after the first build), so they are kept. Only names are redacted.
- Tappable 8-numbers today: 86636, 86635, 86637, 83170 and 89041 (incl. `SD 89041`). The 04
  hospital mobiles are tappable too (Francis, after the first build).

## Steps

1. **Converter** (`converter/`)
   - `convert.py`: walks `document.element.body` in order (paragraphs + tables), driven
     by heading styles (`Heading 1`, `Heading 2`, `Title`). States: preamble → how-to-refer →
     index → specialty. Cell text is split per paragraph and per soft line break.
   - `redact.py`: optional name→role map (from the `REDACTIONS_YML` secret, if set).
   - `phones.py`: the tel rule (`EXT_PREFIX = "873"`). Lines are stored as plain text, and the
     site applies the same rule at render time, so `guide.json` stays verbatim.
     Python owns the rule for the tests. The JS copy is checked against shared fixtures
     (`converter/tests/tel_cases.json`) by a Node test.
   - `guards.py`: every check in §7.3. Exits non-zero with a one-line reason.
   - Unknown content is never dropped: an unknown H2 becomes `kind: "other"`, and a stray
     paragraph before any H2 goes to `notes`. An unknown contacts row goes to `contacts.extra`.
   - Tests (pytest) build a synthetic .docx in-test: fake names, fake 04 numbers (kept as written), an odd H2,
     a footnote and a Drug-Approvals-shaped section.
2. **Real-file dry run**: run the converter against the real .docx in a scratch dir and
   review `guide.json` for leaks and misparses. Neither file is committed.
3. **Site** (`site/`): `index.html` + `app.js` + `styles.css`. It is a hash-routed SPA
   (`#/`, `#/s/<id>`, `#/refer`, `#/about`), so one cached shell serves every screen offline.
   The build step only copies `data/guide.json` next to the site (`site/data/`) in the
   Pages artifact.
4. **Offline**: `manifest.webmanifest`, generated PNG icons, self-hosted Inter (woff2,
   OFL licence included), and `sw.js`. The service worker precaches the shell and
   serves `guide.json` network-first with a cache fallback. Its cache name carries the
   deploy SHA, which the workflow stamps in.
5. **Workflow** `.github/workflows/sync.yml`: Monday 06:00 Sydney plus a manual
   run. Steps: download with the service account → convert → guards (on failure, open or
   update an issue) → diff vs committed → commit with summary + CHANGELOG → deploy Pages.
   `ci.yml` runs the tests on every push. A push to `main` that touches `site/` also redeploys.
6. **Docs**: README (developer), HANDOVER.md (non-coder), CHANGELOG.md.

## Decisions taken during the build (for Francis to check)

- The tel rule is applied in the browser, not baked into JSON. This keeps the JSON verbatim and
  the rule lives in a single constant per language.
- Lines are rendered as written (e.g. "Ward Consults: 49459"). The mockup's two-column
  label/number layout only shows when a line has the shape `label: value`.
- The "Re-escalate…" note on How to refer uses the guide's own Close-the-loop sentence
  instead of new copy, so no clinical wording is invented.
- The Resources attribution includes an author's name (a published cheat-sheet credit). It is
  kept as an attribution, not a staff member, and is flagged for Francis.
- **Names are shown as written** (Francis, after the first build: it is an LVH guide). Name
  redaction stays available but optional, via the `REDACTIONS_YML` secret; no secret is needed.
- Contact footnotes (text between the table and the first H2) are shown under the contacts
  card, and section footnotes under their section. A footnote explains an asterisk in a contact
  line, so hiding it in a collapsible would separate it from what it explains.
- **Hosting moved to Vercel** (`lvh-consult-guide.vercel.app`) so the web address carries no
  personal username. GitHub still runs the weekly sync; its commit to `main` is what Vercel
  publishes, so only guard-checked data goes live. The GitHub Pages deploy was removed.
