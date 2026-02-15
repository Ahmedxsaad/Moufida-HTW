#!/usr/bin/env bash
set -euo pipefail

RETRIEVAL_API_BASE="${RETRIEVAL_API_BASE:-http://127.0.0.1:8100/api}"
UI_BASE="${UI_BASE:-http://127.0.0.1:3000}"
LLM_BASE_URL="${LLM_BASE_URL:-https://a34b-196-179-209-90.ngrok-free.app}"
LLM_MODEL="${LLM_MODEL:-qwen3:4b-thinking-2507-q4_K_M}"

PASS=0
FAIL=0

retry_curl() {
  local attempts="$1"
  shift
  local i
  for ((i = 1; i <= attempts; i++)); do
    if output=$("$@" 2>/dev/null); then
      printf '%s' "$output"
      return 0
    fi
    sleep 1
  done
  return 1
}

pass() {
  PASS=$((PASS + 1))
  printf '✅ %s\n' "$1"
}

fail() {
  FAIL=$((FAIL + 1))
  printf '❌ %s\n' "$1"
}

printf '\nRunning overlay smoke checks...\n'
printf 'RETRIEVAL_API_BASE=%s\n' "$RETRIEVAL_API_BASE"
printf 'UI_BASE=%s\n' "$UI_BASE"
printf 'LLM_BASE_URL=%s\n\n' "$LLM_BASE_URL"

if body=$(curl -sS -m 10 "$RETRIEVAL_API_BASE/health"); then
  if [[ "$body" == *'"service":"retrieval_service"'* ]]; then
    pass "Retrieval health endpoint"
  else
    fail "Retrieval health endpoint returned unexpected payload"
  fi
else
  fail "Retrieval health endpoint unreachable"
fi

if body=$(curl -sS -m 12 -X POST "$RETRIEVAL_API_BASE/search/text" \
  -H 'Content-Type: application/json' \
  -d '{"query":"overlay smoke check","limit":3,"with_explanation":true}'); then
  if [[ "$body" == *'"results":'* ]]; then
    pass "Retrieval search endpoint"
  else
    fail "Retrieval search endpoint returned no results field"
  fi
else
  fail "Retrieval search endpoint unreachable"
fi

if body=$(retry_curl 3 curl -sS -m 30 "$LLM_BASE_URL/api/generate" \
  -H 'Content-Type: application/json' \
  -H 'ngrok-skip-browser-warning: true' \
  -d "{\"model\":\"$LLM_MODEL\",\"prompt\":\"Return exactly SMOKE_OK\",\"stream\":false}"); then
  if [[ "$body" == *'SMOKE_OK'* ]]; then
    pass "Hosted LLM non-stream endpoint"
  else
    fail "Hosted LLM non-stream response did not contain SMOKE_OK"
  fi
else
  fail "Hosted LLM non-stream endpoint unreachable"
fi

set +o pipefail
if body=$(retry_curl 3 bash -lc "curl -sS -m 30 -N '$LLM_BASE_URL/api/generate' \
  -H 'Content-Type: application/json' \
  -H 'ngrok-skip-browser-warning: true' \
  -d '{\"model\":\"$LLM_MODEL\",\"prompt\":\"Return exactly STREAM_OK\",\"stream\":true}' | head -n 4"); then
  set -o pipefail
  if [[ -n "$body" ]]; then
    pass "Hosted LLM stream endpoint"
  else
    fail "Hosted LLM stream endpoint produced no output"
  fi
else
  set -o pipefail
  fail "Hosted LLM stream endpoint unreachable"
fi

if [[ "$(curl -s -o /dev/null -w '%{http_code}' "$UI_BASE/")" == "200" ]]; then
  pass "UI route /"
else
  fail "UI route /"
fi

if [[ "$(curl -s -o /dev/null -w '%{http_code}' "$UI_BASE/install")" == "200" ]]; then
  pass "UI route /install"
else
  fail "UI route /install"
fi

printf '\nSmoke summary: %d passed, %d failed\n' "$PASS" "$FAIL"

if (( FAIL > 0 )); then
  exit 1
fi
