#!/usr/bin/env bash
# 원커맨드: 빌드 -> (git 커밋·푸시) -> Netlify 배포
# 사용법:
#   ./scripts/update-and-deploy.sh              # 빌드 + 푸시 + 배포
#   SKIP_GIT=1 ./scripts/update-and-deploy.sh   # 빌드 + 배포만
#   NETLIFY_AUTH_TOKEN=xxx ./scripts/update-and-deploy.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SITE_NAME="${NETLIFY_SITE_NAME:-stay-pick-guide}"
TOKEN="${NETLIFY_AUTH_TOKEN:-}"
if [ -z "$TOKEN" ]; then
  for candidate in "$ROOT/.netlify-token" "$ROOT/../../.config/netlify/token"; do
    if [ -f "$candidate" ]; then TOKEN="$(cat "$candidate")"; break; fi
  done
fi
if [ -z "$TOKEN" ]; then
  echo "[deploy] Netlify 토큰이 없습니다. NETLIFY_AUTH_TOKEN 환경변수나 .netlify-token 파일로 넣어주세요." >&2
  exit 1
fi

echo "[1/4] build"
node scripts/build.mjs

echo "[2/4] git"
if [ "${SKIP_GIT:-0}" != "1" ] && [ -d .git ]; then
  git add -A
  if git diff --cached --quiet; then
    echo "  변경 없음 — 커밋 생략"
  else
    git commit -m "content: 숙소 데이터 갱신 $(date +%Y-%m-%d\ %H:%M)"
  fi
  git push origin HEAD
else
  echo "  건너뜀 (SKIP_GIT=${SKIP_GIT:-0}, git=$( [ -d .git ] && echo yes || echo no ))"
fi

echo "[3/4] netlify site"
SITE_ID=""
if [ -f .netlify-site-id ]; then SITE_ID="$(cat .netlify-site-id)"; fi
if [ -z "$SITE_ID" ]; then
  SITE_ID="$(curl -s -H "Authorization: Bearer $TOKEN" \
    "https://api.netlify.com/api/v1/sites?name=$SITE_NAME" \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);const a=Array.isArray(j)?j:[];const hit=a.find(x=>x.name==="'"$SITE_NAME"'");console.log(hit?hit.id:"")}catch(e){console.log("")}})')"
fi
if [ -z "$SITE_ID" ]; then
  echo "  사이트 생성: $SITE_NAME"
  SITE_ID="$(curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d "{\"name\":\"$SITE_NAME\"}" https://api.netlify.com/api/v1/sites \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);if(j.id)console.log(j.id);else{console.error(JSON.stringify(j));process.exit(1)}})')"
fi
echo "$SITE_ID" > .netlify-site-id
echo "  site id: $SITE_ID"

echo "[4/4] deploy (zip)"
rm -f dist.zip
if command -v zip >/dev/null 2>&1; then
  (cd dist && zip -qr ../dist.zip .)
else
  python3 - <<'PY'
import os, zipfile
root = 'dist'
with zipfile.ZipFile('dist.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for base, _, files in os.walk(root):
        for f in files:
            p = os.path.join(base, f)
            z.write(p, os.path.relpath(p, root))
PY
fi
RESP="$(curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/zip" \
  --data-binary @dist.zip "https://api.netlify.com/api/v1/sites/$SITE_ID/deploys")"
DEPLOY_ID="$(printf '%s' "$RESP" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);if(!j.id){console.error(JSON.stringify(j));process.exit(1)}console.log(j.id)})')"
echo "  deploy id: $DEPLOY_ID"

for i in $(seq 1 40); do
  STATE="$(curl -s -H "Authorization: Bearer $TOKEN" "https://api.netlify.com/api/v1/deploys/$DEPLOY_ID" \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).state)}catch(e){console.log("unknown")}})')"
  echo "  state: $STATE"
  case "$STATE" in
    ready) break ;;
    error) echo "[deploy] 실패" >&2; exit 1 ;;
  esac
  sleep 3
done

URL="$(curl -s -H "Authorization: Bearer $TOKEN" "https://api.netlify.com/api/v1/sites/$SITE_ID" \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(j.ssl_url||j.url||"")})')"
echo "[done] $URL"
