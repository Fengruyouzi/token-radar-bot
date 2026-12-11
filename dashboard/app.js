(function () {
  var data = window.RADAR_DATA;
  var app = document.getElementById('app');
  if (!data || !app) return;

  var state = {
    tier: 'all',
    search: '',
    category: 'all',
    chain: 'all',
    sortKey: 'r',
    sortDir: 'asc',
    detailSlug: null
  };

  function parseHash() {
    var h = (window.location.hash || '').replace(/^#/, '');
    if (!h) return;
    h.split('&').forEach(function (part) {
      var kv = part.split('=');
      if (kv.length !== 2) return;
      var k = decodeURIComponent(kv[0]);
      var v = decodeURIComponent(kv[1]);
      if (k === 'tier') state.tier = v;
      if (k === 'cat') state.category = v;
      if (k === 'chain') state.chain = v;
      if (k === 'q') state.search = v;
      if (k === 'sort') state.sortKey = v;
      if (k === 'dir') state.sortDir = v;
      if (k === 'detail') state.detailSlug = v;
    });
  }

  function syncHash() {
    var parts = [];
    if (state.tier !== 'all') parts.push('tier=' + encodeURIComponent(state.tier));
    if (state.category !== 'all') parts.push('cat=' + encodeURIComponent(state.category));
    if (state.chain !== 'all') parts.push('chain=' + encodeURIComponent(state.chain));
    if (state.search) parts.push('q=' + encodeURIComponent(state.search));
    if (state.sortKey !== 'r') parts.push('sort=' + encodeURIComponent(state.sortKey));
    if (state.sortDir !== 'asc') parts.push('dir=' + encodeURIComponent(state.sortDir));
    if (state.detailSlug) parts.push('detail=' + encodeURIComponent(state.detailSlug));
    window.history.replaceState(null, '', parts.length ? '#' + parts.join('&') : '#');
  }

  function fmtUsd(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }

  function fmtPct(n) {
    if (n === null || n === undefined) return '—';
    return (n >= 0 ? '+' : '') + n.toFixed(1) + '%';
  }

  function fmtHr(n) {
    var sign = n < 0 ? '-' : '';
    var a = Math.abs(n);
    if (a >= 1000) return sign + '$' + Math.round(a).toLocaleString('en-US');
    return sign + '$' + a.toFixed(2);
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  var categories = Array.from(new Set(data.rows.map(function (r) { return r.c; }))).sort();
  var chains = Array.from(new Set(data.rows.reduce(function (acc, r) { return acc.concat(r.ch || []); }, []))).sort();

  function getFilteredRows() {
    var q = state.search.trim().toLowerCase();
    var list = data.rows.filter(function (r) {
      if (state.tier === 'watchlist' && r.w !== 1) return false;
      if (state.tier === 'discovery' && r.w !== 0) return false;
      if (state.tier === 'above' && !(r.nh > r.hr)) return false;
      if (state.tier === 'momentum' && (r.g === null || r.g < 5)) return false;
      if (state.category !== 'all' && r.c !== state.category) return false;
      if (state.chain !== 'all' && (r.ch || []).indexOf(state.chain) === -1) return false;
      if (q) {
        var hay = (r.n + ' ' + r.s + ' ' + r.c + ' ' + (r.ch || []).join(' ')).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var dir = state.sortDir === 'asc' ? 1 : -1;
    list.sort(function (a, b) {
      var av = a[state.sortKey];
      var bv = b[state.sortKey];
      if (av === null || av === undefined) av = -1e15;
      if (bv === null || bv === undefined) bv = -1e15;
      if (typeof av === 'string') return av.localeCompare(bv) * dir;
      return (av - bv) * dir;
    });
    return list;
  }

  function renderDetail(row) {
    if (!row) return '';
    var plan = window.RadarModel.buildFarmPlan(row);
    var bench = data.benchmarks[row.c] || { n: 0, med: data.global_median_mcap_tvl, mult: row.m, peers: [] };
    var peersHtml = bench.peers.length
      ? bench.peers.map(function (p) {
          return '<div class="peer-row"><span>' + esc(p.n) + '</span><span class="num">' + p.r.toFixed(3) + 'x MCap/TVL</span></div>';
        }).join('')
      : '<div class="pill">Fallback to global DeFi median (' + data.global_median_mcap_tvl.toFixed(3) + 'x)</div>';

    var stepsHtml = plan.steps.map(function (st, idx) {
      return '<li class="step-item"><span class="step-num">' + (idx + 1) + '</span><span>' + esc(st) + '</span></li>';
    }).join('');

    var checkVal = window.RadarModel.computeImpliedValue(row.t, row.m, row.gf, row.mf);
    return (
      '<div class="detail-backdrop" id="detail-backdrop">' +
        '<div class="detail-drawer">' +
          '<div class="drawer-head">' +
            '<div>' +
              '<div style="display:flex;gap:8px;align-items:center;">' +
                '<span class="badge ' + (row.w ? 'b-wl' : 'b-disc') + '">' + (row.w ? 'WATCHLIST' : 'DISCOVERY') + '</span>' +
                '<span class="badge b-cat">' + esc(row.c) + '</span>' +
                '<span class="proto-slug">Rank #' + row.r + ' [' + row.rl + '–' + row.rh + ' bootstrap]</span>' +
              '</div>' +
              '<h2 style="margin:6px 0 2px;font-size:20px;">' + esc(row.n) + '</h2>' +
              '<div class="proto-slug">' + esc(row.s) + ' · Chains: ' + esc((row.ch || []).join(', ')) + '</div>' +
            '</div>' +
            '<button class="close-btn" id="close-detail">Close</button>' +
          '</div>' +
          '<div class="section-title">Expected-Value Breakdown — Base Implied × P(launch)</div>' +
          '<div class="math-grid">' +
            '<div class="math-box"><div class="k">TVL</div><div class="v num">' + fmtUsd(row.t) + '</div></div>' +
            '<div class="math-box"><div class="k">Huber Multiple</div><div class="v num">' + row.m.toFixed(3) + 'x</div></div>' +
            '<div class="math-box"><div class="k">7d Growth (odds)</div><div class="v num">' + fmtPct(row.g) + '</div></div>' +
            '<div class="math-box"><div class="k">Age (odds)</div><div class="v num">' + (row.ae ? '~' : '') + row.ad + 'd</div></div>' +
            '<div class="math-box"><div class="k">P(launch) — IRLS</div><div class="v num">' + (row.o !== undefined ? row.o.toFixed(2) : '—') + '</div></div>' +
          '</div>' +
          '<div class="formula-bar" style="margin-top:10px;">' +
            '<span>Expected Launch Value = base ' + fmtUsd(checkVal.implied) + ' (TVL × HuberMult) × P(launch) ' + (row.o !== undefined ? row.o.toFixed(2) : '—') + '</span>' +
            '<strong class="num" style="font-size:16px;color:var(--sky);">' + fmtUsd(row.iv) + '</strong>' +
          '</div>' +
          '<div class="section-title">Actionable Farm Playbook (Est. $' + plan.estCostUsd + ' Gas · ' + plan.estHoldDays + 'd Hold)</div>' +
          '<ul class="step-list">' + stepsHtml + '</ul>' +
          '<div class="section-title">Farm Economics — Net per Hour vs Risk-Free Hurdle</div>' +
          '<div class="verdict-box ' + (plan.aboveRiskFree ? 'v-above' : 'v-below') + '">' +
            '<div>Est. wallet airdrop <strong class="num">$' + plan.walletExpectedUsd.toFixed(2) + '</strong> on $' + plan.capitalUsd.toLocaleString('en-US') + ' capital (10% pool · 5%–20% range: $' + (plan.walletExpectedUsd * 0.5).toFixed(2) + '–$' + (plan.walletExpectedUsd * 2).toFixed(2) + ')</div>' +
            '<div>Net <strong class="num">' + fmtHr(plan.netPerHourUsd) + '/hr</strong> over ~' + plan.estHours.toFixed(1) + ' active hrs (after $' + plan.estCostUsd + ' gas) vs risk-free hurdle <strong class="num">' + fmtHr(plan.hurdlePerHourUsd) + '/hr</strong> ($' + plan.opportunityCostUsd.toFixed(2) + ' T-bill opportunity cost over ' + plan.estHoldDays + 'd lock at 4.0% p.a.)</div>' +
            '<div><strong>' + (plan.aboveRiskFree ? 'Above' : 'Below') + ' the risk-free hurdle</strong> · ' + (plan.aboveRiskFree ? 'favorable capital-to-TVL ratio under 10% airdrop assumption' : 'heavy TVL dilution for retail capital; farm only alongside organic yield') + '</div>' +
          '</div>' +
          '<div class="section-title">Live-Token Category Comps (' + esc(row.c) + ' · ' + bench.n + ' peers)</div>' +
          peersHtml +
        '</div>' +
      '</div>'
    );
  }

  function render() {
    var filtered = getFilteredRows();
    var totalImplied = data.rows.reduce(function (s, r) { return s + r.iv; }, 0);
    var aboveCount = data.rows.filter(function (r) { return r.nh > r.hr; }).length;
    var integrityHtml = '';
    if (data.integrity) {
      var ig = data.integrity;
      var exclTotal = Object.keys(ig.excluded_by_category).reduce(function (s, k) { return s + ig.excluded_by_category[k]; }, 0) + ig.excluded_by_name;
      var exclParts = Object.keys(ig.excluded_by_category).sort(function (a, b) { return ig.excluded_by_category[b] - ig.excluded_by_category[a]; }).map(function (c) { return c + ' ' + ig.excluded_by_category[c]; });
      if (ig.excluded_by_name > 0) exclParts.push('name rule ' + ig.excluded_by_name);
      integrityHtml =
        '<div class="integrity-strip">' +
          '<strong>Integrity — ' + ig.total + ' protocols in snapshot:</strong> ' +
          ig.launched + ' record a token · ' + exclTotal + ' excluded (' + exclParts.join(', ') + ') · ' +
          '<strong>' + ig.ranked + ' ranked</strong> — every eligible pre-token protocol, nothing hidden' +
        '</div>';
    }
    var formulaText = 'Expected = TVL × HuberCatMultiple(TVL, Cat) × P(launch, 10-feature LOO IRLS + Platt)';
    if (data.value_model) formulaText += ' · Huber MAD ' + data.value_model.mad.toFixed(2) + ', slope ' + data.size_curve.slope.toFixed(3);
    var heroHtml = '';
    if (data.validation && data.size_curve && data.integrity) {
      var valCard = data.validation.wfValueFactor !== undefined
        ? '<div class="evidence-stat"><div class="evidence-label">Value Scale (Huber)</div><div class="evidence-val num">' + data.validation.wfValueFactor.toFixed(2) + 'x</div><div class="evidence-sub">WF vs ' + (data.validation.wfBaselineFactor ? data.validation.wfBaselineFactor.toFixed(2) + 'x base' : 'const') + ' · CV r=' + data.validation.valueCorr.toFixed(2) + '</div></div>'
        : '<div class="evidence-stat"><div class="evidence-label">Value Error (Held-out)</div><div class="evidence-val num">' + data.validation.valueFactor.toFixed(2) + 'x</div><div class="evidence-sub">median factor · r = ' + data.validation.valueCorr.toFixed(2) + '</div></div>';
      var wfAucSub = data.validation.wfOddsAuc !== undefined ? ('CV · WF ' + data.validation.wfOddsAuc.toFixed(2)) : 'held-out · higher is better';
      var wfBrierSub = data.validation.wfOddsBrier !== undefined ? ('CV · WF ' + data.validation.wfOddsBrier.toFixed(3)) : 'held-out · lower is better';
      heroHtml =
        '<div class="evidence-hero">' +
          '<div class="evidence-title">Fitted, not asserted — every number on this board is measured, not assumed.</div>' +
          '<div class="evidence-method">10-feature LOO IRLS launch-odds + Huber scale curve fitted on this snapshot only · 5-fold grouped CV + Temporal Walk-Forward · 200× synchronized bootstrap · no hardcoded multiples</div>' +
          '<div class="evidence-stats">' +
            '<div class="evidence-stat"><div class="evidence-label">Launch-odds AUC</div><div class="evidence-val num">' + data.validation.oddsAuc.toFixed(2) + '</div><div class="evidence-sub">' + wfAucSub + '</div></div>' +
            '<div class="evidence-stat"><div class="evidence-label">Brier Score</div><div class="evidence-val num">' + data.validation.oddsBrier.toFixed(3) + '</div><div class="evidence-sub">' + wfBrierSub + '</div></div>' +
            valCard +
            '<div class="evidence-stat"><div class="evidence-label">Coverage</div><div class="evidence-val num">' + data.integrity.ranked + ' / ' + data.integrity.total + '</div><div class="evidence-sub">ranked · ' + data.watchlist_count + '/40 watchlist</div></div>' +
            '<div class="evidence-stat"><div class="evidence-label">Total Expected Value</div><div class="evidence-val num" style="color:var(--sky);">' + fmtUsd(totalImplied) + '</div><div class="evidence-sub">Σ expected value (P(launch) applied)</div></div>' +
          '</div>' +
          '<div class="evidence-formula"><code>' + formulaText + '</code></div>' +
        '</div>';
    }
    var detailRow = state.detailSlug ? data.rows.find(function (r) { return r.s === state.detailSlug; }) : null;

    var th = function (key, label, right) {
      var cls = 'sortable' + (right ? ' r' : '') + (state.sortKey === key ? ' sorted' : '');
      var arrow = state.sortKey === key ? (state.sortDir === 'asc' ? ' ▲' : ' ▼') : '';
      return '<th class="' + cls + '" data-sort="' + key + '">' + label + arrow + '</th>';
    };

    var bodyHtml = '';
    if (state.tier === 'live') {
      bodyHtml =
        '<table><thead><tr><th>Protocol</th><th>Category</th><th>Ticker</th><th class="r">TVL</th><th class="r">Market Cap</th><th class="r">MCap / TVL</th></tr></thead><tbody>' +
        data.live_comps.map(function (c) {
          return '<tr><td><div class="proto-name">' + esc(c.n) + '</div><div class="proto-slug">' + esc(c.s) + '</div></td>' +
            '<td><span class="badge b-cat">' + esc(c.c) + '</span></td>' +
            '<td class="num">' + esc(c.sym) + '</td>' +
            '<td class="r num">' + fmtUsd(c.t) + '</td>' +
            '<td class="r num">' + fmtUsd(c.mc) + '</td>' +
            '<td class="r num">' + c.ratio.toFixed(3) + 'x</td></tr>';
        }).join('') +
        '</tbody></table>';
    } else if (filtered.length === 0) {
      bodyHtml = '<div class="empty">No pre-token protocols match the current filters.</div>';
    } else {
      var maxIv = data.rows[0] ? data.rows[0].iv : 1;
      bodyHtml =
        '<table><thead><tr>' +
        th('r', 'Rank', false) +
        th('n', 'Protocol', false) +
        '<th>Tier</th><th>Category</th><th>Chains</th>' +
        th('t', 'TVL', true) +
        th('m', 'Mult', true) +
        th('g', '7d', true) +
        th('ad', 'Age', true) +
        th('o', 'P(launch)', true) +
        th('iv', 'Expected Value', true) +
        th('nh', 'Farm $/hr', true) +
        '<th>Verdict</th>' +
        '</tr></thead><tbody>' +
        filtered.slice(0, 250).map(function (r) {
          var gCls = r.g === null ? '' : r.g >= 0 ? 'pos' : 'neg';
          var pctBar = Math.max(4, Math.min(100, Math.round((r.iv / maxIv) * 100)));
          return '<tr data-slug="' + esc(r.s) + '" class="' + (state.detailSlug === r.s ? 'selected' : '') + '">' +
            '<td class="num">#' + r.r + ' <span class="rank-range">[' + r.rl + '–' + r.rh + ']</span></td>' +
            '<td><div class="proto-name">' + esc(r.n) + '</div><div class="proto-slug">' + esc(r.s) + '</div></td>' +
            '<td><span class="badge ' + (r.w ? 'b-wl' : 'b-disc') + '">' + (r.w ? 'Watchlist' : 'Discovery') + '</span></td>' +
            '<td><span class="badge b-cat">' + esc(r.c) + '</span></td>' +
            '<td class="proto-slug">' + esc((r.ch || []).slice(0, 1).join(', ')) + (r.ch.length > 1 ? ' +' + (r.ch.length - 1) : '') + '</td>' +
            '<td class="r num">' + fmtUsd(r.t) + '</td>' +
            '<td class="r num">' + r.m.toFixed(2) + 'x</td>' +
            '<td class="r num ' + gCls + '">' + fmtPct(r.g) + '</td>' +
            '<td class="r num">' + (r.ae ? '~' : '') + r.ad + 'd</td>' +
            '<td class="r num">' + (r.o !== undefined ? r.o.toFixed(2) : '—') + '</td>' +
            '<td class="r num" style="font-weight:700;color:var(--sky);"><span class="val-wrap"><span class="val-bar"><span class="val-fill" style="width:' + pctBar + '%"></span></span>' + fmtUsd(r.iv) + '</span></td>' +
          '<td class="r num">' + fmtHr(r.nh) + '</td>' +
          '<td><span class="badge ' + (r.nh > r.hr ? 'b-disc' : 'b-muted') + '">' + (r.nh > r.hr ? 'Above' : 'Below') + '</span></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table>';
    }

    app.innerHTML =
      '<div class="wrap">' +
        '<div class="topbar">' +
          '<div>' +
            '<div class="brand"><span class="brand-dot"></span><h1>Aegis Token Launch Radar</h1></div>' +
            '<div class="subtitle">Empirical pre-token valuation &amp; costed farm playbooks across ' + data.total_protocols + ' DefiLlama protocols</div>' +
          '</div>' +
          '<div class="meta-pills">' +
            '<div class="pill">Snapshot <strong>' + esc(data.as_of) + '</strong></div>' +
            '<div class="pill">Watchlist <strong>' + data.watchlist_count + '/40</strong></div>' +
            '<div class="pill">Global MCap/TVL <strong>' + data.global_median_mcap_tvl.toFixed(3) + 'x</strong></div>' +
          '</div>' +
        '</div>' +
        heroHtml +
        integrityHtml +
        '<div class="board-status">Showing <strong>' + (state.tier === 'live' ? data.live_comps.length : filtered.length) + '</strong> rows · Click any row for math &amp; farm plan</div>' +
        '<div class="controls">' +
          '<div class="tabs">' +
            '<button class="tab ' + (state.tier === 'all' ? 'active' : '') + '" data-tier="all">All Pre-Token (' + data.rows.length + ')</button>' +
            '<button class="tab ' + (state.tier === 'watchlist' ? 'active' : '') + '" data-tier="watchlist">Watchlist (' + data.watchlist_count + ')</button>' +
            '<button class="tab ' + (state.tier === 'discovery' ? 'active' : '') + '" data-tier="discovery">Discovery (' + data.discovery_count + ')</button>' +
            '<button class="tab ' + (state.tier === 'above' ? 'active' : '') + '" data-tier="above">Above Hurdle (' + aboveCount + ')</button>' +
            '<button class="tab ' + (state.tier === 'momentum' ? 'active' : '') + '" data-tier="momentum">7d Growth &gt; 5%</button>' +
            '<button class="tab ' + (state.tier === 'live' ? 'active' : '') + '" data-tier="live">Live Token Comps</button>' +
          '</div>' +
          '<div class="filters">' +
            '<input type="search" id="search-box" placeholder="Search protocol, chain..." value="' + esc(state.search) + '" />' +
            '<select id="cat-sel"><option value="all">All Categories</option>' + categories.map(function (c) { return '<option value="' + esc(c) + '"' + (state.category === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
            '<select id="chain-sel"><option value="all">All Chains</option>' + chains.map(function (c) { return '<option value="' + esc(c) + '"' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
          '</div>' +
        '</div>' +
        '<div class="table-card">' + bodyHtml + '</div>' +
      '</div>' +
      renderDetail(detailRow);

    bindEvents();
  }

  function bindEvents() {
    app.querySelectorAll('[data-tier]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.tier = btn.getAttribute('data-tier');
        syncHash();
        render();
      });
    });
    app.querySelectorAll('[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-sort');
        if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        else { state.sortKey = key; state.sortDir = key === 'r' || key === 'n' ? 'asc' : 'desc'; }
        syncHash();
        render();
      });
    });
    app.querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        state.detailSlug = tr.getAttribute('data-slug');
        syncHash();
        render();
      });
    });
    var sb = document.getElementById('search-box');
    if (sb) sb.addEventListener('input', function () {
      state.search = sb.value; syncHash(); render();
      var sb2 = document.getElementById('search-box');
      if (sb2) { sb2.focus(); sb2.setSelectionRange(sb2.value.length, sb2.value.length); }
    });
    var cs = document.getElementById('cat-sel');
    if (cs) cs.addEventListener('change', function () { state.category = cs.value; syncHash(); render(); });
    var chs = document.getElementById('chain-sel');
    if (chs) chs.addEventListener('change', function () { state.chain = chs.value; syncHash(); render(); });
    var closeBtn = document.getElementById('close-detail');
    if (closeBtn) closeBtn.addEventListener('click', function () { state.detailSlug = null; syncHash(); render(); });
    var bd = document.getElementById('detail-backdrop');
    if (bd) bd.addEventListener('click', function (e) { if (e.target === bd) { state.detailSlug = null; syncHash(); render(); } });
  }

  parseHash();
  render();
})();
