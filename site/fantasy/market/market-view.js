/* Markup of the Market page: title row, toolbar, the Rising / Falling tables and the full table. The three tables are the Players table's own frame,
   header, name cell and cells (theme/fantasy/table.css); only what differs is in theme/fantasy/market.css. Takes the model of market-page.js. */
import * as Windows from '../../core/windows.js';
import { esc } from '../../core/html.js';
import { searchFieldHtml } from '../tables/table-toolbar.js';
import { playerNameCellHtml } from '../tables/table-name-cell.js';
import { MOVE } from './market-data.js';

const T = 'fantasy.stat-table.';
export const POSITIONS = ['G', 'F', 'C', 'HC'];
export const NO_DATA = 'No popularity data yet.';

/* "‹ Round 20 ›" beside the title: the card's arrow buttons; off when there is no round with checks on that side. */
const arrow = (number, key, label, sign) => `<button type="button" class="fw-next" data-fkey="round-${key}" aria-label="${label}"${number === null ? ' disabled' : ` data-round="${number}"`}>${sign}</button>`;
export const roundsHtml = r => `<div data-part="fantasy.market.rounds">${arrow(r.older, 'older', 'Previous round', '‹')}<span>Round ${r.number}</span>${arrow(r.newer, 'newer', 'Next round', '›')}</div>`;

const titleRow = (status, rounds) => `<div data-part="${T}title-row"><h1 data-part="${T}heading-title">Market</h1>${rounds ? roundsHtml(rounds) : ''}${status ? `<span data-part="fantasy.market.status">${esc(status)}</span>` : ''}</div>`;

/** The page with one message instead of its content (loading, no data). */
export const messageHtml = message => `<section class="fantasy-stats fw-workbench mk-page">${titleRow('')}<p class="fw-empty" role="status">${esc(message)}</p></section>`;

/* The Players toolbar row: the windows at the left, then the position buttons (with HC) and the search. No Filters. */
const toolbar = state => `<div data-part="${T}players-toolbar">
  <div role="group" aria-label="Sample window" data-part="${T}players-window-buttons">${Windows.buttons(state)}</div>
  <div role="group" aria-label="Player position" data-part="${T}players-position-buttons">${POSITIONS.map(v => `<button data-position="${v}" data-fkey="pos-${v}" aria-pressed="${state.position.includes(v)}">${v}</button>`).join('')}</div>
  <div data-part="${T}players-search-group">${searchFieldHtml('Find player', state.query)}</div>
</div>`;

export const signed = v => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(1);
/** Green from +0.2, red from -0.2, normal text in between. */
export const tone = change => (change === null ? 'flat' : change >= MOVE ? 'up' : change <= -MOVE ? 'down' : 'flat');
export const toneClass = change => ({ up: ' good', down: ' bad', flat: '' })[tone(change)];

/* The player's whole line, as in the pop-out: horizontal = the time trades were open, vertical = his own range, never less than 1 point. */
export function trendSvg(row) {
  if (!row.points.length) return '—';
  const points = row.points;
  const t0 = points[0].o, span = points.at(-1).o - t0, values = points.map(p => p.v);
  const lo = Math.min(...values), hi = Math.max(...values), range = Math.max(hi - lo, 1), floor = (lo + hi - range) / 2;
  const xy = points.map(p => [span ? 2 + 52 * (p.o - t0) / span : 54, 14 - 12 * (p.v - floor) / range].map(n => n.toFixed(1)));
  const [x, y] = xy.at(-1);
  return `<svg data-part="fantasy.market.trend" data-tone="${tone(row.change)}" viewBox="0 0 56 16" aria-hidden="true"><polyline points="${xy.join(' ')}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x}" cy="${y}" r="2" fill="currentColor"/></svg>`;
}

const value = inner => `<span class="fw-cell"><span class="fw-v">${inner}</span></span>`;
const CELLS = {
  pop: (r, ranks) => `<span class="fw-cell"><span class="fw-v">${r.pop.toFixed(1)}%</span><i class="fw-rk">#${ranks.get(r.fid)}</i></span>`,
  change: r => `<span class="fw-cell"><span class="fw-v${toneClass(r.change)}">${r.change === null ? '—' : signed(r.change)}</span></span>`,
  trend: r => value(trendSvg(r)),
  pir: r => value(esc(r.pirText)),
};
const LABELS = { pop: 'POP %', change: 'Change', trend: 'Trend', pir: 'PIR' };
const SORTABLE = ['pop', 'change', 'pir'];

/* One table. sort: the full table's {key, dir} (its headers sort); null = Rising / Falling, not sortable. */
function table({ title, columns, rows, model, sort, empty }) {
  const arrow = dir => (dir === 'asc' ? 'ascending' : 'descending');
  const fx = [['cr', 'Cr', 'Sort by credits', 'cr-box'], ['value', 'Value', 'Sort by value', 'value-chip']].map(([key, text, aria, box]) => {
    if (!sort) return `<span class="fw-hs fw-hs-${box}">${text}</span>`;
    const on = sort.key === key;
    return `<button type="button" class="fw-hs fw-hs-${box}" data-sort="${key}" data-fkey="sort-${key}" aria-label="${aria}"${on ? ' data-on' : ''}>${text}${on ? `<span aria-hidden="true"> ${sort.dir === 'asc' ? '\u25B4' : '\u25BE'}</span>` : ''}</button>`;
  }).join('');
  const sorted = c => (sort?.key === c ? ' fw-sorted' : '');
  const head = columns.map(c => {
    const can = sort && SORTABLE.includes(c);
    return `<th class="fw-n${sorted(c)}"${can ? ` aria-sort="${sort.key === c ? arrow(sort.dir) : 'none'}"` : ''}>${can ? `<button data-sort="${c}" data-fkey="sort-${c}">${LABELS[c]}</button>` : LABELS[c]}</th>`;
  }).join('');
  const body = rows.map(r => `<tr data-fid="${r.fid}"><th>${playerNameCellHtml(r.cell, model.roster, r.info)}</th>${columns.map(c => `<td class="fw-n${sorted(c)}">${CELLS[c](r, model.ranks)}</td>`).join('')}</tr>`).join('')
    || `<tr><td class="mk-empty" colspan="${columns.length + 1}">${esc(empty)}</td></tr>`;
  const fxSort = sort && (sort.key === 'cr' || sort.key === 'value');
  return `<div class="fw-table-wrap"><table class="fw-t"><colgroup><col class="mk-col-player">${columns.map(() => '<col>').join('')}</colgroup>
    <thead><tr><th${fxSort ? ` aria-sort="${arrow(sort.dir)}"` : ''}><div class="fw-ph"><span>${title}</span><span class="fw-ph-sorts">${fx}</span></div></th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function pageHtml(state, model) {
  const small = (title, rows) => table({ title, columns: ['pop', 'change'], rows, model, sort: null, empty: 'No clear moves yet.' });
  return `<section class="fantasy-stats fw-workbench mk-page">${titleRow(model.status, model.rounds)}${toolbar(state)}
    <div data-part="fantasy.market.movers">${small('Rising', model.rising)}${small('Falling', model.falling)}</div>
    ${table({ title: 'Player', columns: ['pop', 'change', 'trend', 'pir'], rows: model.rows, model, sort: { key: state.sort, dir: state.dir }, empty: 'No matching players' })}
  </section>`;
}
