// ゲームのルール。画面や通信には依存しない（ブラウザでも、サーバーでも同じものを使う）。
// ルールの説明は spec/01_overview.md を参照。

const SIZE = 8;
const COLS = 'ABCDEFGHIJ';
const ENTRANCE = { x: 3, y: 0 };
const DOOR = { x: 3, y: SIZE - 1 };
// 上 → 右 → 左 → 下（上は扉の側）
const DIRS = [{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
// 準備で伏せる落とし穴の数。0 なら開始前には伏せない（準備で罠を伏せるしくみは残してある。数を戻せば使える）
const TRAP_POINTS = 0;
// このターンが終わっても決着しなければ引き分け
const DRAW_TURN = 40;
const SIGHT = 5;
const SENSE = 2;
const WARP_RANGE = 2;
const RECHARGE_EVERY = 3;
// 盤に残せる壁は陣営ごとにこの数まで。超えると古い壁から崩れる
const WALL_MAX = 5;

const TRAPS = {
  // cost は準備で伏せるときの数え方。呪いは能力でだけ置く
  hole: { name: '落とし穴', cost: 1, damage: 45 },
  curse: { name: '呪い', cost: null, damage: 10 }
};
const ITEMS = {
  // passable: キャラは通れて、上にいても何も起きない。life: 置いてから消えるまでのターン数
  lunch: { name: '回復弁当', hp: 30, group: 'heal', passable: true, life: 3 },
  // 本物の宝箱は、開けるとアイテムが 1 つ出る（HP は変わらない）
  chest: { name: '宝箱', hp: 0, group: 'chest' },
  fake: { name: '偽の宝箱', hp: -20, group: 'chest' },
  // 回復はしない。勇者が踏むと、その場所がセーブポイントになる
  save: { name: 'セーブの光', hp: 0, group: 'heal', passable: true, life: 3 }
};
// 宝箱から出るアイテム。回復薬はすぐ効き、ほかは次のターンだけ効く
const GEAR = {
  potion: { name: '回復薬', hp: 40 },
  boots: { name: 'ブーツ', note: '次のターン、2マス進む' },
  sword: { name: '剣', note: '次のターン、隣の魔王軍を2体まで休ませる' },
  armor: { name: '鎧', note: '次のターン、ダメージを受けない' }
};
const GEAR_TYPES = Object.keys(GEAR);
// 復活したときの HP
const REVIVE_HP = 50;

// 属性ごとの共通スキル。力は壁、技は 2 マス移動、魔はワープ
const COMMON = {
  力: { move: 1, wall: { label: '壁を作る', uses: 3 } },
  技: { move: 2 },
  魔: { move: 1, warp: { label: '味方をワープ', uses: 1 } }
};

// support は勇者に作用する能力（回数あり）、interfere は相手か味方のチームに作用する能力（回数なし）。
// support.act: item（物を置く）、trap（罠を伏せる）、guard、clear、prophecy、rock、potion、haul
// interfere.effect: push、press、swap、bribe、root、confuse、pilfer、command、frog。range は届く距離（省くと隣）
const BASE = {
  mina: { name: 'ミナ', side: 'npc', attr: '力', title: '宿屋の看板娘',
    support: { label: '回復弁当を置く', uses: 3, act: 'item', item: 'lunch' },
    interfere: { label: '2マス押し出す', effect: 'push', distance: 2 } },
  pru: { name: 'ぷる', side: 'npc', attr: '力', title: 'スライム',
    support: { label: 'ぷるぷるガード', uses: 3, act: 'guard', note: '隣の勇者がこのターンに踏んだ罠を吸い込み、ダメージを0にする' },
    interfere: { label: 'のしかかり', effect: 'press', note: '隣の敵と一緒に、次のターン休む' } },
  rico: { name: 'リコ', side: 'npc', attr: '技', title: '盗賊見習い', finder: true,
    passive: '通ったマスの勇者向けの罠が見えるようになる',
    support: { label: '罠や偽の宝箱を消す', uses: 3, act: 'clear', note: '隣の見つけた罠・偽の宝箱・敵の壁を消す' },
    interfere: { label: 'すり替え', effect: 'swap', note: '隣の敵と位置を入れ替える' } },
  paka: { name: 'パカ', side: 'npc', attr: '技', title: '行商人',
    support: { label: '宝箱を置く', uses: 3, act: 'item', item: 'chest' },
    interfere: { label: '買収', effect: 'bribe', note: '隣の魔王軍は、このターンと次のターン、NPCを攻撃しない' } },
  lulu: { name: 'ルル', side: 'npc', attr: '魔', title: 'セーブポイントの精霊',
    support: { label: 'セーブの光を置く', uses: 2, act: 'item', item: 'save', noRecharge: true },
    passive: '勇者が最後に踏んだセーブの光の場所で、HP' + 50 + 'で復活する',
    interfere: { label: '結界で足止め', effect: 'root', note: '隣の敵は次のターン移動できない' } },
  yomi: { name: 'ヨミ', side: 'npc', attr: '魔', title: '占いのおばば',
    support: { label: '予言', uses: 2, act: 'prophecy', note: '勇者の隣のマスを1つ選ぶと、勇者は次の一歩でそこへ進む。魔王軍には見えない' },
    interfere: { label: '混乱', effect: 'confuse', note: '隣の敵は、次のターンの移動がランダムになる' } },
  dogma: { name: 'ドグマ', side: 'demon', attr: '力', title: 'オーク隊長',
    support: { label: '落とし穴を伏せる', uses: 2, act: 'trap', trap: 'hole' },
    interfere: { label: '3マス吹っ飛ばす', effect: 'push', distance: 3 } },
  ishi: { name: 'イシ', side: 'demon', attr: '力', title: 'ゴーレム', steady: true,
    passive: 'どっしり：NPC側の能力と足止め縄が効かない',
    support: { label: '岩投げ', uses: 3, act: 'rock', damage: 15, note: '隣の勇者に-15' },
    interfere: null },
  mimic: { name: 'ミミック', side: 'demon', attr: '技', title: '宝箱のふりをする魔物',
    support: { label: '偽の宝箱を置く', uses: 2, act: 'item', item: 'fake' },
    // 常時発動。入ったマスのこの物を食べる。宝箱のマスにも入れる
    eats: ['lunch', 'chest', 'save'], passive: '通ったマスの回復弁当・宝箱・セーブの光を食べる',
    interfere: null },
  gob: { name: 'ゴブ', side: 'demon', attr: '技', title: '夜勤ゴブリン',
    support: { label: '荷運び', uses: 3, act: 'haul', note: '隣の物・壁・罠を、ゴブのいる向き以外へ1マスずらす' },
    interfere: { label: 'ちょろまかし', effect: 'pilfer', note: '隣のNPCの能力の回数を1減らす' } },
  velg: { name: 'ヴェルグ', side: 'demon', attr: '魔', title: '魔王',
    support: { label: '呪いを伏せる', uses: 2, act: 'trap', trap: 'curse' },
    interfere: { label: '号令', effect: 'command', range: 2, ally: true, note: '2マス以内の味方1体の能力の回数を1戻す' } },
  nene: { name: 'ネネ', side: 'demon', attr: '魔', title: '見習い魔女',
    support: { label: 'あやしい薬', uses: 3, act: 'potion', range: 2, note: '2マス以内の勇者に-25、-10、+10のどれか' },
    interfere: { label: 'カエル化', effect: 'frog', range: 2, note: '2マス以内のNPCは、次のターン能力も足止め縄も使えず、移動は1マスまで' } }
};
const CHARS = Object.fromEntries(Object.entries(BASE).map(([id, c]) => [id, { ...COMMON[c.attr], ...c }]));
const SIDE_NAME = { npc: 'NPC側', demon: '魔王軍' };

const key = (p) => p.x + ',' + p.y;
const parseKey = (k) => { const [x, y] = k.split(',').map(Number); return { x, y }; };
const label = (p) => COLS[p.x] + (p.y + 1);
const same = (a, b) => a.x === b.x && a.y === b.y;
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const inBoard = (p) => p.x >= 0 && p.x < SIZE && p.y >= 0 && p.y < SIZE;
const add = (p, d) => ({ x: p.x + d.x, y: p.y + d.y });
const neighbors = (p) => DIRS.map((d) => add(p, d)).filter(inBoard);
const noEntry = (p) => dist(p, ENTRANCE) <= 1 || dist(p, DOOR) <= 1;

// 選ぶ人数と、選ばなかったときの顔ぶれ（今の版の 3 人ずつ）
const PICKS = 3;
const DEFAULT_LINEUP = { npc: ['mina', 'rico', 'lulu'], demon: ['dogma', 'mimic', 'velg'] };
// 準備の初めの位置の列。選んだ順に左から並べる（NPC 側は、何もしないと勇者が通る E 列を空けておく）
const START_COLUMNS = { npc: [1, 2, 5], demon: [1, 4, 5] };

// その陣営の顔ぶれとして正しいか（その陣営のキャラを、重ならずに PICKS 人）
function validPicks(side, ids) {
  return Array.isArray(ids) && ids.length === PICKS && new Set(ids).size === PICKS &&
    ids.every((id) => Boolean(CHARS[id]) && CHARS[id].side === side);
}

function newGame(lineup = DEFAULT_LINEUP) {
  const ids = ['npc', 'demon'].flatMap((side) => (validPicks(side, lineup[side]) ? lineup[side] : DEFAULT_LINEUP[side]));
  const start = (id) => {
    const side = CHARS[id].side;
    const order = (validPicks(side, lineup[side]) ? lineup[side] : DEFAULT_LINEUP[side]).indexOf(id);
    return { x: START_COLUMNS[side][order], y: side === 'npc' ? 2 : SIZE - 3 };
  };
  return {
    phase: 'setup',
    turn: 1,
    hp: 100,
    // save: 最後に踏んだセーブの光のマス。guard / prophecy は、そのターンだけ効く助け。gear は宝箱から出たアイテム
    hero: { pos: { ...ENTRANCE }, visited: [key(ENTRANCE)], cursed: false, save: null, guard: 0, prophecy: null, gear: null },
    chars: ids.map((id) => ({
      id, pos: start(id), uses: CHARS[id].support ? CHARS[id].support.uses : 0,
      warp: CHARS[id].warp ? CHARS[id].warp.uses : 0,
      wall: CHARS[id].wall ? CHARS[id].wall.uses : 0,
      rest: false, rooted: false, nextRest: false, nextRooted: false, restReason: '', nextReason: '',
      // カエル化（能力なし・移動 1 まで）、混乱（移動がランダム）、買収（NPC を攻撃しない）
      frog: false, nextFrog: false, confused: false, nextConfused: false, bribed: false, nextBribed: false,
      // このターン、足止め縄にかかった。残りの行動ができず、隣の NPC も攻撃できない
      stunned: false
    })),
    traps: {},
    revealed: [],
    // 足止め縄を使えるのは NPC 側だけ
    snares: [],
    walls: [],
    items: {},
    // 時間で消える物の、最後に残っているターン
    expires: {},
    // 復活した回数
    revives: 0,
    reviveUsed: false,
    winner: null,
    log: []
  };
}

const charById = (s, id) => s.chars.find((c) => c.id === id);
const charAt = (s, p) => s.chars.find((c) => same(c.pos, p));
const wallAt = (s, p) => s.walls.find((w) => w.k === key(p));
// キャラが入れない物（宝箱）があるか
// id を渡すと、そのキャラが食べられる物はじゃまにならない（ミミックは宝箱のマスに入れる）
const blockingItem = (s, p, id) => {
  const item = s.items[key(p)];
  if (!item || ITEMS[item].passable) return false;
  return !(id && (CHARS[id].eats || []).includes(item));
};

// 勇者が扉まで行けるか。壁だけをよけて歩く。キャラは無視する。
function canReachDoor(s, extraWall) {
  const blocked = new Set(s.walls.map((w) => w.k));
  if (extraWall) blocked.add(key(extraWall));
  const queue = [{ ...s.hero.pos }];
  const seen = new Set(queue.map(key));
  while (queue.length) {
    const p = queue.shift();
    if (same(p, DOOR)) return true;
    for (const q of neighbors(p)) {
      const k = key(q);
      if (seen.has(k) || blocked.has(k)) continue;
      seen.add(k);
      queue.push(q);
    }
  }
  return false;
}

// 壁を置けるマスか（キャラがいるかは別に調べる）
// 勇者が通ったマスにも置ける
const canWall = (s, p) => inBoard(p) && !noEntry(p) && !same(p, s.hero.pos) && !s.items[key(p)] && !wallAt(s, p) &&
  canReachDoor(s, p);

// ---- 準備 ----
const trapCost = (s) => Object.values(s.traps).reduce((sum, t) => sum + TRAPS[t].cost, 0);

function canSetTrap(s, p) {
  return inBoard(p) && dist(p, ENTRANCE) > 2 && !same(p, DOOR);
}

// 同じ種類をもう一度指定すると取り消す
function toggleSetupTrap(s, p, type) {
  const k = key(p);
  if (!TRAPS[type] || TRAPS[type].cost === null) return false;
  if (s.traps[k] === type) { delete s.traps[k]; return true; }
  if (!canSetTrap(s, p)) return false;
  const refund = s.traps[k] ? TRAPS[s.traps[k]].cost : 0;
  if (trapCost(s) - refund + TRAPS[type].cost > TRAP_POINTS) return false;
  s.traps[k] = type;
  return true;
}

function randomTraps(s, random = Math.random) {
  s.traps = {};
  const types = ['hole'];
  for (let i = 0; i < 500 && trapCost(s) < TRAP_POINTS; i++) {
    const p = { x: Math.floor(random() * SIZE), y: 2 + Math.floor(random() * (SIZE - 3)) };
    if (s.traps[key(p)]) continue;
    toggleSetupTrap(s, p, types[Math.floor(random() * types.length)]);
  }
}

function canSetChar(s, id, p) {
  if (!inBoard(p) || noEntry(p) || charAt(s, p)) return false;
  return CHARS[id].side === 'npc' ? p.y <= 2 : p.y >= SIZE - 3;
}

function start(s) {
  s.phase = 'play';
  s.log.push({ turn: 0, text: '試合開始。勇者は入口から扉を目指す。' });
  // 初めに立っているマスの罠も見つける
  for (const c of s.chars) if (CHARS[c.id].finder) findTrap(s, c, (text) => s.log.push({ turn: 0, text }));
}

// 距離 2 以内の罠の数（ダミーも数える）
function sense(s, id) {
  const c = charById(s, id);
  return Object.keys(s.traps).filter((k) => dist(parseKey(k), c.pos) <= SENSE).length;
}

const canSupport = (c) => Boolean(CHARS[c.id].support) && c.uses > 0;

// ---- 作戦 ----
// 作戦は、操作した順に並べた行動の一覧。
//   { type: 'move', id, path: [マス] }
//   { type: 'ability', action: { actor, kind, cell, target } }  陣営で 1 つまで
const emptyPlan = () => ({ ops: [] });
const opActor = (op) => (op.type === 'move' ? op.id : op.action.actor);

// そのマスにいるキャラが、id の行動のじゃまになるか。
// NPC 側が先に行動するので、NPC 側には今いる全員がじゃまになる。
// 魔王軍の番には NPC は動いたあとなので、作戦の時点では味方だけをじゃまとみなす。
function occupied(s, p, id) {
  const other = charAt(s, p);
  if (!other || other.id === id) return false;
  return CHARS[id].side === 'npc' || CHARS[other.id].side === 'demon';
}

// そのターンに歩ける歩数。カエルは 1 歩まで
const moveLimit = (c) => (c.frog ? 1 : CHARS[c.id].move);
// 相手チームへの能力が届く距離
const reach = (id) => (CHARS[id].interfere && CHARS[id].interfere.range) || 1;

// 次の 1 歩に選べるマス。path は、このキャラがここまでに選んだマス。
function stepOptions(s, id, path) {
  const c = charById(s, id);
  if (c.rest || c.rooted || c.confused || path.length >= moveLimit(c)) return [];
  const from = path.length ? path[path.length - 1] : c.pos;
  return neighbors(from).filter((p) => !noEntry(p) && !same(p, s.hero.pos) && !blockingItem(s, p, id) && !wallAt(s, p) &&
    !occupied(s, p, id));
}

// 能力で指定できるマス。s は、そこまでの行動を反映した盤。
function targetCells(s, id, kind, from = charById(s, id).pos) {
  const side = CHARS[id].side;
  const adjacent = neighbors(from);
  if (kind === 'warp') {
    if (!CHARS[id].warp) return [];
    const all = [];
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) all.push({ x, y });
    return all.filter((p) => {
      const other = charAt(s, p);
      const taken = other && (side === 'npc' || CHARS[other.id].side === 'demon');
      return !taken && dist(p, s.hero.pos) <= WARP_RANGE && !noEntry(p) && !same(p, s.hero.pos) && !blockingItem(s, p) && !wallAt(s, p);
    });
  }
  if (kind === 'snare') {
    if (side !== 'npc') return [];
    return adjacent.filter((p) => !noEntry(p) && !same(p, s.hero.pos) && !s.items[key(p)] && !wallAt(s, p) &&
      !s.snares.includes(key(p)) && !occupied(s, p, id));
  }
  if (kind === 'wall') return CHARS[id].wall ? adjacent.filter((p) => canWall(s, p) && !occupied(s, p, id)) : [];
  if (kind === 'interfere') {
    const spec = CHARS[id].interfere;
    if (!spec) return [];
    // 味方に作用する能力は、届く距離の味方（自分は除く）
    if (spec.ally) return s.chars.filter((c) => c.id !== id && CHARS[c.id].side === side && dist(from, c.pos) <= reach(id)).map((c) => c.pos);
    // 相手を指定する。魔王軍の番には相手が動いたあとなので、どの相手も選べる。どっしりした相手には効かない
    return s.chars.filter((c) => CHARS[c.id].side !== side && !CHARS[c.id].steady &&
      (side === 'demon' || dist(from, c.pos) <= reach(id))).map((c) => c.pos);
  }
  const spec = CHARS[id].support;
  if (!spec) return [];
  const hero = s.hero.pos;
  if (spec.act === 'guard' || spec.act === 'rock') return dist(from, hero) === 1 ? [{ ...hero }] : [];
  if (spec.act === 'potion') return dist(from, hero) <= (spec.range || 1) ? [{ ...hero }] : [];
  // 予言は、どこにいても勇者の隣のマスを選べる
  if (spec.act === 'prophecy') return neighbors(hero).filter((p) => !wallAt(s, p));
  if (spec.act === 'clear') return adjacent.filter((p) => clearable(s, side, p));
  if (spec.act === 'haul') return adjacent.filter((p) => haulDestinations(s, from, p).length > 0);
  // 物も罠も、勇者がいなければ通ったマスにも置ける
  return adjacent.filter((p) => !same(p, DOOR) && !same(p, hero) &&
    !s.items[key(p)] && !wallAt(s, p) && !(spec.trap && s.traps[key(p)]) && !occupied(s, p, id));
}

// リコが消せる物：見つけた罠、偽の宝箱、相手の壁
function clearable(s, side, p) {
  const k = key(p);
  const wall = wallAt(s, p);
  return (Boolean(s.traps[k]) && s.revealed.includes(k)) || s.items[k] === 'fake' || (Boolean(wall) && wall.owner !== side);
}

// ゴブが運べる物（物・壁・罠）があるマス p から、ずらせる先。actorPos の向きには運べない
function haulDestinations(s, actorPos, p) {
  const k = key(p);
  const item = s.items[k];
  const wall = wallAt(s, p);
  const trap = s.traps[k];
  if ((!item && !wall && !trap) || same(p, s.hero.pos)) return [];
  return neighbors(p).filter((q) => {
    const qk = key(q);
    if (same(q, actorPos) || same(q, s.hero.pos) || same(q, DOOR) || charAt(s, q) || s.items[qk] || wallAt(s, q) || s.traps[qk]) return false;
    if (trap && !canSetTrap(s, q)) return false;
    if (wall) {
      if (noEntry(q)) return false;
      const moved = { ...s, walls: s.walls.filter((w) => w !== wall) };
      if (!canReachDoor(moved, q)) return false;
    }
    return true;
  });
}

// その行動を、いまの盤 t で指定してよいか
function canDo(t, side, op) {
  const id = opActor(op);
  if (!CHARS[id] || CHARS[id].side !== side) return false;
  const c = charById(t, id);
  if (c.rest || c.stunned) return false;
  if (op.type === 'move') {
    if (c.confused || !Array.isArray(op.path) || !op.path.length) return false;
    return op.path.every((p, i) => stepOptions(t, id, op.path.slice(0, i)).some((q) => same(p, q)));
  }
  const a = op.action;
  // カエルは能力も足止め縄も使えない
  if (c.frog) return false;
  const cells = targetCells(t, id, a.kind);
  const hits = (p) => Boolean(p) && cells.some((q) => same(p, q));
  if (a.kind === 'interfere') {
    return Boolean(CHARS[a.target]) && Boolean(charById(t, a.target)) && hits(charById(t, a.target).pos);
  }
  if (a.kind === 'support' && CHARS[id].support.act === 'haul') {
    return canSupport(c) && hits(a.cell) && Boolean(a.to) && haulDestinations(t, c.pos, a.cell).some((q) => same(q, a.to));
  }
  if (a.kind === 'warp') return c.warp > 0 && Boolean(CHARS[a.target]) && CHARS[a.target].side === side && hits(a.cell);
  if (a.kind === 'wall') return c.wall > 0 && hits(a.cell);
  if (a.kind === 'support') return canSupport(c) && hits(a.cell);
  return (a.kind === 'snare' || a.kind === 'interfere') && hits(a.cell);
}

// 作戦中に見せる「ここまで実行した盤」。その陣営が知らない情報は取り除いて計算する。
function preview(s, side, ops) {
  const t = JSON.parse(JSON.stringify(s));
  if (side === 'npc') {
    for (const k of Object.keys(t.traps)) if (!t.revealed.includes(k)) delete t.traps[k];
  } else t.snares = [];
  const used = {};
  for (const op of ops) runOp(t, side, op, () => {}, used);
  return t;
}

// 一覧を先頭から調べ、指定できる行動だけを返す。移動は 1 キャラ 1 回、能力は陣営で 1 回。
function validateOps(s, side, ops) {
  const valid = [];
  const dropped = [];
  for (const op of ops) {
    const repeated = op.type === 'move' ? valid.some((v) => v.type === 'move' && v.id === op.id)
      : valid.some((v) => v.type === 'ability');
    if (!repeated && canDo(preview(s, side, valid), side, op)) valid.push(op);
    else dropped.push(op);
  }
  return { ops: valid, dropped };
}

// ---- 解決 ----
// 1 つの行動を実行する
function runOp(s, side, op, say, used) {
  if (s.winner) return;
  const id = opActor(op);
  const c = charById(s, id);
  if (CHARS[id].side !== side || c.rest) return;
  if (op.type === 'ability') {
    if (used[side]) return;
    used[side] = true;
  }
  if (c.stunned) {
    say(CHARS[id].name + ' は足止め縄で動けず、残りの行動ができない');
    return;
  }
  if (op.type === 'move') {
    // 混乱したキャラは、決めた道ではなく、ターンの初めにランダムに歩いている
    if (!c.confused) moveChar(s, c, op.path.slice(0, moveLimit(c)), say);
    return;
  }
  if (c.frog) {
    say(CHARS[id].name + ' はカエルなので、能力を使えない');
    return;
  }
  const a = op.action;
  say.cutin = id;
  say.skill = a.kind;
  if (a.kind === 'interfere') resolveInterference(s, a, say);
  else if (a.kind === 'warp') resolveWarp(s, side, a, say);
  else resolvePlacement(s, side, a, say);
  say.cutin = null;
  say.skill = null;
}

// 解決に使う乱数（混乱・宝箱・あやしい薬）。resolve が受け取ったものを使う
let rand = Math.random;
const pick = (list) => list[Math.floor(rand() * list.length)];

// 混乱したキャラは、移動できる歩数だけランダムに歩く
function wander(s, c, say) {
  if (c.rooted) return;
  const path = [];
  c.confused = false;
  for (let i = 0; i < moveLimit(c); i++) {
    const options = stepOptions(s, c.id, path).filter((p) => !charAt(s, p));
    if (!options.length) break;
    path.push(pick(options));
  }
  c.confused = true;
  say(CHARS[c.id].name + ' は混乱して、ふらふら歩いた');
  if (path.length) moveChar(s, c, path, say);
}

function moveChar(s, c, path, say) {
  if (c.rooted) return;
  const name = CHARS[c.id].name;
  const from = { ...c.pos };
  // まだ出来事にしていない道。先頭は歩き始めのマス
  let trail = [{ ...c.pos }];
  const arrived = () => {
    if (same(from, c.pos)) return;
    say.walks = [{ id: c.id, path: trail }];
    trail = [{ ...c.pos }];
    say(name + ' が移動した', from, c.pos);
  };
  for (const to of path.slice(0, CHARS[c.id].move)) {
    if (dist(c.pos, to) !== 1) {
      arrived();
      say(name + ' は位置が変わったので、先へ進めなかった', c.pos, to);
      return;
    }
    if (!inBoard(to) || noEntry(to) || same(to, s.hero.pos) || blockingItem(s, to, c.id) || wallAt(s, to) || charAt(s, to)) {
      arrived();
      say(name + ' はふさがれていて、先へ進めなかった', c.pos, to);
      return;
    }
    c.pos = { ...to };
    trail.push({ ...to });
    // 罠などの出来事は、移動の出来事のあとに並べる
    const messages = [];
    const stop = charTrap(s, c, (...args) => messages.push(args));
    if (stop || messages.length) {
      arrived();
      from.x = c.pos.x;
      from.y = c.pos.y;
      messages.forEach((args) => say(...args));
    }
    if (stop) return;
  }
  arrived();
}

// NPC 側の行動 → 魔王軍の行動 → 勇者の移動 → 勇者の攻撃 → 魔王軍の NPC への攻撃
// random は、隣接したときに誰が休みになるかを決める
// onEvent は、出来事が起きるたびに、その時点の盤を受け取る（演出用）
function resolve(s, plans, random = Math.random, onEvent = () => {}) {
  if (s.phase !== 'play' || s.winner) return [];
  const events = [];
  // cells は、画面で光らせるマス。伏せた物のマスは入れない
  const say = (text, ...cells) => {
    const event = { turn: s.turn, text, cells: cells.map((p) => ({ x: p.x, y: p.y })) };
    // 能力を使って最初の出来事には、使ったキャラを付ける（画面の演出に使う）
    // skill は使った能力の種類（support / interfere / wall / warp / snare。集計に使う）
    if (say.cutin) { event.cutin = say.cutin; event.skill = say.skill; }
    say.cutin = null;
    say.skill = null;
    // 歩いて移動した出来事には、通ったマスを順に付ける（画面で歩かせるのに使う）
    if (say.walks) event.walks = say.walks;
    say.walks = null;
    // 両陣営の行動（夜）のあと、勇者が起きてからの出来事（昼）
    if (say.day) event.day = true;
    events.push(event);
    onEvent(event, s);
  };
  rand = random;
  const used = {};
  for (const side of ['npc', 'demon']) {
    for (const c of s.chars) if (c.confused && !c.rest && !c.stunned && CHARS[c.id].side === side) wander(s, c, say);
    for (const op of (plans[side] && plans[side].ops) || []) runOp(s, side, op, say, used);
  }
  say.day = true;
  moveHero(s, say);
  if (!s.winner) resolveAdjacency(s, say, random);

  if (!s.winner) expireItems(s, say);

  if (!s.winner && s.turn >= DRAW_TURN) {
    s.winner = 'draw';
    say(DRAW_TURN + 'ターンが終わった。決着がつかず、引き分け！');
  }

  for (const c of s.chars) {
    c.rest = c.nextRest;
    c.rooted = c.nextRooted;
    c.restReason = c.nextReason;
    c.frog = c.nextFrog;
    c.confused = c.nextConfused;
    c.bribed = c.nextBribed;
    c.nextRest = false;
    c.nextRooted = false;
    c.nextFrog = false;
    c.nextConfused = false;
    c.nextBribed = false;
    c.nextReason = '';
    c.stunned = false;
  }
  // そのターンだけの助けは、ターンの終わりに消える
  if (s.hero.prophecy && s.hero.prophecy.turn <= s.turn) s.hero.prophecy = null;
  if (s.hero.gear && s.hero.gear.turn <= s.turn) s.hero.gear = null;
  if (!s.winner && s.turn % RECHARGE_EVERY === 0) recharge(s, say);
  s.log.push(...events);
  if (!s.winner) s.turn += 1;
  else s.phase = 'end';
  return events;
}

// 今のターンが期限の物を消す
function expireItems(s, say) {
  for (const [k, last] of Object.entries(s.expires)) {
    if (last > s.turn) continue;
    const item = s.items[k];
    removeItem(s, k);
    if (item) say(ITEMS[item].name + 'が消えた', parseKey(k));
  }
}

// 3 ターンごとに、減った回数が 1 ずつ戻る
function recharge(s, say) {
  for (const c of s.chars) {
    if (CHARS[c.id].support && !CHARS[c.id].support.noRecharge) c.uses = Math.min(CHARS[c.id].support.uses, c.uses + 1);
    if (CHARS[c.id].warp) c.warp = Math.min(CHARS[c.id].warp.uses, c.warp + 1);
    if (CHARS[c.id].wall) c.wall = Math.min(CHARS[c.id].wall.uses, c.wall + 1);
  }
  say('能力の回数が1回分戻った');
}

function setRest(c, reason) {
  c.nextRest = true;
  c.nextReason = reason;
}

function removeTrap(s, k) {
  delete s.traps[k];
  s.revealed = s.revealed.filter((x) => x !== k);
}

function findTrap(s, c, say) {
  const k = key(c.pos);
  if (!s.traps[k] || s.revealed.includes(k)) return;
  s.revealed.push(k);
  say(CHARS[c.id].name + ' が' + TRAPS[s.traps[k]].name + 'を見つけた', c.pos);
}

// キャラが入ったマスの罠を処理する。移動が止まるなら true。
function charTrap(s, c, say) {
  const k = key(c.pos);
  const side = CHARS[c.id].side;
  let stop = false;

  // 通るだけで食べる。移動は止まらない
  const item = s.items[k];
  if (item && (CHARS[c.id].eats || []).includes(item)) {
    removeItem(s, k);
    say(CHARS[c.id].name + ' が' + ITEMS[item].name + 'を食べた', c.pos);
  }

  // NPC 側が仕掛けた足止め縄は、魔王軍がかかる
  if (side === 'demon' && !CHARS[c.id].steady && s.snares.includes(k)) {
    s.snares = s.snares.filter((x) => x !== k);
    setRest(c, '足止め縄にかかった');
    c.stunned = true;
    say(CHARS[c.id].name + ' が足止め縄にかかった！ 次のターンは休み', c.pos);
    stop = true;
  }
  // 勇者向けの罠は、キャラには効かない（踏んでも残る）。罠を見つけるキャラは、通ると見えるようになる
  if (CHARS[c.id].finder) findTrap(s, c, say);
  return stop;
}

function removeItem(s, k) {
  delete s.items[k];
  delete s.expires[k];
}

function resolveInterference(s, a, say) {
  const spec = CHARS[a.actor].interfere;
  if (!spec) return;
  const actor = charById(s, a.actor);
  const target = charById(s, a.target);
  const title = CHARS[a.actor].name + ' の「' + spec.label + '」';
  if (!target || dist(actor.pos, target.pos) > reach(a.actor)) {
    say(title + '：' + (target ? CHARS[a.target].name : '相手') + ' が届くところにいないので不発');
    return;
  }
  const name = CHARS[target.id].name;
  if (spec.ally) {
    if (CHARS[target.id].side !== CHARS[a.actor].side) return;
    const max = CHARS[target.id].support ? CHARS[target.id].support.uses : 0;
    if (target.uses >= max) {
      say(title + '：' + name + ' の回数はもう満タン');
      return;
    }
    target.uses += 1;
    say(title + '：' + name + ' の能力の回数が1回分戻った', target.pos);
    return;
  }
  if (CHARS[target.id].steady) {
    say(title + '：' + name + ' はどっしりしていて、びくともしない');
    return;
  }
  if (spec.effect === 'root') {
    target.nextRooted = true;
    if (!target.nextRest) target.nextReason = '足止めされた';
    say(title + '：' + name + ' は次のターン移動できない', target.pos);
  } else if (spec.effect === 'press') {
    setRest(target, 'のしかかられた');
    setRest(actor, 'のしかかった');
    say(title + '：' + name + ' と ' + CHARS[a.actor].name + ' は、次のターン休み', target.pos);
  } else if (spec.effect === 'swap') {
    const here = { ...actor.pos };
    actor.pos = { ...target.pos };
    target.pos = here;
    say(title + '：' + name + ' と位置を入れ替えた', here, actor.pos);
    charTrap(s, target, say);
    charTrap(s, actor, say);
  } else if (spec.effect === 'bribe') {
    target.bribed = true;
    target.nextBribed = true;
    say(title + '：' + name + ' は、このターンと次のターン、NPCを攻撃しない', target.pos);
  } else if (spec.effect === 'confuse') {
    target.nextConfused = true;
    if (!target.nextRest) target.nextReason = '混乱した';
    say(title + '：' + name + ' は、次のターンの移動がランダムになる', target.pos);
  } else if (spec.effect === 'pilfer') {
    if (!target.uses) {
      say(title + '：' + name + ' から取れる回数がなかった');
      return;
    }
    target.uses -= 1;
    say(title + '：' + name + ' の能力の回数を1減らした', target.pos);
  } else if (spec.effect === 'frog') {
    target.nextFrog = true;
    if (!target.nextRest) target.nextReason = 'カエルにされた';
    say(title + '：' + name + ' は次のターン、カエルになる', target.pos);
  } else {
    const d = { x: target.pos.x - actor.pos.x, y: target.pos.y - actor.pos.y };
    const messages = [];
    let moved = 0;
    for (let i = 0; i < spec.distance; i++) {
      const to = add(target.pos, d);
      if (!inBoard(to) || noEntry(to) || charAt(s, to) || same(to, s.hero.pos) || blockingItem(s, to) || wallAt(s, to)) break;
      target.pos = to;
      moved++;
      if (charTrap(s, target, (...args) => messages.push(args))) break;
    }
    say(title + '：' + name + ' を ' + moved + ' マス動かした', target.pos);
    messages.forEach((args) => say(...args));
  }
}

function resolveWarp(s, side, a, say) {
  const actor = charById(s, a.actor);
  if (!CHARS[a.actor].warp || actor.warp <= 0) return;
  const target = charById(s, a.target);
  const title = CHARS[a.actor].name + ' の「味方をワープ」';
  const p = a.cell;
  if (!target || CHARS[a.target].side !== side || charAt(s, p) || noEntry(p) || same(p, s.hero.pos) || blockingItem(s, p) ||
    wallAt(s, p) || dist(p, s.hero.pos) > WARP_RANGE) {
    say(title + 'は不発（行き先がふさがっているか、勇者から遠い）', p);
    return;
  }
  actor.warp -= 1;
  target.pos = { ...p };
  say(title + '：' + CHARS[a.target].name + ' が現れた', p);
  charTrap(s, target, say);
}

// 応援・妨害・壁・足止め縄
function resolvePlacement(s, side, a, say) {
  const actor = charById(s, a.actor);
  const name = CHARS[a.actor].name;
  const p = a.cell;
  // 理由を返す。隣なら空文字。
  const adjacentError = inBoard(p) && dist(actor.pos, p) === 1 ? '' : 'そのときの位置からは届かない';

  if (a.kind === 'snare') {
    if (side !== 'npc') return;
    // 仕掛けたマスは、結果の文に出さない
    if (adjacentError || noEntry(p) || same(p, s.hero.pos) || s.items[key(p)] || wallAt(s, p) || charAt(s, p)) {
      say(name + ' の足止め縄は不発');
    } else {
      if (!s.snares.includes(key(p))) s.snares.push(key(p));
      say(name + ' が何かを仕掛けた');
    }
    return;
  }

  if (a.kind === 'wall') {
    if (!CHARS[a.actor].wall || actor.wall <= 0) return;
    let error = adjacentError;
    if (!error) {
      if (charAt(s, p)) error = CHARS[charAt(s, p).id].name + ' がいるマス';
      else if (!canWall(s, p)) error = '置けないマスか、扉への道がふさがる';
    }
    if (error) {
      say(name + ' の壁は不発（' + error + '）', p);
      return;
    }
    actor.wall -= 1;
    s.walls.push({ k: key(p), owner: side });
    say(name + ' が壁を作った', p);
    const mine = s.walls.filter((w) => w.owner === side);
    if (mine.length > WALL_MAX) {
      s.walls = s.walls.filter((w) => w !== mine[0]);
      say('古い壁が崩れた', parseKey(mine[0].k));
    }
    return;
  }

  const spec = CHARS[a.actor].support;
  if (a.kind !== 'support' || !canSupport(actor)) return;
  actor.uses -= 1;
  if (spec.act && spec.act !== 'item' && spec.act !== 'trap') {
    useHelp(s, side, actor, spec, a, say);
    return;
  }

  let error = adjacentError;
  if (!error) {
    if (wallAt(s, p)) error = '壁があるマス';
    else if (same(p, DOOR) || same(p, s.hero.pos)) error = '勇者か扉のマス';
    else if (charAt(s, p)) error = CHARS[charAt(s, p).id].name + ' がいるマス';
    else if (spec.item && s.items[key(p)]) error = 'もう物があるマス';
    else if (spec.trap && s.traps[key(p)]) error = 'もう罠があるマス';
  }
  if (error) {
    // 伏せる罠は、狙ったマスも理由も出さない
    if (spec.trap) say(name + ' の「' + spec.label + '」は不発');
    else say(name + ' の「' + spec.label + '」は不発（' + error + '）', p);
  } else if (spec.trap) {
    s.traps[key(p)] = spec.trap;
    say(name + ' が何かを伏せた');
  } else {
    s.items[key(p)] = spec.item;
    // このあと life 回の作戦に出て、最後のターンの終わりに消える
    if (ITEMS[spec.item].life) s.expires[key(p)] = s.turn + ITEMS[spec.item].life;
    else delete s.expires[key(p)];
    say(name + ' が' + ITEMS[spec.item].name + 'を置いた', p);
  }
}

// 物や罠を置く以外の、勇者に作用する能力
function useHelp(s, side, actor, spec, a, say) {
  const name = CHARS[actor.id].name;
  const title = name + ' の「' + spec.label + '」';
  const hero = s.hero.pos;
  const near = (range) => dist(actor.pos, hero) <= range;
  if (spec.act === 'guard') {
    if (!near(1)) return say(title + '：勇者が隣にいないので不発');
    s.hero.guard = s.turn;
    say(title + '：勇者を包みこんだ。このターンに踏んだ罠は効かない', hero);
  } else if (spec.act === 'rock') {
    if (!near(1)) return say(title + '：勇者が隣にいないので不発');
    say(title + '：勇者に岩が当たった（-' + spec.damage + '）', hero);
    damage(s, spec.damage, say);
  } else if (spec.act === 'potion') {
    if (!near(spec.range || 1)) return say(title + '：勇者に届かないので不発');
    const hp = pick([-25, -10, 10]);
    if (hp > 0) {
      s.hp = Math.min(100, s.hp + hp);
      say(title + '：失敗して、勇者が元気になった（+' + hp + '）', hero);
    } else {
      say(title + '：勇者に薬がかかった（' + hp + '）', hero);
      damage(s, -hp, say);
    }
  } else if (spec.act === 'prophecy') {
    // 魔王軍には見せないので、マスは出さない
    if (dist(a.cell, hero) !== 1) return say(title + '：勇者の隣でないので不発');
    s.hero.prophecy = { cell: { ...a.cell }, turn: s.turn };
    say(title + '：勇者の行き先を言い当てた');
  } else if (spec.act === 'clear') {
    const k = key(a.cell);
    if (dist(actor.pos, a.cell) !== 1 || !clearable(s, side, a.cell)) return say(title + '：消せる物がないので不発');
    const wall = wallAt(s, a.cell);
    let what;
    if (s.items[k] === 'fake') { removeItem(s, k); what = '偽の宝箱'; }
    else if (wall && wall.owner !== side) { s.walls = s.walls.filter((w) => w !== wall); what = '壁'; }
    else { what = TRAPS[s.traps[k]].name; removeTrap(s, k); }
    say(title + '：' + what + 'を消した', a.cell);
  } else if (spec.act === 'haul') {
    if (dist(actor.pos, a.cell) !== 1 || !a.to || !haulDestinations(s, actor.pos, a.cell).some((q) => same(q, a.to))) {
      return say(title + '：運べないので不発');
    }
    const from = key(a.cell);
    const to = key(a.to);
    const shown = [];
    if (s.items[from]) {
      s.items[to] = s.items[from];
      if (s.expires[from]) s.expires[to] = s.expires[from];
      removeItem(s, from);
      shown.push(ITEMS[s.items[to]].name);
    }
    const wall = wallAt(s, a.cell);
    if (wall) { wall.k = to; shown.push('壁'); }
    if (s.traps[from]) {
      const known = s.revealed.includes(from);
      s.traps[to] = s.traps[from];
      removeTrap(s, from);
      if (known) { s.revealed.push(to); shown.push(TRAPS[s.traps[to]].name); }
    }
    // 伏せた罠だけを運んだときは、場所を出さない
    if (shown.length) say(title + '：' + shown.join('と') + 'を運んだ', a.cell, a.to);
    else say(name + ' が何かを運んだ');
  }
}

// 宝箱から出るアイテム
function openChest(s, say) {
  const type = pick(GEAR_TYPES);
  const gear = GEAR[type];
  if (gear.hp) {
    s.hp = Math.min(100, s.hp + gear.hp);
    say('宝箱から' + gear.name + 'が出た（+' + gear.hp + '）');
    return;
  }
  s.hero.gear = { type, turn: s.turn + 1 };
  say('宝箱から' + gear.name + 'が出た（' + gear.note + '）');
}

const hasGear = (s, type) => Boolean(s.hero.gear) && s.hero.gear.type === type && s.hero.gear.turn === s.turn;

function damage(s, amount, say) {
  if (s.winner) return;
  if (hasGear(s, 'armor')) {
    say('鎧のおかげで、ダメージを受けなかった');
    return;
  }
  s.hp = Math.max(0, s.hp - amount);
  if (s.hp > 0) return;
  // 最後に踏んだセーブの光の場所で復活する。もう一度踏むまで、次の復活はない
  if (s.hero.save) {
    const at = freeCellNear(s, parseKey(s.hero.save));
    s.hero.save = null;
    s.revives += 1;
    s.reviveUsed = true;
    s.hp = REVIVE_HP;
    s.hero.cursed = false;
    if (at) s.hero.pos = at;
    say('勇者はセーブした場所に戻り、HP' + REVIVE_HP + 'で復活した', s.hero.pos);
    return;
  }
  s.winner = 'demon';
  say('勇者は力尽きた。魔王軍の勝ち！');
}

// p か、そこから近い空いたマス（キャラと壁のないマス）
function freeCellNear(s, p) {
  const seen = new Set([key(p)]);
  const queue = [p];
  while (queue.length) {
    const q = queue.shift();
    if (!charAt(s, q) && !wallAt(s, q) && !blockingItem(s, q)) return { ...q };
    for (const n of neighbors(q)) if (!seen.has(key(n))) { seen.add(key(n)); queue.push(n); }
  }
  return null;
}

// 勇者の攻撃 → 魔王軍の NPC への攻撃。このターン休んでいたキャラは、対象にも仕掛ける側にもならない。
// 勇者に攻撃された魔王軍と、足止め縄にかかった魔王軍は、NPC を攻撃できない。
function resolveAdjacency(s, say, random) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const awake = (side) => s.chars.filter((c) => CHARS[c.id].side === side && !c.rest);
  const beaten = [];
  const nearHero = awake('demon').filter((c) => !c.nextRest && dist(c.pos, s.hero.pos) === 1);
  // 剣を持っていると、2 体まで
  const count = hasGear(s, 'sword') ? 2 : 1;
  while (nearHero.length && beaten.length < count) {
    const c = pick(nearHero);
    nearHero.splice(nearHero.indexOf(c), 1);
    beaten.push(c);
    setRest(c, '勇者の攻撃を受けた');
    say((count > 1 ? '勇者の剣の攻撃！ ' : '勇者の攻撃！ ') + CHARS[c.id].name + ' は次のターン休み');
  }
  const attackers = awake('demon').filter((c) => !c.stunned && !c.bribed && !beaten.includes(c));
  const targets = awake('npc').filter((c) => !c.nextRest && attackers.some((d) => dist(c.pos, d.pos) === 1));
  if (targets.length) {
    const c = pick(targets);
    setRest(c, '魔王軍に攻撃された');
    say('魔王軍の攻撃！ ' + CHARS[c.id].name + ' は次のターン休み');
  }
}

// 経路の計算は CPU が何度もくり返すので、マスを番号にして速く調べる
const index = (p) => p.y * SIZE + p.x;
const CELLS = Array.from({ length: SIZE * SIZE }, (_, i) => ({ x: i % SIZE, y: Math.floor(i / SIZE) }));
const NEXT = CELLS.map((p) => neighbors(p).map(index));
const INDEX_OF = new Map(CELLS.map((p, i) => [key(p), i]));

// goal から各マスまでの歩数（行けないマスは -1）。壁は通れない。通ったマスも通れる。
// until のどれかに着いたら、同じ歩数のマスまで調べて打ち切る
function walkField(s, goal, { avoidChars = false, until = [] } = {}) {
  const closed = new Uint8Array(SIZE * SIZE);
  for (const w of s.walls) closed[INDEX_OF.get(w.k)] = 1;
  if (avoidChars) for (const c of s.chars) if (inBoard(c.pos)) closed[index(c.pos)] = 1;
  const field = new Int16Array(SIZE * SIZE).fill(-1);
  const start = index(goal);
  if (closed[start]) return field;
  field[start] = 0;
  const queue = [start];
  let limit = until.includes(start) ? 0 : SIZE * SIZE;
  for (let i = 0; i < queue.length && field[queue[i]] < limit; i++) {
    for (const n of NEXT[queue[i]]) {
      if (field[n] >= 0 || closed[n]) continue;
      field[n] = field[queue[i]] + 1;
      queue.push(n);
      if (until.includes(n)) limit = Math.min(limit, field[n]);
    }
  }
  return field;
}

// 勇者のマスから goal までの、いちばん短い道。steps は歩数、cell は最初の一歩。道がなければ null
function wayTo(s, goal, avoidChars = false) {
  const here = s.hero.pos;
  const around = NEXT[index(here)];
  const field = walkField(s, goal, { avoidChars, until: around });
  // 同じ歩数の道が複数あれば、目標と扉に直線で近い方、次に上→右→左→下（neighbors の順）
  const score = (i) => [field[i], dist(CELLS[i], goal), dist(CELLS[i], DOOR)];
  let best = -1;
  for (const i of around) if (field[i] >= 0 && (best < 0 || compare(score(i), score(best)) < 0)) best = i;
  return best < 0 ? null : { steps: field[best] + 1, cell: { ...CELLS[best] } };
}

// 目指す物。近さは、壁をよけて歩いたときの歩数で比べる
function heroTarget(s) {
  const list = Object.entries(s.items)
    .map(([k, type]) => ({ pos: parseKey(k), name: ITEMS[type].name, group: ITEMS[type].group }))
    .concat([{ pos: DOOR, name: '扉', group: 'door' }])
    .filter((t) => dist(s.hero.pos, t.pos) <= SIGHT)
    .map((t) => ({ ...t, way: wayTo(s, t.pos) }))
    .filter((t) => t.way && t.way.steps <= SIGHT);
  if (!list.length) return { pos: DOOR, name: '扉' };
  const preferred = s.hp <= 50 ? 'heal' : 'chest';
  // 扉からの歩数。同じ近さの物を比べるときだけ調べる
  const toDoor = list.length > 1 ? walkField(s, DOOR) : null;
  const doorSteps = (p) => (toDoor && toDoor[index(p)] >= 0 ? toDoor[index(p)] : SIZE * SIZE);
  const score = (t) => [t.way.steps, t.group === preferred ? 0 : 1, doorSteps(t.pos),
    DIRS.findIndex((d) => dist(add(s.hero.pos, d), t.pos) < dist(s.hero.pos, t.pos))];
  const { way, ...target } = list.sort((a, b) => compare(score(a), score(b)))[0];
  return target;
}

function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

// 勇者の次の一歩を、盤を変えずに判断する。今の盤だけから、毎回計算し直す。
// キャラのマスは通れず、待つこともしない。キャラをよける道が目標になければ、扉へ向かう道、
// それもなければ近くの空いたマスへ進む。四方がふさがれているときだけ動けない。
function heroIntent(s) {
  const here = s.hero.pos;
  const target = heroTarget(s);
  // 予言されたマスへ進む（入れないときは、いつもどおり）
  const told = s.hero.prophecy;
  if (told && told.turn === s.turn && dist(told.cell, here) === 1 && !charAt(s, told.cell) && !wallAt(s, told.cell)) {
    return { type: 'step', to: { ...told.cell }, target: { pos: told.cell, name: '予言のマス' } };
  }
  for (const goal of [target, { pos: DOOR, name: '扉' }]) {
    const way = wayTo(s, goal.pos, true);
    if (way) return { type: 'step', to: way.cell, target: goal };
  }
  const open = neighbors(here).filter((p) => !charAt(s, p) && !wallAt(s, p));
  if (open.length) {
    open.sort((a, b) => dist(a, target.pos) - dist(b, target.pos));
    return { type: 'step', to: open[0], target };
  }
  return { type: 'wait', to: here, blocker: null, target };
}

// 勇者の予報。キャラは今の位置のまま、伏せた罠はないものとして数歩先まで進める。
// extra は、これから置く物（{ cell, item }）。盤は変えない。
function forecast(s, steps = 3, extra = []) {
  const t = JSON.parse(JSON.stringify(s));
  t.traps = {};
  for (const e of extra) t.items[key(e.cell)] = e.item;
  const note = t.hero.cursed ? '呪いで、次は本来と逆へ進む' : '';
  const first = heroIntent(t);
  const route = [];
  for (let i = 0; i < steps && !t.winner; i++) {
    const before = { ...t.hero.pos };
    moveHero(t, () => {});
    expireItems(t, () => {});
    t.turn += 1;
    if (!same(before, t.hero.pos)) route.push({ ...t.hero.pos });
  }
  return { target: first.target, type: first.type, route, note };
}

function moveHero(s, say) {
  const hero = s.hero;
  let intent = heroIntent(s);
  if (hero.cursed) {
    hero.cursed = false;
    const to = { x: 2 * hero.pos.x - intent.to.x, y: 2 * hero.pos.y - intent.to.y };
    if (intent.type === 'wait' || !inBoard(to) || charAt(s, to) || wallAt(s, to)) {
      say('呪いで逆へ進もうとしたが、進めない');
      return;
    }
    const here = { ...hero.pos };
    hero.pos = { ...to };
    say.walks = [{ id: 'hero', path: [here, { ...to }] }];
    say('呪いで勇者は逆へ進む', here, to);
    enter(s, to, say);
    return;
  }
  if (intent.type === 'wait') {
    // 四方をキャラと壁にふさがれたときだけ
    say('勇者は四方をふさがれて動けない');
    return;
  }
  const text = '勇者が進んだ（目標は' + intent.target.name + '）';
  const from = { ...hero.pos };
  const revives = s.revives;
  hero.pos = { ...intent.to };
  say.walks = [{ id: 'hero', path: [from, { ...intent.to }] }];
  say(text, from, intent.to);
  enter(s, intent.to, say);
  // ブーツを持っていると、もう 1 歩進む（復活して戻されたときは進まない）
  if (hasGear(s, 'boots') && !s.winner && s.revives === revives) {
    const next = heroIntent(s);
    if (next.type !== 'step') return;
    const here = { ...hero.pos };
    hero.pos = { ...next.to };
    say.walks = [{ id: 'hero', path: [here, { ...next.to }] }];
    say('ブーツでもう1歩進んだ', here, next.to);
    enter(s, next.to, say);
  }
}

// 勇者がマスに入る。罠が先、アイテムが後。
function enter(s, p, say) {
  const hero = s.hero;
  const k = key(p);
  hero.pos = { ...p };
  if (!hero.visited.includes(k)) hero.visited.push(k);

  const t = s.traps[k];
  if (t) {
    removeTrap(s, k);
    if (hero.guard === s.turn) {
      // ぷるぷるガード：罠を吸い込んで、効かない
      say('罠が発動しかけたが、ぷるが吸い込んだ', p);
    } else {
      say('罠発動！ ' + TRAPS[t].name + '（-' + TRAPS[t].damage + '）');
      if (t === 'curse') hero.cursed = true;
      damage(s, TRAPS[t].damage, say);
    }
  }
  // 復活してセーブの場所に戻ったときは、このマスの物は取らない
  const item = same(hero.pos, p) ? s.items[k] : null;
  if (item && !s.winner) {
    removeItem(s, k);
    const hp = ITEMS[item].hp;
    if (item === 'chest') openChest(s, say);
    else if (item === 'save') {
      hero.save = k;
      say('セーブの光に触れた。ここがセーブポイントになった', p);
    } else {
      say(ITEMS[item].name + 'を開けた（' + (hp > 0 ? '+' : '') + hp + '）');
      if (hp > 0) s.hp = Math.min(100, s.hp + hp);
      else damage(s, -hp, say);
    }
  }
  if (!s.winner && same(hero.pos, DOOR)) {
    s.winner = 'npc';
    say('勇者がボス部屋の扉に着いた。NPC側の勝ち！');
  }
}

export {
  PICKS, DEFAULT_LINEUP, validPicks, GEAR, REVIVE_HP, COMMON, moveLimit, reach, haulDestinations, clearable,
  SIZE, COLS, ENTRANCE, DOOR, TRAP_POINTS, DRAW_TURN, TRAPS, ITEMS, CHARS, SIDE_NAME, key, parseKey, label, same, dist, inBoard, neighbors, noEntry, WARP_RANGE, RECHARGE_EVERY, WALL_MAX, wallAt, canReachDoor, newGame, charById, charAt, trapCost, canSetTrap, toggleSetupTrap, randomTraps, canSetChar, start, sense, emptyPlan, opActor, canSupport, stepOptions, targetCells, canDo, preview, validateOps, resolve, heroIntent, forecast
};
