# Handover guide (no coding needed)

This website shows the **JMO Specialty Consult & Referral Guide** on a phone. You keep
editing the Word file in Google Drive as you do now. Every Monday morning the website
copies it, checks it and publishes it by itself.

You never need to edit the website. You only edit the Word file.

---

## 1. Share the Word file with the robot (once)

The website reads your file through a "robot" Google account (a *service account*).
It can only read, and only the one file you share with it.

1. Open the file in Google Drive.
2. Click **Share**.
3. Paste the robot's email address. It looks like
   `consult-guide-sync@<project>.iam.gserviceaccount.com`, and Francis will send it to you.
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

## 7. Take ownership of the repository

Francis transfers it to you: Settings → General → Danger Zone → **Transfer ownership**,
then type your GitHub username. You accept from the email GitHub sends. Then:

1. The website is hosted on Vercel at <https://lvh-consult-guide.vercel.app>. The address does not
   change when the repository moves.
2. Francis also transfers the Vercel project to you (Vercel → project → Settings → General →
   **Transfer project**), and you reconnect it to the repository under your account
   (Settings → Git). Until then it keeps publishing from the repository as normal.

## 8. Replace the robot with your own (after the transfer)

The first robot belongs to Francis's Google Cloud project. To make everything yours:

1. Go to <https://console.cloud.google.com>, sign in with your Google account and
   create a project (e.g. "consult-guide").
2. In the search bar, open **Google Drive API** and click **Enable**.
3. Open **IAM & Admin → Service Accounts → Create service account**. Name it
   `consult-guide-sync` and click **Done**. It needs no roles.
4. Click the new account → **Keys → Add key → Create new key → JSON**. A file downloads.
5. In GitHub: Settings → Secrets and variables → Actions → `GDRIVE_SA_JSON` → **Update**,
   and paste the **whole contents** of that file. Then delete the downloaded file from your computer.
6. Share the Word file with the new robot's email (step 1), and remove the old robot from it.
7. Run the sync by hand (step 3) to check it works.
8. Ask Francis to delete the old key.

Treat the JSON key like a password: never email it or put it in the document.

---

## 9. Passing the baton to future JMO years ($0/month, no AI subscription needed)

Everything that runs this website is **free forever** and uses **no paid AI**:
- **Google Drive + Form + Sheet + Service Account:** free Google account (Drive API readonly requires no billing card).
- **Weekly sync + safety checks:** free GitHub Actions on the public repository.
- **Website hosting (`lvh-consult-guide.vercel.app`):** free Vercel Hobby plan, zero npm packages to go out of date.
- **Instant correction emails:** `scripts/sheet-notify.gs` inside the Responses Google Sheet (`Extensions → Apps Script`), free forever.

### Set up a shared "role" account once (recommended)
So the guide never dies when someone finishes JMO years or rotates networks, hold all four under **one dedicated Gmail** (e.g. `lvhconsultguide@gmail.com`, owned by the JMO Committee / Education RMO):
1. **Google Drive folder** holding the `.docx` guide, the Correction Google Form, and the Responses Sheet (share Editor access with the current year's RMO maintainer's personal Gmail for day-to-day edits).
2. **Google Cloud project** holding the `consult-guide-sync` robot service account (step 8).
3. **GitHub account** owning this repository (turn on Gmail auto-forwarding on `lvhconsultguide@gmail.com` so any `"Sync failed"` alert goes straight to the current RMO).
4. **Vercel Hobby account** signed in with that GitHub account — the web address `https://lvh-consult-guide.vercel.app` never needs to be transferred again.

### Annual 10-minute January handover checklist (outgoing RMO → incoming RMO)
1. **Pass the role Gmail login** (and update its 2FA / recovery phone + auto-forwarding address to the incoming RMO).
2. **Share the Word file & Responses Sheet** with the incoming RMO's personal Google account as **Editor**.
3. **Update correction email alerts:** in the Responses Sheet → `Extensions → Apps Script`, set `NOTIFY_EMAIL` to the incoming RMO's email (or leave it as `lvhconsultguide@gmail.com` if auto-forwarding is on).
4. **Update the About page credit:** on GitHub, open `site/config.js`, click the pencil icon, change `MAINTAINER` to the incoming RMO's name, and click **Commit changes**.
5. **Do one practice sync together:** GitHub → **Actions** → **Weekly sync** → **Run workflow** (step 3) so the incoming RMO sees the green tick once.
