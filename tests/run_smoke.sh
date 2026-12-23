#!/usr/bin/env bash
# Runs tests/smoke_site.py against the local Firebase emulators (no real data is touched).
# Needs: Node (for npx firebase-tools), Java, Python 3 with Playwright.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
# same rules as production, with a test owner
owner=$(printf %s owner@example.test | sha256sum | cut -d" " -f1)
sed -E "s/== '[0-9a-f]{64}'/== '$owner'/" firestore.rules > "$tmp/firestore.rules"
cat > "$tmp/firebase.json" <<JSON
{ "firestore": { "rules": "firestore.rules" },
  "emulators": { "firestore": { "port": 8080 }, "auth": { "port": 9099 }, "ui": { "enabled": false }, "singleProjectMode": true } }
JSON
python3 -m http.server 8777 --directory standalone >/dev/null 2>&1 &
srv=$!
trap 'kill $srv 2>/dev/null; rm -rf "$tmp"' EXIT
# older Java: FIREBASE_TOOLS=firebase-tools@14 tests/run_smoke.sh
npx --yes "${FIREBASE_TOOLS:-firebase-tools}" emulators:exec --project shows-ive-seen --config "$tmp/firebase.json" --only firestore,auth \
  "python3 $(pwd)/tests/smoke_site.py"
