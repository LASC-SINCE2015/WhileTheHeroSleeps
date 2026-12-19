// 釣り合いの調査用。versus.mjs と同じ総当たり（ペルソナ同士）か、CPU 同士で対戦させ、
// 勝敗に加えて、勇者の HP がどこで増減したか（罠・偽の宝箱・回復）と、ルルの復活を数える。
// 実行：node testing/personas/balance.mjs persona [乱数の種=1] [1組の試合数=6] [出力名=balance]
//       node testing/personas/balance.mjs cpu [乱数の種=1] [試合数=50] [出力名=balance-cpu]
// 乱数の種は sim.mjs が 3 番目の引数から読む。盤の乱数（誰が休むか）も同じ種から決めるので、同じ引数なら同じ結果になる
// 出力：testing/personas/out/<出力名>.json
import fs from 'node:fs';
import * as R from '../../game/js/core/rules.js';
import { createMatch, submitSetup, submitPlan, getView } from '../../game/js/core/match.js';
import { createCpu } from '../../game/js/core/cpu.js';
import { PERSONAS, LESSONS, planFor, setupFor, rnd } from './sim.mjs';

const mode = process.argv[2] || 'persona';
const N = Number(process.argv[4] || (mode === 'cpu' ? 50 : 6));
const outName = process.argv[5] || (mode === 'cpu' ? 'balance-cpu' : 'balance');

// 1 試合の記録から、HP の増減の内訳を数える
function tally(m) {
  const t = { hole: 0, encounter: 0, curse: 0, fake: 0, lunch: 0, save: 0, chest: 0, revive: false, minHp: 100, fakeEaten: 0, trapsSeen: 0 };
  for (const turn of m.record) {
    t.minHp = Math.min(t.minHp, turn.after.hp);
    for (const line of turn.log) {
      if (line.includes('罠発動！ バグ穴')) t.hole++;
      else if (line.includes('罠発動！ エンカウント')) t.encounter++;
      else if (line.includes('罠発動！ 呪い')) t.curse++;
      if (line.includes('偽の宝箱を開けた')) t.fake++;
      else if (line.includes('回復弁当を開けた')) t.lunch++;
      else if (line.includes('セーブの光を開けた')) t.save++;
      else if (line.includes('宝箱を開けた')) t.chest++;
      if (line.includes('勇者がHP') && line.includes('で復活')) t.revive = true;
      if (line.includes('を見つけた')) t.trapsSeen++;
    }
  }
  return t;
}

const mineNames = (side) => Object.values(R.CHARS).filter((c) => c.side === side).map((c) => c.name);
function personaStats(m) {
  const mk = () => ({ myRests: 0, myFails: 0, snareHit: 0, trapsRevealed: 0, trapDamage: 0, heroFollowedItem: false, heroLostHp: false, hero: { turns: m.record.length } });
  const st = { npc: mk(), demon: mk() };
  m.record.forEach((t) => {
    for (const line of t.log) {
      for (const side of ['npc', 'demon']) {
        const names = mineNames(side);
        const s = st[side];
        if (names.some((n) => line.includes(n + ' は次のターン休み') || line.includes(n + ' が足止め縄にかかった'))) s.myRests++;
        if (line.includes('不発') && names.some((n) => line.includes(n))) s.myFails++;
        if (line.includes('足止め縄にかかった') && side === 'npc') s.snareHit++;
        if (line.includes('見つけた')) s.trapsRevealed++;
        if (/罠発動/.test(line)) s.trapDamage++;
        if (/目標は(回復弁当|偽の宝箱|宝箱|セーブの光)/.test(line)) s.heroFollowedItem = true;
        if (/（-\d+）/.test(line)) s.heroLostHp = true;
      }
    }
  });
  return st;
}
function learn(person, stats) {
  for (const [id, , test] of LESSONS[person.side]) if (!person.lessons.has(id) && test(stats)) person.lessons.add(id);
}
// 盤の乱数（隣接したときに誰が休むか）も、種から決める
const random = () => rnd();

function playPersona(npc, demon) {
  const m = createMatch();
  submitSetup(m, 'npc', setupFor(npc, 'npc'));
  submitSetup(m, 'demon', setupFor(demon, 'demon'));
  while (m.state.phase === 'play') {
    const a = submitPlan(m, 'npc', planFor(npc, getView(m, 'npc'), 'npc'), random);
    if (!a.ok) throw new Error(a.error);
    const b = submitPlan(m, 'demon', planFor(demon, getView(m, 'demon'), 'demon'), random);
    if (!b.ok) throw new Error(b.error);
  }
  return m;
}
function playCpu() {
  const m = createMatch();
  const a = createCpu('npc', random), b = createCpu('demon', random);
  submitSetup(m, 'npc', a.setup());
  submitSetup(m, 'demon', b.setup());
  while (m.state.phase === 'play') {
    submitPlan(m, 'npc', a.plan(getView(m, 'npc')), random);
    submitPlan(m, 'demon', b.plan(getView(m, 'demon')), random);
  }
  return m;
}
const summary = (m) => ({ winner: m.state.winner, turns: m.state.turn, hp: m.state.hp, ...tally(m) });

const games = [];
if (mode === 'cpu') {
  for (let g = 1; g <= N; g++) games.push({ g, ...summary(playCpu()) });
} else {
  const people = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p, lessons: new Set() }]));
  const npcs = PERSONAS.filter((p) => p.side === 'npc').map((p) => p.id);
  const demons = PERSONAS.filter((p) => p.side === 'demon').map((p) => p.id);
  for (const n of npcs) for (const d of demons) for (let g = 1; g <= N; g++) {
    const m = playPersona(people[n], people[d]);
    const st = personaStats(m);
    learn(people[n], st.npc);
    learn(people[d], st.demon);
    games.push({ npc: n, demon: d, g, ...summary(m) });
  }
}
const out = { mode, N, size: R.SIZE, drawTurn: R.DRAW_TURN, trapPoints: R.TRAP_POINTS, games };
fs.mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL(`./out/${outName}.json`, import.meta.url), JSON.stringify(out));
const c = (w) => games.filter((x) => x.winner === w).length;
console.log(`${outName}: NPC ${c('npc')} 魔王軍 ${c('demon')} 引分 ${c('draw')} / ${games.length}`);
