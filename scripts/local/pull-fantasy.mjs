// Pull the Fantasy credits and popularity from YOUR computer, with a token copied from the browser.
// Usage:  npm run fantasy:pull        (or: node scripts/local/pull-fantasy.mjs [--season E2026])
//   Token: it is asked once (hidden input, with or without "Bearer ") and, after the backend accepted it, kept in ~/.picknedge/fantasy-token
//   on this computer, outside the repository. Later runs use it without asking; when the backend rejects it, it is deleted and asked again.
//   The environment variable FANTAKING_TOKEN, if set, is tried first.
//   Get it in the browser: Fantasy site, DevTools, Network tab, any request to fantaking-api.dunkest.com, request header `authorization`.
// Flow: working tree clean and branch main -> git pull --rebase -> the credits pull (scripts/fetch/fantasy.mjs) ->
//       commit ONLY the new files under data/raw/<season>/fantasy -> push -> start the "Update data" workflow (gh), which rebuilds site/data
//       -> the popularity check (scripts/fetch/popularity.mjs), committed and pushed to the branch market-data (a temporary worktree).
// The token is never printed, logged, or put in the repository; site/data is only ever written by the workflow.
// Exit codes: 0 = done / nothing new, 1 = stopped (message says why), 2 = the Fantasy API shape changed.
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { pull, bareToken, mask, ShapeError } from '../fetch/fantasy.mjs';
import { record } from '../fetch/popularity.mjs';

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BRANCH = 'main', WORKFLOW = 'update-data.yml', MARKET = 'market-data';
export const TOKEN_FILE = join(homedir(), '.picknedge', 'fantasy-token');
export const savedToken = file => { try { return bareToken(readFileSync(file, 'utf8')); } catch { return ''; } };

/** Run a command in the repo, no shell. Returns { status, stdout } (status null when the program does not exist). */
export const realExec = (cmd, args, cwd = repoRoot) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  return { status: r.error ? null : r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
};

/** Read one line from the terminal without echoing it. The prompt goes to stderr. */
export function askHidden(prompt, { input = process.stdin, output = process.stderr } = {}) {
  return new Promise((resolve, reject) => {
    output.write(prompt);
    let buf = '';
    const raw = !!input.isTTY;
    if (raw) input.setRawMode(true);
    input.resume(); input.setEncoding('utf8');
    const finish = (fn, v) => { input.removeListener('data', onData); if (raw) input.setRawMode(false); input.pause(); output.write('\n'); fn(v); };
    const onData = chunk => {
      for (const ch of String(chunk)) {
        if (ch === '\r' || ch === '\n') return finish(resolve, buf.replace(/\x1b\[[0-9;]*[~A-Za-z]/g, '').trim());   // drop bracketed-paste markers
        if (ch === '\x03') return finish(reject, new Error('cancelled'));
        if (ch === '\x7f' || ch === '\b') buf = buf.slice(0, -1); else buf += ch;
      }
    };
    input.on('data', onData);
    input.once('end', () => finish(reject, new Error('no input')));
  });
}

/** One popularity check, committed and pushed to the branch market-data through a temporary worktree. Returns { p } (the result of record())
 *  or { failed } (why git could not do it); errors of the check itself are thrown. */
export async function recordMarket({ root, season, token, exec, ...check }) {
  const git = (...a) => exec('git', a, root);
  if (git('fetch', 'origin', MARKET).status !== 0) return { failed: `could not fetch the branch ${MARKET}.` };
  const temp = mkdtempSync(join(tmpdir(), 'market-data-')), dir = join(temp, 'wt');
  const market = (...a) => exec('git', ['-c', 'core.autocrlf=false', ...a], dir);
  try {
    if (git('-c', 'core.autocrlf=false', 'worktree', 'add', '--detach', dir, 'FETCH_HEAD').status !== 0) return { failed: `could not open the branch ${MARKET}.` };
    const p = await record({ out: dir, tableDir: join(root, 'data', 'raw', season, 'fantasy'), token, ...check });
    if (p.md && (market('add', '-A').status !== 0 || market('commit', '-q', '-m', 'popularity: check').status !== 0 || market('push', 'origin', `HEAD:refs/heads/${MARKET}`).status !== 0)) {
      return { failed: `could not commit or push to ${MARKET}. Run this again.` };
    }
    return { p };
  } finally {
    git('worktree', 'remove', '--force', dir);
    rmSync(temp, { recursive: true, force: true });
  }
}

export async function main({
  argv = process.argv, env = process.env, root = repoRoot, exec = realExec, ask = askHidden,
  fetch: fetchFn, sleep: wait, gapMs, log = console.log, error = console.error, tokenFile = TOKEN_FILE, now,
} = {}) {
  const arg = (n, d) => { const i = argv.indexOf('--' + n); return i > 0 ? argv[i + 1] : d; };
  const season = arg('season', 'E2026'), rel = `data/raw/${season}/fantasy`;
  let token = '';
  // every line goes through the mask: whatever happens, the token cannot reach the terminal
  const say = (f, m) => f(mask(m, token));
  const out = m => say(log, m), err = m => say(error, m);
  const git = (...a) => exec('git', a, root);
  const fail = (m, code = 1) => { err(m); return code; };

  // 1. the repository must be ready (checked first, so a token is not pasted for nothing)
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (branch.status !== 0) return fail('Stopped: this is not a git repository (or git is not installed).');
  if (branch.stdout.trim() !== BRANCH) return fail(`Stopped: you are on "${branch.stdout.trim()}". Switch to ${BRANCH} first (git switch ${BRANCH}).`);
  const dirty = git('status', '--porcelain', '--untracked-files=no');
  if (dirty.status !== 0) return fail('Stopped: could not read the git status.');
  if (dirty.stdout.trim()) return fail('Stopped: there are uncommitted changes. Commit or stash them first, then run this again.');
  const pulled = git('pull', '--rebase');
  if (pulled.status !== 0) return fail('Stopped: git pull --rebase failed. Fix that first (nothing was fetched from Fantasy).');

  // 2. the token and 3. the same credits pull as the workflow. A rejected token moves on: environment -> saved file -> ask.
  const sources = [() => bareToken(env.FANTAKING_TOKEN), () => savedToken(tokenFile), async () => bareToken(await ask('Paste the Fantasy token (hidden), then press Enter: '))];
  let r, rejected = false;
  const tried = new Set();
  for (const [i, source] of sources.entries()) {
    let next;
    try { next = await source(); } catch { next = ''; }
    if (!next || tried.has(next)) continue;
    token = next; tried.add(next);
    try {
      r = await pull({ root: join(root, ...rel.split('/')), token, fetch: fetchFn, sleep: wait, gapMs, log: out, warn: () => {} });
    } catch (e) {
      if (e instanceof ShapeError) return fail(`FATAL: ${e.message}\nStopping: the Fantasy API response changed. Nothing was committed.`, 2);
      return fail(`Stopped: ${e.message}. Nothing was committed.`);
    }
    if (r.status === 'ok') break;
    rejected = true;
    if (i === 1) rmSync(tokenFile, { force: true });
  }
  if (!r) return fail('Stopped: no token given.');
  if (r.status !== 'ok') return fail(`Stopped: the Fantasy backend rejected the token (HTTP 401/403): it is expired or wrong. Copy a fresh one from the browser and run this again. Nothing was changed.`);
  if (rejected) out('The old token was rejected; the new one works.');
  if (savedToken(tokenFile) !== bareToken(token)) {
    mkdirSync(dirname(tokenFile), { recursive: true });
    writeFileSync(tokenFile, bareToken(token), { mode: 0o600 });
    out(`The token is saved on this computer (${tokenFile}); the next runs will not ask for it.`);
  }
  out(`fantasy: ${r.written} new snapshot(s), ${r.unchanged} unchanged, ${r.matchdays} round(s) covered`);

  // 4. commit ONLY the new snapshots, push, 5. rebuild site/data with the workflow (generated files are only ever written there)
  const publishCredits = () => {
    if (!r.written) { out('Nothing new from Fantasy: nothing to commit.'); return 0; }
    if (git('add', '--', rel).status !== 0) return fail('Stopped: git add failed.');
    const staged = git('diff', '--cached', '--name-only');
    const names = staged.stdout.split('\n').map(s => s.trim()).filter(Boolean);
    const outside = names.filter(n => !n.startsWith(rel + '/'));
    if (staged.status !== 0 || outside.length) { git('reset', '-q', '--', ...(names.length ? names : ['.'])); return fail(`Stopped: unexpected files were staged (${outside.slice(0, 3).join(', ') || 'unknown'}); nothing was committed.`); }
    if (!names.length) { out('Nothing new to commit.'); return 0; }
    if (git('commit', '-m', 'data: fantasy credits (local pull)').status !== 0) return fail('Stopped: git commit failed.');
    let push = git('push', 'origin', BRANCH);
    if (push.status !== 0) {                                         // the bot may have pushed in the meantime: one rebase and one more try
      if (git('pull', '--rebase').status === 0) push = git('push', 'origin', BRANCH);
    }
    if (push.status !== 0) return fail('The commit is made locally but the push failed. Run "git pull --rebase" and "git push" yourself.');
    out(`Pushed ${names.length} new file(s) under ${rel}.`);
    const auth = exec('gh', ['auth', 'status'], root);
    if (auth.status === 0 && exec('gh', ['workflow', 'run', WORKFLOW, '--ref', BRANCH], root).status === 0) out(`Started the "Update data" workflow (${WORKFLOW}) on ${BRANCH}.`);
    else out('Now run the "Update data" workflow from the Actions tab on GitHub (it rebuilds site/data from the new snapshots).');
    return 0;
  };
  const credits = publishCredits();

  // 6. popularity: its own branch, in a temporary worktree, whatever happened to the credits commit
  const popularity = async () => {
    try {
      const { p, failed } = await recordMarket({ root, season, token: bareToken(token), exec, fetch: fetchFn, sleep: wait, gapMs, now, log: out });
      if (failed) return fail(`Popularity not recorded: ${failed}`);
      if (!p.md) { out('popularity: no current matchday, nothing to record.'); return 0; }
      out(p.first ? `popularity: first snapshot, ${p.rows} players and coaches, matchday ${p.md.number}.` : `popularity: ${p.changed} value(s) changed since last time, matchday ${p.md.number}.`);
      if (p.unmatched) out(`popularity ids not in players/table: ${p.unmatched.notInTable.join(', ') || 'none'}; only in players/table: ${p.unmatched.tableOnly.join(', ') || 'none'}`);
      return 0;
    } catch (e) {
      return fail(`Popularity not recorded: ${e.message}`, e instanceof ShapeError ? 2 : 1);
    }
  };
  const market = await popularity();
  return credits || market;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(await main());
