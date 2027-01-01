#!/usr/bin/env bash
# Signs in, opens a ticket and checks it is listed. Usage: smoke.sh URL PASSWORD
set -euo pipefail
URL=$1 PASSWORD=$2 JAR=$(mktemp)
trap 'rm -f "$JAR"' EXIT
curl -sf --retry 60 --retry-delay 3 --retry-all-errors "$URL/ready" >/dev/null
curl -s -c "$JAR" -o /dev/null --data-urlencode username=admin --data-urlencode "password=$PASSWORD" "$URL/login"
CSRF=$(curl -sf -b "$JAR" "$URL/" | grep -o 'name="csrf" value="[^"]*"' | head -1 | cut -d'"' -f4)
curl -s -b "$JAR" -o /dev/null --data-urlencode "csrf=$CSRF" --data-urlencode "title=smoke test ticket" -d priority=low "$URL/tickets"
curl -sf -b "$JAR" "$URL/" | grep -q "smoke test ticket"
echo "smoke test passed"
