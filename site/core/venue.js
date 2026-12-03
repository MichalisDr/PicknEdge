/* Home / away of a game, drawn the same way everywhere: a house (home) or a plane (away) icon from assets/icons, before the opponent's code.
   The icon is core/icons.js's inline <svg>: 1em square in currentColor, so it takes the font size and colour of the text around it (each place's own type ladder).
   The one helper for My Team (player and coach cards), the player card's next-game button, the box scores, the table name cell and the per-game bar tooltips. */
import { icon } from './icons.js';

/** Icons to load (core/icons.js loadIcons) before anything here is drawn. */
export const VENUE_ICONS = ['house', 'plane'];

/** 'Home' or 'Away': the icon's accessible name. */
export const venueLabel = home => (home ? 'Home' : 'Away');

/** The house or plane icon alone, labelled for screen readers. */
export const venueIcon = home => `<span class="fw-venue" data-venue="${home ? 'home' : 'away'}">${icon(home ? 'house' : 'plane', venueLabel(home))}</span>`;

/** The icon then the opponent: codeHtml must already be escaped. */
export const venueOpponent = (home, codeHtml) => `${venueIcon(home)} ${codeHtml}`;
