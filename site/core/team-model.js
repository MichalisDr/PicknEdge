/* My Team, the logic with no screen: the shape of a team, formations and court slots, credits, edits and undo. Pure functions: a team is never
   changed in place, and an edit that changes nothing (or is not allowed) returns the same object.
   A team is { name, capText, formation, starters: [5], bench: [6] }; a slot holds a player id or null. bench[0] is the 6th man, bench[5] the coach.
   A formation counts guards-forwards-centres from the bottom of the court upward; the starters are stored in that order. */
export const MAX_TEAMS = 2;
export const FORMATIONS = ['2-2-1', '2-1-2', '1-2-2', '1-3-1', '3-1-1'];
export const STARTERS = 5;
export const BENCH = 6;
export const SIXTH_MAN = 0;
export const COACH = 5;
export const UNDO_LIMIT = 20;
export const DEFAULT_CAP = '115.6';
export const POSITIONS = ['G', 'F', 'C'];
/** The roster rule: a team is always 4 guards, 4 forwards and 2 centres (10 players), plus a coach. */
export const ROSTER = { G: 4, F: 4, C: 2 };

export const emptyTeam = (name, formation = FORMATIONS[0], capText = DEFAULT_CAP) => ({ name, capText, formation, starters: Array(STARTERS).fill(null), bench: Array(BENCH).fill(null) });
export const defaultTeams = () => [emptyTeam('Team 1', '2-1-2', DEFAULT_CAP), emptyTeam('Team 2', '2-2-1', '100')];

/** The position of each starter index of a formation, e.g. '2-1-2' -> ['G', 'G', 'F', 'C', 'C']. */
export function positionsOf(formation) {
  if (!FORMATIONS.includes(formation)) throw new Error('unknown formation ' + formation);
  return formation.split('-').flatMap((n, i) => Array(Number(n)).fill(POSITIONS[i]));
}

const count = (list, position) => list.filter(p => p === position).length;

/** The bench rule: the position of each bench slot (6th man, bench 1 to 4) of a formation is what the starters leave of the roster. The 6th man is a
    guard; bench slots 1 and 3 take forwards while any are left; the other slots take the rest in slot order, guards first, then centres, then forwards.
    '2-1-2' -> ['G', 'F', 'G', 'F', 'F']. */
export function benchRule(formation) {
  const starters = positionsOf(formation), left = Object.fromEntries(POSITIONS.map(p => [p, ROSTER[p] - count(starters, p)]));
  const bench = Array(COACH).fill(null);
  const take = (i, p) => { if (bench[i] === null && left[p] > 0) { bench[i] = p; left[p] -= 1; } };
  take(SIXTH_MAN, 'G');
  [1, 3].forEach(i => take(i, 'F'));
  for (let i = 0; i < COACH; i += 1) ['G', 'C', 'F'].forEach(p => take(i, p));
  return bench;
}
/* The bench positions of every formation. A row written in BENCH_ROWS replaces the rule's row for that formation (one place to change a row);
   e.g. '2-2-1': ['G', 'F', 'G', 'F', 'C']. The 2-2-1 and 1-3-1 rows are the rule's until there is an official screenshot for them. */
const BENCH_ROWS = {};
const BENCH_POSITIONS = Object.fromEntries(FORMATIONS.map(f => [f, BENCH_ROWS[f] ?? benchRule(f)]));
/** The position of each bench slot but the coach: [6th man, bench 1, bench 2, bench 3, bench 4]. */
export const benchPositions = formation => {
  if (!FORMATIONS.includes(formation)) throw new Error('unknown formation ' + formation);
  return [...BENCH_POSITIONS[formation]];
};
/** The position a slot takes ('G' | 'F' | 'C'), or null for the coach. */
export const slotPosition = (formation, area, index) => (area === 'starters' ? positionsOf(formation)[index] ?? null : benchPositions(formation)[index] ?? null);

/** The rows of the court from the top (by the basket) to the bottom: centres, forwards, guards; each with its starter indexes. */
export function slotRows(formation) {
  const positions = positionsOf(formation);
  return [...POSITIONS].reverse().map(position => ({ position, indexes: positions.flatMap((p, i) => (p === position ? [i] : [])) }));
}

/** Another formation re-arranges every player but the coach. A player's position is posOf(id), else the position of the slot they are in. The starters
    keep a starter slot of their position, in order, up to the new count; the others (the starters over the count, then the bench, in order) go to the
    bench slots of their position, and what is still left fills the empty starter slots of its position. A position never has more players than its
    total, so a full team is only re-arranged; a player who finds no slot of their position leaves the team (Undo brings them back). */
export function setFormation(team, formation, posOf = () => null) {
  if (formation === team.formation || !FORMATIONS.includes(formation)) return team;
  const position = (area, i) => { const id = team[area][i]; return ['G', 'F', 'C'].includes(posOf(id)) ? posOf(id) : slotPosition(team.formation, area, i); };
  const starterQueue = Object.fromEntries(POSITIONS.map(p => [p, []])), rest = Object.fromEntries(POSITIONS.map(p => [p, []]));
  team.starters.forEach((id, i) => { if (id) starterQueue[position('starters', i)]?.push(id); });
  const starters = positionsOf(formation).map(p => starterQueue[p].shift() ?? null);
  POSITIONS.forEach(p => rest[p].push(...starterQueue[p]));
  team.bench.slice(0, COACH).forEach((id, i) => { if (id) rest[position('bench', i)]?.push(id); });
  const bench = benchPositions(formation).map(p => rest[p].shift() ?? null);
  const filled = starters.map((id, i) => id ?? rest[positionsOf(formation)[i]].shift() ?? null);
  return { ...team, formation, starters: filled, bench: [...bench, team.bench[COACH]] };
}

/** Every id of the team (starters, bench and coach). */
export const idsOf = team => [...team.starters, ...team.bench].filter(Boolean);

const isId = v => typeof v === 'string' && v !== '';

/** Put a player in a slot (area: 'starters' | 'bench'), or empty it with null. A player is in a team at most once. */
export function setPlayer(team, area, index, id) {
  if (area !== 'starters' && area !== 'bench') return team;
  const slots = team[area];
  if (!Number.isInteger(index) || index < 0 || index >= slots.length || slots[index] === id) return team;
  if (id !== null && (!isId(id) || idsOf(team).includes(id))) return team;
  return { ...team, [area]: slots.map((v, i) => (i === index ? id : v)) };
}

/** Take a player out of the team, wherever they are. */
export function removePlayer(team, id) {
  for (const area of ['starters', 'bench']) { const i = team[area].indexOf(id); if (id && i >= 0) return setPlayer(team, area, i, null); }
  return team;
}

/** Empty every slot (starters, bench and coach); the name, formation and cap stay. */
export const clearPlayers = team => (idsOf(team).length ? { ...team, starters: Array(STARTERS).fill(null), bench: Array(BENCH).fill(null) } : team);

/** A new name (trimmed). An empty name keeps the old one. */
export function setName(team, name) {
  const next = String(name ?? '').trim();
  return !next || next === team.name ? team : { ...team, name: next };
}

const decimal = text => String(text ?? '').trim().replace(',', '.');

/** The cap as a number, or null when the text is not a positive number. A decimal comma is accepted. */
export function parseCap(text) {
  const s = decimal(text), n = /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** A new cap. A text that is not a positive number keeps the old one. */
export function setCap(team, text) {
  if (parseCap(text) === null) return team;
  const capText = decimal(text);
  return capText === team.capText ? team : { ...team, capText };
}

const round2 = n => Math.round(n * 100) / 100;

/**
 * The credits of a team. The cap is soft: going over is reported, never blocked. The coach is not counted.
 * crOf(id) -> number | null. A player without a number adds nothing and is counted in `missing`.
 * Returns { used, cap, left, over, isOver, missing }.
 */
export function credits(team, crOf) {
  const values = [...team.starters, ...team.bench.slice(0, COACH)].filter(Boolean).map(crOf);
  const known = values.filter(v => Number.isFinite(v));
  const used = round2(known.reduce((a, b) => a + b, 0)), cap = parseCap(team.capText);
  const diff = cap === null ? 0 : round2(cap - used);
  return { used, cap, left: cap === null ? null : Math.max(0, diff), over: Math.max(0, -diff), isOver: diff < 0, missing: values.length - known.length };
}

/** What is left of the cap: the cap minus the credits used (below 0 when the team is over it), or null without a cap. */
export function remainingCredits(team, crOf) {
  const c = credits(team, crOf);
  return c.cap === null ? null : round2(c.cap - c.used);
}

/**
 * The team's Value: the sum of PIR over the sum of credits of the players that have a value (the others are left out of both sums; the coach is not
 * counted). valueOf(id), pirOf(id), crOf(id) -> number | null. null when no player has one.
 */
export function teamValue(team, { valueOf, pirOf, crOf }) {
  const ids = [...team.starters, ...team.bench.slice(0, COACH)].filter(Boolean)
    .filter(id => Number.isFinite(valueOf(id)) && Number.isFinite(pirOf(id)) && Number.isFinite(crOf(id)));
  const pir = ids.reduce((a, id) => a + pirOf(id), 0), cr = ids.reduce((a, id) => a + crOf(id), 0);
  return ids.length && cr > 0 ? pir / cr : null;
}

/** The players of a team: starters, 6th man and bench (not the coach). */
export const playerCount = team => [...team.starters, ...team.bench.slice(0, COACH)].filter(Boolean).length;

/** The name of a new team: "Team N", the lowest N no other team has. */
export function nextTeamName(teams) {
  const names = new Set(teams.map(t => t.name));
  let n = 1;
  while (names.has(`Team ${n}`)) n += 1;
  return `Team ${n}`;
}

/* Undo: an entry is { team, history }, the history holding the teams before the last UNDO_LIMIT changes, oldest first. */
export const startHistory = team => ({ team, history: [] });
export const change = (entry, team) => (team === entry.team ? entry : { team, history: [...entry.history, entry.team].slice(-UNDO_LIMIT) });
export const undo = entry => (entry.history.length ? { team: entry.history.at(-1), history: entry.history.slice(0, -1) } : entry);

/** A valid team made of whatever was read: each field that is not valid takes the fallback's value; a bad or repeated id leaves its slot empty. */
export function cleanTeam(raw, fallback) {
  const r = raw && typeof raw === 'object' ? raw : {}, seen = new Set();
  const slots = (list, length) => Array.from({ length }, (_, i) => {
    const id = Array.isArray(list) ? list[i] : null;
    if (!isId(id) || seen.has(id)) return null;
    seen.add(id);
    return id;
  });
  return {
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : fallback.name,
    capText: typeof r.capText === 'string' && parseCap(r.capText) !== null ? decimal(r.capText) : fallback.capText,
    formation: FORMATIONS.includes(r.formation) ? r.formation : fallback.formation,
    starters: slots(r.starters, STARTERS),
    bench: slots(r.bench, BENCH),
  };
}

/** The teams that were read, each made valid, at most MAX_TEAMS (a team can be deleted, so there may be fewer, or none). What is not a list gives the
    default teams. */
export const cleanTeams = raw => (Array.isArray(raw)
  ? raw.slice(0, MAX_TEAMS).map((team, i) => cleanTeam(team, defaultTeams()[i] ?? emptyTeam(`Team ${i + 1}`)))
  : defaultTeams());
