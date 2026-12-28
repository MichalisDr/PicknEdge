/* The pop-out of a row of the Market page: the player card's dialog (frame, width, backdrop, Close, Escape, click outside, focus return) with the
   popularity of the current round. Horizontal = from the end of the previous round to the start of this one; vertical = fixed steps of 1 point. */
import { esc } from '../../core/html.js';
import { venueOpponent } from '../../core/venue.js';

const DAY = 24 * 3600e3, STEP_HOURS = 6;
const A = 'fantasy.market.';

/** Whole units around the values, at least one unit, never below 0. */
export function yRange(values) {
  const lo = Math.max(0, Math.floor(Math.min(...values))), hi = Math.ceil(Math.max(...values));
  return [lo, Math.max(hi, lo + 1)];
}

/** Local midnights between from and to; every 6 hours when the round is open for less than 2 days. [{t, label}] */
export function xTicks(from, to) {
  const short = to - from < 2 * DAY, step = short ? STEP_HOURS : 24, d = new Date(from), out = [];
  d.setMinutes(0, 0, 0);
  d.setHours(Math.floor(d.getHours() / step) * step);
  for (; +d <= to; d.setHours(d.getHours() + step)) {
    if (+d < from) continue;
    out.push({ t: +d, label: short && d.getHours() ? String(d.getHours()).padStart(2, '0') + ':00' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) });
  }
  return out;
}

/** The dots of the chart: the snapshots of the round, after the previous final value (left edge) when that is the base. Without a snapshot yet, the
 *  previous final value alone. */
export function chartPoints(row, round) {
  if (!row.points.length) return Number.isFinite(round.from) ? [{ t: round.from, v: row.pop }] : [];
  return row.base?.previous ? [row.base, ...row.points] : row.points;
}

const n = v => v.toFixed(1);
export function chartSvg(row, round, width, height, when, tone) {
  const points = chartPoints(row, round);
  if (!points.length) return '';
  const from = Number.isFinite(round.from) ? round.from : points[0].t, to = round.start;
  const [lo, hi] = yRange(points.map(p => p.v));
  const left = 44, right = width - 8, top = 24, bottom = height - 24;
  const x = t => left + (right - left) * (Math.min(Math.max(t, from), to) - from) / (to - from || 1);
  const y = v => bottom - (bottom - top) * (v - lo) / (hi - lo);
  const rows = [];
  for (let v = lo; v <= hi; v++) rows.push(`<line class="mk-grid" x1="${left}" x2="${right}" y1="${n(y(v))}" y2="${n(y(v))}"/><text class="mk-axis" x="${left - 8}" y="${n(y(v))}" text-anchor="end" dominant-baseline="middle">${v}%</text>`);
  let lastLabel = -Infinity;
  const days = xTicks(from, to).map(tick => {
    const at = x(tick.t);
    if (at - lastLabel < 56 || at > right - 20) return '';   // no overlapping labels
    lastLabel = at;
    return `<text class="mk-axis" x="${n(at)}" y="${height - 6}" text-anchor="${at < left + 24 ? 'start' : 'middle'}">${esc(tick.label)}</text>`;
  }).join('');
  const line = points.map(p => `${n(x(p.t))},${n(y(p.v))}`).join(' ');
  const shape = points.length > 1 ? `<polygon class="mk-fill" points="${n(x(points[0].t))},${bottom} ${line} ${n(x(points.at(-1).t))},${bottom}"/><polyline class="mk-line" points="${line}"/>` : '';
  const dots = points.map((p, i) => {
    const text = `${when(p.t)} · ${p.v.toFixed(1)}%`, cx = n(x(p.t)), cy = n(y(p.v));
    return `<g class="mk-dot" tabindex="0" role="img" aria-label="${esc(text)}" data-tip="${esc(text)}"><circle class="mk-hit" cx="${cx}" cy="${cy}" r="10"/><circle cx="${cx}" cy="${cy}" r="${i === points.length - 1 ? 5 : 3}"/></g>`;
  }).join('');
  return `<svg data-part="${A}chart" data-tone="${tone}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${rows.join('')}${days}
    <line class="mk-start" x1="${right}" x2="${right}" y1="${top}" y2="${bottom}" stroke-dasharray="4 4"/><text class="mk-axis" x="${right}" y="${top - 10}" text-anchor="end">Round ${round.number} starts</text>
    ${shape}${dots}</svg>`;
}

/** The name in the header: a button, looking like the names of the Players page, when the player has a card; else plain text. */
export const nameHtml = (name, card) => (card ? `<button type="button" class="fw-name">${esc(name)}</button>` : esc(name));

let dialog = null;

/** row: a row of the page; view: { round, rank, code, opp (escaped code) | null, home, changeText, toneClass, tone, when, card (opens the player card) | null } ; back: the element focus returns to. */
export function openChart(row, view, back) {
  closeChart();
  dialog = document.createElement('dialog');
  dialog.className = 'fw-dialog';
  dialog.dataset.part = A + 'chart-window';
  dialog.setAttribute('aria-label', row.name);
  dialog.innerHTML = `<div class="fw-card">
    <div data-part="fantasy.player-card.header">
      <div data-part="fantasy.player-card.header-identity">
        ${row.pos ? `<span data-part="fantasy.stat-table.name-cell-position-badge">${esc(row.pos)}</span>` : ''}
        <div data-part="fantasy.player-card.header-title"><h2>${nameHtml(row.name, view.card)}</h2>
          <p data-part="fantasy.player-card.team-line"><span data-part="fantasy.player-card.team-line-team">${esc(view.code)}${view.opp ? ' ' + venueOpponent(view.home, view.opp) : ''}</span></p></div>
      </div>
      <div data-part="fantasy.player-card.header-actions">
        <span data-part="${A}chart-pop">${row.pop.toFixed(1)}%</span>
        <span data-part="${A}chart-figures"><span data-part="${A}chart-change" class="fw-v${view.toneClass}">${esc(view.changeText)}</span><span data-part="${A}chart-rank">#${view.rank}</span></span>
        <button type="button" class="fw-close" aria-label="Close chart">×</button>
      </div>
    </div>
    <div data-part="${A}chart-area"></div>
    <div data-part="${A}chart-tooltip" role="tooltip" hidden></div>
  </div>`;
  document.body.append(dialog);
  const own = dialog, done = () => { closeChart(); back?.focus?.({ preventScroll: true }); };
  const close = own.querySelector('.fw-close');
  close.onclick = done;
  own.oncancel = e => { e.preventDefault(); done(); };
  own.onclick = e => { if (e.target === own) done(); };
  const name = own.querySelector('h2 .fw-name');
  if (name) name.onclick = () => { closeChart(); view.card(); };
  own.showModal();
  close.focus();
  const area = own.querySelector(`[data-part="${A}chart-area"]`), tip = own.querySelector(`[data-part="${A}chart-tooltip"]`);
  const show = dot => {
    tip.textContent = dot.dataset.tip;
    tip.hidden = false;
    const d = dot.lastElementChild.getBoundingClientRect(), box = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(d.left + d.width / 2 - box.width / 2, window.innerWidth - box.width - 8)) + 'px';
    tip.style.top = Math.max(8, d.top - box.height - 8) + 'px';
  };
  const draw = () => {
    area.innerHTML = chartSvg(row, view.round, Math.floor(area.clientWidth), Math.floor(area.clientHeight), view.when, view.tone);
    area.querySelectorAll('.mk-dot').forEach(dot => {
      dot.onpointerenter = dot.onfocus = () => show(dot);
      dot.onpointerleave = dot.onblur = () => { tip.hidden = true; };
    });
  };
  draw();
  new ResizeObserver(() => { if (own.isConnected) draw(); }).observe(area);
}

export function closeChart() { if (dialog) { dialog.close(); dialog.remove(); dialog = null; } }
globalThis.window?.addEventListener('hashchange', closeChart);
