// The simple 2D pieces, as small SVG drawings on a 100 by 100 grid. Swapping
// in finished art later means changing only this file.
const MOSS = '#8fae68';
const LINE = 'stroke="#1b1523" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"';
const eyes = (x1, x2, y, r = 5, fill = '#1b1523') =>
  `<circle cx="${x1}" cy="${y}" r="${r}" fill="${fill}"/><circle cx="${x2}" cy="${y}" r="${r}" fill="${fill}"/>`;
const stitch = '<path d="M42 66h16M46 62v8M54 62v8" stroke="#1b1523" stroke-width="3" fill="none"/>';
const svg = (inner) => `<svg viewBox="0 0 100 100" aria-hidden="true">${inner}</svg>`;

const PIECES = {
  // Allies: mossy green, each class with its own outline.
  warrior: `<rect x="16" y="22" width="68" height="70" rx="16" fill="${MOSS}" ${LINE}/>
    <path d="M12 34h76" stroke="#efe6d2" stroke-width="9"/>${eyes(37, 63, 50)}${stitch}`,
  mage: `<path d="M50 4L74 40H26Z" fill="#8a6fb0" ${LINE}/>
    <rect x="28" y="38" width="44" height="54" rx="16" fill="${MOSS}" ${LINE}/>
    <path d="M16 40h68" stroke="#8a6fb0" stroke-width="9" stroke-linecap="round"/>${eyes(41, 59, 55)}${stitch}`,
  rogue: `<path d="M50 12L86 54L50 94L14 54Z" fill="${MOSS}" ${LINE}/>
    <path d="M24 44h52v14H24Z" fill="#54456a"/>${eyes(39, 61, 51, 5, '#efe6d2')}
    <circle cx="50" cy="74" r="6" fill="#f0b64f" stroke="#1b1523" stroke-width="3"/>`,
  druid: `<circle cx="50" cy="58" r="34" fill="${MOSS}" ${LINE}/>
    <path d="M50 26C36 22 32 10 34 4C46 4 52 12 50 26C52 12 60 8 70 10C68 20 62 26 50 26Z" fill="#5d8a45" ${LINE}/>
    ${eyes(38, 62, 54)}${stitch}`,

  // Enemies: bone, ghost light and stone, all with red eyes.
  boneRat: `<circle cx="28" cy="34" r="15" fill="#efe6d2" ${LINE}/><circle cx="72" cy="34" r="15" fill="#efe6d2" ${LINE}/>
    <path d="M18 46Q50 20 82 46L50 92Z" fill="#efe6d2" ${LINE}/>${eyes(38, 62, 50, 6, '#c43e2b')}
    <circle cx="50" cy="82" r="5" fill="#1b1523"/>`,
  gravewisp: `<path d="M50 6C58 28 84 38 82 64C80 84 66 94 50 94C34 94 20 84 18 64C16 38 46 34 50 6Z" fill="#a9d8d4" ${LINE}/>
    ${eyes(38, 62, 60, 6, '#c43e2b')}<path d="M42 76q8 7 16 0" fill="none" ${LINE}/>`,
  tombGolem: `<path d="M12 94V42Q12 10 50 10Q88 10 88 42V94Z" fill="#8d8796" ${LINE}/>
    <path d="M50 20v16M42 27h16" stroke="#54456a" stroke-width="6"/>${eyes(34, 66, 54, 7, '#c43e2b')}
    <path d="M32 76h36" ${LINE}/>`,
};

// Monster parts, drawn around their own center (0, 0) so any class can wear them.
const PARTS = {
  drakeClaw: `<path d="M-14 -8Q4 -14 10 4L4 14Q-10 10 -14 -8Z" fill="#d0643a" ${LINE}/>
    <path d="M10 2l12 2M8 9l10 9M2 13l2 13" stroke="#efe6d2" stroke-width="6" stroke-linecap="round"/>`,
  ramFist: `<circle cx="4" cy="4" r="17" fill="#c9a56a" ${LINE}/>
    <path d="M4 4q5-5 7 2t-9 7q-9-4-6-13t17-6" fill="none" stroke="#1b1523" stroke-width="4" stroke-linecap="round"/>`,
  leechHand: `<path d="M-14 -10Q10 -18 16 4Q18 20 2 20Q-12 18 -14 -10Z" fill="#a34e78" ${LINE}/>
    <circle cx="5" cy="8" r="7" fill="#1b1523"/><path d="M5 1v4M5 15v-4M-2 8h4M12 8h-4" stroke="#efe6d2" stroke-width="2.5"/>`,

  owlSkull: `<path d="M-26 -14L-14 -10Q0 -20 14 -10L26 -14Q28 14 0 15Q-28 14 -26 -14Z" fill="#efe6d2" ${LINE}/>
    <circle cx="-11" cy="0" r="7" fill="#1b1523"/><circle cx="11" cy="0" r="7" fill="#1b1523"/><path d="M-4 5h8L0 14Z" fill="#f0b64f"/>`,
  houndSkull: `<path d="M-24 -18L-10 -10H10L24 -18L20 6L10 14H-10L-20 6Z" fill="#d9c9a8" ${LINE}/>
    ${eyes(-9, 9, -1, 4)}<path d="M-8 14v7M0 14v7M8 14v7" stroke="#efe6d2" stroke-width="4"/>`,
  wispSkull: `<path d="M-20 12Q-26 -8 -12 -12L-8 -24L0 -14L9 -26L12 -12Q26 -8 20 12Z" fill="#a9d8d4" ${LINE}/>
    ${eyes(-8, 8, 0, 4)}`,

  mothWings: `<path d="M-8 0Q-34 -40 -54 -24Q-58 0 -36 8Q-50 22 -36 34Q-16 34 -8 6Z" fill="#b9a2cf" ${LINE}/>
    <path d="M8 0Q34 -40 54 -24Q58 0 36 8Q50 22 36 34Q16 34 8 6Z" fill="#b9a2cf" ${LINE}/>
    <circle cx="-40" cy="-12" r="6" fill="#54456a"/><circle cx="40" cy="-12" r="6" fill="#54456a"/>`,
  tortoiseShell: `<ellipse cx="0" cy="0" rx="50" ry="42" fill="#8a6a3c" ${LINE}/>
    <path d="M-50 0h100M-34 -30L-20 0L-34 30M34 -30L20 0L34 30" stroke="#5e4524" stroke-width="5" fill="none"/>`,
  thornCoat: `<path d="M0 -50L10 -36L28 -46L30 -28L50 -26L42 -8L56 4L40 14L46 34L26 32L16 46L0 36L-16 46L-26 32L-46 34L-40 14L-56 4L-42 -8L-50 -26L-30 -28L-28 -46L-10 -36Z" fill="#5a7a3e" ${LINE}/>`,
};

// Where each class wears its parts.
const WEAR = {
  warrior: { arm: [88, 64], head: [50, 22], back: [50, 54] },
  mage: { arm: [78, 70], head: [50, 32], back: [50, 58] },
  rogue: { arm: [84, 66], head: [50, 24], back: [50, 54] },
  druid: { arm: [86, 68], head: [50, 26], back: [50, 56] },
};

export function pieceArt(typeId, parts = {}) {
  const worn = (slot) => (parts?.[slot]
    ? `<g transform="translate(${WEAR[typeId][slot].join(' ')})">${PARTS[parts[slot]]}</g>` : '');
  // Backs go behind the body, heads and arms in front.
  return svg(worn('back') + PIECES[typeId] + worn('head') + worn('arm'));
}

export const headstoneArt = svg(`<path d="M22 92V40Q22 12 50 12Q78 12 78 40V92Z" fill="#a49dab" ${LINE}/>
  <path d="M36 42h28M36 56h28M40 70h20" stroke="#625a6b" stroke-width="5"/><path d="M8 94h84" stroke="#2c3727" stroke-width="8"/>`);

// Permanent thorns are red; Briar Patch thorns, which spare allies, are green.
export const thornArt = (hurts) => {
  const color = hurts === 'all' ? '#c8604a' : '#a5cc6b';
  return svg(`<path d="M8 82Q30 50 50 72T92 40M10 40Q34 20 52 42T90 78" fill="none" stroke="${color}" stroke-width="5"/>
    <path d="M26 64l-8-12M46 68l4-15M72 60l10 10M30 30l-2-14M56 46l12-8M78 66l-4 14" stroke="${color}" stroke-width="5" stroke-linecap="round"/>`);
};
