/* Fantasy player and team cards, as a dialog: identity header, controls (sample window, GP, Shooting), the metric grid, then a metric's trend
   or the shot chart, and the player's box scores. Pure UI over the data layer; the parts live in the files next to this one. */
import { Data } from '../../core/data.js';
import * as Windows from '../../core/windows.js';
import { teamLogo } from '../../core/teams.js';
import { headerHtml, controlsHtml, CONTROL_ICONS } from './card-header.js';
import { loadIcons } from '../../core/icons.js';
import { VENUE_ICONS } from '../../core/venue.js';
import { layoutGrid } from './metric-grid.js';
import { trendBlock, fantasyTrendBlock, fantasyChartable, FANTASY_KEYS } from './card-trend.js';
import { wireBars } from './bars-chart.js';
import { boxScores } from './box-scores.js';
import { mount as mountShotChart } from '../shotchart/shotchart.js';

let dialog = null, cs = null;   // the open dialog and the state of its card
/* Close is one button for the whole life of the dialog (Escape, backdrop click and focus return are wired once in open()). It sits in the dialog while the card
   loads or fails, and moves into the header's action group (the slot the header draws) once the card is drawn; it goes back to the dialog before the card is redrawn. */
function parkClose() {
  if (!cs?.docked) return;
  const close = cs.close, had = document.activeElement === close;
  dialog.prepend(close); cs.docked = false;
  if (had) close.focus();
}
function dockClose(root) {
  const slot = root.querySelector('[data-close-slot]');
  if (!slot) return;
  const close = cs.close, had = document.activeElement === close;
  slot.replaceWith(close); cs.docked = true;
  if (had) close.focus();
}
/* ---------- dialog ---------- */
async function draw() {
  if (!dialog) return;
  const root = dialog.querySelector('.fw-card'), mine = cs.token = (cs.token || 0) + 1;
  const kind = cs.entity;
  try {
    const [view, season, teamsView, { byId }, roster] = await Promise.all([Windows.view(kind, cs), Data.view(kind, 'season'), Windows.view('teams', cs), Data.metrics(), Data.roster(), loadIcons([...CONTROL_ICONS, ...VENUE_ICONS])]);
    const next = kind === 'players' && season.row(cs.id) ? await Data.nextGame(season.row(cs.id).team).catch(() => null) : null;
    if (mine !== cs.token || !dialog) return;
    const row = view.row(cs.id) || season.row(cs.id);
    if (!row) { parkClose(); root.textContent = 'No data available.'; return; }
    const players = kind === 'players', gp = players ? view.get(cs.id, 'gp').value : view.row(cs.id)?.games;
    const team = players ? row.team : cs.id, name = players ? roster.players[cs.id]?.name || cs.id : roster.teams[cs.id] || cs.id;
    const logo = teamLogo(roster, team);
    const fx = players && FANTASY_KEYS.includes(cs.selected) && fantasyChartable(Data.fantasyInfo(cs.id, cs.win), cs.selected);   // the header's cr / value figure, opened as a chart
    const sel = cs.selected && (byId[cs.selected] || fx) ? cs.selected : null;
    let visual = '', gridHtml = '';
    if (gp || !players) gridHtml = await layoutGrid(cs.id, (players ? 'player.' : 'team.') + cs.mode, view, byId, sel, players);
    if (mine !== cs.token || !dialog) return;
    if (!gp && players) visual = '<p class="fw-empty">No appearances in this sample.</p>';
    else if (sel) visual = fx ? await fantasyTrendBlock(cs, season, byId) : await trendBlock(cs, view, season, byId);
    else if (cs.mode === 'shooting') visual = '<div class="fw-shots" data-shots></div>';
    parkClose();
    root.innerHTML = `${headerHtml({ cs, players, name, team, row, roster, logo, next })}
      ${controlsHtml({ cs, players, gp })}
      ${!gp && players ? '' : gridHtml}${visual ? `<div class="fw-visual">${visual}</div>` : ''}${players ? '<div data-box></div>' : ''}`;
    dockClose(root);
    Windows.wire(root, cs, () => { cs.selected = null; draw(); }, 'data-card-window');
    root.querySelector('[data-next]')?.addEventListener('click', e => { const t = e.currentTarget.dataset.next; open('teams', t, { win: cs.win, mode: cs.mode, back: { id: cs.id, name }, previous: cs.previous }); });
    root.querySelector('[data-back]')?.addEventListener('click', () => open('players', cs.back.id, { win: cs.win, mode: cs.mode, previous: cs.previous }));
    root.querySelectorAll('[data-card-view]').forEach(b => { b.onclick = () => { if (cs.mode === b.dataset.cardView) return; cs.mode = b.dataset.cardView; cs.selected = null; draw(); }; });
    /* One mechanism for every metric: the stats-block tiles (buttons) and the header's cr box and value chip (role=button spans, so Enter and Space act too). */
    root.querySelectorAll('[data-metric]').forEach(b => {
      const pick = () => { cs.selected = cs.selected === b.dataset.metric ? null : b.dataset.metric; draw(); };
      b.onclick = pick;
      if (b.tagName !== 'BUTTON') b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
    });
    root.querySelectorAll('[data-bars]').forEach(wireBars);
    const shots = root.querySelector('[data-shots]');
    if (shots && (gp || !players)) mountShotChart(shots, { kind, id: cs.id, team, spec: Windows.spec(cs), view, teamsView }, cs.shot);
    const box = root.querySelector('[data-box]');
    if (box && players) boxScores(cs).then(h => { if (mine === cs.token && box.isConnected) box.innerHTML = h; });
  } catch (e) { parkClose(); root.textContent = 'Could not load the card: ' + e.message; }
}

/** Open a card. from: { win (sample window, default season), mode ('profile' | 'shooting', default profile), back, previous }. */
export function open(entity, id, from = {}) {
  close();
  const previous = from.previous || document.activeElement;
  cs = { entity, id, previous, back: from.back || null, win: from.win || 'season', mode: from.mode === 'shooting' ? 'shooting' : 'profile', selected: null, shot: { view: 'hex', hl: null, sc: false } };
  dialog = document.createElement('dialog');
  dialog.className = 'fw-dialog';
  dialog.innerHTML = '<button class="fw-close" aria-label="Close card">×</button><div class="fw-card"><p class="fw-empty" role="status">Loading…</p></div>';
  document.body.append(dialog);
  const done = () => { close(); previous?.focus?.(); };
  cs.close = dialog.querySelector('.fw-close');
  cs.close.onclick = done;
  dialog.oncancel = e => { e.preventDefault(); done(); };
  dialog.onclick = e => { if (e.target === dialog) done(); };
  dialog.showModal();
  draw();
}
export function close() { if (dialog) { dialog.close(); dialog.remove(); dialog = null; cs = null; } }
window.addEventListener('hashchange', close);
