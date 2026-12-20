'use strict';
/*
 * Calcula el número de jornada de cada partido a partir solo de fechas y equipos.
 * Regla: en cada jornada cada equipo juega una vez. Se reparten los partidos en orden
 * cronológico en la primera jornada en la que ambos equipos estén libres; los partidos
 * aplazados o adelantados (muy lejos de la fecha central de su jornada) se apartan,
 * se recalcula, y luego se colocan en la jornada en la que ambos equipos tienen hueco.
 *
 * matches: [{ id, t (ms), h (id local), a (id visitante) }]
 * devuelve: { [id]: número de jornada }
 */
(function (root) {
  const DAY = 864e5;

  function greedy(list) {
    const rounds = []; // { teams:Set, ts:[] }
    const out = {};
    list.forEach(m => {
      let r = 0;
      while (r < rounds.length && (rounds[r].teams.has(m.h) || rounds[r].teams.has(m.a))) r++;
      if (r === rounds.length) rounds.push({ teams: new Set(), ts: [] });
      rounds[r].teams.add(m.h); rounds[r].teams.add(m.a); rounds[r].ts.push(m.t);
      out[m.id] = r;
    });
    return { rounds, out };
  }
  const median = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

  function computeRounds(matches, opts) {
    const list = matches.slice().sort((x, y) => x.t - y.t || String(x.id).localeCompare(String(y.id)));
    if (!list.length) return {};
    const teamsAll = new Set(); list.forEach(m => { teamsAll.add(m.h); teamsAll.add(m.a); });
    const perRound = Math.floor(((opts && opts.teams) || teamsAll.size) / 2);
    // 1) bloques de días seguidos (se corta cuando hay al menos un día entero sin partidos)
    const dayOf = t => Math.floor((t + 6 * 3600e3) / DAY);   // día aprox. hora europea
    const blocks = []; let cur = null, lastDay = null;
    list.forEach(m => {
      const d = dayOf(m.t);
      if (!cur || d - lastDay >= 2) { cur = []; blocks.push(cur); }
      cur.push(m); lastDay = d;
    });
    // 2) dentro de cada bloque, separar jornadas (cada equipo una vez)
    const cand = [];
    blocks.forEach(b => { greedy(b).rounds.forEach(() => {}); const g = greedy(b); g.rounds.forEach((r, i) => cand.push({ teams: r.teams, ts: r.ts, ms: b.filter(m => g.out[m.id] === i) })); });
    cand.sort((x, y) => median(x.ts) - median(y.ts));
    // 3) jornadas "de verdad": con la mayoría de partidos; el resto son partidos sueltos
    const keep = cand.filter(r => r.ms.length >= Math.max(2, perRound * 0.6));
    const loose = []; cand.forEach(r => { if (!keep.includes(r)) loose.push(...r.ms); });
    const res = {};
    keep.forEach((r, i) => r.ms.forEach(m => res[m.id] = i + 1));
    const med = keep.map(r => median(r.ts));
    if (opts && opts.dropLoose) return res;
    loose.sort((x, y) => x.t - y.t).forEach(m => {
      let best = -1, bestD = Infinity, fallback = -1, fbD = Infinity;
      keep.forEach((r, i) => {
        const d = Math.abs(m.t - med[i]);
        if (!r.teams.has(m.h) && !r.teams.has(m.a)) { if (d < bestD) { bestD = d; best = i; } }
        if (d < fbD) { fbD = d; fallback = i; }
      });
      const i = best >= 0 ? best : fallback;
      if (i >= 0) { res[m.id] = i + 1; keep[i].teams.add(m.h); keep[i].teams.add(m.a); }
    });
    return res;
  }
  root.computeRoundsFromMatches = computeRounds;
  if (typeof module !== 'undefined') module.exports = computeRounds;
})(typeof window !== 'undefined' ? window : globalThis);
