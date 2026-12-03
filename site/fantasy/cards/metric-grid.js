import { esc } from '../../core/html.js';
import { teamRank } from './card-data.js';

/* The stats block of a card (class .sb): what it shows is all in config/layout.json (hero, low slot, sections of cells); this file turns that into markup and
   gives every cell its place for the wide layout (--r row, --c column of the right area); the mid and narrow layouts flow in DOM order (theme/fantasy/stats-block.css).
   A cell is the button of a metric: data-metric opens its trend below the block, aria-pressed marks the selected one. */
const PER_ROW = 4, MISSING = '–';
let layoutPromise = null;
const layoutFile = () => layoutPromise || (layoutPromise = fetch(new URL('../../config/layout.json', import.meta.url)).then(r => { if (!r.ok) throw new Error('layout.json ' + r.status); return r.json(); }));

function cellHtml(id, cell, view, byId, sel, players, place = '', cls = '', wrap = 'cell', after = '') {
  const m = byId[cell.metric], c = view.get(id, cell.metric), label = cell.label || m.label, has = Number.isFinite(c?.value);
  const r = players ? null : teamRank(view, cell.metric, c?.value, m.direction), tone = r ? ` ev-${r.tone}` : '';
  const subs = (cell.sub || []).map(s => {
    const sc = view.get(id, s.metric);
    if (!Number.isFinite(sc?.value)) return '';
    return `<span class="sub">${esc(sc.value === 0 && s.zeroText ? s.zeroText : s.text.replace('{v}', sc.value.toFixed(byId[s.metric].format.digits)))}</span>`;
  }).join('');
  const text = has ? c.value.toFixed(m.format.digits) : MISSING, unit = has ? cell.unit ?? (m.format.suffix || '') : '';   // the number and its unit are separate elements
  return `<div class="${wrap}${cls ? ' ' + cls : ''}"${place ? ` style="${place}"` : ''}><button class="m t${cell.size}${tone}" data-metric="${cell.metric}" aria-pressed="${sel === cell.metric}" aria-label="${esc(label + ' ' + text + (unit ? ' ' + unit : ''))}" title="${esc(m.description)}">`
    + `<span class="lab">${esc(label)}${r ? `<span class="rk">#${r.position}</span>` : ''}</span>`
    + `<span class="v"><b>${esc(text)}</b>${unit ? `<u>${esc(unit)}</u>` : ''}</span>${subs}</button>${after}</div>`;
}

/** The stats block of a card (layout `name` of config/layout.json) with the values of entity `id`. */
export async function layoutGrid(id, name, view, byId, sel, players) {
  const L = (await layoutFile()).layouts[name];
  if (!L) throw new Error('no layout ' + name);
  if (L.tiles) return tilesGrid(id, name, L, view, byId, sel, players);
  let row = 1, ruleEnd = null;
  const sections = L.sections.map(s => {
    const head = row, top = row + 1, right = s.full ? s.cells.length - 1 : s.cells.length;
    if (s.full && ruleEnd === null) ruleEnd = head;
    row = top + Math.max(1, Math.ceil(right / PER_ROW)); return { ...s, head, top };
  });
  const at = (r, col) => `--r:${r}${col ? `;--c:${col}` : ''}`;
  const left = [L.hero && cellHtml(id, L.hero, view, byId, sel, players, at(1), 'left lead'), L.low && cellHtml(id, L.low, view, byId, sel, players, at(sections[1]?.top ?? sections[0]?.top ?? 1), 'left low')].filter(Boolean).join('');
  const body = sections.map(s => `<div class="sh${s.full ? ' full' : ''}" style="${at(s.head)}"><span>${esc(s.title)}</span><i></i></div>${s.cells.map((cell, i) => { if (s.full && i === 0) return cellHtml(id, cell, view, byId, sel, players, at(s.top), 'left'); const j = s.full ? i - 1 : i; return cellHtml(id, cell, view, byId, sel, players, at(s.top + Math.floor(j / PER_ROW), j % PER_ROW + 1), j % PER_ROW ? '' : 'first'); }).join('')}`).join('');
  return `<div class="sb" data-layout="${name}"><div class="sb-grid" style="--rows:${row - 1}">${left}<i class="vr" aria-hidden="true" style="--r:1 / ${ruleEnd ?? row}"></i>${body}</div></div>`;
}

/* Tiles (layouts flagged "tiles": true): a lead tile (hero above a hairline and the low slot), then one tile per section with its title on the border;
   a 'full' section is a full-width tile below. Placement is the CSS of theme/fantasy/stats-block.css (.sb-board); --rows is the number of rows the lead tile spans.
   Placed tiles (sections with 'tile', the team Profile): no lead tile; each tile sits on the five cell columns of the player card (named lines of .sb-placed .sb-board:
   s<col> / e<col> are tile edges, c<col> cell columns) in row --r, its cells one column each (--c); a 'stack' tile has its cells one per line with a hairline between.
   A vertical divider follows a cell that has a neighbour in the same tile, except after the lead column (DRtg). */
const TILE_START = [1, 2, 4], TILE_END = [1, 3, 5];
function tilesGrid(id, name, L, view, byId, sel, players) {
  const one = (cell, cls = '', place = '', after = '') => cellHtml(id, cell, view, byId, sel, players, place, cls, 'sb-cell', after);
  if (L.sections.some(s => s.tile)) {
    const vr = '<i class="sb-vr" aria-hidden="true"></i>', hr = '<i class="sb-hr" aria-hidden="true"></i>';
    const tiles = L.sections.map(s => {
      const last = s.col + s.span - 1;
      if (!TILE_START.includes(s.col) || !TILE_END.includes(last) || ![1, 2].includes(s.row) || (!s.stack && s.cells.length !== s.span)) throw new Error(`${name}: tile ${s.tile} does not fit the grid`);
      const title = L.tileTitles === false ? '' : `<span class="sb-tile-title" aria-hidden="true">${esc(s.title)}</span>`;
      const body = s.stack
        ? `<div class="sb-stack" style="--c:c${s.col} / e${last}">${s.cells.map(c => one(c, 'sb-line')).join(hr)}</div>`
        : s.cells.map((c, i) => one(c, s.col + i === 1 ? 'sb-c1' : '', `--c:c${s.col + i}`, i < s.cells.length - 1 && s.col + i > 1 ? vr : '')).join('');
      return `<div class="sb-tile" role="group" aria-label="${esc(s.title)}" data-tile="${esc(s.tile)}" style="--r:${s.row};--c:s${s.col} / e${last}">${title}${body}</div>`;
    }).join('');
    return `<div class="sb sb-tiles sb-placed" data-layout="${name}"><div class="sb-board">${tiles}</div></div>`;
  }
  const lead = `<div class="sb-tile sb-lead">${one(L.hero)}${L.low ? `<i class="sb-hair" aria-hidden="true"></i>${one(L.low)}` : ''}</div>`;
  const tiles = L.sections.map(s => `<div class="sb-tile${s.full ? ' sb-full' : ''}" role="group" aria-label="${esc(s.title)}"><span class="sb-tile-title" aria-hidden="true">${esc(s.title)}</span><div class="sb-cells">${s.cells.map(c => one(c)).join('')}</div></div>`).join('');
  return `<div class="sb sb-tiles" data-layout="${name}"><div class="sb-board" style="--rows:${Math.max(1, L.sections.filter(s => !s.full).length)}">${lead}${tiles}</div></div>`;
}
