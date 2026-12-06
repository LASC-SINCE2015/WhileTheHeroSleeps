// versus.mjs の出力（out/*.json）を、盤ごとにまとめる。node testing/personas/aggregate.mjs 10x10 8x8
import fs from 'node:fs';
const dir = new URL('./out/', import.meta.url);
for (const board of process.argv.slice(2)) {
  const files = fs.readdirSync(dir).filter((f) => f === `versus-${board}.json` || f.startsWith(`r${board.split('x')[0]}-`));
  const runs = files.map((f) => JSON.parse(fs.readFileSync(new URL(f, dir))));
  const g = runs.flatMap((r) => r.games);
  const pct = (n) => Math.round((100 * n) / g.length) + '%';
  const cnt = (w) => g.filter((x) => x.winner === w).length;
  const turns = g.map((x) => x.turns).sort((a, b) => a - b);
  const per = (k, me) => Object.fromEntries([...new Set(g.map((x) => x[k]))].map((id) => {
    const s = g.filter((x) => x[k] === id);
    return [id, `${s.filter((x) => x.winner === me).length}勝${s.filter((x) => x.winner === 'draw').length}分${s.filter((x) => x.winner !== me && x.winner !== 'draw').length}敗`];
  }));
  const run = runs.map((r) => `${r.total.npc}/${r.total.demon}/${r.total.draw}`).join(' , ');
  const half = Math.floor(g.length / 2);
  const seg = (s) => `NPC${s.filter((x) => x.winner === 'npc').length} 魔${s.filter((x) => x.winner === 'demon').length} 分${s.filter((x) => x.winner === 'draw').length}`;
  console.log(`## ${board}  runs=${runs.length} games=${g.length}`);
  console.log(` NPC ${cnt('npc')}(${pct(cnt('npc'))}) 魔王 ${cnt('demon')}(${pct(cnt('demon'))}) 引分 ${cnt('draw')}(${pct(cnt('draw'))})  各回(NPC/魔/分): ${run}`);
  console.log(` 中央値 ${turns[half]}  平均 ${(turns.reduce((a, b) => a + b, 0) / g.length).toFixed(1)}  30T超 ${g.filter((x) => x.turns > 30).length}  ≤15T ${g.filter((x) => x.turns <= 15).length}`);
  console.log(` 休み/試合 ${(g.reduce((s, x) => s + x.rests[0] + x.rests[1], 0) / g.length).toFixed(1)}  休み/T ${(g.reduce((s, x) => s + x.rests[0] + x.rests[1], 0) / turns.reduce((a, b) => a + b, 0)).toFixed(2)}  不発/試合 ${(g.reduce((s, x) => s + x.fails[0] + x.fails[1], 0) / g.length).toFixed(1)} (NPC ${(g.reduce((s, x) => s + x.fails[0], 0) / g.length).toFixed(1)} 魔 ${(g.reduce((s, x) => s + x.fails[1], 0) / g.length).toFixed(1)})`);
  console.log(' NPC側', JSON.stringify(per('npc', 'npc')));
  console.log(' 魔王側', JSON.stringify(per('demon', 'demon')));
  // 試合の並びで前半・後半（学習が進むほど）
  for (const r of runs) { const n = r.games.length; r.early = seg(r.games.slice(0, n / 3)); r.late = seg(r.games.slice(-n / 3)); }
  console.log(' 序盤⅓:', runs.map((r) => r.early).join(' | '));
  console.log(' 終盤⅓:', runs.map((r) => r.late).join(' | '));
  const pairs = {};
  for (const x of g) { const k = x.npc + '-' + x.demon; pairs[k] = pairs[k] || [0, 0, 0]; pairs[k][x.winner === 'npc' ? 0 : x.winner === 'demon' ? 1 : 2]++; }
  console.log(' 組別(NPC/魔/分):', JSON.stringify(pairs));
}
