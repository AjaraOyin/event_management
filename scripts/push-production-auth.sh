#!/usr/bin/env bash
# Pushes the production auth settings (deploy/production/supabase/config.toml)
# to the hosted Supabase project. The SMTP password is read from .env.local and
# never printed. Email templates are copied from supabase/templates (single source).
set -euo pipefail
REF="${1:-uloegwszjccxchivnydo}"
mkdir -p deploy/production/supabase/templates
cp supabase/templates/*.html deploy/production/supabase/templates/
export SUPABASE_AUTH_SMTP_PASS="$(python -c "import re;print(re.search(r'^SUPABASE_AUTH_SMTP_PASS=\"?([^\"\n]*)',open('.env.local',encoding='utf-8').read(),re.M).group(1))")"
npx supabase --workdir deploy/production config push --remote="$REF" --yes 2>&1 \
  | sed -E 's/(xsmtpsib-)[A-Za-z0-9-]+/\1***/g' | grep -oE '"message":"[^"]*"' || true
