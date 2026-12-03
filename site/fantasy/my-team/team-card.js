/* The team card of My Team, as a dialog: the same dialog, header, chips and icon buttons as the player and team cards (their classes and data-parts),
   plus the name editor. The header reads: the name and its pencil, what is left of the credits, a slash and the CR cap (the player card's CR box, whose
   number is the cap's field), the team's Value chip (the player card's), and Close. The card edits a working copy of the team, with its own Undo: Save
   hands it to the page, which keeps it; Cancel, Close, Esc and a click outside leave the saved team as it was. It is drawn once and then updated in
   place, so a click that follows an edit of the name or the cap is never lost to a redraw. */
import { esc } from '../../core/html.js';
import { icon } from '../../core/icons.js';
import { courtHtml, benchHtml } from './court-view.js';
import { mountPicker, slotRequest } from './picker.js';
import { FORMATIONS, change, undo, clearPlayers, idsOf, remainingCredits, removePlayer, setCap, setFormation, setName, setPlayer, startHistory, teamValue } from '../../core/team-model.js';

/** Icons to load (core/icons.js loadIcons) before the card is opened. */
export const CARD_ICONS = ['pencil', 'check', 'undo', 'reset', 'search', 'funnel'];   // search and funnel: the picker's toolbar (the Players toolbar's)

const CARD = 'fantasy.player-card.';
const part = key => `data-part="fantasy.my-team.${key}"`;

const nameButton = (attrs, iconName, label) => `<button ${attrs} ${part('name-button')} aria-label="${label}" title="${label}">${icon(iconName)}</button>`;
const toolButton = (action, iconName, label) => `<button type="button" data-part="${CARD}view-button" data-action="${action}"><span data-part="${CARD}view-icon" aria-hidden="true">${icon(iconName)}</span><span>${label}</span></button>`;

/** The card without its values (update() fills them in). The empty close slot takes the dialog's close button. */
export function cardHtml() {
  return `<header class="fw-identity" data-part="${CARD}header">
    <div ${part('card-identity')}>
      <div ${part('name-editor')} data-name-view><h2></h2>${nameButton('type="button" data-rename', 'pencil', 'Rename the team')}</div>
      <form ${part('name-editor')} data-name-form hidden><input ${part('name-input')} data-name-input aria-label="Team name" autocomplete="off">${nameButton('type="submit"', 'check', 'Save the name')}</form>
      <span ${part('credits')}><span ${part('credits-left')} data-left></span><span ${part('credits-left')} aria-hidden="true">/</span><label class="fw-cr-box" data-part="${CARD}cr-box"><span data-part="${CARD}cr-box-label">CR</span><span data-part="${CARD}cr-box-value"><input ${part('cap-input')} data-cap inputmode="decimal" aria-label="Credit cap" autocomplete="off"></span></label></span>
      <span class="fw-value-chip" data-part="${CARD}value-chip"><span data-part="${CARD}value-chip-label">Value</span><span data-part="${CARD}value-chip-value" data-value></span></span>
    </div>
    <div data-part="${CARD}header-actions"><span data-close-slot></span></div>
  </header>
  <div class="fw-card-controls">
    <div role="group" aria-label="Formation" data-part="${CARD}window-buttons">${FORMATIONS.map(f => `<button type="button" data-formation="${f}">${f}</button>`).join('')}</div>
    <div role="group" aria-label="Team actions" data-part="${CARD}view-buttons">${toolButton('undo', 'undo', 'Undo')}${toolButton('reset', 'reset', 'Reset')}</div>
  </div>
  <div ${part('card-body')} data-card-body><div ${part('card-main')} data-body></div></div>
  <footer ${part('card-footer')}><button type="button" ${part('footer-button')} data-cancel>Cancel</button><button type="button" ${part('footer-button')} data-main data-save>Save</button></footer>`;
}

/** The figures of the header: what is left of the cap (one decimal, below 0 when over it) and the team's Value (formatted by format(v)), '-' without
    them. lookups: { crOf, valueOf, pirOf }. */
export function headerValues(team, lookups, format = v => v.toFixed(2)) {
  const left = remainingCredits(team, lookups.crOf), value = teamValue(team, lookups);
  return { left: left === null ? '-' : left.toFixed(1), value: value === null ? '-' : format(value) };
}

let dialog = null;

/** Open the card on a working copy of team. renaming: start with the name in its editor. lookups: { crOf, valueOf, pirOf, format } (format: the Value's
    format); playerOf: the court card's data (court-view.js); pool: the players of the picker, roster: its teams; openPlayer(id, trigger): the existing
    player card, on top of this one; coachOf / coaches: the coach card's data and the coach picker's list; onSave(team) keeps the copy. onClose runs after the card is closed by the person (not when the route changes under it). */
export function open({ team: saved, renaming = false, lookups, playerOf, coachOf, pool, coaches, roster, openPlayer, onSave }, onClose) {
  close();
  const previous = document.activeElement;
  dialog = document.createElement('dialog');
  dialog.className = 'fw-dialog';
  dialog.innerHTML = '<button type="button" class="fw-close" aria-label="Close card">×</button><div class="fw-card"></div>';
  const root = dialog.querySelector('.fw-card'), closeButton = dialog.querySelector('.fw-close');
  root.innerHTML = cardHtml();
  root.querySelector('[data-close-slot]').replaceWith(closeButton);
  const $ = s => root.querySelector(s);
  const view = $('[data-name-view]'), form = $('[data-name-form]'), nameInput = $('[data-name-input]'), capInput = $('[data-cap]');
  let entry = startHistory(saved);   // the working copy and its Undo
  const get = () => entry, set = next => { entry = next; };

  const posOf = id => playerOf(id)?.pos;   // a player's position, for the formation change
  let drawn = '';   // what the court and the bench show now
  function drawBody(team) {
    const key = `${team.formation}|${team.starters.join()}|${team.bench.join()}`;
    if (key === drawn) return;
    closePicker(false);   // the slot it was opened for may be gone or have another position
    drawn = key;
    const before = slotCentres();
    $('[data-body]').innerHTML = courtHtml(team, playerOf) + benchHtml(team, playerOf, coachOf);
    moveSlots(before);
  }

  /* Large screens: a starter slot stands at a fixed place on the court; when the formation moves it, it glides from where it was (court-row.move-*). */
  const starterSlots = () => [...root.querySelectorAll('[data-position-row] > [data-slot]')];
  const centre = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const slotCentres = () => new Map(starterSlots().map(el => [el.dataset.slot, centre(el)]));
  function moveSlots(before) {
    if (!before.size || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    for (const el of starterSlots()) {
      const from = before.get(el.dataset.slot), style = getComputedStyle(el);
      if (!from || style.position !== 'absolute') continue;   // narrow screens: the slots are in rows
      const to = centre(el), dx = from.x - to.x, dy = from.y - to.y;
      if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: parseFloat(style.transitionDuration) * 1000, easing: style.transitionTimingFunction });
    }
  }

  /* The picker, for one empty slot at a time. Picking is an edit like any other, so Undo takes it back. */
  let picker = null;   // { el, slot: 'starters:2' }
  const slotElement = slot => root.querySelector(`[data-slot="${slot}"]`);
  function closePicker(giveFocusBack) {
    if (!picker) return;
    const { el, slot } = picker;
    picker = null;
    el.remove();
    delete dialog.dataset.picker;
    const trigger = slotElement(slot);
    trigger?.removeAttribute('data-active');
    if (giveFocusBack) trigger?.focus();
  }
  function openPicker(slot) {
    closePicker(false);
    const [area, index] = slot.split(':'), where = { area, index: Number(index) }, { team } = get();
    dialog.dataset.picker = '';   // narrow screens: the card under the sheet does not scroll
    slotElement(slot).setAttribute('data-active', '');
    const request = slotRequest(team, where);
    const el = mountPicker($('[data-court-area]'), {   // large screens: a panel over the right of the court; narrow: a bottom sheet
      request,
      pool: request.coach ? coaches() : pool(),
      roster,
      taken: idsOf(team),
      onPick: id => {
        closePicker(false);
        edit(t => setPlayer(t, where.area, where.index, id));
        const filled = slotElement(slot);   // the focus goes to the card that took the slot's place
        (filled?.querySelector('[data-open-player]') ?? filled?.querySelector('[data-remove]'))?.focus();   // a coach card has nothing to open
      },
      onRemove: id => {   // the FILLED chip: the player leaves this team; the slot stays empty and has the focus
        closePicker(false);
        edit(t => removePlayer(t, id));
        slotElement(slot)?.focus();
      },
      onClose: () => closePicker(true),
    });
    picker = { el, slot };
  }

  function update() {
    const { team, history } = get(), figures = headerValues(team, lookups, lookups.format);
    dialog.setAttribute('aria-label', team.name);
    const title = view.querySelector('h2');
    title.textContent = title.title = team.name;
    $('[data-left]').textContent = figures.left;
    $('[data-value]').textContent = figures.value;
    root.querySelectorAll('[data-formation]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.formation === team.formation)));
    /* aria-disabled, not disabled: the button keeps the keyboard focus when there is nothing left to do. */
    $('[data-action="undo"]').setAttribute('aria-disabled', String(!history.length));
    $('[data-action="reset"]').setAttribute('aria-disabled', String(!idsOf(team).length));
    capInput.value = team.capText;
    drawBody(team);
  }
  const apply = next => { if (next !== get()) set(next); update(); };
  const edit = fn => apply(change(get(), fn(get().team)));

  const rename = on => { view.hidden = on; form.hidden = !on; };
  $('[data-rename]').onclick = () => { nameInput.value = get().team.name; rename(true); nameInput.select(); };
  const endRename = () => { rename(false); $('[data-rename]').focus(); };
  form.onsubmit = e => { e.preventDefault(); edit(team => setName(team, nameInput.value)); endRename(); };
  nameInput.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endRename(); } };   // Esc leaves the editor, not the card

  capInput.onchange = () => edit(team => setCap(team, capInput.value));   // a text that is not a number goes back to the old cap
  capInput.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); capInput.blur(); capInput.focus(); } };
  root.querySelectorAll('[data-formation]').forEach(b => { b.onclick = () => edit(team => setFormation(team, b.dataset.formation, posOf)); });
  $('[data-action="undo"]').onclick = () => apply(undo(get()));
  $('[data-action="reset"]').onclick = () => edit(clearPlayers);
  /* An empty slot (itself a button) opens the picker. On a filled one, the card opens the existing player card and the small button empties the slot;
     another player is then picked from the empty slot. */
  $('[data-body]').onclick = e => {
    const empty = e.target.closest('button[data-slot]');
    if (empty) return openPicker(empty.dataset.slot);
    const button = e.target.closest('[data-open-player], [data-remove]');
    if (!button) return;
    const slot = button.closest('[data-slot]').dataset.slot, [area, index] = slot.split(':');
    closePicker(false);
    if (button.hasAttribute('data-remove')) {
      edit(team => setPlayer(team, area, Number(index), null));
      slotElement(slot)?.focus();   // now the empty slot: Enter picks a replacement, Undo brings the player back
    } else openPlayer(get().team[area][Number(index)], button);
  };

  const done = () => { close(); previous?.focus?.(); onClose?.(); };   // the working copy is dropped
  $('[data-cancel]').onclick = done;
  $('[data-save]').onclick = () => { onSave(get().team); done(); };
  /* Esc closes the picker first, then the card. Handled on the key, so the dialog never gets its cancel while the picker is open. */
  dialog.onkeydown = e => { if (e.key === 'Escape' && picker) { e.preventDefault(); closePicker(true); } };
  closeButton.onclick = done;
  dialog.oncancel = e => { e.preventDefault(); if (picker) closePicker(true); else done(); };
  dialog.onclick = e => { if (e.target === dialog) done(); };
  update();
  document.body.append(dialog);
  dialog.showModal();
  if (renaming) $('[data-rename]').click();   // the gallery's pencil: the name is already in its editor
  else closeButton.focus();   // as on the player card, where Close is the first control; otherwise the dialog would start on the pencil
}

export function close() { if (dialog) { dialog.close(); dialog.remove(); dialog = null; } }
globalThis.window?.addEventListener('hashchange', close);
