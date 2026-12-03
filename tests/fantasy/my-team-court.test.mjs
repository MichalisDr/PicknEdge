// My Team court: slot rows by formation, the empty slot, the court card (same shape for everyone, nothing drawn without data) and the lines without zones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { courtHtml, courtCardHtml, coachCardHtml, benchHtml, portraitHtml } from '../../site/fantasy/my-team/court-view.js';
import { courtPlayer } from '../../site/fantasy/my-team/team-page.js';
import { FORMATIONS, benchPositions, emptyTeam, positionsOf } from '../../site/core/team-model.js';
import { loadIcons } from '../../site/core/icons.js';
import { VENUE_ICONS } from '../../site/core/venue.js';

await loadIcons(VENUE_ICONS, async name => readFileSync(new URL(`../../site/assets/icons/${name}.svg`, import.meta.url), 'utf8'));
/** The markup with each home / away icon (core/venue.js) written as [home] / [away]. */
const plain = h => h.replace(/<span class="fw-venue" data-venue="(home|away)"><svg .*?<\/svg><\/span>/g, (m, v) => `[${v}]`);

const player = {
  fullName: 'Sasha Vezenkov', name: 'S. Vezenkov', portrait: 'assets/players/x.webp', pos: 'F', teamCode: 'OLY',
  next: { home: false, code: 'BAY' }, info: { cr: 14.2, value: 1.3, valueSeries: [1, 2, 3] }, pir: '18.4', min: '27.1',
};
const rowsOf = html => [...html.matchAll(/data-position-row="(\w)"/g)].map(m => m[1]);

test('every formation: centres on top, guards at the bottom, five slots with the labels of their rows', () => {
  for (const f of FORMATIONS) {
    const html = courtHtml(emptyTeam('T', f), () => null);
    assert.deepEqual(rowsOf(html), ['C', 'F', 'G']);
    assert.equal(html.match(/data-slot="starters:\d"/g).length, 5);
    for (const [pos, label] of [['G', 'GUARD'], ['F', 'FORWARD'], ['C', 'CENTER']])
      assert.equal(html.split(`>${label}<`).length - 1, positionsOf(f).filter(p => p === pos).length, `${f} ${pos}`);
  }
  assert.match(courtHtml(emptyTeam('T', '2-1-2'), () => null), /<button type="button" data-part="fantasy\.my-team\.empty-slot" data-slot="starters:3" aria-label="Add a center">/);
});

test('a filled slot shows the player where the slot is; the others stay empty', () => {
  const team = { ...emptyTeam('T', '2-1-2'), starters: [null, null, 'f', null, null] };
  const html = courtHtml(team, () => player);
  assert.equal(html.match(/fantasy\.my-team\.court-card"/g).length, 1);
  assert.equal(html.match(/fantasy\.my-team\.empty-slot"/g).length, 4);
  assert.ok(html.indexOf('data-slot="starters:2"') > html.indexOf('data-position-row="F"'));
});

test('court card: fade of the public team code, badge, name, next opponent, CR, Value without sparkline, PIR and MIN', () => {
  const html = courtCardHtml(player, '');
  assert.ok(html.includes('data-part="fantasy.player-card.header-portrait-fade"') && html.includes('--fantasy-team-colour-primary-OLY'));
  assert.ok(html.includes('name-cell-position-badge') && html.includes('title="Sasha Vezenkov">S. Vezenkov<'));
  assert.ok(plain(html).includes('>[away] BAY<') && html.includes('name-cell-cr-box') && html.includes('>14.2<') && html.includes('name-cell-value-chip'));
  assert.ok(!html.includes('name-cell-sparkline'));
  assert.ok(html.includes('>PIR</span>18.4<') && html.includes('>MIN</span>27.1<'));
  assert.ok(plain(courtCardHtml({ ...player, next: { home: true, code: 'ASV' } }, '')).includes('>[home] ASV<'));
});

test('without data each figure draws "-" in its place, the opponent is empty, and the card keeps the same elements', () => {
  const html = courtCardHtml({ ...player, next: null, info: null, portrait: null, pir: '—', min: '—' }, '');
  assert.ok(!html.includes('<img') && !/>(vs|@) /.test(html) && !html.includes('—'));
  assert.equal(html.match(/data-missing>(<span>)?-</g).length, 2);   // the CR box and the Value chip
  assert.match(html, /data-stat="pir"><span data-part="fantasy\.my-team\.card-stat-label">PIR<\/span>-<\/span>/);
  assert.ok(!html.includes('name-cell-sparkline'));
  assert.ok(!courtCardHtml(player, '').includes('data-missing'));   // with data there is no stand-in
  for (const key of ['card-frame', 'card-strip', 'card-panel', 'card-next-row', 'card-figures', 'card-stats']) assert.ok(html.includes(`fantasy.my-team.${key}"`), key);
});

test('the court has its painted lines and no shot zones', () => {
  const html = courtHtml(emptyTeam('T'), () => null);
  assert.ok(html.includes('<svg viewBox="5 24 450 420"') && html.includes('<path d="M') && html.includes('<circle '));
  assert.ok(!/sz-borders|sz-zone|stroke-dasharray/.test(html));
});

test('an id the files do not know is an unavailable player', () => {
  const p = courtPlayer('P0', { roster: { players: {}, teams: {} }, season: { row: () => null, get: () => null }, nextOf: new Map() });
  assert.deepEqual(p, { unavailable: true });
});

test('a roster player without appearances: no figures, dashes for the averages', () => {
  const roster = { teams: {}, players: { P1: { name: 'New Signing', pos: 'C', team: 'X', active: 1 } } };
  const p = courtPlayer('P1', { roster, season: { row: () => null, get: () => null }, nextOf: new Map() });
  assert.deepEqual([p.name, p.portrait, p.next, p.info, p.pir, p.min], ['New Signing', null, null, null, '—', '—']);
});

test('the court and the card around it never share a part name (one name, one look)', async () => {
  const site = rel => readFileSync(new URL('../../site/' + rel, import.meta.url), 'utf8');
  const keys = file => new Set([...site(file).matchAll(/part\('([\w-]+)'\)/g)].map(m => m[1]));
  const card = keys('fantasy/my-team/team-card.js'), court = keys('fantasy/my-team/court-view.js'), gallery = keys('fantasy/my-team/gallery-view.js');
  assert.ok(card.size > 5 && court.size > 10);
  assert.deepEqual([...court].filter(k => card.has(k) || gallery.has(k)), []);
});

test('bench: six labelled slots in order; empty ones are buttons with a plus, filled ones are the court card', () => {
  const team = { ...emptyTeam('T'), bench: ['six', null, 'b', null, null, null] };
  const html = benchHtml(team, () => player);
  assert.deepEqual([...html.matchAll(/fantasy\.my-team\.bench-label">([^<]+)</g)].map(m => m[1]), ['6TH MAN', 'BENCH', 'BENCH', 'BENCH', 'BENCH', 'COACH']);
  assert.deepEqual([...html.matchAll(/data-slot="bench:(\d)"/g)].map(m => +m[1]), [0, 1, 2, 3, 4, 5]);
  /* BENCH is written once on large screens: the labels of bench slots 2 to 4 are repeats */
  assert.deepEqual([...html.matchAll(/<span( data-repeat)? data-part="fantasy\.my-team\.bench-label">/g)].map(m => !!m[1]), [false, false, true, true, true, false]);
  assert.equal(html.match(/fantasy\.my-team\.court-card"/g).length, 2);
  assert.equal(html.match(/fantasy\.my-team\.bench-empty"/g).length, 4);   // three bench slots and the coach
  assert.ok(html.includes('aria-label="Add a bench forward"'));
  assert.ok(benchHtml(emptyTeam('T'), () => null).includes('aria-label="Add a 6th man (guard)"'));
});

test('an empty bench slot names the position its formation gives it', () => {
  for (const f of FORMATIONS) {
    const labels = [...benchHtml(emptyTeam('T', f), () => null).matchAll(/fantasy\.my-team\.empty-label">(\w+)</g)].map(m => m[1]);
    assert.deepEqual(labels.slice(0, 5).map(l => l[0]), benchPositions(f), f);
    assert.equal(labels[5], 'COACH', f);
  }
});

const coach = { id: 'CBSS', fullName: 'Pablo Laso', last: 'Laso', portrait: 'assets/coaches/BSS.webp', logo: 'assets/logos/efes.png', teamCode: 'EFS', next: { home: false, code: 'OLY' }, record: { wl: '7-3', pct: '70' } };

test('an empty coach slot is like the other empty slots, with COACH under the plus', () => {
  const html = benchHtml(emptyTeam('T'), () => null);
  assert.match(html, /<button type="button" data-part="fantasy\.my-team\.bench-empty" data-slot="bench:5" aria-label="Add a coach"><span data-part="fantasy\.my-team\.empty-circle" aria-hidden="true">\+<\/span><span data-part="fantasy\.my-team\.empty-label">COACH<\/span><\/button>/);
  assert.ok(!html.includes('No data yet'));
});

test('the coach card: the court card\'s frame and fade with the portrait, HC and the surname, the next opponent, W-L and WIN %; it can only be removed', () => {
  const html = benchHtml({ ...emptyTeam('T'), bench: [null, null, null, null, null, 'CBSS'] }, () => null, id => (id === 'CBSS' ? coach : null));
  assert.match(html, /<div data-part="fantasy\.my-team\.court-card" data-slot="bench:5" data-coach>/);
  for (const key of ['card-frame', 'card-strip', 'card-panel', 'card-next-row', 'card-stats']) assert.ok(html.includes(`fantasy.my-team.${key}"`), key);
  assert.ok(html.includes('--fantasy-team-colour-primary-EFS') && html.includes('<img src="assets/coaches/BSS.webp"'));
  assert.ok(html.includes('title="Head coach">HC</span><span data-part="fantasy.my-team.card-name" title="Pablo Laso">Laso<'));
  assert.ok(plain(html).includes('>[away] OLY<') && html.includes('data-stat="wl"><span data-part="fantasy.my-team.card-stat-label">W-L</span>7-3<') && html.includes('data-stat="win"><span data-part="fantasy.my-team.card-stat-label">WIN %</span>70<'));
  assert.ok(!/cr-box|value-chip|data-open-player/.test(html) && html.includes('aria-label="Remove Pablo Laso from the team"'));
});

test('a coach without a portrait: the team logo; without games: "-" for W-L and WIN %', () => {
  const html = coachCardHtml({ ...coach, portrait: null, record: null, next: null }, '');
  assert.match(html, /fantasy\.my-team\.card-logo" src="assets\/logos\/efes\.png"/);
  assert.ok(html.includes('W-L</span>-<') && html.includes('WIN %</span>-<'));
  assert.ok(coachCardHtml({ unavailable: true }, '').includes('Remove the unavailable coach from the team'));
});

test('the bench is as wide as the court through one token', () => {
  const css = readFileSync(new URL('../../site/theme/fantasy/my-team.css', import.meta.url), 'utf8');
  for (const key of ['court', 'bench']) assert.match(css, new RegExp(`\\[data-part="fantasy\\.my-team\\.${key}"\\]\\{[^}]*width:var\\(--fantasy-my-team-court-width\\)`), key);
});

test('a filled slot has two buttons side by side: open the player card, and remove; the slot itself is not a button', () => {
  const html = courtCardHtml(player, 'data-slot="starters:0"');
  assert.match(html, /^<div data-part="fantasy\.my-team\.court-card" data-slot="starters:0">/);
  assert.equal(html.match(/<button /g).length, 2);
  assert.ok(!/<button(?:(?!<\/button>)[\s\S])*<button/.test(html), 'no button inside a button');
  assert.ok(html.includes('aria-label="Open the player card of Sasha Vezenkov"') && html.includes('aria-label="Remove Sasha Vezenkov from the team"'));
});

test('the team card opens the existing player card and adds nothing to it', () => {
  const site = rel => readFileSync(new URL('../../site/' + rel, import.meta.url), 'utf8');
  assert.match(site('fantasy/my-team/team-page.js'), /import\('\.\.\/cards\/card\.js'\)\)\.open\('players', id, \{ previous: trigger \}\)/);
  assert.ok(!site('fantasy/cards/card.js').includes('my-team') && !site('fantasy/cards/card-header.js').includes('my-team'));
});

test('without a portrait the team logo stands in, in the card and in the round portrait', () => {
  const noPhoto = { ...player, portrait: null, logo: 'assets/logos/x.png' };
  assert.match(courtCardHtml(noPhoto, ''), /fantasy\.my-team\.card-logo" src="assets\/logos\/x\.png"/);
  assert.match(portraitHtml({ name: 'N', portrait: null, logo: 'assets/logos/x.png' }), /fantasy\.my-team\.slot-logo" src=/);
  assert.ok(!courtCardHtml({ ...noPhoto, logo: null }, '').includes('<img'));
});

test('a player who left the data: same card shape, marked unavailable, nothing to open, can be removed', () => {
  const html = courtCardHtml({ unavailable: true }, 'data-slot="bench:2"');
  assert.match(html, /^<div data-part="fantasy\.my-team\.court-card" data-slot="bench:2" data-unavailable>/);
  for (const key of ['card-frame', 'card-strip', 'card-panel', 'card-next-row', 'card-figures', 'card-stats']) assert.ok(html.includes(`fantasy.my-team.${key}"`), key);
  assert.ok(html.includes('>Unavailable<') && !html.includes('data-open-player') && html.includes('aria-label="Remove the unavailable player from the team"'));
  assert.ok(portraitHtml(null).includes('title="Unavailable player"'));
});

test('off the roster: says so and shows no next game of the old club', () => {
  const roster = { teams: {}, players: { gone: { name: 'Gone Guard', pos: 'G', team: 'X', active: 0 } } };
  const season = { row: () => ({ team: 'X', pos: 'G' }), get: () => ({ value: 3 }) };
  const p = courtPlayer('gone', { roster, season, nextOf: new Map([['X', { home: true, opp: 'Y' }]]) });
  assert.deepEqual([p.offRoster, p.next], [true, null]);
  assert.ok(courtCardHtml(p, '').includes('>Off roster<'));
});
