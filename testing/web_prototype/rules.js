// 簡易試作のルール処理（画面には依存しない）。◆の仮ルールは ../paper_prototype/ と同じ。
(function (root) {
  'use strict';

  const SIZE = 10;
  const COLS = 'ABCDEFGHIJ';
  const ENTRANCE = { x: 4, y: 0 };
  const DOOR = { x: 4, y: 9 };
  // 上 → 右 → 左 → 下（上は扉の側）
  const DIRS = [{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
  const TRAP_POINTS = 12;
  // このターンが終わっても決着しなければ引き分け
  const DRAW_TURN = 40;
  const SIGHT = 5;
  const SENSE = 2;
  const WARP_RANGE = 2;
  const RECHARGE_EVERY = 3;
  // 盤に残せる壁は陣営ごとにこの数まで。超えると古い壁から崩れる
  const WALL_MAX = 5;

  const TRAPS = {
    hole: { name: 'バグ穴', mark: 'バ', cost: 4, damage: 40 },
    encounter: { name: 'エンカウント', mark: 'エ', cost: 2, damage: 20 },
    talk: { name: '強制会話', mark: '会', cost: 2, damage: 0 },
    dummy: { name: 'ダミー', mark: 'ダ', cost: 1, damage: 0 },
    curse: { name: '呪い', mark: '呪', cost: null, damage: 10 }
  };
  const ITEMS = {
    // passable: キャラは通れて、上にいても何も起きない。life: 置いてから消えるまでのターン数
    lunch: { name: '回復弁当', mark: '弁', hp: 30, group: 'heal', passable: true, life: 3 },
    chest: { name: '宝箱', mark: '宝', hp: 10, group: 'chest' },
    fake: { name: '偽の宝箱', mark: '偽', hp: -30, group: 'chest' },
    save: { name: 'セーブの光', mark: '光', hp: 20, group: 'heal', passable: true, life: 3 }
  };

  // interfere.type: 'attr' は相手キャラを属性勝負、'object' は隣の物を消す
  const CHARS = {
    mina: { name: 'ミナ', side: 'npc', attr: '力', move: 1,
      support: { label: '回復弁当を置く', uses: 3, item: 'lunch' },
      interfere: { label: '2マス押し出す', type: 'attr', effect: 'push', distance: 2 },
    wall: { label: '壁を作る', uses: 3 } },
    rico: { name: 'リコ', side: 'npc', attr: '技', move: 2,
      // 常時発動。応援はなく、通ったマスの勇者向けの罠が見えるようになる
    support: null, finder: true,
    passive: '通ったマスの罠が見えるようになる（踏んでも発動しない）',
      interfere: { label: '偽の宝箱か敵の壁を消す', type: 'object', targets: ['fake', 'wall'] } },
    lulu: { name: 'ルル', side: 'npc', attr: '魔', move: 1,
      support: { label: 'セーブの光を置く', uses: 2, item: 'save' },
      interfere: { label: '結界で足止め', type: 'attr', effect: 'root' },
    warp: { label: '味方をワープ', uses: 1 } },
    dogma: { name: 'ドグマ', side: 'demon', attr: '力', move: 1,
      support: { label: 'バグ穴を伏せる', uses: 2, trap: 'hole' },
      interfere: { label: '3マス吹っ飛ばす', type: 'attr', effect: 'push', distance: 3 },
    wall: { label: '壁を作る', uses: 3 } },
    mimic: { name: 'ミミック', side: 'demon', attr: '技', move: 2,
      support: { label: '偽の宝箱を置く', uses: 2, item: 'fake' },
      interfere: { label: '宝箱か光を食べる', type: 'object', targets: ['chest', 'save'] },
    // 常時発動。入ったマスのこの物を食べる
    eats: ['lunch'], passive: '回復弁当のマスを通ると食べる' },
    velg: { name: 'ヴェルグ', side: 'demon', attr: '魔', move: 1,
      support: { label: '呪いを伏せる', uses: 2, trap: 'curse' },
      interfere: { label: '威圧で行動不能', type: 'attr', effect: 'rest' },
    warp: { label: '味方をワープ', uses: 1 } }
  };
  const BEATS = { '力': '技', '技': '魔', '魔': '力' };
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

  function newGame() {
    // 何もしないと勇者が通る E 列は空けておく
    const start = { mina: [2, 2], rico: [3, 2], lulu: [6, 2], dogma: [2, 7], mimic: [5, 7], velg: [6, 7] };
    return {
      phase: 'setup',
      turn: 1,
      hp: 100,
      hero: { pos: { ...ENTRANCE }, path: [{ ...ENTRANCE }], visited: [key(ENTRANCE)], talk: false, cursed: false, blocked: 0 },
      chars: Object.keys(CHARS).map((id) => ({
        id, pos: { x: start[id][0], y: start[id][1] }, uses: CHARS[id].support ? CHARS[id].support.uses : 0,
        warp: CHARS[id].warp ? CHARS[id].warp.uses : 0,
        wall: CHARS[id].wall ? CHARS[id].wall.uses : 0,
        rest: false, rooted: false, nextRest: false, nextRooted: false, restReason: '', nextReason: '',
        // このターン、キャラ罠にかかった。残りの行動ができず、隣の NPC も攻撃できない
        stunned: false
      })),
      traps: {},
      revealed: [],
      // キャラ罠を使えるのは NPC 側だけ
      snares: [],
      walls: [],
      // 勇者が通ったマスに置かれ、引き返して寄っていく物の場所
      lures: [],
      items: {},
      // 時間で消える物の、最後に残っているターン
      expires: {},
      reviveUsed: false,
      winner: null,
      log: []
    };
  }

  const charById = (s, id) => s.chars.find((c) => c.id === id);
  const charAt = (s, p) => s.chars.find((c) => same(c.pos, p));
  const visited = (s, p) => s.hero.visited.includes(key(p));
  const wallAt = (s, p) => s.walls.find((w) => w.k === key(p));
  // キャラが入れない物（宝箱）があるか
  const blockingItem = (s, p) => {
    const item = s.items[key(p)];
    return Boolean(item) && !ITEMS[item].passable;
  };

  // 勇者が扉まで行けるか。通った道のどこかから、まだ通っていないマスだけをたどる。キャラは無視する。
  function canReachDoor(s, extraWall) {
    const blocked = new Set(s.walls.map((w) => w.k));
    if (extraWall) blocked.add(key(extraWall));
    const queue = s.hero.path.slice();
    const seen = new Set(queue.map(key));
    while (queue.length) {
      const p = queue.shift();
      if (same(p, DOOR)) return true;
      for (const q of neighbors(p)) {
        const k = key(q);
        if (seen.has(k) || blocked.has(k) || visited(s, q)) continue;
        seen.add(k);
        queue.push(q);
      }
    }
    return false;
  }

  // 壁を置けるマスか（キャラがいるかは別に調べる）
  const canWall = (s, p) => inBoard(p) && !noEntry(p) && !same(p, s.hero.pos) && !s.items[key(p)] && !wallAt(s, p) &&
    !visited(s, p) && canReachDoor(s, p);

  // ---- 準備 ----
  const trapCost = (s) => Object.values(s.traps).reduce((sum, t) => sum + TRAPS[t].cost, 0);

  function canSetTrap(s, p) {
    return inBoard(p) && dist(p, ENTRANCE) > 2 && !same(p, DOOR);
  }

  // 同じ種類をもう一度指定すると取り消す
  function toggleSetupTrap(s, p, type) {
    const k = key(p);
    if (s.traps[k] === type) { delete s.traps[k]; return true; }
    if (!canSetTrap(s, p)) return false;
    const refund = s.traps[k] ? TRAPS[s.traps[k]].cost : 0;
    if (trapCost(s) - refund + TRAPS[type].cost > TRAP_POINTS) return false;
    s.traps[k] = type;
    return true;
  }

  function randomTraps(s, random = Math.random) {
    s.traps = {};
    const types = ['hole', 'encounter', 'talk', 'dummy'];
    for (let i = 0; i < 500 && trapCost(s) < TRAP_POINTS; i++) {
      const p = { x: 1 + Math.floor(random() * 8), y: 2 + Math.floor(random() * 7) };
      if (s.traps[key(p)]) continue;
      toggleSetupTrap(s, p, types[Math.floor(random() * types.length)]);
    }
  }

  function canSetChar(s, id, p) {
    if (!inBoard(p) || noEntry(p) || charAt(s, p)) return false;
    return CHARS[id].side === 'npc' ? p.y <= 2 : p.y >= 7;
  }

  function start(s) {
    s.phase = 'play';
    s.log.push({ turn: 0, text: '試合開始。勇者は入口 ' + label(ENTRANCE) + ' から扉 ' + label(DOOR) + ' を目指す。' });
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

  // 次の 1 歩に選べるマス。path は、このキャラがここまでに選んだマス。
  function stepOptions(s, id, path) {
    const c = charById(s, id);
    if (c.rest || c.rooted || path.length >= CHARS[id].move) return [];
    const from = path.length ? path[path.length - 1] : c.pos;
    return neighbors(from).filter((p) => !noEntry(p) && !same(p, s.hero.pos) && !blockingItem(s, p) && !wallAt(s, p) &&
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
      if (spec.type === 'object') return adjacent.filter((p) => removable(s, id, p));
      // 属性の干渉は、相手のいるマスを指定する。魔王軍の番には相手が動いたあとなので、どの相手も選べる
      return s.chars.filter((c) => CHARS[c.id].side !== side && (side === 'demon' || dist(from, c.pos) === 1)).map((c) => c.pos);
    }
    const spec = CHARS[id].support;
    if (!spec) return [];
    return adjacent.filter((p) => (spec.item === 'fake' || !visited(s, p)) && !same(p, DOOR) && !same(p, s.hero.pos) &&
      !s.items[key(p)] && !wallAt(s, p) && !(spec.trap && s.traps[key(p)]) && !occupied(s, p, id));
  }

  // その行動を、いまの盤 t で指定してよいか
  function canDo(t, side, op) {
    const id = opActor(op);
    if (!CHARS[id] || CHARS[id].side !== side) return false;
    const c = charById(t, id);
    if (c.rest || c.stunned) return false;
    if (op.type === 'move') {
      if (!Array.isArray(op.path) || !op.path.length) return false;
      return op.path.every((p, i) => stepOptions(t, id, op.path.slice(0, i)).some((q) => same(p, q)));
    }
    const a = op.action;
    const cells = targetCells(t, id, a.kind);
    const hits = (p) => Boolean(p) && cells.some((q) => same(p, q));
    if (a.kind === 'interfere' && CHARS[id].interfere.type === 'attr') {
      return Boolean(CHARS[a.target]) && hits(charById(t, a.target).pos);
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
      say(CHARS[id].name + ' はキャラ罠で動けず、残りの行動ができない');
      return;
    }
    if (op.type === 'move') {
      moveChar(s, c, op.path, say);
      return;
    }
    const a = op.action;
    if (a.kind === 'interfere') resolveInterference(s, a, say);
    else if (a.kind === 'warp') resolveWarp(s, side, a, say);
    else resolvePlacement(s, side, a, say);
  }

  function moveChar(s, c, path, say) {
    if (c.rooted) return;
    const name = CHARS[c.id].name;
    for (const to of path.slice(0, CHARS[c.id].move)) {
      if (dist(c.pos, to) !== 1) {
        say(name + ' は位置が変わったので、' + label(to) + ' に進めなかった');
        return;
      }
      if (!inBoard(to) || noEntry(to) || same(to, s.hero.pos) || blockingItem(s, to) || wallAt(s, to) || charAt(s, to)) {
        say(name + ' はふさがれていて、' + label(to) + ' に進めなかった');
        return;
      }
      c.pos = { ...to };
      if (charTrap(s, c, say)) return;
    }
  }

  // NPC 側の行動 → 魔王軍の行動 → 勇者の移動 → 勇者の攻撃 → 魔王軍の NPC への攻撃
  // random は、隣接したときに誰が休みになるかを決める
  function resolve(s, plans, random = Math.random) {
    if (s.phase !== 'play' || s.winner) return [];
    const events = [];
    const say = (text) => events.push({ turn: s.turn, text });
    const used = {};
    for (const side of ['npc', 'demon']) {
      for (const op of (plans[side] && plans[side].ops) || []) runOp(s, side, op, say, used);
    }
    moveHero(s, say);
    if (!s.winner) resolveAdjacency(s, say, random);

    if (!s.winner) expireItems(s, say);

    if (!s.winner && s.turn >= DRAW_TURN) {
      s.winner = 'draw';
      say(DRAW_TURN + 'ターンが終わった。夜が明けて、引き分け！');
    }

    for (const c of s.chars) {
      c.rest = c.nextRest;
      c.rooted = c.nextRooted;
      c.restReason = c.nextReason;
      c.nextRest = false;
      c.nextRooted = false;
      c.nextReason = '';
      c.stunned = false;
    }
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
      if (item) say(label(parseKey(k)) + ' の' + ITEMS[item].name + 'が消えた');
    }
  }

  // 3 ターンごとに、減った回数が 1 ずつ戻る
  function recharge(s, say) {
    for (const c of s.chars) {
      if (CHARS[c.id].support) c.uses = Math.min(CHARS[c.id].support.uses, c.uses + 1);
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
    say(CHARS[c.id].name + ' が ' + label(c.pos) + ' の' + TRAPS[s.traps[k]].name + 'を見つけた');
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
      say(CHARS[c.id].name + ' が ' + label(c.pos) + ' の' + ITEMS[item].name + 'を食べた');
    }

    // NPC 側が仕掛けたキャラ罠は、魔王軍がかかる
    if (side === 'demon' && s.snares.includes(k)) {
      s.snares = s.snares.filter((x) => x !== k);
      setRest(c, label(c.pos) + 'のキャラ罠にかかった');
      c.stunned = true;
      say(CHARS[c.id].name + ' が ' + label(c.pos) + ' のキャラ罠にかかった！ 次のターンは休み');
      stop = true;
    }
    // 罠を見つけるキャラは、発動させずに見えるようにする
    if (CHARS[c.id].finder) {
      findTrap(s, c, say);
      return stop;
    }
    // 勇者向けの罠にかかるのは、NPC のキャラだけ
    const t = s.traps[k];
    // 強制会話は勇者だけに効く。キャラは止まらず、罠も残る
    if (!t || side !== 'npc' || t === 'talk') return stop;
    removeTrap(s, k);
    if (t === 'dummy') {
      say(CHARS[c.id].name + ' が ' + label(c.pos) + ' のダミーを踏んだ（消えた）');
      return stop;
    }
    setRest(c, label(c.pos) + 'の' + TRAPS[t].name + 'を踏んだ');
    say(CHARS[c.id].name + ' が ' + label(c.pos) + ' の' + TRAPS[t].name + 'を踏んだ。次のターンは休み');
    return true;
  }

  // 干渉で消せる物があるか。壁は相手の陣営のものだけ
  function removable(s, id, p) {
    const targets = CHARS[id].interfere.targets;
    if (targets.includes(s.items[key(p)])) return true;
    const wall = wallAt(s, p);
    return Boolean(wall) && targets.includes('wall') && wall.owner !== CHARS[id].side;
  }

  // 引き返し用の物がなくなったら、そのマスは通ったマスに戻る
  function removeItem(s, k) {
    delete s.items[k];
    delete s.expires[k];
    if (!s.lures.includes(k)) return;
    s.lures = s.lures.filter((x) => x !== k);
    if (!s.hero.visited.includes(k)) s.hero.visited.push(k);
  }

  function resolveInterference(s, a, say) {
    const spec = CHARS[a.actor].interfere;
    const actor = charById(s, a.actor);
    const title = CHARS[a.actor].name + ' の干渉「' + spec.label + '」';
    if (spec.type === 'object') {
      const k = key(a.cell);
      if (dist(actor.pos, a.cell) !== 1 || !removable(s, a.actor, a.cell)) {
        say(title + '：不発');
        return;
      }
      const item = s.items[k];
      if (item) removeItem(s, k);
      else s.walls = s.walls.filter((w) => w.k !== k);
      say(title + '：' + label(a.cell) + ' の' + (item ? ITEMS[item].name : '壁') + 'を消した');
      return;
    }
    const target = charById(s, a.target);
    if (dist(actor.pos, target.pos) !== 1) {
      say(title + '：' + CHARS[a.target].name + ' が隣にいないので不発');
      return;
    }
    const mine = CHARS[a.actor].attr;
    const theirs = CHARS[a.target].attr;
    if (mine === theirs) {
      say(title + '：同じ属性なので相殺');
    } else if (BEATS[mine] !== theirs) {
      setRest(actor, '干渉を跳ね返された');
      say(title + '：跳ね返された。' + CHARS[a.actor].name + ' は次のターン休み');
    } else if (spec.effect === 'root') {
      target.nextRooted = true;
      if (!target.nextRest) target.nextReason = '足止めされた';
      say(title + '：' + CHARS[target.id].name + ' は次のターン移動できない');
    } else if (spec.effect === 'rest') {
      setRest(target, '威圧された');
      say(title + '：' + CHARS[target.id].name + ' は次のターン行動不能');
    } else {
      const d = { x: target.pos.x - actor.pos.x, y: target.pos.y - actor.pos.y };
      const messages = [];
      let moved = 0;
      for (let i = 0; i < spec.distance; i++) {
        const to = add(target.pos, d);
        if (!inBoard(to) || noEntry(to) || charAt(s, to) || same(to, s.hero.pos) || blockingItem(s, to) || wallAt(s, to)) break;
        target.pos = to;
        moved++;
        if (charTrap(s, target, (text) => messages.push(text))) break;
      }
      say(title + '：' + CHARS[target.id].name + ' を ' + moved + ' マス動かした（' + label(target.pos) + '）');
      messages.forEach(say);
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
      say(title + 'は不発（' + label(p) + ' がふさがっているか、勇者から遠い）');
      return;
    }
    actor.warp -= 1;
    target.pos = { ...p };
    say(title + '：' + CHARS[a.target].name + ' が ' + label(p) + ' に現れた');
    charTrap(s, target, say);
  }

  // 応援・妨害・壁・キャラ罠
  function resolvePlacement(s, side, a, say) {
    const actor = charById(s, a.actor);
    const name = CHARS[a.actor].name;
    const p = a.cell;
    // 理由を返す。隣なら空文字。
    const adjacentError = inBoard(p) && dist(actor.pos, p) === 1 ? '' : 'そのときの位置 ' + label(actor.pos) + ' の隣ではない';

    if (a.kind === 'snare') {
      if (side !== 'npc') return;
      // 仕掛けたマスは、結果の文に出さない
      if (adjacentError || noEntry(p) || same(p, s.hero.pos) || s.items[key(p)] || wallAt(s, p) || charAt(s, p)) {
        say(name + ' のキャラ罠は不発');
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
        else if (!canWall(s, p)) error = visited(s, p) ? '勇者が通ったマス' : '置けないマスか、扉への道がふさがる';
      }
      if (error) {
        say(name + ' の壁は不発（' + label(p) + '：' + error + '）');
        return;
      }
      actor.wall -= 1;
      s.walls.push({ k: key(p), owner: side });
      say(name + ' が ' + label(p) + ' に壁を作った');
      const mine = s.walls.filter((w) => w.owner === side);
      if (mine.length > WALL_MAX) {
        s.walls = s.walls.filter((w) => w !== mine[0]);
        say(label(parseKey(mine[0].k)) + ' の古い壁が崩れた');
      }
      return;
    }

    const spec = CHARS[a.actor].support;
    if (a.kind !== 'support' || !canSupport(actor)) return;
    actor.uses -= 1;

    let error = adjacentError;
    if (!error) {
      if (visited(s, p) && spec.item !== 'fake') error = '勇者が通ったマス';
      else if (wallAt(s, p)) error = '壁があるマス';
      else if (same(p, DOOR) || same(p, s.hero.pos)) error = '勇者か扉のマス';
      else if (charAt(s, p)) error = CHARS[charAt(s, p).id].name + ' がいるマス';
      else if (spec.item && s.items[key(p)]) error = 'もう物があるマス';
      else if (spec.trap && s.traps[key(p)]) error = 'もう罠があるマス';
    }
    if (error) {
      // 伏せる罠は、狙ったマスも理由も出さない
      say(name + ' の「' + spec.label + '」は不発' + (spec.trap ? '' : '（' + label(p) + '：' + error + '）'));
    } else if (spec.trap) {
      s.traps[key(p)] = spec.trap;
      say(name + ' が何かを伏せた');
    } else {
      s.items[key(p)] = spec.item;
      // このあと life 回の作戦に出て、最後のターンの終わりに消える
      if (ITEMS[spec.item].life) s.expires[key(p)] = s.turn + ITEMS[spec.item].life;
      else delete s.expires[key(p)];
      if (visited(s, p)) {
        // 通ったマスに置くと、勇者はもう一度そこへ行けるようになる
        s.hero.visited = s.hero.visited.filter((x) => x !== key(p));
        s.lures.push(key(p));
      }
      say(name + ' が ' + label(p) + ' に' + ITEMS[spec.item].name + 'を置いた');
    }
  }

  function damage(s, amount, say) {
    if (s.winner) return;
    s.hp = Math.max(0, s.hp - amount);
    if (s.hp > 0) return;
    if (!s.reviveUsed && charById(s, 'lulu')) {
      s.reviveUsed = true;
      s.hp = 50;
      say('ルルの力で、勇者がHP50で復活した');
      return;
    }
    s.winner = 'demon';
    say('勇者は力尽きた。魔王軍の勝ち！');
  }

  // 勇者の攻撃 → 魔王軍の NPC への攻撃。このターン休んでいたキャラは、対象にも仕掛ける側にもならない。
  // 勇者に攻撃された魔王軍と、キャラ罠にかかった魔王軍は、NPC を攻撃できない。
  function resolveAdjacency(s, say, random) {
    const pick = (list) => list[Math.floor(random() * list.length)];
    const awake = (side) => s.chars.filter((c) => CHARS[c.id].side === side && !c.rest);
    let beaten = null;
    const nearHero = awake('demon').filter((c) => !c.nextRest && dist(c.pos, s.hero.pos) === 1);
    if (nearHero.length) {
      beaten = pick(nearHero);
      setRest(beaten, '勇者の攻撃を受けた');
      say('勇者の攻撃！ ' + CHARS[beaten.id].name + ' は次のターン休み');
    }
    const attackers = awake('demon').filter((c) => !c.stunned && c !== beaten);
    const targets = awake('npc').filter((c) => !c.nextRest && attackers.some((d) => dist(c.pos, d.pos) === 1));
    if (targets.length) {
      const c = pick(targets);
      setRest(c, '魔王軍に攻撃された');
      say('魔王軍の攻撃！ ' + CHARS[c.id].name + ' は次のターン休み');
    }
  }

  const dirRank = (from, to) => {
    const i = DIRS.findIndex((d) => dist(add(from, d), to) < dist(from, to));
    return i < 0 ? DIRS.length : i;
  };

  function heroTarget(s) {
    const here = s.hero.pos;
    const list = Object.entries(s.items)
      .map(([k, type]) => ({ pos: parseKey(k), name: ITEMS[type].name, group: ITEMS[type].group }))
      .concat([{ pos: DOOR, name: '扉', group: 'door' }])
      .filter((t) => !visited(s, t.pos) && dist(here, t.pos) <= SIGHT);
    if (!list.length) return { pos: DOOR, name: '扉' };
    const preferred = s.hp <= 50 ? 'heal' : 'chest';
    const score = (t) => [dist(here, t.pos), t.group === preferred ? 0 : 1, dist(t.pos, DOOR), dirRank(here, t.pos)];
    return list.sort((a, b) => compare(score(a), score(b)))[0];
  }

  function compare(a, b) {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return 0;
  }

  // 勇者の次の一歩を、盤を変えずに判断する
  function heroIntent(s) {
    const here = s.hero.pos;
    const target = heroTarget(s);
    // 引き返し用の物を目指すときは、近づく向きに限って、通ったマスも歩ける
    const lured = s.lures.includes(key(target.pos));
    const options = neighbors(here).filter((p) => !charAt(s, p) && !wallAt(s, p) &&
      (!visited(s, p) || (lured && dist(p, target.pos) < dist(here, target.pos))));
    const score = (p) => [dist(p, target.pos), dist(p, DOOR), DIRS.findIndex((d) => same(add(here, d), p))];
    options.sort((a, b) => compare(score(a), score(b)));
    if (options.length) return { type: 'step', to: options[0], target };
    const back = s.hero.path[s.hero.path.length - 2];
    if (back && !charAt(s, back) && !wallAt(s, back)) return { type: 'back', to: back, target };
    return { type: 'wait', to: here, target };
  }

  // 勇者の予報。キャラは今の位置のまま、伏せた罠はないものとして数歩先まで進める。
  // extra は、これから置く物（{ cell, item }）。盤は変えない。
  function forecast(s, steps = 3, extra = []) {
    const t = JSON.parse(JSON.stringify(s));
    t.traps = {};
    for (const e of extra) t.items[key(e.cell)] = e.item;
    const note = t.hero.talk ? '次のターンは話を聞いていて動かない' : t.hero.cursed ? '呪いで、次は本来と逆へ進む' : '';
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
    if (!canReachDoor(s)) {
      hero.visited = [key(hero.pos)];
      hero.path = [{ ...hero.pos }];
      s.lures = [];
      say('勇者は道が分からなくなり、通った道を忘れて歩き直す');
    }
    if (hero.talk) {
      hero.talk = false;
      say('勇者は長いセリフを聞いていて動けない');
      return;
    }
    let intent = heroIntent(s);
    if (hero.cursed) {
      hero.cursed = false;
      const to = { x: 2 * hero.pos.x - intent.to.x, y: 2 * hero.pos.y - intent.to.y };
      if (intent.type === 'wait' || !inBoard(to) || charAt(s, to) || wallAt(s, to)) {
        say('呪いで逆へ進もうとしたが、進めない');
        return;
      }
      say('呪いで勇者は逆へ進む：' + label(hero.pos) + ' → ' + label(to));
      hero.path.push({ ...to });
      enter(s, to, say);
      return;
    }
    if (intent.type === 'wait') {
      hero.blocked += 1;
      const wall = DIRS.map((d) => add(hero.pos, d)).find((p) => inBoard(p) && charAt(s, p));
      if (hero.blocked < 2 || !wall) {
        say('勇者は道をふさがれて待っている');
        return;
      }
      const c = charAt(s, wall);
      c.pos = { ...hero.pos };
      say('勇者は ' + CHARS[c.id].name + ' と場所を入れ替えて押し通る：' + label(hero.pos) + ' → ' + label(wall));
      hero.path.push({ ...wall });
      enter(s, wall, say);
      return;
    }
    const verb = intent.type === 'back' ? '来た道を戻る' : '目標は' + intent.target.name + '（' + label(intent.target.pos) + '）';
    say('勇者：' + label(hero.pos) + ' → ' + label(intent.to) + '（' + verb + '）');
    if (intent.type === 'back') hero.path.pop();
    else hero.path.push({ ...intent.to });
    enter(s, intent.to, say);
  }

  // 勇者がマスに入る。罠が先、アイテムが後。
  function enter(s, p, say) {
    const hero = s.hero;
    const k = key(p);
    hero.pos = { ...p };
    hero.blocked = 0;
    if (!hero.visited.includes(k)) hero.visited.push(k);

    const t = s.traps[k];
    if (t) {
      removeTrap(s, k);
      if (t === 'dummy') say('床の模様はダミーだった');
      else say('罠発動！ ' + TRAPS[t].name + (TRAPS[t].damage ? '（-' + TRAPS[t].damage + '）' : ''));
      if (t === 'talk') hero.talk = true;
      if (t === 'curse') hero.cursed = true;
      if (TRAPS[t].damage) damage(s, TRAPS[t].damage, say);
    }
    const item = s.items[k];
    if (item && !s.winner) {
      delete s.items[k];
      delete s.expires[k];
      s.lures = s.lures.filter((x) => x !== k);
      const hp = ITEMS[item].hp;
      say(ITEMS[item].name + 'を開けた（' + (hp > 0 ? '+' : '') + hp + '）');
      if (hp > 0) s.hp = Math.min(100, s.hp + hp);
      else damage(s, -hp, say);
    }
    if (!s.winner && same(p, DOOR)) {
      s.winner = 'npc';
      say('勇者がボス部屋の扉に着いた。NPC側の勝ち！');
    }
  }

  const api = {
    SIZE, COLS, ENTRANCE, DOOR, TRAP_POINTS, DRAW_TURN, TRAPS, ITEMS, CHARS, SIDE_NAME,
    key, parseKey, label, same, dist, inBoard, neighbors, noEntry,
    WARP_RANGE, RECHARGE_EVERY, WALL_MAX, wallAt, canReachDoor,
    newGame, charById, charAt, trapCost, canSetTrap, toggleSetupTrap, randomTraps, canSetChar,
    start, sense, emptyPlan, opActor, canSupport, stepOptions, targetCells, canDo, preview, validateOps, resolve, heroIntent, forecast
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rules = api;
})(this);
