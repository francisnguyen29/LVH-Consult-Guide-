# LVH Consult Guide: handoff for coding agents

Read this before changing anything. `README.md` is the human overview, `HANDOVER.md`
is the non-coder maintainer guide, `docs/PLAN.md` holds the design decisions.

## What this is

An unofficial, offline-capable phone web app for Liverpool Hospital JMOs: who to call
for a consult, and what to have ready. Live at **https://lvh-consult-guide.vercel.app**.

The content is not written here. It comes from the JMO Specialty Consult & Referral
Guide, a Word file on Google Drive (file id `1azyiwWv6TG8F8QMOVBx5d8PVb4TnA756`).

```
Google Drive .docx
   │  weekly GitHub Action (.github/workflows/sync.yml, Mon ~06:00 Sydney, or run by hand)
   ▼
scripts/download.py ─► converter/convert.py ─► converter/guards.py ─► commit data/guide.json
                                                                           │
                                       Vercel builds every push to main ◄──┘
                                       (vercel.json → scripts/build.sh → _site/)
```

GitHub Pages is **not** used any more (it was unpublished so the address carries no
personal username). Don't re-add a Pages deploy.

## Rules that must not be broken

1. **Clinical text is verbatim.** Never paraphrase, summarise, reorder or "fix" guide
   content in code or in `data/guide.json`. Corrections go to the guide's author via the
   in-app "Report a correction" Google Form; the next sync picks them up.
2. **Never hand-edit `data/guide.json`.** The sync overwrites it. Change the converter
   instead.
3. **A broken or half-parsed sync must never go live.** If you loosen a guard in
   `converter/guards.py`, say why in the commit.
4. **Never commit the .docx** or the Google service-account JSON (`.gitignore` covers them).
5. **Tests use only the synthetic fixture** (`converter/tests/conftest.py`), with made-up
   names and fake `0400…` numbers. Never put the real guide or real mobiles in tests.
6. **Keep the unofficial disclaimer ("Not endorsed by SWSLHD or NSW Health"); no login, analytics, cookies or trackers.**
   The Liverpool Hospital shield crest is used in the header and app icons. Checklist ticks stay in memory only. The only things stored (localStorage, never sent anywhere)
   are `lvh-pinned` (specialties pinned to home), `lvh-learned` (word fixes learnt from Tidy with AI: word pairs only) and `lvh-calls` ("Prepare your call" stories, per
   specialty, deleted 12 hours after the last edit or on "Clear all"). "Recently viewed" (`lvh-recent`) was
   removed; app.js deletes any old copy. The call builder sends nothing, except the opt-in "Tidy with AI" (below): the phone strips identifiers (`ISBAR.scrub`: titled names, MRNs/long numbers, dates of birth, mobiles, emails), shows the exact text, and only on Send posts it to `/api/tidy` (Google Gemini free tier, which may use it to improve Google's products; the UI and About say so). Users are told not to include patient identifiers.
   Its Dictate button uses the browser's speech recognition (Apple/Google may process audio, like the
   keyboard mic; the UI says so). `vercel.json` Permissions-Policy allows `microphone=(self)` for it.
7. Names in the guide are shown as written (it's an LVH guide). Redaction exists
   (`converter/redact.py`, optional `REDACTIONS_YML` secret) but is off.
8. 04 numbers are hospital-issued phones: keep them and keep them tappable.

## Layout

| Path | What |
|---|---|
| `converter/convert.py` | .docx → JSON. Reads raw Word XML (sees through content controls, smart tags, hyperlinks, tracked changes, nested layout tables). `--report FILE` writes what it saw for specialties missing contacts. |
| `converter/guards.py` | Publish checks: ≥30 specialties, ≤3 dropped (unless `--allow-big-drop`), none missing while still in the index, every specialty has in-hours + after-hours, 5 standard sections non-empty (Drug Approvals exempt), How to refer has 4 sections + 5 ISBAR rows, name-leak check, size within ±40%. |
| `converter/phones.py` + `site/tel.js` | The tap-to-call rule. **Must stay identical**; both are checked against `converter/tests/tel_cases.json`. |
| `converter/summarise.py` | "What changed" text for the commit message and `CHANGELOG.md`. |
| `scripts/download.py` | Drive download with the service account (`GDRIVE_SA_JSON` secret). |
| `scripts/build.sh` | Copies `site/` + `data/guide.json` into `_site/`, stamps the service-worker cache version, runs `prerender.js`. |
| `scripts/prerender.js` | For Google: one static page per specialty at `/<id>` (unique title, description, canonical), a link list on the home page, `sitemap.xml` and `robots.txt`. Runs in every build, so the weekly sync and every Vercel deploy regenerate them. Plain Node, no dependencies. |
| `site/isbar.js` | "Prepare your call" builder logic: keyword rules that sort a typed story into ISBAR boxes (long dictated runs without full stops are split at cue words) and `clean()` for dictated text (spoken "full stop"/"comma"/"new line", spoken numbers to digits, "E C G"→ECG). Only the user's own text is touched, never guide text, and the guide items not yet mentioned. On-phone only. After sorting, `tidyBox()` makes each box read as sentences: capitals for names in the introduction and for abbreviations (`CAPS`, `CAPS_MAP`: ED, CKD, eGFR, Hb, pH), commas where a dictated run was split, a new part wherever iPhone dictation capitalises a sentence-starting word (`STARTERS`: She, On, Review…) without a full stop, a short "And …" after a full stop kept with its sentence, "?" on real questions in Recommendation, no leading "and". Then `polish()` (app calls `sort(story, {polish: true})`) turns dictated shorthand into full sentences by fixed rules: adds a subject from the story's pronoun ("He has extreme pain", "She is neurovascularly intact", "There are no open wounds"), "A 35-year-old man who was hit by a car, presenting with …", and Recommendation asks ("Review for advice if needs …" → "Could you please review him and advise whether he needs …?"). It adds small words only; medical words are never changed, sentences that already have a verb are left alone, and the story box keeps what was said. Typed text with its own punctuation stays as written. Specialty words live in the `VOCAB` lists (conditions, medicines, operations, exam findings, tests and scores for all 33 specialties); add words there. Tested by `tests/isbar.test.js` with made-up sentences in `tests/isbar_corpus.js`, `tests/isbar_specialties.js` and `tests/isbar_rare.js` (a rare dictated consult per specialty: in order, jumbled, or with parts missing) (every one must sort right). The UI (`callBuilder()` in app.js) adds "Your question", a "How soon?" choice, ticks from "Have ready" counting as covered, a "Prepare call" jump button and a full-screen "Read aloud view" (keeps the screen awake where allowed). |
| `site/medwords.js`, `site/words.js` | Spelling fixer for dictated text (`ISBAR.spell` in isbar.js): `medwords.js` is the hand-kept list of medical words it corrects *towards* (Australian spelling; add words there), `words.js` is 25,000 common English words it never changes (generated by `scripts/make_words.py` from the `wordfreq` package; don't hand-edit). The guide's own lower-case words are also never changed. It fixes 1-letter misspellings (apixiban), US spellings (hemoglobin) and sound-alike runs ("a picks a ban" → apixaban), lists every change under the Dictate button, and only ever touches the user's own text. A test checks that the guide text and the made-up stories come through unchanged. |
| `site/` | The app: vanilla JS, no framework, no build step. `index.html`, `app.js` (all screens, hash routes `#/`, `#/g/<tab>`, `#/s/<id>`, `#/refer`, `#/about`), `styles.css`, `sw.js`, `config.js`, `manifest.webmanifest`, self-hosted Inter font, icons. |
| `api/tidy.js` | Vercel function behind "Tidy with AI": holds `GEMINI_API_KEY` (Vercel env var; unset = button hidden, `GET /api/tidy` → `{ready:false}`), scrubs again, same-origin only, ~6 requests/min per address, asks Gemini (`GEMINI_MODEL`, default `gemini-3.5-flash-lite` (fast; 3.8 Flash took >25 s), `generateContent`) for JSON ISBAR boxes using only the story's facts, stores/logs nothing. The app lists words it changed and any number not in the story. Tested by `tests/tidy.test.js` (fetch stubbed). |
| Learning from Gemini | After a tidy, the AI's word fixes (`fixed` pairs, never the story) that pass `ISBAR.learnable` (no digits; the fix is medical/guide words; the heard words are not ordinary or already-medical words; it must sound like what was heard and never change left/right, no/not, hypo/hyper and similar) are kept on the phone in `lvh-learned` (max 300; About → "Forget learnt words") and used first by `ISBAR.spell`, offline. The phone also posts them to `api/learn.js`, which (only if Vercel has `LEARN_GITHUB_TOKEN`) adds them as a comment on the `learned-words` issue. `.github/workflows/learn.yml` (daily, or run by hand) runs `scripts/make_learned.js`: pairs reported by ≥2 tidies go into `site/learned.js` (loaded before isbar.js, in `SHELL`) for every phone. Don't hand-edit learned.js; to drop a bad fix, delete its issue comments and re-run the workflow. Only spelling is learnt, not sorting. Tested by `tests/learn.test.js`. |
| `vercel.json` | Vercel build settings and cache headers (`sw.js` and `data/` are `no-cache`). |
| `.github/workflows/` | `sync.yml` (weekly sync, opens/updates a `sync-failed` issue on failure), `ci.yml` (tests on every push). |

### Tap-to-call rule
- 5 digits starting with 8 → `tel:02873` + number (`EXT_PREFIX = "873"` in `site/config.js`
  and `converter/phones.py`).
- 8 digits starting with 873 (with or without space, or with `02` / `(02)`) → `tel:02` + number.
- `04xx xxx xxx` (any spacing) → `tel:04…`; `+61 4…` → `tel:+614…`.
- Pagers (4xxxx/5xxxx), 4-digit SDs and 2222 stay plain text.
Change it in **both** files and add a case to `tel_cases.json`.

### Guide structure the converter expects
- H1 = specialty, preceded by a marker paragraph `MEDICAL` / `SURGICAL` / `CRITICAL CARE` / `Other`.
- A contacts table right after the H1 (rows: In hours…, After hours, eMR / pathway, extras).
- H2 sections matched by prefix: "Define the consult", "Before calling", "Examination",
  "Results", "Urgent issues". Anything else becomes an extra section.
- "Making a good consult" H1 → How to refer page (its ISBAR table → isbar rows).
- "Specialty index" → used only to cross-check. "Resources" H2 → About page.

## Commands

```bash
pip install -r converter/requirements.txt
python -m pytest -q converter/tests          # 41 tests
node tests/tel.test.js                        # tel.js ↔ phones.py parity
node --test tests/isbar.test.js               # call builder (ISBAR sorting)
node --test tests/tidy.test.js                # Tidy with AI (scrub, api/tidy.js)
node --test tests/learn.test.js               # learnt word fixes (learned.js, api/learn.js)
bash scripts/build.sh data/guide.json && python -m http.server -d _site 8000
python converter/guards.py data/guide.json --site _site   # run the publish checks locally
```

Convert a local copy of the guide (keep it outside the repo):
```bash
python converter/convert.py ~/Downloads/guide.docx /tmp/guide.json --report /tmp/report.md
python converter/guards.py /tmp/guide.json --previous data/guide.json
```

## Shipping a change

- Push to `main`. CI runs the tests; Vercel publishes about a minute later.
- Site-only changes (`site/**`) go live on push. Converter changes take effect at the next
  sync: Actions → **Weekly sync** → Run workflow.
- The installed app updates itself; nobody needs to reinstall. `app.js` checks for a new service
  worker on every open, when the app comes back to the front, and hourly while it's open. A new
  version reloads the page at once if the app was opened in the last 10 seconds, otherwise at the
  next return to the front, so nobody loses their place. `guide.json` is fetched network-first on
  open and re-checked after 15 minutes in the background. Reinstalling is only needed for
  home-screen metadata (icon, name, status-bar style), which iOS reads once.
- If you add a file the app needs offline, add it to `SHELL` in `site/sw.js`.

## Search engines

- The site is indexable (no `noindex`). Specialty pages live at `/<id>` (`vercel.json` has
  `cleanUrls`), and app.js takes over at the same address. Inside the app, specialty links keep the
  real `/<id>` href for crawlers but move within the app (`/#/s/<id>`), so it stays instant and offline.
- Offline, a `/<id>` address falls back to the cached home page, which routes by path.
- Specialty ids become page addresses: `prerender.js` refuses ids that clash with site files.
- Keep the app's specialty `document.title` in step with the pre-rendered `<title>`.

## Time of day and Switch
- A specialty's in-hours window comes from its own label ("In hours (0830-1630)", ASCII hyphen or
  en/em-dash). Labels without explicit `HHMM-HHMM` times (e.g. "dependant on team", bare "In hours",
  "24 hours", or "0800-0800") get no marker and stay in guide order. Outside an explicit window, all
  weekend, and on NSW public holidays (`nswHolidays()` in app.js), After hours moves to the top with a
  "Now" badge (Sydney time via `Intl`, re-checked every minute). Nothing is ever hidden.
- Every "Switch"/"switchboard" in the guide text becomes a call pill for `SWITCH_NUMBER` in
  `site/config.js` (02 8738 3000), or for the hospital(s) named on the line via `OTHER_SWITCHES`
  (Fairfield 02 9616 8111, Campbelltown 02 4634 3000, Bankstown 02 9722 8000; other unconfigured
  hospitals like Bowral/Camden stay plain text). This is app-only, not in tel.js/phones.py.
- `SEARCH_ALIASES` in `site/app.js` maps common JMO abbreviations (`o&g`, `id`, `ir`, `icu`, `geris`,
  `nephrology`, `maxfax`, `aps`, `mtp`, `ctvs`, etc.) for search ranking only; clinical text is never altered.

## Freshness, "What changed" and sync checks
- The sync commits every week, even with no change ("Weekly check: no changes in the guide"), so
  `synced_at` stays current. The date is shown once, in the footer ("Guide last updated …"). The home page shows a
  red "may be out of date" warning when `synced_at` is older than `STALE_DAYS` (config.js, 10).
- `summarise.py --write` adds a `changes` block to guide.json: per specialty, the contact lines
  added and removed. The app shows it for 14 days (home card + a note on the specialty page).
  A no-change week keeps the previous block.
- `guards.py` `content_checks()` stops the sync (site keeps the last good copy) on in-hours times
  it can't read or numbers that can't be real (9-digit mobiles, 6-7 digit runs…). Unbalanced
  brackets are only warnings, listed on the Action run's summary page.

## Security headers
- `vercel.json` sends a strict Content-Security-Policy: only this site's own scripts, styles,
  fonts and images. **No inline `<script>`, no `style="…"` attributes** (use a class in
  styles.css; `.mt4`/`.mt8` exist for spacing). Links out (Form, Drive, lvhjmo) are fine.
- `site/404.html` is served by Vercel for unknown addresses.

## Phone gotchas (learnt the hard way)

- **iPhone dictation (iOS 27, WebKit bug 326069):** once a Web Speech session ends (by `stop()`/`abort()` or by
  itself), every new session in the tab gets silent audio (mic indicator on, no results) for about a minute.
  Apple's fix is not shipped yet (Dec 2026). So on Apple devices (`APPLE` in app.js) the app keeps ONE continuous
  session open: Stop only pauses it (words heard while paused are ignored), and Dictate within 90 s
  (`PAUSE_KEEP_MS`) resumes the same session and adds only the new words. The session is released after 90 s
  paused, on leaving the page or on "Clear all". If a new session hears nothing for 7 s it stops, says how many
  seconds to wait for the reset (`RESET_MS`, ~75 s), and shows "Use keyboard mic". Android/Chrome is unchanged
  (one session per Dictate). Once Apple ships the fix this can stay; it is harmless.

- iPhone Safari and home-screen apps colour the status-bar area from the **body**
  background, so `body` is navy and the page is drawn on `#app`. Don't make body light
  again or the top goes blurry.
- iOS falls back to `/apple-touch-icon.png` at the site root, which is why there are root
  copies. If the home-screen icon shows a letter, remove and re-add the app.
- Status-bar style is read only when the app is added to the home screen.
- Tap targets are ≥44px (`.tel::after` extends the hit area).
- Check at 320px width: no horizontal scroll.
- Dark mode follows the phone (`prefers-color-scheme`). Colours are CSS variables at the top of
  `styles.css`; use them rather than hard-coded colours so both themes stay right. The search box
  stays white on the navy header in both themes.
- The home page has a collapsed "Add to your home screen" card, hidden when the app is already
  opened from the home screen; About has the same steps.

## Settings outside the code

- **GitHub secrets:** `GDRIVE_SA_JSON` (service account key). Optional: `REDACTIONS_YML`.
  Optional repo variable `GDRIVE_FILE_ID` if the guide moves.
- **Vercel:** project `lvh-consult-guide`, auto-deploys `main`. Env var `GEMINI_API_KEY` (free AI Studio key) turns on "Tidy with AI"; optional `GEMINI_MODEL`.
- **Correction form:** Google Form, pre-filled link in `site/config.js` `FEEDBACK_URL`
  (`PAGE_NAME` is replaced with the current page's name).
- **Phone directory link:** `DIRECTORY_URL` in `site/config.js`.
- **Screenshots:** `SCREENSHOT_EMAIL` in `site/config.js` (the app owner's inbox). "Email a screenshot" (page footer only) opens a panel with the address, a Copy address button and an "Open email app" mailto link (on iPhone home-screen apps a bare mailto can open the wrong app), plus a reminder to remove patient details; the app uploads nothing. Empty = hidden.
- **Original guide link:** `SOURCE_URL`. **Maintainer shown on About:** `MAINTAINER`, `CONTACT` (empty = hidden).

## Correction reports ($0 forever + free-tier Gemini triage)

- The in-app form saves to the Google Sheet "LVH Consult Guide: report a correction (Responses)".
- **`scripts/sheet-notify.gs` (live in the Sheet's Apps Script):** On every form submission, fetches live
  `guide.json`, optionally calls the free-tier Gemini Interactions API (`gemini-3.8-flash` using
  `GEMINI_API_KEY` in Script Properties) to classify the report and draft a human-reviewed Before → After
  suggestion, emails `lvhconsultguide@gmail.com`, and logs status in the "Triage status" / "Triage note" columns (found by header, so new Form questions such as a screenshot upload are safe; uploaded screenshot links are listed in the email). If the API key
  is unset or hits a limit, it still sends the plain notification email cleanly.
- All accounts (GitHub `lvhconsultguide`, Vercel `lvh-consult-guide`, Google Drive Form/Sheet, free AI
  Studio key) live under the shared role account `lvhconsultguide@gmail.com`. See `HANDOVER.md`.
