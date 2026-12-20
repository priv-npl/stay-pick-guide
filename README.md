# 스테이픽 (stay-pick-guide)

일본·동남아 롱테일 숙소 비교 정적 사이트. JSON 데이터만 고치고 스크립트 한 번 돌리면
HTML · `sitemap.xml` · `robots.txt`가 다시 만들어지고, 그대로 GitHub와 Netlify에 배포됩니다.

- 라이브: https://stay-pick-guide.netlify.app
- 저장소: https://github.com/priv-npl/stay-pick-guide

## 구조

```
data/
  site.json          사이트 이름·설명·환율·필터 옵션·제휴 고지·조사 기준
  affiliate.json     트립닷컴 allianceId/sid 설정 (여기만 채우면 전 페이지 제휴 링크화)
  guides/*.json      가이드 1개 = JSON 1개 (숙소 5곳, 팁, FAQ, 출처)
public/
  assets/style.css   디자인 (자체 호스팅 Noto Sans KR 포함)
  assets/app.js      조건 필터 (표 + 카드 동시 필터)
scripts/
  build.mjs          빌드: data → dist
  serve.mjs          로컬 미리보기 (node scripts/serve.mjs)
  update-and-deploy.sh  원커맨드: 빌드 → git push → Netlify 배포
```

## 새 가이드 추가

1. `data/guides/`에 JSON 하나를 추가합니다. 기존 파일을 복사해 아래 필드를 바꾸면 됩니다.
   - `slug` (URL), `order`, `region`, `navLabel`, `city`(`slug`,`id`: 트립닷컴 도시 ID), `title`, `metaTitle`, `description`, `lead`
   - `hotels[]`: `id`, `name`, `nameLocal`, `walk`, `walkNote`, `priceFrom`/`priceTo`/`currency`, `priceBasis`, `maxGuests`, `tags`(`onsen`·`pool`·`sauna`·`family`·`kitchen`·`beach`), `rooms`, `strengths[]`, `weaknesses[]`, `bestFor`, `source`
   - `quickPicks[]`, `tips[]`, `faq[]`, `sources[]`
   - (선택) `walkHeader`, `filterLabels` — 역 대신 '해변까지'처럼 기준을 바꿀 때
   - `updated`(조사 기준일)와 `modified`(페이지 수정일·선택, 없으면 `updated` 사용) — `modified`는 JSON-LD `dateModified`·`article:modified_time`·sitemap `lastmod`에 쓰이고, 푸터 최종 업데이트는 `data/site.json`의 `updatedAt`을 따릅니다.
2. `npm run build` (또는 `node scripts/build.mjs`)로 확인합니다.
3. `bash scripts/update-and-deploy.sh`로 배포합니다.

## 트립닷컴 제휴 링크로 전환

`data/affiliate.json`의 `allianceId`와 `sid`만 채우고 다시 빌드하면 됩니다.

```json
{ "allianceId": "파트너스에서 받은 값", "sid": "파트너스에서 받은 값" }
```

- 비어 있으면 `https://kr.trip.com/hotels/{도시}-hotels-list-{도시ID}/` 공식 검색 URL로 나갑니다.
- 값이 있으면 위 URL 뒤에 `?Allianceid=..&SID=..(&ouid=..)&trip_sub1={가이드}-{숙소}`가 자동으로 붙습니다. 파라미터 표기(`Allianceid`/`SID`)는 트립닷컴 파트너스 링크 생성기가 내보내는 형식 그대로입니다.
- `trip_sub1`으로 가이드·숙소별 유입을 구분할 수 있습니다.
- 현재 계정: Alliance ID `11636157`, SID `337784007` (2026-12-07 승인).

## 배포

```bash
export NETLIFY_AUTH_TOKEN=...      # 또는 워크스페이스 .config/netlify/token 사용
bash scripts/update-and-deploy.sh  # 빌드 + 커밋/푸시 + Netlify zip 배포
SKIP_GIT=1 bash scripts/update-and-deploy.sh   # 푸시 없이 배포만
```

- Netlify 사이트: `stay-pick-guide` (site id는 `.netlify-site-id`에 캐시, git 제외)
- `dist/`와 `dist.zip`은 커밋하지 않습니다(.gitignore).

## 콘텐츠 원칙

- 숙소는 실제로 존재하는 곳만, 공식 홈페이지·주요 예약 사이트를 대조해 적습니다.
- 가격은 한 점이 아니라 범위로 쓰고, 기준(2인 1박·세금 포함·조식 별도 여부)을 카드에 명시합니다.
- 단점·주의점을 반드시 1개 이상 씁니다. 없는 경우 '확인 필요'로 표시합니다.
- 조사 기준일(`updated`)을 페이지 상단에 노출합니다.
