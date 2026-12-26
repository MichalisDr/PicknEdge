// The popularity recorder (scripts/fetch/popularity.mjs): fake backend, temp folder, no network.
// Run: node --test tests/build/popularity.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { record } from '../../scripts/fetch/popularity.mjs';

const TOKEN = '1234567' + '|' + 'x'.repeat(40);
const reply = (status, j) => ({ status, ok: status === 200, headers: { get: () => null }, text: async () => JSON.stringify(j) });
const backend = ({ md = 7, values = { 1: 0.373, 2: 0 }, status = 200 } = {}) => async url => {
  if (url.includes('/config')) return reply(200, { data: { current_players_list_id: 5, current_matchday: { id: md, number: md - 5 } } });
  if (status !== 200) return reply(status, {});
  assert.match(url, new RegExp(`players-lists/5/matchdays/${md}/`));
  const data = Object.entries(values).map(([id, popularity]) => ({ id: Number(id), popularity, first_name: 'A', last_name: 'B', team: { abbreviation: 'AAA' }, position: { name: 'Guard' } }));
  return reply(200, { data, meta: { last_page: 1, total: data.length } });
};
const setup = () => {
  const out = mkdtempSync(join(tmpdir(), 'pop-'));
  let minute = 0;
  const run = (opts, token = TOKEN) => record({ out, tableDir: out, token, fetch: backend(opts), gapMs: 0, sleep: async () => {}, log: () => {}, now: new Date(Date.UTC(2026, 11, 27, 10, minute++)) });
  const json = name => JSON.parse(readFileSync(join(out, name), 'utf8'));
  const lines = () => (existsSync(join(out, 'changes/2026-12-27.jsonl')) ? readFileSync(join(out, 'changes/2026-12-27.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)) : []);
  return { out, run, json, lines };
};

test('first snapshot, then only what changed', async () => {
  const { run, json, lines } = setup();
  assert.equal(await run(), 0);
  assert.deepEqual(json('first.json').popularity, { 1: 0.373, 2: 0 });
  assert.equal(await run(), 0);
  assert.equal(lines().length, 0);
  assert.equal(json('status.json').lastSuccess, '2026-12-27T10:01:00Z');
  await run({ values: { 1: 0.4, 3: 0.1 } });
  assert.deepEqual(lines()[0].p, { 1: 0.4, 2: null, 3: 0.1 });
  assert.deepEqual(json('first.json').popularity, { 1: 0.373, 2: 0 });
  assert.deepEqual(json('status.json').days, ['2026-12-27']);
});

test('a new matchday is recorded even when no value moved', async () => {
  const { run, json, lines } = setup();
  await run();
  await run({ md: 8 });
  assert.deepEqual(lines(), [{ t: '2026-12-27T10:01:00Z', md: 8, p: {} }]);
  assert.equal(json('status.json').matchday.number, 3);
});

test('expired token: fails once, stores no data, recovers', async () => {
  const { out, run, json } = setup();
  assert.equal(await run({ status: 401 }), 1);
  assert.equal(await run({ status: 401 }), 0);
  assert.equal(await run({}, ''), 0);
  assert.equal(json('status.json').tokenValid, false);
  assert.equal(existsSync(join(out, 'latest.json')), false);
  assert.equal(await run(), 0);
  assert.equal(json('status.json').tokenValid, true);
  assert.equal(await run({ status: 403 }), 1);
  assert.equal(readFileSync(join(out, 'status.json'), 'utf8').includes('xxxx'), false);
});
