// My Team model: shape, formations and court slots, edits, credits with a soft cap, undo, cleaning of what was read.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../site/core/team-model.js';

const full = () => ({ ...M.emptyTeam('T', '2-2-1'), starters: ['g1', 'g2', 'f1', 'f2', 'c1'], bench: ['six', 'b1', 'b2', 'b3', 'b4', 'coach'] });
const frozen = team => { Object.freeze(team.starters); Object.freeze(team.bench); return Object.freeze(team); };

test('two default teams, both empty, with their own formation and cap', () => {
  const [a, b] = M.defaultTeams();
  assert.equal(M.defaultTeams().length, M.MAX_TEAMS);
  assert.deepEqual([a.name, a.formation, a.capText, b.name, b.formation, b.capText], ['Team 1', '2-1-2', '115.6', 'Team 2', '2-2-1', '100']);
  for (const t of [a, b]) { assert.deepEqual(t.starters, Array(5).fill(null)); assert.deepEqual(t.bench, Array(6).fill(null)); }
  assert.notEqual(M.defaultTeams()[0].starters, a.starters, 'every call is a new copy');
});

test('the five formations count guards-forwards-centres, five players each', () => {
  assert.deepEqual(M.FORMATIONS, ['2-2-1', '2-1-2', '1-2-2', '1-3-1', '3-1-1']);
  for (const f of M.FORMATIONS) {
    const p = M.positionsOf(f);
    assert.equal(p.length, 5);
    assert.equal(['G', 'F', 'C'].map(x => p.filter(y => y === x).length).join('-'), f);
  }
  assert.throws(() => M.positionsOf('4-0-1'));
});

test('court rows go from the basket down: centres, forwards, guards', () => {
  assert.deepEqual(M.slotRows('2-1-2'), [{ position: 'C', indexes: [3, 4] }, { position: 'F', indexes: [2] }, { position: 'G', indexes: [0, 1] }]);
});

test('the roster rule: every formation has 4 guards, 4 forwards and 2 centres, and the bench slots are fixed by formation', () => {
  assert.deepEqual(M.ROSTER, { G: 4, F: 4, C: 2 });
  const rows = { '2-2-1': 'G|FGFC', '2-1-2': 'G|FGFF', '1-2-2': 'G|FGFG', '1-3-1': 'G|FGGC', '3-1-1': 'G|FCFF' };
  for (const f of M.FORMATIONS) {
    const bench = M.benchPositions(f), all = [...M.positionsOf(f), ...bench];
    assert.equal(bench[0] + '|' + bench.slice(1).join(''), rows[f], f);
    assert.equal(bench.length, M.COACH, f);
    assert.deepEqual(['G', 'F', 'C'].map(p => all.filter(x => x === p).length), [4, 4, 2], f);
    assert.equal(bench[M.SIXTH_MAN], 'G', 'the 6th man is a guard');
    assert.deepEqual(M.benchPositions(f), M.benchRule(f), 'no row is written over the rule yet');
  }
  assert.equal(M.slotPosition('3-1-1', 'bench', 2), 'C');
  assert.equal(M.slotPosition('3-1-1', 'starters', 3), 'F');
  assert.equal(M.slotPosition('3-1-1', 'bench', M.COACH), null);
  assert.notEqual(M.benchPositions('2-2-1'), M.benchPositions('2-2-1'), 'a copy');
  assert.throws(() => M.benchPositions('4-0-1'));
});

/* A full team in 2-2-1, each id starting with its position. */
const posOf = id => id?.[0];
const roster = () => frozen({ ...M.emptyTeam('T', '2-2-1'), starters: ['G1', 'G2', 'F1', 'F2', 'C1'], bench: ['G3', 'F3', 'G4', 'F4', 'C2', 'coach'] });
const placed = team => [...team.starters, '|', ...team.bench].join(' ');

test('changing formation re-arranges a full team: starters keep their slots up to the counts, the rest go to bench slots of their position', () => {
  const team = roster();
  assert.equal(placed(M.setFormation(team, '2-1-2', posOf)), 'G1 G2 F1 C1 C2 | G3 F2 G4 F3 F4 coach');
  assert.equal(placed(M.setFormation(team, '1-3-1', posOf)), 'G1 F1 F2 F4 C1 | G2 F3 G3 G4 C2 coach');
  assert.equal(placed(M.setFormation(team, '3-1-1', posOf)), 'G1 G2 G4 F1 C1 | G3 F2 C2 F3 F4 coach');
  assert.equal(placed(M.setFormation(team, '1-2-2', posOf)), 'G1 F1 F2 C1 C2 | G2 F3 G3 F4 G4 coach');
  for (const f of M.FORMATIONS) {
    const t = M.setFormation(team, f, posOf);
    assert.deepEqual([...t.starters, ...t.bench.slice(0, M.COACH)].sort(), [...team.starters, ...team.bench.slice(0, M.COACH)].sort(), f + ': nobody leaves');
    [...t.starters, ...t.bench.slice(0, M.COACH)].forEach((id, i) => assert.equal(posOf(id), [...M.positionsOf(f), ...M.benchPositions(f)][i], f + ' slot ' + i));
    assert.equal(t.bench[M.COACH], 'coach');
  }
  assert.equal(M.setFormation(team, '2-2-1', posOf), team);
  assert.equal(M.setFormation(team, 'x', posOf), team);
});

test('a team with gaps: nobody moves to another position, and a player without a known position takes the position of their slot', () => {
  const team = { ...M.emptyTeam('T', '2-2-1'), starters: [null, 'G2', null, null, 'C1'], bench: ['G3', null, null, null, null, null] };
  assert.equal(placed(M.setFormation(team, '1-3-1', posOf)), 'G2 - - - C1 | G3 - - - - -'.replace(/-/g, ''));
  assert.equal(placed(M.setFormation(team, '3-1-1', posOf)), 'G2    C1 | G3     ', 'the 6th man stays the 6th man');
  assert.equal(placed(M.setFormation({ ...team, bench: ['G3', null, 'G4', null, null, null] }, '3-1-1', posOf)), 'G2 G4   C1 | G3     ', 'a player the bench has no room for fills an empty starter slot of their position');
  assert.deepEqual(M.setFormation({ ...team, starters: ['x', null, 'y', null, 'z'] }, '1-2-2').starters, ['x', 'y', null, 'z', null]);
});

test('put, replace and remove a player; the same player cannot be in a team twice', () => {
  const empty = frozen(M.emptyTeam('T'));
  const one = M.setPlayer(empty, 'starters', 0, 'p1');
  assert.equal(one.starters[0], 'p1');
  assert.equal(M.setPlayer(one, 'bench', M.SIXTH_MAN, 'p1'), one);
  assert.equal(M.setPlayer(one, 'starters', 0, 'p2').starters[0], 'p2');
  assert.equal(M.setPlayer(one, 'starters', 0, null).starters[0], null);
  for (const bad of [['starters', 5, 'p2'], ['bench', -1, 'p2'], ['name', 0, 'p2'], ['starters', 1, ''], ['starters', 1, 7], ['starters', 1, null]])
    assert.equal(M.setPlayer(one, ...bad), one, String(bad));
});

test('name: trimmed, never empty', () => {
  const team = M.emptyTeam('T');
  assert.equal(M.setName(team, '  Friday  ').name, 'Friday');
  assert.equal(M.setName(team, '   '), team);
  assert.equal(M.setName(team, 'T'), team);
});

test('cap: a positive number as text, decimal comma accepted; anything else keeps the old one', () => {
  const team = M.emptyTeam('T');
  assert.equal(M.setCap(team, ' 98,5 ').capText, '98.5');
  for (const bad of ['', '0', '-3', 'abc', '1e3', '12.', null]) assert.equal(M.setCap(team, bad), team, String(bad));
  assert.equal(M.parseCap('115.6'), 115.6);
});

test('credits: starters, 6th man and bench; the coach is not counted', () => {
  const c = M.credits(full(), id => (id === 'coach' ? 50 : 10.1));
  assert.deepEqual(c, { used: 101, cap: 115.6, left: 14.6, over: 0, isOver: false, missing: 0 });
});

test('soft cap: exactly at the cap is not over; above it, the amount over is reported', () => {
  const team = { ...M.emptyTeam('T', '2-2-1', '0.3'), starters: ['a', 'b', null, null, null] };
  const crOf = id => ({ a: 0.1, b: 0.2 })[id];
  assert.deepEqual(M.credits(team, crOf), { used: 0.3, cap: 0.3, left: 0, over: 0, isOver: false, missing: 0 }, 'no floating point noise');
  assert.deepEqual(M.credits({ ...team, capText: '0.2' }, crOf), { used: 0.3, cap: 0.2, left: 0, over: 0.1, isOver: true, missing: 0 });
});

test('a player without credits adds nothing and is counted as missing', () => {
  const c = M.credits(full(), id => (id === 'g1' ? null : id === 'g2' ? undefined : 5));
  assert.deepEqual([c.used, c.missing], [40, 2]);
});

test('undo: the last 20 changes, newest first; an edit that changes nothing is not recorded', () => {
  let entry = M.startHistory(M.emptyTeam('0'));
  assert.equal(M.undo(entry), entry);
  assert.equal(M.change(entry, M.setName(entry.team, '0')), entry);
  for (let i = 1; i <= 25; i++) entry = M.change(entry, M.setName(entry.team, String(i)));
  assert.equal(entry.history.length, M.UNDO_LIMIT);
  for (let i = 24; i >= 5; i--) { entry = M.undo(entry); assert.equal(entry.team.name, String(i)); }
  assert.equal(M.undo(entry), entry);
});

test('undo brings back the players a formation change dropped', () => {
  const start = M.startHistory(full());
  assert.deepEqual(M.undo(M.change(start, M.setFormation(start.team, '3-1-1', posOf))).team, full());
});

test('cleaning: bad fields take the fallback, bad or repeated ids leave an empty slot', () => {
  const fallback = M.emptyTeam('Team 1', '2-1-2');
  const clean = M.cleanTeam({ name: ' ', capText: 100, formation: '5-0-0', starters: ['a', 'a', 3, '', 'b', 'extra'], bench: ['b', 'c'] }, fallback);
  assert.deepEqual(clean, { name: 'Team 1', capText: '115.6', formation: '2-1-2', starters: ['a', null, null, null, 'b'], bench: [null, 'c', null, null, null, null] });
  assert.deepEqual(M.cleanTeam(null, fallback), fallback);
});

test('clearing the players keeps the name, formation and cap, and undo brings them back', () => {
  const start = M.startHistory(frozen(full()));
  const cleared = M.change(start, M.clearPlayers(start.team));
  assert.deepEqual(cleared.team, M.emptyTeam('T', '2-2-1'));
  assert.deepEqual(M.undo(cleared).team, full());
  assert.equal(M.clearPlayers(cleared.team), cleared.team, 'nothing to clear is not a change');
});

test('cleaning keeps the teams that were saved, at most two (a deleted team stays deleted)', () => {
  assert.deepEqual(M.cleanTeams([{ name: 'A' }]).map(t => t.name), ['A']);
  assert.deepEqual(M.cleanTeams([]), []);
  assert.deepEqual(M.cleanTeams([{ name: 'A' }, { name: 'B' }, { name: 'C' }]).map(t => t.name), ['A', 'B']);
  assert.deepEqual(M.cleanTeams([null, { name: 'B' }]).map(t => t.name), ['Team 1', 'B'], 'a broken team takes the default in its place');
  assert.deepEqual(M.cleanTeams('nonsense'), M.defaultTeams());
});

test('a new team is "Team N", the lowest number no team has', () => {
  assert.equal(M.nextTeamName([]), 'Team 1');
  assert.equal(M.nextTeamName([{ name: 'Team 1' }]), 'Team 2');
  assert.equal(M.nextTeamName([{ name: 'Team 2' }]), 'Team 1');
  assert.equal(M.nextTeamName([{ name: 'Team 1' }, { name: 'Mine' }]), 'Team 2');
});

test('remaining credits: the cap minus what is used, below 0 when over; the coach is not counted', () => {
  const team = { ...M.emptyTeam('T', '2-2-1', '20'), starters: ['a', 'b', null, null, null], bench: [null, null, null, null, null, 'coach'] };
  const crOf = id => ({ a: 12.4, b: 5.3, coach: 40 })[id] ?? null;
  assert.equal(M.remainingCredits(team, crOf), 2.3);
  assert.equal(M.remainingCredits({ ...team, capText: '15' }, crOf), -2.7);
  assert.equal(M.remainingCredits(M.emptyTeam('E', '2-2-1', '20'), crOf), 20);
});

test('team value: sum of PIR over sum of credits of the players that have a value; the others and the coach are left out', () => {
  const team = { ...M.emptyTeam('T'), starters: ['a', 'b', 'c', null, null], bench: ['d', null, null, null, null, 'coach'] };
  const data = { a: { v: 1.2, pir: 18, cr: 15 }, b: { v: 0.8, pir: 6, cr: 7.5 }, c: { v: null, pir: 30, cr: 2 }, d: { v: 1, pir: 0, cr: 1.5 }, coach: { v: 9, pir: 99, cr: 1 } };
  const lookups = { valueOf: id => data[id]?.v ?? null, pirOf: id => data[id]?.pir ?? null, crOf: id => data[id]?.cr ?? null };
  assert.equal(M.teamValue(team, lookups), (18 + 6 + 0) / (15 + 7.5 + 1.5));
  assert.equal(M.teamValue({ ...team, starters: [null, null, 'c', null, null], bench: Array(6).fill(null) }, lookups), null);
  assert.equal(M.teamValue(M.emptyTeam('E'), lookups), null);
  assert.equal(M.playerCount(team), 4);
});

test('take a player out of the team wherever they are (the picker\'s FILLED chip)', () => {
  const team = roster();
  assert.deepEqual(M.removePlayer(team, 'F3').bench, ['G3', null, 'G4', 'F4', 'C2', 'coach']);
  assert.deepEqual(M.removePlayer(team, 'C1').starters, ['G1', 'G2', 'F1', 'F2', null]);
  assert.equal(M.removePlayer(team, 'nobody'), team);
  assert.equal(M.removePlayer(team, null), team);
});
