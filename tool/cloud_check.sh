#!/usr/bin/env bash
# Checks PassKey Vault's Firebase project setup with the values in src/cloud/firebase.ts.
# Same check as RecKip Vault and RecKip Spend (each app has its own Firebase project).
# Creates a throwaway account, checks Firestore and its rules, then deletes the account.
set -u
cd "$(dirname "$0")/.."
CFG=src/cloud/firebase.ts
KEY=$(sed -n "s/.*apiKey: '\([^']*\)'.*/\1/p" $CFG | head -1)
PROJECT=$(sed -n "s/.*projectId: '\([^']*\)'.*/\1/p" $CFG | head -1)
[ -z "$KEY" ] && { echo "No apiKey in $CFG"; exit 0; }
AUTH=https://identitytoolkit.googleapis.com/v1/accounts
DOCS=https://firestore.googleapis.com/v1/projects/$PROJECT/databases/\(default\)/documents
pass=0; fail=0
ok()  { echo "PASS  $1"; pass=$((pass+1)); }
bad() { echo "FAIL  $1"; echo "      $2" | head -c 600; echo; fail=$((fail+1)); }
call() { rm -f /tmp/out.json; curl -s -o /tmp/out.json -w "%{http_code}" "$@"; }
j() { python3 -c "import json;d=json.load(open('/tmp/out.json'));print($1)" 2>/dev/null; }

EMAIL="setup-check-$(date +%s)@example.com"
code=$(call -X POST "$AUTH:signUp?key=$KEY" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"check-$RANDOM-pass\",\"returnSecureToken\":true}")
if [ "$code" = 200 ]; then
  ok "Email/Password sign-in is turned on"
  TOKEN=$(j "d['idToken']"); UID_=$(j "d['localId']")
else
  bad "Email/Password sign-in" "$(cat /tmp/out.json)"; TOKEN=""
fi

code=$(call -X POST "$AUTH:createAuthUri?key=$KEY" -H 'Content-Type: application/json' \
  -d '{"providerId":"google.com","continueUri":"http://localhost"}')
if [ "$code" = 200 ] && [ -n "$(j "d.get('authUri','')")" ]; then ok "Google sign-in is turned on"; else bad "Google sign-in" "$(cat /tmp/out.json)"; fi

# Google sign-in on the website only works from an authorized domain.
code=$(call -X POST "$AUTH:createAuthUri?key=$KEY" -H 'Content-Type: application/json' \
  -d '{"providerId":"google.com","continueUri":"https://reckip.github.io/pass-app/app/"}')
if [ "$code" = 200 ]; then ok "reckip.github.io is an authorized domain (Google sign-in on the website)"; else bad "Add reckip.github.io to Authentication → Settings → Authorized domains" "$(cat /tmp/out.json)"; fi

if [ -n "$TOKEN" ]; then
  code=$(call -X PATCH "$DOCS/users/$UID_" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
    -d '{"fields":{"check":{"stringValue":"ok"}}}')
  if [ "$code" = 200 ]; then ok "Firestore exists and an account can write its own copy"; else bad "Firestore write to own copy (database created? rules published?)" "$(cat /tmp/out.json)"; fi
  code=$(call "$DOCS/users/$UID_" -H "Authorization: Bearer $TOKEN")
  [ "$code" = 200 ] && ok "An account can read its own copy" || bad "Read own copy" "$(cat /tmp/out.json)"
  code=$(call -X PATCH "$DOCS/users/someone-else" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
    -d '{"fields":{"check":{"stringValue":"x"}}}')
  [ "$code" = 403 ] && ok "Rules block writing another account's copy" || bad "Rules should block other accounts (got $code). Paste firestore.rules into Firestore → Rules" "$(cat /tmp/out.json)"
  code=$(call -X PATCH "$DOCS/other/test" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
    -d '{"fields":{"check":{"stringValue":"x"}}}')
  [ "$code" = 403 ] && ok "Rules block everything else" || bad "Rules should block other collections (got $code)" "$(cat /tmp/out.json)"
  call -X DELETE "$DOCS/users/$UID_" -H "Authorization: Bearer $TOKEN" >/dev/null
fi

code=$(call -X POST "$DOCS/feedback?key=$KEY" -H 'Content-Type: application/json' -d "{\"fields\":{
  \"kind\":{\"stringValue\":\"feedback\"},\"name\":{\"stringValue\":\"Setup check\"},\"email\":{\"stringValue\":\"\"},
  \"message\":{\"stringValue\":\"Automatic setup check from the build. Safe to delete.\"},\"source\":{\"stringValue\":\"website\"},
  \"createdAt\":{\"timestampValue\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}}}")
[ "$code" = 200 ] && ok "Website contact form can send messages" || bad "Contact form (feedback rule)" "$(cat /tmp/out.json)"
code=$(call "$DOCS/feedback?key=$KEY")
[ "$code" = 403 ] && ok "Contact messages can't be read from outside the console" || bad "Feedback should not be readable (got $code)" "$(cat /tmp/out.json)"

code=$(call "https://www.googleapis.com/drive/v3/files?key=$KEY")
if [ "$code" = 000 ] || [ ! -s /tmp/out.json ]; then
  bad "Google Drive API: no answer from Google" ""
elif grep -q "accessNotConfigured\|SERVICE_DISABLED\|has not been used" /tmp/out.json; then
  bad "Google Drive API is not turned on (Google Cloud console → APIs & Services → enable Google Drive API)" "$(head -c 300 /tmp/out.json)"
else ok "Google Drive API is turned on"; fi

# Android Google sign-in needs the signing key's SHA-1 registered on the Android app in Firebase,
# which then appears in google-services.json as an Android OAuth client.
GS=android/app/google-services.json
KS=android/app/passkeyvault-test.keystore
if [ -f "$GS" ] && [ -f "$KS" ] && command -v keytool >/dev/null; then
  SHA=$(keytool -list -v -keystore "$KS" -storepass passkeyvault-test -alias passkeyvault 2>/dev/null | sed -n 's/.*SHA1: //p' | tr -d ':' | tr 'A-F' 'a-f')
  if python3 -c "import json,sys;d=json.load(open('$GS'));sys.exit(0 if any(o.get('android_info',{}).get('certificate_hash','').lower()=='$SHA' for c in d['client'] for o in c.get('oauth_client',[])) else 1)"; then
    ok "Android app has the test key's SHA-1 (Google sign-in on Android)"
  else
    bad "Android Google sign-in: add SHA-1 $(keytool -list -v -keystore "$KS" -storepass passkeyvault-test -alias passkeyvault 2>/dev/null | sed -n 's/.*SHA1: //p') to the Android app in Firebase → Project settings, then replace $GS" "google-services.json has no Android OAuth client for this key"
  fi
  PID=$(python3 -c "import json;print(json.load(open('$GS'))['project_info']['project_id'])")
  [ "$PID" = "$PROJECT" ] && ok "google-services.json is for $PROJECT" || bad "google-services.json is for $PID, the app uses $PROJECT" ""
fi

[ -n "$TOKEN" ] && call -X POST "$AUTH:delete?key=$KEY" -H 'Content-Type: application/json' -d "{\"idToken\":\"$TOKEN\"}" >/dev/null && echo "      (test account deleted)"
echo "RESULT: $pass passed, $fail failed"
