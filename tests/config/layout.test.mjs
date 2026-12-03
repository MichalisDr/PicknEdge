// Validates site/config/layout.json, the single source of the stats block of the Fantasy cards. Run: node --test tests/config
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { METRICS } from '../../scripts/metrics/registry.mjs';

const layout = JSON.parse(readFileSync(new URL('../../site/config/layout.json', import.meta.url), 'utf8'));
const ids = new Set(METRICS.map(m => m.id)), scopeOf = Object.fromEntries(METRICS.map(m => [m.id, m.scope]));
const NAMES = ['player.profile', 'team.profile', 'player.shooting', 'team.shooting'];
const SIZES = [48, 32, 24, 20, 16];   // the type ladder of the stats block
const cellsOf = L => [L.hero, L.low, ...L.sections.flatMap(s => s.cells)].filter(Boolean);
const ofLayout = name => layout.layouts[name];

const placed = L => L.sections.some(s => s.tile);
test('the four card layouts exist, each with a hero (placed tiles: none) and sections of cells on the type ladder', () => {
  assert.deepEqual(Object.keys(layout.layouts).sort(), [...NAMES].sort());
  for (const n of NAMES) {
    const L = ofLayout(n);
    assert.ok((placed(L) ? !L.hero && !L.low : L.hero) && L.sections.length > 0, n);
    for (const c of cellsOf(L)) assert.ok(SIZES.includes(c.size), `${n}: ${c.metric} size ${c.size}`);
    for (const s of L.sections) assert.ok(s.title && s.cells.length > 0, `${n}: section ${s.title}`);
  }
});
for (const name of NAMES) test(`${name}: every metric id exists in the registry, with the right scope; no metric twice`, () => {
  const scope = name.split('.')[0], cells = cellsOf(ofLayout(name));
  for (const c of cells) for (const id of [c.metric, ...(c.sub || []).map(s => s.metric)]) {
    assert.ok(ids.has(id), `${name}: unknown metric ${id}`);
    assert.equal(scopeOf[id], scope, `${name}: ${id} has the wrong scope`);
  }
  assert.equal(new Set(cells.map(c => c.metric)).size, cells.length, `${name}: a metric appears twice`);
});

test('player.profile: the agreed stat set and sizes (PIR hero, nsPIR per game low slot, ROLE / EFFICIENCY / PRODUCTION)', () => {
  const L = ofLayout('player.profile'), sec = Object.fromEntries(L.sections.map(s => [s.title, s.cells.map(c => [c.metric, c.size])]));
  assert.deepEqual([L.hero.metric, L.hero.size, L.hero.unit], ['pir', 48, '/g']);
  assert.deepEqual([L.low.metric, L.low.size, L.low.unit], ['nspir_g', 20, '/g']);
  assert.deepEqual(sec, {
    Role: [['min', 32], ['usg', 32]],
    Efficiency: [['ts_pct', 24], ['ftr', 24], ['tov_pct', 24], ['pf_g', 16]],
    Production: [['pts_g', 24], ['ast_g', 20], ['reb_g', 20], ['stocks_g', 20], ['fd_g', 16]],
  });
  assert.ok(!cellsOf(L).some(c => c.sub), 'single value each, no extra lines');
});
test('team.profile: the agreed ten metrics in five placed tiles (scoring, boards, tempo, pressure, points), sizes, labels and units', () => {
  const L = ofLayout('team.profile'), sec = Object.fromEntries(L.sections.map(s => [s.tile, s.cells.map(c => [c.metric, c.size, c.label, c.unit ?? null])]));
  assert.deepEqual(sec, {
    scoring: [['drtg', 48, 'DRtg', null], ['o_efg', 24, 'Opp eFG%', null], ['o_ftr', 24, 'Opp FTr', null]],
    boards: [['o_oreb_pct', 24, 'Opp OREB%', null], ['o_dreb_pct', 24, 'Opp DREB%', null]],
    tempo: [['pace', 32, 'Pace', null]],
    pressure: [['o_tov100', 24, 'Opp TOV', '/100'], ['o_ast100', 20, 'Opp AST', '/100']],
    points: [['o_fb100', 16, 'Opp fast break', '/100'], ['o_sc100', 16, 'Opp 2nd chance', '/100']],
  });
  for (const gone of ['t_stocks100', 'o_ast_pct', 't_dreb_pct', 't_oreb_pct', 'o_pot100']) assert.ok(!cellsOf(L).some(c => c.metric === gone), gone);
  assert.equal(L.tileTitles, false, 'no visible tile titles on the team Profile');
});
test('team.profile placement: two rows on the five cell columns of the player card; tiles start at 1, 2 or 4 and end at 1, 3 or 5; one cell per column (points: stacked)', () => {
  const L = ofLayout('team.profile'), at = Object.fromEntries(L.sections.map(s => [s.tile, [s.row, s.col, s.span, !!s.stack]]));
  assert.deepEqual(at, { scoring: [1, 1, 3, false], boards: [1, 4, 2, false], tempo: [2, 1, 1, false], pressure: [2, 2, 2, false], points: [2, 4, 2, true] });
  for (const row of [1, 2]) assert.deepEqual(L.sections.filter(s => s.row === row).flatMap(s => Array.from({ length: s.span }, (_, i) => s.col + i)).sort(), [1, 2, 3, 4, 5], `row ${row} covers each column once`);
  for (const s of L.sections) {
    assert.ok([1, 2, 4].includes(s.col) && [1, 3, 5].includes(s.col + s.span - 1), s.tile);
    if (!s.stack) assert.equal(s.cells.length, s.span, s.tile);
  }
  assert.deepEqual(L.sections.map(s => s.tile), ['scoring', 'boards', 'tempo', 'pressure', 'points'], 'the stacking order at mid and narrow widths');
});
test('shooting layouts: eFG% hero with the kept sub lines, 2FG% / 3FG% / FT% at 24', () => {
  const L = ofLayout('player.shooting'), by = Object.fromEntries(cellsOf(L).map(c => [c.metric, c]));
  assert.deepEqual([L.hero.metric, L.hero.size], ['efg', 48]);
  assert.deepEqual(L.hero.sub, [{ metric: 'fga100', text: 'FGA {v} /100' }]);
  assert.deepEqual(by.fg3_pct.sub, [{ metric: 'a3_rate', text: '{v}% of FGA', zeroText: 'no 3PA' }]);
  assert.deepEqual(L.sections[0].cells.map(c => [c.metric, c.size]), [['fg2_pct', 24], ['fg3_pct', 24], ['ft_pct', 24]]);
});

/* ---------- the markup ---------- */
const byIdOf = digitsOf => Object.fromEntries(METRICS.map(m => [m.id, { ...m, format: { digits: digitsOf(m), suffix: m.kind === 'pct' ? '%' : '' } }]));
async function grid(name, view, byId, sel = null, players = true) {
  globalThis.fetch = async () => ({ ok: true, json: async () => layout });
  const { layoutGrid } = await import('../../site/fantasy/cards/metric-grid.js');
  return layoutGrid('P1', name, view, byId, sel, players);
}
const cell = (html, metric) => html.match(new RegExp(`<div class="(?:sb-)?cell[^"]*"[^>]*><button class="m [^"]*" data-metric="${metric}".*?</button></div>`, 's'))[0];

test('a cell is a button with data-metric, aria-pressed and a title; a missing value shows "–" and no unit; the selected one is aria-pressed', async () => {
  const byId = byIdOf(() => 1), view = { get: (id, metric) => ({ value: metric === 'ts_pct' ? NaN : metric === 'pir' ? 21.5 : 5 }), row: () => ({}) };
  const html = await grid('player.profile', view, byId, 'pir');
  const ts = cell(html, 'ts_pct'), pir = cell(html, 'pir');
  assert.ok(ts.includes('<b>–</b>') && !ts.includes('<u>') && ts.includes('aria-pressed="false"') && ts.includes('title="'));
  assert.ok(pir.includes('<b>21.5</b><u>/g</u>') && pir.includes('aria-pressed="true"') && pir.includes('class="m t48"'));
  assert.ok(html.includes('class="sb sb-tiles"') && html.includes('class="sb-board"') && !html.includes('fw-metric'));
  assert.ok(!html.includes('Offensive Load') && !html.includes('cTOV%') && !html.includes('o_pot100'));
});
test('shooting: sub lines are kept; a zero 3PA share shows "no 3PA"; team cards carry the rank chip and the eval class', async () => {
  const byId = byIdOf(m => m.digits);
  const shoot = await grid('player.shooting', { get: (id, metric) => ({ value: metric === 'a3_rate' ? 0 : metric === 'fga100' ? 24.64 : 40 }), row: () => ({}) }, byId);
  assert.ok(cell(shoot, 'efg').includes('<span class="sub">FGA 24.6 /100</span>'));
  assert.ok(cell(shoot, 'fg3_pct').includes('<span class="sub">no 3PA</span>'));
  assert.ok(cell(shoot, 'fg2_pct').includes('<span class="sub">0.0% of FGA</span>') || cell(shoot, 'fg2_pct').includes('of FGA</span>'));
  const keys = ['A', 'B', 'C'], values = { A: 100, B: 110, C: 120 };
  const team = await grid('team.profile', { keys, get: (k, metric) => ({ value: values[k] ?? 110 }), row: () => ({}) }, byIdOf(m => m.digits), null, false);
  assert.ok(/<span class="rk">#\d+<\/span>/.test(cell(team, 'drtg')) && /class="m t48 ev-(good|avg|bad|neutral)"/.test(cell(team, 'drtg')));
});

test('the last group of the player Profile is a full-width row (first cell in the left column); Production has 4 cells to the right of PTS', () => {
  assert.deepEqual(ofLayout('player.profile').sections.map(s => !!s.full), [false, false, true]);
  assert.deepEqual(ofLayout('player.profile').sections.at(-1).cells.map(c => c.metric).slice(0, 2), ['pts_g', 'ast_g']);
  assert.ok(!ofLayout('player.shooting').sections.some(s => s.full) && !ofLayout('team.shooting').sections.some(s => s.full));
});
test('units are separate small elements: percent metrics show a % unit, per-game metrics /g, nsPIR /g, MIN none, missing none', async () => {
  const byId = byIdOf(() => 1), view = { get: (id, metric) => ({ value: metric === 'fd_g' ? NaN : 5 }), row: () => ({}) };
  const html = await grid('player.profile', view, byId);
  for (const [m, u] of [['usg', '%'], ['ts_pct', '%'], ['ftr', '%'], ['tov_pct', '%'], ['pir', '/g'], ['pts_g', '/g'], ['ast_g', '/g'], ['reb_g', '/g'], ['stocks_g', '/g'], ['pf_g', '/g'], ['nspir_g', '/g']])
    assert.ok(cell(html, m).includes(`<b>5.0</b><u>${u}</u>`) || cell(html, m).includes(`<b>5.0</b><u>${u}</u>`.replace('5.0', '5.0')), `${m} unit ${u}`);
  assert.ok(!cell(html, 'min').includes('<u>'));
  assert.ok(cell(html, 'fd_g').includes('<b>–</b></span>') && !cell(html, 'fd_g').includes('<u>'));
  assert.ok(!/<b>[^<]*%<\/b>/.test(html), 'no unit inside the value text');
});

test('wide: the hero cell gets the same top offset as the section header (so the hero label and the first header share one top edge); mid and narrow reset it', () => {
  const css = readFileSync(new URL('../../site/theme/fantasy/stats-block.css', import.meta.url), 'utf8');
  const TOP = 'var(--fantasy-stats-block-section-header-padding-top)';
  const wide = css.slice(0, css.indexOf('@container')), mid = css.slice(css.indexOf('@container sb (max-width:779px)'), css.indexOf('@container sb (max-width:519px)'));
  assert.ok(wide.includes('.sb .sh{') && wide.includes('padding:' + TOP + ' 0 '), 'the header pads its top with the token');
  assert.ok(wide.includes(`.sb .cell.lead{grid-row:1/span 2;align-self:start;padding-top:${TOP};padding-bottom:0}`), 'the hero cell pads its top with the same token');
  assert.ok(mid.includes('.sb .cell.lead{grid-column:1/span 2;align-self:auto;padding-top:0;'), 'no offset in mid and narrow');
});

test('tiles: the player layouts and the team Profile are flagged; a player layout renders a lead tile (hero, hairline, low slot) and one titled tile per section, the full section last', async () => {
  assert.deepEqual(NAMES.filter(n => ofLayout(n).tiles), ['player.profile', 'team.profile', 'player.shooting']);
  const byId = byIdOf(() => 1), view = { get: () => ({ value: 5 }), row: () => ({}) };
  const html = await grid('player.profile', view, byId);
  assert.ok(html.indexOf('sb-lead') < html.indexOf('sb-tile-title') && /sb-lead">.*data-metric="pir".*<i class="sb-hair".*data-metric="nspir_g"/s.test(html));
  assert.deepEqual([...html.matchAll(/class="sb-tile-title"[^>]*>([^<]*)</g)].map(m => m[1]), ['Role', 'Efficiency', 'Production']);
  assert.ok(html.includes('class="sb-tile sb-full"') && html.includes('style="--rows:2"'));
  assert.ok(!/class="(vr|sh)|class="sb-grid"/.test(html), 'no vertical rule or inline header in tiles');
  const shoot = await grid('player.shooting', view, byId);
  assert.ok(shoot.includes('style="--rows:1"') && shoot.includes('>By shot type<') && shoot.includes('<span class="sub">FGA 5.0 /100</span>'));
  const team = await grid('team.shooting', { keys: ['A'], get: () => ({ value: 5 }), row: () => ({}) }, byIdOf(m => m.digits), null, false);
  assert.ok(team.includes('class="sb-grid"') && team.includes('class="vr"') && !team.includes('sb-tile'), 'team Shooting stays flat');
});
test('team.profile renders placed tiles: no lead tile, no titles, a named group per tile placed on the board lines; dividers between neighbours except after DRtg; Points stacked with one hairline', async () => {
  const keys = ['A', 'B'], team = await grid('team.profile', { keys, get: (k, metric) => ({ value: k === 'A' ? 10 : 20 }), row: () => ({}) }, byIdOf(m => m.digits), 'o_efg', false);
  assert.ok(team.includes('class="sb sb-tiles sb-placed"') && !team.includes('sb-lead') && !team.includes('sb-tile-title') && !team.includes('sb-grid'));
  const tiles = [...team.matchAll(/<div class="sb-tile" role="group" aria-label="([^"]*)" data-tile="(\w+)" style="([^"]*)">/g)].map(m => [m[2], m[1], m[3]]);
  assert.deepEqual(tiles, [
    ['scoring', 'Scoring allowed', '--r:1;--c:s1 / e3'], ['boards', 'Boards', '--r:1;--c:s4 / e5'], ['tempo', 'Tempo', '--r:2;--c:s1 / e1'],
    ['pressure', 'Ball pressure', '--r:2;--c:s2 / e3'], ['points', 'Points', '--r:2;--c:s4 / e5'],
  ]);
  const col = metric => team.match(new RegExp(`<div class="sb-cell[^"]*"(?: style="--c:(c\\d)")?><button class="m [^"]*" data-metric="${metric}"`))[1] ?? null;
  assert.deepEqual(['drtg', 'o_efg', 'o_ftr', 'o_oreb_pct', 'o_dreb_pct', 'pace', 'o_tov100', 'o_ast100'].map(col), ['c1', 'c2', 'c3', 'c4', 'c5', 'c1', 'c2', 'c3']);
  const withDivider = [...team.matchAll(/data-metric="(\w+)".*?<\/button>(<i class="sb-vr" aria-hidden="true"><\/i>)?<\/div>/g)].filter(m => m[2]).map(m => m[1]);
  assert.deepEqual(withDivider, ['o_efg', 'o_oreb_pct', 'o_tov100'], 'between neighbours of a tile, none after DRtg');
  assert.ok(/<div class="sb-stack" style="--c:c4 \/ e5"><div class="sb-cell sb-line">.*data-metric="o_fb100".*<\/div><i class="sb-hr" aria-hidden="true"><\/i><div class="sb-cell sb-line">.*data-metric="o_sc100"/s.test(team));
  assert.ok(cell(team, 'o_efg').includes('aria-pressed="true"') && /<span class="rk">#\d+<\/span>/.test(cell(team, 'o_oreb_pct')) && /ev-(good|avg|bad)/.test(cell(team, 'o_oreb_pct')));
  const none = await grid('team.profile', { keys, get: (k, metric) => ({ value: metric === 'o_dreb_pct' ? NaN : 5 }), row: () => ({}) }, byIdOf(m => m.digits), null, false);
  assert.ok(cell(none, 'o_dreb_pct').includes('<b>–</b>') && !cell(none, 'o_dreb_pct').includes('class="rk"'));
});
test('placed tiles css: the board lines come from the tile tokens of the player card; no literal px; subgrid in both directions; halo not clipped', () => {
  const sizes = JSON.parse(readFileSync(new URL('../../site/config/sizes.json', import.meta.url), 'utf8')).component.fantasy['stats-block'].tile;
  const cols = sizes['placed-board-columns'];
  assert.deepEqual(cols.match(/\[[^\]]*\]/g), ['[s1 c1]', '[e1]', '[s2]', '[c2]', '[c3]', '[e3]', '[s4]', '[c4]', '[c5]', '[e5]']);
  assert.deepEqual([...new Set(cols.match(/var\(--[\w-]+\)/g))].sort(), ['lead-width', 'gap', 'border-width', 'padding-x', 'column-gap'].map(n => `var(--fantasy-stats-block-tile-${n})`).sort());
  assert.ok(!/\d+px/.test(cols), 'no literal px in the board lines');
  assert.equal(sizes.padding.split(' ')[1], sizes['padding-x'], 'padding-x is the x of the tile padding');
  const css = readFileSync(new URL('../../site/theme/fantasy/stats-block.css', import.meta.url), 'utf8'), part = css.slice(css.indexOf('/* Placed tiles'));
  assert.ok(part.includes('grid-template-columns:subgrid;grid-template-rows:subgrid;align-items:last baseline'));
  const code = part.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@container sb \([^)]*\)/g, '');
  assert.ok(!code.includes('#') && !/\dpx/.test(code) && !/rgba?\(/.test(code) && !/overflow/.test(code), 'tokens only; nothing clips the halo');
  assert.ok(part.includes('var(--fantasy-stats-block-tile-divider)'));
});
test('tiles css: the tile surface is two tokens, the title takes the tile background, and no literal px or colour is used', () => {
  const css = readFileSync(new URL('../../site/theme/fantasy/stats-block.css', import.meta.url), 'utf8').slice(readFileSync(new URL('../../site/theme/fantasy/stats-block.css', import.meta.url), 'utf8').indexOf('/* Tiles'));
  assert.ok(css.includes('background:var(--fantasy-stats-block-tile-background)') && css.includes('var(--fantasy-stats-block-tile-border)'));
  const title = css.slice(css.indexOf('.sb-tile-title{'), css.indexOf('}', css.indexOf('.sb-tile-title{')));
  assert.ok(title.includes('background:var(--fantasy-stats-block-tile-background)'));
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@container sb \([^)]*\)/g, '');   // the container breakpoints are the only literals
  assert.ok(!code.includes('#') && !/\dpx/.test(code), 'no hex colour or literal px');
});
