// Draws the assembly screen. Like view.js it decides nothing: main.js handles
// the taps and team.js holds the rules.
import { applyPart, PART_CHANGES } from '../rules/parts.js';
import {
  isTeamReady, memberFor, ownerOf, partsForSlot, SLOTS,
} from '../rules/team.js';
import { pieceArt } from './shapes.js';

const SLOT_NAMES = { arm: 'Arm', head: 'Head', back: 'Back' };

// `chosen` is { ally, slot }: whose details are open, and which slot.
export function renderAssembly(data, team, chosen) {
  const focused = document.activeElement?.dataset?.key;
  const ready = isTeamReady(data, team);
  const member = memberFor(team, chosen.ally);
  document.getElementById('assembly').innerHTML = `
    <header><h1>Build your team</h1>
      <button data-tap="quickFill" data-key="quickFill" class="small" ${ready ? 'disabled' : ''}>Quick Fill</button>
    </header>
    <div class="row roster">${Object.keys(data.allies).map((id) => allyCard(data, team, chosen, id)).join('')}</div>
    <section class="details" aria-label="Chosen ally">${member ? details(data, team, member, chosen.slot) : ''}</section>
    ${team.length ? startingRow(data, team, member) : ''}
    <p class="hint" role="status">${hint(data, team, member)}</p>
    <button data-tap="start" data-key="start" class="main" ${ready ? '' : 'disabled'}>Start Battle</button>`;
  // Redrawing replaces the buttons, so give keyboard users their place back.
  if (focused) document.querySelector(`#assembly [data-key="${focused}"]`)?.focus();
}

function allyCard(data, team, chosen, id) {
  const ally = data.allies[id];
  const member = memberFor(team, id);
  const count = member ? SLOTS.filter((slot) => member.parts[slot]).length : 0;
  const full = !member && team.length >= data.rules.teamSize;
  const note = member ? `${count} of ${SLOTS.length} parts` : (full ? 'Team is full' : 'Tap to add');
  return `<button data-tap="ally" data-key="ally-${id}" data-ally="${id}"
    class="card ${member ? 'in-team' : ''}" aria-pressed="${chosen.ally === id}" ${full ? 'disabled' : ''}>
    ${pieceArt(ally.class, member?.parts)}<b>${ally.name}</b><small>${note}</small></button>`;
}

function details(data, team, member, slot) {
  const ally = data.allies[member.ally];
  const { name, health, move } = data.classes[ally.class];
  const slots = SLOTS.map((id) => `<button data-tap="slot" data-key="slot-${id}" data-slot="${id}"
    class="choice" aria-pressed="${slot === id}">${data.parts[member.parts[id]]?.name ?? 'Empty'}<small>${SLOT_NAMES[id]}</small></button>`);
  return `<div class="portrait">
      <div class="picture">${pieceArt(ally.class, member.parts)}</div>
      <div><h2>${ally.name} <small>${name}</small></h2>
        <p>${health} health, moves ${move}</p><p class="soft">${ally.quirk}</p></div>
      <button data-tap="remove" data-key="remove" class="small">Remove</button>
    </div>
    <div class="row">${slots.join('')}</div>
    ${slot ? partChoices(data, team, member, slot) + beforeAndAfter(data, member, slot) : ''}`;
}

function partChoices(data, team, member, slot) {
  const choices = partsForSlot(data, slot).map((id) => {
    const owner = ownerOf(team, id);
    const worn = owner === member;
    const note = worn ? 'Attached' : (owner ? `On ${data.allies[owner.ally].name}` : 'Spare');
    return `<button data-tap="part" data-key="part-${id}" data-part="${id}"
      class="choice part" aria-pressed="${worn}">${data.parts[id].name}<small>${note}</small></button>`;
  });
  return `<div class="row">${choices.join('')}</div>`;
}

function beforeAndAfter(data, member, slot) {
  const { class: classId } = data.allies[member.ally];
  const skill = data.skills[data.classes[classId].skills[PART_CHANGES[slot]]];
  const part = data.parts[member.parts[slot]];
  const changed = part && applyPart(skill, part);
  return `<div class="compare"><h3>${skill.name}</h3>
    <p><b>Before:</b> ${skill.text}</p>
    <p><b>After:</b> ${changed ? `${changed.text}. <mark>${changed.part.text}</mark>` : 'attach a part to change it'}</p></div>`;
}

function startingRow(data, team, member) {
  const squares = Array.from({ length: data.board.cols }, (_, i) => {
    const col = i + 1;
    const here = team.find((m) => m.col === col);
    const who = here ? data.allies[here.ally] : null;
    return `<button data-tap="col" data-key="col-${col}" data-col="${col}" class="start-square"
      aria-label="Starting square ${col}: ${who ? who.name : 'empty'}" aria-pressed="${Boolean(here) && here === member}"
      ${member ? '' : 'disabled'}>${who ? pieceArt(who.class, here.parts) : ''}</button>`;
  });
  return `<div class="starting"><p class="soft">${member ? `Tap where ${data.allies[member.ally].name} starts` : 'Starting squares'}</p>
    <div class="row">${squares.join('')}</div></div>`;
}

function hint(data, team, member) {
  const missing = data.rules.teamSize - team.length;
  if (missing > 0) return `Choose ${missing} more ${missing === 1 ? 'ally' : 'allies'}`;
  const unfinished = team.filter((m) => SLOTS.some((slot) => !m.parts[slot]));
  if (unfinished.length === 0) return 'Ready to go';
  // Talk about the ally on screen first, if it still needs something.
  const next = unfinished.includes(member) ? member : unfinished[0];
  const empty = SLOTS.filter((slot) => !next.parts[slot]).map((slot) => SLOT_NAMES[slot].toLowerCase());
  return `${data.allies[next.ally].name} needs: ${empty.join(', ')}`;
}
