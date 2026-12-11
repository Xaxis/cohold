#!/usr/bin/env bash
# Deploys cohold.space to production on Vercel (project "cohold", team xaxis-projects) and proves
# the live URL serves this commit. Adapted from the owner's shared deploy script.
#
#   tools/site/deploy.sh               deploy HEAD, then check it
#   tools/site/deploy.sh --check       only check that the live URL serves HEAD
#   tools/site/deploy.sh --check SHA   only check that the live URL serves SHA
#
# What goes up is the committed tree at HEAD (git archive), never the working tree, so the build
# marker names exactly what went live and nothing untracked, like .env, is uploaded. Vercel builds
# web/, the project's root directory, from the workspace lockfile.
#
# Production settings are created once and never printed or passed on a command line.
# DATABASE_URL, MAIL_FROM, RESEND_API_KEY, OC_PROJECT_KEY, OC_SIGNING_SECRET, OCHK_CONNECT_KEY and
# the owner's console settings (OPS_ORIGIN, OPS_HEADER, OPS_PUSH_KEY, OPS_ADMIN_KEY, OPS_SITE) and
# who the owner is (OWNER_EMAILS, OWNER_DIDS) come from .env; CODE_SECRET and CRON_SECRET are generated for production alone; PUBLIC_ORIGIN
# is https://cohold.space. A setting that already exists in Vercel is left as it is: to change one,
# delete it there first. Until RESEND_API_KEY is set, email sign-in says mail is not set up and
# people join with a passkey; until the OC keys are set, the orangecheck button is hidden, and until
# OCHK_CONNECT_KEY is, accounts get no orangecheck identity.
#
# A deploy counts only when a production domain proves it: / answers 200 with the security headers
# and this commit's build marker; the icon, stylesheet, manifest, robots and sitemap answer with
# their types; a missing page is a 404; /signin answers 200; /api/health reaches the database; and
# every page in the sitemap is shot at 1440, 1024 and 390 px, light and dark, with no sideways
# scroll and nothing serious from axe (tools/site/shots.ts). A custom domain whose DNS does not
# point at Vercel yet is skipped with the records it needs; the vercel.app domain is always checked.
set -euo pipefail
heavy=()
[[ -x "$HOME/.claude/claude-core/bin/heavy" ]] && heavy=("$HOME/.claude/claude-core/bin/heavy")

team="xaxis-projects"
project="cohold"
apex="cohold.space"

check_only=0
want=""
case "${1:-}" in
"") ;;
--check)
  check_only=1
  want="${2:-}"
  ;;
*)
  echo "usage: tools/site/deploy.sh [--check [SHA]]" >&2
  exit 2
  ;;
esac

root="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
sha="$(git -C "$root" rev-parse --short=7 "${want:-HEAD}^{commit}")" || {
  echo "deploy: $want is not a commit here" >&2
  exit 2
}

fail() {
  echo "deploy FAILED: $*" >&2
  exit 1
}

# --- the token --------------------------------------------------------------------------------
# shellcheck source=tools/lib/vercel.sh
. "$root/tools/lib/vercel.sh"
work="$(mktemp -d "${TMPDIR:-/tmp}/cohold-site.XXXXXX")"
trap 'rm -rf "$work"' EXIT
as_vercel_auth "$root" "$work" || fail "no token"
api() { as_api "$@"; }
body() { as_body "$@"; }
status() { as_status "$@"; }

# --- the project and its domains ----------------------------------------------------------------
settings='{"framework":"nextjs","rootDirectory":"web","sourceFilesOutsideRootDirectory":true,"nodeVersion":"24.x","buildCommand":null,"installCommand":null,"outputDirectory":null}'
res="$(api GET "/v9/projects/$project?slug=$team")"
if [[ "$(status "$res")" == 404 && $check_only == 0 ]]; then
  res="$(api POST "/v11/projects?slug=$team" "{\"name\":\"$project\",\"framework\":\"nextjs\"}")"
  [[ "$(status "$res")" == 200 ]] || fail "could not create project $project: $(body "$res" | head -c 400)"
  echo "created project $project"
fi
[[ "$(status "$res")" == 200 ]] || fail "project $project: $(status "$res") $(body "$res" | head -c 300)"
project_id="$(body "$res" | jq -er .id)"
org_id="$(body "$res" | jq -er .accountId)"

if [[ $check_only == 0 ]]; then
  res="$(api PATCH "/v9/projects/$project_id?slug=$team" "$settings")"
  [[ "$(status "$res")" == 200 ]] || fail "could not apply project settings: $(body "$res" | head -c 400)"
  have="$(body "$(api GET "/v9/projects/$project_id/domains?slug=$team")" | jq -r '.domains[].name')"
  add_domain() { # add_domain JSON NAME
    grep -qxF "$2" <<<"$have" && return 0
    local r
    r="$(api POST "/v10/projects/$project_id/domains?slug=$team" "$1")"
    [[ "$(status "$r")" == 200 ]] || fail "could not add $2: $(body "$r" | head -c 400)"
    echo "added domain $2"
  }
  add_domain "{\"name\":\"$apex\"}" "$apex"
  add_domain "{\"name\":\"www.$apex\",\"redirect\":\"$apex\",\"redirectStatusCode\":308}" "www.$apex"
fi

# --- production settings ------------------------------------------------------------------------
# from_env KEY: the value of KEY in this checkout's .env, quotes removed, or nothing.
from_env() {
  local line v
  [[ -f "$root/.env" ]] || return 0
  line="$(grep -E "^$1=" "$root/.env" | tail -n 1 || true)"
  v="${line#"$1"=}"
  v="${v%\"}" && v="${v#\"}"
  v="${v%\'}" && v="${v#\'}"
  printf '%s' "$v"
}
if [[ $check_only == 0 ]]; then
  res="$(api GET "/v9/projects/$project_id/env?slug=$team")"
  [[ "$(status "$res")" == 200 ]] || fail "could not list settings: $(body "$res" | head -c 300)"
  have_env="$(body "$res" | jq -r '.envs[] | select(.target | index("production")) | .key')"
  # set_env KEY: creates KEY for production from $VALUE, which never reaches a command line.
  set_env() {
    grep -qxF "$1" <<<"$have_env" && return 0
    if [[ -z "${VALUE:-}" ]]; then
      echo "note: $1 is not set in .env, so production runs without it"
      return 0
    fi
    (umask 077 && VALUE="$VALUE" jq -n --arg k "$1" \
      '{key: $k, value: env.VALUE, type: "encrypted", target: ["production"]}' >"$work/env.json")
    local r
    r="$(as_api_file POST "/v10/projects/$project_id/env?slug=$team" "$work/env.json")"
    rm -f "$work/env.json"
    [[ "$(status "$r")" == 201 || "$(status "$r")" == 200 ]] ||
      fail "could not set $1: $(body "$r" | jq -r '.error.message // empty' | head -c 200)"
    echo "set $1 for production"
  }
  for key in DATABASE_URL MAIL_FROM RESEND_API_KEY OC_PROJECT_KEY OC_SIGNING_SECRET OCHK_CONNECT_KEY OPS_ORIGIN OPS_HEADER OPS_PUSH_KEY OPS_ADMIN_KEY OPS_SITE OWNER_EMAILS OWNER_DIDS; do
    VALUE="$(from_env "$key")" set_env "$key"
  done
  VALUE="https://$apex" set_env PUBLIC_ORIGIN
  VALUE="$(openssl rand -hex 32)" set_env CODE_SECRET
  VALUE="$(openssl rand -hex 24)" set_env CRON_SECRET
  # The publication witness's key (DECISIONS D16). Made once and never replaced: charters name its
  # address, and a new key would leave every one of them with a silent witness.
  VALUE="$(openssl rand -hex 32)" set_env WITNESS_KEY
fi

# --- deploy -----------------------------------------------------------------------------------
if [[ $check_only == 0 ]]; then
  if [[ -n "$(git -C "$root" status --porcelain -- web protocol verify package.json pnpm-lock.yaml pnpm-workspace.yaml)" ]]; then
    echo "note: uncommitted changes are not deployed; HEAD ($sha) is"
  fi
  mkdir "$work/src"
  git -C "$root" archive --format=tar HEAD | tar -x -C "$work/src"
  mkdir "$work/src/.vercel"
  printf '{"projectId":"%s","orgId":"%s"}\n' "$project_id" "$org_id" >"$work/src/.vercel/project.json"

  as_vercel_cli
  echo "deploying $sha to $project (production) ..."
  if ! "${as_vercel[@]}" deploy --prod --yes --global-config "$work/vercel" --cwd "$work/src" \
    --build-env "COHOLD_BUILD=$sha" --meta "commit=$sha" >"$work/deploy.log" 2>&1; then
    tail -n 40 "$work/deploy.log" >&2
    fail "vercel deploy"
  fi
  deployment="$(grep -oE 'https://[a-zA-Z0-9.-]+\.vercel\.app' "$work/deploy.log" | sed -n 1p || true)"
  echo "deployed: ${deployment:-unknown}"
fi

# The browser checks come from the same commit as the site they prove.
tools="$root/tools/site"
if [[ $check_only == 0 ]]; then
  ln -s "$root/node_modules" "$work/src/node_modules"
  tools="$work/src/tools/site"
fi

# --- prove it ---------------------------------------------------------------------------------
listing="$(as_production_domains "$project_id" "$team")" || fail "no domain listing"
mapfile -t domains <<<"$listing"
[[ -n "${domains[0]:-}" ]] || fail "the project has no production domain"

dns_todo=()
live=()
for domain in "${domains[@]}"; do
  if [[ "$domain" == *.vercel.app ]]; then
    live+=("$domain")
    continue
  fi
  cfg="$(body "$(api GET "/v6/domains/$domain/config?slug=$team")")"
  if [[ "$(jq -r '.misconfigured' <<<"$cfg")" == "false" ]]; then
    live+=("$domain")
  else
    dns_todo+=("$domain")
  fi
done
[[ -n "${live[0]:-}" ]] || fail "no production domain is reachable yet"

# Once the apex answers, pages live only there (web/server/canonical.ts): passkeys and device keys
# belong to the host they were made on. Every other production host must redirect to it.
aliases=()
if [[ " ${live[*]} " == *" $apex "* ]]; then
  for domain in "${live[@]}"; do [[ "$domain" == "$apex" ]] || aliases+=("$domain"); done
  live=("$apex")
fi

shots="${TMPDIR:-/tmp}/cohold-site-$sha"
mkdir -p "$shots"
find "${TMPDIR:-/tmp}" -maxdepth 1 -type d -name 'cohold-site-*' ! -path "$shots" -mmin +1440 \
  -exec rm -rf {} + 2>/dev/null || true
checks=0

expect_asset() { # expect_asset URL CONTENT-TYPE-PREFIX
  local h
  h="$(curl -sS --max-time 30 -D - -o /dev/null "$1")"
  grep -qE '^HTTP/[0-9.]+ 200' <<<"$h" || fail "$1: $(head -n 1 <<<"$h")"
  grep -qi "^content-type: $2" <<<"$h" || fail "$1: content-type is not $2"
  echo "  ok  $1 (200, $2)"
  checks=$((checks + 1))
}

for domain in "${live[@]}"; do
  url="https://$domain"
  echo "checking $url"
  marker="<meta name=\"cohold-build\" content=\"$sha\"/>"
  for _ in $(seq 1 24); do
    curl -sS --max-time 30 -D "$work/page.headers" -o "$work/page.html" "$url/" || true
    grep -qF "$marker" "$work/page.html" 2>/dev/null && break
    sleep 5
  done
  grep -qE '^HTTP/[0-9.]+ 200' "$work/page.headers" || fail "$url/: $(head -n 1 "$work/page.headers")"
  grep -qF "$marker" "$work/page.html" ||
    fail "$url/ does not serve $sha (it has: $(grep -oE 'cohold-build" content="[^"]*"' "$work/page.html" || echo 'no marker'))"
  grep -qi '^x-content-type-options: nosniff' "$work/page.headers" || fail "$url/: no X-Content-Type-Options"
  grep -qi '^referrer-policy: strict-origin-when-cross-origin' "$work/page.headers" || fail "$url/: wrong Referrer-Policy"
  grep -qi '^x-frame-options: DENY' "$work/page.headers" || fail "$url/: no X-Frame-Options DENY"
  grep -qi "^content-security-policy: default-src 'self'" "$work/page.headers" || fail "$url/: no Content-Security-Policy"
  echo "  ok  $url/ (200, build $sha, nosniff, referrer-policy, frame DENY, CSP)"
  checks=$((checks + 1))

  css="$(grep -oE 'href="/_next/static/[^"]+\.css"' "$work/page.html" | sed -nE '1s/href="([^"]+)"/\1/p' || true)"
  [[ -n "$css" ]] || fail "no stylesheet linked from $url/"
  expect_asset "$url$css" "text/css"
  expect_asset "$url/icon.svg" "image/svg+xml"
  expect_asset "$url/manifest.webmanifest" "application/manifest+json"
  expect_asset "$url/robots.txt" "text/plain"
  expect_asset "$url/sitemap.xml" "application/xml"

  code="$(curl -sS --max-time 30 -o /dev/null -w '%{http_code}' "$url/no-such-page")"
  [[ "$code" == 404 ]] || fail "$url/no-such-page returned $code, not 404"
  echo "  ok  $url/no-such-page (404)"
  checks=$((checks + 1))

  code="$(curl -sS --max-time 30 -o /dev/null -w '%{http_code}' "$url/signin")"
  [[ "$code" == 200 ]] || fail "$url/signin returned $code"
  health="$(curl -sS --max-time 30 "$url/api/health" || true)"
  [[ "$(jq -r '.ok // false' <<<"$health" 2>/dev/null)" == "true" ]] || fail "$url/api/health: ${health:-no answer}"
  echo "  ok  $url/signin (200) and $url/api/health (the database answers)"
  checks=$((checks + 1))

  witness="$(curl -sS --max-time 30 "$url/api/witness" | jq -r '.address // empty' 2>/dev/null || true)"
  [[ "$witness" == bc1p* ]] || fail "$url/api/witness names no witness key (is WITNESS_KEY set?)"
  echo "  ok  $url/api/witness ($witness)"
  checks=$((checks + 1))

  name="${domain//./-}"
  # Its problems go straight to stderr as each is found, so a run cut short still shows them.
  if ! "${heavy[@]}" node "$tools/shots.ts" --url "$url" --out "$shots/$name" >"$work/shots.log"; then
    fail "the pages' shots on $url (tools/site/shots.ts; shots in $shots/$name)"
  fi
  echo "  ok  every page answers as it should, no sideways scroll at 390 px, axe clean; shots in $shots/$name"
  checks=$((checks + 1))
done

for domain in "${aliases[@]}"; do
  code="$(curl -sS --max-time 30 -o /dev/null -w '%{http_code} %{redirect_url}' "https://$domain/v/x?at=1" || true)"
  [[ "$code" == "308 https://$apex/v/x?at=1" ]] ||
    fail "https://$domain/v/x?at=1 answers '$code', not a 308 to https://$apex/v/x?at=1"
  health="$(curl -sS --max-time 30 "https://$domain/api/health" || true)"
  [[ "$(jq -r '.ok // false' <<<"$health" 2>/dev/null)" == "true" ]] ||
    fail "https://$domain/api/health should still answer there: ${health:-no answer}"
  echo "  ok  https://$domain/ (pages 308 to https://$apex, keeping path and query; APIs answer)"
  checks=$((checks + 1))
done

dns_ok() { [[ "$(body "$(api GET "/v6/domains/$1/config?slug=$team")" | jq -r .misconfigured)" == "false" ]]; }
if dns_ok "www.$apex"; then
  code="$(curl -sS --max-time 30 -o /dev/null -w '%{http_code} %{redirect_url}' "https://www.$apex/" || true)"
  [[ "$code" == "308 https://$apex/" ]] || fail "https://www.$apex/ answers '$code', not a 308 to https://$apex/"
  echo "  ok  https://www.$apex/ (308 to https://$apex/)"
  checks=$((checks + 1))
else
  dns_todo+=("www.$apex")
fi

echo "site ok: $sha is live at ${live[*]/#/https://} ($checks checks passed)"
for domain in "${dns_todo[@]}"; do
  cfg="$(body "$(api GET "/v6/domains/$domain/config?slug=$team")")"
  if [[ "$domain" == "$apex" ]]; then
    echo "waiting for DNS: $domain needs an A record for the bare domain (host @):"
    jq -r '.recommendedIPv4 // [] | map(select(.rank == 1)) | .[].value[] | "    A      @    \(.)"' <<<"$cfg"
  else
    echo "waiting for DNS: $domain needs a CNAME record (host www):"
    jq -r '.recommendedCNAME // [] | map(select(.rank == 1)) | .[].value | "    CNAME  www  \(.)"' <<<"$cfg"
  fi
done
