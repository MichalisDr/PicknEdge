// Opp OREB% and Opp DREB% (team Profile, Boards tile): the opponent's side of DREB% and OREB%. Run: node --test tests/metrics
import test from 'node:test';
import assert from 'node:assert/strict';
import { byId, evaluate } from '../../scripts/metrics/engine.mjs';
import { teamRank } from '../../site/fantasy/cards/card-data.js';

const approx = (a, b) => assert.ok(Math.abs(a - b) <= 1e-9, `${a} != ${b}`);
const val = (id, rows) => evaluate(byId(id), rows).value;
// Three teams, two games each (window sums, not an average of games); C's second game has no rebound data.
const ROWS = {
  A: [{ oreb: 9, dreb: 24, o_oreb: 11, o_dreb: 22 }, { oreb: 12, dreb: 20, o_oreb: 8, o_dreb: 25 }],
  B: [{ oreb: 14, dreb: 26, o_oreb: 7, o_dreb: 19 }, { oreb: 10, dreb: 21, o_oreb: 13, o_dreb: 23 }],
  C: [{ oreb: 6, dreb: 27, o_oreb: 9, o_dreb: 28 }, { oreb: null, dreb: null, o_oreb: null, o_dreb: null }],
  D: [{ oreb: 11, dreb: 22, o_oreb: 10, o_dreb: 21 }, { oreb: 8, dreb: 25, o_oreb: 9, o_dreb: 24 }],
};

test('formula: Opp OREB% = 100 - DREB%, Opp DREB% = 100 - OREB%, over the window sums and the same games', () => {
  for (const rows of Object.values(ROWS)) {
    approx(val('o_oreb_pct', rows), 100 - val('t_dreb_pct', rows));
    approx(val('o_dreb_pct', rows), 100 - val('t_oreb_pct', rows));
    assert.equal(evaluate(byId('o_oreb_pct'), rows).used, evaluate(byId('t_dreb_pct'), rows).used);
  }
  approx(val('o_oreb_pct', ROWS.A), 100 * (11 + 8) / (24 + 20 + 11 + 8));
  approx(val('o_dreb_pct', ROWS.A), 100 * (22 + 25) / (9 + 12 + 22 + 25));
});

test('labels, scope and direction: team metrics, lower is better; the source metrics are unchanged', () => {
  for (const [id, label] of [['o_oreb_pct', 'Opp OREB%'], ['o_dreb_pct', 'Opp DREB%']]) {
    const m = byId(id);
    assert.deepEqual([m.label, m.scope, m.kind, m.direction], [label, 'team', 'pct', -1]);
  }
  assert.deepEqual([byId('t_dreb_pct').direction, byId('t_oreb_pct').direction], [1, 1]);
  assert.deepEqual([byId('t_dreb_pct').num, byId('t_dreb_pct').den], [[[1, 'dreb']], [[1, 'dreb'], [1, 'o_oreb']]]);
  assert.deepEqual([byId('t_oreb_pct').num, byId('t_oreb_pct').den], [[[1, 'oreb']], [[1, 'oreb'], [1, 'o_dreb']]]);
});

test('ranks: Opp OREB% ranks equal the DREB% ranks and Opp DREB% ranks equal the OREB% ranks (rank 1 = lowest Opp value); eval tones too', () => {
  const keys = Object.keys(ROWS), values = Object.fromEntries(keys.map(k => [k, Object.fromEntries(['o_oreb_pct', 'o_dreb_pct', 't_dreb_pct', 't_oreb_pct'].map(id => [id, val(id, ROWS[k])]))]));
  const view = { keys, get: (k, id) => ({ value: values[k][id] }) };
  const rank = (k, id) => teamRank(view, id, values[k][id], byId(id).direction);
  for (const [opp, src] of [['o_oreb_pct', 't_dreb_pct'], ['o_dreb_pct', 't_oreb_pct']]) {
    for (const k of keys) assert.deepEqual(rank(k, opp), rank(k, src), `${k}: ${opp} vs ${src}`);
    const best = keys.reduce((a, b) => (values[a][opp] <= values[b][opp] ? a : b));
    assert.equal(rank(best, opp).position, 1, `${opp}: the lowest value is #1`);
  }
});

test('a missing source gives no value (the card shows "–")', () => {
  const none = [{ oreb: null, dreb: null, o_oreb: null, o_dreb: null }];
  assert.deepEqual([val('o_oreb_pct', none), val('o_dreb_pct', none), val('t_dreb_pct', none)], [null, null, null]);
});
