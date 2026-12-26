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

export const pieceArt = (typeId) => svg(PIECES[typeId]);

export const headstoneArt = svg(`<path d="M22 92V40Q22 12 50 12Q78 12 78 40V92Z" fill="#a49dab" ${LINE}/>
  <path d="M36 42h28M36 56h28M40 70h20" stroke="#625a6b" stroke-width="5"/><path d="M8 94h84" stroke="#2c3727" stroke-width="8"/>`);

// Permanent thorns are red; Briar Patch thorns, which spare allies, are green.
export const thornArt = (hurts) => {
  const color = hurts === 'all' ? '#c8604a' : '#a5cc6b';
  return svg(`<path d="M8 82Q30 50 50 72T92 40M10 40Q34 20 52 42T90 78" fill="none" stroke="${color}" stroke-width="5"/>
    <path d="M26 64l-8-12M46 68l4-15M72 60l10 10M30 30l-2-14M56 46l12-8M78 66l-4 14" stroke="${color}" stroke-width="5" stroke-linecap="round"/>`);
};
