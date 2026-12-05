/* 조건 필터: 표 행과 숙소 카드를 동시에 걸러낸다. 외부 의존 없음. */
(function () {
  var state = { budget: 'all', walk: 'all', amenity: 'all', party: 'all' };
  var groups = document.querySelectorAll('.filter-group');
  if (!groups.length) return;

  var items = Array.prototype.slice.call(
    document.querySelectorAll('tr[data-hotel], article[data-hotel]')
  );
  var countEl = document.getElementById('filter-count');
  var emptyEl = document.getElementById('filter-empty');
  var resetEl = document.getElementById('filter-reset');
  var total = document.querySelectorAll('article[data-hotel]').length;

  function matches(el) {
    var krw = Number(el.getAttribute('data-krw') || 0);
    var walk = Number(el.getAttribute('data-walk') || 99);
    var tags = (el.getAttribute('data-tags') || '').split(/\s+/);
    var guests = Number(el.getAttribute('data-guests') || 2);

    if (state.budget === 'low' && !(krw > 0 && krw <= 150000)) return false;
    if (state.budget === 'mid' && !(krw > 150000 && krw <= 300000)) return false;
    if (state.budget === 'high' && !(krw > 300000)) return false;

    if (state.walk !== 'all' && walk > Number(state.walk)) return false;

    if (state.amenity !== 'all' && tags.indexOf(state.amenity) === -1) return false;

    if (state.party !== 'all' && guests < Number(state.party)) return false;

    return true;
  }

  function apply() {
    var shown = 0;
    items.forEach(function (el) {
      var ok = matches(el);
      el.classList.toggle('is-filtered-out', !ok);
      if (ok && el.tagName === 'ARTICLE') shown += 1;
    });
    if (countEl) countEl.textContent = shown + '곳 표시 중';
    if (emptyEl) emptyEl.hidden = shown !== 0;
  }

  groups.forEach(function (group) {
    group.addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      var key = btn.getAttribute('data-filter');
      var val = btn.getAttribute('data-value');
      if (!key) return;
      state[key] = val;
      group.querySelectorAll('.chip').forEach(function (c) {
        var on = c === btn;
        c.classList.toggle('is-on', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      apply();
    });
  });

  if (resetEl) {
    resetEl.addEventListener('click', function () {
      state = { budget: 'all', walk: 'all', amenity: 'all', party: 'all' };
      groups.forEach(function (group) {
        group.querySelectorAll('.chip').forEach(function (c, i) {
          var on = i === 0;
          c.classList.toggle('is-on', on);
          c.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
      apply();
    });
  }

  // 필터 결과가 0곳이면 안내 문구 노출. 전체 개수는 카드 기준.
  if (countEl && total) countEl.setAttribute('data-total', String(total));
})();
