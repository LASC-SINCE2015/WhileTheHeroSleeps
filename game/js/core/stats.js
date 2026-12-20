// 試合の要約（match.js の summarizeMatch）を、キャラごとに数える。
// 画面と Node.js の集計スクリプトの両方で使うので、画面と通信に依存しない。
import { CHARS } from './rules.js';

const blank = () => ({ games: 0, win: 0, lose: 0, draw: 0, abilities: 0 });
// 1 キャラ分の能力の回数。format 2 は { 種類: 回数 }、format 1 は合計の数だけ
const total = (v) => (typeof v === 'number' ? v : v && typeof v === 'object' ? Object.values(v).reduce((a, b) => a + b, 0) : 0);

// summaries は要約の配列。filter で、数える試合を絞れる（例：(s) => s.mode === 'duo'）
// 返すのは { キャラ id: { side, games, win, lose, draw, abilities, skills, skillGames, winRate } } と、陣営ごとの合計
// skills は能力の種類ごとの合計回数。skillGames は種類ごとの回数がわかる試合（format 2）の数
export function tally(summaries, filter = () => true) {
  const chars = {};
  const sides = { npc: blank(), demon: blank() };
  for (const s of summaries) {
    if (!s || !filter(s)) continue;
    for (const side of ['npc', 'demon']) {
      const result = s.winner === 'draw' ? 'draw' : s.winner === side ? 'win' : 'lose';
      sides[side].games++;
      sides[side][result]++;
      for (const id of s[side] || []) {
        if (!CHARS[id]) continue;
        const row = chars[id] || (chars[id] = { ...blank(), skills: {}, skillGames: 0 });
        row.games++;
        row[result]++;
        const used = s.abilities && s.abilities[id];
        row.abilities += total(used);
        if (used && typeof used === 'object') {
          row.skillGames++;
          for (const [kind, n] of Object.entries(used)) row.skills[kind] = (row.skills[kind] || 0) + n;
        }
      }
    }
  }
  const rate = (row) => ({ ...row, winRate: row.games ? row.win / row.games : null });
  return {
    chars: Object.fromEntries(Object.entries(chars).map(([id, row]) => [id, { side: CHARS[id].side, ...rate(row) }])),
    sides: { npc: rate(sides.npc), demon: rate(sides.demon) }
  };
}
