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
const favComps = () => [FAV.league, 'uefa.champions', 'uefa.europa', 'uefa.europa.conf', ...(CUPS[FAV.league] || [])];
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
  tab: localStorage.getItem('tab') || 'madrid',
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
function getJSON(url, maxAge = 20000) {
  const c = cache[url];
  if (c && Date.now() - c.t < maxAge) return Promise.resolve(c.d);
  let pr;
  if (window.NativeHttp) {
    pr = new Promise((resolve, reject) => {
      const id = ++reqSeq;
      pending[id] = { resolve, reject };
      window.NativeHttp.get(url, id);
      setTimeout(() => { if (pending[id]) { delete pending[id]; reject(new Error('timeout')); } }, 20000);
    });
  } else {
    pr = fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  return pr.then(d => { cache[url] = { t: Date.now(), d, perm: maxAge === Infinity }; return d; });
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
    home: { team: home.team || {}, score: scoreOf(home), winner: home.winner, pen: home.shootoutScore },
    away: { team: away.team || {}, score: scoreOf(away), winner: away.winner, pen: away.shootoutScore },
    compName: (ev.season && ev.season.slug) || '',
  };
}
const isRM = m => String(m.home.team.id) === String(FAV.id) || String(m.away.team.id) === String(FAV.id);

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
      <div class="m-team ${cls(hw, aw)}">${img(logoOf(m.home.team))}<span>${esc(teamName(m.home.team))}</span></div>
      <div class="m-team ${cls(aw, hw)}">${img(logoOf(m.away.team))}<span>${esc(teamName(m.away.team))}</span></div>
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
    hasLive ? 30000 : 120000);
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

  let entry = null, entries = [];
  if (st && st.children) {
    entries = st.children[0].standings.entries;
    entry = entries.find(e => String(e.team.id) === String(FAV.id));
  }
  const S = entry ? statMap(entry) : {};
  const form = played.slice(0, 5).reverse().map(rmResult);
  const pos = S.rank || (entry ? entries.indexOf(entry) + 1 : '–');

  let h = `<section class="rm-hero">
    <div class="rm-top">${img(favLogo(), FAV.name)}
      <div style="flex:1;min-width:0"><div class="rm-name">${esc((FAV.full || FAV.name).toUpperCase())}</div>
      <div class="rm-sub">${entry ? `${pos}º en ${esc(COMP_NAMES[FAV.league] || '')} · ${esc(S.points)} puntos` : 'Temporada en curso'}</div></div>
      <button class="fav-btn" onclick="openFavPicker()" aria-label="Cambiar equipo"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg></button>
    </div>
    <div class="rm-stats">
      <div class="rm-stat pos"><b>${esc(pos)}º</b><span>Puesto</span></div>
      <div class="rm-stat"><b>${esc(S.gamesPlayed ?? '–')}</b><span>Jugados</span></div>
      <div class="rm-stat"><b style="color:var(--win)">${esc(S.wins ?? '–')}</b><span>Ganados</span></div>
      <div class="rm-stat"><b>${esc(S.ties ?? '–')}</b><span>Empates</span></div>
      <div class="rm-stat"><b style="color:var(--loss)">${esc(S.losses ?? '–')}</b><span>Perdidos</span></div>
    </div>
    ${form.length ? `<div class="form">Racha: ${form.map(r => `<i class="f-${r}">${{ W: 'V', D: 'E', L: 'D' }[r]}</i>`).join('')}</div>` : ''}
    ${entry ? `<div class="form">Goles: ${esc(S.pointsFor)} a favor · ${esc(S.pointsAgainst)} en contra · DG ${esc(S.pointDifferential)}</div>` : ''}
  </section>`;

  if (next) {
    const live = next.state === 'in';
    h += `<div class="card next" data-ev="${esc(next.id)}" data-lg="${esc(next.league)}">
      <div class="comp">${live ? '<span class="live-dot"></span><b style="color:var(--live)">EN DIRECTO</b> · ' : 'PRÓXIMO PARTIDO · '}${esc(COMP_NAMES[next.league] || '')}</div>
      <div class="next-row">
        <div class="next-team">${img(logoOf(next.home.team))}${esc(teamName(next.home.team))}</div>
        <div class="next-mid">${live ? `<b>${esc(next.home.score)} - ${esc(next.away.score)}</b><span class="lv">${esc(next.label)}</span>`
          : `<b>${hhmm(next.date)}</b>${esc(shortDate(next.date))}`}</div>
        <div class="next-team">${img(logoOf(next.away.team))}${esc(teamName(next.away.team))}</div>
      </div>
      ${live ? '' : `<div class="countdown" id="cd" data-t="${next.date.getTime()}"></div>`}
      ${next.venue ? `<div class="venue">📍 ${esc(next.venue)}</div>` : ''}
    </div>`;
  }

  if (upcoming.length > (live(next) ? 0 : 1)) {
    const list = upcoming.filter(m => m !== next).slice(0, 6);
    if (list.length) h += `<div class="section-t">Próximos partidos</div><div class="card">${list.map(m => matchRowWithComp(m)).join('')}</div>`;
  }
  if (played.length) h += `<div class="section-t">Últimos resultados</div><div class="card">${played.slice(0, 10).map(m => matchRowWithComp(m)).join('')}</div>`;

  if (entries.length) {
    const i = entries.indexOf(entry);
    const from = Math.max(0, Math.min(i - 2, entries.length - 5));
    h += `<div class="section-t">${esc(COMP_NAMES[FAV.league] || '')}</div><div class="card">${standingsTable(entries.slice(from, from + 5), false, fmRM)}
      <div class="legend"><span style="cursor:pointer;color:var(--accent)" onclick="goComp('${FAV.league}','tab')">Ver clasificación completa ›</span></div></div>`;
  }
  if (!sched.length && !entry) h = errorBox();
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

/* ---------- jornadas (ESPN no da el número: se calcula) ---------- */
const ROUNDS_MAX = { 'uefa.champions': 8, 'uefa.europa': 8 };
const RD = {};
const isoYmd = s => String(s).slice(0, 10).replace(/-/g, '');
async function roundCtx(compId) {
  if (RD[compId]) return RD[compId];
  const sb = await getJSON(`${BASE}${compId}/scoreboard`, 60000);
  saveLogo(compId, sb);
  const raw = (sb.leagues && sb.leagues[0] && sb.leagues[0].calendar) || [];
  let cal = raw.map(x => typeof x === 'string' ? x : (x && (x.startDate || x.value)) || '').filter(Boolean).map(isoYmd);
  cal = [...new Set(cal)].sort();
  if (cal.length < 5) { cal = []; for (let i = -150; i <= 150; i++) { const d = new Date(); d.setDate(d.getDate() + i); cal.push(ymd(d)); } }
  const t = ymd(new Date());
  let idx = cal.findIndex(x => x >= t); if (idx < 0) idx = cal.length;
  return RD[compId] = { compId, cal, byDay: {}, lo: idx, hi: idx - 1 };
}
async function loadIdx(c, idxs) {
  const today = new Date(), t0 = ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 2));
  const t2 = ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 2));
  await Promise.all(idxs.map(async i => {
    const day = c.cal[i];
    const old = day < t0 || day > t2;  // pasado lejano: no cambia
    const d = await safe(getJSON(`${BASE}${c.compId}/scoreboard?dates=${day}`, day < t0 ? Infinity : old ? 300000 : 15000));
    if (d) c.byDay[day] = (d.events || []).map(e => normalize(e, c.compId));
    else if (!c.byDay[day]) c.byDay[day] = null;
  }));
}
async function extend(c, dir, n) {
  const idxs = [];
  if (dir < 0) { for (let i = 0; i < n && c.lo > 0; i++) idxs.push(--c.lo); }
  else { for (let i = 0; i < n && c.hi < c.cal.length - 1; i++) idxs.push(++c.hi); }
  if (idxs.length) await loadIdx(c, idxs);
  return idxs.length;
}
async function refreshRecent(c) {
  const t = new Date(); const a = ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1)), b = ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1));
  const idxs = []; for (let i = c.lo; i <= c.hi; i++) if (c.cal[i] >= a && c.cal[i] <= b) idxs.push(i);
  if (idxs.length) await loadIdx(c, idxs);
}
function computeRounds(c, gp, max) {
  const all = []; const seen = {};
  for (let i = c.lo; i <= c.hi; i++) (c.byDay[c.cal[i]] || []).forEach(m => { if (!seen[m.id]) { seen[m.id] = 1; all.push(m); } });
  all.sort((a, b) => a.date - b.date);
  const done = m => m.state === 'post' && m.completed;
  const byTeam = {};
  all.forEach(m => [m.home.team.id, m.away.team.id].forEach(id => (byTeam[id] = byTeam[id] || []).push(m)));
  const est = (m, id) => {
    const g = gp[String(id)]; if (g == null) return null;
    const list = byTeam[id]; const k = list.indexOf(m);
    if (done(m)) return g - list.slice(k + 1).filter(done).length;
    return g + list.slice(0, k).filter(x => !done(x)).length + 1;
  };
  all.forEach(m => {
    const a = est(m, m.home.team.id), b = est(m, m.away.team.id);
    const r = a == null ? b : b == null ? a : Math.max(a, b);
    m.round = r != null && r >= 1 && r <= max ? r : null;
  });
  // partidos en directo: alinearlos con los de su mismo fin de semana
  all.filter(m => m.state === 'in' && m.round).forEach(m => {
    const near = all.filter(x => x !== m && x.round && x.state !== 'in' && Math.abs(x.date - m.date) < 2 * 864e5);
    const cnt = {}; near.forEach(x => cnt[x.round] = (cnt[x.round] || 0) + 1);
    const mode = +Object.keys(cnt).sort((p, q) => cnt[q] - cnt[p])[0];
    if (mode && Math.abs(mode - m.round) === 1) m.round = mode;
  });
  return all.filter(m => m.round);
}
async function roundsData(compId, want) {
  const st = await getJSON(`${BASE_ST}${compId}/standings`, 60000);
  const kids = (st.children || []).filter(k => k.standings && k.standings.entries && k.standings.entries.length);
  if (kids.length !== 1) return null;
  const entries = kids[0].standings.entries;
  const gp = {}; entries.forEach(e => gp[String(e.team.id)] = +statMap(e).gamesPlayed || 0);
  const max = ROUNDS_MAX[compId] || (entries.length - 1) * 2;
  if (ROUNDS_MAX[compId] && Object.values(gp).every(g => g >= max)) return null; // fase eliminatoria
  const c = await roundCtx(compId);
  if (c.hi < c.lo) { await extend(c, -1, 5); await extend(c, 1, 5); } else await refreshRecent(c);
  let ms = computeRounds(c, gp, max);
  let N = want;
  if (N == null) {
    const soon = Date.now() + 8 * 864e5;
    const pend = ms.filter(m => !(m.state === 'post' && m.completed) && m.date < soon && !/Aplazado/.test(m.label)).map(m => m.round);
    N = pend.length ? Math.min(...pend) : (ms.filter(m => m.state === 'post').map(m => m.round).sort((a, b) => b - a)[0] || Math.max(1, ...Object.values(gp)));
  }
  N = Math.max(1, Math.min(max, N));
  for (let it = 0; it < 30; it++) {
    ms = computeRounds(c, gp, max);
    const inN = ms.filter(m => m.round === N);
    const first = inN.length ? Math.min(...inN.map(m => +m.date)) : null, last = inN.length ? Math.max(...inN.map(m => +m.date)) : null;
    const backOk = c.lo === 0 || (N > 1 && ms.some(m => m.round < N && (first == null || +m.date <= first)));
    const fwdOk = c.hi >= c.cal.length - 1 || (N < max && ms.some(m => m.round > N && (last == null || +m.date >= last)));
    if (backOk && fwdOk) break;
    let moved = 0;
    if (!backOk) moved += await extend(c, -1, 6);
    if (!fwdOk) moved += await extend(c, 1, 6);
    if (!moved) break;
  }
  ms = computeRounds(c, gp, max);
  return { N, max, ms: ms.filter(m => m.round === N).sort((a, b) => a.date - b.date) };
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
    kids.forEach(k => {
      const entries = k.standings.entries.slice().sort((a, b) => (statMap(a).rank || 99) - (statMap(b).rank || 99));
      h += `<div class="card">${kids.length > 1 ? `<div class="card-h">${esc(k.name)}</div>` : `<div class="card-h"><span class="comp-h">${compIcon(comp)} ${esc(comp.name)}</span><small>${esc(d.season && d.season.displayName || '')}</small></div>`}
        <div class="st-wrap">${standingsTable(entries, true, fm)}</div>${legend(entries)}</div>`;
    });
    v.innerHTML = head + h; scrollChip();
    setUpdated(); schedule(false);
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
      <td class="l"><div class="tm">${img(logoOf(e.team))}<div class="tn"><span>${esc(e.team.shortDisplayName || e.team.displayName)}</span>${formBadges(fm[String(e.team.id)])}</div></div></td>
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
  try { d = await getJSON(`${BASE}${lg}/summary?event=${evId}`, 15000); }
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
  let h = `<div class="d-head"><div class="comp">${esc(COMP_NAMES[lg] || '')}${d.gameInfo && d.gameInfo.venue ? ' · ' + esc(d.gameInfo.venue.fullName) : ''}</div>
    <div class="d-score">
      <div class="t">${img(logoOf(home.team))}${esc(teamName(home.team))}</div>
      <div class="s">${type.state === 'pre' ? 'vs' : `${esc(scoreOf(home))} - ${esc(scoreOf(away))}`}<small class="${liveNow ? 'lv' : ''}">${liveNow ? '<span class="live-dot"></span>' : ''}${esc(stLabel)}</small></div>
      <div class="t">${img(logoOf(away.team))}${esc(teamName(away.team))}</div>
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
    const WANT = [['possessionPct', 'Posesión %'], ['totalShots', 'Tiros'], ['shotsOnTarget', 'Tiros a puerta'], ['wonCorners', 'Córners'], ['foulsCommitted', 'Faltas'], ['offsides', 'Fueras de juego'], ['yellowCards', 'Amarillas'], ['redCards', 'Rojas'], ['saves', 'Paradas']];
    const rows = WANT.map(([n, l]) => {
      const a = (hb.statistics.find(s => s.name === n) || {}).displayValue, b = (ab.statistics.find(s => s.name === n) || {}).displayValue;
      if (a == null || b == null) return '';
      const x = parseFloat(a) || 0, y = parseFloat(b) || 0, tot = x + y || 1;
      return `<div class="stat-row"><div class="lbl"><b>${esc(a)}</b><span>${l}</span><b>${esc(b)}</b></div>
        <div class="bars"><div class="h" style="flex:${x / tot || .001}"></div><div class="a" style="flex:${y / tot || .001}"></div></div></div>`;
    }).join('');
    if (rows) h += `<div class="card"><div class="card-h">Estadísticas</div>${rows}</div>`;
  }

  const ro = d.rosters;
  if (ro && ro.length === 2 && ro.some(r => r.roster && r.roster.length)) {
    const hr = ro.find(r => String(r.team && r.team.id) === homeId) || ro[0]; const ar = ro.find(r => r !== hr);
    const col = r => {
      const xs = (r.roster || []).filter(p => p.starter);
      const subs = (r.roster || []).filter(p => !p.starter && p.subbedIn);
      return `<div class="col"><h4>${esc(teamName(r.team))}${r.formation ? ' · ' + esc(r.formation) : ''}</h4>
        ${xs.map(p => `<div class="pl"><b>${esc(p.jersey || '')}</b>${esc(p.athlete && (p.athlete.shortName || p.athlete.displayName))}${p.subbedOut ? ' 🔻' : ''}</div>`).join('')}
        ${subs.length ? `<h4 style="margin-top:10px">Entraron</h4>${subs.map(p => `<div class="pl"><b>${esc(p.jersey || '')}</b>${esc(p.athlete && (p.athlete.shortName || p.athlete.displayName))}</div>`).join('')}` : ''}</div>`;
    };
    h += `<div class="card"><div class="card-h">Alineaciones</div><div class="lineups">${col(hr)}${col(ar)}</div></div>`;
  }
  if (!kev.length && !bx && type.state === 'pre') h += `<div class="card empty">El partido aún no ha empezado.</div>`;
  body.innerHTML = h;
  if (liveNow) { clearTimeout(state.sheetTimer); state.sheetTimer = setTimeout(() => { if (!sheet.classList.contains('hidden')) { delete cache[`${BASE}${lg}/summary?event=${evId}`]; openMatch(evId, lg); } }, 30000); }
}
/* ---------- selector de equipo favorito ---------- */
async function openFavPicker(lg) {
  lg = lg || FAV.league;
  const sheet = $('#sheet'), body = $('#sheetBody');
  sheet.classList.remove('hidden');
  const chips = `<div class="d-head"><div style="font-size:17px;font-weight:700">Elige tu equipo favorito</div></div>
    <div class="chips">${DOMESTIC.map(id => { const c = COMPS.find(x => x.id === id); return `<button class="chip ${id === lg ? 'active' : ''}" onclick="openFavPicker('${id}')">${compIcon(c)} ${esc(c.name)}</button>`; }).join('')}</div>`;
  body.innerHTML = chips + '<div class="loading">Cargando equipos…</div>';
  let d;
  try { d = await getJSON(`${BASE_ST}${lg}/standings`, 600000); } catch (e) { body.innerHTML = chips + errorBox(); return; }
  const entries = ((d.children || [])[0] || {}).standings ? d.children[0].standings.entries : [];
  const teams = entries.map(e => e.team).sort((a, b) => (a.displayName || '').localeCompare(b.displayName || '', 'es'));
  window.__favTeams = {}; teams.forEach(t => window.__favTeams[t.id] = { t, lg });
  body.innerHTML = chips + `<div class="team-grid">${teams.map(t => `<button class="team-pick ${String(t.id) === String(FAV.id) ? 'sel' : ''}" onclick="pickFav('${esc(t.id)}')">
    ${img(logoOf(t))}<span>${esc(t.shortDisplayName || t.displayName)}</span></button>`).join('')}</div>`;
  const a = body.querySelector('.chip.active'); if (a) a.scrollIntoView({ inline: 'center', block: 'nearest' });
}
function pickFav(id) {
  const x = window.__favTeams && window.__favTeams[id]; if (!x) return;
  FAV = { id: String(x.t.id), name: x.t.shortDisplayName || x.t.displayName, full: x.t.displayName, league: x.lg, logo: logoOf(x.t) };
  if (FAV.id === DEFAULT_FAV.id) FAV.full = DEFAULT_FAV.full;
  try { localStorage.setItem('fav', JSON.stringify(FAV)); } catch (e) { }
  closeSheet();
  state.tab = 'madrid'; localStorage.setItem('tab', 'madrid');
  window.scrollTo(0, 0); render(true);
}
window.openFavPicker = openFavPicker; window.pickFav = pickFav;

function closeSheet() { $('#sheet').classList.add('hidden'); clearTimeout(state.sheetTimer); }

/* ---------- navegación ---------- */
function render(force, silent) {
  if (force) Object.keys(cache).forEach(k => { if (!cache[k].perm && Date.now() - cache[k].t > 5000) delete cache[k]; });
  const id = ++state.renderId;
  clearInterval(state.countdown);
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === state.tab));
  const btn = $('#refreshBtn'); btn.classList.add('spin');
  const fn = state.tab === 'madrid' ? renderMadrid : state.tab === 'hoy' ? renderHoy : renderLigas;
  return Promise.resolve(fn(id, silent)).catch(e => { if (id === state.renderId) $('#view').innerHTML = errorBox(); })
    .finally(() => { if (id === state.renderId) btn.classList.remove('spin'); });
}
function goComp(c, mode) {
  state.tab = 'ligas'; state.comp = c; state.mode = mode || 'res'; state.weekOffset = 0;
  localStorage.setItem('tab', 'ligas'); localStorage.setItem('comp', c);
  window.scrollTo(0, 0); render();
}
window.goComp = goComp; window.render = render; window.jumpToMatches = jumpToMatches;

document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab],[data-comp],[data-mode],[data-wk],[data-rd],[data-ev],[data-close]');
  if (!t) return;
  if (t.dataset.close) return closeSheet();
  if (t.dataset.tab) { state.tab = t.dataset.tab; localStorage.setItem('tab', state.tab); window.scrollTo(0, 0); return render(); }
  if (t.dataset.comp) { state.comp = t.dataset.comp; state.weekOffset = 0; localStorage.setItem('comp', state.comp); return render(); }
  if (t.dataset.mode) { state.mode = t.dataset.mode; return render(); }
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
render();
loadLogos();
