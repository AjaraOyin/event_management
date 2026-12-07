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
curl -s -o /dev/null -X POST "http://127.0.0.1:54321/auth/v1/otp?redirect_to=$RT" -H "apikey: $KEY" -H "Content-Type: application/json" -d "{\"email\":\"$EMAIL\",\"create_user\":true}"
sleep 2
ID=$(curl -s "$M/api/v1/messages" | python -c "import sys,json;print(json.load(sys.stdin)['messages'][0]['ID'])")
LINK=$(curl -s "$M/api/v1/message/$ID" | python -c "import sys,json,re,html;print(html.unescape(re.search(r'href=\"([^\"]+auth/confirm[^\"]+)\"',json.load(sys.stdin)['HTML']).group(1)))")
rm -f "$JAR"; curl -s -c "$JAR" -o /dev/null "$LINK"
echo "signed in $EMAIL"
