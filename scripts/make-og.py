#!/usr/bin/env python3
"""스테이픽 OG 카드(1200x630) 생성 — 페이지별 제목/가격 요약을 넣은 브랜드 이미지.
호텔 사진은 저작권 문제로 쓰지 않고, 표·숫자를 시각화한 자체 제작 카드만 만든다.
"""
import json, os, glob
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public/assets/og')
os.makedirs(OUT, exist_ok=True)
FONT = os.environ.get('NOTO_KR_FONT', '/workspace/NotoSansKR-Variable.ttf')
W, H = 1200, 630

site = json.load(open(f'{ROOT}/data/site.json'))
guides = [json.load(open(p)) for p in sorted(glob.glob(f'{ROOT}/data/guides/*.json'))]
guides.sort(key=lambda g: g.get('order', 0))


def f(size, weight=700):
    ft = ImageFont.truetype(FONT, size)
    try:
        ft.set_variation_by_axes([weight])
    except Exception:
        pass
    return ft


def wrap(draw, text, font, maxw):
    words = text.split(' ')
    lines, cur = [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if draw.textlength(t, font=font) <= maxw:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def krw(n):
    return f'{round(n/10000):,}만원'


def card(path, eyebrow, title, bullets, footer):
    im = Image.new('RGB', (W, H), '#0B1220')
    d = ImageDraw.Draw(im)
    # 배경 그라데이션
    for y in range(H):
        t = y / H
        d.line([(0, y), (W, y)], fill=(int(11 + 12 * t), int(18 + 20 * t), int(32 + 40 * t)))
    # 강조 바
    d.rectangle([0, 0, 14, H], fill='#2563EB')
    d.text((72, 64), eyebrow, font=f(30, 500), fill='#93B4FF')
    y = 120
    for line in wrap(d, title, f(62, 800), W - 150)[:3]:
        d.text((72, y), line, font=f(62, 800), fill='#FFFFFF')
        y += 82
    y += 24
    for b in bullets[:4]:
        d.ellipse([76, y + 18, 92, y + 34], fill='#2563EB')
        d.text((110, y), b, font=f(34, 500), fill='#D8E2F2')
        y += 56
    d.text((72, H - 78), footer, font=f(28, 400), fill='#7E8CA3')
    d.text((W - 300, H - 78), 'STAYPICK', font=f(28, 800), fill='#2563EB')
    im.save(path, optimize=True)
    return path


made = []
# 홈
tot = sum(len(g['hotels']) for g in guides)
made.append(card(f'{OUT}/home.png', 'StayPick · 롱테일 숙소 비교',
                 '검색 결과 100개 말고, 내 조건에 맞는 5곳만',
                 [f'도시 {len(guides)}곳 · 숙소 {tot}곳 직접 비교',
                  '예산·역 도보·대욕장·수영장·인원 조건 필터',
                  '광고 문구 대신 실제 후기의 단점까지',
                  '1박 가격은 범위로, 화면에서 바로 표 비교'],
                 f'최종 업데이트 {site["updatedAt"]}'))

for g in guides:
    ks = []
    for h in g['hotels']:
        rate = site['fx'].get(h['currency'])
        if rate:
            ks.append(h['priceFrom'] * rate)
    lo = min(ks) if ks else 0
    hi = max(ks) if ks else 0
    tags = []
    for h in g['hotels']:
        for t in h.get('tags', []):
            if t not in tags:
                tags.append(t)
    label = {'onsen': '대욕장', 'pool': '수영장', 'sauna': '사우나', 'family': '가족실', 'kitchen': '주방', 'beach': '비치프론트'}
    made.append(card(
        f"{OUT}/{g['slug']}.png",
        f"{g['region']} · {len(g['hotels'])}곳 비교",
        g['title'],
        [f"1박 약 {krw(lo)}~{krw(hi)} (2인 기준)",
         ' · '.join(label.get(t, t) for t in tags[:4]),
         g['shortLead'][:44],
         '단점·주의점까지 표로 비교'],
        f"조사 기준일 {g['updated']}"))

for p in made:
    print(p, os.path.getsize(p) // 1024, 'KB')
