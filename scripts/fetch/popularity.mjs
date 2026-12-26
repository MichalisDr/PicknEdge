// Records how the Fantasy popularity (share of teams that own each player / coach, 0-1) changes over time.
// Usage: FANTAKING_TOKEN=... node scripts/fetch/popularity.mjs --out <checkout of the market-data branch> [--season E2026]
// The backend gives only today's value (past matchdays answer with the same number), so the history is what this script stores.
//
// Files in <out> (timestamps are UTC, "md" is the matchday id):
//   first.json                  {t, md, number, popularity:{<fantasy id>:value}}  the first full snapshot, never rewritten
//   changes/<YYYY-MM-DD>.jsonl  one line {t, md, p:{<id>:value | null = left the list}} per check that saw a change or a new matchday
//   latest.json                 the current full state (same shape as first.json), rewritten only when something changed
//   players.json                {<id>:[first name, last name, team, position]}
//   status.json                 lastCheck, lastSuccess, tokenValid, error, matchday, players, days (the files in changes/), unmatched
// History = first.json, then the lines of status.days in order.
//
// Exit codes: 1 = a NEW failure (expired / missing token, or changed API shape): the run fails once, so it notifies once.
//             0 = everything else, also the same failure again and a temporary network / server error.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOST, LEAGUE, PER_PAGE, AuthError, ShapeError, bareToken, makeClient, mask, latestFile, snapshotDir, readSnapshot } from './fantasy.mjs';

export const configUrl = () => `${HOST}/api/v1/leagues/${LEAGUE}/config`;
export const listUrl = (list, matchday, page) => `${HOST}/api/v1/players-lists/${list}/matchdays/${matchday}/players?page=${page}&per_page=${PER_PAGE}&sort_by=popularity&sort_order=desc`;

const need = (cond, what) => { if (!cond) throw new ShapeError(`Fantasy API shape changed: ${what}`); };
const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The current matchday and every row of its players list. { md: null } when there is no current matchday. */
async function fetchPopularity(get) {
  const { json: config } = await get(configUrl());
  const list = config?.data?.current_players_list_id, md = config?.data?.current_matchday;
  if (md === null) return { md: null };
  need(Number.isInteger(list) && Number.isInteger(md?.id), 'config: current_players_list_id / current_matchday');
  const rows = [];
  let last = 1, total = 0;
  for (let page = 1; page <= last; page++) {
    const { json } = await get(listUrl(list, md.id, page));
    need(Array.isArray(json?.data) && Number.isInteger(json.meta?.last_page) && Number.isInteger(json.meta?.total), `list page ${page}: data / meta`);
    if (page === 1) { last = json.meta.last_page; total = json.meta.total; need(last <= 50, `${last} pages`); }
    rows.push(...json.data);
  }
  for (const p of rows) need(Number.isInteger(p.id) && typeof p.popularity === 'number' && p.popularity >= 0 && p.popularity <= 1, `player ${p.id}: popularity`);
  need(rows.length > 0 && rows.length === total && new Set(rows.map(p => p.id)).size === total, `${rows.length} rows, ${new Set(rows.map(p => p.id)).size} different ids, meta.total ${total}`);
  return { md, rows };
}

/** Ids of this list against the ids of the latest stored players/table (exact ids only). */
export function compareIds(rows, tableDir) {
  const file = latestFile(snapshotDir(tableDir, 'players', 'all'));
  if (!file) return null;
  const table = new Set(readSnapshot(file).pages.flatMap(p => p.data.players).map(p => p.id)), listed = new Set(rows.map(p => p.id));
  return { notInTable: [...listed].filter(id => !table.has(id)), tableOnly: [...table].filter(id => !listed.has(id)) };
}

export async function record({ out, tableDir, token, fetch: fetchFn, sleep, gapMs, now = new Date(), log = console.log }) {
  const t = now.toISOString().replace(/\.\d+Z$/, 'Z'), day = t.slice(0, 10);
  const path = name => join(out, name);
  const write = (name, value) => writeFileSync(path(name), JSON.stringify(value) + '\n');
  mkdirSync(path('changes'), { recursive: true });
  const before = readJson(path('status.json'), {});
  const status = { lastCheck: t, lastSuccess: null, tokenValid: null, error: null, matchday: null, players: 0, days: [], unmatched: null, ...before };
  status.lastCheck = t;
  const finish = (code, message) => { write('status.json', status); log(message); return code; };
  const authFail = why => {
    const first = status.tokenValid !== false;
    status.tokenValid = false; status.error = 'auth';
    return finish(first ? 1 : 0, `${first ? '::error::' : '::warning::'}${why} Nothing recorded: renew the repository secret FANTAKING_TOKEN.`);
  };
  if (!bareToken(token)) return authFail('FANTAKING_TOKEN is not set.');

  let got;
  try { got = await fetchPopularity(makeClient({ token, fetch: fetchFn, sleep, gapMs, log })); }
  catch (e) {
    if (e instanceof AuthError) return authFail(`The Fantasy backend rejected the token (${e.message}).`);
    const shape = e instanceof ShapeError, first = shape && status.error !== 'shape';
    status.error = shape ? 'shape' : 'network';
    return finish(first ? 1 : 0, `${first ? '::error::' : '::warning::'}${mask(e.message, token)}`);
  }
  Object.assign(status, { lastSuccess: t, error: null });
  if (!got.md) return finish(0, 'No current matchday: nothing to record.');
  status.tokenValid = true;

  const { md, rows } = got;
  const popularity = Object.fromEntries(rows.map(p => [p.id, p.popularity]).sort((a, b) => a[0] - b[0]));
  const players = Object.fromEntries(rows.map(p => [p.id, [p.first_name, p.last_name, p.team?.abbreviation ?? null, p.position?.name ?? null]]).sort((a, b) => a[0] - b[0]));
  if (!same(players, readJson(path('players.json'), null))) write('players.json', players);
  Object.assign(status, { matchday: { id: md.id, number: md.number }, players: rows.length, unmatched: compareIds(rows, tableDir) });
  if (status.unmatched) log(`ids not in players/table: ${status.unmatched.notInTable.join(',') || 'none'}; only in players/table: ${status.unmatched.tableOnly.join(',') || 'none'}`);

  const state = { t, md: md.id, number: md.number, popularity };
  const last = readJson(path('latest.json'), null);
  if (!last) {
    write('first.json', state); write('latest.json', state);
    return finish(0, `First snapshot: ${rows.length} entries, matchday ${md.number}.`);
  }
  const p = {};
  for (const [id, v] of Object.entries(popularity)) if (last.popularity[id] !== v) p[id] = v;
  for (const id of Object.keys(last.popularity)) if (!(id in popularity)) p[id] = null;
  const changed = Object.keys(p).length;
  if (!changed && last.md === md.id) return finish(0, 'No change.');
  appendFileSync(path(`changes/${day}.jsonl`), JSON.stringify({ t, md: md.id, p }) + '\n');
  if (!status.days.includes(day)) status.days = [...status.days, day];
  write('latest.json', state);
  return finish(0, `${changed} value(s) changed, matchday ${md.number}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
  const out = arg('out');
  if (!out) { console.error('Usage: node scripts/fetch/popularity.mjs --out <folder>'); process.exit(1); }
  const tableDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'raw', arg('season', 'E2026'), 'fantasy');
  process.exit(await record({ out, tableDir, token: process.env.FANTAKING_TOKEN }));
}
