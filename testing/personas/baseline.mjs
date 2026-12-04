// 基準値：CPU 同士を N 試合させ、勝敗・長さ・ダメージの原因を数える。node testing/personas/baseline.mjs [N=30]
import { createMatch, submitSetup, submitPlan, getView } from '../../game/js/core/match.js';
import { createCpu } from '../../game/js/core/cpu.js';
const N = Number(process.argv[2] || 30);
const res = { npc: 0, demon: 0, draw: 0 }; const turns = []; const cause = {}; let rests = 0, fails = 0, hours = [];
for (let i = 0; i < N; i++) {
  const m = createMatch(); const a = createCpu('npc'), b = createCpu('demon');
  submitSetup(m, 'npc', a.setup()); submitSetup(m, 'demon', b.setup());
  while (m.state.phase === 'play') { submitPlan(m, 'npc', a.plan(getView(m, 'npc'))); submitPlan(m, 'demon', b.plan(getView(m, 'demon'))); }
  res[m.state.winner]++; turns.push(m.state.turn);
  for (const t of m.record) for (const l of t.log) {
    const d = l.match(/(バグ穴|エンカウント|呪い|偽の宝箱を開けた|強制会話)/); if (d && /（-\d+）|罠発動|偽の宝箱を開けた/.test(l)) cause[d[1]] = (cause[d[1]] || 0) + 1;
    if (l.includes('次のターン休み')) rests++; if (l.includes('不発')) fails++;
  }
}
turns.sort((x, y) => x - y);
console.log(JSON.stringify({ N, res, median: turns[Math.floor(N / 2)], min: turns[0], max: turns[N - 1], cause, restsPerGame: +(rests / N).toFixed(1), failsPerGame: +(fails / N).toFixed(1) }));
