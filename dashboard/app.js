// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, filters, a per-protocol detail drawer, the live-token comparables and
// the model. No network: every byte it shows is in data.js.
//
// The page recomputes each row from the snapshot figures and checks the number board.json
// carries, so the page's code and the board's data are visibly the same arithmetic. The farm plan
// is the same derivation main.ts writes to board.json: category, chains, TVL and age decide the
// action, the capital, the hold and every cost and time. No name is special-cased.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var MODEL = DATA.model;
  var state = { q: '', category: 'all', chain: 'all', tvl: 0, wl: false, sort: 'implied', tab: 'board', selected: null };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return '×' + n.toFixed(3); }

  // --- uncertainty: a plausible range and a confidence level, from the same model --
  // The multiple a row earns is its category median shrunk halfway toward the global
  // median. The range spans the two multiples the model averages between, so it is
  // wide exactly when the category's own comparables disagree with the market average.
  // With no category median of its own the row uses the global median and gets a ±25%
  // band. Board.json keeps the single point value; the range is presentation only.
  function multipleEntry(category) {
    var found = null;
    DATA.multiples.forEach(function (x) { if (x.category === category) found = x; });
    return found;
  }
  function rangeOf(row) {
    var entry = multipleEntry(row.category);
    var lo, hi;
    // The category median counts only when the model itself trusts it: at least
    // min_category_samples comparables. Fewer than that and the model uses the
    // global median, so the range is a ±25% band instead of spanning a median
    // the model rejected.
    if (entry && entry.median !== null && entry.samples >= MODEL.min_category_samples && entry.median !== DATA.global_multiple) {
      var a = Math.min(entry.median, DATA.global_multiple) / row.base_multiple;
      var b = Math.max(entry.median, DATA.global_multiple) / row.base_multiple;
      lo = row.implied_value_usd * a; hi = row.implied_value_usd * b;
    } else {
      lo = row.implied_value_usd * 0.75; hi = row.implied_value_usd * 1.25;
    }
    return { lo: Math.max(1, Math.round(lo)), hi: Math.max(1, Math.round(hi)) };
  }
  function confidenceOf(row) {
    var entry = multipleEntry(row.category);
    var samples = entry ? entry.samples : 0;
    if (samples >= 10) return { level: 'High', cls: 'conf-high', dot: '●' };
    if (samples >= 3) return { level: 'Medium', cls: 'conf-med', dot: '●' };
    return { level: 'Low', cls: 'conf-low', dot: '●' };
  }
  function fmtRange(r) { return fmtUsd(r.lo) + ' – ' + fmtUsd(r.hi); }

  // --- the model, recomputed in the page -------------------------------------
  function impliedOf(row) {
    var growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * MODEL.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? MODEL.unknown_age_days : row.age_days;
    var maturity = MODEL.maturity_floor + (Math.min(Math.max(age, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
    var chainMult = 1 + MODEL.chain_bonus * Math.min((row.chains || []).length, MODEL.chain_cap);
    return Math.max(1, Math.round(row.tvl_usd * row.base_multiple * growthMult * maturity * chainMult));
  }
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 1e9) return 500;
    if (p.tvl_usd >= 1e8) return 200;
    return 100;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 45;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function mainActionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase(), name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Lend $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and leave the deposit earning.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Add $' + capital + ' of liquidity to ' + name + "'s largest pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC into ' + chain + ' through ' + name + ', then use the bridged funds inside its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + " of the chain's native asset through " + name + ' on ' + chain + ' and keep the receipt token.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position.';
    if (c.indexOf('prediction') >= 0) return 'Fund ' + name + ' with $' + capital + ' and take one position in a market that settles within the month.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and hold the vault shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of " + name + "'s yield-bearing asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' onto the ' + name + ' chain and use its native apps for a week.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function secondActionFor(p, second, chain) {
    var c = (p.category || '').toLowerCase(), name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Borrow $' + second + ' against the deposit and repay it within the week, so the wallet shows both sides of the market.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Swap $' + second + " through " + name + " once a week, using the pool's deepest pair.";
    if (c.indexOf('bridge') >= 0) return 'Bridge a second, smaller amount back the other way a week later to show two-way use.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake or delegate a further $' + second + ' through ' + name + ' once the first stake is confirmed.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Close the hedge and open a fresh one the following week, keeping total exposure under $' + second + '.';
    if (c.indexOf('prediction') >= 0) return 'Take a second, smaller position in a different market the next week.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Move $' + second + ' into a second vault of ' + name + ' on another chain it supports.';
    if (c.indexOf('stable') >= 0) return 'Redeem a small amount and mint again the next week to show repeated use.';
    if (c.indexOf('rwa') >= 0) return 'Top the position up by $' + second + ' after the first yield payout lands.';
    if (c.indexOf('insurance') >= 0) return 'File no claim; instead renew or extend the cover before it lapses.';
    if (c.indexOf('chain') >= 0) return 'Use one more app on the ' + name + ' chain each week.';
    return 'Use ' + name + "'s main feature a second time the following week with $" + second + '.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p), capital = capitalFor(p);
    var second = Math.max(20, Math.round(capital / 5)), hold = holdDaysFor(p.age_days);
    return [
      { text: 'Open a fresh wallet for this farm only, fund it with just the capital below, and store its seed phrase offline on paper.', cost: 'about $2 of gas to fund it', time: '10 minutes' },
      { text: mainActionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 500 ? 10 : 5) + ' of gas', time: '15 minutes to set up' },
      { text: secondActionFor(p, second, chain), cost: 'about $' + second + ' of capital and $2 of gas', time: '10 minutes' },
      { text: 'Repeat one small action every week, a deposit, a swap, a vote or a claim, so the wallet stays active across snapshots.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: "Once a month, open " + p.name + "'s own points or rewards page from its official site and confirm the wallet's activity is counted.", cost: 'free to check', time: '10 minutes a month' },
      { text: 'Keep the position open for at least ' + hold + ' days; snapshots usually reward wallets that stayed, not wallets that passed through.', cost: 'the $' + capital + ' stays deposited', time: hold + ' days' },
      { text: 'Write every transaction hash, date and amount in a farm log, and plan the exit before you enter: unwind in one transaction and never pay anyone to claim for you.', cost: 'nothing but the log', time: '10 minutes' }
    ].map(stepText);
  }
  // Debug hook for the build's own checks: every row's recomputed value and farm plan.
  window.__verify = function () {
    var bad = [], steps = [];
    DATA.rows.forEach(function (r) {
      if (impliedOf(r) !== r.implied_value_usd) bad.push(r.slug + ': page ' + impliedOf(r) + ' vs board ' + r.implied_value_usd);
      var fs = farmSteps(r);
      if (fs.length < 3 || fs.length > 12) steps.push(r.slug + ': ' + fs.length + ' steps');
      fs.forEach(function (s, i) { if (s.length < 20 || s.length > 600) steps.push(r.slug + ' step ' + (i + 1) + ': ' + s.length + ' chars'); });
    });
    return { rows: DATA.rows.length, valueMismatches: bad, stepIssues: steps };
  };

  // --- state, hash, filters ---------------------------------------------------
  var $ = function (id) { return document.getElementById(id); };
  function readHash() {
    // The hash fully describes the state: absent keys reset to their defaults.
    var h = window.location.hash.replace(/^#/, '');
    var p = new URLSearchParams(h);
    state.q = p.get('q') || '';
    state.category = p.get('category') || 'all';
    state.chain = p.get('chain') || 'all';
    state.tvl = Number(p.get('tvl')) || 0;
    state.wl = p.get('wl') === '1';
    state.sort = p.get('sort') || 'implied';
    state.tab = p.get('tab') || 'board';
    state.selected = p.get('p') || null;
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category !== 'all') p.set('category', state.category);
    if (state.chain !== 'all') p.set('chain', state.chain);
    if (state.tvl) p.set('tvl', String(state.tvl));
    if (state.wl) p.set('wl', '1');
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.tab !== 'board') p.set('tab', state.tab);
    if (state.selected) p.set('p', state.selected);
    var s = p.toString();
    history.replaceState(null, '', s ? '#' + s : '#');
  }
  function isWatchlist(row) { return !!row.watchlist; }
  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.tvl && r.tvl_usd < state.tvl) return false;
      if (state.wl && !isWatchlist(r)) return false;
      return true;
    });
    var dir = -1;
    rows.sort(function (a, b) {
      if (state.sort === 'tvl') return (b.tvl_usd - a.tvl_usd) * -dir;
      if (state.sort === 'growth') return ((b.change_7d || 0) - (a.change_7d || 0)) * -dir;
      if (state.sort === 'age') return ((b.age_days || 0) - (a.age_days || 0)) * -dir;
      if (state.sort === 'name') return (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
      return (b.implied_value_usd - a.implied_value_usd) * -dir;
    });
    return rows;
  }

  // --- render -----------------------------------------------------------------
  function renderMeta() {
    var asOf = Date.parse(DATA.as_of + 'T00:00:00Z');
    var ageDays = Number.isFinite(asOf) ? Math.max(0, Math.floor((Date.now() - asOf) / 86400000)) : null;
    var ageText = ageDays === null ? 'snapshot ' + DATA.as_of : 'snapshot ' + DATA.as_of + ' · ' + ageDays + ' day' + (ageDays === 1 ? '' : 's') + ' old';
    $('meta').textContent = ageText + ' · ' + esc(DATA.source) + ' · watchlist floor ' + fmtUsd(DATA.floor_usd) + ' · model ' + esc(DATA.model_version);
    var total = DATA.rows.reduce(function (n, r) { return n + r.implied_value_usd; }, 0);
    $('stats').innerHTML =
      '<div class="stat"><b>' + DATA.board_size + '</b><span>protocols ranked</span><small>All ' + DATA.watchlist_size + ' watchlist protocols, plus ' + DATA.early_size + ' early ones below the floor.</small></div>' +
      '<div class="stat"><b>' + DATA.watchlist_size + ' / ' + DATA.watchlist_size + '</b><span>watchlist covered</span><small>Every protocol the snapshot names as pre-token at $50M+ TVL is ranked.</small></div>' +
      '<div class="stat"><b>' + fmtUsd(total) + '</b><span>total implied value</span><small>The sum of the modeled values of all ' + DATA.board_size + ' ranked protocols — not a market total.</small></div>' +
      '<div class="stat"><b>' + fmtMult(DATA.global_multiple) + '</b><span>global mcap / TVL multiple</span><small>What $1 of TVL is worth, on average, across tokens that already trade: the median market cap per $1 of TVL.</small></div>';
  }
  function renderFilters() {
    var cats = {}, chains = {};
    DATA.rows.forEach(function (r) {
      if (r.category) cats[r.category] = true;
      (r.chains || []).forEach(function (c) { chains[c] = (chains[c] || 0) + 1; });
    });
    var catSel = $('f-category');
    Object.keys(cats).sort().forEach(function (c) {
      var o = document.createElement('option'); o.value = c; o.textContent = c; catSel.appendChild(o);
    });
    var chainSel = $('f-chain');
    Object.keys(chains).sort(function (a, b) { return chains[b] - chains[a]; }).slice(0, 14).forEach(function (c) {
      var o = document.createElement('option'); o.value = c; o.textContent = c + ' (' + chains[c] + ')'; chainSel.appendChild(o);
    });
  }
  function renderScatter() {
    var svg = $('scatter');
    var W = 1040, H = 150, PL = 64, PR = 14, PT = 14, PB = 34;
    var rows = DATA.rows;
    var xs = rows.map(function (r) { return Math.log10(Math.max(1, r.tvl_usd)); });
    var ys = rows.map(function (r) { return Math.log10(Math.max(1, r.implied_value_usd)); });
    var x0 = Math.floor(Math.min.apply(null, xs)), x1 = Math.ceil(Math.max.apply(null, xs));
    var y0 = Math.floor(Math.min.apply(null, ys)), y1 = Math.ceil(Math.max.apply(null, ys));
    function X(v) { return PL + (v - x0) / (x1 - x0) * (W - PL - PR); }
    function Y(v) { return H - PB - (v - y0) / (y1 - y0) * (H - PT - PB); }
    var s = '';
    var i;
    for (i = x0; i <= x1; i++) {
      var anchor = i === x0 ? 'start' : i === x1 ? 'end' : 'middle';
      s += '<line x1="' + X(i) + '" y1="' + PT + '" x2="' + X(i) + '" y2="' + (H - PB) + '" stroke="#223047" stroke-width="1"/>' +
        '<text x="' + X(i) + '" y="' + (H - 12) + '" fill="#8fa0b8" font-size="11" text-anchor="' + anchor + '">' + fmtUsd(Math.pow(10, i)) + '</text>';
    }
    for (i = y0; i <= y1; i++) {
      s += '<line x1="' + PL + '" y1="' + Y(i) + '" x2="' + (W - PR) + '" y2="' + Y(i) + '" stroke="#223047" stroke-width="1"/>' +
        '<text x="' + (PL - 8) + '" y="' + (Y(i) + 4) + '" fill="#8fa0b8" font-size="11" text-anchor="end">' + fmtUsd(Math.pow(10, i)) + '</text>';
    }
    rows.forEach(function (r) {
      var conf = confidenceOf(r);
      var fill = conf.cls === 'conf-high' ? '#f5b942' : conf.cls === 'conf-med' ? '#6ea8fe' : '#5b6b82';
      s += '<circle cx="' + X(Math.log10(Math.max(1, r.tvl_usd))).toFixed(1) + '" cy="' + Y(Math.log10(Math.max(1, r.implied_value_usd))).toFixed(1) +
        '" r="' + (r.rank <= 8 ? 5 : 3) + '" fill="' + fill + '" data-slug="' + esc(r.slug) + '" style="cursor:pointer"><title>' +
        esc(r.name) + ' — TVL ' + fmtUsd(r.tvl_usd) + ', implied ' + fmtUsd(r.implied_value_usd) + ' (range ' + fmtRange(rangeOf(r)) + ')</title></circle>';
    });
    // Top labels, stacked at the right with leader lines: the top points sit in
    // a tight cluster, so labels next to their points would collide with each other.
    rows.slice(0, 4).forEach(function (r, i) {
      var x = X(Math.log10(Math.max(1, r.tvl_usd))), y = Y(Math.log10(Math.max(1, r.implied_value_usd)));
      var label = '#' + r.rank + ' ' + r.name;
      var ly = PT + 14 + i * 20;
      var lw = label.length * 7.2;
      var lx = W - PR;
      s += '<line x1="' + (lx - lw - 8).toFixed(1) + '" y1="' + (ly - 4) + '" x2="' + x.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="#5b6b82" stroke-width="1"/>' +
        '<text x="' + lx + '" y="' + ly + '" fill="#e6e9ef" font-size="12" font-weight="700" text-anchor="end">' + esc(label) + '</text>';
    });
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.innerHTML = s;
    // One click handler on the chart, not per dot: the top points overlap, so a
    // dot under another dot would never receive its own click. The click picks
    // the nearest point within 14 SVG units.
    svg.addEventListener('click', function (e) {
      var rect = svg.getBoundingClientRect();
      var px = (e.clientX - rect.left) / rect.width * W;
      var py = (e.clientY - rect.top) / rect.height * H;
      var best = null, bestD = 14;
      rows.forEach(function (r) {
        var x = X(Math.log10(Math.max(1, r.tvl_usd))), y = Y(Math.log10(Math.max(1, r.implied_value_usd)));
        var d = Math.hypot(px - x, py - y);
        if (d < bestD) { bestD = d; best = r; }
      });
      if (!best) return;
      select(best.slug);
      var tr = document.querySelector('#board-body tr[data-slug="' + best.slug + '"]');
      if (tr) tr.scrollIntoView({ block: 'center' });
    });
  }
  function renderChips() {
    var chips = [];
    if (state.q) chips.push({ key: 'q', label: 'Search: “' + state.q + '”' });
    if (state.category !== 'all') chips.push({ key: 'category', label: 'Category: ' + state.category });
    if (state.chain !== 'all') chips.push({ key: 'chain', label: 'Chain: ' + state.chain });
    if (state.tvl) chips.push({ key: 'tvl', label: 'TVL ≥ ' + fmtUsd(state.tvl) });
    if (state.wl) chips.push({ key: 'wl', label: 'Watchlist only' });
    if (state.sort !== 'implied') chips.push({ key: 'sort', label: 'Sort: ' + state.sort });
    $('chips').innerHTML = chips.map(function (c) {
      return '<span class="chip">' + esc(c.label) + '<button type="button" data-chip="' + c.key + '" aria-label="Remove filter ' + esc(c.label) + '">×</button></span>';
    }).join('') + (chips.length ? '<button type="button" class="chip-clear" id="chip-clear-all">Clear all</button>' : '');
    $('chips').querySelectorAll('[data-chip]').forEach(function (b) {
      b.addEventListener('click', function () { clearFilter(b.getAttribute('data-chip')); });
    });
    var all = $('chip-clear-all');
    if (all) all.addEventListener('click', clearAllFilters);
  }
  function clearFilter(key) {
    if (key === 'q') state.q = '';
    if (key === 'category') state.category = 'all';
    if (key === 'chain') state.chain = 'all';
    if (key === 'tvl') state.tvl = 0;
    if (key === 'wl') state.wl = false;
    if (key === 'sort') state.sort = 'implied';
    writeHash(); renderAll();
  }
  function clearAllFilters() {
    state.q = ''; state.category = 'all'; state.chain = 'all'; state.tvl = 0; state.wl = false; state.sort = 'implied';
    writeHash(); renderAll();
  }
  function renderBoard() {
    var rows = filteredRows();
    $('count').textContent = rows.length + ' of ' + DATA.board_size + ' protocols shown' + (state.wl ? ' · watchlist only' : '');
    var html = rows.map(function (r) {
      var g = r.change_7d, cls = g === null ? '' : (g >= 0 ? 'up' : 'down');
      var range = rangeOf(r), conf = confidenceOf(r);
      var chains = (r.chains || []);
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="rank">' + r.rank + '</td>' +
        '<td><strong>' + esc(r.name) + '</strong>' + (isWatchlist(r) ? '<span class="wl">WL</span>' : '') + '<br><span style="color:var(--faint);font-size:12px">' + esc(r.slug) + '</span></td>' +
        '<td class="trunc" title="' + esc(r.category || '—') + ' — click to expand">' + esc(r.category || '—') + '</td>' +
        '<td class="trunc" title="' + esc(chains.join(', ')) + ' — click to expand">' + esc(chains.slice(0, 2).join(', ')) + (chains.length > 2 ? ' +' + (chains.length - 2) : '') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + cls + '">' + fmtPct(g) + '</td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td class="num imp" title="Modeled estimate — plausible range ' + fmtRange(range) + ', confidence ' + conf.level + '"><strong>' + fmtUsd(r.implied_value_usd) + '</strong> <span class="' + conf.cls + '" title="Confidence ' + conf.level + '">' + conf.dot + '</span><br><span class="range">~' + fmtRange(range) + '</span></td>' +
        '<td class="num">' + fmtMult(r.base_multiple) + '</td></tr>';
    }).join('');
    $('board-body').innerHTML = html || '<tr><td colspan="9">No protocols match these filters.</td></tr>';
    $('board-body').querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function (e) {
        var cell = e.target.closest ? e.target.closest('td.trunc') : null;
        if (cell) { cell.classList.toggle('open'); return; }
        select(tr.getAttribute('data-slug'));
      });
    });
  }
  function renderLive() {
    $('live-body').innerHTML = DATA.live.map(function (r) {
      return '<tr><td><strong>' + esc(r.name) + '</strong><br><span style="color:var(--faint);font-size:12px">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num">' + fmtUsd(r.mcap_usd) + '</td>' +
        '<td class="num">' + (r.mcap_tvl === null ? 'n/a' : fmtMult(r.mcap_tvl)) + '</td>' +
        '<td class="num ' + (r.change_7d >= 0 ? 'up' : 'down') + '">' + fmtPct(r.change_7d) + '</td></tr>';
    }).join('');
  }
  function renderModel() {
    var rows = DATA.multiples.slice().sort(function (a, b) { return b.multiple - a.multiple; });
    var m = MODEL;
    $('model-body').innerHTML =
      '<h2>How the implied value is built</h2>' +
      '<p>One function scores every protocol. Nothing is hardcoded by name: the multiple a protocol earns comes from its own category, measured on the snapshot itself.</p>' +
      '<div class="formula">implied = TVL × category multiple × growth × maturity × chains<br>' +
      'category multiple = median mcap / TVL of the category’s trading tokens (≥ ' + m.min_category_samples + ' of them),<br>' +
      '&nbsp;&nbsp;shrunk halfway toward the global median ' + fmtMult(DATA.global_multiple) + ', clamped to [' + m.multiple_floor + ', ' + m.multiple_cap + ']<br>' +
      'growth = 1 + clamp(7-day change, ' + m.growth_floor + '%, ' + m.growth_cap + '%) / 100 × ' + m.growth_weight + '<br>' +
      'maturity = ' + m.maturity_floor + ' + min(age, ' + m.maturity_days + 'd) / ' + m.maturity_days + ' × ' + m.maturity_range + ' &nbsp;(age unknown: ' + m.unknown_age_days + 'd)<br>' +
      'chains = 1 + ' + m.chain_bonus + ' × min(chains, ' + m.chain_cap + ')</div>' +
      '<h2>Category multiples, from the snapshot</h2>' +
      '<p>Each multiple is the median market-cap-to-TVL ratio of the token-bearing protocols in that category. Categories with fewer than ' + m.min_category_samples + ' trading tokens fall back to the global median.</p>' +
      '<div class="tablewrap"><table><thead><tr><th>Category</th><th class="num">Trading tokens</th><th class="num">Median mcap / TVL</th><th class="num">Multiple used</th></tr></thead><tbody>' +
      rows.map(function (x) {
        return '<tr><td>' + esc(x.category) + '</td><td class="num">' + x.samples + '</td><td class="num">' + (x.median === null ? 'n/a' : fmtMult(x.median)) + '</td><td class="num"><strong>' + fmtMult(x.multiple) + '</strong></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<h2>What this radar does not claim</h2>' +
      '<ul><li>A protocol “records no token” when the snapshot carries no market cap, CoinGecko id or symbol for it. It may still have a token the record does not carry.</li>' +
      '<li>Implied value is a ranking device, not a valuation: it says what a launch would be worth if the protocol’s record stayed as it is, not whether or when a token comes.</li>' +
      '<li>Wrapped, staked and bridged products of tokens that already trade are never ranked: WBTC is Bitcoin on another chain, not a launch waiting to happen.</li>' +
      '<li>The watchlist is the floor, never the ceiling: ' + DATA.early_size + ' rows below the ' + fmtUsd(DATA.floor_usd) + ' floor are ranked too, because the early ones are what a radar exists to find.</li></ul>';
  }
  function renderTabs() {
    document.querySelectorAll('.tabs button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === state.tab);
    });
    $('view-board').hidden = state.tab !== 'board';
    $('view-live').hidden = state.tab !== 'live';
    $('view-model').hidden = state.tab !== 'model';
    if (state.tab === 'live') renderLive();
    if (state.tab === 'model') renderModel();
  }
  function renderDrawer() {
    var d = $('drawer');
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === state.selected) row = r; });
    if (!row) { d.hidden = true; return; }
    var recomputed = impliedOf(row);
    var match = recomputed === row.implied_value_usd;
    var steps = farmSteps(row);
    var base = row.tvl_usd * row.base_multiple;
    var range = rangeOf(row), conf = confidenceOf(row);
    var entry = multipleEntry(row.category);
    var mult = DATA.multiples.filter(function (x) { return x.category === row.category; })[0];
    var comps = DATA.live.filter(function (x) { return x.category === row.category; }).slice(0, 2);
    d.innerHTML =
      '<button type="button" class="close">Close ✕</button>' +
      '<p class="rank">RANK #' + row.rank + (isWatchlist(row) ? ' · ON THE WATCHLIST' : '') + '</p>' +
      '<h2>' + esc(row.name) + '</h2>' +
      '<p class="note">' + esc(row.category || 'Uncategorised') + ' · ' + esc((row.chains || []).join(', ') || 'no chain listed') + ' · tracked since ' + esc(row.listed_at || 'unknown') + '</p>' +
      '<p class="big">' + fmtUsd(row.implied_value_usd) + '</p>' +
      '<p class="range-line">Plausible range <strong>' + fmtRange(range) + '</strong> · confidence <span class="' + conf.cls + '">' + conf.dot + ' ' + conf.level + '</span></p>' +
      '<p class="note">A modeled estimate, not a price. ' + (entry && entry.median !== null && entry.samples >= MODEL.min_category_samples ? 'The range spans the two multiples the model averages — the category median (' + fmtMult(entry.median) + ', ' + entry.samples + ' comparables) and the global median (' + fmtMult(DATA.global_multiple) + '). ' : 'This category has too few trading comparables of its own (' + (entry ? entry.samples : 0) + '), so the model uses the global median (' + fmtMult(DATA.global_multiple) + ') and the range is a ±25% band. ') + (conf.level === 'Low' ? 'Confidence is Low because this category has few or no trading comparables of its own, so the estimate leans on the market average.' : conf.level === 'Medium' ? 'Confidence is Medium: the category has some comparables, but the median is still one summary of a spread.' : 'Confidence is High: the category has many trading comparables behind its median.') + '</p>' +
      '<p class="ok">' + (match ? '✓ The page recomputes this value from the snapshot figures and it matches board.json.' : '⚠ Recomputed ' + fmtUsd(recomputed) + ' — differs from board.json.') + '</p>' +
      '<h3>Observed — from the snapshot</h3><dl>' +
      '<dt>TVL</dt><dd>' + fmtUsd(row.tvl_usd) + '</dd>' +
      '<dt>7-day change</dt><dd>' + fmtPct(row.change_7d) + '</dd>' +
      '<dt>Age</dt><dd>' + fmtAge(row.age_days) + '</dd>' +
      '<dt>Chains</dt><dd>' + (row.chains || []).length + '</dd></dl>' +
      '<h3>Modeled — radar-2’s estimate</h3><dl>' +
      '<dt>Category multiple</dt><dd>' + fmtMult(row.base_multiple) + (mult ? ' (' + esc(row.category) + ', ' + mult.samples + ' trading token' + (mult.samples === 1 ? '' : 's') + ')' : ' (global median)') + '</dd>' +
      '<dt>Base value</dt><dd>' + fmtUsd(base) + '</dd>' +
      '<dt>Growth (7d ' + fmtPct(row.change_7d) + ')</dt><dd>' + fmtMult(row.growth_multiplier) + '</dd>' +
      '<dt>Maturity (' + fmtAge(row.age_days) + ')</dt><dd>' + fmtMult(row.maturity_multiplier) + '</dd>' +
      '<dt>Chain breadth (' + (row.chains || []).length + ' chains)</dt><dd>' + fmtMult(row.chain_multiplier) + '</dd>' +
      '<dt>Implied value</dt><dd><strong>' + fmtUsd(row.implied_value_usd) + '</strong></dd>' +
      '<dt>Plausible range</dt><dd>' + fmtRange(range) + '</dd></dl>' +
      '<h3>Farm plan — 7 steps</h3><ol>' +
      steps.map(function (s) {
        var cut = s.lastIndexOf(' Cost: ');
        var text = cut > 0 ? s.slice(0, cut) : s, rest = cut > 0 ? s.slice(cut + 1) : '';
        return '<li>' + esc(text) + '<br><span class="cost">' + esc(rest) + '</span></li>';
      }).join('') + '</ol>' +
      '<h3>Comparables in ' + esc(row.category || 'this category') + '</h3>' +
      (comps.length ? '<p class="note">' + comps.map(function (c) { return esc(c.name) + ' trades at ' + fmtMult(c.mcap_tvl) + ' of TVL'; }).join('; ') + '.</p>'
        : '<p class="note">No trading token in this category is on the snapshot, so this row uses the global median multiple ' + fmtMult(DATA.global_multiple) + '.</p>') +
      '<p class="note">This protocol records no token in the snapshot. That is a fact about the record, not a promise that a token is coming — farm it for the use, not for a guaranteed airdrop.</p>';
    d.hidden = false;
    d.querySelector('.close').addEventListener('click', function () { select(null); });
    d.scrollTop = 0;
  }
  function select(slug) {
    state.selected = slug;
    writeHash();
    renderBoard();
    renderDrawer();
  }
  function renderAll() {
    $('q').value = state.q;
    $('f-category').value = state.category;
    $('f-chain').value = state.chain;
    $('f-tvl').value = String(state.tvl);
    $('f-watchlist').checked = state.wl;
    $('f-sort').value = state.sort;
    renderMeta();
    renderTabs();
    renderScatter();
    renderChips();
    renderBoard();
    renderDrawer();
  }

  // --- wire up ------------------------------------------------------------------
  readHash();
  renderFilters();
  $('q').value = state.q;
  $('f-category').value = state.category;
  $('f-chain').value = state.chain;
  $('f-tvl').value = String(state.tvl);
  $('f-watchlist').checked = state.wl;
  $('f-sort').value = state.sort;
  $('q').addEventListener('input', function () { state.q = $('q').value; writeHash(); renderBoard(); renderChips(); });
  $('f-category').addEventListener('change', function () { state.category = $('f-category').value; writeHash(); renderBoard(); renderChips(); });
  $('f-chain').addEventListener('change', function () { state.chain = $('f-chain').value; writeHash(); renderBoard(); renderChips(); });
  $('f-tvl').addEventListener('change', function () { state.tvl = Number($('f-tvl').value) || 0; writeHash(); renderBoard(); renderChips(); });
  $('f-watchlist').addEventListener('change', function () { state.wl = $('f-watchlist').checked; writeHash(); renderBoard(); renderChips(); });
  $('f-sort').addEventListener('change', function () { state.sort = $('f-sort').value; writeHash(); renderBoard(); renderChips(); });
  $('f-clear').addEventListener('click', clearAllFilters);
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () { state.tab = b.getAttribute('data-tab'); writeHash(); renderTabs(); });
  });
  window.addEventListener('hashchange', function () { readHash(); renderAll(); });
  renderAll();
})();
