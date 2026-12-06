// ペルソナ同士の対戦。NPC 側 3 人 × 魔王軍側 3 人の総当たりを、1 組 N 試合ずつ。
// 各ペルソナの「学び」は、相手が変わっても引き継ぐ（同じ人が、いろいろな相手と遊ぶ想定）。
// 実行：node testing/personas/versus.mjs [1組の試合数=4] [乱数の種=1] [出力名=versus]
import fs from 'node:fs';
import * as R from '../../game/js/core/rules.js';
import { createMatch, submitSetup, submitPlan, getView } from '../../game/js/core/match.js';
import { PERSONAS, LESSONS, planFor, setupFor } from './sim.mjs';

const N = Number(process.argv[2] || 4);
const outName = process.argv[4] || 'versus';
const people = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p, lessons: new Set(), results: [] }]));
const npcs = PERSONAS.filter((p) => p.side === 'npc').map((p) => p.id);
const demons = PERSONAS.filter((p) => p.side === 'demon').map((p) => p.id);

const mineNames = (side) => Object.values(R.CHARS).filter((c) => c.side === side).map((c) => c.name);
function play(npc, demon) {
  const m = createMatch();
  submitSetup(m, 'npc', setupFor(npc, 'npc'));
  submitSetup(m, 'demon', setupFor(demon, 'demon'));
  while (m.state.phase === 'play') {
    const a = submitPlan(m, 'npc', planFor(npc, getView(m, 'npc'), 'npc'));
    if (!a.ok) throw new Error(a.error);
    const b = submitPlan(m, 'demon', planFor(demon, getView(m, 'demon'), 'demon'));
    if (!b.ok) throw new Error(b.error);
  }
  const mk = () => ({ myRests: 0, myFails: 0, snareHit: 0, trapsRevealed: 0, trapDamage: 0, heroFollowedItem: false, heroLostHp: false, hero: { turns: m.record.length } });
  const st = { npc: mk(), demon: mk() };
  let firstHalf = null;
  m.record.forEach((t, i) => {
    if (firstHalf === null && t.after.hp <= 50) firstHalf = i + 1;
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
  return { winner: m.state.winner, turns: m.state.turn, hp: m.state.hp, st, firstHalf, rests: [st.npc.myRests, st.demon.myRests], fails: [st.npc.myFails, st.demon.myFails] };
}
function learn(person, stats) {
  const got = [];
  for (const [id, text, test] of LESSONS[person.side]) {
    if (!person.lessons.has(id) && test(stats)) { person.lessons.add(id); got.push(text); }
  }
  return got;
}

const games = [];
for (const n of npcs) {
  for (const d of demons) {
    for (let g = 1; g <= N; g++) {
      const r = play(people[n], people[d]);
      const lnpc = learn(people[n], r.st.npc);
      const ldem = learn(people[d], r.st.demon);
      games.push({ npc: n, demon: d, g, winner: r.winner, turns: r.turns, hp: r.hp, firstHalf: r.firstHalf, rests: r.rests, fails: r.fails, learned: { [n]: lnpc, [d]: ldem } });
      console.log(`${n} vs ${d} #${g}: ${r.winner} ${r.turns}T HP${r.hp} 休${r.rests} 不発${r.fails} 50割${r.firstHalf}`);
    }
  }
}
const sum = (f) => games.filter(f);
const out = { N, games, byPair: {}, total: { npc: sum((x) => x.winner === 'npc').length, demon: sum((x) => x.winner === 'demon').length, draw: sum((x) => x.winner === 'draw').length } };
const turns = games.map((x) => x.turns).sort((a, b) => a - b);
out.median = turns[Math.floor(turns.length / 2)];
out.avgRests = +(games.reduce((s, x) => s + x.rests[0] + x.rests[1], 0) / games.length).toFixed(1);
out.avgFails = +(games.reduce((s, x) => s + x.fails[0] + x.fails[1], 0) / games.length).toFixed(1);
for (const n of npcs) for (const d of demons) {
  const gs = games.filter((x) => x.npc === n && x.demon === d);
  out.byPair[n + '-' + d] = { npc: gs.filter((x) => x.winner === 'npc').length, demon: gs.filter((x) => x.winner === 'demon').length, draw: gs.filter((x) => x.winner === 'draw').length, avgTurns: +(gs.reduce((s, x) => s + x.turns, 0) / gs.length).toFixed(1) };
}
out.lessons = Object.fromEntries(Object.values(people).map((p) => [p.id, [...p.lessons]]));
fs.mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL(`./out/${outName}.json`, import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ total: out.total, median: out.median, avgRests: out.avgRests, avgFails: out.avgFails, byPair: out.byPair }));
