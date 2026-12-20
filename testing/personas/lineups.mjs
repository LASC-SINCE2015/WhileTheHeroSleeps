// 3 人選びの釣り合いの調査用。顔ぶれをランダムに選んで CPU 同士で対戦させ、陣営とキャラごとの勝敗を数える。
// 実行：node testing/personas/lineups.mjs [乱数の種=1] [試合数=100] [出力名=lineups]
// 出力：testing/personas/out/<出力名>.json
import fs from 'node:fs';
import * as R from '../../game/js/core/rules.js';
import { createMatch, submitSetup, submitPlan, getView } from '../../game/js/core/match.js';
import { createCpu } from '../../game/js/core/cpu.js';

let seed = Number(process.argv[2] || 1);
const N = Number(process.argv[3] || 100);
const outName = process.argv[4] || 'lineups';
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

function play() {
  const a = createCpu('npc', random), b = createCpu('demon', random);
  const lineup = { npc: a.pick(), demon: b.pick() };
  const m = createMatch(lineup);
  submitSetup(m, 'npc', a.setup(m.lineup));
  submitSetup(m, 'demon', b.setup(m.lineup));
  while (m.state.phase === 'play') {
    submitPlan(m, 'npc', a.plan(getView(m, 'npc')), random);
    submitPlan(m, 'demon', b.plan(getView(m, 'demon')), random);
  }
  const log = m.state.log.map((e) => e.text);
  return {
    lineup: m.lineup, winner: m.state.winner, turns: m.state.turn, hp: m.state.hp, revives: m.state.revives,
    holes: log.filter((t) => t.includes('罠発動！ 落とし穴')).length, chests: log.filter((t) => t.includes('宝箱から')).length
  };
}

const games = [];
for (let g = 0; g < N; g++) games.push(play());
const out = { N, trapPoints: R.TRAP_POINTS, games };
fs.mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL(`./out/${outName}.json`, import.meta.url), JSON.stringify(out));
const c = (w) => games.filter((x) => x.winner === w).length;
console.log(`${outName}: NPC ${c('npc')} 魔王軍 ${c('demon')} 引分 ${c('draw')} / ${games.length}`);
