// The numbers of the Market page (site/fantasy/market/market-data.js), with made-up snapshots and fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rounds, states, openTime, market, popRanks, movers } from '../../site/fantasy/market/market-data.js';
import { loadMarket } from '../../site/fantasy/market/market-feed.js';
import { yRange, xTicks, markLabels, chartSvg, nameHtml } from '../../site/fantasy/market/market-chart.js';
import { describe as describeRow, openCardOf, statusText } from '../../site/fantasy/market/market-page.js';
import { roundsHtml, trendSvg } from '../../site/fantasy/market/market-view.js';
import { marketIds } from '../../scripts/build/fantasy.mjs';

const at = s => Date.parse(`2027-01-${s}:00Z`), iso = s => new Date(at(s)).toISOString();
const game = (round, day) => ({ round, date: iso(day) });
// round 1: 05-06, round 2: 12-13 plus a postponed game on 25, round 3: 19-20
const schedule = [game(1, '05T18:00'), game(1, '06T19:00'), game(2, '12T18:00'), game(2, '13T19:00'), game(2, '25T19:00'), game(3, '19T18:00'), game(3, '20T19:00')];
const snap = (first, lines = [], checked) => ({
  first: { t: iso(first[0]), popularity: first[1] }, lines: lines.map(([t, p]) => ({ t: iso(t), p })),
  status: { lastSuccess: iso(checked || (lines.at(-1) || first)[0]) }, players: { 1: ['Al', 'One', 'AAA', 'Guard'], 2: ['Bo', 'Two', 'BBB', 'Head Coach'] }, schedule,
});
const row = (m, id) => m.rows.find(r => r.fid === id);

test('round end is 2 hours after the last tip before the next round; a postponed game does not move it', () => {
  assert.deepEqual(rounds(schedule).map(r => [r.number, r.start, r.end]), [[1, at('05T18:00'), at('06T21:00')], [2, at('12T18:00'), at('13T21:00')], [3, at('19T18:00'), at('20T21:00')]]);
});

test('a normal round: base is the previous final value, change in points, the check without a change is a point too', () => {
  const m = market(snap(['04T10:00', { 1: 0.2, 2: 0.05 }], [['07T10:00', { 1: 0.23 }], ['09T10:00', { 1: 0.234 }]], '10T10:00'), at('11T00:00'));
  assert.equal(m.round.number, 2);
  assert.deepEqual([row(m, 1).pop, row(m, 1).change, row(m, 1).base.v, row(m, 1).base.previous], [23.4, 3.4, 20, true]);
  assert.equal(row(m, 1).base.t, at('06T21:00'));
  assert.deepEqual(row(m, 1).points.map(p => p.v), [20, 20, 23, 23.4, 23.4]);
  assert.equal(row(m, 2).change, 0);
  assert.equal(m.updated, at('10T10:00'));
});

test('one snapshot only: it is its own base', () => {
  const m = market(snap(['08T10:00', { 1: 0.373 }]), at('09T00:00'));
  assert.deepEqual([row(m, 1).pop, row(m, 1).change, row(m, 1).points.length, row(m, 1).base.previous], [37.3, 0, 1, false]);
});

/* Round 2 ends on 13 at 21:00 with player 1 at 31 (30 the round before); round 3 starts on 19. */
const ended = (...later) => snap(['04T10:00', { 1: 0.3, 2: 0.05 }], [['11T10:00', { 1: 0.31 }], ...later]);
const figures = m => [m.round.number, row(m, 1).pop, row(m, 1).change, movers(m.rows).rising.map(r => r.fid)];

test('right after a round ends, with no new check, it stays on screen with its final numbers', () => {
  const m = market(ended(), at('14T00:00'));
  assert.deepEqual(figures(m), [2, 31, 1, [1]]);
  assert.deepEqual([m.round.finished, m.next.number, m.older, m.newer], [true, 3, 1, null]);
  assert.equal(statusText(m, t => (t === m.updated ? 'U' : 'S')), 'Updated U · Round 2 final · Round 3 starts S');
});

test('new checks that move by 0.1 keep the finished round; the first 0.2 move opens the new one', () => {
  const small = market(ended(['14T10:00', { 1: 0.311 }], ['15T10:00', { 2: 0.051 }]), at('16T00:00'));
  assert.deepEqual(figures(small), [2, 31, 1, [1]]);
  assert.equal(small.updated, at('15T10:00'));
  assert.equal(small.newer, 3);                                              // it has checks, so it can be opened
  const moved = market(ended(['14T10:00', { 1: 0.311 }], ['15T10:00', { 1: 0.312 }]), at('16T00:00'));   // 0.1 + 0.1 = 0.2 since the round ended
  assert.deepEqual(figures(moved), [3, 31.2, 0.2, [1]]);
  assert.deepEqual([moved.older, moved.newer, moved.past, moved.round.finished], [2, null, false, false]);
  assert.equal(statusText(moved, () => 'T'), 'Updated T · Round 3 starts T');
});

test('the closed time is cut out: the final value sits on the round line and the next round continues from there', () => {
  assert.equal(openTime(at('13T00:00'), [[at('12T18:00'), at('13T21:00')]]), at('12T18:00'));
  assert.equal(openTime(at('13T22:00'), [[at('12T18:00'), at('13T21:00')]]), at('12T19:00'));
  // in play: the line stops on the dashed line with the latest value; the checks of the closed time are not drawn
  const played = market(ended(['12T20:00', { 1: 0.32 }], ['13T10:00', { 1: 0.33 }]), at('13T12:00'));
  assert.deepEqual(row(played, 1).points.map(p => [p.v, p.t]), [[30, at('04T10:00')], [30, at('04T10:00')], [31, at('11T10:00')], [33, at('13T10:00')]]);
  assert.deepEqual(played.line.marks.map(x => x.number), [1, 2]);
  assert.equal(played.line.to, played.line.marks.at(-1).o);
  assert.equal(row(played, 1).points.at(-1).o, played.line.to);

  const m = market(ended(['12T20:00', { 1: 0.33 }], ['15T10:00', { 1: 0.35 }]), at('16T00:00'));
  assert.equal(m.round.number, 3);
  // round 1 final (on its line), a check, round 2 final (on its line, checked at 12T20), then round 3
  assert.deepEqual(row(m, 1).points.map(p => [p.v, p.t]), [[30, at('04T10:00')], [30, at('04T10:00')], [31, at('11T10:00')], [33, at('12T20:00')], [35, at('15T10:00')]]);
  const [, first, , second, third] = row(m, 1).points;
  assert.deepEqual([first.o, second.o], m.line.marks.map(x => x.o));
  assert.equal(third.o - second.o, at('15T10:00') - at('13T21:00'));        // only the open time after the round ended
  assert.equal(m.line.to, third.o);                                          // the right edge is the latest check
  const svg = chartSvg(row(m, 1), m.line, 800, 400, () => 'now', 'up');
  assert.equal(svg.match(/class="mk-dot"/g).length, 5);
  assert.equal(svg.match(/class="mk-start"/g).length, 2);
  assert.deepEqual(svg.match(/Round \d+/g), ['Round 2', 'Round 1']);
  assert.equal(trendSvg(row(m, 1)).match(/points="([^"]*)"/)[1].split(' ').length, 5);   // the same line in small
  // labels that would sit on each other are left out, the newest stays; their lines stay
  assert.deepEqual(markLabels([{ number: 1, o: 700 }, { number: 2, o: 720 }, { number: 3, o: 790 }], o => o, 792).map(l => l.number), [3, 1]);
  // no day label inside the closed time
  const labels = xTicks(m.line.start, m.line.end, m.line.closed).map(t => t.t);
  assert.ok(labels.length && labels.every(t => !m.line.closed.some(([s, e]) => t >= s && t < e)));
});

test('a past round opens with exactly the numbers it had when it ended, and forward returns to the new one', () => {
  const data = ended(['12T20:00', { 1: 0.33 }], ['15T10:00', { 1: 0.35, 2: 0.04 }]);
  const then = market(snap(['04T10:00', { 1: 0.3, 2: 0.05 }], [['11T10:00', { 1: 0.31 }], ['12T20:00', { 1: 0.33 }]]), at('14T00:00'));
  const now = market(data, at('16T00:00'));
  const back = market(data, at('16T00:00'), now.older);
  assert.deepEqual(back.rows.map(r => [r.fid, r.pop, r.change]), then.rows.map(r => [r.fid, r.pop, r.change]));
  assert.deepEqual([back.past, back.older, back.newer], [true, 1, 3]);
  assert.deepEqual(row(back, 1).points.map(p => p.v), [30, 30, 31, 33]);      // its line stops at its own round line
  assert.equal(statusText(back, t => (t === at('12T20:00') ? 'C' : 'X')), 'Round 2 final · last check C');
  assert.deepEqual(figures(market(data, at('16T00:00'), back.newer)), [3, 35, 2, [1]]);
  assert.equal(market(data, at('16T00:00'), 7).round.number, 3);              // a round without checks: the default one
});

test('the arrows: off where there is no round with checks on that side', () => {
  const html = roundsHtml({ number: 20, older: null, newer: 21 });
  assert.match(html, /aria-label="Previous round" disabled>‹/);
  assert.match(html, /aria-label="Next round" data-round="21">›/);
  assert.match(html, /Round 20/);
});

test('a round keeps counting checks until it ends; its final value is the last of them, and the next round starts from it', () => {
  const lines = [['08T10:00', { 1: 0.3 }], ['12T17:00', { 1: 0.32 }], ['12T20:00', { 1: 0.33 }]];
  const m = market(snap(['04T10:00', { 1: 0.2 }], [...lines, ['13T23:00', { 1: 0.331 }]]), at('14T00:00'));
  assert.deepEqual([m.round.number, row(m, 1).pop, row(m, 1).change], [2, 33, 13]);
  const inPlay = market(snap(['04T10:00', { 1: 0.2 }], lines), at('13T00:00'));
  assert.deepEqual([inPlay.round.number, inPlay.round.inPlay, row(inPlay, 1).pop], [2, true, 33]);
  const next = market(snap(['04T10:00', { 1: 0.2 }], [...lines, ['15T10:00', { 1: 0.35 }]]), at('16T00:00'));
  assert.deepEqual([row(next, 1).pop, row(next, 1).change], [35, 2]);
});

test('a player who leaves and returns', () => {
  const lines = [['08T10:00', { 1: null, 2: 0.06 }], ['09T10:00', { 1: 0.1 }]];
  const gone = market(snap(['04T10:00', { 1: 0.2, 2: 0.05 }], lines.slice(0, 1)), at('09T00:00'));
  assert.equal(row(gone, 1), undefined);
  const back = market(snap(['04T10:00', { 1: 0.2, 2: 0.05 }], lines), at('10T00:00'));
  assert.deepEqual([row(back, 1).pop, row(back, 1).change, row(back, 1).points.map(p => p.v)], [10, -10, [20, 20, 10]]);
});

test('no data: nothing to show; after the season the last recorded round stays', () => {
  assert.equal(market({ first: null, status: {}, schedule }, at('09T00:00')), null);
  assert.equal(market(snap(['04T10:00', { 1: 0.2 }]), at('26T00:00')).round.number, 1);
  assert.equal(states({ first: null }).length, 0);
});

test('ranks and movers: 0.2 or more, largest first, ties by higher POP, at most five', () => {
  const rows = [[1, 10, 0.1], [2, 20, 0.2], [3, 30, 0.5], [4, 40, 0.5], [5, 5, -0.2], [6, 6, null], [7, 7, 1], [8, 8, 0.3], [9, 9, 0.4], [10, 40, -0.1]].map(([fid, pop, change]) => ({ fid, pop, change }));
  assert.deepEqual(movers(rows).rising.map(r => r.fid), [7, 4, 3, 9, 8]);
  assert.deepEqual(movers(rows).falling.map(r => r.fid), [5]);
  assert.deepEqual([popRanks(rows).get(4), popRanks(rows).get(10), popRanks(rows).get(3)], [1, 1, 3]);
});

test('ids: players by the existing pairs, coaches by team + initial + family name; an unmatched one keeps his credits and is listed', () => {
  const fantasy = { players: [{ fid: 1, name: 'A. One', position: 'Guard', team: 'AAA', cr: 9 }, { fid: 2, name: 'I. Navarro', position: 'Head Coach', team: 'CZV', cr: 7.2 }, { fid: 3, name: 'D. Songaila', position: 'Head Coach', team: 'ZAL', cr: 6 }] };
  const coaches = { C1: { first: 'Ibon', last: 'Navarro', team: 'RED' }, C2: { first: 'Mantas', last: 'Sernius', team: 'ZAL' } };
  const out = marketIds({ fantasy, pairs: new Map([['P1', 1]]), coaches, teamCodes: { CZV: 'RED', ZAL: 'ZAL' } });
  assert.deepEqual(out.players, { 1: 'P1' });
  assert.deepEqual(out.coaches, { 2: { id: 'C1', cr: 7.2 }, 3: { cr: 6 } });
  assert.deepEqual(out.unmatchedCoaches, ['D. Songaila (ZAL)']);
  assert.deepEqual(out.credits, {});
});

test('a player with no match keeps his Fantasy credits; Value and PIR stay empty', () => {
  const players = [{ fid: 1, position: 'Guard', cr: 9 }, { fid: 4, position: 'Guard', cr: 5.5 }, { fid: 5, position: 'Center', cr: NaN }, { fid: 6, position: 'Head Coach', name: 'A. Six', team: 'AAA', cr: 6 }];
  const ids = marketIds({ fantasy: { players }, pairs: new Map([['P1', 1]]), coaches: {}, teamCodes: {} });
  assert.deepEqual(ids.credits, { 4: 5.5 });
  const entry = fid => ({ fid, first: 'Jo', last: 'Doe', team: 'AAA', pos: 'Guard', pop: 1, change: 0 });
  const shown = describeRow(entry(4), { roster: { players: {}, coaches: {}, teams: {} }, ids }, null, new Map());
  assert.deepEqual([shown.info.cr, shown.cr, shown.value, shown.pir, shown.pirText], ['5.5', 5.5, null, null, '—']);
  assert.ok(Number.isNaN(shown.info.value));
  assert.equal(describeRow(entry(5), { roster: { players: {}, coaches: {}, teams: {} }, ids }, null, new Map()).info.cr, '—');
});

test('the feed reads the status days and fails as a whole when a file cannot be read', async () => {
  const files = { 'first.json': '{"t":"x","popularity":{}}', 'players.json': '{}', 'status.json': '{"days":["2027-01-08"]}', 'changes/2027-01-08.jsonl': '{"t":"a","p":{}}\n{"t":"b","p":{}}\n' };
  const fetch = async url => { const body = files[url.replace('base/', '')]; return { ok: body !== undefined, status: body === undefined ? 404 : 200, text: async () => body }; };
  assert.equal((await loadMarket({ base: 'base/', fetch })).lines.length, 2);
  delete files['changes/2027-01-08.jsonl'];
  await assert.rejects(loadMarket({ base: 'base/', fetch }), /404/);
});

test('chart: whole units around the values and never below 0; a label per day, every 6 hours under 2 days; the dots', () => {
  assert.deepEqual([yRange([37.3, 37.4]), yRange([8, 8]), yRange([0, 0.4]), yRange([10.2, 13])], [[37, 38], [8, 9], [0, 1], [10, 13]]);
  assert.equal(xTicks(at('06T21:00'), at('12T18:00')).length, 6);
  const short = xTicks(at('06T00:00'), at('07T12:00'));
  assert.equal(short[1].t - short[0].t, 6 * 3600e3);
});

test('the name in the chart opens the card of a matched player; a coach and an unmatched player stay plain text', () => {
  const data = { roster: { players: { P1: { name: 'Al One', first: 'Al', last: 'One', team: 'AAA', pos: 'G' } }, coaches: { C1: { name: 'Bo Two', team: 'BBB' } }, teams: {} }, ids: { players: { 1: 'P1' }, coaches: { 2: { id: 'C1', cr: 6 } }, credits: {} } };
  const rowOf = (fid, pos) => describeRow({ fid, first: 'Jo', last: 'Doe', team: 'AAA', pos, pop: 1, change: 0 }, data, { get: () => null }, new Map());
  const [player, coach, unmatched] = [rowOf(1, 'Guard'), rowOf(2, 'Head Coach'), rowOf(3, 'Guard')];
  assert.deepEqual([player.card, coach.card, unmatched.card], ['P1', null, null]);
  assert.equal(nameHtml(player.name, player.card), '<button type="button" class="fw-name">Al One</button>');
  assert.deepEqual([nameHtml(coach.name, coach.card), nameHtml(unmatched.name, unmatched.card)], ['Bo Two', 'Jo Doe']);
  const calls = [], focused = [];
  openCardOf(player, 'l5', { focus: o => focused.push(o) }, (...a) => calls.push(a));
  assert.deepEqual([calls[0][0], calls[0][1], calls[0][2].win], ['players', 'P1', 'l5']);
  calls[0][2].previous.focus();
  assert.deepEqual(focused, [{ preventScroll: true }]);
});
