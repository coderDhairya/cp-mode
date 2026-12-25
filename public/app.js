(function () {
  'use strict';

  var PLAT = { cf: 'Codeforces', ac: 'AtCoder', cc: 'CodeChef', lc: 'LeetCode' };
  var PAGES = ['dashboard','cp31','topics','contests'];
  var PAGE_TITLE = {dashboard:'Dashboard',cp31:'CP-31',topics:'Topics',contests:'Contests'};
  var S = {
    s: null,
    contests: null,
    syncing: false,
    fatal: null,
    loadError: null,

    showContestForm: false,
    registeredContests: loadRegisteredContests(),
  };

  window.CP_STATE = function () { return { s: S.s, c: S.contests }; };
  // ---------- small helpers ----------
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function api(path, method, body) {
    return fetch(path, {
      method: method || 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      return r
        .json()
        .catch(function () {
          return {};
        })
        .then(function (j) {
          if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
          return j;
        });
    });
  }

  function pad(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function loadRegisteredContests() {
    try { return JSON.parse(localStorage.getItem('cp_registered_contests_v1') || '[]'); } catch (e) { return []; }
  }

  function saveRegisteredContests() {
    localStorage.setItem('cp_registered_contests_v1', JSON.stringify(S.registeredContests));
  }

  function localDateTimeValue(date) {
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  function fmtClock(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var d = Math.floor(s / 86400);
    var h = Math.floor((s % 86400) / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    if (d > 0) return d + 'd ' + pad(h) + 'h ' + pad(m) + 'm';
    return pad(h) + ':' + pad(m) + ':' + pad(sec);
  }

  function fmtRel(ms) {
    var m = Math.floor(ms / 60000);
    if (m < 1) return 'in under a minute';
    if (m < 60) return 'in ' + m + 'm';
    var h = Math.floor(m / 60);
    if (h < 24) return 'in ' + h + 'h ' + (m % 60) + 'm';
    var d = Math.floor(h / 24);
    return 'in ' + d + 'd ' + (h % 24) + 'h';
  }

  function fmtWhen(ms) {
    return new Date(ms).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }

  function fmtDay(ms) {
    return new Date(ms).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  }

  function fmtDur(a, b) {
    var m = Math.round((b - a) / 60000);
    var h = Math.floor(m / 60);
    return h ? h + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '') : m + 'm';
  }

  function fmtAgo(ms) {
    var m = Math.floor((Date.now() - ms) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    var h = Math.floor(m / 60);
    if (h < 24) return h + ' h ago';
    return Math.floor(h / 24) + ' d ago';
  }

  function currentPage() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    if (h.startsWith('topics/')) return 'topics';
    return PAGES.indexOf(h) >= 0 ? h : 'dashboard';
  }

  // ---------- calendar file (.ics) ----------
  function icsText(t) {
    return String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }
  function icsTime(ms) {
    return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  }
  function buildIcs(c) {
    var alarms = [
      ['-P1D', '1 day'],
      ['-PT1H', '1 hour'],
      ['-PT10M', '10 minutes'],
    ]
      .map(function (a) {
        return ['BEGIN:VALARM', 'TRIGGER:' + a[0], 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(c.name + ' starts in ' + a[1]), 'END:VALARM'].join('\r\n');
      })
      .join('\r\n');
    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//CP MODE//EN',
      'BEGIN:VEVENT',
      'UID:' + c.platform + '-' + c.id + '@cp-mode',
      'DTSTAMP:' + icsTime(Date.now()),
      'DTSTART:' + icsTime(c.start),
      'DTEND:' + icsTime(c.end),
      'SUMMARY:' + icsText(PLAT[c.platform] + ': ' + c.name),
      'URL:' + c.url,
      alarms,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
  }
  // Opens Google Calendar's "new event" page already filled in (in the browser you are signed in to).
  // Your phone's Google Calendar app then notifies you using that calendar's default notification time.
  function gcalUrl(c) {
    return (
      'https://calendar.google.com/calendar/render?action=TEMPLATE' +
      '&text=' + encodeURIComponent(PLAT[c.platform] + ': ' + c.name) +
      '&dates=' + icsTime(c.start) + '/' + icsTime(c.end) +
      '&details=' + encodeURIComponent('Register and take part: ' + c.url) +
      '&location=' + encodeURIComponent(c.url)
    );
  }
  function downloadIcs(c) {
    var blob = new Blob([buildIcs(c)], { type: 'text/calendar' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (c.platform + '-' + c.id).replace(/[^a-z0-9_-]/gi, '_') + '.ics';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }

  // ---------- shared pieces ----------
  function pgHead(eyebrow, title, hl, sub) {
    return '<div class="pghead"><div class="eyebrow">' + eyebrow + '</div><h1>' + title + ' <span class="hl">' + hl + '</span></h1><p>' + sub + '</p></div>';
  }

  function statusBar() {
    var s = S.s;
    return (
      '<div class="statusbar"><span class="mono"><span class="dot' + (s.lastSync ? '' : ' warn') + '"></span><span id="synced" data-at="' + (s.lastSync || 0) + '">' +
      (s.lastSync ? 'Synced ' + esc(fmtAgo(s.lastSync)) : 'Not synced yet') + '</span></span>' +
      '<button class="btn small" data-action="sync"' + (S.syncing ? ' disabled' : '') + '>' + (S.syncing ? 'Syncing… (about a minute)' : 'Sync now') + '</button></div>'
    );
  }

  function banners() {
    var out = [];
    if (S.fatal) out.push(S.fatal);
    if (S.loadError) out.push(S.loadError);
    var r = S.s && S.s.syncReport;
    if (r) {
      if (r.cf && r.cf.error) out.push('Codeforces sync failed: ' + r.cf.error);
      if (r.ac && r.ac.error) out.push('AtCoder sync failed: ' + r.ac.error);
      if (r.ac && r.ac.ratingError) out.push('AtCoder rating could not be loaded: ' + r.ac.ratingError);
    }
    return out
      .map(function (m) {
        return '<div class="banner">' + esc(m) + '</div>';
      })
      .join('');
  }

  function barRow(label, count, max, cls, note, top) {
    var w = max > 0 ? Math.max(count > 0 ? 3 : 0, Math.round((count / max) * 100)) : 0;
    return (
      '<div class="bar"><div class="bname' + (top ? ' top' : '') + '" title="' + esc(label) + '">' + esc(label) + '</div><div class="track"><div class="fill ' + (cls || '') + '" style="width:' + w + '%"></div></div>' +
      '<div class="bnum">' + count + '</div><div class="bnote">' + (note || '') + '</div></div>'
    );
  }

  function nextContest() {
    var c = S.contests && S.contests.contests;
    return c && c.length ? c[0] : null;
  }

  function errorLines() {
    var e = (S.contests && S.contests.errors) || {};
    return Object.keys(e)
      .filter(function (k) {
        return e[k];
      })
      .map(function (k) {
        return '<p class="empty" style="color:var(--amber)">' + PLAT[k] + ' contests could not be loaded (' + esc(e[k]) + ').</p>';
      })
      .join('');
  }

  // ======================= PAGE 1: DASHBOARD =======================
  function seg(w, color) {
    return '<div style="width:' + w + '%;background:' + color + '"></div>';
  }

  function totalCard() {
    var s = S.s;
    var cf = s.solved.cf.total;
    var ac = s.solved.ac.total;
    var cc = s.solved.cc.known ? s.solved.cc.total : 0;
    var lc = s.solved.lc && s.solved.lc.known ? s.solved.lc.total : 0;
    var tot = s.solved.total;
    var base = tot || 1;
    function pct(n) {
      return Math.round((n / base) * 1000) / 10;
    }
    function row(name, color, n) {
      return '<div class="lg"><span class="sw" style="background:' + color + '"></span><span>' + name + '</span><span class="mono">' + n + ' · ' + Math.round(pct(n)) + '%</span></div>';
    }
    var week = s.solved.cf.week + s.solved.ac.week;
    var ccNote = s.solved.cc.known
      ? 'The weekly change counts Codeforces and AtCoder only.'
      : 'CodeChef is not counted yet because its profile could not be read.';
    return (
      '<section class="card total"><div class="tleft"><div class="label">Total problems solved</div><div class="bignum">' + tot + '</div>' +
      '<div class="muted">across Codeforces, AtCoder, CodeChef and LeetCode</div><div><span class="ptag">+' + week + ' this week</span></div></div>' +
      '<div class="tright"><div class="split" role="img" aria-label="Share of solved problems by platform">' + seg(pct(cf), 'var(--cyan)') + seg(pct(ac), 'var(--amber)') + seg(pct(cc), 'var(--coral)') + seg(pct(lc), 'var(--lime)') + '</div>' +
      '<div class="legend">' + row('Codeforces', 'var(--cyan)', cf) + row('AtCoder', 'var(--amber)', ac) + row('CodeChef', 'var(--coral)', cc) + row('LeetCode', 'var(--lime)', lc) + '</div>' +
      '<p class="empty">' + ccNote + '</p></div></section>'
    );
  }

  function platformCard(o) {
    return (
      '<article class="card pc' + (o.hot ? ' hot' : '') + '"><div class="pc-hd"><div class="pc-name ' + o.cls + '">' + o.name + '</div><div class="pc-lines mono">' + o.lines.map(esc).join('<br>') + '</div></div>' +
      '<div class="pc-body"><div class="pc-num ' + o.cls + '">' + (o.solved == null ? '-' : o.solved) + '</div><div class="muted">problems solved</div>' +
      '<div class="pc-tags">' + o.tags.map(function (t) { return '<span class="ptag">' + esc(t) + '</span>'; }).join('') + '</div>' +
      (o.note ? '<p class="empty">' + o.note + '</p>' : '') +
      '<div class="pc-foot"><a class="arrow" href="' + esc(o.url) + '" target="_blank" rel="noopener">Visit Profile →</a></div></div></article>'
    );
  }

  function ratingLines(r, stars) {
    if (!r || r.rating == null) return ['rating: unrated', 'max rating: -'];
    return ['rating: ' + r.rating + (stars ? ' (' + stars + '★)' : ''), 'max rating: ' + (r.max != null ? r.max : '-')];
  }

  function cfCard() {
    var s = S.s;
    return platformCard({
      name: 'Codeforces', cls: 'c-cf', hot: true, lines: ratingLines(s.ratings.cf), solved: s.solved.cf.total,
      tags: [s.handles.cf, '+' + s.solved.cf.week + ' this week'], url: 'https://codeforces.com/profile/' + encodeURIComponent(s.handles.cf),
    });
  }

  function acCard() {
    var s = S.s;
    var r = s.ratings.ac;
    var note = r && r.rating == null ? 'No rated AtCoder contest yet.' : '';
    return platformCard({
      name: 'AtCoder', cls: 'c-ac', lines: ratingLines(r), solved: s.solved.ac.total, note: note,
      tags: [s.handles.ac, '+' + s.solved.ac.week + ' this week'], url: 'https://atcoder.jp/users/' + encodeURIComponent(s.handles.ac),
    });
  }

  function ccCard() {
    var s = S.s;
    var cc = s.ratings.cc;
    var err = s.syncReport && s.syncReport.cc && s.syncReport.cc.error;
    var note = '';
    if (!s.solved.cc.known) note = err ? 'Could not load this profile: ' + esc(err) + '.' : 'Press Sync now to load your CodeChef profile.';
    else note = 'Read from your public profile page. CodeChef gives no per-problem data, so there are no categories here.';
    return platformCard({
      name: 'CodeChef', cls: 'c-cc', lines: ratingLines(cc, cc && cc.stars), solved: s.solved.cc.total, note: note,
      tags: [s.handles.cc], url: 'https://www.codechef.com/users/' + encodeURIComponent(s.handles.cc),
    });
  }

  function difficultyCard() {
    const {bands,total} = S.s.solved.cf;
    const rated = bands.filter(b=>b.label!=='Unrated');
    const unrated = total-rated.reduce((sum,b)=>sum+b.count,0);
    const peak = Math.max(1,...rated.map(b=>b.count));
    const unit = 10**Math.floor(Math.log10(peak/4));
    const step = Math.max(1,Math.ceil(peak/4/unit)*unit);
    const grid = Array.from({length:5},(_,i)=>{
      const y=248-i*54;
      return '<path d="M42 '+y+'H560" stroke="var(--line)" stroke-dasharray="4 4"/><text x="32" y="'+(y+5)+'" text-anchor="end">'+i*step+'</text>';
    }).join('');

    const colors = ['#dbfa76','#96e6cd','#9ed7ff','#c7bcff','#ffda85','#ffac92'];
    const bars = rated.map(({count,label},i)=>{
      const height=count*54/step;
      const x=85+i*86, y=248-height;
      const short=label.replace('800 and below','≤800').replace(' and up','+').replace(' to ','–');
      const bar=count ? '<rect x="-25" y="'+y+'" width="50" height="'+height+'" rx="4" fill="'+colors[i]+'" stroke="var(--text)" stroke-width="1.5"/>' : '';
      return '<g transform="translate('+x+' 0)" text-anchor="middle"><title>'+esc(label)+' · '+count+' solved</title>'+bar+
        '<text y="'+(y-10)+'" font-weight="700" font-size="17">'+count+'</text><text y="275" font-size="13">'+esc(short)+'</text></g>';
    }).join('');
    return '<section class="card distribution"><div class="label">Difficulty distribution</div><div class="panel-head"><h2>Codeforces · '+total+' solved</h2><span class="ptag">'+unrated+' unrated</span></div>'+
      '<div class="plot"><svg viewBox="0 0 590 295" role="img" aria-label="'+esc(rated.map(b=>b.label+': '+b.count+' solved').join(', '))+'">'+grid+
      bars+'</svg></div><p class="empty">Problems solved by Codeforces rating range</p></section>';
  }

  function sheetSummary() {
    const accepted=new Set(S.s.acceptedCF);
    const rows=window.cp31;
    const remaining=rows.filter(p=>!accepted.has('cf:'+p[2]+p[3]));
    const n=rows.length-remaining.length, next=remaining[0];
    return '<section class="card dash-sheet"><div class="panel-head"><div class="label">CP-31 progress</div><a class="arrow" href="#/cp31">View sheet ↗</a></div>'+
      '<h2>'+n+' / '+rows.length+' solved</h2><div class="goalbar"><div style="width:'+100*n/rows.length+'%"></div></div>'+
      (next?'<div class="empty">Next unsolved · '+next[0]+' rated</div><a class="arrow" target="_blank" rel="noopener" href="'+problemURL(String(next[2])+next[3])+'">'+esc(next[4])+' ↗</a>':'<strong>Sheet complete!</strong>')+'</section>';
  }

  function upcomingCard() {
    const now=Date.now();
    const feed=S.contests?.contests || [];
    const saved=S.registeredContests.map(c=>({...c,registered:true}));
    const events=saved.concat(feed).filter(c=>c.end>now).sort((a,b)=>a.start-b.start);
    const c=events.find(c=>c.start>now) || events[0];
    const head='<section class="card dash-event"><div class="panel-head"><div class="label">Upcoming contest</div><a class="arrow" href="#/contests">All contests ↗</a></div>';
    if (!c) return head+(S.contests?'No upcoming contests loaded.':'Loading contests…')+'</section>';
    return head+'<strong>'+esc(c.registered?'Registered':PLAT[c.platform])+' · '+esc(fmtWhen(c.start))+'</strong><h2>'+esc(c.name)+'</h2>'+
      '<div class="panel-head"><strong class="mono" id="countdown" data-start="'+c.start+'" data-end="'+c.end+'"></strong>'+
      (c.url?'<a class="btn small" target="_blank" rel="noopener" href="'+esc(c.url)+'">Open ↗</a>':'')+'</div></section>';
  }

  function acCategories() {
    var s = S.s;
    var bands = s.solved.ac.bands;
    var max = Math.max.apply(null, bands.map(function (b) { return b.count; }).concat([0]));
    return (
      '<section class="card"><div class="panel-head"><div class="label">AtCoder · by contest and slot</div></div>' +
      '<div class="bars">' + bands.map(function (b) { return barRow(b.label, b.count, max, 'amber', ''); }).join('') + '</div>' +
      '<p class="empty">AtCoder does not publish topic tags, so problems are grouped by contest type and by slot (A is the easiest problem of a contest).</p></section>'
    );
  }

  // Ratings of all three platforms in one row (data comes from the server in S.s.ratings)
  function ratingsCard() {
    var s = S.s;
    var n = 0;
    function tile(key, name, cls, handle, r, url, extra) {
      if (!handle) return '';
      var has = r && r.rating != null;
      var pct = has && r.max ? Math.min(100, Math.round((r.rating / r.max) * 100)) : 0;
      var off = (n++) * 900;
      return (
        '<a class="rtile" href="' + esc(url) + '" target="_blank" rel="noopener">' +
        '<div class="rfloat fx" data-off="' + off + '">' +
        '<div class="mono rname ' + cls + '">' + name + '</div>' +
        '<div class="mono rnum fx ' + cls + '"' + (has ? ' data-count="' + r.rating + '" data-key="' + key + '"' : '') + ' data-off="' + off + '">' + (has ? r.rating : '-') + '</div>' +
        '<div class="rbar ' + cls + '"><i style="width:' + pct + '%"></i></div>' +
        '<div class="muted rsub">' + (has ? 'max ' + (r.max != null ? r.max : '-') : (r ? 'unrated' : 'press Sync now')) + (extra || '') + '</div>' +
        '</div></a>'
      );
    }
    var cf = tile('cf', 'Codeforces', 'c-cf', s.handles.cf, s.ratings.cf, 'https://codeforces.com/profile/' + encodeURIComponent(s.handles.cf || ''));
    var ac = tile('ac', 'AtCoder', 'c-ac', s.handles.ac, s.ratings.ac, 'https://atcoder.jp/users/' + encodeURIComponent(s.handles.ac || ''),
      s.ratings.ac && s.ratings.ac.contests ? ' · ' + s.ratings.ac.contests + ' contests' : '');
    var cc = tile('cc', 'CodeChef', 'c-cc', s.handles.cc, s.ratings.cc, 'https://www.codechef.com/users/' + encodeURIComponent(s.handles.cc || ''),
      s.ratings.cc && s.ratings.cc.stars ? ' · ' + s.ratings.cc.stars + '★' : '');
    var lcTile = tile('lc', 'LeetCode', 'c-lc', s.handles.lc, s.ratings.lc, 'https://leetcode.com/u/' + encodeURIComponent(s.handles.lc || '') + '/',
      s.ratings.lc && s.ratings.lc.contests ? ' · ' + s.ratings.lc.contests + ' contests' : '');
    if (!cf && !ac && !cc && !lcTile) return '';
    return '<section class="card rcard"><div class="label">Ratings</div><div class="rrow">' + cf + ac + cc + lcTile + '</div></section>';
  }

  // Motion: keeps looping animations in step across redraws, counts numbers up, fades cards in once per page.
  function fx() {
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    S.counted = S.counted || {};
    S.entered = S.entered || {};
    var now = Date.now();
    var loops = document.querySelectorAll('#app .fx');
    for (var i = 0; i < loops.length; i++) {
      var d = parseFloat(getComputedStyle(loops[i]).animationDuration) * 1000;
      if (d > 0) loops[i].style.animationDelay = '-' + ((now + (+loops[i].getAttribute('data-off') || 0)) % d) + 'ms';
    }
    var nums = document.querySelectorAll('#app [data-count]');
    S.cstart = S.cstart || {};
    for (var j = 0; j < nums.length; j++) {
      (function (el) {
        var key = el.getAttribute('data-key');
        var target = +el.getAttribute('data-count');
        if (S.counted[key] !== target) { S.counted[key] = target; S.cstart[key] = reduce ? 0 : performance.now(); }
        var t0 = S.cstart[key] || 0;
        if (reduce || performance.now() - t0 >= 1300) { el.textContent = target; return; }
        (function step(t) {
          if (!document.body.contains(el)) return; // a redraw replaced it; the new element resumes from the same start time
          var p = Math.max(0, Math.min(1, (t - t0) / 1300));
          el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
          if (p < 1) requestAnimationFrame(step);
        })(performance.now());
      })(nums[j]);
    }
    var pg = currentPage();
    if (!S.entered[pg] && !reduce) {
      S.entered[pg] = 1;
      var cards = document.querySelectorAll('#app .card');
      for (var c = 0; c < cards.length; c++) {
        cards[c].classList.add('enter');
        cards[c].style.animationDelay = c * 110 + 'ms';
      }
      var bars = document.querySelectorAll('#app .split > div, #app .rbar i');
      for (var k = 0; k < bars.length; k++) {
        bars[k].classList.add('grow');
        bars[k].style.animationDelay = 250 + k * 120 + 'ms';
      }
    }
  }

  function pageDashboard() {
    return '<div class="dashboard-head"><div><div class="eyebrow">01 — Dashboard</div><h1 class="dashboard-title">Your progress</h1></div>' + statusBar() + '</div>' + banners() + ratingsCard() + '<div class="dash2">' + totalCard() + difficultyCard() + '</div><div class="grid2 dash-pair">' + sheetSummary() + upcomingCard() + '</div>';
  }

  const {groups, names} = window.topicData;

  const stars = new Set(JSON.parse(localStorage.getItem('cp-stars') || '[]'));
  let topicFilter = 'All', expanded = false, candidates = [];
  const core = buckets => Object.values(buckets).flatMap(ids => ids.slice(0,10));
  const problemURL = id => 'https://codeforces.com/problemset/problem/' + id.replace(/^(\d+)/,'$1/');

  const symbols = {
    Arrays:'[ ]', Strings:'Aa', Sorting:'↑↓', Implementation:'>_',
    'Prefix Sum':'Σ', 'Difference Array':'Δ', 'Two Pointers':'→←',
    'Sliding Window':'▣', 'Binary Search':'½', Greedy:'◆', 'Constructive Algorithms':'⚒︎',
    'Number Theory':'ℕ', 'GCD & LCM':'∩', 'Modular Arithmetic':'%', Combinatorics:'n!', 'Bit Manipulation':'01',
    'Maps & Sets':'{ }', Stack:'≡', Queue:'⇥', Heap:'△', DSU:'∪', 'Segment Tree':'⊥', 'Fenwick Tree':'BIT',
    BFS:'◎', DFS:'↳', 'Shortest Paths':'⇢', 'Topological Sort':'≺', MST:'⋈',
    'Tree Traversal':'⑂', LCA:'⋀', 'Tree DP':'T[]', Recursion:'↻', Backtracking:'↶',
    'Dynamic Programming':'DP', 'Divide & Conquer':'÷', 'String Algorithms':'KMP'
  };
  const library = Object.assign({}, ...Object.values(groups));
  const slug = title => title.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  function topicsPage() {
    const [,path,oldIndex] = location.hash.slice(2).split('/');
    const titles = Object.keys(library);
    const topic = oldIndex === undefined ? titles.find(t => slug(t) === path)
      : Object.keys(Object.values(groups)[path] || {})[oldIndex];
    const accepted = new Set(S.s.acceptedCF || []);
    const solved = id => accepted.has('cf:'+id);
    const score = ids => ids.filter(solved).length;
    const categories = Object.keys(groups);
    const palette = {
      Fundamentals:'#dbfa76', Techniques:'#ffac92', Mathematics:'#ffda85',
      'Data Structures':'#9ed7ff', Graphs:'#96e6cd', Trees:'#c7bcff', Advanced:'#ffb4d8'
    };
    function topicTint(name,title) {
      const index = Object.keys(groups[name]).indexOf(title);
      const accent = ['white','#ffda85','#c7bcff','#96e6cd','#ffac92','#9ed7ff','#ffb4d8'][index];
      return 'color-mix(in srgb, '+(palette[name] || '#c7bcff')+' 72%, '+(accent || 'white')+')';
    }
    const category = categories.find(c => topic ? Object.hasOwn(groups[c],topic) : slug(c)===path);
    const crumb = '<nav class="crumb"><a href="#/topics">← Topics</a>' +
      (topic ? ' / <a href="#/topics/'+slug(category)+'">'+esc(category)+'</a>' : '')+'</nav>';
    const head = '<div class="dashboard-head"><div>'+ (category?crumb:'<div class="eyebrow">03 — Library</div>') +
      '<h1 class="dashboard-title">'+esc(topic||category||'Topics')+'</h1></div>'+statusBar()+'</div>'+banners();
    if (!category) {
      const marks = ['[ ]','⇄','Σ','{ }','◎','⑂','∞'];
      return head+'<div class="topic-grid">'+categories.map((name,i)=>{
        const members = Object.keys(groups[name]);
        const ids = [...new Set(Object.values(groups[name]).flatMap(core))];
        const n = score(ids);
        const links = members.map(t=>'<a style="--tint:'+topicTint(name,t)+'" href="#/topics/'+slug(t)+'">'+esc(t)+'</a>').join('');
        return '<section style="--tint:'+palette[name]+'" class="card subject category-card '+(n===ids.length?'complete':n?'started':'')+'">'+
          '<a class="topic-title" href="#/topics/'+slug(name)+'"><span class="topic-logo" aria-hidden="true">'+marks[i]+'</span><h2>'+esc(name)+'</h2><span aria-hidden="true">↗</span></a>'+
          '<div class="topic-links">'+links+'</div>'+
          '<div class="goalbar"><div style="width:'+100*n/ids.length+'%"></div></div>'+
          '<div class="panel-head mono"><span>'+n+' / '+ids.length+' core solved</span><span>'+members.length+' topics</span></div></section>';
      }).join('')+'</div>';
    }
    if (!topic) {
      return head+'<div class="topic-grid">'+Object.keys(groups[category]).map(title=>{
        const ids = core(library[title]);
        const n = score(ids);
        const count = Object.keys(library[title]).length;
        return '<a style="--tint:'+topicTint(category,title)+'" class="card subject '+(n===ids.length?'complete':n?'started':'')+'" href="#/topics/'+slug(title)+'">'+
          '<div class="topic-title"><span class="topic-logo" aria-hidden="true">'+esc(symbols[title]||'<>')+'</span><h2>'+esc(title)+'</h2><span aria-hidden="true">↗</span></div>'+
          '<div class="goalbar"><div style="width:'+100*n/ids.length+'%"></div></div>'+
          '<div class="panel-head mono"><span>'+n+' / '+ids.length+' core solved</span><span>'+count+(count===1?' rating':' ratings')+'</span></div></a>';
      }).join('')+'</div>';
    }
    const buckets = library[topic];
    const rating = Number(localStorage.getItem('rating:'+topic));
    const selected = buckets[rating]?rating:Number(Object.keys(buckets)[0]);
    const ids = buckets[selected], main = ids.slice(0,10), extra = ids.slice(10);
    const levels = Array.from({length:12},(_,i)=>{
      const r=800+100*i, list=(buckets[r]||[]).slice(0,10), n=score(list);
      return '<button class="level31" data-action="rating" data-key="'+r+'" data-topic="'+topic+'" aria-pressed="'+(r===selected)+'" '+(!list.length?'disabled':'')+'>'+r+
        '<small>'+(list.length?n+'/'+list.length:'—')+'</small><progress max="'+(list.length||1)+'" value="'+n+'"></progress></button>';
    }).join('');
    const filters = ['All','Unsolved','Solved','Bookmarked'].map(f=>'<button class="segb '+(topicFilter===f?'on':'')+'" data-action="topicFilter" data-key="'+f+'">'+f+'</button>').join('');
    const matches = id => topicFilter==='All'||(topicFilter==='Bookmarked'?stars.has(id):solved(id)===(topicFilter==='Solved'));
    const visible = main.filter(matches), more = extra.filter(matches);
    candidates = visible.concat(expanded?more:[]);
    function row(id){
      const marked = stars.has(id);
      return '<div class="trow"><a href="'+problemURL(id)+'" target="_blank" rel="noopener"><span class="mono">'+id+'</span><strong>'+esc(names[id])+'</strong><span class="plat '+(solved(id)?'custom':'')+'">'+(solved(id)?'✓ Solved':'Unsolved')+'</span>↗</a>'+
        '<button class="star" aria-label="Bookmark '+id+'" aria-pressed="'+marked+'" data-action="star" data-key="'+id+'">'+(marked?'★':'☆')+'</button></div>';
    }
    return head+'<section class="card sheet31" style="background:'+topicTint(category,topic)+'"><div class="panel-head"><h2>'+score(core(buckets))+' / '+core(buckets).length+' core solved</h2><span>Choose a rating</span></div><div class="levels31">'+levels+'</div></section>'+
      '<section class="card"><div class="panel-head"><h2>'+selected+' · '+score(main)+'/'+main.length+' core solved</h2><button class="btn small" data-action="randomTopic" '+(!candidates.length?'disabled':'')+'>Random problem ↗</button></div>'+
      '<div class="seg topic-filter">'+filters+'</div><div>'+(visible.map(row).join('')||'<p class="empty">No matching core problems.</p>')+'</div>'+
      (extra.length?'<div class="panel-head"><span>Additional · '+score(extra)+'/'+extra.length+' solved</span><button class="btn" data-action="more">'+(expanded?'Show less':'Show more ('+more.length+')')+'</button></div>'+
      (expanded?'<div>'+(more.map(row).join('')||'No matching additional problems.')+'</div>':''):'')+'</section>';
  }

  function nextContestCard() {
    var c = nextContest();
    var head = '<div class="label">Next contest</div>';
    if (!S.contests) return '<section class="card">' + head + '<p class="empty">Loading contests…</p></section>';
    if (!c) return '<section class="card">' + head + '<p class="empty">No upcoming contests could be loaded.</p>' + errorLines() + '</section>';
    var live = c.start <= Date.now();
    return (
      '<section class="card hot">' + head +
      '<div style="display:flex;flex-direction:column;gap:10px;align-items:flex-start"><span class="plat ' + c.platform + '">' + esc(PLAT[c.platform].toUpperCase()) + '</span>' +
      '<h2 style="font-size:clamp(24px,3.4vw,34px);font-weight:700;line-height:1.2">' + esc(c.name) + '</h2>' +
      '<div class="mono muted" style="font-size:13px">' + esc(fmtWhen(c.start)) + ' · ' + esc(fmtDur(c.start, c.end)) + '</div></div>' +
      '<div class="big-count" id="countdown" data-start="' + c.start + '" data-end="' + c.end + '">' + (live ? 'LIVE' : fmtClock(c.start - Date.now())) + '</div>' +
      '<div class="btnrow"><a class="btn amber" href="' + esc(c.url) + '" target="_blank" rel="noopener">Register / Open</a><a class="btn" href="' + esc(gcalUrl(c)) + '" target="_blank" rel="noopener">Add to Google Calendar</a><button class="btn" data-action="ics" data-idx="0">Download .ics</button></div>' +
      '<p class="empty">Google Calendar notifies you on your phone using its default notification time (change it in Google Calendar settings, or edit the event before saving). The .ics file also carries alerts 1 day, 1 hour and 10 minutes before the start for calendar apps that read them. Registration is done on the contest site.</p></section>'
    );
  }

  function registeredContestsForm() {
    if (!S.showContestForm) return '';
    return '<form class="contest-form" id="registeredContestForm"><div class="contest-form-head"><div><div class="label">New registration</div><p class="empty">Add the contest details to your personal list.</p></div><button type="button" class="btn small" data-action="close-contest-form" aria-label="Close form">Close</button></div><div class="contest-fields"><div class="field"><label for="contestName">Contest name *</label><input id="contestName" name="name" type="text" maxlength="120" placeholder="e.g. CodeSummit 3.0" required></div><div class="field"><label for="contestStart">Date and time *</label><input id="contestStart" name="start" type="datetime-local" min="' + localDateTimeValue(new Date()) + '" value="' + localDateTimeValue(new Date(Date.now() + 86400000)) + '" required></div><div class="field"><label for="contestDuration">Duration (minutes) *</label><input id="contestDuration" name="duration" type="number" min="1" max="10080" value="120" required></div><div class="field"><label for="contestUrl">Contest link</label><input id="contestUrl" name="url" type="url" placeholder="https://…"></div><div class="field contest-wide"><label for="contestNote">Notes (optional)</label><input id="contestNote" name="note" type="text" maxlength="160" placeholder="Platform, team, or other details"></div></div><div class="btnrow"><button class="btn primary" type="submit">Save registered contest</button><button class="btn" type="button" data-action="close-contest-form">Cancel</button></div></form>';
  }

  function contestsPanel() {
    var feed = (S.contests && S.contests.contests || []).map(function (c, i) {
      return { contest: c, feedIndex: i, registered: false };
    });
    var personal = S.registeredContests.filter(function (c) { return c.end > Date.now(); }).map(function (c) {
      return { contest: c, registered: true };
    });
    var rows = feed.concat(personal).filter(function (row) { return row.contest.end > Date.now(); }).sort(function (a, b) {
      return a.contest.start - b.contest.start;
    });
    var body = rows.length ? '<div class="list">' + rows.map(function (row) {
      var c = row.contest;
      var live = c.start <= Date.now();
      if (row.registered) {
        return '<div class="crow"><div class="cmain"><span class="plat custom">REGISTERED</span><div class="cname">' + esc(c.name) + '</div><div class="cwhen">' + esc(fmtWhen(c.start)) + ' · ' + esc(fmtDur(c.start, c.end)) + (c.note ? ' · ' + esc(c.note) : '') + ' · ' + (live ? 'live now' : esc(fmtRel(c.start - Date.now()))) + '</div></div><div class="cacts">' + (c.url ? '<a class="btn small" href="' + esc(c.url) + '" target="_blank" rel="noopener">Open</a>' : '') + '<button class="btn small" data-action="remove-registered-contest" data-id="' + esc(c.id) + '">Remove</button></div></div>';
      }
      return '<div class="crow"><div class="cmain"><span class="plat ' + c.platform + '">' + esc((PLAT[c.platform] || c.platform).toUpperCase()) + '</span><div class="cname">' + esc(c.name) + '</div><div class="cwhen">' + esc(fmtWhen(c.start)) + ' · ' + esc(fmtDur(c.start, c.end)) + ' · ' + (live ? 'live now' : esc(fmtRel(c.start - Date.now()))) + '</div></div><div class="cacts"><a class="btn small" href="' + esc(gcalUrl(c)) + '" target="_blank" rel="noopener">Google Calendar</a><button class="btn small" data-action="ics" data-idx="' + row.feedIndex + '">.ics</button><a class="btn small" href="' + esc(c.url) + '" target="_blank" rel="noopener">Open</a></div></div>';
    }).join('') + '</div>' : '<p class="empty">No upcoming contests found. Add a registration with the button above.</p>';
    if (S.contests && S.contests.errors) body += errorLines();
    return '<section class="card"><div class="panel-head"><div class="label">All upcoming · Codeforces, AtCoder, CodeChef, LeetCode</div><button class="btn small" data-action="refresh-contests">Refresh</button></div>' + body + '</section>';
  }

  var band31 = 800, filter31 = 'All';
  function sheetPage() {
    var done = new Set(S.s.acceptedCF || []);
    var rows = window.cp31;
    function solved(p) { return done.has('cf:' + p[2] + p[3]); }
    function count(list) { return list.filter(solved).length; }
    var total = count(rows);
    var bands = Array.from(new Set(rows.map(p => p[0]))).map(function (r) {
      var n = count(rows.filter(p => p[0] === r));
      return '<button class="level31" data-action="band31" data-key="'+r+'" aria-pressed="'+(r===band31)+'">'+r+' <small>'+n+'/31</small><progress value="'+n+'" max="31"></progress></button>';
    }).join('');
    var group = rows.filter(p => p[0] === band31);
    var filters = ['All','Unsolved','Solved'].map(f => '<button class="segb '+(filter31===f?'on':'')+'" data-action="filter31" data-key="'+f+'" aria-pressed="'+(filter31===f)+'">'+f+'</button>').join('');
    var list = group.filter(p => filter31==='All' || solved(p)===(filter31==='Solved')).map(function(p){
      return '<a class="problem31" href="https://codeforces.com/problemset/problem/'+p[2]+'/'+p[3]+'" target="_blank" rel="noopener"><span class="mono">'+pad(p[1])+'</span><strong>'+esc(p[4])+'</strong><span class="mono">'+p[2]+p[3]+'</span><span class="plat '+(solved(p)?'custom':'')+'">'+(solved(p)?'✓ Solved':'Unsolved')+'</span>↗</a>';
    }).join('');
    return '<div class="dashboard-head">'+pgHead('02 — Problem sheet','CP-31','Sheet','Sync Codeforces to update your solved problems.')+statusBar()+'</div>'+banners()+
      '<section class="card sheet31"><div class="panel-head"><h2>'+total+' / '+rows.length+' solved</h2><a class="arrow" href="https://www.tle-eliminators.com/cp-sheet" target="_blank" rel="noopener">TLE Eliminators ↗</a></div><div class="levels31">'+bands+'</div></section>'+
      '<section class="card"><div class="panel-head"><h2>'+band31+' · '+count(group)+'/31 solved</h2><div class="seg">'+filters+'</div></div><div>'+(list||'<p class="empty">'+(filter31==='Solved'?'No synced solves at this rating yet.':'All 31 problems solved!')+'</p>')+'</div></section>';
  }

  function pageContests() {
    return '<div class="contest-page-head">' + pgHead('04 — CONTESTS', 'Upcoming', 'Contests', 'Codeforces, AtCoder, CodeChef and LeetCode in your local time.') + '<button class="btn primary contest-add" data-action="add-registered-contest">＋ Add contest</button></div>' + registeredContestsForm() + nextContestCard() + contestsPanel();
  }

  // ======================= the whole page =======================
  function navHtml(page) {
    return PAGES.map(function (p) {
      var on = p === page;
      return (
        '<a href="#/' + p + '" class="navitem' + (on ? ' on' : '') + '"' + (on ? ' aria-current="page"' : '') + '>' + PAGE_TITLE[p] + '</a>'
      );
    }).join('');
  }

  function render() {
    var page = currentPage();
    document.getElementById('nav').innerHTML = navHtml(page);
    document.title = 'CP Mode · ' + PAGE_TITLE[page];
    var app = document.getElementById('app');
    if (!S.s) {
      app.innerHTML = banners() || '<p class="muted">Loading…</p>';
      return;
    }
    var html = page === "cp31" ? sheetPage() : page === 'topics' ? topicsPage() : page === 'contests' ? pageContests() : pageDashboard();
    app.innerHTML = html;
    tick();
    fx();
  }

  // ---------- once-per-second updates (no full redraw) ----------
  function tick() {
    var now = Date.now();
    var cd = document.getElementById('countdown');
    if (cd) {
      var st = +cd.getAttribute('data-start');
      var en = +cd.getAttribute('data-end');
      if (cd.closest(".dash-event") && (now>=en || (now>=st && !cd.dataset.live))) {
        const upcoming=(S.contests?.contests || []).concat(S.registeredContests).some(c=>c.start>now && c.end>now);
        if (now>=en || upcoming) return render();
        cd.dataset.live='1';
      }
      cd.textContent = now >= en ? 'ENDED' : now >= st ? 'LIVE' : fmtClock(st - now);
    }
    var synced = document.getElementById('synced');
    if (synced && +synced.getAttribute('data-at')) synced.textContent = 'Synced ' + fmtAgo(+synced.getAttribute('data-at'));
    var lc = document.getElementById('lastcheck');
    if (lc) lc.textContent = fmtAgo(+lc.getAttribute('data-at'));
    var rels = document.querySelectorAll('[data-rel-start]');
    for (var i = 0; i < rels.length; i++) {
      var a = +rels[i].getAttribute('data-rel-start');
      var b = +rels[i].getAttribute('data-rel-end');
      rels[i].textContent = now >= b ? 'ended' : now >= a ? 'live now' : fmtRel(a - now);
    }
  }

  // ---------- loading data ----------
  function loadState() {
    return api('/api/state')
      .then(function (j) {
        S.s = j;
        S.loadError = null;
        render();
      })
      .catch(function (e) {
        S.loadError = 'Could not load your data: ' + e.message;
        render();
      });
  }
  function loadContests(force) {
    return api('/api/contests' + (force ? '?force=1' : ''))
      .then(function (j) {
        S.contests = j;
        render();
      })
      .catch(function (e) {
        S.contests = { contests: [], errors: { cf: e.message, ac: null, cc: null, lc: null } };
        render();
      });
  }
  function doSync() {
    if (S.syncing) return Promise.resolve();
    S.syncing = true;
    S.fatal = null;
    render();
    return api('/api/sync', 'POST')
      .catch(function (e) {
        S.fatal = 'Sync failed: ' + e.message;
      })
      .then(function () {
        S.syncing = false;
        return loadState();
      });
  }

  document.addEventListener('submit', function (ev) {
    if (ev.target.id !== 'registeredContestForm') return;
    ev.preventDefault();
    var form = ev.target;
    var start = new Date(form.elements.start.value).getTime();
    var duration = Number(form.elements.duration.value);
    if (!Number.isFinite(start) || !Number.isFinite(duration) || duration < 1) return;
    if (start <= Date.now()) { form.elements.start.setCustomValidity('Choose a future date and time so this appears in the upcoming list.'); form.elements.start.reportValidity(); return; }
    form.elements.start.setCustomValidity('');
    var url = form.elements.url.value.trim();
    if (url && !/^https?:\/\//i.test(url)) { form.elements.url.setCustomValidity('Enter a link starting with http:// or https://'); form.elements.url.reportValidity(); return; }
    S.registeredContests.push({ id: String(Date.now()), name: form.elements.name.value.trim(), start: start, end: start + duration * 60000, url: url, note: form.elements.note.value.trim() });
    saveRegisteredContests();
    S.showContestForm = false;
    render();
  });

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var act = el.getAttribute('data-action');
    var key = el.getAttribute('data-key');

    if (act === 'band31') { band31 = Number(key); filter31 = 'All'; return void render(); }
    if (act === 'filter31') { filter31 = key; return void render(); }
    if (act === 'sync') return void doSync();
    if (act === 'refresh-contests') return void loadContests(true);
    if (act === 'add-registered-contest') { S.showContestForm = true; return void render(); }
    if (act === 'close-contest-form') { S.showContestForm = false; return void render(); }
    if (act === 'remove-registered-contest') { var id = el.getAttribute('data-id'); S.registeredContests = S.registeredContests.filter(function (c) { return c.id !== id; }); saveRegisteredContests(); return void render(); }
    if (act === 'ics') {
      var c = S.contests && S.contests.contests[+el.getAttribute('data-idx')];
      if (c) downloadIcs(c);
      return;
    }
    if (act === 'rating') {
      localStorage.setItem('rating:'+el.dataset.topic,key);
      expanded=false;
      topicFilter='All';
    } else if (act === 'topicFilter') {
      topicFilter=key;
    } else if (act === 'more') {
      expanded=!expanded;
    } else if (act === 'star') {
      if (stars.has(key)) stars.delete(key); else stars.add(key);
      localStorage.setItem('cp-stars',JSON.stringify([...stars]));
    } else if (act === 'randomTopic' && candidates.length) {
      const id=candidates[Math.floor(Math.random()*candidates.length)];
      window.open(problemURL(id),'_blank','noopener');
      return;
    } else return;
    render();
  });

  window.addEventListener('hashchange', function () {
    expanded=false; topicFilter='All';
    render();
    window.scrollTo(0, 0);
  });

  // ---------- start ----------
  render();
  loadState().then(function () {
    loadContests();
    if (S.s && (!S.s.lastSync || Date.now() - S.s.lastSync > 3 * 3600000)) doSync();
  });
  setInterval(tick, 1000);
  setInterval(function () {
    loadContests();
  }, 15 * 60000);
})();
