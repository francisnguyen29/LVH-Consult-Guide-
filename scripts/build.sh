#!/usr/bin/env bash
# Assemble the publishable site in _site/ (what Vercel serves).
#   site/*            -> _site/
#   data/guide.json   -> _site/data/guide.json
#   one page per specialty at /<id>, sitemap.xml, robots.txt (scripts/prerender.js)
# and stamp the service-worker cache version with the commit SHA.
set -euo pipefail
cd "$(dirname "$0")/.."

GUIDE="${1:-data/guide.json}"
VERSION="${GITHUB_SHA:-${VERCEL_GIT_COMMIT_SHA:-$(git rev-parse --short HEAD 2>/dev/null || date +%s)}}"

rm -rf _site
mkdir -p _site/data
cp -R site/. _site/
cp "$GUIDE" _site/data/guide.json
sed -i.bak "s/__BUILD__/${VERSION}/" _site/sw.js && rm _site/sw.js.bak
node scripts/prerender.js _site
touch _site/.nojekyll
echo "Built _site (version ${VERSION})"
