/* The player picker of the team card: a panel over the court on large screens, a bottom sheet elsewhere (the style sheet decides). One slot, one picker:
   it lists only the position of the slot it was opened for (court and bench alike), highest CR first. The toolbar is the Players toolbar's (search field
   and Filters button on one row, the G / F / C boxes under it, inactive, with the slot's position selected); the Filters drawer is the Players table's,
   with the below-thresholds switch off. A row is the Players name cell (badge, name, team and next game, CR box, Value chip). A player already in this
   team stays in the list, lighter, with a FILLED x chip in place of the CR box and the Value chip: it takes the player out of the team.
   The coach slot has its own picker: the active head coaches (one per club), the search field only, rows with the HC badge, the name and the team code with
   the next game, and nothing where a player's CR and Value stand (there is no data for coaches). */
import { esc } from '../../core/html.js';
import { COACH, POSITIONS, SIXTH_MAN, slotPosition } from '../../core/team-model.js';
import { ICONS, crRange, drawerHtml, passes, wireDrawer } from '../tables/table-filters.js';
import { FILTER_DEFAULTS, filtersActive, resetFilters } from '../tables/table-state.js';
import { playerNameCellHtml } from '../tables/table-name-cell.js';
import { filtersButtonHtml, searchFieldHtml } from '../tables/table-toolbar.js';
import { POSITION_NAMES } from './court-view.js';

const part = key => `data-part="fantasy.my-team.${key}"`;

/** What a slot asks for: { title, position }, or { title, coach: true } for the coach slot. slot: { area: 'starters' | 'bench', index }. */
export function slotRequest(team, { area, index }) {
  if (area === 'bench' && index === COACH) return { title: 'Choose a coach', position: null, coach: true };
  const position = slotPosition(team.formation, area, index), name = POSITION_NAMES[position].toLowerCase();
  return { title: area === 'bench' && index === SIXTH_MAN ? `Choose a 6th man (${name})` : `Choose a ${name}`, position };
}

/* Lower case without accents: "doncic" finds "Dončić". */
const plain = text => String(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** The players to list. pool: [{ id, fullName, pos, filter: { team, cr, value, gp, min, listed } }]; filters: the drawer's fields (table-state.js);
    range: the Credits range of the pool. Only the slot's position; the drawer filters, and the players under the minimum thresholds only with the switch
    on; highest CR first, a player without credits last, ties by name. */
export function pickerList(pool, { position, query = '', filters = FILTER_DEFAULTS, range = crRange(pool.map(p => p.filter.cr)) }) {
  const text = plain(query.trim()), cr = p => (Number.isFinite(p.filter.cr) ? p.filter.cr : -Infinity);
  return pool.filter(p => p.pos === position && (filters.showAll || p.filter.listed) && passes(filters, range, p.filter) && (!text || plain(p.fullName).includes(text)))
    .sort((a, b) => cr(b) - cr(a) || a.fullName.localeCompare(b.fullName));
}

/** The coaches to list: coaches = [{ id, fullName, last, team, nextGame }]; the search on the name; by surname. */
export function coachList(coaches, query = '') {
  const text = plain(query.trim());
  return coaches.filter(c => !c.unavailable && (!text || plain(c.fullName).includes(text))).sort((a, b) => a.last.localeCompare(b.last) || a.fullName.localeCompare(b.fullName));
}

/** One row: the Players name cell. A player in this team: no figures, the FILLED x chip in their place. */
function rowHtml(p, roster, taken) {
  const coach = p.id.startsWith('C') && !p.filter;   // a head coach: the HC badge, their names from roster.coaches, no figures
  const cell = coach
    ? playerNameCellHtml({ id: p.id, name: p.fullName, full: p.fullName, team: p.team, pos: 'HC', next: p.nextGame ?? null }, { ...roster, players: roster.coaches ?? {} }, null)
    : playerNameCellHtml({ id: p.id, name: p.fullName, full: p.fullName, team: p.filter.team, pos: p.pos, next: p.nextGame ?? null }, roster, taken ? null : p.info ?? null);
  const filled = `<button type="button" ${part('picker-filled')} data-remove-player="${esc(p.id)}" aria-label="Remove ${esc(p.fullName)} from this team">FILLED<span ${part('picker-filled-icon')} aria-hidden="true">${ICONS.close}</span></button>`;
  return `<li ${part('picker-row')} data-pick="${esc(p.id)}"${taken ? ' data-taken' : ''}>${cell}${taken ? filled : ''}</li>`;
}

/** The rows of the list; taken = the ids already in the team; empty: what an empty list says. */
export const listHtml = (players, roster, taken, empty = 'No matching players') => (players.length ? players.map(p => rowHtml(p, roster, taken.includes(p.id))).join('') : `<li class="fw-empty" role="status">${empty}</li>`);

/** The panel without its rows. request = slotRequest(...). */
export function pickerHtml(request) {
  const chips = POSITIONS.map(v => `<button type="button" disabled aria-pressed="${v === request.position}">${v}</button>`).join('');
  const search = searchFieldHtml(request.coach ? 'Find coach' : 'Find player', '');
  return `<aside ${part('picker')} aria-label="${esc(request.title)}">
    <div class="fw-fd-head"><h2 class="fw-fd-title">${esc(request.title)}</h2><button type="button" class="fw-fd-close" data-picker-close aria-label="Close the player picker">${ICONS.close}</button></div>
    <div ${part('picker-toolbar')}>${search}${request.coach ? '' : `<span data-picker-filters>${filtersButtonHtml(false, false)}</span>`}</div>
    ${request.coach ? '' : `<div role="group" aria-label="Player position" data-part="fantasy.stat-table.players-position-buttons">${chips}</div>`}
    <ul ${part('picker-list')} data-picker-list></ul>
    ${request.coach ? '' : '<div data-picker-drawer></div>'}
  </aside>`;
}

/** Put a picker into `host` and wire it. Returns its element. onPick(id), onRemove(id) and onClose() are the card's. */
export function mountPicker(host, { request, pool, roster, taken, onPick, onRemove, onClose }) {
  host.insertAdjacentHTML('beforeend', pickerHtml(request));
  const el = host.lastElementChild, list = el.querySelector('[data-picker-list]'), search = el.querySelector('input[type=search]');
  const drawerHost = el.querySelector('[data-picker-drawer]'), buttonHost = el.querySelector('[data-picker-filters]');
  const range = request.coach ? null : crRange(pool.filter(p => p.pos === request.position).map(p => p.filter.cr)), teamCount = Object.keys(roster.teams).length;
  const state = { query: '', filters: { ...FILTER_DEFAULTS, team: [] }, open: false };
  const rows = () => (request.coach ? coachList(pool, state.query) : pickerList(pool, { position: request.position, query: state.query, filters: state.filters, range }));
  const drawList = () => { list.innerHTML = listHtml(rows(), roster, taken, request.coach ? 'No matching coaches' : undefined); list.scrollTop = 0; };
  /* The Filters button and the drawer are redrawn on every change, as on the Players table (the focus and the drawer's scroll stay). */
  function drawFilters() {
    const keep = document.activeElement?.dataset?.fkey, body = drawerHost.querySelector('.fw-fd-body'), top = body ? body.scrollTop : 0;
    buttonHost.innerHTML = filtersButtonHtml(state.open, state.open || filtersActive(state.filters, teamCount));
    buttonHost.firstElementChild.onclick = () => { state.open = !state.open; drawFilters(); };
    drawerHost.innerHTML = state.open ? drawerHtml(state.filters, { range, roster }) : '';
    if (!state.open) return;
    const nb = drawerHost.querySelector('.fw-fd-body');
    if (nb) nb.scrollTop = top;
    if (keep) drawerHost.querySelector(`[data-fkey="${keep}"]`)?.focus({ preventScroll: true });
    wireDrawer(drawerHost, state.filters, { range, teams: Object.keys(roster.teams) }, {
      draw: () => { drawFilters(); drawList(); },
      close: () => { state.open = false; drawFilters(); buttonHost.firstElementChild.focus(); },
      reset: () => { resetFilters(state.filters); drawFilters(); drawList(); },
    });
  }
  search.oninput = () => { state.query = search.value; drawList(); };
  /* The FILLED chip takes the player out of this team; any other row puts its player in the slot. */
  list.onclick = e => {
    const remove = e.target.closest('[data-remove-player]');
    if (remove) return onRemove(remove.dataset.removePlayer);
    const row = e.target.closest('[data-pick]');
    if (row && !row.hasAttribute('data-taken')) onPick(row.dataset.pick);
  };
  /* Esc closes the drawer first, then the picker (the card handles the picker). */
  if (drawerHost) drawerHost.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); state.open = false; drawFilters(); buttonHost.firstElementChild.focus(); } };
  el.querySelector('[data-picker-close]').onclick = onClose;
  if (!request.coach) drawFilters();   // the coach picker has no Filters
  drawList();
  el.scrollIntoView?.({ block: 'nearest' });
  /* On a touch screen the search field would open the keyboard over the sheet, so the focus starts on Close there. */
  (globalThis.matchMedia?.('(pointer:coarse)').matches ? el.querySelector('[data-picker-close]') : search).focus({ preventScroll: true });
  return el;
}
