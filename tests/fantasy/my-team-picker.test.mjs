// My Team picker: what a slot asks for (one position), the list (position, thresholds, Filters drawer, search, CR order), the rows (the Players name
// cell, the FILLED chip of a player already in the team) and the reused toolbar parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coachList, pickerList, slotRequest, listHtml, pickerHtml } from '../../site/fantasy/my-team/picker.js';
import { pickerPool } from '../../site/fantasy/my-team/team-page.js';
import { FORMATIONS, benchPositions, emptyTeam, positionsOf } from '../../site/core/team-model.js';
import { FILTER_DEFAULTS } from '../../site/fantasy/tables/table-state.js';
import { loadIcons } from '../../site/core/icons.js';
import { CARD_ICONS } from '../../site/fantasy/my-team/team-card.js';
import { VENUE_ICONS } from '../../site/core/venue.js';

await loadIcons([...CARD_ICONS, ...VENUE_ICONS], async name => readFileSync(new URL(`../../site/assets/icons/${name}.svg`, import.meta.url), 'utf8'));
/** The markup with each home / away icon (core/venue.js) written as [home] / [away]. */
const plain = h => h.replace(/<span class="fw-venue" data-venue="(home|away)"><svg .*?<\/svg><\/span>/g, (m, v) => `[${v}]`);

const player = (id, fullName, pos, cr, { team = 'ASV', listed = true, value = 1, gp = 5, min = 20 } = {}) => ({
  id, fullName, name: fullName, pos, portrait: null, info: cr === null ? null : { cr, value }, nextGame: { home: true, opp: 'OLY' },
  filter: { team, cr, value, gp, min, pir: 10, listed },
});
const pool = [player('1', 'Ana Dončić', 'G', 10), player('2', 'Bob Guard', 'G', 12, { team: 'OLY' }), player('3', 'Cy Forward', 'F', null), player('4', 'Di Center', 'C', 15),
  player('5', 'Al Guard', 'G', 10), player('6', 'Low Guard', 'G', 20, { listed: false }), player('7', 'No Credits', 'G', null)];
const roster = { teams: { ASV: 'Asvel', OLY: 'Olympiacos' }, players: {} };
const ids = list => list.map(p => p.id).join('');
const filters = extra => ({ ...FILTER_DEFAULTS, team: [], ...extra });

test('every slot asks for its own position, court and bench alike; the 6th man says so', () => {
  const team = emptyTeam('T', '2-1-2');
  assert.deepEqual(slotRequest(team, { area: 'starters', index: 0 }), { title: 'Choose a guard', position: 'G' });
  assert.deepEqual(slotRequest(team, { area: 'starters', index: 2 }), { title: 'Choose a forward', position: 'F' });
  assert.deepEqual(slotRequest(team, { area: 'starters', index: 4 }), { title: 'Choose a center', position: 'C' });
  assert.deepEqual(slotRequest(team, { area: 'bench', index: 0 }), { title: 'Choose a 6th man (guard)', position: 'G' });
  assert.deepEqual(slotRequest(team, { area: 'bench', index: 4 }), { title: 'Choose a forward', position: 'F' });
  for (const f of FORMATIONS) {
    const t = emptyTeam('T', f);
    positionsOf(f).forEach((p, i) => assert.equal(slotRequest(t, { area: 'starters', index: i }).position, p));
    benchPositions(f).forEach((p, i) => assert.equal(slotRequest(t, { area: 'bench', index: i }).position, p));
  }
});

test('only the slot\'s position, over the minimum thresholds, highest CR first; ties by name; no credits last', () => {
  assert.equal(ids(pickerList(pool, { position: 'G' })), '2517');
  assert.equal(ids(pickerList(pool, { position: 'C' })), '4');
  assert.equal(ids(pickerList(pool, { position: 'G', filters: filters({ showAll: true }) })), '62517', 'the switch adds the players under the thresholds');
});

test('the Filters drawer narrows the list as on the Players table; search by name without case or accents', () => {
  assert.equal(ids(pickerList(pool, { position: 'G', filters: filters({ team: ['OLY'] }) })), '2');
  assert.equal(ids(pickerList(pool, { position: 'G', filters: filters({ maxCr: 11 }), range: { min: 10, max: 20 } })), '51');
  assert.equal(ids(pickerList(pool, { position: 'G', query: ' doncic ' })), '1');
  assert.equal(ids(pickerList(pool, { position: 'G', query: 'GUARD' })), '25');
  assert.equal(ids(pickerList(pool, { position: 'G', query: 'zz' })), '');
});

test('rows: the Players name cell (badge, name, team and next game, CR box, Value chip), no portrait, no PIR or MIN', () => {
  const html = listHtml(pool.slice(0, 2), roster, []);
  assert.equal(html.match(/data-pick=/g).length, 2);
  assert.ok(html.includes('data-part="fantasy.stat-table.players-name-cell"') && html.includes('name-cell-position-badge') && html.includes('name-cell-cr-box') && html.includes('name-cell-value-chip'));
  assert.ok(plain(html).includes('ASV [home] OLY'));
  assert.ok(!/slot-portrait|<img|PIR|MIN/.test(html));
  assert.ok(listHtml([], roster, []).includes('No matching players'));
});

test('a player already in this team: a lighter row, and a FILLED x chip in place of the CR box and the Value chip', () => {
  const html = listHtml(pool.slice(0, 2), roster, ['2']);
  assert.equal(html.match(/data-taken/g).length, 1);
  assert.match(html, /data-pick="2" data-taken>[\s\S]*<button type="button" data-part="fantasy\.my-team\.picker-filled" data-remove-player="2" aria-label="Remove Bob Guard from this team">FILLED</);
  const taken = html.slice(html.indexOf('data-pick="2"'));
  assert.ok(!taken.includes('name-cell-cr-box') && !taken.includes('name-cell-value-chip'));
});

test('panel: drawer head and close; search field and Filters button on one row; G F C inactive with the slot\'s position selected; no sort chips', () => {
  const html = pickerHtml({ title: 'Choose a forward', position: 'F' });
  assert.ok(html.includes('class="fw-fd-title"') && html.includes('class="fw-fd-close"'));
  assert.match(html, /fantasy\.my-team\.picker-toolbar"><label data-part="fantasy\.stat-table\.players-search">[\s\S]*data-part="fantasy\.stat-table\.players-filters-button" data-filters aria-expanded="false" data-active="false"/);
  assert.deepEqual([...html.matchAll(/<button type="button" disabled aria-pressed="(\w+)">(\w)</g)].map(m => m[2] + m[1]), ['Gfalse', 'Ftrue', 'Cfalse']);
  assert.ok(!/data-sort-by|window-buttons|data-chip/.test(html));
  assert.ok(html.indexOf('picker-toolbar') < html.indexOf('players-position-buttons'), 'the boxes under the toolbar');
});

test('the Filters drawer of the picker starts with the below-thresholds switch off (the table defaults)', () => {
  assert.equal(FILTER_DEFAULTS.showAll, false);
  assert.match(readFileSync(new URL('../../site/fantasy/my-team/picker.js', import.meta.url), 'utf8'), /filters: \{ \.\.\.FILTER_DEFAULTS, team: \[\] \}/);
});

test('the pool: players of the Season view who are still on a roster, with what the filters and the thresholds read', () => {
  const roster = { teams: {}, players: { a: { name: 'A', pos: 'G', active: 1 }, b: { name: 'B', pos: 'G', active: 1 }, gone: { name: 'Gone', pos: 'G', active: 0 } } };
  const stats = { a: { gp: 5, min: 20, pir: 7 }, b: { gp: 5, min: 4, pir: 7 } };
  const season = { keys: ['a', 'b', 'gone', 'unknown'], row: () => ({ pos: 'G', team: 'X' }), get: (id, m) => ({ value: stats[id]?.[m] ?? 0 }) };
  const rule = { windows: { season: { minGp: 1, minMin: 10, minPir: 5 } } };
  const [a, b, ...rest] = pickerPool({ roster, season, nextOf: new Map([['X', { home: false, opp: 'Y' }]]), rule });
  assert.equal(rest.length, 0);
  assert.deepEqual([a.id, a.filter], ['a', { team: 'X', cr: null, value: null, gp: 5, min: 20, pir: 7, listed: true }]);
  assert.deepEqual(a.nextGame, { home: false, opp: 'Y' });
  assert.equal(b.filter.listed, false, 'under the minutes threshold');
});

const coaches = [
  { id: 'CBSS', fullName: 'Pablo Laso', last: 'Laso', team: 'IST', nextGame: { home: true, opp: 'OLY' } },
  { id: 'CWBC', fullName: 'Željko Obradović', last: 'Obradović', team: 'PAN', nextGame: null },
  { id: 'C001869', fullName: 'Georgios Bartzokas', last: 'Bartzokas', team: 'OLY', nextGame: { home: false, opp: 'IST' } },
  { unavailable: true },
];
const coachRoster = { teams: { IST: 'Efes', PAN: 'Panathinaikos', OLY: 'Olympiacos' }, players: {}, coaches: { CBSS: { first: 'Pablo', last: 'Laso' }, CWBC: { first: 'Željko', last: 'Obradović' }, C001869: { first: 'Georgios', last: 'Bartzokas' } } };

test('the coach slot asks for a coach; its list: the coaches by surname, search by name without accents', () => {
  assert.deepEqual(slotRequest(emptyTeam('T'), { area: 'bench', index: 5 }), { title: 'Choose a coach', position: null, coach: true });
  assert.deepEqual(coachList(coaches).map(c => c.id), ['C001869', 'CBSS', 'CWBC']);
  assert.deepEqual(coachList(coaches, 'obrad').map(c => c.id), ['CWBC']);
});

test('coach rows: HC badge, initial and surname, team code and next game, nothing where CR and Value stand', () => {
  const html = listHtml(coachList(coaches), coachRoster, ['CWBC']);
  assert.equal(html.match(/title="Head coach">HC</g).length, 3);
  assert.ok(html.includes('>P. Laso<') && html.includes('>G. Bartzokas<'));
  assert.ok(plain(html).includes('IST [home] OLY') && plain(html).includes('OLY [away] IST'));
  assert.ok(!/cr-box|value-chip/.test(html));
  assert.ok(html.includes('data-remove-player="CWBC"'), 'the chosen coach has the FILLED chip');
  assert.equal(listHtml([], coachRoster, [], 'No matching coaches'), '<li class="fw-empty" role="status">No matching coaches</li>');
});

test('the coach picker: the search field only (no Filters, no G F C)', () => {
  const html = pickerHtml({ title: 'Choose a coach', position: null, coach: true });
  assert.ok(html.includes('aria-label="Choose a coach"') && html.includes('Find coach'));
  assert.ok(!html.includes('data-picker-filters') && !html.includes('players-position-buttons') && !html.includes('data-picker-drawer'));
});
