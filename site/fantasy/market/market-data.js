/* The numbers of the Market page: popularity snapshots (branch market-data) + schedule -> one row per player and coach. Pure: no screen, no network.

   Round start = the tip-off of the round's first game. Round end = 2 hours after the tip-off of its last game played before the next round starts.
   The round shown = the next one to start; while a round is being played it stays, with its final values.
   Snapshots of a round = from the end of the previous round until its own start; its final value is the last one before the start.
   Base = the final value of the previous round, otherwise the round's first snapshot. Change = POP - base, in percentage points.            */
const AFTER_TIP = 2 * 3600e3;

/** Schedule -> [{number, start, end}] (ms), in the order the rounds start. */
export function rounds(schedule) {
  const tips = new Map();
  for (const g of schedule) if (Number.isFinite(Date.parse(g.date))) (tips.get(g.round) || tips.set(g.round, []).get(g.round)).push(Date.parse(g.date));
  const list = [...tips].map(([number, t]) => ({ number, start: Math.min(...t), tips: t })).sort((a, b) => a.start - b.start);
  return list.map(({ number, start, tips: t }, i) => ({ number, start, end: Math.max(...t.filter(x => x < (list[i + 1]?.start ?? Infinity))) + AFTER_TIP }));
}

/** The round on screen at `now`, with the window of its snapshots: { number, start, end, from, inPlay } or null (season over / no schedule). */
export function shownRound(schedule, now) {
  const list = rounds(schedule), i = list.findIndex(r => now < r.end);
  if (i < 0) return null;
  const r = list[i];
  return { ...r, from: i ? list[i - 1].end : -Infinity, inPlay: now >= r.start, previous: i ? { from: i > 1 ? list[i - 2].end : -Infinity, to: list[i - 1].start } : null };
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

/** -> null when there is nothing to show, else { round, updated, rows: [{fid, first, last, team, pos, pop, change, base, points}] }.
 *  pop / base.v / points[].v are percent; change is in points (null = no snapshot yet in this round). base = {t, v, previous}. */
export function market({ first, lines, players = {}, status, schedule }, now = Date.now()) {
  const all = states({ first, lines, status }), round = shownRound(schedule || [], now);
  if (!all.length || !round) return null;
  const current = within(all, round.from, round.start);
  const final = round.previous ? within(all, round.previous.from, round.previous.to).at(-1) : undefined;
  // who is on the list: the latest state of the round; a round without a snapshot shows the previous final (else the last state before it starts)
  const latest = current.at(-1) || final || all.filter(s => s.t < round.start).at(-1);
  if (!latest) return null;
  const rows = Object.entries(latest.popularity).map(([id, value]) => {
    const [firstName = '', lastName = '', team = null, pos = null] = players[id] || [];
    const points = current.filter(s => id in s.popularity).map(s => ({ t: s.t, v: percent(s.popularity[id]) }));
    const before = final && id in final.popularity ? { t: round.from, v: percent(final.popularity[id]), previous: true } : null;
    const base = points.length ? before || { ...points[0], previous: false } : null;
    const pop = percent(value);
    return { fid: Number(id), first: firstName, last: lastName, team, pos, pop, change: base ? Math.round((pop - base.v) * 10) / 10 : null, base, points };
  });
  return { round: { number: round.number, start: round.start, end: round.end, from: round.from, inPlay: round.inPlay }, updated: Date.parse(status?.lastSuccess) || all.at(-1).t, rows };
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
