#!/usr/bin/env node
/**
 * stay-pick-guide 빌드 스크립트
 * data/site.json, data/affiliate.json, data/guides/*.json, data/compare/*.json 만 읽어서
 * dist/ 아래에 HTML·sitemap.xml·robots.txt·404.html을 만든다.
 * 외부 패키지 의존 없음 (Node 18+).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const DATA = path.join(ROOT, 'data');

const site = readJson(path.join(DATA, 'site.json'));
const affiliate = readJson(path.join(DATA, 'affiliate.json'));
const guideDir = path.join(DATA, 'guides');
const guides = fs
  .readdirSync(guideDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => readJson(path.join(guideDir, f)))
  .sort((a, b) => (a.order || 0) - (b.order || 0));

/* 2027-01-01 — 지역 비교 가이드(data/compare): 호텔 목록 없이 동네 A vs B를 비교하는 글.
   data/compare/*.json 이 있을 때만 함께 렌더한다. 기존 숙소 가이드(data/guides) 동작은 그대로. */
const compareDir = path.join(DATA, 'compare');
const compareGuides = fs.existsSync(compareDir)
  ? fs
      .readdirSync(compareDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => readJson(path.join(compareDir, f)))
      .sort((a, b) => (a.order || 0) - (b.order || 0))
  : [];
const allGuides = [...guides, ...compareGuides].sort((a, b) => (a.order || 0) - (b.order || 0));

/* ---------- helpers ---------- */
function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}
function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function won(n) {
  return n.toLocaleString('ko-KR');
}
function krwCompact(n) {
  // 156000 -> "약 15만 6천원" 대신 반올림한 만원 단위
  const man = Math.round(n / 10000);
  return `${man.toLocaleString('ko-KR')}만원`;
}
function money(n, code) {
  const v = Math.round(n).toLocaleString('en-US');
  if (code === 'JPY') return `¥${v}`;
  if (code === 'THB') return `THB ${v}`;
  if (code === 'TWD') return `NT$${v}`;
  if (code === 'USD') return `US$${v}`;
  if (code === 'VND') return `VND ${v}`;
  if (code === 'KRW') return `₩${v}`;
  return `${code} ${v}`;
}
function krwOf(n, code) {
  const rate = site.fx[code];
  if (!rate) return null;
  return Math.round(n * rate);
}
function priceRange(h) {
  const from = money(h.priceFrom, h.currency);
  const to = money(h.priceTo, h.currency);
  const krwFrom = krwOf(h.priceFrom, h.currency);
  const krwTo = krwOf(h.priceTo, h.currency);
  const krw =
    krwFrom && krwTo ? `약 ${krwCompact(krwFrom)}~${krwCompact(krwTo)}` : '';
  return { text: `${from}~${to}`, krw };
}
function tripLink(guide, hotel) {
  const base = affiliate.baseUrl
    .replace('{citySlug}', guide.city.slug)
    .replace('{cityId}', guide.city.id);
  const params = [];
  if (affiliate.allianceId && affiliate.sid) {
    // 트립닷컴 파트너스 링크 생성기가 내보내는 표기(Allianceid / SID)를 그대로 사용
    params.push(`Allianceid=${encodeURIComponent(affiliate.allianceId)}`);
    params.push(`SID=${encodeURIComponent(affiliate.sid)}`);
    if (affiliate.ouid) params.push(`ouid=${encodeURIComponent(affiliate.ouid)}`);
    params.push(`trip_sub1=${encodeURIComponent(`${affiliate.subIdPrefix || 'staypick'}-${guide.slug}-${hotel.id}`)}`);
  }
  return params.length ? `${base}?${params.join('&')}` : base;
}
/* 2027-01-02 — 지역 비교 가이드 제휴 단추를 캐치프로그 클럽(go.catchfrog.club) 링크로 교체.
   기존 트립닷컴 단추 1자리(동네·도시)마다 아고다 · 트립닷컴 · 캐치프로그 eSIM 3개 단추를 나란히 둔다.
   링크는 data/affiliate.json 의 catchfrog.destinations(동네·도시별) 와 catchfrog.esim(일본) 에서 가져오고,
   페이지 데이터의 tripCta 도시·동네에 적은 catchfrogKey 로 그 목적지를 고른다(동네에 없으면 도시 key 사용).
   단추마다 data-cta(동네·도시 key) · data-provider(agoda|trip|catchfrog) 로 위치와 제휴사를 구분한다. */
function compareCatchfrogDest(guide, entry) {
  const cf = affiliate.catchfrog || {};
  const key = (entry && entry.catchfrogKey) || (guide.tripCta && guide.tripCta.city && guide.tripCta.city.catchfrogKey);
  return key && cf.destinations ? cf.destinations[key] : null;
}
function compareCtaGroup(guide, entry, subKey, label) {
  const dest = compareCatchfrogDest(guide, entry);
  if (!dest) return '';
  const cf = affiliate.catchfrog || {};
  const esim = (cf.esim || {}).japan;
  const btn = (provider, cls, href, text) =>
    `<a class="cta ${cls}" data-provider="${provider}" data-cta="${esc(subKey)}" href="${esc(href)}" target="_blank" rel="sponsored nofollow noopener">${esc(text)}</a>`;
  const items = [];
  if (dest.agoda) items.push(btn('agoda', 'cta-agoda', dest.agoda, `아고다에서 ${label} 숙소 보기`));
  if (dest.trip) items.push(btn('trip', 'cta-trip', dest.trip, `트립닷컴에서 ${label} 숙소 보기`));
  if (esim) items.push(btn('catchfrog', 'cta-esim', esim, '캐치프로그 일본 eSIM 보기'));
  return items.join('');
}
function compareAreaEntry(guide, area) {
  const tc = guide.tripCta || {};
  return area && (area.url || area.slug) ? area : tc.city;
}
function isTripUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'trip.com' || host.endsWith('.trip.com');
  } catch {
    return false;
  }
}
// 출처 링크처럼 데이터에 직접 적힌 트립닷컴 URL에도 제휴 파라미터를 붙인다(이미 붙은 URL은 그대로 둠).
function affiliateTripUrl(url, subId) {
  if (!isTripUrl(url) || !affiliate.allianceId || !affiliate.sid) return url;
  const u = new URL(url);
  if (u.searchParams.has('Allianceid') || u.searchParams.has('allianceid')) return url;
  u.searchParams.set('Allianceid', affiliate.allianceId);
  u.searchParams.set('SID', affiliate.sid);
  if (affiliate.ouid) u.searchParams.set('ouid', affiliate.ouid);
  if (subId) u.searchParams.set('trip_sub1', subId);
  return u.toString();
}
function sourceAttrs(url, subId) {
  const trip = isTripUrl(url);
  return {
    href: trip ? affiliateTripUrl(url, subId) : url,
    rel: trip ? 'sponsored nofollow noopener' : 'nofollow noopener',
  };
}
function tagLabels(tags = []) {
  const map = { onsen: '대욕장·온천', pool: '수영장', sauna: '사우나', family: '가족실', kitchen: '주방', beach: '비치프론트' };
  return tags.map((t) => map[t] || t);
}
function jsonLd(obj) {
  return `<script type="application/ld+json">${JSON.stringify(obj)}</script>`;
}

/* ---------- head / layout ---------- */
function head({ title, description, canonical = null, extra = '', jsonld = [], ogImage, ogType = 'article', modified, robots = 'index,follow,max-image-preview:large' }) {
  const img = ogImage ? (ogImage.startsWith('http') ? ogImage : `${site.baseUrl}${ogImage}`) : `${site.baseUrl}/assets/og/home.png`;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
<meta name="robots" content="${esc(robots)}">${
  [
    site.naverSiteVerification &&
      `<meta name="naver-site-verification" content="${esc(site.naverSiteVerification)}">`,
    site.googleSiteVerification &&
      `<meta name="google-site-verification" content="${esc(site.googleSiteVerification)}">`,
  ]
    .filter(Boolean)
    .map((t) => `\n${t}`)
    .join('')
}
<meta name="theme-color" content="${site.themeColor}">
<meta name="author" content="${esc(site.author)}">
<meta property="og:type" content="${esc(ogType)}">
<meta property="og:site_name" content="${esc(site.siteName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ''}
<meta property="og:locale" content="${site.locale}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(title)}">
${modified ? `<meta property="article:modified_time" content="${esc(modified)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(img)}">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fonts/NotoSansKR-regular.sub.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/NotoSansKR-bold.sub.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/style.css">
${extra}${jsonld.join('\n')}
</head>`;
}

function header(active) {
  const nav = guides
    .map(
      (g) =>
        `<a class="nav-link${active === g.slug ? ' is-active' : ''}" href="/${g.slug}/">${esc(g.navLabel)}</a>`
    )
    .join('');
  return `<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/" aria-label="${esc(site.siteName)} 홈">
      <svg class="brand-mark" width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><rect x="1" y="1" width="24" height="24" rx="7" fill="#2563EB"/><path d="M7 17.5V9.5l6 4 6-4v8" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span>${esc(site.siteName)}</span>
    </a>
    <nav class="site-nav" aria-label="가이드 목록">${nav}</nav>
  </div>
</header>`;
}

function footer() {
  const links = allGuides
    .map((g) => `<li><a href="/${g.slug}/">${esc(g.title.split('—')[0].trim())}</a></li>`)
    .join('');
  return `<footer class="site-footer">
  <div class="wrap">
    <div class="footer-grid">
      <div>
        <p class="footer-brand">${esc(site.siteName)} <span class="muted">${esc(site.siteNameEn)}</span></p>
        <p class="muted small">${esc(site.tagline)}</p>
      </div>
      <div>
        <p class="footer-head">가이드</p>
        <ul class="footer-list">${links}</ul>
      </div>
      <div>
        <p class="footer-head">운영 원칙</p>
        <ul class="footer-list">
          <li><a href="/#method">조사·검증 기준</a></li>
          <li><a href="/#disclosure">제휴 고지</a></li>
          <li><a href="/sitemap.xml">사이트맵</a></li>
        </ul>
      </div>
    </div>
    <p class="disclosure-box small">${esc(site.disclosure)}</p>
    <p class="muted small">최종 업데이트 ${esc(site.updatedAt)} · ${esc(site.author)} · 가격·운영 정보는 변동될 수 있으니 예약 전 호텔 공지와 예약 사이트에서 다시 확인하세요.</p>
  </div>
</footer>`;
}

function breadcrumb(items) {
  const lis = items
    .map((it, i) =>
      i === items.length - 1
        ? `<li aria-current="page">${esc(it.name)}</li>`
        : `<li><a href="${esc(it.url)}">${esc(it.name)}</a></li>`
    )
    .join('');
  return `<nav class="breadcrumb" aria-label="위치"><ol>${lis}</ol></nav>`;
}

/* ---------- page pieces ---------- */
function quickPicks(guide) {
  const byId = Object.fromEntries(guide.hotels.map((h) => [h.id, h]));
  const cards = guide.quickPicks
    .map((p) => {
      const h = byId[p.hotelId];
      if (!h) return '';
      return `<li class="pick">
        <span class="pick-label">${esc(p.label)}</span>
        <a class="pick-name" href="#h-${esc(h.id)}">${esc(h.name)}</a>
        <span class="pick-reason">${esc(p.reason)}</span>
      </li>`;
    })
    .join('');
  return `<section class="summary" aria-labelledby="summary-title">
    <h2 id="summary-title" class="summary-title">한 줄 결론 — 예산별·동행별 1순위</h2>
    <ul class="pick-list">${cards}</ul>
    <p class="summary-foot small muted">${esc(guide.summaryNote || '')}</p>
  </section>`;
}

function filterBar(guide) {
  const f = site.filters;
  const group = (key) => {
    const conf = f[key];
    const label = (guide.filterLabels && guide.filterLabels[key]) || conf.label;
    const chips = conf.options
      .map(
        (o, i) =>
          `<button type="button" class="chip${i === 0 ? ' is-on' : ''}" data-filter="${key}" data-value="${o.key}" aria-pressed="${i === 0 ? 'true' : 'false'}">${esc(o.label)}</button>`
      )
      .join('');
    return `<div class="filter-group" role="group" aria-label="${esc(label)}">
      <span class="filter-label">${esc(label)}</span>
      <div class="chips">${chips}</div>
    </div>`;
  };
  return `<section class="filters" id="filters" aria-label="조건별 필터">
    <div class="filters-head">
      <h2 class="filters-title">조건으로 좁히기</h2>
      <p class="filters-count" id="filter-count" aria-live="polite">${guide.hotels.length}곳 표시 중</p>
    </div>
    ${group('budget')}${group('walk')}${group('amenity')}${group('party')}
    <div class="filters-foot">
      <button type="button" class="reset" id="filter-reset">조건 초기화</button>
      <span class="small muted">가격은 2인 1박 기준 예상 하한가입니다. 3~4인 객실은 1인당 요금이 달라집니다.</span>
    </div>
  </section>`;
}

function table(guide) {
  const rows = guide.hotels
    .map((h) => {
      const p = priceRange(h);
      return `<tr data-hotel="${esc(h.id)}" data-krw="${krwOf(h.priceFrom, h.currency) || 0}" data-walk="${h.walk}" data-tags="${esc((h.tags || []).join(' '))}" data-guests="${h.maxGuests || 2}">
        <th scope="row"><a href="#h-${esc(h.id)}">${esc(h.name)}</a><span class="row-local">${esc(h.nameLocal || '')}</span></th>
        <td class="num">${h.walk}분</td>
        <td class="num"><strong>${esc(p.text)}</strong><span class="row-sub">${esc(p.krw)}</span></td>
        <td>${esc((h.strengths || []).slice(0, 2).join(' · '))}</td>
        <td class="caution">${esc((h.weaknesses || [])[0] || '')}</td>
        <td>${esc(h.bestFor)}</td>
      </tr>`;
    })
    .join('');
  return `<section class="compare" aria-labelledby="compare-title">
    <div class="section-head">
      <h2 id="compare-title">비교표</h2>
      <p class="small muted">표는 옆으로 밀어서 볼 수 있습니다. 가격은 2인 1박 예상 범위(세금 포함, 조식 별도일 수 있음)입니다.</p>
    </div>
    <div class="table-scroll" tabindex="0" role="region" aria-label="숙소 비교표">
      <table>
        <caption class="sr-only">${esc(guide.title)} 비교표</caption>
        <thead>
          <tr>
            <th scope="col">숙소</th>
            <th scope="col">${esc(guide.walkHeader || '역 도보')}</th>
            <th scope="col">1박 예상가</th>
            <th scope="col">핵심 강점</th>
            <th scope="col">솔직한 단점</th>
            <th scope="col">이런 분께</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </section>`;
}

function hotelCard(guide, h, index) {
  const p = priceRange(h);
  const tags = tagLabels(h.tags)
    .map((t) => `<span class="tag">${esc(t)}</span>`)
    .join('');
  const strengths = (h.strengths || []).map((s) => `<li>${esc(s)}</li>`).join('');
  const weaknesses = (h.weaknesses || []).map((w) => `<li>${esc(w)}</li>`).join('');
  const link = tripLink(guide, h);
  const src = h.source ? sourceAttrs(h.source.url, `${affiliate.subIdPrefix || 'staypick'}-${guide.slug}-${h.id}-source`) : null;
  return `<article class="hotel" id="h-${esc(h.id)}" data-hotel="${esc(h.id)}" data-krw="${krwOf(h.priceFrom, h.currency) || 0}" data-walk="${h.walk}" data-tags="${esc((h.tags || []).join(' '))}" data-guests="${h.maxGuests || 2}">
    <header class="hotel-head">
      <p class="hotel-rank">${String(index + 1).padStart(2, '0')}</p>
      <div>
        <h3 class="hotel-name">${esc(h.name)}</h3>
        <p class="hotel-local">${esc(h.nameLocal || '')} · ${esc(h.area || '')}</p>
      </div>
    </header>
    <dl class="hotel-facts">
      <div><dt>${esc(guide.walkHeader || '역 도보')}</dt><dd>${esc(h.walkNote || `${h.walk}분`)}</dd></div>
      <div><dt>1박 예상가</dt><dd><strong>${esc(p.text)}</strong> <span class="muted small">${esc(p.krw)}</span><br><span class="small muted">${esc(h.priceBasis || '')}</span></dd></div>
      <div><dt>객실</dt><dd>${esc(h.rooms || '')}</dd></div>
    </dl>
    <div class="tags">${tags}</div>
    <div class="proscons">
      <div>
        <p class="list-title good">좋은 점</p>
        <ul class="pros">${strengths}</ul>
      </div>
      <div>
        <p class="list-title bad">감수할 점</p>
        <ul class="cons">${weaknesses}</ul>
      </div>
    </div>
    <p class="bestfor"><strong>이런 분께 맞습니다.</strong> ${esc(h.bestFor)}</p>
    ${h.note ? `<p class="hotel-note small">${esc(h.note)}</p>` : ''}
    <div class="hotel-cta">
      <a class="cta" href="${esc(link)}" target="_blank" rel="sponsored nofollow noopener">트립닷컴에서 ${esc(guide.city.name)} 숙소 확인하기</a>
      ${h.source ? `<a class="source-link small" href="${esc(src.href)}" target="_blank" rel="${src.rel}">근거: ${esc(h.source.label)}</a>` : ''}
    </div>
  </article>`;
}

function hotelList(guide) {
  return `<section class="hotels" aria-labelledby="hotels-title">
    <div class="section-head">
      <h2 id="hotels-title">숙소별 상세</h2>
      <p class="small muted">장점만 늘어놓지 않았습니다. 실제 후기에서 반복되는 불편은 '감수할 점'에 적었습니다.</p>
    </div>
    <div class="hotel-grid">${guide.hotels.map((h, i) => hotelCard(guide, h, i)).join('')}</div>
  </section>`;
}

function tipsSection(guide) {
  const items = guide.tips
    .map(
      (t, i) => `<li class="tip">
        <p class="tip-title"><span class="tip-no">${i + 1}</span>${esc(t.title)}</p>
        <p class="tip-body">${esc(t.body)}</p>
      </li>`
    )
    .join('');
  return `<section class="tips" aria-labelledby="tips-title">
    <div class="section-head"><h2 id="tips-title">${esc(guide.tipsTitle || '예약 전에 알아두면 좋은 것')}</h2></div>
    <ol class="tip-list">${items}</ol>
  </section>`;
}

function faqSection(guide) {
  const items = guide.faq
    .map(
      (f) => `<details class="faq-item">
        <summary>${esc(f.q)}</summary>
        <p>${esc(f.a)}</p>
      </details>`
    )
    .join('');
  return `<section class="faq" aria-labelledby="faq-title">
    <div class="section-head"><h2 id="faq-title">자주 묻는 질문</h2></div>
    ${items}
  </section>`;
}

function sourcesSection(guide) {
  if (!guide.sources || !guide.sources.length) return '';
  const lis = guide.sources
    .map((s, i) => {
      const src = sourceAttrs(s.url, `${affiliate.subIdPrefix || 'staypick'}-${guide.slug}-source-${i + 1}`);
      return `<li><a href="${esc(src.href)}" target="_blank" rel="${src.rel}">${esc(s.label)}</a></li>`;
    })
    .join('');
  return `<section class="sources" aria-labelledby="sources-title">
    <div class="section-head"><h2 id="sources-title">정보 확인 출처</h2></div>
    <ul class="source-list small">${lis}</ul>
    <p class="small muted">${esc(guide.methodologyNote || site.methodology)}</p>
  </section>`;
}

// 테마별로 골라 이어 보는 가이드 — 페이지마다 문구가 다른 문맥 내부링크(고유 링크 텍스트)
function relatedSection(guide) {
  const items = (guide.related || [])
    .map((r) => {
      const g = allGuides.find((x) => x.slug === r.slug);
      if (!g) return '';
      return `<li class="pick">
        <span class="pick-label">${esc(r.label || g.region)}</span>
        <a class="pick-name" href="/${esc(g.slug)}/">${esc(r.anchor || g.title)}</a>
        <span class="pick-reason">${esc(r.reason || '')}</span>
      </li>`;
    })
    .join('');
  if (!items) return '';
  return `<section class="summary" aria-labelledby="related-title">
    <h2 id="related-title" class="summary-title">함께 비교하면 좋은 가이드</h2>
    <ul class="pick-list">${items}</ul>
  </section>`;
}

function otherGuides(guide) {
  const others = allGuides.filter((g) => g.slug !== guide.slug);
  const cards = others
    .map(
      (g) => `<a class="mini-guide" href="/${g.slug}/">
        <span class="mini-region">${esc(g.region)}</span>
        <span class="mini-title">${esc(g.navLabel)}</span>
        <span class="mini-lead">${esc(g.shortLead || '')}</span>
      </a>`
    )
    .join('');
  return `<section class="more" aria-labelledby="more-title">
    <div class="section-head"><h2 id="more-title">다른 지역 비교</h2></div>
    <div class="mini-grid">${cards}</div>
  </section>`;
}

/* ---------- guide page ---------- */
function renderGuide(guide) {
  const canonical = `${site.baseUrl}/${guide.slug}/`;
  const title = guide.metaTitle || `${guide.title} | ${site.siteName}`;
  const modified = guide.modified || guide.updated;
  const bc = [
    { name: site.siteName, url: `${site.baseUrl}/` },
    { name: guide.navLabel, url: canonical },
  ];
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: guide.faq.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
  const listLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: guide.title,
    itemListElement: guide.hotels.map((h, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: h.name,
      url: `${canonical}#h-${h.id}`,
    })),
  };
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: bc.map((b, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: b.name,
      item: b.url,
    })),
  };
  // 숙소별 Hotel 구조화 데이터 — 이름·지역·가격대·시설만 실제 데이터에서 넣는다(평점·리뷰 수는 만들지 않음)
  const amenityMap = { onsen: '대욕장·온천', pool: '수영장', sauna: '사우나', family: '가족실', kitchen: '주방', beach: '비치프론트' };
  const hotelLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${guide.title} — 숙소 정보`,
    itemListElement: guide.hotels.map((h, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'Hotel',
        name: h.name,
        alternateName: h.nameLocal || undefined,
        url: `${canonical}#h-${h.id}`,
        address: {
          '@type': 'PostalAddress',
          streetAddress: h.area || undefined,
          addressLocality: guide.city.name,
          addressCountry: guide.city.country || undefined,
        },
        priceRange: priceRange(h).text,
        amenityFeature: (h.tags || []).map((t) => ({
          '@type': 'LocationFeatureSpecification',
          name: amenityMap[t] || t,
          value: true,
        })),
        description: (h.strengths || []).slice(0, 2).join(' / ') || undefined,
      },
    })),
  };
  const webPageLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': canonical,
    url: canonical,
    name: title,
    description: guide.description,
    inLanguage: site.language,
    dateModified: modified,
    datePublished: guide.published || guide.updated,
    isPartOf: { '@type': 'WebSite', name: site.siteName, url: `${site.baseUrl}/` },
    primaryImageOfPage: { '@type': 'ImageObject', url: `${site.baseUrl}/assets/og/${guide.slug}.png`, width: 1200, height: 630 },
    about: { '@type': 'Place', name: guide.city.name },
    mainEntity: { '@id': `${canonical}#article` },
  };
  // 기사 구조화 데이터 — 발행·수정일·작성 주체(편집부)를 명시해 색인 품질 판단에 근거를 더한다
  const articleLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    '@id': `${canonical}#article`,
    headline: title,
    description: guide.description,
    image: [`${site.baseUrl}/assets/og/${guide.slug}.png`],
    datePublished: guide.published || guide.updated,
    dateModified: modified,
    inLanguage: site.language,
    articleSection: guide.region,
    author: { '@type': 'Organization', name: site.author, url: `${site.baseUrl}/` },
    publisher: {
      '@type': 'Organization',
      name: site.siteName,
      alternateName: site.siteNameEn,
      logo: { '@type': 'ImageObject', url: `${site.baseUrl}/assets/og/home.png` },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
    isPartOf: { '@type': 'WebSite', name: site.siteName, url: `${site.baseUrl}/` },
    about: { '@type': 'Place', name: guide.city.name },
  };

  const html = `${head({ title, description: guide.description, canonical, ogImage: `/assets/og/${guide.slug}.png`, ogType: 'article', modified, jsonld: [jsonLd(webPageLd), jsonLd(articleLd), jsonLd(faqLd), jsonLd(listLd), jsonLd(hotelLd), jsonLd(breadcrumbLd)] })}
<body>
${header(guide.slug)}
<main class="wrap" id="main">
  ${breadcrumb(bc)}
  <section class="hero">
    <p class="eyebrow">${esc(guide.region.includes(guide.city.name) ? guide.region : `${guide.region} · ${guide.city.name}`)}</p>
    <h1>${esc(guide.title)}</h1>
    <p class="lead">${esc(guide.lead)}</p>
    <p class="hero-meta small"><span class="badge">조사 기준일 ${esc(guide.updated)}</span> <span class="muted">${esc(guide.heroNote || '')}</span></p>
  </section>
  ${quickPicks(guide)}
  ${filterBar(guide)}
  ${table(guide)}
  <p class="filter-empty" id="filter-empty" hidden>이 조건에 맞는 숙소가 없습니다. 예산이나 도보 조건을 한 단계 넓혀 보세요.</p>
  ${hotelList(guide)}
  ${tipsSection(guide)}
  ${faqSection(guide)}
  <section class="disclosure" id="disclosure">
    <h2>제휴 고지</h2>
    <p>${esc(site.disclosure)}</p>
  </section>
  ${sourcesSection(guide)}
  ${relatedSection(guide)}
  ${otherGuides(guide)}
</main>
${footer()}
<script src="/assets/app.js" defer></script>
</body>
</html>`;
  return html;
}

/* ---------- 지역 비교 가이드 (동네 A vs B · 2027-01-01) ---------- */
function compareSummary(guide) {
  const picks = guide.summaryPicks || [];
  const tc = guide.tripCta || {};
  const areas = tc.areas || [];
  /* 2027-01-01 웨이브3 — pick 카드 대신 초안 요약문(guide.summary)만 있는 글도 한 줄 결론 상자로 렌더한다. */
  const lead = guide.summary ? `<p class="summary-lead">${esc(guide.summary)}</p>` : '';
  if (!picks.length && !lead) return '';
  /* 2027-01-01 — 한 줄 결론의 동네 항목 바로 아래에 그 동네 트립닷컴 제휴 단추(기존 .cta 재사용) */
  const items = picks
    .map((p, i) => {
      const area = areas[i];
      const cta = area
        ? `\n        <div class="hotel-cta cta-set" data-area="${esc(area.tripAreaKey)}">${compareCtaGroup(guide, compareAreaEntry(guide, area), area.tripAreaKey, area.label)}</div>`
        : '';
      return `<li class="pick">
        <span class="pick-label">${esc(p.label)}</span>
        <span class="pick-name">${esc(p.name)}</span>
        <span class="pick-reason">${esc(p.reason)}</span>${cta}
      </li>`;
    })
    .join('');
  /* pick 카드가 없는 글은 요약문 아래에 동네별 단추 묶음(아고다·트립닷컴·캐치프로그 eSIM)을 나란히 둔다 */
  const areaRow =
    !picks.length && areas.length
      ? areas
          .map(
            (a) =>
              `\n    <div class="hotel-cta cta-set" data-area="${esc(a.tripAreaKey)}">${compareCtaGroup(guide, compareAreaEntry(guide, a), a.tripAreaKey, a.label)}</div>`
          )
          .join('')
      : '';
  const body = picks.length ? `<ul class="pick-list">${items}</ul>` : `${lead}${areaRow}`;
  const disclosureNote =
    areas.length && tc.city ? `\n    <p class="summary-foot small muted">${esc(site.disclosure)}</p>` : '';
  return `<section class="summary" aria-labelledby="compare-summary-title">
    <h2 id="compare-summary-title" class="summary-title">${esc(guide.summaryTitle || '한 줄 결론')}</h2>
    ${body}${disclosureNote}
    ${guide.summaryNote ? `<p class="summary-foot small muted">${esc(guide.summaryNote)}</p>` : ''}
  </section>`;
}

/* 2027-01-01 — 동네 구분이 없는 체크리스트형 글(6기준): 본문 중간 1회 + 마지막 1회 도시 목록 단추 */
function compareMidCta(guide) {
  const tc = guide.tripCta;
  if (!tc || !tc.city || (tc.areas && tc.areas.length)) return '';
  return `<section class="compare-cta" aria-label="제휴 숙소·eSIM 바로가기">
    <div class="hotel-cta cta-set" data-area="criteria-mid">${compareCtaGroup(guide, tc.city, 'criteria-mid', tc.city.label)}</div>
    <p class="summary-foot small muted">${esc(site.disclosure)}</p>
  </section>`;
}

/* 2027-01-01 — 본문 마지막(FAQ 앞) 도시 목록 단추 1개: 도시 전체 숙소 검색 */
function compareEndCta(guide) {
  const tc = guide.tripCta;
  if (!tc || !tc.city) return '';
  const subKey = tc.areas && tc.areas.length ? 'city' : 'criteria-end';
  return `<section class="compare-cta" aria-label="제휴 숙소·eSIM 바로가기">
    <div class="hotel-cta cta-set" data-area="${esc(subKey)}">${compareCtaGroup(guide, tc.city, subKey, tc.city.label)}</div>
  </section>`;
}

function compareTable(guide) {
  const t = guide.compareTable;
  if (!t) return '';
  const head = t.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('');
  const rows = t.rows
    .map((r) => `<tr><th scope="row">${esc(r.criteria)}</th><td>${esc(r.a)}</td><td>${esc(r.b)}</td></tr>`)
    .join('');
  return `<section class="compare compare-areas" aria-labelledby="compare-table-title">
    <div class="section-head">
      <h2 id="compare-table-title">${esc(t.title || '한눈에 비교')}</h2>
      ${t.note ? `<p class="small muted">${esc(t.note)}</p>` : ''}
    </div>
    <div class="table-scroll" tabindex="0" role="region" aria-label="${esc(guide.navLabel)} 비교표">
      <table class="compare-table">
        <caption class="sr-only">${esc(guide.navLabel)} 비교표</caption>
        <thead><tr>${head}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </section>`;
}

/* 2027-01-01 웨이브3 — "이런 여행자에게 더 맞아요": 두 지역 추천 대상을 나란히(col) 보여 준다. */
function compareWho(guide) {
  const w = guide.whoShouldPick;
  if (!w || !w.a || !w.b) return '';
  const col = (side) => `<div class="who-col">
      <h3>${esc(side.name)}</h3>
      <ul>${(side.items || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    </div>`;
  return `<section class="who compare-who" aria-labelledby="who-title">
    <div class="section-head"><h2 id="who-title">${esc(w.title || '이런 여행자에게 더 맞아요')}</h2></div>
    <div class="who-grid">${col(w.a)}${col(w.b)}</div>
  </section>`;
}

/* 2027-01-01 웨이브3 — 비교 가이드 본문 순서(여행자 유형 → 상세 섹션). 없는 블록은 건너뛴다. */
function compareBody(guide) {
  return [compareWho(guide), compareSections(guide)].filter(Boolean).join('\n  ');
}

function compareSections(guide) {
  if (!guide.sections || !guide.sections.length) return '';
  return `<div class="compare-guide">${guide.sections
    .map(
      (s, i) => `
    <section class="sec" id="s${i + 1}">
      <div class="section-head"><h2>${esc(s.heading)}</h2></div>
      <div class="sec-body">${(s.body || []).map((p) => `<p>${esc(p)}</p>`).join('')}</div>
    </section>`
    )
    .join('')}
  </div>`;
}

/* 2027-01-01 웨이브5 — 대욕장·온천 호텔 '현실 기준 6가지' 같은 체크리스트(guide.criteriaList) */
function compareCriteria(guide) {
  const c = guide.criteriaList;
  if (!c || !c.items || !c.items.length) return '';
  const items = c.items.map((x) => `<li>${esc(x)}</li>`).join('');
  return `<section class="compare-criteria" aria-labelledby="criteria-title">
    <div class="section-head">
      <h2 id="criteria-title">${esc(c.title || '현실 기준')}</h2>
      ${c.note ? `<p class="small muted">${esc(c.note)}</p>` : ''}
    </div>
    <ul class="criteria-list">${items}</ul>
  </section>`;
}

function renderCompare(guide) {
  const canonical = `${site.baseUrl}/${guide.slug}/`;
  const title = guide.metaTitle || `${guide.title} | ${site.siteName}`;
  const modified = guide.modified || guide.updated;
  const bc = [
    { name: site.siteName, url: `${site.baseUrl}/` },
    { name: guide.navLabel, url: canonical },
  ];
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: guide.faq.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: bc.map((b, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: b.name,
      item: b.url,
    })),
  };
  const webPageLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': canonical,
    url: canonical,
    name: title,
    description: guide.description,
    inLanguage: site.language,
    dateModified: modified,
    datePublished: guide.published || guide.updated,
    isPartOf: { '@type': 'WebSite', name: site.siteName, url: `${site.baseUrl}/` },
    primaryImageOfPage: { '@type': 'ImageObject', url: `${site.baseUrl}/assets/og/${guide.slug}.png`, width: 1200, height: 630 },
    about: { '@type': 'Place', name: guide.placeName },
    mainEntity: { '@id': `${canonical}#article` },
  };
  const articleLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    '@id': `${canonical}#article`,
    headline: title,
    description: guide.description,
    image: [`${site.baseUrl}/assets/og/${guide.slug}.png`],
    datePublished: guide.published || guide.updated,
    dateModified: modified,
    inLanguage: site.language,
    articleSection: guide.region,
    author: { '@type': 'Organization', name: site.author, url: `${site.baseUrl}/` },
    publisher: {
      '@type': 'Organization',
      name: site.siteName,
      alternateName: site.siteNameEn,
      logo: { '@type': 'ImageObject', url: `${site.baseUrl}/assets/og/home.png` },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
    isPartOf: { '@type': 'WebSite', name: site.siteName, url: `${site.baseUrl}/` },
    about: { '@type': 'Place', name: guide.placeName },
  };
  const html = `${head({ title, description: guide.description, canonical, ogImage: `/assets/og/${guide.slug}.png`, ogType: 'article', modified, jsonld: [jsonLd(webPageLd), jsonLd(articleLd), jsonLd(faqLd), jsonLd(breadcrumbLd)] })}
<body>
${header(guide.slug)}
<main class="wrap" id="main">
  ${breadcrumb(bc)}
  <section class="hero">
    <p class="eyebrow">${esc(guide.region)} · 지역 비교</p>
    <h1>${esc(guide.title)}</h1>
    <p class="lead">${esc(guide.lead)}</p>
    <p class="hero-meta small"><span class="badge">조사 기준일 ${esc(guide.updated)}</span> <span class="muted">${esc(guide.heroNote || '')}</span></p>
  </section>
  ${compareSummary(guide)}
  ${compareCriteria(guide) ? compareCriteria(guide) + '\n  ' : ''}${compareMidCta(guide)}
  ${compareTable(guide)}
  ${compareBody(guide)}
  ${compareEndCta(guide)}
  ${faqSection(guide)}
  <section class="disclosure" id="disclosure">
    <h2>제휴 고지</h2>
    <p>${esc(site.disclosure)}</p>
  </section>
  ${sourcesSection(guide)}
  ${relatedSection(guide)}
  ${otherGuides(guide)}
</main>
${footer()}
<script src="/assets/app.js" defer></script>
</body>
</html>`;
  return html;
}

/* ---------- home ---------- */
function renderHome() {
  const canonical = `${site.baseUrl}/`;
  const cards = guides
    .map(
      (g) => `<a class="guide-card" href="/${g.slug}/">
        <span class="guide-region">${esc(g.region)}</span>
        <h3>${esc(g.title)}</h3>
        <p>${esc(g.lead)}</p>
        <span class="guide-meta">${g.hotels.length}곳 비교 · ${esc(g.updated)} 기준</span>
      </a>`
    )
    .join('');
  const compareCards = compareGuides
    .map(
      (g) => `<a class="guide-card" href="/${g.slug}/">
        <span class="guide-region">${esc(g.region)} · 지역 비교</span>
        <h3>${esc(g.title)}</h3>
        <p>${esc(g.lead)}</p>
        <span class="guide-meta">동네 비교 가이드 · ${esc(g.updated)} 기준</span>
      </a>`
    )
    .join('');
  const itemListLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${site.siteName} 숙소 비교 가이드`,
    itemListElement: allGuides.map((g, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: g.title,
      url: `${site.baseUrl}/${g.slug}/`,
    })),
  };
  const webSiteLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: site.siteName,
    alternateName: site.siteNameEn,
    url: `${site.baseUrl}/`,
    inLanguage: site.language,
    description: site.description,
  };
  const homeFaq = [
    {
      q: '1박 예상 가격은 어떤 기준으로 계산했나요?',
      a: '각 가이드의 호텔 공식 안내와 주요 예약 사이트를 대조한 2인 1박 예상 하한~상한 범위입니다. 원화 환산은 2026년 12월 기준 환율(1엔=9.6원, 1바트=41원, 1대만달러=47원, 1달러=1,470원, 100동=5.6원)을 적용한 참고치이며, 실제 결제가는 성수기·주말·조식 포함 여부에 따라 달라집니다.',
    },
    {
      q: '3~4인 가족이나 친구끼리 묵을 숙소는 어떻게 찾나요?',
      a: '각 지역 가이드 상단 필터에서 인원 조건(3인 이상, 4인 이상)을 누르면 다인실·패밀리룸·레지던스를 지원하는 숙소만 표와 카드에서 동시에 걸러집니다. 특히 도쿄 신주쿠 가족 숙소와 다낭 미케비치 숙소 가이드에 4인 이상 객실 비중이 높습니다.',
    },
    {
      q: '대욕장이나 수영장 유무는 어디서 확인하나요?',
      a: '꼭 필요한 시설 필터에서 대욕장·온천, 수영장, 사우나를 고르면 해당 시설이 있는 숙소만 남습니다. 온천의 경우 천연 온천수인지 인공 온천탕인지, 문신 입장 제한이나 입욕세 별도 여부도 각 숙소 카드의 감수할 점에 함께 적었습니다.',
    },
    {
      q: '제휴 링크가 있는데 단점이나 순위에 영향이 없나요?',
      a: '제휴 수수료 여부와 관계없이 모든 숙소에 실제 후기에서 반복되는 단점과 주의점을 최소 1개 이상 명시합니다. 역 출구 도보 시간, 엘리베이터 대기, 주변 소음, 조식 대기처럼 예약 전 알아두면 좋은 조건을 비교표에서 바로 확인할 수 있습니다.',
    },
  ];
  const homeFaqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: homeFaq.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
  const overviewRows = guides
    .map((g) => {
      const minKrw = Math.min(...g.hotels.map((h) => krwOf(h.priceFrom, h.currency) || Infinity));
      const maxKrw = Math.max(...g.hotels.map((h) => krwOf(h.priceTo, h.currency) || 0));
      const minWalk = Math.min(...g.hotels.map((h) => h.walk));
      const maxGuests = Math.max(...g.hotels.map((h) => h.maxGuests || 2));
      const tagSet = [...new Set(g.hotels.flatMap((h) => h.tags || []))];
      const tagText = tagSet.slice(0, 3).map((t) => tagLabels([t])).join(' · ') || '도심 접근성';
      const walkUnit = g.walkHeader && g.walkHeader.includes('해변') ? `해변 ${minWalk}분~` : `역 도보 ${minWalk}분~`;
      return `<tr>
        <th scope="row"><a href="/${g.slug}/">${esc(g.navLabel)}</a><span class="row-local">${esc(g.region)}</span></th>
        <td>약 ${krwCompact(minKrw)}~${krwCompact(maxKrw)}</td>
        <td>${esc(walkUnit)}</td>
        <td>최대 ${maxGuests}인</td>
        <td>${esc(tagText)}</td>
        <td><a class="btn-link" href="/${g.slug}/">${g.hotels.length}곳 비교 →</a></td>
      </tr>`;
    })
    .join('');
  const homeFaqItems = homeFaq
    .map(
      (f, i) => `<details class="faq-item"${i === 0 ? ' open' : ''}>
        <summary>${esc(f.q)}</summary>
        <p>${esc(f.a)}</p>
      </details>`
    )
    .join('');
  const orgLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: site.siteName,
    alternateName: site.siteNameEn,
    url: `${site.baseUrl}/`,
    logo: { '@type': 'ImageObject', url: `${site.baseUrl}/assets/og/home.png` },
  };
  const homePageLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': canonical,
    url: canonical,
    name: `${site.siteName} — ${site.tagline}`,
    description: site.description,
    inLanguage: site.language,
    dateModified: site.updatedAt,
    primaryImageOfPage: { '@type': 'ImageObject', url: `${site.baseUrl}/assets/og/home.png`, width: 1200, height: 630 },
  };
  const html = `${head({ title: `${site.siteName} — ${site.tagline}`, description: site.description, canonical, ogImage: '/assets/og/home.png', ogType: 'website', modified: site.updatedAt, jsonld: [jsonLd(orgLd), jsonLd(homePageLd), jsonLd(webSiteLd), jsonLd(itemListLd), jsonLd(homeFaqLd)] })}
<body>
${header('')}
<main class="wrap" id="main">
  <section class="hero home-hero">
    <p class="eyebrow">일본 · 대만 · 동남아 롱테일 숙소 비교</p>
    <h1>검색 결과 100개 말고,<br>내 조건에 맞는 5곳만.</h1>
    <p class="lead">${esc(site.description)}</p>
    <p class="hero-meta small"><span class="badge">최종 업데이트 ${esc(site.updatedAt)}</span> <span class="muted">가이드 ${guides.length}곳 · 숙소 ${guides.reduce((n, g) => n + g.hotels.length, 0)}곳</span></p>
  </section>
  <section class="guide-grid-section" aria-labelledby="guides-title">
    <div class="section-head"><h2 id="guides-title">지역별 비교 가이드</h2></div>
    <div class="guide-grid">${cards}</div>
  </section>
  ${compareCards ? `<section class="guide-grid-section" aria-labelledby="compare-guides-title">
    <div class="section-head"><h2 id="compare-guides-title">동네(지역) 비교 가이드</h2></div>
    <div class="guide-grid">${compareCards}</div>
  </section>` : ''}
  <section class="table-section" aria-labelledby="overview-table-title">
    <div class="section-head">
      <h2 id="overview-table-title">도시별 1박 예상가·핵심 조건 한눈에 비교</h2>
      <p class="small muted">각 도시 가이드에 수록된 ${guides.reduce((n, g) => n + g.hotels.length, 0)}개 숙소의 2인 1박 예상 범위와 최단 접근 거리, 다인실 지원 기준입니다.</p>
    </div>
    <div class="table-scroll" tabindex="0">
      <table>
        <thead>
          <tr>
            <th scope="col">도시 · 가이드</th>
            <th scope="col">1박 예상가 (2인 기준)</th>
            <th scope="col">접근 거리</th>
            <th scope="col">객실 인원</th>
            <th scope="col">주요 시설</th>
            <th scope="col">상세 비교</th>
          </tr>
        </thead>
        <tbody>${overviewRows}</tbody>
      </table>
    </div>
  </section>
  <section class="summary" aria-labelledby="purpose-title">
    <h2 id="purpose-title" class="summary-title">여행 스타일별 바로 찾기</h2>
    <ul class="pick-list">
      <li class="pick">
        <span class="pick-label">대욕장·온천</span>
        <a class="pick-name" href="/fukuoka-hakata-hotels/">후쿠오카 하카타역 대욕장 호텔 5곳</a>
        <span class="pick-reason">하카타역 주변에서 대욕장 3곳과 가성비 2곳을 1박 가격·조식값으로 비교</span>
      </li>
      <li class="pick">
        <span class="pick-label">대욕장·온천</span>
        <a class="pick-name" href="/osaka-namba-onsen/">오사카 난바 대욕장 5곳</a>
        <span class="pick-reason">도톤보리·난바역 도보권에서 천연온천·옥상 스파·사우나를 구분한 온천 호텔 비교</span>
      </li>
      <li class="pick">
        <span class="pick-label">겨울 온천·설국</span>
        <a class="pick-name" href="/sapporo-susukino-onsen/">삿포로 스스키노 온천 5곳</a>
        <span class="pick-reason">눈축제 기간 동선과 대욕장 물의 종류, 사우나 유무를 함께 비교</span>
      </li>
      <li class="pick">
        <span class="pick-label">3~4인 가족·주방</span>
        <a class="pick-name" href="/tokyo-shinjuku-family/">도쿄 신주쿠 가족 숙소 5곳</a>
        <span class="pick-reason">3~4인이 한 방에 묶이는 패밀리룸·트리플룸을 침대 구성과 4인 요금으로 비교</span>
      </li>
      <li class="pick">
        <span class="pick-label">4인 가족·공항철도</span>
        <a class="pick-name" href="/taipei-ximending-hotel/">타이베이 시먼딩 가족 호텔 5곳</a>
        <span class="pick-reason">4인 패밀리룸 4곳과 3인 트리플 1곳의 방 크기, 공항철도 A1 동선 비교</span>
      </li>
      <li class="pick">
        <span class="pick-label">수영장·층수 비교</span>
        <a class="pick-name" href="/bangkok-asok-pool/">방콕 아속 수영장 호텔 5곳</a>
        <span class="pick-reason">24층 루프탑 인피니티풀부터 6·8·10층 풀까지 층수와 BTS 도보 시간 비교</span>
      </li>
      <li class="pick">
        <span class="pick-label">조식·사설 해변</span>
        <a class="pick-name" href="/nhatrang-resort-breakfast/">나트랑 시내·깜란 리조트 5곳</a>
        <span class="pick-reason">시내 호텔 2곳과 사설 해변이 있는 깜란 리조트 3곳을 조식·공항 거리로 비교</span>
      </li>
      <li class="pick">
        <span class="pick-label">4~8인 가족·수영장</span>
        <a class="pick-name" href="/danang-mykhe-resort/">다낭 미케비치 숙소 5곳</a>
        <span class="pick-reason">루프탑 인피니티풀·리조트 풀·빌라 전용 풀을 해변 동선과 함께 비교</span>
      </li>
    </ul>
  </section>
  <section class="how" id="method">
    <h2>이 사이트가 다른 점</h2>
    <div class="how-grid">
      <div class="how-item">
        <p class="how-no">01</p>
        <h3>단점을 먼저 씁니다</h3>
        <p>역에서 몇 분인지, 대욕장이 진짜 있는지, 방이 좁은지. 실제 후기에서 반복되는 불만을 '감수할 점'에 그대로 적었습니다.</p>
      </div>
      <div class="how-item">
        <p class="how-no">02</p>
        <h3>조건으로 걸러 씁니다</h3>
        <p>예산·도보 거리·대욕장·수영장·인원을 동시에 걸 수 있습니다. 표와 카드가 같이 걸러지므로 비교하다가 조건을 바꿔도 흐름이 끊기지 않습니다.</p>
      </div>
      <div class="how-item">
        <p class="how-no">03</p>
        <h3>가격은 범위로만</h3>
        <p>1박 요금은 주말·성수기·환율에 따라 두 배 넘게 움직입니다. 그래서 한 점의 가격이 아니라 실제 예약 사이트에서 확인한 하한~상한 범위를 제시합니다.</p>
      </div>
    </div>
    <p class="small muted method-note">${esc(site.methodology)}</p>
  </section>
  <section class="faq" id="faq" aria-labelledby="faq-title">
    <h2 id="faq-title">숙소 비교 전 자주 묻는 질문</h2>
    ${homeFaqItems}
  </section>
  <section class="disclosure" id="disclosure">
    <h2>제휴 고지</h2>
    <p>${esc(site.disclosure)}</p>
  </section>
</main>
${footer()}
<script src="/assets/app.js" defer></script>
</body>
</html>`;
  return html;
}

/* ---------- 404 / sitemap / robots ---------- */
function render404() {
  return `${head({ title: `페이지를 찾을 수 없습니다 | ${site.siteName}`, description: '요청하신 페이지가 없습니다.', canonical: null, robots: 'noindex,follow', ogType: 'website' })}
<body>
${header('')}
<main class="wrap" id="main">
  <section class="hero">
    <p class="eyebrow">404</p>
    <h1>페이지를 찾을 수 없습니다</h1>
    <p class="lead">주소가 바뀌었거나 삭제된 페이지입니다. 아래 가이드에서 다시 찾아보세요.</p>
  </section>
  ${otherGuides({ slug: '' })}
</main>
${footer()}
</body>
</html>`;
}
function sitemap() {
  const urls = [
    `<url><loc>${site.baseUrl}/</loc><lastmod>${site.updatedAt}</lastmod></url>`,
    ...allGuides.map(
      (g) =>
        `<url><loc>${site.baseUrl}/${g.slug}/</loc><lastmod>${g.modified || g.updated || site.updatedAt}</lastmod></url>`
    ),
  ].join('\n  ');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  ${urls}\n</urlset>\n`;
}
function robots() {
  return `User-agent: *\nAllow: /\n\nSitemap: ${site.baseUrl}/sitemap.xml\n`;
}

/* ---------- write ---------- */
function write(rel, content) {
  const p = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, 'utf8');
  return p;
}
function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

copyDir(path.join(ROOT, 'public'), DIST);
write('index.html', renderHome());
for (const g of guides) write(path.join(g.slug, 'index.html'), renderGuide(g));
for (const g of compareGuides) write(path.join(g.slug, 'index.html'), renderCompare(g));
write('404.html', render404());
write('sitemap.xml', sitemap());
write('robots.txt', robots());

const pages = guides.length + compareGuides.length + 1;
console.log(`[build] ${pages} pages, ${guides.reduce((n, g) => n + g.hotels.length, 0)} hotels, ${compareGuides.length} compare guides -> dist/`);
console.log(`[build] sitemap: ${site.baseUrl}/sitemap.xml`);
if (!affiliate.allianceId) {
  console.log('[build] affiliate.allianceId 비어 있음 → 트립닷컴 공식 도시 검색 URL로 생성');
} else {
  console.log(`[build] affiliate ON (allianceId=${affiliate.allianceId}, sid=${affiliate.sid})`);
}
