# Handover guide (no coding needed)

This website shows the **JMO Specialty Consult & Referral Guide** on a phone. You keep
editing the Word file in Google Drive as you do now. Every Monday morning the website
copies it, checks it and publishes it by itself.

You never need to edit the website. You only edit the Word file.

## Quick reference — where everything lives

Everything is owned by the single shared role account **`lvhconsultguide@gmail.com`** (costs **\$0/month**, no paid subscriptions):

| What | Where | What you use it for |
|---|---|---|
| **Live app** | <https://lvh-consult-guide.vercel.app> | What JMOs open on their phones |
| **Word guide (`.docx`)** | [Google Drive file](https://drive.google.com/file/d/1azyiwWv6TG8F8QMOVBx5d8PVb4TnA756/view) | **The only place you edit clinical info & phone numbers** |
| **Correction Form** | [Google Form](https://docs.google.com/forms/d/1FVt-9BVWZJqO5OcVcExUv3f6lBMQEQ3wfMbeo6ICoeQ/edit) | In-app "Report a correction" form |
| **Responses Sheet** | [Google Sheet](https://docs.google.com/spreadsheets/d/1MYihkezouLb1ITDkrhei7Dxd5XWYh12ZF9dg2YPZimA/edit) | Logs reports + runs `sheet-notify.gs` (instant email + free Gemini triage) |
| **GitHub repo** | <https://github.com/lvhconsultguide/LVH-Consult-Guide-> | Runs the weekly Monday 06:00 sync (`Actions → Weekly sync`) |
| **Vercel hosting** | <https://vercel.com/dashboard> (sign in via `lvhconsultguide` GitHub) | Publishes the live site automatically on every GitHub change |
| **Free Gemini API key** | <https://aistudio.google.com/api-keys> (signed in as `lvhconsultguide@gmail.com`) | Optional free-tier triage inside the Responses Sheet's Apps Script |
| **Tidy with AI** | Vercel → project `lvh-consult-guide` → Settings → Environment Variables → `GEMINI_API_KEY` | The same free AI Studio key turns on the "Tidy with AI" button in Prepare your call. Delete the variable to turn it off. |
| **Shared learning** (optional) | GitHub → Settings → Developer settings → Fine-grained tokens → new token, repository `LVH-Consult-Guide-` only, permission **Issues: Read and write**. Put it in Vercel → Environment Variables as `LEARN_GITHUB_TOKEN`, then redeploy. | Word fixes from "Tidy with AI" (word pairs only) are collected on the "learned-words" issue; every morning the **Learn words** Action adds those reported twice to `site/learned.js` so every phone fixes them offline. Without the token each phone still learns for itself. To remove a bad fix, delete its comments on the issue and run **Learn words** by hand. Tokens expire: renew it when GitHub emails you. |

---

## 1. Share the Word file with the robot (once)

The website reads your file through a "robot" Google account (a *service account*).
It can only read, and only the one file you share with it.

1. Open the file in Google Drive.
2. Click **Share**.
3. Paste the robot's email address. It looks like
   `consult-guide-sync@<project>.iam.gserviceaccount.com`. You can always find it in the Word file's
   **Share** list (the address ending in `iam.gserviceaccount.com`).
4. Choose **Viewer**, untick "Notify people", and click **Share**.

The file stays private. Nobody else gets access.

**Keep the file in the same place and keep it a Word file (.docx).** If you make a
new copy, the robot won't see it. Tell whoever maintains the site the new file's ID (step 6).

## 2. How to write the guide so it converts properly

The converter reads the document's **headings**, so:

- Each specialty's name must be a **Heading 1**.
- The line directly above it must say `MEDICAL`, `SURGICAL`, `CRITICAL CARE` or `Other`.
- Right under the name goes the 2-column table with rows starting **In hours**,
  **After hours** and **eMR / pathway**.
- The five parts must be **Heading 2**, starting with these words:
  *Define the consult*, *Before calling*, *Examination*, *Results*, *Urgent issues*.
- Extra Heading 2 sections (like "Other things to organise") and notes starting with
  `*` are fine. They are shown on the page as well.

Phone numbers are shown exactly as you write them (the 04 numbers are hospital phones).
Numbers starting with **8**, and 04 numbers, become "tap to call" buttons.

## 3. Run the sync by hand (e.g. right after an important edit)

1. Go to the repository on GitHub and click the **Actions** tab.
2. Click **Weekly sync** in the list on the left.
3. Click **Run workflow** (on the right), then the green **Run workflow** button.
4. Wait about 2 minutes. A green tick means it worked; the site updates within a minute or two.

## 4. When a sync fails

If something looks wrong, **nothing is published**. The site keeps showing last week's
good version. GitHub emails the repository owner and opens an issue titled
**"Sync failed: …"**. The reason is in the title:

| Message | What it means | What to do |
|---|---|---|
| Could not download the guide from Google Drive | The robot can't see the file | Check step 1: the file is shared with the robot as Viewer |
| The converter could not read the guide | The file isn't a valid .docx | Re-save it as Word (.docx) |
| Only N specialties found | Headings were probably changed to normal text | Make sure every specialty name is a Heading 1 |
| X: no in-hours / after-hours contact | That specialty's table is missing or its rows were renamed | Rows must start "In hours" and "After hours" |
| X: missing standard section | One of the five Heading 2s was renamed or deleted | Use the words listed in section 2 |
| X: no MEDICAL/SURGICAL… marker line | The group line above a specialty is missing | Add it on the line just above the Heading 1 |
| N specialties disappeared | More than 3 specialties vanished at once | If you really removed them, run the sync by hand with **Allow more than 3 specialties to disappear** ticked |
| still listed in the Specialty index | A specialty vanished but is still in your index | Usually its heading style was lost: make it Heading 1 again |
| size changed … more than ±40% | The content changed a lot in one go | Check the document; if it's intended, ask the maintainer to run it once with the check relaxed |
| Leak check | A listed name got through | Tell the maintainer; for a new name, add it to the private list (step 5) |

After you fix the document, run the sync by hand (step 3). When it passes, the issue
closes itself.

## 5. Hiding a name (optional, not used today)

Names in the guide are shown on the site as written. If you ever want a name replaced by a
role, add a GitHub *secret* called `REDACTIONS_YML` (**Settings → Secrets and variables →
Actions → New repository secret**) containing a list like this (spacing matters):

```yaml
names:
  - name: Firstname Lastname
    role: The role to show instead
```

Then run the sync by hand (step 3). From then on the sync also refuses to publish if a listed
name gets through. A secret can be replaced but not viewed, so keep your own copy of the list.

## 6. Settings you may need

- **The Drive file ID**: Settings → Secrets and variables → Actions → *Variables* →
  `GDRIVE_FILE_ID`. The ID is the long code in the file's Drive link
  (`drive.google.com/file/d/<THIS PART>/view`).
- **"Report a correction" link**: `site/config.js`, `FEEDBACK_URL`. A Google Form you own
  is a good choice.
- **The robot's key**: Settings → Secrets and variables → Actions → *Secrets* → `GDRIVE_SA_JSON`.
- **Names to hide (optional)**: the secret `REDACTIONS_YML` (step 5).

## 7. Changing website settings or code (rare — once a year or less)

- **Change the maintainer name on the About page (30 seconds in a browser):**
  Signed into `lvhconsultguide` on GitHub, open `site/config.js`, click the **pencil icon (Edit)**,
  update `MAINTAINER`, and click **Commit changes**. Vercel publishes automatically in ~1 minute.
- **Change a hospital switchboard number:** same file (`site/config.js`), `SWITCH_NUMBER` or `OTHER_SWITCHES`.
- **Make a UI or code change without being a programmer:**
  Open this repo in **GitHub Codespaces** (free) or paste files into any free AI coding tool
  (GitHub Copilot Free, Google AI Studio, Gemini CLI, or Claude) and tell it:
  *"Read `AGENTS.md` first, then make this change."* All automated tests and safety checks run
  automatically on GitHub before anything goes live.

## 8. Replace the sync robot (rarely needed)

The weekly sync downloads the `.docx` using a free Google Cloud "robot" (service account) stored in
GitHub secret `GDRIVE_SA_JSON`. It lives in `lvhconsultguide@gmail.com`'s own Google Cloud project
(moved there in December 2026), so nothing depends on a personal account. You only need these steps
if its key is ever lost, leaked or deleted:

1. Go to <https://console.cloud.google.com>, sign in as **`lvhconsultguide@gmail.com`**, and
   create a project (e.g. `lvh-consult-guide`, no billing card needed).
2. In the search bar, open **Google Drive API** and click **Enable**.
3. Open **IAM & Admin → Service Accounts → Create service account**. Name it
   `consult-guide-sync` and click **Done**. It needs no roles.
4. Click the new account → **Keys → Add key → Create new key → JSON**. A file downloads.
5. In GitHub (`lvhconsultguide/LVH-Consult-Guide-`): **Settings → Secrets and variables → Actions →
   `GDRIVE_SA_JSON` → Update**, paste the **whole contents** of that file, then delete the downloaded
   `.json` file from your computer.
6. Share the Word file on Drive with the new robot's email as **Viewer** (step 1).
7. Run the sync by hand (step 3) to confirm it goes green, then remove the old robot from the Word file.

Treat the JSON key like a password: never email it or put it in the document.

---

## 9. Annual 10-minute January handover checklist (outgoing RMO → incoming RMO)

Everything runs at **\$0/month** with no paid subscriptions. At each January handover, sit together for 10 minutes and tick off these 5 steps:

1. **Hand over `lvhconsultguide@gmail.com`:** pass the login, update the recovery phone / 2FA to the incoming RMO, and update Gmail **Settings → Forwarding** so correction reports and any GitHub `"Sync failed"` emails forward to the incoming RMO's inbox.
2. **Share Editor access on Drive:** add the incoming RMO's personal Google account as **Editor** on the Word `.docx` guide and the Responses Sheet (keep `lvhconsultguide@gmail.com` as Owner, and keep the `consult-guide-sync@…` robot as Viewer!).
3. **Update `NOTIFY_EMAIL` (if needed):** in the Responses Sheet → **Extensions → Apps Script**, update `NOTIFY_EMAIL` (or leave it as `lvhconsultguide@gmail.com` so Gmail forwarding handles it automatically).
4. **Update the About page name:** on GitHub, edit `site/config.js` → `MAINTAINER` → **Commit changes**.
5. **Run one practice sync together:** GitHub → **Actions** → **Weekly sync** → **Run workflow** so the incoming RMO sees the green tick once.
