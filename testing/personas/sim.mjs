// ペルソナ試遊の実行器。6 人のペルソナ（NPC側3人・魔王軍側3人）が、最初は初心者として
// CPU と複数回対戦し、試合の出来事から「学び」を覚えて、次の試合の指し方を変える。
//
// 実行：node testing/personas/sim.mjs [試合数=5] [乱数の種=1]
// 出力：testing/personas/out/sim-result.json（試合ごとの記録と集計）
//
// 注意：これは「人間の代わりに動くボット」の試遊で、画面（タップ操作・見やすさ）は含まない。
// 画面についての不満は、コードと仕様書を読んで推定したもので、実機の観察ではない。
import fs from 'node:fs';
import * as R from '../../game/js/core/rules.js';
import { createMatch, submitSetup, submitPlan, getView } from '../../game/js/core/match.js';
import { createCpu } from '../../game/js/core/cpu.js';

const GAMES = Number(process.argv[2] || 5);
let seed = Number(process.argv[3] || 1);
export const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const clone = (v) => JSON.parse(JSON.stringify(v));
const pick = (list) => list[Math.floor(rnd() * list.length)];

// ---------- ペルソナ ----------
// 学び（lesson）は、試合の出来事を見て増える。増えるほど先読みが深く、迷いが減る。
export const PERSONAS = [
  { id: 'kana', side: 'npc', name: 'カナ（24・RPG好きの会社員）',
    desc: 'ドラクエ世代。世界観に惹かれて始めた。ルールは読まずに触る。回復系の能力を撃ちたがる',
    habit: { spendEager: true, ignoreSnare: true }, patience: 14 },
  { id: 'yuto', side: 'npc', name: 'ユウト（17・対戦ゲーム慣れ）',
    desc: 'ポケモンやスマブラで読み合いに慣れている。数字を気にして最適化したい。ルールは最初に一通り読む',
    habit: { spendEager: false, ignoreSnare: false }, patience: 40, readsRules: true },
  { id: 'tetsu', side: 'npc', name: 'テツ（46・ライト層）',
    desc: 'スマホゲームは移動時間に遊ぶ程度。考え込まず、見た目で決める。1試合を短く終えたい',
    habit: { spendEager: false, ignoreSnare: true, lazy: true }, patience: 6 },
  { id: 'ren', side: 'demon', name: 'レン（19・罠・いたずら好き）',
    desc: '罠ゲーやマイクラのトラップが好き。罠の置き場所に凝り、ダメージを出したい',
    habit: { loveTraps: true }, patience: 24 },
  { id: 'saki', side: 'demon', name: 'サキ（31・戦略ゲーマー）',
    desc: 'ボードゲームが趣味。壁や位置取りで勇者の動きを管理して、少しずつ削る派',
    habit: { loveWalls: true }, patience: 40, readsRules: true },
  { id: 'momo', side: 'demon', name: 'モモ（14・直感派）',
    desc: 'ミミックが気に入ったので偽の宝箱ばかり置く。ルールは読まない。勝ち負けより見た目と演出',
    habit: { loveMimic: true }, patience: 8 }
];

// 試合の出来事から学ぶ。戻り値は、新しく覚えた lesson の文章
export const LESSONS = {
  npc: [
    ['chases', '勇者は光る物（弁当・宝箱・セーブの光）に釣られて動く', (g) => g.heroFollowedItem],
    ['hpMatters', '勇者のHPは削られる。回復を置く意味がある（偽宝箱・罠で減る）', (g) => g.heroLostHp],
    ['restMatters', '魔王軍の隣にいると休みにされる。離れて動くべき', (g) => g.myRests >= 2],
    ['snare', '足止め縄は無限に置けて、魔王軍の動きを止められる', (g) => g.snareHit],
    ['rico', 'リコが通ったマスの罠は見える。リコを勇者の進路の先に送る', (g) => g.trapsRevealed >= 1]
  ],
  demon: [
    ['chases', '勇者は光る物に釣られる。偽宝箱は誘導にも使える', (g) => g.heroFollowedItem],
    ['restMatters', '勇者に隣接すると攻撃されて休みになる。近づきすぎない', (g) => g.myRests >= 2],
    ['route', '勇者は扉に向かってほぼ一直線に進む。罠は中央の列に置く', (g) => g.hero.turns >= 5],
    ['timing', 'NPCが先に動くので、置く先を読む必要がある', (g) => g.myFails >= 1],
    ['hpMatters', 'HPを削るにはバグ穴が効く。罠ポイント12の配分を考える', (g) => g.trapDamage >= 1]
  ]
};

function params(p) {
  const L = p.lessons;
  const lv = L.size;
  return {
    depth: lv >= 4 ? 3 : lv >= 2 ? 2 : L.has('chases') ? 1 : 0,
    noise: Math.max(4, (p.readsRules ? 22 : 40) - 7 * lv),
    candidates: Math.round(p.patience + 8 * lv),
    restWeight: L.has('restMatters') ? 14 : 0,
    snareWeight: L.has('snare') ? 6 : p.habit.ignoreSnare ? -3 : 0,
    useAbility: p.habit.spendEager ? 0.9 : p.habit.lazy ? 0.35 : 0.65
  };
}

// ---------- ボットの判断 ----------
function doorSteps(s) {
  const walls = new Set(s.walls.map((w) => w.k));
  const seen = new Set([R.key(s.hero.pos)]);
  let front = [s.hero.pos];
  for (let n = 0; front.length; n++) {
    const next = [];
    for (const p of front) {
      if (R.same(p, R.DOOR)) return n;
      for (const q of R.neighbors(p)) {
        const k = R.key(q);
        if (!seen.has(k) && !walls.has(k)) { seen.add(k); next.push(q); }
      }
    }
    front = next;
  }
  return 20;
}
// 大きいほど NPC 側に有利。初心者は HP だけ、慣れると扉までの歩数も見る
const value = (s, deep) => (s.winner === 'npc' ? 3000 : s.winner === 'demon' ? -3000 : s.winner === 'draw' ? 0
  : s.hp + (deep ? -9 * doorSteps(s) : -3 * doorSteps(s)));

function movePaths(board, id) {
  const paths = [[]];
  for (let i = 0; i < paths.length; i++) for (const p of R.stepOptions(board, id, paths[i])) paths.push([...paths[i], p]);
  return paths;
}
function abilityOptions(view, side) {
  const team = view.chars.filter((c) => R.CHARS[c.id].side === side);
  const list = [];
  for (const c of team) {
    for (const path of movePaths(view, c.id)) {
      const before = path.length ? [{ type: 'move', id: c.id, path }] : [];
      const board = R.preview(view, side, before);
      for (const kind of ['support', 'interfere', 'wall', 'snare', 'warp']) {
        const cells = R.targetCells(board, c.id, kind);
        for (const cell of cells) {
          if (kind === 'warp') for (const t of team) list.push([...before, { type: 'ability', action: { actor: c.id, kind, cell, target: t.id } }]);
          else if (kind === 'interfere' && R.CHARS[c.id].interfere?.type === 'attr') {
            const o = R.charAt(board, cell);
            if (o) list.push([...before, { type: 'ability', action: { actor: c.id, kind, target: o.id } }]);
          } else list.push([...before, { type: 'ability', action: { actor: c.id, kind, cell } }]);
        }
      }
    }
  }
  return list;
}

export function planFor(persona, view, side) {
  const P = params(persona);
  const sign = side === 'npc' ? 1 : -1;
  const L = persona.lessons;
  const legal = (ops) => R.validateOps(view, side, ops).dropped.length === 0;
  const abilities = abilityOptions(view, side).filter(legal);

  const score = (ops) => {
    const t = clone(view);
    t.log = [];
    R.resolve(t, { [side]: { ops } }, () => 0);
    let v = value(t, P.depth > 0);
    let w = 1, sum = 1;
    for (let i = 0; i < P.depth; i++) {
      if (!t.winner) R.resolve(t, {}, () => 0);
      w *= 0.6;
      v += value(t, true) * w;
      sum += w;
    }
    let total = sign * (v / sum);
    for (const c of t.chars) {
      if (!c.rest) continue;
      total += (R.CHARS[c.id].side === side ? -1 : 1) * P.restWeight;
    }
    for (const op of ops) {
      if (op.type !== 'ability') continue;
      const a = op.action;
      if (a.kind === 'snare') total += P.snareWeight;
      if (persona.habit.spendEager && a.kind === 'support') total += 9;
      if (persona.habit.loveTraps && a.kind === 'support' && R.CHARS[a.actor].support.trap) total += 8;
      if (persona.habit.loveWalls && a.kind === 'wall') total += 7;
      if (persona.habit.loveMimic && a.actor === 'mimic' && a.kind === 'support') total += 12;
    }
    if (side === 'npc' && L.has('rico')) {
      const rico = t.chars.find((c) => c.id === 'rico');
      const ahead = R.forecast(t, 3).route.slice(-1)[0] || R.DOOR;
      total -= 1.5 * R.dist(rico.pos, ahead);
    }
    return total + (rnd() - 0.5) * P.noise;
  };

  const pool = [];
  const n = P.candidates;
  for (let i = 0; i < n; i++) {
    let ops = [];
    if (abilities.length && rnd() < P.useAbility) ops = clone(pick(abilities));
    for (const c of view.chars.filter((x) => R.CHARS[x.id].side === side)) {
      if (ops.some((op) => op.type === 'move' && op.id === c.id)) continue;
      const board = R.preview(view, side, ops.filter((o) => o.type === 'move'));
      const path = pick(movePaths(board, c.id));
      if (path.length) {
        const cand = [{ type: 'move', id: c.id, path }, ...ops];
        if (legal(cand)) ops = cand;
      }
    }
    if (legal(ops) && ops.length <= 4) pool.push(ops);
  }
  pool.push([]);
  let best = pool[0], bv = -1e9;
  for (const ops of pool) {
    const s = score(ops);
    if (s > bv) { bv = s; best = ops; }
  }
  return best;
}

// 試合前の準備。罠は、初心者は盤全体にばらまき、「勇者は中央の列を通る」と学ぶと中央に寄せる
export function setupFor(persona, side) {
  const draft = R.newGame();
  draft.chars = draft.chars.filter((c) => R.CHARS[c.id].side === side);
  for (const c of draft.chars) {
    const p = { x: c.pos.x + Math.floor(rnd() * 3) - 1, y: c.pos.y };
    if (R.canSetChar(draft, c.id, p)) c.pos = p;
  }
  draft.traps = {};
  if (side === 'demon') {
    const L = persona.lessons;
    const cells = [];
    for (let y = 0; y < R.SIZE; y++) for (let x = 0; x < R.SIZE; x++) if (R.canSetTrap(draft, { x, y })) cells.push({ x, y });
    const route = (p) => (L.has('route') ? 1 + 6 * Math.max(0, 3 - Math.abs(p.x - R.DOOR.x)) : 1);
    const draw = () => {
      const total = cells.reduce((s, p) => s + route(p), 0);
      let left = rnd() * total;
      const i = cells.findIndex((p) => (left -= route(p)) < 0);
      return cells.splice(i < 0 ? 0 : i, 1)[0];
    };
    // 初心者は、ダミーで枠を使い切りがち。罠好きはバグ穴を多めに
    const mix = persona.habit.loveTraps ? ['hole', 'hole', 'encounter', 'encounter']
      : L.has('hpMatters') ? ['hole', 'hole', 'encounter', 'dummy', 'dummy']
      : ['dummy', 'dummy', 'dummy', 'encounter', 'encounter', 'encounter'];
    for (const type of mix) R.toggleSetupTrap(draft, draw(), type);
  }
  return {
    positions: Object.fromEntries(draft.chars.map((c) => [c.id, c.pos])),
    traps: Object.entries(draft.traps).map(([k, type]) => ({ pos: R.parseKey(k), type }))
  };
}

// ---------- 1 試合 ----------
function playGame(persona) {
  const side = persona.side;
  const foe = side === 'npc' ? 'demon' : 'npc';
  const m = createMatch();
  const cpu = createCpu(foe, rnd);
  const mySetup = setupFor(persona, side);
  let r = submitSetup(m, side, mySetup);
  if (!r.ok) throw new Error('setup ' + r.error);
  r = submitSetup(m, foe, cpu.setup());
  if (!r.ok) throw new Error('cpu setup ' + r.error);

  const stats = { myRests: 0, myFails: 0, snareHit: 0, trapsRevealed: 0, trapDamage: 0, heroFollowedItem: false,
    heroLostHp: false, hero: { turns: 0 }, idleAbilityTurns: 0, noAbilityLeft: 0, hpByTurn: [], healed: 0, fakeOpened: 0 };
  const myNames = Object.values(R.CHARS).filter((c) => c.side === side).map((c) => c.name);
  while (m.state.phase === 'play') {
    const view = getView(m, side);
    const ops = planFor(persona, view, side);
    const mine = submitPlan(m, side, ops, rnd);
    if (!mine.ok) throw new Error('plan ' + mine.error);
    const theirs = submitPlan(m, foe, cpu.plan(getView(m, foe)), rnd);
    if (!theirs.ok) throw new Error('cpu plan ' + theirs.error);
    const rec = m.record[m.record.length - 1];
    stats.hpByTurn.push(rec.after.hp);
    stats.hero.turns++;
    if (!ops.some((o) => o.type === 'ability')) stats.idleAbilityTurns++;
    for (const line of rec.log) {
      if (myNames.some((n) => line.startsWith(n + ' は次のターン休み') || line.includes(n + ' は次のターン休み') || line.startsWith(n + ' が足止め縄にかかった'))) stats.myRests++;
      if (line.includes('不発') && myNames.some((n) => line.includes(n))) stats.myFails++;
      if (line.includes('足止め縄にかかった') && side === 'npc') stats.snareHit++;
      if (line.includes('見つけた')) stats.trapsRevealed++;
      if (/罠発動/.test(line)) stats.trapDamage++;
      if (/目標は(回復弁当|偽の宝箱|宝箱|セーブの光)/.test(line)) stats.heroFollowedItem = true;
      if (/（-\d+）/.test(line)) stats.heroLostHp = true;
      if (/（\+\d+）/.test(line)) stats.healed++;
      if (line.includes('偽の宝箱を開けた')) stats.fakeOpened++;
    }
  }
  const st = m.state;
  const first = m.record.findIndex((t) => t.after.hp <= 50);
  return {
    winner: st.winner, turns: st.turn, hpEnd: st.hp, stats, record: m.record, trapHistory: m.trapHistory, first50: first < 0 ? null : first + 1
  };
}

function main() {
  // ---------- 学習と集計 ----------
  const out = { games: GAMES, personas: [] };
  for (const base of PERSONAS) {
    const persona = { ...base, lessons: new Set() };
    const history = [];
    for (let g = 1; g <= GAMES; g++) {
      const known = [...persona.lessons];
      const game = playGame(persona);
      const learned = [];
      for (const [id, text, test] of LESSONS[persona.side]) {
        if (!persona.lessons.has(id) && test(game.stats)) { persona.lessons.add(id); learned.push(text); }
      }
      const won = game.winner === persona.side ? '勝ち' : game.winner === 'draw' ? '引き分け' : '負け';
      history.push({
        game: g, result: won, winner: game.winner, turns: game.turns, hpEnd: game.hpEnd, known, learned,
        stats: { ...game.stats, hpByTurn: game.stats.hpByTurn }, first50: game.first50,
        sampleLog: game.record.slice(0, 3).map((t) => t.turn + ': ' + t.log.join(' / '))
      });
    }
    out.personas.push({ id: persona.id, side: persona.side, name: persona.name, desc: persona.desc, history });
  }

  // 参考：同じ人数で、熟練（lesson を全部覚えた状態）の勝率も測る
  const expert = {};
  for (const base of PERSONAS) {
    const ids = LESSONS[base.side].map((l) => l[0]);
    const persona = { ...base, lessons: new Set(ids) };
    let wins = 0, draws = 0, turns = 0;
    const N = 12;
    for (let i = 0; i < N; i++) {
      const g = playGame(persona);
      if (g.winner === base.side) wins++;
      else if (g.winner === 'draw') draws++;
      turns += g.turns;
    }
    expert[base.id] = { wins, draws, games: N, avgTurns: +(turns / N).toFixed(1) };
  }
  out.expert = expert;

  fs.mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('./out/sim-result.json', import.meta.url), JSON.stringify(out, null, 1));
  for (const p of out.personas) {
    console.log('\n■ ' + p.name);
    for (const h of p.history) {
      console.log(`  ${h.game}戦目 ${h.result}（${h.winner}、${h.turns}T、HP${h.hpEnd}）休み${h.stats.myRests} 不発${h.stats.myFails} 縄${h.stats.snareHit} 回復${h.stats.healed} 偽箱${h.stats.fakeOpened} 能力未使用T${h.stats.idleAbilityTurns}`);
      for (const l of h.learned) console.log('     学び：' + l);
    }
  }
  console.log('\n熟練時の成績', JSON.stringify(expert));
}

import { pathToFileURL } from 'node:url';
if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
