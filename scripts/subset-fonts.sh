#!/usr/bin/env bash
# dist/ 의 9개 페이지에 실제로 쓰인 글자만 남긴 서브셋 웹폰트를 만든다.
# 원본 폰트(NotoSansKR-regular.woff2 / -bold.woff2)는 fonts-src/ 에 보관.
# 사용: bash scripts/subset-fonts.sh   (빌드 후, 배포 전에 실행)
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p scripts/.build
python3 - <<'PY'
import glob, re
chars = set()
for p in glob.glob('dist/**/*.html', recursive=True):
    h = open(p, encoding='utf-8').read()
    h = re.sub(r'<(script|style)[^>]*>.*?</\1>', ' ', h, flags=re.S | re.I)
    chars |= set(h)
chars |= set('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz·—–…“”‘’()[]{}<>%&@#/\\|+-*=~^_:;,.!?₩¥$')
chars = {c for c in chars if c.strip() or c == ' '}
open('scripts/.build/subset_chars.txt', 'w', encoding='utf-8').write(''.join(sorted(chars)))
print('glyphs', len(chars))
PY
for n in NotoSansKR-regular NotoSansKR-bold; do
  pyftsubset "fonts-src/$n.woff2" --text-file=scripts/.build/subset_chars.txt \
    --flavor=woff2 --output-file="public/assets/fonts/$n.sub.woff2" \
    --layout-features='*' --no-hinting --desubroutinize --name-IDs='*'
  ls -lh "public/assets/fonts/$n.sub.woff2"
done
