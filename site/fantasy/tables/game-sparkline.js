/* The hover of a main metric value in the tables: a compact sparkline, lines only (no title, value, axes or labels).
   Back to front: dashed line = the average of the table's window (the cell value), a dim reference; thin purple line = the real value of each game of the
   season (gaps for games not played); bold line = rolling 5 over the last 5 rounds in the trend colour, its last point marked. The series comes from core/game-series.js. */
import { size } from '../../core/sizes.js';
import { loadSeries, trendOf } from '../../core/game-series.js';
import { Data } from '../../core/data.js';

const segments = (pts, key) => {
  const out = []; let line = [];
  for (const p of pts) { if (Number.isFinite(p[key])) line.push(p); else { out.push(line); line = []; } }
  out.push(line);
  return out.filter(l => l.length);
};
const path = (l, key) => l.map(p => p.x.toFixed(1) + ',' + p[key].toFixed(1)).join(' ');

/** The sparkline svg for a series; average = the cell value of the table's window, drawn over the last windowGames rounds only (all rounds for the Season). */
export function sparkline(series, average, { windowGames = Infinity, direction = 0 } = {}) {
  const { points } = series, rolling = series.recentRolling(), cells = points.map((p, i) => ({ value: p.value, roll: rolling[i] }));
  if (!points.some(p => Number.isFinite(p.value))) return '';
  const all = [...cells.flatMap(c => [c.value, c.roll]), average].filter(Number.isFinite);
  const W = size('fantasy.player-card.trend-chart.small-plot-width'), H = size('fantasy.player-card.trend-chart.small-plot-height'), pad = size('fantasy.player-card.trend-chart.small-plot-padding');
  const lo = Math.min(...all), span = Math.max(...all) - lo || 1, x = i => pad + (points.length > 1 ? i * (W - 2 * pad) / (points.length - 1) : (W - 2 * pad) / 2), y = v => H - pad - (v - lo) / span * (H - 2 * pad);
  const pts = cells.map((c, i) => ({ x: x(i), value: Number.isFinite(c.value) ? y(c.value) : null, roll: Number.isFinite(c.roll) ? y(c.roll) : null }));
  const tone = trendOf(rolling, direction).tone, w0 = Math.max(0, points.length - windowGames), ax1 = windowGames === Infinity ? pad : x(w0), ax2 = windowGames === Infinity ? W - pad : x(points.length - 1);
  const lastRoll = [...pts].reverse().find(p => p.roll !== null);
  return `<svg viewBox="0 0 ${W} ${H}" class="fw-spark" aria-hidden="true">`
    + (Number.isFinite(average) ? `<line class="fw-avg" x1="${ax1.toFixed(1)}" x2="${ax2.toFixed(1)}" y1="${y(average).toFixed(1)}" y2="${y(average).toFixed(1)}"/>` : '')
    + segments(pts, 'value').map(l => (l.length > 1 ? `<polyline class="fw-spark-game" points="${path(l, 'value')}"/>` : `<circle class="fw-spark-pt" cx="${l[0].x.toFixed(1)}" cy="${l[0].value.toFixed(1)}" r="1.3"/>`)).join('')
    + segments(pts, 'roll').filter(l => l.length > 1).map(l => `<polyline class="fw-roll ${tone}" points="${path(l, 'roll')}"/>`).join('')
    + (lastRoll ? `<circle class="fw-spark-dot ${tone}" cx="${lastRoll.x.toFixed(1)}" cy="${lastRoll.roll.toFixed(1)}" r="2.5"/>` : '')
    + '</svg>';
}

/** The sparkline of entity `id` and metric `metricId`; cellValue = the table cell of the current window. Empty string when there is nothing to draw. */
export async function hoverSparkline(entity, id, metricId, cellValue, windowGames = Infinity) {
  const series = await loadSeries(entity, id, metricId);
  return sparkline(series, cellValue, { windowGames, direction: series.metric.direction });
}

/* ---------- CR and Value (the Players name cell's CR box and Value chip): one line per round from Data.fantasyInfo, last point marked ---------- */
/** Value has no league range on its card chart (that chart scales to the player's own data), so the hover uses this fixed range for every player and window. */
export const VALUE_RANGE = [-1, 4];
/** The bottom of the CR range; the top is the league's highest credits (leagueMaxCr). */
export const CR_FLOOR = 4;
/** The highest credits of any player at any round (crSeries of the Season view; the same credits in every window). */
export const leagueMaxCr = view => Math.max(CR_FLOOR, ...view.keys.flatMap(k => view.fx(k)?.crSeries ?? []).filter(Number.isFinite));

/** One line over the rounds of a per-round series (gaps where a round has no value) on the fixed range [lo, hi], last point marked;
    cls = the tone of the line and dot ('cr' or a trend tone); ref = a value to draw one dashed reference line at (the line at the back). */
function roundsSparkline(values, [lo, hi], cls, ref = null) {
  if (!Array.isArray(values) || !values.some(Number.isFinite)) return '';
  const W = size('fantasy.player-card.trend-chart.small-plot-width'), H = size('fantasy.player-card.trend-chart.small-plot-height'), pad = size('fantasy.player-card.trend-chart.small-plot-padding');
  const x = i => pad + (values.length > 1 ? i * (W - 2 * pad) / (values.length - 1) : (W - 2 * pad) / 2), y = v => H - pad - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * (H - 2 * pad);
  const pts = values.map((v, i) => ({ x: x(i), v: Number.isFinite(v) ? y(v) : null })), last = [...pts].reverse().find(p => p.v !== null);
  return `<svg viewBox="0 0 ${W} ${H}" class="fw-spark" aria-hidden="true">`
    + (Number.isFinite(ref) ? `<line class="fw-avg" x1="${pad}" x2="${W - pad}" y1="${y(ref).toFixed(1)}" y2="${y(ref).toFixed(1)}"/>` : '')
    + segments(pts, 'v').map(l => (l.length > 1 ? `<polyline class="fw-roll ${cls}" points="${path(l, 'v')}"/>` : `<circle class="fw-spark-dot ${cls}" cx="${l[0].x.toFixed(1)}" cy="${l[0].v.toFixed(1)}" r="1.3"/>`)).join('')
    + `<circle class="fw-spark-dot ${cls}" cx="${last.x.toFixed(1)}" cy="${last.v.toFixed(1)}" r="2.5"/>`
    + '</svg>';
}

/** CR: credits over the rounds in the primary text colour, on [CR_FLOOR, league max]; no rolling or average line, the same in every window. */
export const crSparkline = (crSeries, maxCr) => roundsSparkline(crSeries, [CR_FLOOR, maxCr], 'cr');
/** Value: valueSeries of the window, trend-coloured (higher is better), on VALUE_RANGE, with one dashed reference line at Value = 1. */
export const valueSparkline = valueSeries => roundsSparkline(valueSeries, VALUE_RANGE, Array.isArray(valueSeries) ? trendOf(valueSeries, 1).tone : 'flat', 1);

/** The hover of a player's CR box (key 'cr') or Value chip (key 'value') in the table's window; '' when the player has no such data. */
export async function fantasyHoverSparkline(id, key, win) {
  const [season] = await Promise.all([Data.view('players', 'season'), Data.view('players', win)]);
  if (key === 'cr') return crSparkline(Data.fantasyInfo(id, 'season')?.crSeries, leagueMaxCr(season));
  return valueSparkline(Data.fantasyInfo(id, win)?.valueSeries);
}
