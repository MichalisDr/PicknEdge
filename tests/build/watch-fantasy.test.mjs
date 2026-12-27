// The hourly popularity watch (scripts/local/watch-fantasy.mjs): fake backend, fake git, temp folder. No network, no real git, no real waiting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main, HOUR } from '../../scripts/local/watch-fantasy.mjs';

const BARE = '1234567|' + 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';        // invented
const temp = () => mkdtempSync(join(tmpdir(), 'watch-fantasy-'));

/** `plan`: what each check meets, in order: 'ok', 'offline' or an HTTP status. */
async function watch(plan, { token = BARE } = {}) {
  const lines = [], calls = [], git = [], waits = [], root = temp(), tokenFile = join(temp(), 'token');
  if (token) writeFileSync(tokenFile, token);
  let check = 0;
  const fetch = async url => {
    calls.push(url);
    const how = plan[check];
    if (how === 'offline') throw new Error('fetch failed');
    const reply = (status, j) => ({ status, ok: status === 200, headers: { get: () => null }, text: async () => JSON.stringify(j) });
    if (how !== 'ok') return reply(how, {});
    if (url.includes('/config')) return reply(200, { data: { current_players_list_id: 5, current_matchday: { id: 101, number: 2 } } });
    return reply(200, { data: [{ id: 1, popularity: 0.25, first_name: 'A', last_name: 'B' }], meta: { last_page: 1, total: 1 } });
  };
  const exec = (cmd, args) => { git.push([cmd, ...args].join(' ')); return { status: 0, stdout: '' }; };
  const code = await main({
    argv: [], env: {}, root, tokenFile, exec, fetch, sleep: async () => {}, gapMs: 0, log: m => lines.push(m),
    pause: async ms => { waits.push(ms); return ++check < plan.length; },
  });
  return { code, lines, calls, git, waits };
}

test('one line per check, an hour apart, pushed to market-data only; a lost connection skips that hour', async () => {
  const r = await watch(['ok', 'offline', 'ok']);
  assert.equal(r.code, 0);
  assert.deepEqual(r.waits, [HOUR, HOUR, HOUR]);
  assert.equal(r.lines.length, 4);
  assert.match(r.lines[0], /first snapshot, 1 values/);
  assert.match(r.lines[1], /skipped: .*fetch failed/);
  assert.match(r.lines[3], /stopped\.$/);
  assert.ok(r.git.every(c => !/\bpull\b|\bmain\b|^gh/.test(c)), 'no pull, no main, no workflow');
  assert.ok(!r.lines.join('').includes(BARE));
});

test('a rejected token and a 429 stop it at once, after one request and no retry', async () => {
  for (const [status, text] of [[401, /rejected the token/], [403, /rejected the token/], [429, /HTTP 429/]]) {
    const r = await watch([status, 'ok']);
    assert.equal(r.code, 1);
    assert.equal(r.calls.length, 1);
    assert.equal(r.waits.length, 0);
    assert.equal(r.lines.length, 1);
    assert.match(r.lines[0], text);
    assert.ok(!r.git.some(c => c.includes(' commit ')));
  }
});

test('without a saved token it says so and calls nothing', async () => {
  const r = await watch(['ok'], { token: '' });
  assert.equal(r.code, 1);
  assert.equal(r.calls.length, 0);
  assert.match(r.lines[0], /fantasy:pull/);
});
