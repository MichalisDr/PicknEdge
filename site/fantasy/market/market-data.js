/* The numbers of the Market page: popularity snapshots (branch market-data) + schedule -> one row per player and coach. Pure: no screen, no network.

   Round start = the tip-off of the round's first game. Round end = 2 hours after the tip-off of its last game played before the next round starts.
   Trades are closed from a round's start to its end. Snapshots of a round = from the end of the previous round to its own end; its final value is the last one.
   The round shown = the newest one in which something moved: 0.2 or more, for any player or coach, from what stood when the previous round ended.
   So a finished round stays on screen until the next one really moves. Any round with snapshots can be opened too.
   Base = the final value of the previous round, otherwise the round's first snapshot. Change = POP - base, in percentage points.
   The line of a player = every check since the first one, across rounds, on an axis of open time only: the closed time is cut out, and each round's line ends
   at its start with its final value, where the next one continues. A locked round's line stops there.                                                        */
const AFTER_TIP = 2 * 3600e3;

/** Schedule -> [{number, start, end}] (ms), in the order the rounds start. */
export function rounds(schedule) {
  const tips = new Map();
  for (const g of schedule) if (Number.isFinite(Date.parse(g.date))) (tips.get(g.round) || tips.set(g.round, []).get(g.round)).push(Date.parse(g.date));
  const list = [...tips].map(([number, t]) => ({ number, start: Math.min(...t), tips: t })).sort((a, b) => a.start - b.start);
  return list.map(({ number, start, tips: t }, i) => ({ number, start, end: Math.max(...t.filter(x => x < (list[i + 1]?.start ?? Infinity))) + AFTER_TIP }));
}

/** first.json + the change lines + status.json -> every known check, oldest first: [{t, popularity}] (popularity = id -> 0..1, the full state). */
export function states({ first, lines = [], status }) {
  if (!first?.popularity) return [];
  const t0 = Date.parse(first.t), out = [{ t: t0, popularity: { ...first.popularity } }];
  for (const line of [...lines].sort((a, b) => Date.parse(a.t) - Date.parse(b.t))) {
    const t = Date.parse(line.t), popularity = { ...out.at(-1).popularity };
    if (!(t > t0)) continue;
    for (const [id, v] of Object.entries(line.p)) if (v === null) delete popularity[id]; else popularity[id] = v;
    out.push({ t, popularity });
  }
  const checked = Date.parse(status?.lastSuccess);                // a check that found no change is only here: the latest state holds at that time too
  if (checked > out.at(-1).t) out.push({ t: checked, popularity: out.at(-1).popularity });
  return out;
}

const percent = v => Math.round(v * 1000) / 10;                   // 3 decimals stored -> one decimal in percent
const within = (list, from, to) => list.filter(s => s.t >= from && s.t < to);

/** The place of `t` on the axis without the closed time: `closed` = [[start, end]] in order; any time inside one of them sits at its start. */
export const openTime = (t, closed) => closed.reduce((out, [start, end]) => out - Math.max(0, Math.min(t, end) - start), t);

/* Did anything move by 0.2 or more in these checks, from the values of `before`? (Stored values are fractions: 0.002 = 0.2.) */
const moved = (checks, before) => checks.some(s => Object.entries(s.popularity).some(([id, v]) => id in before && Math.round(Math.abs(v - before[id]) * 1000) >= MOVE * 10));

/** `number` = the round to show; without it (or without checks in it) the default one.
 *  -> null when there is nothing to show, else { round, next, older, newer, past, updated, checked, line: {from, to, marks}, rows: [{fid, first, last, team, pos,
 *  pop, change, base, points}] }. pop / base.v / points[].v are percent; change is in points (null = no snapshot in this round). base = {t, v, previous}.
 *  points[] = {t: time of the check, o: its place on the axis, v}. older / newer = the numbers of the neighbouring rounds with checks (or null);
 *  checked = the last check of the round; line = the axis: {from, to} in open time, {start, end} the same as times, the closed intervals and the round marks. */
export function market({ first, lines, players = {}, status, schedule }, now = Date.now(), number = null) {
  const all = states({ first, lines, status }), list = rounds(schedule || []);
  if (!all.length || !list.length) return null;
  const from = i => (i ? list[i - 1].end : -Infinity), checks = i => within(all, from(i), list[i].end);
  const recorded = list.map((r, i) => i).filter(i => from(i) < now && checks(i).length);
  const usual = recorded.findLast((i, n) => !n || moved(checks(i), all.findLast(s => s.t < from(i)).popularity)) ?? list.findIndex(r => now < r.end);
  if (usual < 0) return null;
  const i = recorded.find(x => list[x].number === number) ?? usual, round = list[i], past = i < usual;
  const current = checks(i), final = i ? checks(i - 1).at(-1) : undefined;
  // who is on the list: the latest state of the round; a round without a snapshot shows the previous final (else the last state before it starts)
  const latest = current.at(-1) || final || all.findLast(s => s.t < round.start);
  if (!latest) return null;
  // the line: the checks made while trades were open, plus for every locked round its final value at its start
  const locked = now >= round.start, closed = list.filter(r => r.start <= now).map(r => [r.start, r.end]);
  const edge = locked ? round.start : current.at(-1)?.t ?? all.at(-1).t;
  const marks = list.filter(r => r.start > all[0].t && r.start <= edge);
  const line = [
    ...all.filter(s => s.t <= edge && !closed.some(([start, end]) => s.t >= start && s.t < end)).map(s => ({ ...s, at: s.t })),
    ...marks.map(r => ({ ...all.findLast(s => s.t < r.end), at: r.start })),
  ].map(s => ({ ...s, o: openTime(s.at, closed) })).sort((a, b) => a.o - b.o || a.t - b.t);
  const rows = Object.entries(latest.popularity).map(([id, value]) => {
    const [firstName = '', lastName = '', team = null, pos = null] = players[id] || [];
    const own = current.find(s => id in s.popularity);
    const before = final && id in final.popularity ? { t: from(i), v: percent(final.popularity[id]), previous: true } : null;
    const base = own ? before || { t: own.t, v: percent(own.popularity[id]), previous: false } : null;
    const points = line.filter(s => id in s.popularity).map(s => ({ t: s.t, o: s.o, v: percent(s.popularity[id]) }));
    const pop = percent(value);
    return { fid: Number(id), first: firstName, last: lastName, team, pos, pop, change: base ? Math.round((pop - base.v) * 10) / 10 : null, base, points };
  });
  const next = list[i + 1], older = recorded.findLast(x => x < i), newer = recorded.find(x => x > i);
  return {
    round: { number: round.number, start: round.start, end: round.end, inPlay: now >= round.start && now < round.end, finished: now >= round.end },
    next: next ? { number: next.number, start: next.start, started: now >= next.start } : null,
    older: list[older]?.number ?? null, newer: list[newer]?.number ?? null, past,
    updated: Date.parse(status?.lastSuccess) || all.at(-1).t, checked: current.at(-1)?.t ?? null,
    line: { from: openTime(all[0].t, closed), to: openTime(edge, closed), start: all[0].t, end: edge, closed, marks: marks.map(r => ({ number: r.number, o: openTime(r.start, closed) })) },
    rows,
  };
}

/** Rank by POP among the given rows (equal POP = equal rank): Map fid -> 1-based. */
export function popRanks(rows) {
  const sorted = [...rows].sort((a, b) => b.pop - a.pop), out = new Map();
  sorted.forEach((r, i) => out.set(r.fid, i && r.pop === sorted[i - 1].pop ? out.get(sorted[i - 1].fid) : i + 1));
  return out;
}

/** Rising / Falling: moves of 0.2 or more, largest first, ties by higher POP, up to `n` each. */
export const MOVE = 0.2;
export function movers(rows, n = 5) {
  const pick = sign => rows.filter(r => r.change !== null && sign * r.change >= MOVE).sort((a, b) => sign * (b.change - a.change) || b.pop - a.pop).slice(0, n);
  return { rising: pick(1), falling: pick(-1) };
}
