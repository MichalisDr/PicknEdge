/* The Market page (#fantasy/market): popularity of every player and head coach while teams are prepared for the next round. Loads the snapshots of the
   branch market-data once per visit, joins them with the site's data through market-ids.json, and redraws on the toolbar, search, sort
   and the round arrows.
   Filters and search only change what is shown. */
import { Data } from '../../core/data.js';
import * as Windows from '../../core/windows.js';
import * as TM from '../../core/table-model.js';
import { loadIcons } from '../../core/icons.js';
import { VENUE_ICONS } from '../../core/venue.js';
import { TEAMS } from '../../assets/teams.js';
import { teamCode } from '../../core/teams.js';
import { esc } from '../../core/html.js';
import { loadMarket } from './market-feed.js';
import { market, popRanks, movers } from './market-data.js';
import { pageHtml, messageHtml, NO_DATA, signed, tone, toneClass } from './market-view.js';
import { openChart } from './market-chart.js';

const state = { win: 'season', position: [], query: '', sort: 'pop', dir: 'desc', round: null };   // round: null = the default one
const POS = { Guard: 'G', Forward: 'F', Center: 'C', 'Head Coach': 'HC' };
let host = null, drawId = 0, source = null, shown = null;

const when = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(' at ', ', ');

/* Snapshots, ids and the site data, read once per visit. */
async function load() {
  const [feed, schedule, roster, ids] = await Promise.all([
    loadMarket(), Data.schedule(), Data.roster(), Data.marketIds().catch(() => ({ players: {}, coaches: {} })), loadIcons(['search', ...VENUE_ICONS]), Data.metrics()]);
  return { feed: { ...feed, schedule }, roster, ids };
}

/** The text at the right of the title, for the round on screen. */
export function statusText({ round, next, past, updated, checked }, time = when) {
  if (past) return `Round ${round.number} final · last check ${time(checked)}`;
  const head = `Updated ${time(updated)} · Round ${round.number} `;
  if (!round.finished) return head + (round.inPlay ? 'in play' : 'starts ' + time(round.start));
  return head + 'final' + (next ? ` · Round ${next.number} ${next.started ? 'in play' : 'starts ' + time(next.start)}` : '');
}

/* One row of the page for one entry of the Fantasy list; an unmatched one keeps his Fantasy name, team, position and credits. */
export function describe(entry, { roster, ids }, view, nextOf) {
  const coach = entry.pos === 'Head Coach';
  const id = coach ? ids.coaches[entry.fid]?.id : ids.players[entry.fid];
  const ours = id ? (coach ? roster.coaches : roster.players)[id] : null;
  const team = ours?.team ?? TEAMS.find(t => t.code === entry.team)?.feed ?? entry.team;
  const pos = coach ? 'HC' : ours?.pos || POS[entry.pos] || '';
  const full = ours?.name || `${entry.first} ${entry.last}`.trim();
  const key = ours ? id : 'fantasy-' + entry.fid;
  const fx = !coach && ours ? Data.fantasyInfo(id, state.win) : null;
  const cr = coach ? ids.coaches[entry.fid]?.cr : ours ? fx?.cr : ids.credits?.[entry.fid];
  const figure = Number.isFinite(fx?.value) ? fx.value : null;
  const pir = !coach && ours ? view.get(id, 'pir')?.value : null;
  return {
    ...entry, key, card: !coach && ours ? id : null, pos, name: full, team, cr: Number.isFinite(cr) ? cr : null, value: figure, pir: Number.isFinite(pir) ? pir : null,
    pirText: Number.isFinite(pir) ? Data.formatMetric('pir', pir) : '—',
    entryNames: ours ? { first: ours.first, last: ours.last } : { first: entry.first, last: entry.last },
    cell: { id: key, name: full, full, team, pos, next: nextOf.get(team) || null },
    info: { cr: Number.isFinite(cr) ? cr.toFixed(1) : '—', value: figure ?? NaN, valueSeries: fx?.valueSeries },   // CR and Value keep their place with "—"
    search: `${full} ${roster.teams[team] || team} ${teamCode(roster, team)}`.toLowerCase(),
  };
}

async function draw() {
  if (!host?.isConnected) return;
  /* stale after a newer draw, or once another page has replaced this one */
  const mine = ++drawId, page = host.firstElementChild;
  const stale = () => mine !== drawId || !page?.isConnected;
  let html;
  try {
    const data = await source;
    const numbers = market(data.feed, Date.now(), state.round);
    if (!numbers) html = messageHtml(NO_DATA);
    else {
      const view = await Windows.view('players', state);
      const teams = Object.keys(data.roster.teams);
      const nextOf = new Map(await Promise.all(teams.map(async t => [t, await Data.nextGame(t).catch(() => null)])));
      if (stale()) return;
      const all = numbers.rows.map(e => describe(e, data, view, nextOf));
      const roster = { ...data.roster, players: Object.fromEntries(all.map(r => [r.key, r.entryNames])) };
      const chosen = all.filter(r => !state.position.length || state.position.includes(r.pos));
      const ranks = popRanks(chosen), byFid = new Map(chosen.map(r => [r.fid, r])), q = state.query.trim().toLowerCase();
      const found = chosen.filter(r => !q || r.search.includes(q)).sort((a, b) => b.pop - a.pop || a.name.localeCompare(b.name));
      const order = TM.order(found.map(r => r.fid), fid => byFid.get(fid)[state.sort], state.dir);
      const move = movers(chosen), { round, line, older, newer } = numbers;
      shown = { byFid, ranks, line, roster: data.roster };
      html = pageHtml(state, {
        roster, ranks, rising: move.rising, falling: move.falling, rows: order.map(fid => byFid.get(fid)),
        status: statusText(numbers), rounds: { number: round.number, older, newer },
      });
    }
  } catch (e) {
    console.warn('market: ' + e.message);
    html = messageHtml(NO_DATA);
  }
  if (stale()) return;
  const active = document.activeElement, keep = active?.dataset?.fkey, typing = active?.type === 'search' && host.contains(active);
  host.innerHTML = html;
  let kept = keep && host.querySelector(`[data-fkey="${keep}"]`);
  if (kept?.disabled) kept = host.querySelector('[data-round]');   // the arrow that reached the last round: the other one takes the focus
  kept?.focus({ preventScroll: true });
  wire(typing);
}

/* The name in the chart's header: the player card with the page's window. Closing it puts the focus back on the row without moving the page. */
export function openCardOf(row, win, name, open) {
  open('players', row.card, { win, previous: { focus: () => name?.focus({ preventScroll: true }) } });
}

/* A click anywhere on a row of the three tables opens its chart (never the player card); Enter on the name does the same. */
function openRow(tr) {
  const r = shown.byFid.get(Number(tr.dataset.fid)), next = r.cell.next, name = tr.querySelector('.fw-name');
  openChart(r, {
    line: shown.line, rank: shown.ranks.get(r.fid), code: teamCode(shown.roster, r.team) || '', opp: next ? esc(teamCode(shown.roster, next.opp)) : null, home: next?.home,
    changeText: r.change === null ? '—' : signed(r.change), tone: tone(r.change), toneClass: toneClass(r.change), when,
    card: r.card ? async () => openCardOf(r, state.win, name, (await import('../cards/card.js')).open) : null,
  }, name);
}

function wire(typing) {
  host.querySelectorAll('tr[data-fid]').forEach(tr => { tr.onclick = () => openRow(tr); });
  Windows.wire(host, state, draw);
  host.querySelectorAll('[data-round]').forEach(b => { b.onclick = () => { state.round = Number(b.dataset.round); draw(); }; });
  host.querySelectorAll('[data-window]').forEach(b => { b.dataset.fkey = 'win-' + b.dataset.window; });
  host.querySelectorAll('[data-position]').forEach(b => { b.onclick = () => { const p = b.dataset.position; state.position = state.position.includes(p) ? state.position.filter(x => x !== p) : [...state.position, p]; draw(); }; });
  host.querySelectorAll('[data-sort]').forEach(b => { b.onclick = () => { const key = b.dataset.sort; state.dir = state.sort === key && state.dir === 'desc' ? 'asc' : 'desc'; state.sort = key; draw(); }; });
  const search = host.querySelector('input[type=search]');
  if (!search) return;
  search.oninput = () => { state.query = search.value; draw(); };
  if (typing) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
}

export function mount(target) {
  host = target;
  state.round = null;
  host.innerHTML = messageHtml('Loading data…');
  source = load();
  source.catch(() => {});   // reported by draw()
  draw();
}
