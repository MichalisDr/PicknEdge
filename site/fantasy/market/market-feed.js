/* Reads the popularity files of the branch market-data straight from GitHub, so a new pull shows without rebuilding the site
   (GitHub caches them for about 5 minutes). The files and their format: scripts/fetch/popularity.mjs. */
export const MARKET_BASE = 'https://raw.githubusercontent.com/MichalisDr/PicknEdge/market-data/';

export async function loadMarket({ base = MARKET_BASE, fetch: fetchFn = (u, o) => fetch(u, o) } = {}) {
  const read = async path => {
    const res = await fetchFn(base + path);
    if (!res.ok) throw new Error(`Could not load ${path} (HTTP ${res.status})`);
    return res.text();
  };
  const [first, players, status] = (await Promise.all(['first.json', 'players.json', 'status.json'].map(read))).map(t => JSON.parse(t));
  const days = await Promise.all((status.days || []).map(day => read(`changes/${day}.jsonl`)));
  return { first, players, status, lines: days.flatMap(text => text.split('\n').filter(Boolean).map(l => JSON.parse(l))) };
}
