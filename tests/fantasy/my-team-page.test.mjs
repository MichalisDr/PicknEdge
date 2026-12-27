// My Team: the route belongs to the Fantasy area, has the one link of the FEATURES sidebar group, and the page opens with the Players / Teams title.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { courtCoach, pageHtml, recordText, seasonRecords } from '../../site/fantasy/my-team/team-page.js';

const shell = readFileSync(new URL('../../site/app/shell.js', import.meta.url), 'utf8');

test('the page title uses the parts of the Players / Teams title', () => {
  assert.match(pageHtml(), /^<section class="fantasy-stats fw-workbench mt-page"><div data-part="fantasy\.stat-table\.title-row"><h1 data-part="fantasy\.stat-table\.heading-title">My Team<\/h1>/);
});

test('fantasy/my-team is a route, mounted before the tables', () => {
  assert.match(shell, /const ROUTES = \[[^\]]*'fantasy\/my-team'/);
  assert.ok(shell.indexOf('return mountMyTeam(content)') > 0 && shell.indexOf('return mountMyTeam(content)') < shell.indexOf('return mountFantasyTables('));
});

test('the FEATURES group is Fantasy only: My Team, then Market', () => {
  assert.match(shell, /const FEATURES = \{ fantasy: \[\['fantasy\/my-team', 'My Team'\], \['fantasy\/market', 'Market'\]\] \};/);
  assert.ok(!/Compare|Matchup/.test(shell));
});

test('the season record of a team: a game is won with more points than the other team of that game', () => {
  const rows = [
    { game: 1, team: 'A', opp: 'B', pts: 80 }, { game: 1, team: 'B', opp: 'A', pts: 70 },
    { game: 2, team: 'A', opp: 'C', pts: 60 }, { game: 2, team: 'C', opp: 'A', pts: 61 },
    { game: 3, team: 'B', opp: 'C', pts: 90 }, { game: 3, team: 'C', opp: 'B', pts: 88 },
  ];
  assert.deepEqual(seasonRecords(rows), { A: { w: 1, l: 1 }, B: { w: 1, l: 1 }, C: { w: 1, l: 1 } });
  assert.deepEqual(recordText({ w: 7, l: 3 }), { wl: '7-3', pct: '70' });
  assert.deepEqual(recordText({ w: 2, l: 1 }), { wl: '2-1', pct: '67' });
  assert.equal(recordText({ w: 0, l: 0 }), null);
  assert.equal(recordText(undefined), null);
});

test('a coach of the roster: names, portrait, team, next game and record; an unknown id is unavailable', () => {
  const roster = { teams: { IST: 'Anadolu Efes' }, players: {}, coaches: { CBSS: { name: 'Pablo Laso', first: 'Pablo', last: 'Laso', portrait: 'assets/coaches/BSS.webp', team: 'IST' } } };
  const c = courtCoach('CBSS', { roster, nextOf: new Map([['IST', { home: true, opp: 'IST' }]]), records: { IST: { w: 4, l: 1 } } });
  assert.deepEqual([c.fullName, c.last, c.name, c.portrait, c.team, c.record], ['Pablo Laso', 'Laso', 'P. Laso', 'assets/coaches/BSS.webp', 'IST', { wl: '4-1', pct: '80' }]);
  assert.deepEqual(courtCoach('Cnobody', { roster, nextOf: new Map(), records: {} }), { unavailable: true });
});
