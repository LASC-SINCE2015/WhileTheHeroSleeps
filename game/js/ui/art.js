// 絵の場所。絵は assets_src/ の元ファイルから tools/convert_art.js で作る。
const PIECES = ['hero', 'mina', 'rico', 'lulu', 'dogma', 'mimic', 'velg', 'tent', 'hide_left', 'hide_right'];
// 能力を使ったときに大きく出す絵があるキャラ
const CUTINS = ['mina', 'rico', 'lulu', 'dogma', 'mimic', 'velg'];

export const pieceSrc = (id) => 'assets/chibi/' + id + '.webp';
export const cutinSrc = (id) => (CUTINS.includes(id) ? 'assets/cutin/' + id + '.webp' : null);
export const pieceImg = (id, name) => '<img src="' + pieceSrc(id) + '" alt="' + name + '" draggable="false">';

const STAGE = ['cave_floor', 'cave_day', 'cave_night', 'cave_rock', 'boss_door'];
export const stageSrc = (name) => 'assets/stage/' + name + '.webp';

// 表示で待たされないように、先に読み込んでおく
export function preload() {
  for (const src of PIECES.map(pieceSrc).concat(CUTINS.map(cutinSrc), STAGE.map(stageSrc))) new Image().src = src;
}
