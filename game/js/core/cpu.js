// 一人プレイの相手（CPU）。受け取るのは、担当する陣営の view だけ（人と同じ情報で考える）。
// 行動の候補を、見えている盤の上で実際のルールで数ターン進めて点をつけ、良いものを選ぶ。
// 相手はこのターン動かないものとして読む。
import * as R from './rules.js';

// 自分の作戦のあと、勇者だけを何ターン先まで進めて読むか
const LOOKAHEAD = 3;
// 先のターンほど外れやすいので、点を軽くする
const DISCOUNT = 0.6;
// 移動まで詰めて比べる能力の数
const SHORTLIST = 6;
// 使うと減る能力は、効果が小さいときに使わないよう点を引く
const USE_COST = { support: 7, wall: 9, warp: 11, interfere: 1, snare: 0 };

const clone = (value) => JSON.parse(JSON.stringify(value));

// 壁をよけて扉まで何歩か
function doorSteps(s) {
  const walls = new Set(s.walls.map((w) => w.k));
  const seen = new Set([R.key(s.hero.pos)]);
  let front = [s.hero.pos];
  for (let steps = 0; front.length; steps++) {
    const next = [];
    for (const p of front) {
      if (R.same(p, R.DOOR)) return steps;
      for (const q of R.neighbors(p)) {
        const k = R.key(q);
        if (seen.has(k) || walls.has(k)) continue;
        seen.add(k);
        next.push(q);
      }
    }
    front = next;
  }
  return R.SIZE * 2;
}

// 勇者の状況の良さ。大きいほど NPC 側に有利。HP は少ないほど 1 の重みが大きい
function heroValue(s) {
  if (s.winner === 'npc') return 3000;
  if (s.winner === 'demon') return -3000;
  if (s.winner === 'draw') return 0;
  return s.hp + 22 * Math.sqrt(s.hp) + (s.hero.save ? 60 : 0) - 9 * doorSteps(s) -
    (s.hero.cursed ? 14 : 0);
}

// ops を実行したときの点。大きいほど side に有利
function simulate(view, side, ops) {
  const t = clone(view);
  t.log = [];
  const sign = side === 'npc' ? 1 : -1;
  R.resolve(t, { [side]: { ops } }, () => 0);

  // このターンの結果：次のターンに休む・動けないキャラ
  let team = 0;
  for (const c of t.chars) {
    const mine = R.CHARS[c.id].side === side;
    if (c.rest) team += mine ? -16 : 10;
    else if (c.rooted) team += mine ? -8 : 6;
  }

  let total = heroValue(t);
  let weight = 1;
  let sum = 1;
  for (let i = 0; i < LOOKAHEAD; i++) {
    if (!t.winner) R.resolve(t, {}, () => 0);
    weight *= DISCOUNT;
    total += heroValue(t) * weight;
    sum += weight;
  }
  return sign * (total / sum) + team;
}

// 先読みに出ない良さ（罠を調べる、待ち伏せする、立ち位置）
function extraValue(view, side, ops, memory) {
  const hero = view.hero.pos;
  const route = R.forecast(view, 3).route;
  const ahead = route.length ? route[route.length - 1] : R.DOOR;
  const after = R.preview(view, side, ops);
  let value = 0;

  for (const op of ops) {
    if (op.type !== 'ability') continue;
    const a = op.action;
    value -= USE_COST[a.kind];
    if (a.kind === 'support' && R.CHARS[a.actor].support.trap) {
      // 勇者がこれから通りそうな所に伏せるほど良い
      if (!view.traps[R.key(a.cell)]) value += Math.max(0, 16 - 4 * R.dist(a.cell, ahead)) * (a.cell.y >= hero.y ? 1 : 0.2);
    }
    if (a.kind === 'snare' && !view.snares.includes(R.key(a.cell))) {
      // 魔王軍が次に入れるマスで、勇者の進路に近いほど良い
      const reach = view.chars.some((c) => R.CHARS[c.id].side === 'demon' && R.dist(c.pos, a.cell) <= R.CHARS[c.id].move);
      if (reach) value += Math.max(2, 9 - 2 * R.dist(a.cell, ahead));
    }
  }

  for (const c of after.chars) {
    if (R.CHARS[c.id].side !== side) continue;
    if (R.CHARS[c.id].finder) {
      // まだ調べていない、勇者の進みそうなマスへ向かう
      const unchecked = [...route, ...R.neighbors(ahead), ahead]
        .filter((p) => !memory.has(R.key(p)) && !view.hero.visited.includes(R.key(p)));
      const move = ops.find((op) => op.type === 'move' && op.id === c.id);
      for (const p of move ? move.path : []) {
        const k = R.key(p);
        if (!memory.has(k) && !view.hero.visited.includes(k)) value += unchecked.some((q) => R.same(q, p)) ? 9 : 3;
      }
      if (unchecked.length) value -= 1.5 * Math.min(...unchecked.map((p) => R.dist(c.pos, p)));
    } else {
      // 勇者の少し先にいると、能力が届きやすい
      value -= 1.2 * Math.abs(R.dist(c.pos, ahead) - 1) + 0.4 * R.dist(c.pos, hero);
    }
  }
  return value;
}

// そのキャラが指定できる移動の全部。[] は動かない
function movePaths(board, id) {
  const paths = [[]];
  for (let i = 0; i < paths.length; i++) {
    for (const p of R.stepOptions(board, id, paths[i])) paths.push([...paths[i], p]);
  }
  return paths;
}

function abilityCandidates(view, side) {
  const team = view.chars.filter((c) => R.CHARS[c.id].side === side);
  const list = [];
  for (const c of team) {
    // 先に動いてから能力を使う場合も考える
    for (const path of movePaths(view, c.id)) {
      const before = path.length ? [{ type: 'move', id: c.id, path }] : [];
      const board = R.preview(view, side, before);
      for (const kind of ['support', 'interfere', 'wall', 'snare', 'warp']) {
        const cells = R.targetCells(board, c.id, kind);
        const actions = [];
        if (kind === 'warp') {
          for (const cell of cells) for (const target of team) actions.push({ actor: c.id, kind, cell, target: target.id });
        } else if (kind === 'interfere') {
          for (const cell of cells) actions.push({ actor: c.id, kind, target: R.charAt(board, cell).id });
        } else if (kind === 'support' && R.CHARS[c.id].support?.act === 'haul') {
          const from = R.charById(board, c.id).pos;
          for (const cell of cells) for (const to of R.haulDestinations(board, from, cell)) actions.push({ actor: c.id, kind, cell, to });
        } else {
          for (const cell of cells) actions.push({ actor: c.id, kind, cell });
        }
        for (const action of actions) list.push([...before, { type: 'ability', action }]);
      }
    }
  }
  return list;
}

// 作戦を決める。memory は、リコが調べ終えたマス
function choosePlan(view, side, memory, random) {
  const score = (ops) => simulate(view, side, ops) + extraValue(view, side, ops, memory);
  // 同じような手ばかりにならないように、点を少し揺らす
  const jitter = () => random() * 3;
  const legal = (ops) => R.validateOps(view, side, ops).dropped.length === 0;

  const starts = abilityCandidates(view, side)
    .filter(legal)
    .map((ops) => ({ ops, value: score(ops) + jitter() }))
    .sort((a, b) => b.value - a.value)
    .slice(0, SHORTLIST);
  starts.push({ ops: [], value: score([]) });

  let best = null;
  for (const start of starts) {
    let plan = start;
    for (const c of view.chars.filter((x) => R.CHARS[x.id].side === side)) {
      if (plan.ops.some((op) => op.type === 'move' && op.id === c.id)) continue;
      let chosen = plan;
      // 能力の前に動く場合と、後に動く場合を比べる
      for (const front of [true, false]) {
        const board = front ? R.preview(view, side, plan.ops.filter((op) => op.type === 'move')) : R.preview(view, side, plan.ops);
        for (const path of movePaths(board, c.id)) {
          if (!path.length) continue;
          const move = { type: 'move', id: c.id, path };
          const ops = front ? [move, ...plan.ops] : [...plan.ops, move];
          if (!legal(ops)) continue;
          const value = score(ops) + jitter();
          if (value > chosen.value) chosen = { ops, value };
        }
      }
      plan = chosen;
    }
    if (!best || plan.value > best.value) best = plan;
  }
  return best.ops;
}

// 開始前に伏せる罠。勇者が通りやすい中央の列と、扉の近くを多めに選ぶ
function chooseTraps(draft, random) {
  const cells = [];
  for (let y = 0; y < R.SIZE; y++) {
    for (let x = 0; x < R.SIZE; x++) {
      const p = { x, y };
      if (!R.canSetTrap(draft, p)) continue;
      const side = Math.abs(x - R.DOOR.x);
      const weight = [10, 6, 3, 1, 0.3, 0.1][side] ?? 0.1;
      cells.push({ p, weight: y >= R.SIZE - 2 ? weight * 1.5 : weight });
    }
  }
  const pickCell = () => {
    let left = random() * cells.reduce((sum, c) => sum + c.weight, 0);
    const i = cells.findIndex((c) => (left -= c.weight) < 0);
    return cells.splice(i < 0 ? cells.length - 1 : i, 1)[0].p;
  };
  draft.traps = {};
  // 合計 12 ポイントになる組み合わせ
  for (let i = 0; i < 50 && R.trapCost(draft) < R.TRAP_POINTS && cells.length; i++) {
    R.toggleSetupTrap(draft, pickCell(), 'hole');
  }
}

export function createCpu(role, random = Math.random) {
  const memory = new Set();
  const remember = (cells) => cells.forEach((p) => memory.add(R.key(p)));

  return {
    role,
    // submitSetup に渡す形で返す
    // 3 人選び。今は CPU は顔ぶれをランダムに選ぶ
    pick() {
      const ids = Object.keys(R.CHARS).filter((id) => R.CHARS[id].side === role);
      const chosen = [];
      while (chosen.length < R.PICKS) {
        const id = ids[Math.floor(random() * ids.length)];
        if (!chosen.includes(id)) chosen.push(id);
      }
      return chosen;
    },
    // submitSetup に渡す形で返す。lineup は試合の顔ぶれ（省くと今の版の 3 人ずつ）
    setup(lineup) {
      const draft = R.newGame(lineup);
      draft.chars = draft.chars.filter((c) => R.CHARS[c.id].side === role);
      // 初めの位置を、左右に少しずらす
      for (const c of draft.chars) {
        const p = { x: c.pos.x + Math.floor(random() * 3) - 1, y: c.pos.y };
        if (R.canSetChar(draft, c.id, p)) c.pos = p;
      }
      if (role === 'demon') chooseTraps(draft, random);
      else draft.traps = {};
      return {
        positions: Object.fromEntries(draft.chars.map((c) => [c.id, c.pos])),
        traps: Object.entries(draft.traps).map(([k, type]) => ({ pos: R.parseKey(k), type }))
      };
    },
    // submitPlan に渡す作戦を返す。view は getView(match, role) の結果
    plan(fullView) {
      // 記録は考えるのに使わない。盤を何度も複製するので外しておく
      const view = { ...fullView, log: [] };
      const finders = view.chars.filter((c) => R.CHARS[c.id].side === role && R.CHARS[c.id].finder);
      remember(finders.map((c) => c.pos));
      const ops = choosePlan(view, role, memory, random);
      for (const c of finders) {
        const move = ops.find((op) => op.type === 'move' && op.id === c.id);
        if (move) remember(move.path);
      }
      return ops;
    }
  };
}
