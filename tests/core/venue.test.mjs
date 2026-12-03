// Home / away (core/venue.js): one house / plane icon for every place the site shows where a game is played.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadIcons, checkIcon } from '../../site/core/icons.js';
import { VENUE_ICONS, venueIcon, venueLabel, venueOpponent } from '../../site/core/venue.js';

const SITE = new URL('../../site/', import.meta.url);
const read = rel => readFileSync(new URL(rel, SITE), 'utf8');
await loadIcons(VENUE_ICONS, async name => read(`assets/icons/${name}.svg`));

test('the two icons: house = home, plane = away; currentColor only', () => {
  assert.deepEqual(VENUE_ICONS, ['house', 'plane']);
  for (const name of VENUE_ICONS) assert.doesNotThrow(() => checkIcon(name, read(`assets/icons/${name}.svg`)));
  assert.equal(venueLabel(true), 'Home');
  assert.equal(venueLabel(false), 'Away');
});

test('venueIcon: the house or the plane, 1em in the text around it, labelled for screen readers', () => {
  const home = venueIcon(true), away = venueIcon(false);
  assert.match(home, /^<span class="fw-venue" data-venue="home"><svg class="fw-icon" width="1em" height="1em" focusable="false" role="img" aria-label="Home" [^>]*>.*<\/svg><\/span>$/s);
  assert.match(away, /^<span class="fw-venue" data-venue="away"><svg class="fw-icon" width="1em" height="1em" focusable="false" role="img" aria-label="Away" [^>]*>.*<\/svg><\/span>$/s);
  assert.ok(home.includes(read('assets/icons/house.svg').trim().slice('<svg'.length)), 'home draws house.svg');
  assert.ok(away.includes(read('assets/icons/plane.svg').trim().slice('<svg'.length)), 'away draws plane.svg');
  assert.ok(!/vs|@/.test(home.replace(/xmlns="[^"]*"/, '')) && !/vs|@/.test(away.replace(/xmlns="[^"]*"/, '')), 'no "vs" or "@" text');
});

test('venueOpponent: the icon, a space, then the opponent as given (already escaped)', () => {
  assert.equal(venueOpponent(true, 'OLY'), `${venueIcon(true)} OLY`);
  assert.equal(venueOpponent(false, 'R&amp;M'), `${venueIcon(false)} R&amp;M`);
});

test('no "vs" / "@" for home / away left in the site; every place that shows it uses core/venue.js', () => {
  const files = [];
  const walk = dir => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) { if (!['data', '_gate'].includes(f)) walk(p); } else if (p.endsWith('.js')) files.push(p); } };
  walk(fileURLToPath(SITE));
  /* The one text left on purpose: the native title tooltip of the table name cell ("Olympiacos Piraeus vs Real Madrid"), which cannot hold an icon. */
  const TITLE = /title="\$\{esc\(roster\.teams\[r\.team\] \|\| r\.team\)\}\$\{r\.next \? ' ' \+ \(r\.next\.home \? 'vs' : '@'\)/;
  const old = files.filter(f => /home\s*\?\s*['"`](vs|@|H|A)['"`]|['"`](vs|@)['"`]\s*:\s*['"`](vs|@)['"`]/.test(readFileSync(f, 'utf8').replace(TITLE, '')));
  assert.deepEqual(old, [], 'home ? "vs" : "@" and the like');
  for (const rel of ['fantasy/my-team/court-view.js', 'fantasy/cards/card-header.js', 'fantasy/cards/box-scores.js', 'fantasy/tables/table-name-cell.js', 'fantasy/cards/bars-chart.js'])
    assert.match(read(rel), /from '\.\.\/\.\.\/core\/venue\.js'/, rel);
  for (const rel of ['fantasy/cards/card.js', 'fantasy/my-team/team-page.js', 'fantasy/tables/table-page.js'])
    assert.match(read(rel), /\.\.\.VENUE_ICONS/, `${rel} loads the icons before drawing`);
});
