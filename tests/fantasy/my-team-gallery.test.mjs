// My Team gallery markup: one slot per team (name and pencil, trash or Delete / Cancel, formation and players, five portraits), the dashed Create slot
// while there is room, and the count of teams.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadIcons } from '../../site/core/icons.js';
import { GALLERY_ICONS, galleryHtml, teamCountText, teamSlotHtml } from '../../site/fantasy/my-team/gallery-view.js';
import { defaultTeams, emptyTeam } from '../../site/core/team-model.js';

await loadIcons(GALLERY_ICONS, async name => readFileSync(new URL(`../../site/assets/icons/${name}.svg`, import.meta.url), 'utf8'));
const players = { a: { name: 'A "Ace" <One>', portrait: 'assets/players/a.webp' }, b: { name: 'No Photo' } };
const lookups = { playerOf: id => players[id] ?? null };
const circles = html => html.match(/data-part="fantasy\.my-team\.slot-portrait"/g).length;

test('two empty default teams: two slots, five empty circles each, no Create slot, "2 / 2 teams"', () => {
  const teams = defaultTeams(), html = galleryHtml(teams, lookups);
  assert.equal(html.match(/data-part="fantasy\.my-team\.team-slot" data-team-slot="[01]"/g).length, 2);
  assert.equal(circles(html), 10);
  assert.ok(!html.includes('data-filled') && !html.includes('<img') && !html.includes('data-create-team'));
  assert.ok(html.includes('>2-1-2 · 0 players<') && html.includes('>2-2-1 · 0 players<'));
  assert.equal(teamCountText(teams), '2 / 2 teams');
});

test('no credits bar and no credits text in the gallery any more', () => {
  const html = galleryHtml(defaultTeams(), lookups);
  assert.ok(!/credits|115\.6/.test(html));
});

test('fewer than two teams: one dashed Create team slot after them', () => {
  assert.match(galleryHtml([emptyTeam('Team 1')], lookups), /data-team-slot="0"[\s\S]*<button type="button" data-part="fantasy\.my-team\.create-slot" data-create-team>.*Create team<\/button><\/div>$/);
  assert.equal(galleryHtml([], lookups).match(/data-create-team/g).length, 1);
  assert.equal(teamCountText([]), '0 / 2 teams');
});

test('a slot: the name opens the card, a pencil renames, a trash at the right; no button inside a button', () => {
  const team = { ...emptyTeam('Mine & <co>', '2-2-1', '100'), starters: ['a', 'b', null, null, null], bench: ['six', null, null, null, null, 'coach'] };
  const html = teamSlotHtml(team, 0, lookups);
  assert.ok(html.includes('data-open-team="0" aria-label="Open Mine &amp; &lt;co&gt;, formation 2-2-1, 3 players">Mine &amp; &lt;co&gt;</button>'));
  assert.ok(html.includes('data-rename-team="0" aria-label="Rename Mine &amp; &lt;co&gt;"') && html.includes('data-trash-team="0" aria-label="Delete Mine &amp; &lt;co&gt;"'));
  assert.ok(html.indexOf('data-rename-team') < html.indexOf('data-trash-team'));
  assert.ok(!/<button(?:(?!<\/button>)[\s\S])*<button/.test(html), 'no button inside a button');
  assert.ok(html.includes('>2-2-1 · 3 players<'), 'the coach is not a player');
  assert.equal(circles(html), 5);
  assert.equal(html.match(/data-filled/g).length, 2);
  assert.equal(html.match(/<img /g).length, 1);
  assert.ok(html.includes('title="A &quot;Ace&quot; &lt;One&gt;"'));
});

test('the trash pressed: a Delete and a Cancel stand in its place', () => {
  const html = galleryHtml(defaultTeams(), lookups, 1);
  assert.ok(html.includes('data-trash-team="0"') && !html.includes('data-trash-team="1"'));
  assert.match(html, /data-part="fantasy\.my-team\.delete-button" data-delete-team="1" aria-label="Delete Team 2">Delete<\/button><button type="button" data-part="fantasy\.my-team\.cancel-delete" data-keep-team="1">Cancel</);
  assert.ok(teamSlotHtml(emptyTeam('One'), 0, lookups).includes('· 0 players<') && teamSlotHtml({ ...emptyTeam('One'), starters: ['a', null, null, null, null] }, 0, lookups).includes('· 1 player<'));
});
