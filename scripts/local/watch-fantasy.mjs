// Watch the Fantasy popularity from YOUR computer: one check now, then one every hour, recorded like the pull does (branch market-data).
// Usage:  npm run fantasy:watch        Ctrl+C stops it. Nothing else starts it.
// Popularity only: no credits, no stats, no "Update data", no site rebuild. The token is the one npm run fantasy:pull saved; it is never asked,
// printed or changed here. No retries: a rejected token, a refusal (401 / 403) or too many requests (429) stops it; a lost connection skips the hour.
// Exit codes: 0 = stopped by you, 1 = stopped (the line says why), 2 = the Fantasy API shape changed.
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { bareToken, mask, AuthError, ShapeError } from '../fetch/fantasy.mjs';
import { TOKEN_FILE, savedToken, realExec, recordMarket, repoRoot } from './pull-fantasy.mjs';

export const HOUR = 3600_000;
const stamp = d => d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export async function main({
  argv = process.argv, env = process.env, root = repoRoot, exec = realExec, fetch: fetchFn = (u, o) => fetch(u, o), sleep, gapMs,
  log = console.log, tokenFile = TOKEN_FILE, clock = () => new Date(), signal, pause = ms => delay(ms, true, { signal }).catch(() => false),
} = {}) {
  const i = argv.indexOf('--season'), season = i > 0 ? argv[i + 1] : 'E2026';
  let token = '';
  const line = m => log(mask(`${stamp(clock())}  ${m}`, token));
  while (!signal?.aborted) {
    token = bareToken(env.FANTAKING_TOKEN) || savedToken(tokenFile);
    if (!token) { line('stopped: no saved token. Run npm run fantasy:pull first.'); return 1; }
    let refused = false;
    const seen = async (url, opts) => { const res = await fetchFn(url, opts); if (res.status === 429) refused = true; return res; };
    try {
      const r = await recordMarket({ root, season, token, exec, fetch: seen, sleep, gapMs, retries: 0, now: clock(), log: () => {} });
      if (r.failed) line(`skipped: ${r.failed}`);
      else if (!r.p.md) line('no current matchday, nothing to record');
      else line(r.p.first ? `first snapshot, ${r.p.rows} values` : `${r.p.changed} value(s) changed`);
    } catch (e) {
      if (e instanceof AuthError) { line(`stopped: the Fantasy backend rejected the token (${e.message}). Run npm run fantasy:pull with a fresh one.`); return 1; }
      if (refused) { line('stopped: too many requests (HTTP 429). Wait before you start it again.'); return 1; }
      if (e instanceof ShapeError) { line(`stopped: ${e.message}`); return 2; }
      line(`skipped: ${e.message}`);
    }
    if (!await pause(HOUR)) break;
  }
  line('stopped.');
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const stop = new AbortController();
  process.on('SIGINT', () => stop.abort());   // a check that is running finishes first, so no temporary worktree is left behind
  process.exitCode = await main({ signal: stop.signal });
}
