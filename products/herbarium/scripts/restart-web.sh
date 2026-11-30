#!/usr/bin/env bash
# Rebuilds the Herbarium web app from the working tree and restarts the one server of this run on localhost:4114.
# Run from the repository root:  bash products/herbarium/scripts/restart-web.sh
# It ends only the `serve.mjs --cwd apps/herbarium --port 4114` process and its child, never anything else.
# The server variables come from the documented local sources (DATABASE_URL and OBJECT_STORE_* of .env,
# ENCRYPTION_KEY_REF of .env.example) and are never printed. NODE_ENV and the shell's NEXT_PUBLIC_* variables are
# removed: NODE_ENV breaks `next build` ("<Html> should not be imported ..."), and a shell NEXT_PUBLIC_* value would
# override apps/herbarium/.env.local.
set -euo pipefail

[ -f pnpm-workspace.yaml ] || { echo "restart-web: run it from the repository root" >&2; exit 2; }

clean=(env -u NODE_ENV -u NEXT_PUBLIC_FIREBASE_CONFIG -u NEXT_PUBLIC_APPCHECK_DEBUG -u __NEXT_PROCESSED_ENV)
log="${TMPDIR:-/tmp}/hb-web.log"

stop_web() {
  powershell -NoProfile -ExecutionPolicy Bypass -File products/herbarium/scripts/stop-web.ps1
}

# the server is stopped before the build: a build must never rewrite .next under a running server
# the lock name is this script's own: callers often run it under `par lock devstack`, and taking that lock again here waits for itself
stop_web
"${clean[@]}" -u FIREBASE_SERVICE_ACCOUNT_JSON node tooling/parallel/bin/par.mjs lock hb-web-build -- pnpm --filter herbarium build

(
  set -a
  . <(grep -E '^(DATABASE_URL|OBJECT_STORE_[A-Z_]+)=' .env | tr -d '\r')
  . <(grep -E '^ENCRYPTION_KEY_REF=' .env.example | tr -d '\r')
  set +a
  if grep -q -m1 '^FIREBASE_SERVICE_ACCOUNT_JSON=' .env 2>/dev/null; then
    export FIREBASE_SERVICE_ACCOUNT_JSON="$(grep -m1 '^FIREBASE_SERVICE_ACCOUNT_JSON=' .env | cut -d= -f2- | tr -d '\r')"
  fi
  export FP_API_ORIGIN=http://127.0.0.1:4101 RELEASE_VERSION=0.1.0-e2e
  "${clean[@]}" nohup node tooling/dev/serve.mjs --cwd apps/herbarium --port 4114 --mode start > "$log" 2>&1 &
)

for _ in $(seq 1 24); do
  code=$(curl -s -m 4 -o /dev/null -w '%{http_code}' http://localhost:4114/dashboard || true)
  if [ "$code" = "200" ]; then
    echo "restart-web: OK (200 on http://localhost:4114/dashboard, log $log)"
    exit 0
  fi
  sleep 5
done
echo "restart-web: FAIL, no 200 from http://localhost:4114/dashboard; read $log" >&2
exit 1
