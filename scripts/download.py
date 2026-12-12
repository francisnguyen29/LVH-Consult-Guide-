"""Download the guide .docx from Google Drive with a service account.

Usage:
    GDRIVE_SA_JSON='{...}' GDRIVE_FILE_ID=... python scripts/download.py OUT.docx

Prints the file's Drive modifiedTime (ISO 8601) on stdout. The file stays
private: the service account only needs Viewer access to it.
"""
import json
import os
import sys

import requests
from google.auth.transport.requests import Request
from google.oauth2 import service_account

SCOPES = ["https://www.googleapis.com/auth/drive.readonly"]
API = "https://www.googleapis.com/drive/v3/files/"


def main():
    out = sys.argv[1]
    raw = os.environ.get("GDRIVE_SA_JSON", "").strip()
    file_id = os.environ.get("GDRIVE_FILE_ID", "").strip()
    if not raw:
        sys.exit("Missing GDRIVE_SA_JSON secret (the robot account's key)")
    if not file_id:
        sys.exit("Missing GDRIVE_FILE_ID")
    creds = service_account.Credentials.from_service_account_info(json.loads(raw), scopes=SCOPES)
    creds.refresh(Request())
    headers = {"Authorization": f"Bearer {creds.token}"}
    params = {"supportsAllDrives": "true"}

    meta = requests.get(API + file_id, headers=headers, timeout=60,
                        params={**params, "fields": "name,mimeType,modifiedTime"})
    if meta.status_code == 404:
        sys.exit("Drive file not found: has the author shared it with the robot email (Viewer)?")
    meta.raise_for_status()
    meta = meta.json()
    if meta.get("mimeType") != "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        sys.exit(f"Drive file is not a .docx (it is {meta.get('mimeType')})")

    data = requests.get(API + file_id, headers=headers, timeout=120, params={**params, "alt": "media"})
    data.raise_for_status()
    with open(out, "wb") as f:
        f.write(data.content)
    print(meta["modifiedTime"])


if __name__ == "__main__":
    main()
