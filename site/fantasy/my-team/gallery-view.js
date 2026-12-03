/* My Team gallery, markup only: one slot per team (at most MAX_TEAMS) and, while there is room, a dashed "Create team" slot of the same size. A team slot
   has its name at the top left with a pencil (rename), a trash button at the right that turns into Delete and Cancel in the same place, then the formation
   and the number of players, then the five starter portraits. The slot itself opens the team card: its name is a button stretched over the slot, so the
   pencil and the trash are never inside another button. Every element has a data-part equal to its theme / sizes key. */
import { esc } from '../../core/html.js';
import { icon } from '../../core/icons.js';
import { MAX_TEAMS, playerCount } from '../../core/team-model.js';
import { portraitHtml, emptyPortraitHtml } from './court-view.js';

/** Icons to load (core/icons.js loadIcons) before the gallery is drawn. */
export const GALLERY_ICONS = ['pencil', 'trash'];

const part = key => `data-part="fantasy.my-team.${key}"`;
const starterHtml = (id, playerOf) => (id ? portraitHtml(playerOf(id)) : emptyPortraitHtml());
const players = n => `${n} player${n === 1 ? '' : 's'}`;
const iconButton = (attrs, name, label) => `<button type="button" ${part('team-slot-icon')} ${attrs} aria-label="${esc(label)}" title="${esc(label)}">${icon(name)}</button>`;

/** The header's count: "1 / 2 teams". */
export const teamCountText = teams => `${teams.length} / ${MAX_TEAMS} teams`;

/** One team. lookups: { playerOf(id) -> { name, portrait } | null }. confirming: the trash was pressed, Delete and Cancel stand in its place. */
export function teamSlotHtml(team, index, { playerOf }, confirming = false) {
  const n = playerCount(team);
  const actions = confirming
    ? `<span ${part('team-slot-confirm')}><button type="button" ${part('delete-button')} data-delete-team="${index}" aria-label="Delete ${esc(team.name)}">Delete</button><button type="button" ${part('cancel-delete')} data-keep-team="${index}">Cancel</button></span>`
    : iconButton(`data-trash-team="${index}"`, 'trash', `Delete ${team.name}`);
  return `<div ${part('team-slot')} data-team-slot="${index}">
    <span ${part('team-slot-header')}><span ${part('team-slot-title')}><button type="button" ${part('team-slot-open')} data-open-team="${index}" aria-label="${esc(`Open ${team.name}, formation ${team.formation}, ${players(n)}`)}">${esc(team.name)}</button>${iconButton(`data-rename-team="${index}"`, 'pencil', `Rename ${team.name}`)}</span>${actions}</span>
    <span ${part('team-slot-count')}>${esc(team.formation)} · ${players(n)}</span>
    <span ${part('portrait-row')}>${team.starters.map(id => starterHtml(id, playerOf)).join('')}</span>
  </div>`;
}

const createHtml = () => `<button type="button" ${part('create-slot')} data-create-team><span ${part('create-icon')} aria-hidden="true">+</span>Create team</button>`;

/** The gallery; confirming = the index of the team whose trash was pressed, or null. */
export const galleryHtml = (teams, lookups, confirming = null) => `<div ${part('gallery')}>${teams.map((team, i) => teamSlotHtml(team, i, lookups, i === confirming)).join('')}${teams.length < MAX_TEAMS ? createHtml() : ''}</div>`;
