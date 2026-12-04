// The card's bars chart and the table's hover sparkline, drawn from the generated data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { useRealData, useIcons } from '../helpers/site-data.mjs';

useRealData();
await useIcons();   // the tooltips carry the home / away icon (core/venue.js)
const { loadSeries } = await import('../../site/core/game-series.js');
const { barsChart } = await import('../../site/fantasy/cards/bars-chart.js');
const { sparkline } = await import('../../site/fantasy/tables/game-sparkline.js');
const { Data } = await import('../../site/core/data.js');

test('bars chart: one bar and one round label per game, rolling 5 on the last 5 rounds, window and season lines with names and values', async () => {
  const s = await loadSeries('teams', 'ZAL', 'pace'), m = s.metric, v = (await Data.view('teams', 'l5')).get('ZAL', 'pace').value;
  const html = barsChart(s, m, { windowLabel: 'Last 5', windowValue: v, seasonValue: s.average, isSeason: false });
  assert.equal((html.match(/class="fw-bar"/g) || []).length, s.points.length);
  assert.equal((html.match(/>R[0-9]+</g) || []).length, s.points.length);
  assert.equal((html.match(/class="fw-roll [a-z]+" points="([^"]*)"/)[1].split(' ')).length, 5);
  assert.ok(html.includes(`data-tip="Last 5 ${v.toFixed(1)}"`) && html.includes(`data-tip="Season ${s.average.toFixed(1)}"`));
  assert.ok(html.includes('fw-avg-season') && !html.includes('Per game'));
  const season = barsChart(s, m, { windowValue: s.average, seasonValue: s.average, isSeason: true });
  assert.equal((season.match(/class="fw-ln"/g) || []).length, 1, 'window = Season: one line');
});

test('bars chart: a player who missed games has fewer bars than slots', async () => {
  const p = await Data.games('players'), t = await Data.games('teams'), n = {}, gp = {};
  for (const r of t) n[r.team] = (n[r.team] || 0) + 1;
  for (const r of p) gp[r.player_id] = (gp[r.player_id] || 0) + 1;
  const id = p.find(r => gp[r.player_id] < n[r.team] - 1).player_id, s = await loadSeries('players', id, 'pts_g'), html = barsChart(s, s.metric);
  assert.equal((html.match(/class="fw-bar"/g) || []).length, gp[id]);
  assert.ok(s.points.length > gp[id]);
});

test('sparkline: lines only (faint games, bold rolling 5 with the last point marked, one dashed window line), no title, value or text', async () => {
  const s = await loadSeries('teams', 'ZAL', 'ortg'), html = sparkline(s, (await Data.view('teams', 'l5')).get('ZAL', 'ortg').value);
  assert.ok(html.includes('fw-spark-game') && html.includes('fw-spark-dot'));
  assert.equal((html.match(/class="fw-avg"/g) || []).length, 1);
  assert.equal((html.match(/class="fw-roll [a-z]+"/g) || []).length, 1);
  assert.ok(!/<text|<strong|<p>/.test(html) && html.startsWith('<svg'));
});

const xs = (html, cls) => { const m = html.match(new RegExp('<line class="' + cls + '" x1="([0-9.]+)" x2="([0-9.]+)"')); return [+m[1], +m[2]]; };

test('bars chart: the window line covers the first to the last bar of the window; the season line stays full width; Season = one full-width line', async () => {
  const s = await loadSeries('teams', 'ZAL', 'pace'), m = s.metric, bar = i => { const r = [...barsChart(s, m).matchAll(/class="fw-bar" x="([0-9.]+)" y="[0-9.]+" width="([0-9.]+)"/g)][i]; return [+r[1], +r[1] + +r[2]]; };
  const opts = n => ({ windowLabel: 'Last ' + n, windowValue: s.window(n).value, seasonValue: s.average, isSeason: false, windowGames: n });
  for (const n of [3, 5, 10]) {
    const html = barsChart(s, m, opts(n)), [x1, x2] = xs(html, 'fw-avg'), count = s.points.length;
    assert.ok(Math.abs(x1 - bar(count - n)[0]) < 0.11 && Math.abs(x2 - bar(count - 1)[1]) < 0.11, 'Last ' + n);
    const [s1, s2] = xs(html, 'fw-avg-season'), [a1, a2] = xs(barsChart(s, m, { windowValue: s.average, seasonValue: s.average, isSeason: true }), 'fw-avg');
    assert.equal(s1, a1); assert.equal(s2, a2);
    assert.ok(x1 > s1 && x2 < s2);
  }
});

test('sparkline: the dashed window line covers only the window part, the Season the full width', async () => {
  const s = await loadSeries('teams', 'ZAL', 'ortg'), all = xs(sparkline(s, 100), 'fw-avg'), l3 = xs(sparkline(s, 100, { windowGames: 3 }), 'fw-avg');
  assert.ok(l3[0] > all[0] && l3[1] === all[1]);
  assert.ok(Math.abs((l3[1] - l3[0]) / (all[1] - all[0]) - 2 / (s.points.length - 1)) < 0.01);
});

/* ---- cr and value: the header figures open the same bars chart ---- */
const rowPir = async r => { const eng = await Data.engine(); return eng.evaluate(eng.byId('pir'), [r]).value; };

test('cr and value charts: bars equal fantasyInfo crSeries / gameValues (the same in every window), each value bar x its credits in force = the PIR of that game, value draws the chip value as its window line, cr draws no average line', async () => {
  const { fantasySeries, recentRolling5 } = await import('../../site/fantasy/cards/card-trend.js');
  const view = await Data.view('players', 'l5'); await Data.view('players', 'season');
  const id = view.keys.find(k => { const i = Data.fantasyInfo(k, 'l5'); return i && i.value !== null && i.crSeries.every(Number.isFinite) && i.gameValues.slice(-5).every(Number.isFinite); });
  const info = Data.fantasyInfo(id, 'l5'), season = Data.fantasyInfo(id, 'season'), byId = (await Data.metrics()).byId;
  const rounds = new Map(info.crSeries.map((_, i) => [i + 1, { game: i + 1, opponent: 'XXX', home: i % 2 === 0 }]));
  const crHtml = barsChart(fantasySeries(info.crSeries, rounds, 'cr'), { id: 'cr', label: 'Credits', direction: 0, chartScale: 'range', format: { digits: 1, suffix: '' } });
  const tips = h => [...h.matchAll(/class="fw-bg"[^>]*data-tip="R(\d+) · [^"]* · ([-\d.]+)"/g)].map(m => [+m[1], +m[2]]);
  assert.deepEqual(tips(crHtml), info.crSeries.map((v, i) => [i + 1, +v.toFixed(1)]), 'one bar per round with the real credits');
  assert.ok(!crHtml.includes('fw-avg') && !crHtml.includes('fw-roll'), 'no average and no rolling line for a price');
  const vHtml = barsChart(fantasySeries(info.gameValues, rounds, 'value'), byId.value, { windowLabel: 'Last 5', windowValue: info.value, seasonValue: season.value, isSeason: false, windowGames: 5 });
  assert.deepEqual(tips(vHtml), info.gameValues.map((v, i) => [i + 1, +v.toFixed(2)]));
  assert.ok(vHtml.includes(`data-tip="Last 5 ${info.value.toFixed(2)}"`), 'dashed window line = the chip value');
  assert.ok(vHtml.includes(`data-tip="Season ${season.value.toFixed(2)}"`) && vHtml.includes('fw-avg-season'));
  assert.equal((vHtml.match(/class="fw-roll [a-z]+" points="([^"]*)"/)[1].split(' ')).length, 5, 'rolling 5 over the last 5 rounds');
  for (const w of ['l10', 'l3']) { await Data.view('players', w); assert.deepEqual(Data.fantasyInfo(id, w).gameValues, info.gameValues, w + ': same bars in every window'); }
  const pir = (await Data.games('players')).filter(r => r.player_id === id), games = (await Data.games('teams')).filter(r => r.team === pir[0].team);
  const before = info.crSeries;   // credits after each round; in force for round r = after round r-1
  let checked = 0;
  for (const r of pir) { const rd = Number(games.find(g => g.game === r.game).round), v = info.gameValues[rd - 1]; if (rd < 2 || !Number.isFinite(v)) continue; assert.ok(Math.abs(v * before[rd - 2] - (await rowPir(r))) < 0.01, 'round ' + rd + ': bar x credits in force = PIR'); checked++; }
  assert.ok(checked > 3, 'several games were checked');
  assert.deepEqual(recentRolling5([1, 2, 3, 4, 5, 6, 7]), [null, null, null, null, 3, 4, 5], 'rolling 5 = mean of the five rounds ending there, last 5 rounds only');
  assert.deepEqual(recentRolling5([1, 2, null, 4, 5, 6, 7]), new Array(7).fill(null), 'a missing round inside every window leaves a gap');
});

test('sparkline layers, back to front: dashed window average, per-game line, rolling line, its last-point dot (players and teams)', async () => {
  for (const [entity, id, metric] of [['teams', 'ZAL', 'ortg'], ['players', 'P003469', 'pir']]) {
    const s = await loadSeries(entity, id, metric), html = sparkline(s, s.average);
    const at = cls => html.indexOf(`class="${cls}`), last = cls => html.lastIndexOf(`class="${cls}`);
    assert.ok(at('fw-avg') > 0 && last('fw-avg') < at('fw-spark-game') && last('fw-spark-game') < at('fw-roll') && last('fw-roll') < at('fw-spark-dot'), `${entity} ${id}`);
  }
});

test('sparkline colours: the per-game line reads the new purple token (3:1 or more on the card), the average the dim season tokens, the dot is ringed in the card colour; no accent', async () => {
  const { readFileSync } = await import('node:fs');
  const site = rel => readFileSync(new URL('../../site/' + rel, import.meta.url), 'utf8');
  const css = site('theme/fantasy/workbench.css'), theme = JSON.parse(site('theme/theme.json'));
  const rules = [...css.matchAll(/([^{}]*\.fw-(?:spark|roll|avg)[^{}]*)\{([^{}]*)\}/g)].filter(m => !/fw-avg-season/.test(m[1])).map(m => m[1].trim() + '{' + m[2] + '}');
  assert.ok(rules.length >= 6, 'sparkline rules found');
  assert.ok(rules.every(r => !/accent/.test(r)), 'no accent token in the sparkline rules');
  assert.ok(!/accent/.test(sparkline(await loadSeries('teams', 'ZAL', 'ortg'), 100)), 'no accent in the markup');
  assert.ok(rules.includes('.fw-spark-game{fill:none;stroke:var(--fantasy-stat-table-hover-sparkline-game-line);stroke-width:1}'));
  assert.ok(rules.some(r => r.startsWith('.fw-spark .fw-avg{stroke:var(--fantasy-player-card-trend-season-line);stroke-opacity:var(--fantasy-player-card-trend-season-opacity)')));
  assert.ok(rules.includes('.fw-spark-dot{stroke:var(--fantasy-stat-table-hover-popup-background);stroke-width:1}'));
  const hex = theme.component.fantasy['stat-table']['hover-sparkline-game'].line, card = theme.semantic.panel.fantasy;
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (lum(hex) + 0.05) / (lum(card) + 0.05);
  assert.equal(card, '#0e0e12');
  assert.ok(ratio >= 3, `contrast ${ratio.toFixed(2)}`);
  console.log(`per-game line ${hex} on ${card}: ${ratio.toFixed(2)}:1`);
});

/* CR and Value hovers (the Players name cell): read the drawn points back into values. */
const { crSparkline, valueSparkline, leagueMaxCr, fantasyHoverSparkline, VALUE_RANGE, CR_FLOOR } = await import('../../site/fantasy/tables/game-sparkline.js');
const { size } = await import('../../site/core/sizes.js');
const drawn = (html, [lo, hi]) => {
  const H = size('fantasy.player-card.trend-chart.small-plot-height'), pad = size('fantasy.player-card.trend-chart.small-plot-padding');
  const ys = [...html.matchAll(/class="fw-roll [a-z]+" points="([^"]*)"/g)].flatMap(m => m[1].split(' ').map(p => +p.split(',')[1]));
  return ys.map(y => lo + (H - pad - y) / (H - 2 * pad) * (hi - lo));
};
const near = (a, b, tol) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
const FULL = 'P003469';   // Vezenkov: credits and value at every round

test('CR hover: one line of credits per round on 4..league max, last point marked; no rolling or average line; the same in every window', async () => {
  const season = await Data.view('players', 'season'), max = leagueMaxCr(season), info = Data.fantasyInfo(FULL, 'season');
  assert.ok(info.crSeries.every(Number.isFinite), 'full series');
  const html = crSparkline(info.crSeries, max);
  assert.ok(max > CR_FLOOR && max === Math.max(...season.keys.flatMap(k => season.fx(k)?.crSeries ?? []).filter(Number.isFinite)));
  assert.ok(near(drawn(html, [CR_FLOOR, max]), info.crSeries, 0.05), 'drawn points = crSeries');
  assert.equal((html.match(/class="fw-roll cr"/g) || []).length, 1);
  assert.equal((html.match(/class="fw-spark-dot cr"/g) || []).length, 1);
  assert.ok(!/fw-avg|fw-spark-game|accent/.test(html));
  for (const w of ['l10', 'l5', 'l3']) { await Data.view('players', w); assert.equal(await fantasyHoverSparkline(FULL, 'cr', w), html, w); }
  console.log(`CR ${FULL} (range ${CR_FLOOR}..${max}): ${info.crSeries.join(' ')}`);
});

test('Value hover: valueSeries of each window on -1..4, trend tone, last point = the cell value, one dashed line at Value = 1', async () => {
  for (const w of ['season', 'l10', 'l5', 'l3']) {
    const view = await Data.view('players', w), info = Data.fantasyInfo(FULL, w), html = await fantasyHoverSparkline(FULL, 'value', w);
    assert.ok(info.valueSeries.every(Number.isFinite), w + ' full series');
    assert.equal(html, valueSparkline(info.valueSeries));
    const pts = drawn(html, VALUE_RANGE), clamped = info.valueSeries.map(v => Math.min(VALUE_RANGE[1], Math.max(VALUE_RANGE[0], v)));
    assert.ok(near(pts, clamped, 0.01), w + ': drawn points = valueSeries');
    assert.ok(Math.abs(info.valueSeries.at(-1) - view.get(FULL, 'value').value) <= 5e-5, w + ': last point = the cell value (the series is stored to 4 decimals)');
    assert.equal(Data.formatMetric('value', info.valueSeries.at(-1)), Data.formatMetric('value', info.value), w + ': the same figure as the chip');
    assert.equal(html.match(/class="fw-roll ([a-z]+)"/)[1], (await import('../../site/core/game-series.js')).trendOf(info.valueSeries, 1).tone);
    const ref = html.match(/<line class="fw-avg" x1="[0-9.]+" x2="[0-9.]+" y1="([0-9.]+)"/);
    assert.ok(ref && Math.abs(drawn(`class="fw-roll x" points="0,${ref[1]}"`, VALUE_RANGE)[0] - 1) < 0.01, 'reference line at 1');
    assert.ok(html.indexOf('fw-avg') < html.indexOf('fw-roll'), 'reference line at the back');
    console.log(`Value ${FULL} ${w}: ${info.valueSeries.map(v => v.toFixed(3)).join(' ')} (cell ${view.get(FULL, 'value').value.toFixed(3)})`);
  }
});

test('CR / Value hover: no data, no popover', async () => {
  assert.equal(crSparkline(null, 20), ''); assert.equal(crSparkline([null, null], 20), '');
  assert.equal(valueSparkline(undefined), ''); assert.equal(await fantasyHoverSparkline('NO-SUCH-ID', 'value', 'season'), '');
  const { figuresHtml } = await import('../../site/fantasy/tables/table-name-cell.js');
  const html = figuresHtml({ cr: 9, crSeries: [null, null], value: 1.2, valueSeries: [1, 1.2] }, 'X1');
  assert.ok(!/data-spark-fx="cr"/.test(html) && /data-spark-fx="value"/.test(html), 'only the figure with a series gets the hover');
  assert.ok(!/data-spark-fx/.test(figuresHtml({ cr: 9, crSeries: [9, 9], value: 1, valueSeries: [1, 1] })), 'My Team court: no hover');
});
