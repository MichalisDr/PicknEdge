/* The Players and Teams toolbar (one renderer): an upper row with the Profile / Shooting pair and the Table / Charts pair (icon above label), and a lower row with the sample windows
   at the left and, grouped at the right, G / F / C (Players only) and the search field (Find player / Find team) with the Filters funnel (on Teams a button only, for now). Rows, order, alignment and visibility come from config/arrangement.json
   (fantasy.stat-table.players-view-row, .players-toolbar, ...); every element has a data-part equal to its theme / sizes / arrangement key.
   The icons are SVG files (assets/icons) drawn with currentColor: they take the colour of the button around them. */
import * as Windows from '../../core/windows.js';
import { esc } from '../../core/html.js';
import { icon } from '../../core/icons.js';
import { drawParts } from '../../core/arrangement.js';
import { filtersActive } from './table-state.js';

const A = 'fantasy.stat-table.';
const part = key => `data-part="${A}${key}"`;
/** Icons to load (core/icons.js loadIcons) before the toolbar is drawn. */
export const TOOLBAR_ICONS = ['profile', 'target', 'table', 'bar-chart', 'search', 'funnel'];

/** A button with an icon over (or beside, by config) its label. kind: 'view' | 'mode'. */
function iconButton(kind, attrs, iconName, label) {
  const inner = drawParts(`${A}players-${kind}-button`, {
    [`players-${kind}-icon`]: () => `<span ${part(`players-${kind}-icon`)} aria-hidden="true">${icon(iconName)}</span>`,
    label: () => `<span>${label}</span>`,
  }, {}).map(p => p.html).join('');
  return `<button ${part(`players-${kind}-button`)} ${attrs}>${inner}</button>`;
}

/** The search field (icon and input), one component for Players, Teams and the My Team picker: only the label differs. label: 'Find player' | 'Find team'. */
export const searchFieldHtml = (label, query) => `<label ${part('players-search')}>${drawParts(`${A}players-search`, {
  'players-search-icon': () => `<span ${part('players-search-icon')} aria-hidden="true">${icon('search')}</span>`,
  'players-search-field': () => `<input type="search" aria-label="${label}" placeholder="${label}" value="${esc(query)}">`,
}, {}).map(p => p.html).join('')}</label>`;

/** The Filters funnel. open = the drawer is open; active = open or any filter set. idle = the button alone (Teams, for now): no drawer to open, never active. */
export const filtersButtonHtml = (open, active, idle = false) => `<button ${part('players-filters-button')} ${idle ? '' : `data-filters aria-expanded="${open}" `}data-active="${idle ? false : active}" aria-label="Filters" title="Filters">${drawParts(`${A}players-filters-button`, {
  'players-filters-icon': () => `<span ${part('players-filters-icon')} aria-hidden="true">${icon('funnel')}</span>`,
}, {}).map(p => p.html).join('')}</button>`;

/** state, show = { players, teams, 'charts-available' }, titleHtml = the page title.
    Returns the title row (title at the left; Profile / Shooting, divider and Table / Charts at the right) and the filter row
    (periods, G / F / C for Players, and the search group: Find player / Find team and the Filters funnel, idle on Teams). */
export function tableToolbarHtml(state, show, titleHtml = '') {
  const label = show.teams ? 'Find team' : 'Find player';
  const draw = {
    'heading-title': () => titleHtml,
    'players-view-row': () => `<div ${part('players-view-row')}>${drawParts(`${A}players-view-row`, draw, show).map(p => p.html).join('')}</div>`,
    'view-button': () => `<div role="group" aria-label="Table view" ${part('players-view-buttons')}>${[['profile', 'profile', 'Profile'], ['shooting', 'target', 'Shooting']]
      .map(([v, ic, text]) => iconButton('view', `data-view-set="${v}" aria-pressed="${state.view === v}"`, ic, text)).join('')}</div>`,
    'players-view-divider': () => `<span ${part('players-view-divider')} aria-hidden="true"></span>`,
    'mode-tabs': () => `<div role="tablist" aria-label="Table or charts" ${part('players-mode-buttons')}>${[['table', 'table', 'Table'], ['charts', 'bar-chart', 'Charts']]
      .map(([v, ic, text]) => iconButton('mode', `data-fwmode="${v}" role="tab" aria-selected="${state.mode === v}"`, ic, text)).join('')}</div>`,
    'window-buttons': () => `<div role="group" aria-label="Sample window" ${part('players-window-buttons')}>${Windows.buttons(state)}</div>`,
    'position-buttons': () => `<div role="group" aria-label="Player position" ${part('players-position-buttons')}>${['G', 'F', 'C'].map(v => `<button data-position="${v}" aria-pressed="${state.position.includes(v)}">${v}</button>`).join('')}</div>`,
    'players-search-group': () => `<div ${part('players-search-group')}>${drawParts(`${A}players-search-group`, draw, show).map(p => p.html).join('')}</div>`,
    'search': () => searchFieldHtml(label, state.query),
    'filters-button': () => (show.teams ? filtersButtonHtml(false, false, true) : filtersButtonHtml(state.filters, state.filters || filtersActive(state, show.teamCount))),
  };
  return `<div ${part('title-row')}>${drawParts(`${A}title-row`, draw, show).map(p => p.html).join('')}</div>
    <div ${part('players-toolbar')}>${drawParts(`${A}players-toolbar`, draw, show).map(p => p.html).join('')}</div>`;
}
