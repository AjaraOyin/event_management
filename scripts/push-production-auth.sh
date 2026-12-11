#!/usr/bin/env bash
# Pushes the production auth settings (deploy/production/supabase/config.toml)
# to the hosted Supabase project:
#
#   bash scripts/push-production-auth.sh <project-ref>
#
# The SMTP login, password and sender address are read from .env.local
# (SUPABASE_AUTH_SMTP_USER, SUPABASE_AUTH_SMTP_PASS, EMAIL_FROM_ADDRESS) and
# never printed. Email templates are copied from supabase/templates (single source).
set -euo pipefail
REF="${1:?usage: bash scripts/push-production-auth.sh <project-ref>}"
mkdir -p deploy/production/supabase/templates
cp supabase/templates/*.html deploy/production/supabase/templates/
read_env() {
  python -c "import re,sys;m=re.search(r'^'+sys.argv[1]+r'=\"?([^\"\n]*)',open('.env.local',encoding='utf-8').read(),re.M);print(m.group(1) if m else '')" "$1"
}
export SUPABASE_AUTH_SMTP_USER="$(read_env SUPABASE_AUTH_SMTP_USER)"
export SUPABASE_AUTH_SMTP_PASS="$(read_env SUPABASE_AUTH_SMTP_PASS)"
export EMAIL_FROM_ADDRESS="$(read_env EMAIL_FROM_ADDRESS)"
for v in SUPABASE_AUTH_SMTP_USER SUPABASE_AUTH_SMTP_PASS EMAIL_FROM_ADDRESS; do
  [ -n "${!v}" ] || { echo "Missing $v in .env.local" >&2; exit 1; }
done
npx supabase --workdir deploy/production config push --remote="$REF" --yes 2>&1 \
  | sed -E 's/(xsmtpsib-)[A-Za-z0-9-]+/\1***/g' | grep -oE '"message":"[^"]*"' || true
