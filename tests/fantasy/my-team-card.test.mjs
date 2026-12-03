// My Team card: it is built from the player card's dialog parts; the header says what is left of the cap and the team's Value; Cancel / Save.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadIcons } from '../../site/core/icons.js';
import { cardHtml, headerValues, CARD_ICONS } from '../../site/fantasy/my-team/team-card.js';
import { FORMATIONS, emptyTeam } from '../../site/core/team-model.js';

const site = rel => readFileSync(new URL('../../site/' + rel, import.meta.url), 'utf8');
await loadIcons(CARD_ICONS, async name => site(`assets/icons/${name}.svg`));

test('header, chips and icon buttons are the player card parts', () => {
  const html = cardHtml();
  for (const key of ['header', 'header-actions', 'cr-box', 'cr-box-label', 'cr-box-value', 'value-chip', 'value-chip-label', 'value-chip-value', 'window-buttons', 'view-buttons', 'view-button', 'view-icon'])
    assert.ok(html.includes(`data-part="fantasy.player-card.${key}"`), key);
  assert.ok(html.includes('class="fw-card-controls"') && html.includes('data-close-slot'));
  assert.deepEqual([...html.matchAll(/data-formation="([\d-]+)"/g)].map(m => m[1]), FORMATIONS);
});

test('every button and field has an accessible name', () => {
  const html = cardHtml();
  for (const label of ['Rename the team', 'Save the name', 'Team name', 'Credit cap']) assert.ok(html.includes(`aria-label="${label}"`), label);
  assert.match(html, /<span>Undo<\/span>/);
  assert.match(html, /<span>Reset<\/span>/);
});

test('the dialog is the card dialog: same classes, backdrop click, Esc and focus return', () => {
  const src = site('fantasy/my-team/team-card.js');
  for (const piece of ["className = 'fw-dialog'", 'class="fw-close"', 'showModal()', 'dialog.oncancel', 'e.target === dialog', 'previous?.focus?.()', "addEventListener('hashchange', close)"])
    assert.ok(src.includes(piece), piece);
});

test('header: remaining, a slash, the CR box whose number is the cap field, then the Value chip; no credits bar anywhere', () => {
  const html = cardHtml();
  assert.match(html, /data-left><\/span><span data-part="fantasy\.my-team\.credits-left" aria-hidden="true">\/<\/span><label class="fw-cr-box" data-part="fantasy\.player-card\.cr-box"><span data-part="fantasy\.player-card\.cr-box-label">CR<\/span><span data-part="fantasy\.player-card\.cr-box-value"><input data-part="fantasy\.my-team\.cap-input" data-cap/);
  assert.ok(html.indexOf('data-cap') < html.indexOf('value-chip-label">Value<'));
  assert.ok(!/credits-bar|credits-fill|cap-meter|cap-status|CREDITS/.test(html));
  for (const rel of ['fantasy/my-team/gallery-view.js', 'fantasy/my-team/team-card.js', 'theme/fantasy/my-team.css']) assert.ok(!/credits-bar|credits-fill/.test(site(rel)), rel);
});

test('footer: Cancel, then Save as the main button', () => {
  assert.match(cardHtml(), /<footer data-part="fantasy\.my-team\.card-footer"><button type="button" data-part="fantasy\.my-team\.footer-button" data-cancel>Cancel<\/button><button type="button" data-part="fantasy\.my-team\.footer-button" data-main data-save>Save<\/button><\/footer>/);
});

test('header figures: one decimal left (below 0 when over), the Value in its format, "-" without one', () => {
  const team = { ...emptyTeam('T', '2-2-1', '20'), starters: ['a', 'b', null, null, null] };
  const lookups = { crOf: id => ({ a: 12, b: 10.5 })[id], valueOf: id => ({ a: 1.5 })[id] ?? null, pirOf: id => ({ a: 18, b: 3 })[id] };
  assert.deepEqual(headerValues(team, lookups), { left: '-2.5', value: '1.50' });
  assert.deepEqual(headerValues(emptyTeam('E', '2-2-1', '20'), lookups), { left: '20.0', value: '-' });
  assert.equal(headerValues(team, lookups, v => v.toFixed(1) + 'x').value, '1.5x');
});

test('a working copy: the saved team changes only on Save; Cancel and Close leave it', () => {
  const src = site('fantasy/my-team/team-card.js');
  assert.ok(src.includes('let entry = startHistory(saved)') && src.includes("$('[data-save]').onclick = () => { onSave(get().team); done(); }") && src.includes("$('[data-cancel]').onclick = done"));
});
