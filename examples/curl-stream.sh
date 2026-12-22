#!/usr/bin/env bash
# Talk to a running Infinito server (node bin/infinito.mjs) with nothing but curl.
set -euo pipefail
BASE="${1:-http://localhost:8787}"

echo "── channels"
curl -s "$BASE/api/channels" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const c of JSON.parse(s).channels)console.log(" •",c.id,"—",c.name,"—",c.materialCount,"materials")})'

echo
echo "── one streamed shard (SSE: meta → delta* → ready)"
curl -sN "$BASE/api/shard?channel=cosmos-rewind-zh" | sed -u 's/^/  /'

echo
echo "── like the newest shard, then read the interest vector"
# Take the last shard id the server minted for this channel.
ID=$(curl -sN "$BASE/api/interest" >/dev/null; curl -s "$BASE/api/channels" >/dev/null; \
     curl -sN "$BASE/api/shard?channel=curiosity-wire" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const m=s.match(/event: meta\ndata: (.*)\n/);console.log(JSON.parse(m[1]).id)})')
curl -s -X POST "$BASE/api/feedback" -H 'content-type: application/json' \
  -d "{\"shardId\":\"$ID\",\"signal\":\"like\",\"dwellMs\":4200}"
echo
curl -s "$BASE/api/interest"
echo