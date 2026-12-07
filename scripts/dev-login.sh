#!/usr/bin/env bash
# Dev helper: signs a seeded user in via magic link (Mailpit) and writes a cookie jar.
#   scripts/dev-login.sh admin@demo.example.test /path/to/cookies.txt
set -euo pipefail
export MSYS_NO_PATHCONV=1  # Git Bash: stop rewriting "/dashboard" into a Windows path
EMAIL="$1"; JAR="$2"; NEXT="${3:-/dashboard}"
KEY=$(grep '^NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=' .env.local | cut -d= -f2 | tr -d '"')
M=http://127.0.0.1:54324
RT=$(python -c "import urllib.parse,sys;print(urllib.parse.quote('http://localhost:3000/auth/confirm?next='+sys.argv[1],safe=''))" "$NEXT")
curl -s -X DELETE "$M/api/v1/messages" >/dev/null
curl -s -X POST "http://127.0.0.1:54321/auth/v1/otp?redirect_to=$RT" -H "apikey: $KEY" -H "Content-Type: application/json" -d "{\"email\":\"$EMAIL\",\"create_user\":true}" > /dev/null
# wait (up to ~10s) for the magic link to land in Mailpit
ID=$(python - "$M" "$EMAIL" <<'PY'
import json, sys, time, urllib.request
base, email = sys.argv[1], sys.argv[2]
for _ in range(40):
    msgs = json.load(urllib.request.urlopen(f"{base}/api/v1/messages"))["messages"]
    hit = [m for m in msgs if m["To"][0]["Address"].lower() == email.lower()]
    if hit:
        print(hit[0]["ID"]); break
    time.sleep(0.25)
else:
    sys.exit("magic link email never arrived")
PY
)
LINK=$(curl -s "$M/api/v1/message/$ID" | python -c "import sys,json,re,html;print(html.unescape(re.search(r'href=\"([^\"]+auth/confirm[^\"]+)\"',json.load(sys.stdin)['HTML']).group(1)))")
rm -f "$JAR"; curl -s -c "$JAR" "$LINK" > /dev/null
echo "signed in $EMAIL"
