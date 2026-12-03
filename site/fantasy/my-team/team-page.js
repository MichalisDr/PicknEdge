/* The My Team page (#fantasy/my-team): a personal virtual team builder, kept in this browser only. The page shows the gallery of team slots
   (gallery-view.js) under the Players / Teams title (same parts, same wrapper), with the number of teams beside it; a slot opens the team card
   (team-card.js), which edits a copy: the page keeps the teams and saves them when the card is saved, a team is deleted or a new one is created.
   Credits, Value, portraits and the court cards come from the Season view, the roster and the schedule. */
import { Data } from '../../core/data.js';
import * as Elig from '../../core/eligibility.js';
import { esc } from '../../core/html.js';
import { loadIcons } from '../../core/icons.js';
import { VENUE_ICONS } from '../../core/venue.js';
import { teamCode, teamLogo } from '../../core/teams.js';
import { emptyTeam, nextTeamName } from '../../core/team-model.js';
import { load, save } from './team-store.js';
import { GALLERY_ICONS, galleryHtml, teamCountText } from './gallery-view.js';
import { shortName } from '../tables/table-name-cell.js';
import { open as openCard, CARD_ICONS } from './team-card.js';

const status = text => `<p class="fw-empty" role="status">${esc(text)}</p>`;

/** The page; count: the "x / 2 teams" beside the title, once the teams are known. */
export const pageHtml = (body = '', count = '') => `<section class="fantasy-stats fw-workbench mt-page"><div data-part="fantasy.stat-table.title-row"><h1 data-part="fantasy.stat-table.heading-title">My Team</h1>${count ? `<span data-part="fantasy.my-team.team-count">${esc(count)}</span>` : ''}</div>${body}</section>`;

/** What a court card shows of a player: Season averages, credits and value (Data.fantasyInfo), the team's next game (Data.nextGame, the player card's source). */
export function courtPlayer(id, { roster, season, nextOf }) {
  const entry = roster.players[id], row = season.row(id);
  if (!entry && !row) return { unavailable: true };   // the player left the data; the team keeps the id
  const offRoster = !!entry && !entry.active, team = row?.team ?? entry?.team, next = offRoster ? null : nextOf.get(team);   // the old club's next game is not theirs
  const fullName = entry?.name ?? row?.name ?? id, average = metric => Data.formatMetric(metric, season.get(id, metric)?.value ?? null);
  return {
    fullName, name: shortName(entry, fullName), portrait: entry?.portrait ?? null, logo: teamLogo(roster, team) ?? null, offRoster, pos: row?.pos ?? entry?.pos, teamCode: teamCode(roster, team),
    next: next ? { home: next.home, code: teamCode(roster, next.opp) } : null, info: Data.fantasyInfo(id, 'season'), pir: average('pir'), min: average('min'),
  };
}

/** Wins and losses of every team in the games played: rows = Data.games('teams') ({ game, team, opp, pts }); a team won when it scored more than the
    other team of that game. -> { team: { w, l } }. */
export function seasonRecords(rows) {
  const pts = new Map(rows.map(r => [`${r.game}|${r.team}`, Number(r.pts)])), out = {};
  for (const r of rows) {
    const own = Number(r.pts), other = pts.get(`${r.game}|${r.opp}`), t = (out[r.team] ??= { w: 0, l: 0 });
    if (!Number.isFinite(own) || !Number.isFinite(other) || own === other) continue;
    if (own > other) t.w += 1; else t.l += 1;
  }
  return out;
}

/** The W-L and WIN % of a record ('7-3', '70': a whole number, so both fit side by side in the card), or null without a game. */
export const recordText = r => (r && r.w + r.l ? { wl: `${r.w}-${r.l}`, pct: String(Math.round((100 * r.w) / (r.w + r.l))) } : null);

/** What the coach card and the coach picker show of a head coach (roster.coaches, "C" + person code): names, portrait or team logo, team, next game, and
    the season record of the team. An id the roster no longer has is an unavailable coach. */
export function courtCoach(id, { roster, nextOf, records }) {
  const entry = roster.coaches?.[id];
  if (!entry) return { unavailable: true };
  const next = nextOf.get(entry.team) ?? null;
  return {
    id, fullName: entry.name, last: entry.last ?? entry.name, name: shortName(entry, entry.name), portrait: entry.portrait ?? null, logo: teamLogo(roster, entry.team) ?? null,
    team: entry.team, teamCode: teamCode(roster, entry.team), next: next ? { home: next.home, code: teamCode(roster, next.opp) } : null, nextGame: next, record: recordText(records[entry.team]),
  };
}

/** The players the picker offers: those of the Season view (they have played) who are still on a roster. filter = what the Filters drawer and the
    minimum thresholds read, as on the Players table (Season window): team, credits, value, games, minutes, PIR, and listed = over the thresholds
    (rule: manifest.eligibility; avail: the view of its availability window, or null). nextGame = the team's next game for the name cell. */
export function pickerPool({ roster, season, nextOf, rule = null, avail = null }) {
  return season.keys.filter(id => roster.players[id]?.active).map(id => {
    const player = courtPlayer(id, { roster, season, nextOf }), team = season.row(id)?.team ?? roster.players[id].team, value = m => season.get(id, m)?.value ?? null;
    const filter = { team, cr: player.info?.cr ?? null, value: player.info?.value ?? null, gp: value('gp') ?? 0, min: value('min'), pir: value('pir') };
    filter.listed = Elig.listed(rule, 'season', filter, avail ? (avail.get(id, 'gp')?.value ?? 0) : null);
    return { id, ...player, nextGame: nextOf.get(team) ?? null, filter };
  });
}

export async function mount(target) {
  target.innerHTML = pageHtml(status('Loading data…'));
  const loading = target.firstElementChild;
  let roster, season, nextOf, rule, avail, records;
  try {
    let manifest;
    let teamGames;
    [roster, season, manifest, teamGames] = await Promise.all([Data.roster(), Data.view('players', 'season'), Data.manifest(), Data.games('teams'), Data.metrics(), loadIcons([...new Set([...CARD_ICONS, ...GALLERY_ICONS, ...VENUE_ICONS])])]);
    /* The picker lists the players over the Players table's minimum thresholds (Season window), unless its Filters switch says otherwise. */
    records = seasonRecords(teamGames);   // the coach card's W-L and WIN %
    rule = manifest.eligibility ?? null;
    avail = rule?.availability ? await Data.view('players', rule.availability.window).catch(() => null) : null;
    /* Without a schedule the cards simply show no next opponent. */
    nextOf = new Map(await Promise.all(Object.keys(roster.teams).map(async t => [t, await Data.nextGame(t).catch(() => null)])));
  } catch (e) {
    if (loading.isConnected) target.innerHTML = pageHtml(status('Could not load the data: ' + e.message));
    return;
  }
  if (!loading.isConnected) return;   // another page was opened while the data was loading

  const teams = load();
  /* The gallery's circles need only the name and the picture. */
  const pictureOf = id => {
    const player = courtPlayer(id, { roster, season, nextOf });
    return player.unavailable ? null : { name: player.fullName, portrait: player.portrait, logo: player.logo };
  };
  const number = (id, metric) => season.get(id, metric)?.value ?? null;
  const lookups = {
    crOf: id => Data.fantasyInfo(id, 'season')?.cr ?? null, valueOf: id => Data.fantasyInfo(id, 'season')?.value ?? null, pirOf: id => number(id, 'pir'),
    format: v => Data.formatMetric('value', v),   // the Value chip's format, as on the player card
  };
  let players = null;   // built when the picker is first opened
  let confirming = null;   // the team whose trash was pressed
  const $ = s => target.querySelector(s);
  const keep = () => save(teams);

  /* The card of team i; i === teams.length is a new team, added only when its card is saved. */
  function openTeam(i, renaming = false) {
    const isNew = i === teams.length;
    openCard({
      team: isNew ? emptyTeam(nextTeamName(teams)) : teams[i], renaming, lookups,
      playerOf: id => courtPlayer(id, { roster, season, nextOf }),
      coachOf: id => courtCoach(id, { roster, nextOf, records }),
      pool: () => (players ??= pickerPool({ roster, season, nextOf, rule, avail })),
      coaches: () => Object.keys(roster.coaches ?? {}).map(id => courtCoach(id, { roster, nextOf, records })),
      roster,
      /* The player card of the tables, as it is: it stacks over the team card and gives the focus back to the slot. Imported when needed: it needs a window. */
      openPlayer: async (id, trigger) => (await import('../cards/card.js')).open('players', id, { previous: trigger }),
      onSave: team => { teams[i] = team; keep(); draw(); },
    }, () => ($(`[data-open-team="${i}"]`) ?? $('[data-create-team]') ?? $('[data-open-team]'))?.focus());   // the gallery was redrawn: the focus goes to the new button
  }

  function draw(focus = null) {
    target.innerHTML = pageHtml(galleryHtml(teams, { playerOf: pictureOf }, confirming), teamCountText(teams));
    target.querySelector('[data-part="fantasy.my-team.gallery"]').onclick = e => {
      const button = e.target.closest('button');
      if (!button) return;
      const d = button.dataset, i = Number(d.openTeam ?? d.renameTeam ?? d.trashTeam ?? d.deleteTeam ?? d.keepTeam);
      if (d.createTeam !== undefined) return openTeam(teams.length);
      if (d.openTeam !== undefined || d.renameTeam !== undefined) return openTeam(i, d.renameTeam !== undefined);
      /* The trash asks in place: Delete and Cancel stand where it was. */
      if (d.trashTeam !== undefined) { confirming = i; return draw(`[data-keep-team="${i}"]`); }
      if (d.keepTeam !== undefined) { confirming = null; return draw(`[data-trash-team="${i}"]`); }
      if (d.deleteTeam !== undefined) { teams.splice(i, 1); confirming = null; keep(); draw('[data-create-team]'); }
    };
    if (focus) $(focus)?.focus();
  }
  draw();
}
