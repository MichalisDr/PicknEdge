/* The court and the bench of the team card, markup only: a half court with the basket at the top and the starter slots in rows by position (centres, forwards,
   guards, from the formation). A filled slot is the court card: portrait on the team-colour fade, name strip, then the next opponent, CR and Value,
   and the Season PIR and MIN. The same card and empty slot are for the bench too, and for the coach (HC badge, next opponent, W-L and WIN %). Every element has a data-part equal to its theme / sizes key;
   the court lines are the shot chart's (no zones), the fade is the player card header's, the badge and the CR / Value figures are the Players name cell's. */
import { esc } from '../../core/html.js';
import { teamColour } from '../../core/team-colour.js';
import { BENCH, COACH, SIXTH_MAN, benchPositions, slotRows } from '../../core/team-model.js';
import { ShotZones } from '../shotchart/shot-zones.js';
import { figuresHtml } from '../tables/table-name-cell.js';
import { venueOpponent } from '../../core/venue.js';

const part = key => `data-part="fantasy.my-team.${key}"`;
export const POSITION_NAMES = { G: 'Guard', F: 'Forward', C: 'Center' };

/* The picture of a player: the portrait, else the team logo (as on the player card), else nothing. */
const pictureHtml = (player, logoKey) => (player.portrait ? `<img src="${esc(player.portrait)}" alt="">` : player.logo ? `<img ${part(logoKey)} src="${esc(player.logo)}" alt="">` : '');

/** The round portrait of a player (gallery and picker); player: { name, portrait, logo }, or null for a player who is not in the data any more. */
export const portraitHtml = player => `<span ${part('slot-portrait')} data-filled title="${esc(player ? player.name : 'Unavailable player')}">${player ? pictureHtml(player, 'slot-logo') : '<span aria-hidden="true">?</span>'}</span>`;

export const emptyPortraitHtml = () => `<span ${part('slot-portrait')}></span>`;

/** An empty slot: a circle with a plus and its label. */
export function emptySlotHtml(label, attrs) {
  return `<button type="button" ${part('empty-slot')} ${attrs} aria-label="Add a ${esc(label.toLowerCase())}"><span ${part('empty-circle')} aria-hidden="true">+</span><span ${part('empty-label')}>${esc(label.toUpperCase())}</span></button>`;
}

/* A figure without data draws '-' (the panel keeps its height). */
const NONE = '-', shown = value => (value === '' || value === '—' || value == null ? NONE : value);
const stat = (label, value, key = label.toLowerCase()) => `<span ${part('card-stat')} data-stat="${key}"><span ${part('card-stat-label')}>${label}</span>${esc(shown(value))}</span>`;

/* The CR box and the Value chip of the Players name cell (no sparkline). Where one has no data, a '-' of the same size takes its place; it is shown on large
   screens only, where the two fill a row of their own. */
const missing = key => (key === 'cr'
  ? `<span class="fw-cr-box" data-part="fantasy.stat-table.name-cell-cr-box" data-missing>${NONE}</span>`
  : `<span class="fw-value-chip" data-part="fantasy.stat-table.name-cell-value-chip" data-missing><span>${NONE}</span></span>`);
const figures = info => (info?.cr != null ? figuresHtml({ ...info, value: null, valueSeries: null }) : missing('cr')) + (info?.value != null ? figuresHtml({ ...info, cr: null, valueSeries: null }) : missing('value'));
const removeHtml = label => `<button type="button" ${part('card-remove')} data-remove title="Remove from the team" aria-label="${label}"><span aria-hidden="true">×</span></button>`;

const unavailableCardHtml = attrs => `<div ${part('court-card')} ${attrs} data-unavailable>
    <span ${part('card-frame')}><span ${part('card-unknown')} aria-hidden="true">?</span></span>
    <span ${part('card-strip')}><span ${part('card-name')}>Unavailable</span></span>
    <span ${part('card-panel')}>
      <span ${part('card-next-row')}><span ${part('card-next')}>No data</span><span ${part('card-figures')}>${figures(null)}</span></span>
      <span ${part('card-stats')}>${stat('PIR', '')}${stat('MIN', '')}</span>
    </span>
    ${removeHtml('Remove the unavailable player from the team')}
  </div>`;

/**
 * A filled slot. player: { name, fullName, portrait, logo, pos, teamCode, next: { home, code } | null, offRoster, info: Data.fantasyInfo | null, pir, min }
 * (pir and min are formatted Season averages), or { unavailable: true } for an id the data no longer has: the same card, which can only be removed. A figure without data draws nothing; its line keeps its height, so every card is the same size.
 * Two buttons lie over the card, never one inside the other: one covers it and opens the player card, a small one empties the slot.
 */
export function courtCardHtml(player, attrs) {
  if (player.unavailable) return unavailableCardHtml(attrs);
  const next = player.offRoster ? 'Off roster' : player.next ? venueOpponent(player.next.home, esc(player.next.code)) : '';
  return `<div ${part('court-card')} ${attrs}>
    <span ${part('card-frame')}><span data-part="fantasy.player-card.header-portrait-fade" style="${teamColour(player.teamCode)}"></span>${pictureHtml(player, 'card-logo')}</span>
    <span ${part('card-strip')}>${['G', 'F', 'C'].includes(player.pos) ? `<span data-part="fantasy.stat-table.name-cell-position-badge" title="Position">${player.pos}</span>` : ''}<span ${part('card-name')} title="${esc(player.fullName)}">${esc(player.name)}</span></span>
    <span ${part('card-panel')}>
      <span ${part('card-next-row')}><span ${part('card-next')}>${next}</span><span ${part('card-figures')}>${figures(player.info)}</span></span>
      <span ${part('card-stats')}>${stat('PIR', player.pir)}${stat('MIN', player.min)}</span>
    </span>
    <button type="button" ${part('card-open')} data-open-player title="${esc(player.fullName)}" aria-label="Open the player card of ${esc(player.fullName)}"></button>
    ${removeHtml(`Remove ${esc(player.fullName)} from the team`)}
  </div>`;
}

/**
 * The coach's card: the same card as a player's (its size, frame and fade, strip and lower panel). coach: { fullName, last, portrait, logo, teamCode,
 * next: { home, code } | null, record: { wl, pct } | null } (record: the season of the coach's team, '7-3' and '70'), or { unavailable: true }.
 * The strip has the HC badge and the surname; the panel the next opponent, then W-L and WIN %. Nothing to open: only the button that empties the slot.
 */
export function coachCardHtml(coach, attrs) {
  if (coach.unavailable) return unavailableCardHtml(attrs).replace('Remove the unavailable player from the team', 'Remove the unavailable coach from the team');
  const next = coach.next ? venueOpponent(coach.next.home, esc(coach.next.code)) : '';
  return `<div ${part('court-card')} ${attrs} data-coach>
    <span ${part('card-frame')}><span data-part="fantasy.player-card.header-portrait-fade" style="${teamColour(coach.teamCode)}"></span>${pictureHtml(coach, 'card-logo')}</span>
    <span ${part('card-strip')}><span data-part="fantasy.stat-table.name-cell-position-badge" title="Head coach">HC</span><span ${part('card-name')} title="${esc(coach.fullName)}">${esc(coach.last)}</span></span>
    <span ${part('card-panel')}>
      <span ${part('card-next-row')}><span ${part('card-next')}>${next}</span></span>
      <span ${part('card-stats')}>${stat('W-L', coach.record?.wl, 'wl')}${stat('WIN %', coach.record?.pct, 'win')}</span>
    </span>
    ${removeHtml(`Remove ${esc(coach.fullName)} from the team`)}
  </div>`;
}

const [bx, by, bw, bh] = ShotZones.COURT_BOX;
/* The shot chart's half court: its box, lines and line width. The boundary is drawn where the court is exactly that box (large screens); elsewhere the
   court is taller than a half court and its border is the boundary. */
const linesHtml = () => `<span ${part('court-lines')} aria-hidden="true"><svg viewBox="${bx} ${by} ${bw} ${bh}" preserveAspectRatio="xMidYMin meet" stroke-width="${ShotZones.LINE_WIDTH}" focusable="false"><rect data-court-boundary x="${bx}" y="${by}" width="${bw}" height="${bh}"/>${ShotZones.courtLines()}</svg></span>`;

/** The court with the starters of a team. playerOf(id) -> the player of courtCardHtml. */
export function courtHtml(team, playerOf) {
  const rows = slotRows(team.formation).map(({ position, indexes }) => `<div ${part('court-row')} data-position-row="${position}">${indexes.map(i => {
    const id = team.starters[i], attrs = `data-slot="starters:${i}"`;
    return id ? courtCardHtml(playerOf(id), attrs) : emptySlotHtml(POSITION_NAMES[position], attrs);
  }).join('')}</div>`).join('');
  /* the court box's proportions (on narrow screens the least height: the cards may need more) */
  return `<div ${part('court-area')} data-court-area><div ${part('court')} style="aspect-ratio:${bw} / ${bh}">${linesHtml()}${rows}</div></div>`;
}

/** The label above a bench slot, by its index: the 6th man, four bench players, the coach. */
export const benchLabel = index => (index === SIXTH_MAN ? '6TH MAN' : index === COACH ? 'COACH' : 'BENCH');
const benchName = (index, position) => (index === SIXTH_MAN ? `6th man (${position})` : `bench ${position}`);

/** An empty bench slot: a dashed box of the card's size with a plus; on large screens the plus is in the empty slot's circle, with the position the slot
    takes under it (team-model.js, benchPositions). */
const benchEmptyHtml = (index, position, attrs) => {
  const name = POSITION_NAMES[position];
  return `<button type="button" ${part('bench-empty')} ${attrs} aria-label="Add a ${benchName(index, name.toLowerCase())}"><span ${part('empty-circle')} aria-hidden="true">+</span><span ${part('empty-label')}>${name.toUpperCase()}</span></button>`;
};

/** The empty coach slot: as the other empty bench slots, with COACH under the plus. */
const coachEmptyHtml = attrs => `<button type="button" ${part('bench-empty')} ${attrs} aria-label="Add a coach"><span ${part('empty-circle')} aria-hidden="true">+</span><span ${part('empty-label')}>COACH</span></button>`;

/** The bench of a team: six equal slots, as wide as the court. A filled slot is the court card; coachOf(id) -> the coach of coachCardHtml. */
export function benchHtml(team, playerOf, coachOf = () => ({ unavailable: true })) {
  const positions = benchPositions(team.formation);
  const slots = Array.from({ length: BENCH }, (_, i) => {
    const id = team.bench[i], attrs = `data-slot="bench:${i}"`;
    const content = i === COACH ? (id ? coachCardHtml(coachOf(id), attrs) : coachEmptyHtml(attrs)) : id ? courtCardHtml(playerOf(id), attrs) : benchEmptyHtml(i, positions[i], attrs);
    /* on large screens BENCH is written once, over the first bench slot; the label of the others keeps its height */
    return `<div ${part('bench-slot')}><span${i > SIXTH_MAN + 1 && i < COACH ? ' data-repeat' : ''} ${part('bench-label')}>${benchLabel(i)}</span>${content}</div>`;
  }).join('');
  return `<div ${part('bench')}><div ${part('bench-row')}>${slots}</div></div>`;
}
