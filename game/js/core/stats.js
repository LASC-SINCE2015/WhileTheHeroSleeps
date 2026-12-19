// 試合の要約（match.js の summarizeMatch）を、キャラごとに数える。
// 画面と Node.js の集計スクリプトの両方で使うので、画面と通信に依存しない。
import { CHARS } from './rules.js';

const blank = () => ({ games: 0, win: 0, lose: 0, draw: 0, abilities: 0 });

// summaries は要約の配列。filter で、数える試合を絞れる（例：(s) => s.mode === 'duo'）
// 返すのは { キャラ id: { side, games, win, lose, draw, abilities, winRate } } と、陣営ごとの合計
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
        const row = chars[id] || (chars[id] = blank());
        row.games++;
        row[result]++;
        row.abilities += (s.abilities && s.abilities[id]) || 0;
      }
    }
  }
  const rate = (row) => ({ ...row, winRate: row.games ? row.win / row.games : null });
  return {
    chars: Object.fromEntries(Object.entries(chars).map(([id, row]) => [id, { side: CHARS[id].side, ...rate(row) }])),
    sides: { npc: rate(sides.npc), demon: rate(sides.demon) }
  };
}
