'use strict';
/* Fútbol Live — datos en directo de la API pública de ESPN */

/* ---------- equipo favorito (por defecto Real Madrid) ---------- */
const DEFAULT_FAV = { id: '86', name: 'Real Madrid', full: 'Real Madrid C.F.', league: 'esp.1' };
let FAV = DEFAULT_FAV;
try { FAV = JSON.parse(localStorage.getItem('fav')) || DEFAULT_FAV; } catch (e) { }
const favLogo = () => FAV.logo || `https://a.espncdn.com/i/teamlogos/soccer/500/${FAV.id}.png`;
const CUPS = {
  'esp.1': ['esp.copa_del_rey', 'esp.super_cup'], 'esp.2': ['esp.copa_del_rey'],
  'eng.1': ['eng.fa', 'eng.league_cup'], 'fra.1': ['fra.coupe_de_france'],
  'ger.1': ['ger.dfb_pokal'], 'ita.1': ['ita.coppa_italia', 'ita.super_cup'],
};
const compsFor = lg => [lg, 'uefa.champions', 'uefa.europa', 'uefa.europa.conf', ...(CUPS[lg] || [])];
const favComps = () => compsFor(FAV.league);
const DOMESTIC = ['esp.1', 'esp.2', 'eng.1', 'fra.1', 'ger.1', 'ita.1'];
const BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
const BASE_ST = 'https://site.api.espn.com/apis/v2/sports/soccer/';

const COMPS = [
  { id: 'esp.1', name: 'LaLiga', flag: '🇪🇸' },
  { id: 'esp.2', name: 'Segunda División', flag: '🇪🇸' },
  { id: 'uefa.champions', name: 'Champions League', flag: '⭐' },
  { id: 'uefa.europa', name: 'Europa League', flag: '🏆' },
  { id: 'eng.1', name: 'Premier League', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
  { id: 'fra.1', name: 'Ligue 1', flag: '🇫🇷' },
  { id: 'ger.1', name: 'Bundesliga', flag: '🇩🇪' },
  { id: 'ita.1', name: 'Serie A', flag: '🇮🇹' },
];
const COMP_NAMES = {
  'esp.copa_del_rey': 'Copa del Rey', 'esp.super_cup': 'Supercopa de España', 'fifa.cwc': 'Mundial de Clubes',
  'uefa.europa.conf': 'Conference League', 'eng.fa': 'FA Cup', 'eng.league_cup': 'Carabao Cup', 'fra.coupe_de_france': 'Copa de Francia',
  'ger.dfb_pokal': 'DFB Pokal', 'ita.coppa_italia': 'Coppa Italia', 'ita.super_cup': 'Supercoppa Italiana',
};
COMPS.forEach(c => COMP_NAMES[c.id] = c.name);

/* ---------- logos oficiales de las competiciones ---------- */
let LOGOS = {};
try { LOGOS = JSON.parse(localStorage.getItem('logos') || '{}'); } catch (e) { }
function pickLogo(league) {
  const ls = (league && league.logos) || [];
  const dark = ls.find(l => (l.rel || []).includes('dark'));
  return (dark || ls[0] || {}).href || '';
}
function saveLogo(id, d) {
  const url = d && d.leagues && pickLogo(d.leagues[0]);
  if (url && LOGOS[id] !== url) { LOGOS[id] = url; try { localStorage.setItem('logos', JSON.stringify(LOGOS)); } catch (e) { } return true; }
  return false;
}
const compIcon = c => LOGOS[c.id] ? `<img class="lg" src="${esc(LOGOS[c.id])}" alt="" onerror="this.replaceWith(document.createTextNode('${c.flag}'))">` : c.flag;
async function loadLogos() {
  const res = await Promise.all(COMPS.map(c => safe(getJSON(`${BASE}${c.id}/scoreboard`, 15000)).then(d => saveLogo(c.id, d))));
  if (res.some(Boolean) && state.tab === 'ligas') render(false, true);
}

const state = {
  tab: 'madrid',   // al abrir la app de cero, siempre en Mi equipo
  comp: localStorage.getItem('comp') || 'esp.1',
  mode: 'res',          // res | tab
  weekOffset: 0,
  round: {},
  curRound: null,
  timer: null,
  countdown: null,
  renderId: 0,
};

/* ---------- HTTP (puente nativo en Android, fetch en navegador) ---------- */
const pending = {};
let reqSeq = 0;
window.__httpCb = function (id, status, body) {
  const p = pending[id]; if (!p) return;
  delete pending[id];
  if (status >= 200 && status < 300) {
    try { p.resolve(JSON.parse(body)); } catch (e) { p.reject(e); }
  } else p.reject(new Error('HTTP ' + status));
};
const cache = {};
let inFlight = 0; const waitQ = [];
function getJSON(url, maxAge = 20000) {
  const c = cache[url];
  if (c && Date.now() - c.t < maxAge) return Promise.resolve(c.d);
  let pr;
  const fresh = maxAge <= 15000 && /espn\.com/.test(url);
  const real = fresh ? url + (url.includes('?') ? '&' : '?') + '_=' + Math.floor(Date.now() / 5000) : url;
  if (window.NativeHttp) {
    pr = new Promise((resolve, reject) => {
      const go = () => {
        const id = ++reqSeq;
        inFlight++;
        const done = () => { inFlight--; const nx = waitQ.shift(); if (nx) nx(); };
        pending[id] = { resolve: v => { done(); resolve(v); }, reject: e => { done(); reject(e); } };
        window.NativeHttp.get(real, id);
        setTimeout(() => { const p = pending[id]; if (p) { delete pending[id]; p.reject(new Error('timeout')); } }, 20000);
      };
      if (inFlight < 6) go(); else waitQ.push(go);
    });
  } else {
    pr = fetch(real).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  return pr.then(d => { cache[url] = { t: Date.now(), d, perm: maxAge > 60000 }; return d; });
}
const safe = p => p.catch(() => null);

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
const hhmm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const dayLabel = d => d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = d => d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
function logoOf(team) {
  if (!team) return '';
  if (team.logo) return team.logo;
  if (team.logos && team.logos.length) return team.logos[0].href;
  return team.id ? 'https://a.espncdn.com/i/teamlogos/soccer/500/' + team.id + '.png' : '';
}
/* escudos: ESPN y, si no tiene (equipos de categorías inferiores), Wikipedia */
const crestMem = {};
function teamImg(t) {
  const name = t ? (t.displayName || t.shortDisplayName || t.name || '') : '';
  const src = logoOf(t) || 'data:,';
  return `<img src="${esc(src)}" data-tn="${esc(name)}" alt="" loading="lazy" onerror="crestFallback(this)">`;
}
function crestLookup(name) {
  if (crestMem[name]) return crestMem[name];
  let saved = null; try { saved = localStorage.getItem('crest:' + name); } catch (e) { }
  if (saved) return crestMem[name] = Promise.resolve(saved === '-' ? '' : saved);
  const wiki = (lang, q) => getJSON(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=3&prop=pageimages&piprop=thumbnail&pithumbsize=120&pilicense=any&origin=*`, Infinity)
    .then(d => {
      const pages = Object.values((d && d.query && d.query.pages) || {}).sort((x, y) => (x.index || 0) - (y.index || 0));
      const p = pages.find(x => x.thumbnail && /\.(svg|png|gif)/i.test(x.thumbnail.source));
      return p ? p.thumbnail.source : '';
    }).catch(() => null);
  return crestMem[name] = wiki('es', name + ' club de fútbol')
    .then(src => src || wiki('en', name + ' football club').then(s2 => s2 || (src === null && s2 === null ? null : s2)))
    .then(src => { if (src !== null) { try { localStorage.setItem('crest:' + name, src || '-'); } catch (e) { } } else delete crestMem[name]; return src || ''; });
}
window.crestFallback = function (el) {
  el.onerror = null;
  const name = el.dataset.tn;
  if (!name || el.dataset.fb) { el.style.visibility = 'hidden'; return; }
  el.dataset.fb = '1'; el.style.visibility = 'hidden';
  crestLookup(name).then(src => {
    if (!src) return;
    el.onerror = () => { el.style.visibility = 'hidden'; };
    el.onload = () => { el.style.visibility = 'visible'; };
    el.src = src;
  });
};
const img = (src, alt = '') => src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" onerror="this.style.visibility='hidden'">` : '<img alt="">';
function scoreOf(c) {
  if (!c || c.score == null) return '';
  if (typeof c.score === 'object') return c.score.displayValue != null ? c.score.displayValue : (c.score.value != null ? c.score.value : '');
  return c.score;
}
function teamName(t) { return t ? (t.shortDisplayName || t.displayName || t.name || '') : ''; }

const STATUS_ES = {
  'FT': 'Final', 'HT': 'Descanso', 'AET': 'Prórroga', 'FT-Pens': 'Penaltis', 'Postponed': 'Aplazado',
  'Canceled': 'Cancelado', 'Abandoned': 'Suspendido', 'Delayed': 'Retrasado', 'Suspended': 'Suspendido',
};
function maxGoals(score, details, team) {
  if (score === '' || score == null || !details || !team) return score;
  const g = details.filter(x => x.scoringPlay && !x.ownGoal && !x.shootout && x.team && String(x.team.id) === String(team.id)).length;
  return g > +score ? String(g) : score;
}
function normalize(ev, leagueId) {
  const comp = (ev.competitions && ev.competitions[0]) || {};
  const cs = comp.competitors || [];
  const home = cs.find(c => c.homeAway === 'home') || cs[0] || {};
  const away = cs.find(c => c.homeAway === 'away') || cs[1] || {};
  const st = (comp.status || ev.status || {});
  const type = st.type || {};
  const date = new Date(ev.date || comp.date);
  let label;
  if (type.state === 'in') label = type.name === 'STATUS_HALFTIME' ? 'Descanso' : (st.displayClock || type.shortDetail || 'Directo');
  else if (type.state === 'post') label = STATUS_ES[type.shortDetail] || (type.completed ? 'Final' : (type.shortDetail || ''));
  else if (/POSTPONED|CANCELED/.test(type.name || '')) label = 'Aplazado';
  else label = hhmm(date);
  const leagueSlug = leagueId || (ev.league && ev.league.slug) || '';
  return {
    id: ev.id, league: leagueSlug, date, state: type.state || 'pre', label,
    completed: !!type.completed, venue: comp.venue && comp.venue.fullName,
    note: (comp.notes && comp.notes[0] && comp.notes[0].headline) || '',
    home: { team: home.team || {}, score: maxGoals(scoreOf(home), comp.details, home.team), winner: home.winner, pen: home.shootoutScore },
    away: { team: away.team || {}, score: maxGoals(scoreOf(away), comp.details, away.team), winner: away.winner, pen: away.shootoutScore },
    compName: (ev.season && ev.season.slug) || '',
  };
}
const isRM = m => String(m.home.team.id) === String(FAV.id) || String(m.away.team.id) === String(FAV.id);

/* ---------- canales de TV en España (rama tv-data, actualizada cada hora) ---------- */
let TV = null;
function loadTV() {
  return getJSON('https://raw.githubusercontent.com/Vleick/futbol-live/tv-data/tv.json', 30 * 60000)
    .then(d => {
      let list = (d && d.matches) || [];
      // si la descarga viene vacía (la web de origen falló), se usa la última buena guardada
      if (list.length) { try { localStorage.setItem('tvCache', JSON.stringify(list)); } catch (e) { } }
      else { try { list = JSON.parse(localStorage.getItem('tvCache') || '[]'); } catch (e) { } }
      TV = list.map(x => Object.assign(x, { ts: Date.parse(x.t), th: toks(x.h), ta: toks(x.a) }));
      return TV;
    })
    .catch(() => {
      if (!TV) { try { TV = JSON.parse(localStorage.getItem('tvCache') || '[]').map(x => Object.assign(x, { ts: Date.parse(x.t), th: toks(x.h), ta: toks(x.a) })); } catch (e) { } }
      return TV;
    });
}
function tvFor(m) {
  if (!TV || !m || !m.home || m.state === 'post') return null;
  const t = +m.date;
  const H = toks(m.home.team.displayName || m.home.team.shortDisplayName), H2 = toks(m.home.team.shortDisplayName);
  const A = toks(m.away.team.displayName || m.away.team.shortDisplayName), A2 = toks(m.away.team.shortDisplayName);
  let best = null, bs = 0;
  TV.forEach(x => {
    if (Math.abs(x.ts - t) > 30 * 3600e3) return;
    const sh = Math.max(sim(H, x.th), sim(H2, x.th)), sa = Math.max(sim(A, x.ta), sim(A2, x.ta));
    if (!sh || !sa) return;
    const sc = sh + sa - Math.abs(x.ts - t) / 864e5;
    if (sc > bs) { bs = sc; best = x; }
  });
  return best && best.ch && best.ch.length ? best.ch : null;
}
const chName = n => n.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
const chDial = n => { const x = /\((M\d+)?\s*(O\d+)?\)/.exec(n); return x && (x[1] || x[2]) ? [x[1] && 'Movistar ' + x[1].slice(1), x[2] && 'Orange ' + x[2].slice(1)].filter(Boolean).join(' · ') : ''; };
function tvChips(chs, max) {
  if (!chs) return '';
  const order = { movistar: 0, dazn: 1, rtve: 2, orange: 3, gol: 4, disney: 5, otro: 6 };
  const list = chs.slice().sort((a, b) => order[a.p] - order[b.p]).slice(0, max || 2);
  return `<div class="tv">📺 ${list.map(c => `<span class="tv-${esc(c.p)}">${esc(chName(c.n))}</span>`).join('')}${chs.length > list.length ? `<small>+${chs.length - list.length}</small>` : ''}</div>`;
}

function matchRow(m) {
  const live = m.state === 'in';
  const pre = m.state === 'pre';
  const hw = m.state === 'post' && (m.home.winner || (+m.home.score > +m.away.score));
  const aw = m.state === 'post' && (m.away.winner || (+m.away.score > +m.home.score));
  const cls = (w, l) => w ? 'winner' : (l ? 'loser' : '');
  const pen = (m.home.pen != null && m.away.pen != null) ? `<small>(${esc(m.home.pen)})</small>` : '';
  const pen2 = (m.home.pen != null && m.away.pen != null) ? `<small>(${esc(m.away.pen)})</small>` : '';
  return `<div class="match ${isRM(m) ? 'rm' : ''}" data-ev="${esc(m.id)}" data-lg="${esc(m.league)}">
    <div class="m-status ${live ? 'live' : ''}">${live ? '<span class="live-dot"></span>' : ''}${esc(m.label)}</div>
    <div class="m-teams">
      <div class="m-team ${cls(hw, aw)}">${teamImg(m.home.team)}<span>${esc(teamName(m.home.team))}</span></div>
      <div class="m-team ${cls(aw, hw)}">${teamImg(m.away.team)}<span>${esc(teamName(m.away.team))}</span></div>
      ${tvChips(tvFor(m))}
    </div>
    <div class="m-scores ${live ? 'live' : ''}">
      <div>${pre ? '' : esc(m.home.score)} ${pen}</div><div>${pre ? '' : esc(m.away.score)} ${pen2}</div>
    </div>
  </div>`;
}
const skeleton = n => `<div class="card">${'<div class="skel"></div>'.repeat(n)}</div>`;
const errorBox = msg => `<div class="card error">${esc(msg || 'No se pudieron cargar los datos.')}<br><button onclick="render(true)">Reintentar</button></div>`;

const APP_VER = (() => { try { return window.NativeHttp && window.NativeHttp.version ? window.NativeHttp.version() : ''; } catch (e) { return ''; } })();
function setUpdated() { $('#updated').textContent = (APP_VER ? 'v' + APP_VER + ' · ' : '') + 'Act. ' + hhmm(new Date()); }

/* ---------- auto refresco ---------- */
function schedule(hasLive) {
  clearTimeout(state.timer);
  state.timer = setTimeout(() => { if (!document.hidden && $('#sheet').classList.contains('hidden')) render(true, true); else schedule(hasLive); },
    hasLive ? 15000 : 120000);
}

/* ---------- pestaña Mi equipo ---------- */
async function fetchRMSchedule() {
  const reqs = [];
  favComps().forEach(lg => {
    reqs.push(safe(getJSON(`${BASE}${lg}/teams/${FAV.id}/schedule`, 60000)).then(d => ({ lg, d })));
    reqs.push(safe(getJSON(`${BASE}${lg}/teams/${FAV.id}/schedule?fixture=true`, 60000)).then(d => ({ lg, d })));
  });
  const res = await Promise.all(reqs);
  const byId = {};
  res.forEach(({ lg, d }) => {
    if (!d || !d.events) return;
    d.events.forEach(ev => {
      const m = normalize(ev, lg);
      const old = byId[m.id];
      if (!old) byId[m.id] = m;
      else if (old.state === 'pre' && m.state !== 'pre') byId[m.id] = Object.assign(m, { league: old.league });
    });
  });
  return Object.values(byId).sort((a, b) => a.date - b.date);
}
function rmResult(m) {
  const rmHome = String(m.home.team.id) === String(FAV.id);
  const a = +(rmHome ? m.home.score : m.away.score), b = +(rmHome ? m.away.score : m.home.score);
  if (a > b) return 'W'; if (a < b) return 'L';
  if (m.home.pen != null && m.away.pen != null) {
    const pa = +(rmHome ? m.home.pen : m.away.pen), pb = +(rmHome ? m.away.pen : m.home.pen);
    return pa > pb ? 'W' : 'L';
  }
  return 'D';
}

async function renderMadrid(id, silent) {
  const v = $('#view');
  if (!silent) v.innerHTML = skeleton(3);
  const [sched, st, sbToday, fmRM] = await Promise.all([
    fetchRMSchedule(),
    safe(getJSON(`${BASE_ST}${FAV.league}/standings`, 60000)),
    Promise.all(favComps().map(lg => safe(getJSON(`${BASE}${lg}/scoreboard`, 15000)).then(d => ({ lg, d })))),
    formMap(FAV.league).catch(() => ({})),
  ]);
  if (id !== state.renderId) return;

  // partido en directo desde el scoreboard (más actual)
  let liveMatch = null;
  sbToday.forEach(({ lg, d }) => saveLogo(lg, d));
  sbToday.forEach(({ lg, d }) => (d && d.events || []).forEach(ev => {
    const m = normalize(ev, lg); if (isRM(m) && m.state === 'in') liveMatch = m;
  }));
  const played = sched.filter(m => m.state === 'post' && m.completed).sort((a, b) => b.date - a.date);
  const upcoming = sched.filter(m => m.state === 'pre' && m.date > Date.now() - 3 * 3600e3);
  if (!liveMatch) liveMatch = sched.find(m => m.state === 'in') || null;
  const next = liveMatch || upcoming[0];

  // competiciones en las que juega este año (pastillas de la tarjeta)
  const compsIn = favComps().filter(c => c === FAV.league || sched.some(m => m.league === c));
  const hc = state.heroComp && compsIn.includes(state.heroComp) ? state.heroComp : FAV.league;
  const tableOf = d => {
    const kids = d && (d.children || []).filter(k => k.standings && k.standings.entries && k.standings.entries.length);
    return kids && kids.length === 1 ? kids[0].standings.entries : [];
  };
  const formBy = {};
  const quick = (comp, en) => Promise.race([liveTable(comp, en).then(r => { formBy[comp] = r.form; return r.entries; }).catch(() => en), new Promise(r => setTimeout(() => r(en), 5000))]);
  const leagueEntries = await quick(FAV.league, tableOf(st));
  let entries = hc === FAV.league ? leagueEntries : (/^uefa\./.test(hc) ? await quick(hc, tableOf(await safe(getJSON(`${BASE_ST}${hc}/standings`, 60000)))) : []);
  if (id !== state.renderId) return;
  let entry = entries.find(e => String(e.team.id) === String(FAV.id)) || null;
  if (!entry) entries = [];
  const S = entry ? statMap(entry) : {};
  const playedC = played.filter(m => m.league === hc), upC = upcoming.filter(m => m.league === hc);
  const form = playedC.slice(0, 5).reverse().map(rmResult);
  const pos = S.rank || (entry ? entries.indexOf(entry) + 1 : '–');
  const opp = m => teamName(String(m.home.team.id) === String(FAV.id) ? m.away.team : m.home.team);
  const res = playedC.map(rmResult);
  const C = { J: playedC.length, W: res.filter(r => r === 'W').length, D: res.filter(r => r === 'D').length, L: res.filter(r => r === 'L').length,
    GF: playedC.reduce((t, m) => t + (+(String(m.home.team.id) === String(FAV.id) ? m.home.score : m.away.score) || 0), 0),
    GA: playedC.reduce((t, m) => t + (+(String(m.home.team.id) === String(FAV.id) ? m.away.score : m.home.score) || 0), 0) };
  const out = !entry && !upC.length && playedC.length && res[0] === 'L';
  const cname = COMP_NAMES[hc] || '';
  let sub;
  if (entry) sub = `${pos}º en ${esc(cname)} · ${esc(S.points)} puntos`;
  else if (upC.length) sub = `${esc(cname)} · próximo: ${esc(shortDate(upC[0].date))} vs ${esc(opp(upC[0]))}`;
  else if (out) sub = `${esc(cname)} · eliminado ante ${esc(opp(playedC[0]))}`;
  else sub = esc(cname);
  const shortC = { 'esp.1': 'LaLiga', 'esp.2': 'Segunda', 'uefa.champions': 'Champions', 'uefa.europa': 'Europa League', 'uefa.europa.conf': 'Conference',
    'esp.copa_del_rey': 'Copa', 'esp.super_cup': 'Supercopa', 'eng.1': 'Premier', 'fra.1': 'Ligue 1', 'ger.1': 'Bundesliga', 'ita.1': 'Serie A' };
  const tiles = entry ? [[`${pos}º`, 'Puesto', 'pos'], [S.gamesPlayed ?? '–', 'Jugados'], [S.wins ?? '–', 'Ganados', 'w'], [S.ties ?? '–', 'Empates'], [S.losses ?? '–', 'Perdidos', 'l']]
    : [[C.J, 'Jugados'], [C.W, 'Ganados', 'w'], [C.D, 'Empates'], [C.L, 'Perdidos', 'l'], [out ? 'Fuera' : (C.J || upC.length ? 'Vivo' : '–'), 'Estado', out ? 'l' : 'pos']];

  let h = `<section class="rm-hero">
    <div class="rm-top">${img(favLogo(), FAV.name)}
      <div style="flex:1;min-width:0"><div class="rm-name">${esc((FAV.full || FAV.name).toUpperCase())}</div>
      <div class="rm-sub">${sub}</div></div>
      <button class="fav-btn" onclick="openFavPicker()" aria-label="Cambiar equipo"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg></button>
    </div>
    ${compsIn.length > 1 ? `<div class="hero-comps">${compsIn.map(c => `<button class="hc ${c === hc ? 'active' : ''}" data-hc="${esc(c)}">${LOGOS[c] ? `<img class="lg" src="${esc(LOGOS[c])}" alt="" onerror="this.remove()">` : ''}${esc(shortC[c] || COMP_NAMES[c] || c)}</button>`).join('')}</div>` : ''}
    <div class="rm-stats">${tiles.map(([v, l, k]) => `<div class="rm-stat ${k === 'pos' ? 'pos' : ''}"><b${k === 'w' ? ' style="color:var(--win)"' : k === 'l' ? ' style="color:var(--loss)"' : ''}>${esc(v)}</b><span>${l}</span></div>`).join('')}</div>
    ${form.length ? `<div class="form">Racha: ${form.map(r => `<i class="f-${r}">${{ W: 'V', D: 'E', L: 'D' }[r]}</i>`).join('')}</div>` : ''}
    ${entry ? `<div class="form">Goles: ${esc(S.pointsFor)} a favor · ${esc(S.pointsAgainst)} en contra · DG ${esc(S.pointDifferential)}</div>`
      : C.J ? `<div class="form">Goles: ${C.GF} a favor · ${C.GA} en contra</div>` : ''}
  </section>`;

  if (next) {
    const live = next.state === 'in';
    h += `<div class="card next" data-ev="${esc(next.id)}" data-lg="${esc(next.league)}">
      <div class="comp">${live ? '<span class="live-dot"></span><b style="color:var(--live)">EN DIRECTO</b> · ' : 'PRÓXIMO PARTIDO · '}${esc(COMP_NAMES[next.league] || '')}</div>
      <div class="next-row">
        <div class="next-team">${teamImg(next.home.team)}${esc(teamName(next.home.team))}</div>
        <div class="next-mid">${live ? `<b>${esc(next.home.score)} - ${esc(next.away.score)}</b><span class="lv">${esc(next.label)}</span>`
          : `<b>${hhmm(next.date)}</b>${esc(shortDate(next.date))}`}</div>
        <div class="next-team">${teamImg(next.away.team)}${esc(teamName(next.away.team))}</div>
      </div>
      ${live ? '' : `<div class="countdown" id="cd" data-t="${next.date.getTime()}"></div>`}
      ${next.venue ? `<div class="venue">📍 ${esc(next.venue)}</div>` : ''}
      ${(() => { const c = tvFor(next); return c ? `<div class="tv tv-big">📺 ${c.map(x => `<span class="tv-${esc(x.p)}">${esc(chName(x.n))}</span>`).join('')}</div>` : ''; })()}
    </div>`;
  }

  if (upcoming.length > (live(next) ? 0 : 1)) {
    const list = upcoming.filter(m => m !== next).slice(0, 6);
    if (list.length) h += `<div class="section-t">Próximos partidos</div><div class="card">${list.map(m => matchRowWithComp(m)).join('')}</div>`;
  }
  if (played.length) h += `<div class="section-t">Últimos resultados</div><div class="card">${played.slice(0, 10).map(m => matchRowWithComp(m)).join('')}</div>`;

  const tComp = entries.length ? hc : FAV.league;
  const tEntries = entries.length ? entries : leagueEntries;
  const tEntry = tEntries.find(e => String(e.team.id) === String(FAV.id));
  if (tEntry) {
    const i = tEntries.indexOf(tEntry);
    const from = Math.max(0, Math.min(i - 2, tEntries.length - 5));
    h += `<div class="section-t">${esc(COMP_NAMES[tComp] || '')}</div><div class="card">${standingsTable(tEntries.slice(from, from + 5), false, formBy[tComp] || (tComp === FAV.league ? fmRM : {}))}
      <div class="legend"><span style="cursor:pointer;color:var(--accent)" onclick="goComp('${tComp}','tab')">Ver clasificación completa ›</span></div></div>`;
  }
  if (!sched.length && !leagueEntries.length) h = errorBox();
  v.innerHTML = h;
  startCountdown();
  setUpdated();
  schedule(!!liveMatch);
}
const live = m => m && m.state === 'in';
function matchRowWithComp(m) {
  const lg = LOGOS[m.league] ? `<img class="lg" src="${esc(LOGOS[m.league])}" alt="" onerror="this.remove()">` : '';
  return `<div class="day-h comp-h">${esc(shortDate(m.date))} · ${lg}${esc(COMP_NAMES[m.league] || '')}</div>` + matchRow(m);
}
function startCountdown() {
  clearInterval(state.countdown);
  const el = $('#cd'); if (!el) return;
  const t = +el.dataset.t;
  const tick = () => {
    let s = Math.max(0, Math.floor((t - Date.now()) / 1000));
    const d = Math.floor(s / 86400); s -= d * 86400;
    const hh = Math.floor(s / 3600); s -= hh * 3600;
    const mm = Math.floor(s / 60); s -= mm * 60;
    el.innerHTML = [[d, 'días'], [hh, 'horas'], [mm, 'min'], [s, 'seg']].map(([n, l]) => `<div><b>${pad(n)}</b><span>${l}</span></div>`).join('');
  };
  tick(); state.countdown = setInterval(tick, 1000);
}

/* ---------- pestaña Hoy ---------- */
async function renderHoy(id, silent) {
  const v = $('#view');
  if (!silent) v.innerHTML = skeleton(4);
  const today = ymd(new Date());
  const res = await Promise.all(COMPS.map(c => safe(getJSON(`${BASE}${c.id}/scoreboard?dates=${today}`, 15000)).then(d => ({ c, d }))));
  if (id !== state.renderId) return;
  let h = `<div class="section-t" style="margin-top:4px">${esc(dayLabel(new Date()))}</div>`;
  let any = false, anyLive = false, failed = 0;
  const groups = res.map(({ c, d }) => {
    if (!d) { failed++; return null; }
    const ms = (d.events || []).map(e => normalize(e, c.id));
    if (!ms.length) return null;
    any = true;
    const liveN = ms.filter(m => m.state === 'in').length; if (liveN) anyLive = true;
    saveLogo(c.id, d);
    return { liveN, html: `<div class="card"><div class="card-h"><span class="comp-h">${compIcon(c)} ${esc(c.name)}</span>
      ${liveN ? `<small style="color:var(--live)"><span class="live-dot"></span>${liveN} en directo</small>` : `<small>${ms.length} partidos</small>`}</div>
      ${ms.map(matchRow).join('')}</div>` };
  }).filter(Boolean);
  h += groups.map(g => g.html).join('');
  if (failed === COMPS.length) h = errorBox('Sin conexión. Revisa tu internet.');
  else if (!any) h += `<div class="card empty">Hoy no hay partidos en estas competiciones.</div>`;
  v.innerHTML = h;
  setUpdated();
  schedule(anyLive);
}

/* ---------- marcadores día a día (la API falla con rangos) ---------- */
async function daysScoreboard(compId, from, days, maxAge) {
  const ds = [];
  for (let i = 0; i < days; i++) ds.push(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i));
  const res = await Promise.all(ds.map(d => {
    const today = ymd(d) === ymd(new Date());
    return safe(getJSON(`${BASE}${compId}/scoreboard?dates=${ymd(d)}`, today ? 15000 : maxAge));
  }));
  if (res.every(r => !r)) throw new Error('sin datos');
  const byId = {};
  res.forEach(d => d && (d.events || []).forEach(e => byId[e.id] = e));
  return Object.values(byId);
}
async function formMap(compId) {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 12);
  let evs = [];
  try { evs = await daysScoreboard(compId, from, 20, 600000); } catch (e) { return {}; }
  const pre = {}, post = {};
  evs.forEach(ev => {
    const comp = ev.competitions && ev.competitions[0]; if (!comp) return;
    const st = ((comp.status || ev.status || {}).type || {}).state;
    const t = new Date(ev.date);
    (comp.competitors || []).forEach(c => {
      if (!c.form || !c.team) return;
      const id = String(c.team.id);
      if (st === 'pre') { if (!pre[id] || t < pre[id].t) pre[id] = { t, f: c.form }; }
      else if (!post[id] || t > post[id].t) post[id] = { t, f: c.form };
    });
  });
  const out = {};
  Object.keys(post).forEach(k => out[k] = post[k].f);
  Object.keys(pre).forEach(k => out[k] = pre[k].f);
  return out;
}
function formBadges(f) {
  if (!f) return '';
  return `<div class="fm">${f.slice(-5).split('').map(ch => {
    const r = { W: 'W', D: 'D', L: 'L' }[ch]; if (!r) return '';
    return `<i class="f-${r}">${{ W: 'V', D: 'E', L: 'D' }[r]}</i>`;
  }).join('')}</div>`;
}

/* ---------- jornadas ----------
 * ESPN no da el número de jornada. Para LaLiga, Premier, Bundesliga, Serie A y Ligue 1 se usa
 * el calendario oficial de openfootball (emparejamientos por jornada). Para el resto se calcula
 * con rounds.js a partir de las fechas.
 */
const ROUNDS_MAX = { 'uefa.champions': 8, 'uefa.europa': 8 };
const OF_CODE = { 'esp.1': 'es.1', 'esp.2': 'es.2', 'eng.1': 'en.1', 'ger.1': 'de.1', 'ita.1': 'it.1', 'fra.1': 'fr.1' };
const RD = {};
const isoYmd = s => String(s).slice(0, 10).replace(/-/g, '');
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const ymdToDate = s => new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8));
function seasonStr() { const d = new Date(); const y = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${String(y + 1).slice(2)}`; }

// --- marcadores por día con caché permanente para días pasados ---
function lsGetDay(comp, day) {
  try { const x = JSON.parse(localStorage.getItem(`sb:${comp}:${day}`)); if (!x) return null; x.forEach(m => m.date = new Date(m.date)); return x; } catch (e) { return null; }
}
function lsSetDay(comp, day, ms) { try { localStorage.setItem(`sb:${comp}:${day}`, JSON.stringify(ms)); } catch (e) { } }
async function dayMatches(comp, day) {
  const t = new Date(); const old = day < ymd(addDays(t, -2));
  if (old) { const c = lsGetDay(comp, day); if (c) return c; }
  const d = await getJSON(`${BASE}${comp}/scoreboard?dates=${day}`, old ? Infinity : (day > ymd(addDays(t, 2)) ? 300000 : 15000));
  const ms = (d.events || []).map(e => normalize(e, comp));
  if (old && ms.every(m => m.state !== 'in')) lsSetDay(comp, day, ms);
  return ms;
}
async function matchesForDays(comp, days) {
  const res = await Promise.all([...new Set(days)].map(d => dayMatches(comp, d).catch(() => null)));
  if (res.length && res.every(r => r == null)) throw new Error('sin datos');
  const byId = {}; res.forEach(r => (r || []).forEach(m => byId[m.id] = m));
  return Object.values(byId);
}
async function calendarOf(comp) {
  if (RD[comp] && RD[comp].cal) return RD[comp].cal;
  const sb = await getJSON(`${BASE}${comp}/scoreboard`, 60000);
  saveLogo(comp, sb);
  const raw = (sb.leagues && sb.leagues[0] && sb.leagues[0].calendar) || [];
  RD[comp] = RD[comp] || {};
  let cal;
  const lists = raw.filter(x => x && typeof x === 'object' && Array.isArray(x.entries));
  if (lists.length) {
    // competiciones europeas: el calendario son fases; se usa la fase de liga y solo martes-jueves
    const entries = lists.flatMap(x => x.entries);
    const ph = entries.find(e => /league phase|fase/i.test(e.label || '')) || entries[0];
    const a = new Date(ph.startDate), b = new Date(ph.endDate);
    RD[comp].phase = [+a, +b];
    cal = [];
    for (let d = new Date(a.getFullYear(), a.getMonth(), a.getDate()); d <= b; d = addDays(d, 1))
      if ([2, 3, 4].includes(d.getDay())) cal.push(ymd(d));
  } else {
    cal = raw.map(x => typeof x === 'string' ? x : (x && (x.startDate || x.value)) || '').filter(Boolean).map(isoYmd);
    cal = [...new Set(cal)].sort();
  }
  RD[comp].cal = cal;
  return cal;
}

// --- clasificación al día: ESPN tarda en sumar los partidos recién terminados ---
async function liveTable(comp, entries) {
  if (!entries || !entries.length) return { entries, live: false, changed: false };
  let cal;
  try { cal = await calendarOf(comp); } catch (e) { return { entries, live: false, changed: false }; }
  const today = ymd(new Date());
  const days = cal.filter(d => d <= today);
  if (!days.length) return { entries, live: false, changed: false };
  let ms;
  try { ms = await matchesForDays(comp, days); } catch (e) { return { entries, live: false, changed: false }; }
  const ids = new Set(entries.map(e => String(e.team.id)));
  const ph = RD[comp] && RD[comp].phase;
  ms = ms.filter(m => ids.has(String(m.home.team.id)) && ids.has(String(m.away.team.id)) && (!ph || (+m.date >= ph[0] && +m.date <= ph[1])));
  const done = {}, liveBy = {};
  ms.sort((a, b) => a.date - b.date).forEach(m => {
    const fin = m.state === 'post' && m.completed, lv = m.state === 'in';
    [m.home.team.id, m.away.team.id].forEach(t => {
      if (fin) (done[t] = done[t] || []).push(m);
      if (lv) liveBy[t] = m;
    });
  });
  const form = {};
  Object.keys(done).forEach(t => {
    form[t] = done[t].slice(-5).map(m => {
      const home = String(m.home.team.id) === String(t);
      const a = +(home ? m.home.score : m.away.score) || 0, b = +(home ? m.away.score : m.home.score) || 0;
      return a > b ? 'W' : a < b ? 'L' : 'D';
    }).join('');
  });
  let changed = false, live = false;
  const out = entries.map(e => {
    const id = String(e.team.id); const S0 = statMap(e);
    const S = Object.assign({}, S0);
    const num = k => +String(S[k]).replace('+', '') || 0;
    const add = (m, prov) => {
      const home = String(m.home.team.id) === id;
      const gf = +(home ? m.home.score : m.away.score) || 0, ga = +(home ? m.away.score : m.home.score) || 0;
      S.gamesPlayed = num('gamesPlayed') + 1; S.pointsFor = num('pointsFor') + gf; S.pointsAgainst = num('pointsAgainst') + ga;
      if (gf > ga) S.wins = num('wins') + 1; else if (gf < ga) S.losses = num('losses') + 1; else S.ties = num('ties') + 1;
      S.points = num('points') + (gf > ga ? 3 : gf === ga ? 1 : 0);
      const dg = S.pointsFor - S.pointsAgainst; S.pointDifferential = dg > 0 ? '+' + dg : String(dg);
      if (prov) S.live = m;
    };
    const list = done[id] || [];
    const miss = list.length - num('gamesPlayed');
    if (miss > 0 && miss <= 2) { list.slice(-miss).forEach(m => add(m, false)); changed = true; }
    if (liveBy[id]) { add(liveBy[id], true); changed = true; live = true; }
    return Object.assign({}, e, { _S: S, _rank0: S0.rank || 99 });
  });
  if (changed) {
    out.sort((a, b) => (+b._S.points - +a._S.points) || (+String(b._S.pointDifferential).replace('+', '') - +String(a._S.pointDifferential).replace('+', ''))
      || (+b._S.pointsFor - +a._S.pointsFor) || (a._rank0 - b._rank0));
    out.forEach((e, i) => { e._S.rank = i + 1; });
  }
  return { entries: changed ? out : entries, live, changed, form };
}

// --- emparejar nombres ESPN <-> openfootball ---
const STOP = new Set('fc cf ac as ss ssc us afc cd ud sd rc rcd ca club de del la le les the calcio balompie futbol football sad ogc vfl vfb tsg sv sc fsv bc'.split(' '));
const ALIAS = { munchen: 'munich', koln: 'cologne', milano: 'milan', internazionale: 'inter', lyonnais: 'lyon', saint: 'st', 'st.': 'st', hotspur: 'tottenham', wanderers: 'wolverhampton' };
function toks(n) {
  return String(n || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
    .filter(w => w && !STOP.has(w) && !/^\d+$/.test(w)).map(w => ALIAS[w] || w);
}
function sim(A, B) {
  let m = 0; const used = new Set();
  A.forEach(a => { const j = B.findIndex((b, k) => !used.has(k) && (a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))))); if (j >= 0) { used.add(j); m++; } });
  return m ? m / (A.length + B.length - m) : 0;
}
function mapTeams(espnTeams, ofNames) {
  const pairs = [];
  espnTeams.forEach(t => {
    const A = toks(t.displayName), A2 = toks(t.shortDisplayName);
    ofNames.forEach(o => { const B = toks(o); pairs.push({ id: String(t.id), o, s: Math.max(sim(A, B), sim(A2, B)) }); });
  });
  pairs.sort((x, y) => y.s - x.s);
  const e2o = {}, o2e = {};
  pairs.forEach(p => { if (p.s > 0 && !e2o[p.id] && !o2e[p.o]) { e2o[p.id] = p.o; o2e[p.o] = p.id; } });
  const le = espnTeams.map(t => String(t.id)).filter(id => !e2o[id]), lo = ofNames.filter(o => !o2e[o]);
  if (le.length === 1 && lo.length === 1) { e2o[le[0]] = lo[0]; o2e[lo[0]] = le[0]; }
  return { e2o, o2e };
}
async function ofFixtures(comp) {
  const code = OF_CODE[comp]; if (!code) return null;
  const d = await getJSON(`https://raw.githubusercontent.com/openfootball/football.json/master/${seasonStr()}/${code}.json`, 6 * 3600e3);
  const ms = (d && d.matches || []).filter(m => m.team1 && m.team2 && /\d/.test(m.round || ''));
  return ms.length > 50 ? ms : null;
}

// --- elegir jornada actual: la primera con partidos pendientes que no sea un partido suelto ---
function pickCurrent(evs, roundOf, max) {
  const now = Date.now(), cnt = {};
  evs.forEach(m => {
    const r = roundOf(m); if (!r) return;
    const done = m.state === 'post' && m.completed;
    if (!done && m.date - now < 8 * 864e5 && !/Aplazado/.test(m.label)) cnt[r] = cnt[r] || { p: 0, f: 0 }, cnt[r].p++;
    else if (done && now - m.date < 5 * 864e5) cnt[r] = cnt[r] || { p: 0, f: 0 }, cnt[r].f++;
  });
  const pend = Object.keys(cnt).map(Number).filter(r => cnt[r].p > 0 && cnt[r].p + cnt[r].f >= 3).sort((a, b) => a - b);
  if (pend.length) return pend[0];
  const fin = Object.keys(cnt).map(Number).filter(r => cnt[r].f >= 3).sort((a, b) => b - a);
  return fin.length ? fin[0] : null;
}

async function roundsData(compId, want) {
  const st = await getJSON(`${BASE_ST}${compId}/standings`, 60000);
  const kids = (st.children || []).filter(k => k.standings && k.standings.entries && k.standings.entries.length);
  if (kids.length !== 1) return null;
  const entries = kids[0].standings.entries;
  const teams = entries.map(e => e.team);
  const gp = entries.map(e => +statMap(e).gamesPlayed || 0);
  const max = ROUNDS_MAX[compId] || (entries.length - 1) * 2;
  if (ROUNDS_MAX[compId] && gp.every(g => g >= max)) return null; // ya en eliminatorias
  const today = new Date();
  const of = await safe(ofFixtures(compId));
  return of ? roundsOpenfootball(compId, want, teams, of, max, today) : roundsComputed(compId, want, teams, max, today, gp);
}

async function roundsOpenfootball(compId, want, teams, of, max, today) {
  const ofNames = [...new Set(of.flatMap(m => [m.team1, m.team2]))];
  const { e2o, o2e } = mapTeams(teams, ofNames);
  const rOf = {}; of.forEach(m => rOf[m.team1 + '|' + m.team2] = +String(m.round).replace(/\D/g, ''));
  const roundOf = m => rOf[e2o[String(m.home.team.id)] + '|' + e2o[String(m.away.team.id)]] || rOf[e2o[String(m.away.team.id)] + '|' + e2o[String(m.home.team.id)]] || null;
  let N = want;
  if (N == null) {
    const days = []; for (let i = -5; i <= 8; i++) days.push(ymd(addDays(today, i)));
    const evs = await matchesForDays(compId, days).catch(() => []);
    N = pickCurrent(evs, roundOf, max) || 1;
  }
  N = Math.max(1, Math.min(max, N));
  const ofN = of.filter(m => +String(m.round).replace(/\D/g, '') === N);
  const days = [];
  ofN.forEach(m => { if (!m.date) return; const d = new Date(m.date + 'T12:00:00'); for (let i = -2; i <= 2; i++) days.push(ymd(addDays(d, i))); });
  const evs = days.length ? await matchesForDays(compId, days) : [];
  const teamById = {}; teams.forEach(t => teamById[String(t.id)] = t);
  const ms = ofN.map(o => {
    const ev = evs.find(m => roundOf(m) === N && ((e2o[String(m.home.team.id)] === o.team1 && e2o[String(m.away.team.id)] === o.team2) || (e2o[String(m.home.team.id)] === o.team2 && e2o[String(m.away.team.id)] === o.team1)));
    if (ev) return ev;
    // partido sin fecha confirmada en ESPN: se muestra con los datos del calendario oficial
    const h = teamById[o2e[o.team1]] || { displayName: o.team1 }, a = teamById[o2e[o.team2]] || { displayName: o.team2 };
    const date = new Date((o.date || '2100-01-01') + 'T' + (o.time || '12:00') + ':00');
    const past = date < addDays(today, -1);
    return { id: 'of' + o.team1 + o.team2, league: compId, date, state: 'pre', completed: false,
      label: past ? 'Aplazado' : 'Por conf.', home: { team: h, score: '' }, away: { team: a, score: '' }, fake: true };
  });
  return { N, max, ms: ms.sort((a, b) => a.date - b.date) };
}

async function roundsComputed(compId, want, teams, max, today, gp) {
  const cal = await calendarOf(compId);
  const inLeague = new Set(teams.map(t => String(t.id)));
  let hi = cal.findIndex(x => x > ymd(addDays(today, 10))); if (hi < 0) hi = cal.length;
  let res;
  for (let it = 0; it < 20; it++) {
    const evs = (await matchesForDays(compId, cal.slice(0, hi)))
      .filter(m => inLeague.has(String(m.home.team.id)) && inLeague.has(String(m.away.team.id)));
    const r = window.computeRoundsFromMatches(evs.map(m => ({ id: m.id, t: +m.date, h: String(m.home.team.id), a: String(m.away.team.id) })), { teams: teams.length, dropLoose: !!ROUNDS_MAX[compId] });
    // en Champions/Europa no hay partidos sueltos: lo que no encaja (previas, eliminatorias) se descarta
    const roundOf = m => { const x = r[m.id]; return x && x <= max ? x : null; };
    let N = want != null ? want : (pickCurrent(evs, roundOf, max) || Math.max(1, ...gp));
    N = Math.max(1, Math.min(max, N));
    const maxR = Math.max(0, ...Object.values(r));
    res = { N, max, ms: evs.filter(m => roundOf(m) === N).sort((a, b) => a.date - b.date) };
    if (maxR > N || hi >= cal.length) break;
    hi = Math.min(cal.length, hi + 8);
  }
  return res;
}
function roundNav(N, max, ms) {
  const f = d => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  const span = ms.length ? (ymd(ms[0].date) === ymd(ms[ms.length - 1].date) ? f(ms[0].date) : `${f(ms[0].date)} – ${f(ms[ms.length - 1].date)}`) : '';
  return `<div class="weeknav"><button data-rd="-1" ${N <= 1 ? 'disabled style="opacity:.3"' : ''}>‹</button><div class="wk">Jornada ${N}<small>${esc(span)}</small></div><button data-rd="1" ${N >= max ? 'disabled style="opacity:.3"' : ''}>›</button></div>`;
}

/* ---------- pestaña Competiciones ---------- */
function weekRange(offset) {
  const now = new Date();
  const day = (now.getDay() + 6) % 7; // lunes = 0
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day + offset * 7);
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  return { mon, sun };
}
async function renderLigas(id, silent) {
  const v = $('#view');
  const comp = COMPS.find(c => c.id === state.comp) || COMPS[0];
  let head = `<div class="chips">${COMPS.map(c => `<button class="chip ${c.id === comp.id ? 'active' : ''}" data-comp="${c.id}">${compIcon(c)} ${esc(c.name)}</button>`).join('')}</div>
    <div class="seg"><button data-mode="res" class="${state.mode === 'res' ? 'active' : ''}">Resultados</button><button data-mode="tab" class="${state.mode === 'tab' ? 'active' : ''}">Clasificación</button></div>`;
  if (!silent) { v.innerHTML = head + skeleton(5); scrollChip(); }

  if (state.mode === 'tab') {
    let d, fm = {};
    try { [d, fm] = await Promise.all([getJSON(`${BASE_ST}${comp.id}/standings`, 60000), formMap(comp.id).catch(() => ({}))]); } catch (e) { if (id === state.renderId) { v.innerHTML = head + errorBox(); scrollChip(); } return; }
    if (id !== state.renderId) return;
    const kids = (d.children || []).filter(k => k.standings && k.standings.entries && k.standings.entries.length);
    let h = '';
    if (!kids.length) h = `<div class="card empty">Clasificación no disponible todavía.</div>`;
    const fixed = kids.length === 1 ? await Promise.race([liveTable(comp.id, kids[0].standings.entries).catch(() => null), new Promise(r => setTimeout(() => r(null), 8000))]) : null;
    if (id !== state.renderId) return;
    kids.forEach(k => {
      const entries = fixed && fixed.changed ? fixed.entries : k.standings.entries.slice().sort((a, b) => (statMap(a).rank || 99) - (statMap(b).rank || 99));
      if (fixed && fixed.live) h += `<div class="live-note"><span class="live-dot"></span>Clasificación en directo: incluye los partidos que se están jugando</div>`;
      h += `<div class="card">${kids.length > 1 ? `<div class="card-h">${esc(k.name)}</div>` : `<div class="card-h"><span class="comp-h">${compIcon(comp)} ${esc(comp.name)}</span><small>${esc(d.season && d.season.displayName || '')}</small></div>`}
        <div class="st-wrap">${standingsTable(entries, true, fixed && fixed.form ? fixed.form : fm)}</div>${legend(entries)}</div>`;
    });
    v.innerHTML = head + h; scrollChip();
    setUpdated(); schedule(!!(fixed && fixed.live));
    return;
  }

  // modo jornada
  let R = null;
  try { R = await roundsData(comp.id, state.round[comp.id]); } catch (e) { R = null; }
  if (id !== state.renderId) return;
  if (R) {
    state.round[comp.id] = state.round[comp.id] == null ? null : R.N;
    state.curRound = R.N;
    let h = roundNav(R.N, R.max, R.ms);
    if (!R.ms.length) h += `<div class="card empty">No se encontraron partidos de esta jornada.</div>`;
    else {
      const byDay = {};
      R.ms.forEach(m => { const k = ymd(m.date); (byDay[k] = byDay[k] || { d: m.date, ms: [] }).ms.push(m); });
      h += `<div class="card">${Object.values(byDay).map(g => `<div class="day-h">${esc(dayLabel(g.d))}</div>${g.ms.map(matchRow).join('')}`).join('')}</div>`;
    }
    v.innerHTML = head + h; scrollChip();
    setUpdated();
    schedule(R.ms.some(m => m.state === 'in'));
    return;
  }

  // modo semana (eliminatorias o sin clasificación)
  const { mon, sun } = weekRange(state.weekOffset);
  let d;
  try { d = { events: await daysScoreboard(comp.id, mon, 7, 120000) }; }
  catch (e) { if (id === state.renderId) { v.innerHTML = head + weekNav(mon, sun) + errorBox(); scrollChip(); } return; }
  if (id !== state.renderId) return;
  const ms = (d.events || []).map(e => normalize(e, comp.id)).sort((a, b) => a.date - b.date);
  let h = weekNav(mon, sun);
  if (!ms.length) h += `<div class="card empty">No hay partidos esta semana.<br><button onclick="jumpToMatches()">Buscar próxima jornada</button></div>`;
  else {
    const byDay = {};
    ms.forEach(m => { const k = ymd(m.date); (byDay[k] = byDay[k] || { d: m.date, ms: [] }).ms.push(m); });
    h += `<div class="card">${Object.values(byDay).map(g => `<div class="day-h">${esc(dayLabel(g.d))}</div>${g.ms.map(matchRow).join('')}`).join('')}</div>`;
  }
  v.innerHTML = head + h; scrollChip();
  setUpdated();
  schedule(ms.some(m => m.state === 'in'));
}
function weekNav(mon, sun) {
  const f = d => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  const lbl = state.weekOffset === 0 ? 'Esta semana' : state.weekOffset === -1 ? 'Semana pasada' : state.weekOffset === 1 ? 'Próxima semana' : (state.weekOffset > 0 ? `Dentro de ${state.weekOffset} semanas` : `Hace ${-state.weekOffset} semanas`);
  return `<div class="weeknav"><button data-wk="-1">‹</button><div class="wk">${lbl}<small>${f(mon)} – ${f(sun)}</small></div><button data-wk="1">›</button></div>`;
}
async function jumpToMatches() {
  for (let i = 1; i <= 8; i++) {
    const { mon, sun } = weekRange(state.weekOffset + i);
    const evs = await daysScoreboard(state.comp, mon, 7, 120000).catch(() => []);
    if (evs.length) { state.weekOffset += i; render(); return; }
  }
}
function scrollChip() { const a = document.querySelector('.chip.active'); if (a) a.scrollIntoView({ inline: 'center', block: 'nearest' }); }

function statMap(entry) {
  if (entry._S) return entry._S;
  const S = {};
  (entry.stats || []).forEach(s => {
    const v = s.displayValue != null && s.displayValue !== '' ? s.displayValue : s.value;
    if (s.name) S[s.name] = v;
    if (s.abbreviation) S['_' + s.abbreviation] = v;
  });
  S.gamesPlayed = S.gamesPlayed ?? S._GP; S.wins = S.wins ?? S._W; S.ties = S.ties ?? S._D; S.losses = S.losses ?? S._L;
  S.pointsFor = S.pointsFor ?? S._F; S.pointsAgainst = S.pointsAgainst ?? S._A;
  S.pointDifferential = S.pointDifferential ?? S._GD; S.points = S.points ?? S._P;
  S.rank = +(S.rank ?? S._R) || 0;
  return S;
}
function zoneColor(e) {
  if (!e.note || !e.note.color) return '';
  let c = String(e.note.color).replace(/^#+/, '');
  return '#' + c;
}
function standingsTable(entries, full, fm) {
  fm = fm || {};
  return `<table class="st"><thead><tr><th>#</th><th class="l">Equipo</th><th>PJ</th><th>G</th><th>E</th><th>P</th>${full ? '<th>GF</th><th>GC</th>' : ''}<th>DG</th><th>Pts</th></tr></thead><tbody>
  ${entries.map((e, i) => {
    const S = statMap(e); const col = zoneColor(e);
    return `<tr class="${String(e.team.id) === String(FAV.id) ? 'rm' : ''}"><td class="pos">${col ? `<i style="background:${esc(col)}"></i>` : ''}${S.rank || i + 1}</td>
      <td class="l"><div class="tm">${teamImg(e.team)}<div class="tn"><span>${S.live ? '<span class="live-dot"></span>' : ''}${esc(e.team.shortDisplayName || e.team.displayName)}</span>${formBadges(fm[String(e.team.id)])}</div></div></td>
      <td>${esc(S.gamesPlayed)}</td><td>${esc(S.wins)}</td><td>${esc(S.ties)}</td><td>${esc(S.losses)}</td>
      ${full ? `<td>${esc(S.pointsFor)}</td><td>${esc(S.pointsAgainst)}</td>` : ''}<td>${esc(S.pointDifferential)}</td><td class="pts">${esc(S.points)}</td></tr>`;
  }).join('')}</tbody></table>`;
}
const ZONE_ES = { 'Champions League': 'Champions League', 'Europa League': 'Europa League', 'Conference League qualifying': 'Previa Conference League', 'Relegation': 'Descenso',
  'Promotion': 'Ascenso', 'Promotion Playoff': 'Playoff de ascenso', 'Relegation Playoff': 'Playoff de descenso', 'Champions League qualifying': 'Previa Champions League',
  'Europa League qualifying': 'Previa Europa League', 'Conference League': 'Conference League', 'Round of 16': 'Octavos de final', 'Knockout Round Playoffs': 'Playoff de eliminatorias', 'Eliminated': 'Eliminado' };
function legend(entries) {
  const seen = {};
  entries.forEach(e => { if (e.note && e.note.description) seen[e.note.description] = zoneColor(e); });
  const ks = Object.keys(seen); if (!ks.length) return '';
  return `<div class="legend">${ks.map(k => `<span><i style="background:${esc(seen[k])}"></i>${esc(ZONE_ES[k] || k)}</span>`).join('')}</div>`;
}

/* ---------- detalle de partido ---------- */
async function openMatch(evId, lg) {
  const sheet = $('#sheet'), body = $('#sheetBody');
  sheet.classList.remove('hidden');
  body.innerHTML = '<div class="loading">Cargando partido…</div>';
  let d;
  try { d = await getJSON(`${BASE}${lg}/summary?event=${evId}`, 6000); }
  catch (e) { body.innerHTML = errorBox(); return; }
  const comp = d.header && d.header.competitions && d.header.competitions[0] || {};
  const cs = comp.competitors || [];
  const home = cs.find(c => c.homeAway === 'home') || cs[0] || {};
  const away = cs.find(c => c.homeAway === 'away') || cs[1] || {};
  const st = comp.status || {}; const type = st.type || {};
  const date = new Date(comp.date);
  const liveNow = type.state === 'in';
  const stLabel = liveNow ? (type.name === 'STATUS_HALFTIME' ? 'Descanso' : st.displayClock) : type.state === 'post' ? (STATUS_ES[type.shortDetail] || 'Final') : `${shortDate(date)} · ${hhmm(date)}`;
  const homeId = String(home.team && home.team.id);
  const goalsBy = {};
  (d.keyEvents || []).forEach(k => {
    const t = (k.type && (k.type.type || k.type.text) || '').toLowerCase();
    if (!(k.scoringPlay || /goal/.test(t)) || /own/.test(t) || !k.team) return;
    goalsBy[String(k.team.id)] = (goalsBy[String(k.team.id)] || 0) + 1;
  });
  const sc = (c) => { const v = +scoreOf(c) || 0, g = goalsBy[String(c.team && c.team.id)] || 0; return type.state === 'pre' ? '' : String(Math.max(v, g)); };
  let h = `<div class="d-head"><div class="comp">${esc(COMP_NAMES[lg] || '')}${d.gameInfo && d.gameInfo.venue ? ' · ' + esc(d.gameInfo.venue.fullName) : ''}</div>
    <div class="d-score">
      <div class="t">${teamImg(home.team)}${esc(teamName(home.team))}</div>
      <div class="s">${type.state === 'pre' ? 'vs' : `${esc(sc(home))} - ${esc(sc(away))}`}<small class="${liveNow ? 'lv' : ''}">${liveNow ? '<span class="live-dot"></span>' : ''}${esc(stLabel)}</small></div>
      <div class="t">${teamImg(away.team)}${esc(teamName(away.team))}</div>
    </div></div>`;

  const kev = (d.keyEvents || []).filter(k => {
    const t = (k.type && (k.type.type || k.type.text) || '').toLowerCase();
    return k.scoringPlay || /goal|card|substitution|penalty/.test(t);
  });
  if (kev.length) {
    h += `<div class="card"><div class="card-h">Incidencias</div>${kev.map(k => {
      const t = (k.type && (k.type.type || k.type.text) || '').toLowerCase();
      let ico = '•';
      if (k.scoringPlay || t.includes('goal')) ico = '⚽'; else if (t.includes('red')) ico = '🟥'; else if (t.includes('yellow')) ico = '🟨'; else if (t.includes('substitution')) ico = '🔄';
      const who = (k.participants || []).map(p => p.athlete && p.athlete.displayName).filter(Boolean);
      let txt = who.length ? (ico === '🔄' ? `${who[0]} ⇄ ${who[1] || ''}` : who[0]) : (k.type && k.type.text || '');
      if (t.includes('own')) txt += ' (p.p.)'; else if (t.includes('penalty') && ico === '⚽') txt += ' (pen.)';
      const isHome = k.team && String(k.team.id) === homeId;
      const cell = `<span class="ico">${ico}</span>${esc(txt)}`;
      return `<div class="ev"><div>${isHome ? cell : ''}</div><div class="min">${esc(k.clock && k.clock.displayValue || '')}</div><div class="r">${!isHome ? cell : ''}</div></div>`;
    }).join('')}</div>`;
  }

  const bx = d.boxscore && d.boxscore.teams;
  if (bx && bx.length === 2 && bx[0].statistics && bx[0].statistics.length) {
    const hb = bx.find(t => String(t.team.id) === homeId) || bx[0]; const ab = bx.find(t => t !== hb);
    const [colH, colA] = teamColors(Object.assign({}, home.team, hb.team), Object.assign({}, away.team, ab.team));
    const WANT = [['possessionPct', 'Posesión %'], ['totalShots', 'Tiros'], ['shotsOnTarget', 'Tiros a puerta'], ['wonCorners', 'Córners'], ['foulsCommitted', 'Faltas'], ['offsides', 'Fueras de juego'], ['yellowCards', 'Amarillas'], ['redCards', 'Rojas'], ['saves', 'Paradas']];
    const rows = WANT.map(([n, l]) => {
      const a = (hb.statistics.find(s => s.name === n) || {}).displayValue, b = (ab.statistics.find(s => s.name === n) || {}).displayValue;
      if (a == null || b == null) return '';
      const x = parseFloat(a) || 0, y = parseFloat(b) || 0, tot = x + y || 1;
      return `<div class="stat-row"><div class="lbl"><b>${esc(a)}</b><span>${l}</span><b>${esc(b)}</b></div>
        <div class="bars"><div class="h" style="flex:${x / tot || .001};background:${colH}"></div><div class="a" style="flex:${y / tot || .001};background:${colA}"></div></div></div>`;
    }).join('');
    if (rows) h += `<div class="card"><div class="card-h">Estadísticas</div>${rows}</div>`;
  }

  const ro = d.rosters;
  if (ro && ro.length === 2 && ro.some(r => r.roster && r.roster.length)) {
    const hr = ro.find(r => String(r.team && r.team.id) === homeId) || ro[0]; const ar = ro.find(r => r !== hr);
    const col = r => {
      const xs = (r.roster || []).filter(p => p.starter);
      const subs = (r.roster || []).filter(p => !p.starter).sort((x, y) => (y.subbedIn ? 1 : 0) - (x.subbedIn ? 1 : 0));
      return `<div class="col"><h4>${esc(teamName(r.team))}${r.formation ? ' · ' + esc(r.formation) : ''}</h4>
        ${xs.map(p => `<div class="pl"><b>${esc(p.jersey || '')}</b>${esc(p.athlete && (p.athlete.shortName || p.athlete.displayName))}${p.subbedOut ? ' 🔻' : ''}</div>`).join('')}
        ${subs.length ? `<h4 style="margin-top:10px">Banquillo</h4>${subs.map(p => `<div class="pl${p.subbedIn ? '' : ' bench'}"><b>${esc(p.jersey || '')}</b>${esc(p.athlete && (p.athlete.shortName || p.athlete.displayName))}${p.subbedIn ? ' 🔺' : ''}</div>`).join('')}` : ''}</div>`;
    };
    h += `<div class="card"><div class="card-h">Alineaciones</div><div class="lineups">${col(hr)}${col(ar)}</div></div>`;
  }
  const tvc = tvFor({ date, state: type.state, home: { team: home.team || {} }, away: { team: away.team || {} } });
  if (tvc) h = h.replace('</div></div>', '</div></div>' + `<div class="card"><div class="card-h">📺 Dónde verlo en España</div>${tvc.map(c => `<div class="tv-row"><span class="tv-${esc(c.p)}">${esc(chName(c.n))}</span><small>${esc(chDial(c.n))}</small></div>`).join('')}</div>`);
  if (!kev.length && !bx && type.state === 'pre') h += `<div class="card empty">El partido aún no ha empezado.</div>`;
  body.innerHTML = h;
  if (liveNow) { clearTimeout(state.sheetTimer); state.sheetTimer = setTimeout(() => { if (!sheet.classList.contains('hidden')) { delete cache[`${BASE}${lg}/summary?event=${evId}`]; openMatch(evId, lg); } }, 12000); }
}
/* ---------- avisos (solo app Android) ---------- */
const ALERTS_OK = !!(window.NativeHttp && window.NativeHttp.alertsSupported);
let AL = { pre: true, live: true, sticky: true, post: true, rivals: [] };
try { AL = Object.assign(AL, JSON.parse(localStorage.getItem('alerts') || '{}')); } catch (e) { }
function syncAlerts() {
  if (!ALERTS_OK) return;
  try { localStorage.setItem('alerts', JSON.stringify(AL)); } catch (e) { }
  const teams = [{ id: String(FAV.id), name: FAV.name, league: FAV.league, comps: compsFor(FAV.league), fav: true }]
    .concat(AL.rivals.filter(r => String(r.id) !== String(FAV.id)).map(r => ({ id: String(r.id), name: r.name, league: r.league, comps: compsFor(r.league), fav: false })));
  try { window.NativeHttp.setAlertConfig(JSON.stringify({ pre: AL.pre, live: AL.live, sticky: AL.sticky, post: AL.post, teams })); } catch (e) { }
}
function openAlerts() {
  const sheet = $('#sheet'), body = $('#sheetBody');
  sheet.classList.remove('hidden');
  const allowed = (() => { try { return window.NativeHttp.notifAllowed(); } catch (e) { return true; } })();
  const sw = (k, t, d) => `<label class="sw-row"><div><b>${t}</b><small>${d}</small></div><input type="checkbox" ${AL[k] ? 'checked' : ''} onchange="setAlert('${k}', this.checked)"><span class="sw"></span></label>`;
  const nextAt = (() => { try { return +window.NativeHttp.nextAlertAt() || 0; } catch (e) { return 0; } })();
  const nextTxt = nextAt ? (nextAt <= Date.now() + 60000 ? 'Siguiendo un partido ahora' : `Próximo seguimiento: ${shortDate(new Date(nextAt))}, ${hhmm(new Date(nextAt))}`) : 'Sin partidos programados en los próximos días';
  body.innerHTML = `<div class="d-head"><div style="font-size:17px;font-weight:700">🔔 Avisos</div><div class="comp">De ${esc(FAV.name)} y los equipos que elijas</div><div class="comp" style="margin-top:6px;color:var(--accent)">⏰ ${esc(nextTxt)}</div></div>
    ${allowed ? '' : `<div class="card empty" style="padding:16px">Las notificaciones están desactivadas para la app.<br><button onclick="NativeHttp.requestNotifPermission();setTimeout(openAlerts,1500)">Permitir notificaciones</button></div>`}
    <div class="card">
      ${sw('pre', 'Previa y alineaciones', '1 hora antes: rival, hora y canal · alineaciones de los dos equipos al salir')}
      ${sw('live', 'Goles y rojas', 'Goles de ambos equipos, rojas, descanso y final')}
      ${sw('sticky', 'Marcador fijo', 'Notificación que se actualiza durante el partido')}
      ${sw('post', 'Post-partido', 'Resultado final y cómo queda en la clasificación')}
    </div>
    <div class="section-t">Otros equipos que sigues</div>
    <div class="card">
      ${AL.rivals.map((r, i) => `<div class="tv-row"><span class="rv">${teamImg({ id: r.id, displayName: r.name, logo: r.logo })}${esc(r.name)}</span><button class="rv-x" onclick="removeRival(${i})">✕</button></div>`).join('')
      || '<div class="tv-row"><small>Ninguno. De estos equipos te llegan su alineación, sus goles y el resultado final.</small></div>'}
      <div class="tv-row"><button class="rv-add" onclick="openFavPicker(null,'rival')">＋ Añadir equipo</button></div>
    </div>
    <div class="comp" style="text-align:center;color:var(--muted);font-size:11px;padding:6px 10px 0">Los avisos consultan el marcador solo mientras juegan tus equipos.</div>`;
}
function setAlert(k, v) { AL[k] = v; syncAlerts(); }
function removeRival(i) { AL.rivals.splice(i, 1); syncAlerts(); openAlerts(); }
window.openAlerts = openAlerts; window.setAlert = setAlert; window.removeRival = removeRival;

/* ---------- selector de equipo favorito ---------- */
async function openFavPicker(lg, mode) {
  lg = lg || FAV.league;
  mode = mode || '';
  const sheet = $('#sheet'), body = $('#sheetBody');
  sheet.classList.remove('hidden');
  const chips = `<div class="d-head"><div style="font-size:17px;font-weight:700">${mode === 'rival' ? 'Añadir equipo a seguir' : 'Elige tu equipo favorito'}</div></div>
    <div class="chips">${DOMESTIC.map(id => { const c = COMPS.find(x => x.id === id); return `<button class="chip ${id === lg ? 'active' : ''}" onclick="openFavPicker('${id}','${mode}')">${compIcon(c)} ${esc(c.name)}</button>`; }).join('')}</div>`;
  body.innerHTML = chips + '<div class="loading">Cargando equipos…</div>';
  let d;
  try { d = await getJSON(`${BASE_ST}${lg}/standings`, 600000); } catch (e) { body.innerHTML = chips + errorBox(); return; }
  const entries = ((d.children || [])[0] || {}).standings ? d.children[0].standings.entries : [];
  const teams = entries.map(e => e.team).sort((a, b) => (a.displayName || '').localeCompare(b.displayName || '', 'es'));
  window.__favTeams = {}; teams.forEach(t => window.__favTeams[t.id] = { t, lg });
  body.innerHTML = chips + `<div class="team-grid">${teams.map(t => `<button class="team-pick ${String(t.id) === String(FAV.id) ? 'sel' : ''}" onclick="pickFav('${esc(t.id)}','${mode}')">
    ${teamImg(t)}<span>${esc(t.shortDisplayName || t.displayName)}</span></button>`).join('')}</div>`;
  const a = body.querySelector('.chip.active'); if (a) a.scrollIntoView({ inline: 'center', block: 'nearest' });
}
function pickFav(id, mode) {
  const x = window.__favTeams && window.__favTeams[id]; if (!x) return;
  if (mode === 'rival') {
    if (String(x.t.id) !== String(FAV.id) && !AL.rivals.some(r => String(r.id) === String(x.t.id)))
      AL.rivals.push({ id: String(x.t.id), name: x.t.shortDisplayName || x.t.displayName, league: x.lg, logo: logoOf(x.t) });
    syncAlerts(); openAlerts(); return;
  }
  FAV = { id: String(x.t.id), name: x.t.shortDisplayName || x.t.displayName, full: x.t.displayName, league: x.lg, logo: logoOf(x.t) };
  if (FAV.id === DEFAULT_FAV.id) FAV.full = DEFAULT_FAV.full;
  try { localStorage.setItem('fav', JSON.stringify(FAV)); } catch (e) { }
  syncAlerts();
  closeSheet();
  state.heroComp = null;
  state.tab = 'madrid'; localStorage.setItem('tab', 'madrid');
  window.scrollTo(0, 0); render(true);
}
window.openFavPicker = openFavPicker; window.pickFav = pickFav;

/* colores de cada equipo para las barras: el principal si se ve bien sobre fondo oscuro
   y si no se parece al del rival; si no, el alternativo */
function hexRgb(h) { h = String(h || '').replace('#', ''); if (!/^[0-9a-f]{6}$/i.test(h)) return null; return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
function lum(c) { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
function teamColors(ht, at) {
  const BG = 0.011, visible = c => (lum(c) + 0.05) / (BG + 0.05) >= 2.2;
  const far = (x, y) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) > 110;
  const lighten = c => { let x = c.slice(); for (let i = 0; i < 12 && !visible(x); i++) x = x.map(v => Math.round(v + (255 - v) * 0.15)); return x; };
  const cands = t => {
    const raw = [t && t.color, t && t.alternateColor].map(hexRgb).filter(Boolean);
    const ok = raw.filter(visible);
    const grey = c => Math.max(...c) - Math.min(...c) < 25;   // negro o gris oscuro: no se aclara, se usa el otro color
    return ok.concat(raw.filter(c => !visible(c) && !grey(c)).map(lighten));
  };
  const H = cands(ht), A = cands(at);
  const h = H[0] || [61, 123, 255];
  const a = A.find(c => far(c, h)) || [[254, 190, 16], [61, 123, 255], [230, 230, 230]].find(c => far(c, h));
  const css = c => `rgb(${c.join(',')})`;
  return [css(h), css(a)];
}
window.openFromNotif = (id, lg) => { openMatch(id, lg); };

function closeSheet() { $('#sheet').classList.add('hidden'); clearTimeout(state.sheetTimer); }

/* ---------- navegación ---------- */
function render(force, silent) {
  if (force) Object.keys(cache).forEach(k => { if (!cache[k].perm && Date.now() - cache[k].t > 5000) delete cache[k]; });
  const id = ++state.renderId;
  clearInterval(state.countdown);
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === state.tab));
  const btn = $('#refreshBtn'); btn.classList.add('spin');
  const fn = state.tab === 'madrid' ? renderMadrid : state.tab === 'hoy' ? renderHoy : renderLigas;
  const tvReady = TV ? loadTV() : Promise.race([loadTV(), new Promise(r => setTimeout(r, 2500))]);
  return tvReady.then(() => fn(id, silent)).catch(e => { if (id === state.renderId) $('#view').innerHTML = errorBox(); })
    .finally(() => { if (id === state.renderId) btn.classList.remove('spin'); });
}
function goComp(c, mode) {
  state.tab = 'ligas'; state.comp = c; state.mode = mode || 'res'; state.weekOffset = 0;
  localStorage.setItem('tab', 'ligas'); localStorage.setItem('comp', c);
  window.scrollTo(0, 0); render();
}
window.goComp = goComp; window.render = render; window.jumpToMatches = jumpToMatches;

document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab],[data-comp],[data-mode],[data-wk],[data-rd],[data-hc],[data-ev],[data-close]');
  if (!t) return;
  if (t.dataset.close) return closeSheet();
  if (t.dataset.tab) { state.tab = t.dataset.tab; localStorage.setItem('tab', state.tab); window.scrollTo(0, 0); return render(); }
  if (t.dataset.comp) { state.comp = t.dataset.comp; state.weekOffset = 0; localStorage.setItem('comp', state.comp); return render(); }
  if (t.dataset.mode) { state.mode = t.dataset.mode; return render(); }
  if (t.dataset.hc) { state.heroComp = t.dataset.hc; return render(false, true); }
  if (t.dataset.rd) { if (t.disabled) return; state.round[state.comp] = (state.curRound || 1) + (+t.dataset.rd); window.scrollTo(0, 0); return render(); }
  if (t.dataset.wk) { state.weekOffset += +t.dataset.wk; return render(); }
  if (t.dataset.ev && t.dataset.lg) return openMatch(t.dataset.ev, t.dataset.lg);
});
$('#refreshBtn').addEventListener('click', () => render(true));
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(true, true); });
// llamado desde Android al pulsar "atrás"
window.onBack = function () {
  if (!$('#sheet').classList.contains('hidden')) { closeSheet(); return true; }
  if (state.tab !== 'madrid') { state.tab = 'madrid'; localStorage.setItem('tab', 'madrid'); render(); return true; }
  return false;
};

if (APP_VER) $('#ver').textContent = 'Fútbol Live v' + APP_VER;
if (ALERTS_OK) {
  $('#alertsBtn').style.display = '';
  syncAlerts();
  try { if (!localStorage.getItem('notifAsked')) { localStorage.setItem('notifAsked', '1'); window.NativeHttp.requestNotifPermission(); } } catch (e) { }
}
render();
loadLogos();
