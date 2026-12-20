// 絵の場所。絵は assets_src/ の元ファイルから tools/convert_art.js で作る。
const PIECES = ['hero', 'mina', 'rico', 'lulu', 'dogma', 'mimic', 'velg', 'tent', 'hide_left', 'hide_right'];
// 能力を使ったときに大きく出す絵があるキャラ
const CUTINS = ['mina', 'rico', 'lulu', 'dogma', 'mimic', 'velg'];

// 絵がまだないキャラは、陣営の色の丸に名前の頭文字を書いた仮のコマにする
const PLACEHOLDER = {
  pru: ['ぷ', '#2f6fc0'], paka: ['パ', '#2f6fc0'], yomi: ['ヨ', '#2f6fc0'],
  ishi: ['イ', '#b5322b'], gob: ['ゴ', '#b5322b'], nene: ['ネ', '#b5322b']
};
const svgUrl = (body) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">' + body + '</svg>');
// カエル化したNPCの仮の絵（緑のカエルの顔）
const FROG = svgUrl('<ellipse cx="24" cy="31" rx="17" ry="12" fill="#5cb85c" stroke="#24461f" stroke-width="2"/>' +
  '<circle cx="15" cy="19" r="7" fill="#5cb85c" stroke="#24461f" stroke-width="2"/><circle cx="33" cy="19" r="7" fill="#5cb85c" stroke="#24461f" stroke-width="2"/>' +
  '<circle cx="15" cy="19" r="3.4" fill="#fff"/><circle cx="33" cy="19" r="3.4" fill="#fff"/><circle cx="15.6" cy="19.4" r="1.8" fill="#222"/><circle cx="33.6" cy="19.4" r="1.8" fill="#222"/>' +
  '<path d="M15 33q9 6 18 0" fill="none" stroke="#24461f" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="31" r="2" fill="#f49ac1" opacity=".7"/><circle cx="36" cy="31" r="2" fill="#f49ac1" opacity=".7"/>');
const placeholder = ([letter, color]) => svgUrl('<circle cx="24" cy="27" r="18" fill="' + color + '" stroke="#fff" stroke-width="3"/>' +
  '<text x="24" y="34" font-size="20" font-weight="bold" text-anchor="middle" fill="#fff" font-family="sans-serif">' + letter + '</text>');

export const pieceSrc = (id) => (id === 'frog' && !PIECES.includes('frog') ? FROG : PLACEHOLDER[id] && !PIECES.includes(id) ? placeholder(PLACEHOLDER[id]) : 'assets/chibi/' + id + '.webp');
export const cutinSrc = (id) => (CUTINS.includes(id) ? 'assets/cutin/' + id + '.webp' : null);
export const pieceImg = (id, name) => '<img src="' + pieceSrc(id) + '" alt="' + name + '" draggable="false">';

const STAGE = ['cave_floor', 'cave_day', 'cave_night', 'cave_rock', 'boss_door'];
export const stageSrc = (name) => 'assets/stage/' + name + '.webp';

// 表示で待たされないように、先に読み込んでおく
export function preload() {
  for (const src of PIECES.map(pieceSrc).filter((src) => !src.startsWith('data:')).concat(CUTINS.map(cutinSrc), STAGE.map(stageSrc))) new Image().src = src;
}
