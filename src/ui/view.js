// Draws the battle and plays back what happened. It never decides anything:
// main.js receives the taps and works out what they mean.
import { getAims, getEnemyInfo, getUnit, canUndo } from '../rules/battle.js';
import { allSquares, includes, isHeadstone, key, living, same } from '../rules/grid.js';
import { highlights, preview, readyAction } from './selection.js';
import { headstoneArt, pieceArt, thornArt } from './shapes.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const SKILL_KINDS = { basic: 'Basic', area: 'Area', utility: 'Utility' };

const STATUS = {
  burn: { mark: 'Burn', text: (b) => `burning for ${b.rounds} more round${b.rounds > 1 ? 's' : ''}` },
  slow: { mark: 'Slow', text: (n) => `moves ${n} less next turn` },
  rooted: { mark: 'Held', text: () => 'cannot move next turn' },
  guard: { mark: 'Block', text: (n) => `hits deal ${n} less until next turn` },
  shell: { mark: 'Shell', text: (n) => `next hit deals ${n} less` },
  thornCoat: { mark: 'Coat', text: (n) => `adjacent attackers take ${n}` },
  vanished: { mark: 'Hidden', text: () => 'cannot be targeted' },
};
const statuses = (unit) => Object.keys(unit.status).map((id) => ({ ...STATUS[id], value: unit.status[id] }));

export function createView(data) {
  const squares = new Map(); // "col,row" -> button
  const pieces = new Map(); //  unit id -> element

  // ---- Drawing the current state ----

  // playing is null, 'ally' or 'enemy': whose actions are about to be played back.
  function render(state, selection, { playing = null } = {}) {
    const busy = playing === 'enemy';
    $('game').ariaBusy = String(Boolean(playing));
    const focused = document.activeElement?.dataset?.key;
    const action = readyAction(state, selection);
    const forecast = action ? preview(state, action) : {};
    $('turn').textContent = busy ? 'Enemies act' : 'Your turn';
    $('round').textContent = `Round ${state.round}`;
    drawSquares(state, selection, forecast);
    drawPieces(state, selection, forecast);
    if (playing === 'ally') return; // leave the buttons alone so they do not flicker
    $('hint').textContent = busy ? '' : hintFor(state, selection, action);
    $('panel').innerHTML = busy ? '' : panelFor(state, selection, action);
    $('controls').innerHTML = controlsFor(state, busy);
    drawResult(state);
    // Redrawing replaces the buttons, so give keyboard users their place back.
    if (focused) document.querySelector(`[data-key="${focused}"]`)?.focus();
  }

  function drawSquares(state, selection, forecast) {
    if (squares.size === 0) {
      for (const square of allSquares(state)) {
        const button = document.createElement('button');
        Object.assign(button.dataset, { tap: 'square', col: square.col, row: square.row });
        squares.set(key(square), button);
        $('squares').append(button);
      }
    }
    const lit = highlights(state, selection);
    const landings = Object.values(forecast).map((f) => f.to).filter(Boolean);
    for (const square of allSquares(state)) {
      const button = squares.get(key(square));
      const classes = {
        alt: (square.col + square.row) % 2 === 1,
        move: includes(lit.moves, square),
        thorny: includes(lit.thorny, square),
        warn: Boolean(selection.warn) && same(selection.warn, square),
        aim: includes(lit.aims, square),
        extra: includes(lit.extras, square),
        pattern: includes(lit.pattern, square),
        landing: includes(landings, square),
      };
      button.className = ['square', ...Object.keys(classes).filter((c) => classes[c])].join(' ');

      const here = state.thorns.filter((t) => same(t, square));
      const thorns = here.find((t) => t.hurts === 'all') ?? here[0];
      const stone = isHeadstone(state, square);
      button.innerHTML = stone ? headstoneArt : (thorns ? thornArt(thorns.hurts) : '');

      const unit = living(state).find((u) => same(u.pos, square));
      button.ariaLabel = [
        `Column ${square.col}, row ${square.row}`,
        unit && `${unit.name}, ${unit.hp} of ${unit.maxHp} health`,
        stone && 'headstone',
        thorns && (thorns.hurts === 'all' ? 'thorns' : 'briars that hurt only enemies'),
        (classes.move || classes.thorny) && 'can move here',
        classes.aim && 'can aim here',
        classes.extra && 'can add this square',
        classes.pattern && 'covered',
      ].filter(Boolean).join(', ');
    }
  }

  function drawPieces(state, selection, forecast) {
    for (const [id, piece] of pieces) {
      if (!state.units.some((u) => u.id === id)) {
        piece.remove();
        pieces.delete(id);
      }
    }
    for (const unit of state.units) {
      if (!pieces.has(unit.id)) {
        const piece = document.createElement('div');
        piece.innerHTML = `<div class="art"></div><div class="marks"></div>
          <div class="health"><i></i><b></b></div><div class="extra"></div>`;
        pieces.set(unit.id, piece);
        $('units').append(piece);
      }
      const piece = pieces.get(unit.id);
      const look = JSON.stringify([unit.typeId, unit.parts]);
      if (piece.dataset.look !== look) { // parts can differ from the last battle
        piece.dataset.look = look;
        piece.querySelector('.art').innerHTML = pieceArt(unit.typeId, unit.parts);
      }
      const chosen = selection.unitId === unit.id;
      const done = unit.side === 'ally' && unit.acted && unit.moved && unit.bonusMove === 0;
      piece.className = [
        'unit', unit.side, chosen && 'selected', done && 'done',
        unit.status.vanished && 'vanished', unit.hp <= 0 && 'fallen',
      ].filter(Boolean).join(' ');
      place(piece, unit.pos);
      showHealth(piece, unit);
      piece.querySelector('.marks').innerHTML = statuses(unit).map((s) => `<span>${s.mark}</span>`).join('');
      piece.querySelector('.extra').innerHTML = forecastBadge(forecast[unit.id]);
    }
  }

  function place(element, pos) {
    if (!pos) return; // fallen: fade out where it stood
    element.style.setProperty('--col', pos.col - 1);
    element.style.setProperty('--row', pos.row - 1);
  }

  function showHealth(piece, unit) {
    piece.querySelector('.health i').style.width = `${(100 * unit.hp) / unit.maxHp}%`;
    piece.querySelector('.health b').textContent = `${unit.hp}/${unit.maxHp}`;
  }

  function forecastBadge(result) {
    if (!result) return '';
    if (result.damage) return `<div class="forecast">−${result.damage}${result.falls ? ' falls' : ''}</div>`;
    return result.heal ? `<div class="forecast heal">+${result.heal}</div>` : '';
  }

  // ---- Playing back events, one at a time ----

  async function play(before, events) {
    // `shown` follows the events so health and positions change at the right moment.
    const shown = new Map(before.units.map((u) => [u.id, { ...u }]));
    const hasSpoken = new Set();
    const steps = {
      async move({ unitId, path }) {
        for (const square of path) {
          place(pieces.get(unitId), square);
          shown.get(unitId).pos = square;
          await wait(170);
        }
      },
      async shove({ unitId, to }) {
        place(pieces.get(unitId), to);
        shown.get(unitId).pos = to;
        await wait(220);
      },
      async skill({ unitId, skillId }) {
        const unit = shown.get(unitId);
        const skill = Object.values(unit.skills).find((s) => s.id === skillId);
        $('hint').textContent = `${unit.name} uses ${skill.name}`;
        replay(pieces.get(unitId), 'acting');
        if (unit.side === 'ally' && skill.damage) speak(unit, 'attack');
        await wait(unit.side === 'enemy' ? 550 : 250);
      },
      async spell({ spellId }) {
        $('hint').textContent = `You cast ${before.spells[spellId].name}`;
        await wait(300);
      },
      async damage({ unitId, amount, cause }) {
        const unit = shown.get(unitId);
        unit.hp = Math.max(0, unit.hp - amount);
        showHealth(pieces.get(unitId), unit);
        replay(pieces.get(unitId), 'struck');
        float(unit, `−${amount}`);
        if (unit.side === 'ally' && cause === 'hit' && unit.hp > 0 && !hasSpoken.has(unitId)) {
          hasSpoken.add(unitId);
          speak(unit, 'hurt');
        }
        await wait(380);
      },
      async heal({ unitId, amount }) {
        const unit = shown.get(unitId);
        unit.hp += amount;
        showHealth(pieces.get(unitId), unit);
        float(unit, `+${amount}`);
        await wait(300);
      },
      async defeat({ unitId }) {
        pieces.get(unitId).classList.add('fallen');
        await wait(320);
      },
    };
    steps.teleport = steps.shove;
    for (const event of events) await steps[event.type]?.(event);
  }

  function replay(piece, className) {
    piece.classList.remove(className);
    void piece.offsetWidth; // makes the browser restart the animation
    piece.classList.add(className);
  }

  function addFor(ms, unit, className, html) {
    const spot = document.createElement('div');
    spot.className = className;
    spot.innerHTML = html;
    place(spot, unit.pos);
    $('units').append(spot);
    setTimeout(() => spot.remove(), ms);
  }

  const float = (unit, text) => addFor(800, unit, 'bubble-spot', `<div class="float">${text}</div>`);

  function speak(unit, moment) {
    document.querySelectorAll('.bubble').forEach((b) => b.parentElement.remove());
    const side = { 1: 'left', 4: 'right' }[unit.pos.col] ?? '';
    addFor(1700, unit, `bubble-spot ${side}`, `<div class="bubble">${data.allies[unit.id].lines[moment]}</div>`);
  }

  // ---- The result screen ----

  let resultShown = null;
  function drawResult(state) {
    const box = $('result');
    box.hidden = !state.result;
    $('game').inert = Boolean(state.result);
    if (resultShown === state.result) return;
    resultShown = state.result;
    if (!state.result) return;
    box.innerHTML = resultText(state) + button('rematch', 'Rematch', { className: 'main' })
      + button('changeTeam', 'Change team');
    box.querySelector('button').focus();
  }

  function resultText(state) {
    const rounds = `${state.round} round${state.round > 1 ? 's' : ''}`;
    const speaker = living(state, 'ally')[0];
    const text = state.result === 'win'
      ? (speaker ? `${speaker.name}: “${data.allies[speaker.id].lines.win}”` : 'Nobody is left standing, but the garden is safe.')
      : 'Your whole team is back in the ground.';
    return `<h2 id="result-title">${state.result === 'win' ? 'You won' : 'You lost'}</h2>
      <p>${text}</p><small>${rounds}, seed ${state.seed}</small>`;
  }

  return { render, play };
}

// ---- Words and buttons ----

const button = (tap, label, { className = '', disabled = false } = {}) =>
  `<button data-tap="${tap}" data-key="${tap}" class="${className}" ${disabled ? 'disabled' : ''}>${label}</button>`;

function hintFor(state, selection, action) {
  if (selection.mode === 'none') return 'Tap one of your green zombies';
  if (selection.mode === 'enemy') return '';
  if (selection.mode === 'spells') return 'One spell per battle';
  if (selection.mode === 'spell') {
    if (action) return 'Tap Cast, or pick someone else';
    return selection.targets.length ? 'Now tap a second unit' : 'Tap a marked unit';
  }
  const unit = getUnit(state, selection.unitId);
  if (selection.mode === 'unit') {
    if (selection.warn) return 'Thorns on the way! Tap again to go';
    const canMove = !unit.moved || unit.bonusMove > 0;
    if (canMove && !unit.acted) return 'Tap a dot to move, or pick a skill';
    if (canMove) return unit.bonusMove > 0 ? 'Moth Wings: 1 extra square' : 'Tap a dot to move';
    return unit.acted ? `${unit.name} is done this turn` : 'Pick a skill';
  }
  const skill = unit.skills[selection.slot];
  if (unit.acted) return 'Already used a skill this turn';
  if (unit.cooldowns[selection.slot]) return 'Resting this turn, ready next turn';
  if (action) {
    if (skill.extraSquares && selection.extra.length === 0) return 'Tap a dotted square to add it, or tap Use';
    return 'Tap Use to do it';
  }
  if (getAims(state, unit.id, selection.slot).length === 0) return 'Nobody in range. Try moving first';
  if (skill.pattern === 'twoByTwo') return 'Tap the top-left square of the patch';
  return 'Tap a dashed square to aim';
}

function panelFor(state, selection, action) {
  if (selection.mode === 'none') return '';

  if (selection.mode === 'spells' || selection.mode === 'spell') {
    if (selection.mode === 'spell') {
      const spell = state.spells[selection.spellId];
      return `<h2>${spell.name}</h2><p>${spell.text}</p>${useRow('Cast', action)}`;
    }
    const choices = Object.entries(state.spells).map(([id, spell]) =>
      `<button data-tap="spell" data-key="spell-${id}" data-spell="${id}" class="choice">${spell.name}</button>`);
    return `<h2>Necromancer’s spells</h2><div class="row">${choices.join('')}</div>
      ${button('back', 'Back')}`;
  }

  const unit = getUnit(state, selection.unitId);
  const notes = statuses(unit).map((s) => `${s.mark}: ${s.text(s.value)}`).join('. ');
  const status = notes ? `<p class="soft">${notes}</p>` : '';

  if (selection.mode === 'enemy') {
    const info = getEnemyInfo(state, unit.id);
    const skills = info.skills.map((s) => `<p><b>${s.name}:</b> ${s.text}</p>`).join('');
    const unknown = info.skills.length < Object.keys(unit.skills).length
      ? '<p class="soft">You learn its skills by seeing them.</p>' : '';
    return `<h2>${info.name} <small>${info.hp}/${info.maxHp} health, moves ${info.move}</small></h2>
      ${skills}${unknown}${status}`;
  }

  if (selection.mode === 'skill') {
    const skill = unit.skills[selection.slot];
    const part = skill.part ? `<p class="soft">${skill.part.name}: ${skill.part.text}</p>` : '';
    return `<h2>${skill.name} <small>${unit.name}</small></h2><p>${skill.text}</p>${part}${useRow('Use', action)}`;
  }

  const choices = Object.entries(unit.skills).map(([slot, skill]) => {
    const resting = unit.cooldowns[slot];
    const note = unit.acted ? 'Done' : (resting ? 'Resting' : SKILL_KINDS[slot]);
    return `<button data-tap="skill" data-key="skill-${slot}" data-slot="${slot}"
      class="choice ${unit.acted || resting ? 'unready' : ''}">${skill.name}<small>${note}</small></button>`;
  });
  return `<h2>${unit.name} <small>moves ${unit.move}</small></h2>${status}<div class="row">${choices.join('')}</div>`;
}

function useRow(label, action) {
  return `<div class="row uneven">${button('back', 'Back')}
    ${button('use', label, { className: 'main', disabled: !action })}</div>`;
}

function controlsFor(state, busy) {
  const allDone = living(state, 'ally').every((u) => u.acted);
  return button('undo', 'Undo move', { disabled: busy || !canUndo(state) })
    + button('spells', state.spellUsed ? 'Spell used' : 'Spell', { disabled: busy || state.spellUsed })
    + button('endTurn', 'End turn', { disabled: busy, className: allDone ? 'main' : '' });
}
