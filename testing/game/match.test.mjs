// 本体の対戦管理の試験。実行：node testing/game/match.test.mjs
import assert from 'node:assert';
import * as R from '../../game/js/core/rules.js';
import { createMatch, submitSetup, submitPlan, getView, exportRecord, summarizeMatch } from '../../game/js/core/match.js';
import { tally } from '../../game/js/core/stats.js';
import { createCpu } from '../../game/js/core/cpu.js';

// 10×10 の時代の名前で書かれた試験を、8×8 に読み替える（中央の列は E→D、上の段は 2 段つめる）
const at = (name) => {
  const row = Number(name.slice(1));
  return { x: Math.max(0, R.COLS.indexOf(name[0]) - 1), y: (row >= 6 ? row - 2 : row) - 1 };
};
const NPC_POS = { mina: at('C3'), rico: at('D3'), lulu: at('G3') };
const DEMON_POS = { dogma: at('C8'), mimic: at('F8'), velg: at('G8') };
const TRAPS = [{ pos: at('E4'), type: 'hole' }, { pos: at('B6'), type: 'hole' }];

// 開始前に伏せられる数だけ準備で伏せ、残りは開始前に伏せたことにして盤に置く（開始前の罠が 0 の版でも、同じ盤で試す）
const SETUP_TRAPS = TRAPS.slice(0, R.TRAP_POINTS);
function started() {
  const m = createMatch();
  assert.ok(submitSetup(m, 'demon', { positions: DEMON_POS, traps: SETUP_TRAPS }).ok);
  assert.ok(submitSetup(m, 'npc', { positions: NPC_POS }).started);
  for (const { pos, type } of TRAPS.slice(SETUP_TRAPS.length)) {
    m.state.traps[R.key(pos)] = type;
    m.trapHistory.push({ k: R.key(pos), type, turn: 0 });
  }
  return m;
}

let count = 0;
const L = (name) => R.label(at(name));
const failed = [];
function test(name, fn) {
  try {
    fn();
    count++;
    console.log('OK  ' + name);
  } catch (e) {
    failed.push(name);
    console.log('NG  ' + name + '\n      ' + String(e.message).split('\n').slice(0, 3).join(' ').slice(0, 160));
  }
}

test('2人の準備がそろうと始まる。準備中は相手の置き方が見えない', () => {
  const m = createMatch();
  assert.ok(submitSetup(m, 'demon', { positions: DEMON_POS, traps: SETUP_TRAPS }).ok);
  const npc = getView(m, 'npc');
  assert.deepStrictEqual(npc.traps, {});
  assert.ok(npc.chars.every((c) => R.CHARS[c.id].side === 'npc'));
  assert.deepStrictEqual(npc.submitted, { npc: false, demon: true });
  assert.ok(submitSetup(m, 'npc', { positions: NPC_POS }).started);
});

test('不正な準備は受け付けない（置けない位置、罠の予算超過、NPCの罠、二重送信）', () => {
  const m = createMatch();
  assert.ok(!submitSetup(m, 'npc', { positions: { ...NPC_POS, mina: at('C8') } }).ok);
  assert.ok(!submitSetup(m, 'npc', { positions: { ...NPC_POS, mina: at('D3') } }).ok);
  assert.ok(!submitSetup(m, 'npc', { positions: NPC_POS, traps: TRAPS }).ok);
  const four = ['A5', 'B5', 'C5', 'D5'].map((n) => ({ pos: at(n), type: 'hole' }));
  assert.ok(!submitSetup(m, 'demon', { positions: DEMON_POS, traps: four }).ok);
  assert.ok(!submitSetup(m, 'demon', { positions: DEMON_POS, traps: [{ pos: at('E2'), type: 'hole' }] }).ok);
  assert.ok(!submitSetup(m, 'demon', { positions: DEMON_POS, traps: [{ pos: at('E6'), type: 'curse' }] }).ok);
  assert.ok(submitSetup(m, 'npc', { positions: NPC_POS }).ok);
  assert.ok(!submitSetup(m, 'npc', { positions: NPC_POS }).ok);
});

test('NPC側の画面には、伏せた罠の場所が一切含まれない。「！」は数だけ', () => {
  const m = started();
  const view = getView(m, 'npc');
  assert.deepStrictEqual(view.traps, {});
  const text = JSON.stringify(view);
  assert.ok(!text.includes('"' + R.key(at('E4')) + '"'));
  assert.ok(!text.includes('hole'));
  assert.deepStrictEqual(Object.keys(view.sense).sort(), ['lulu', 'mina', 'rico']);
  assert.strictEqual(view.sense.rico, 1);
});

test('魔王軍の画面には罠が見え、足止め縄と「！」は含まれない', () => {
  const m = started();
  m.state.snares.push(R.key(at('H6')));
  const view = getView(m, 'demon');
  assert.strictEqual(Object.keys(view.traps).length, 2);
  assert.deepStrictEqual(view.snares, []);
  assert.deepStrictEqual(view.sense, {});
});

test('片方の作戦の中身は、相手の画面に出ない', () => {
  const m = started();
  assert.ok(submitPlan(m, 'npc', [{ type: 'ability', action: { actor: 'mina', kind: 'snare', cell: at('B3') } }]).ok);
  const view = getView(m, 'demon');
  assert.deepStrictEqual(view.submitted, { npc: true, demon: false });
  assert.ok(!('plans' in view));
  assert.ok(!JSON.stringify(view).includes('snare"'));
});

test('指定できない行動が混じった作戦は、受け付けない', () => {
  const m = started();
  assert.ok(!submitPlan(m, 'npc', [{ type: 'move', id: 'dogma', path: [at('C7')] }]).ok);
  assert.ok(!submitPlan(m, 'npc', [{ type: 'move', id: 'mina', path: [at('H8')] }]).ok);
  assert.ok(!submitPlan(m, 'npc', [{ type: 'ability', action: { actor: 'nobody', kind: 'snare' } }]).ok);
  assert.ok(!submitPlan(m, 'npc', [null]).ok);
  assert.ok(!submitPlan(m, 'npc', 'x').ok);
  assert.ok(submitPlan(m, 'npc', []).ok);
});

test('作戦がそろうと解決し、演出用の盤にも伏せた情報は入らない', () => {
  const m = started();
  submitPlan(m, 'npc', [{ type: 'move', id: 'mina', path: [at('B3')] }]);
  const result = submitPlan(m, 'demon', [{ type: 'ability', action: { actor: 'dogma', kind: 'support', cell: at('B8') } }]);
  assert.ok(result.resolved);
  assert.ok(m.frames.length >= 3);
  // 移動は、文ではなく光らせるマス（元と先）で場所を伝える
  const moved = m.frames.find((f) => f.text === 'ミナ が移動した');
  assert.deepStrictEqual(moved.cells, [at('C3'), at('B3')]);
  assert.deepStrictEqual(moved.walks, [{ id: 'mina', path: [at('C3'), at('B3')] }]);
  for (const f of m.frames) {
    assert.deepStrictEqual(f.view.traps, {});
    assert.deepStrictEqual(f.view.snares, []);
    assert.ok(!f.cells.some((c) => R.same(c, at('B8'))), '伏せた罠のマスが光る');
  }
  assert.strictEqual(m.state.turn, 2);
  assert.ok(!('trapHistory' in getView(m, 'npc')));
});

test('決着すると、途中で伏せたものも含めて答え合わせができる', () => {
  const m = started();
  submitPlan(m, 'npc', []);
  submitPlan(m, 'demon', [{ type: 'ability', action: { actor: 'dogma', kind: 'support', cell: at('B8') } }]);
  m.state.hp = 10;
  m.state.traps[R.key(at('E3'))] = 'hole';
  submitPlan(m, 'npc', []);
  submitPlan(m, 'demon', []);
  assert.strictEqual(m.state.winner, 'demon');
  const view = getView(m, 'npc');
  assert.ok(view.trapHistory.some((t) => t.k === R.key(at('B8')) && t.turn === 1));
  assert.ok(view.trapHistory.some((t) => t.k === R.key(at('E4'))));
  assert.ok(!submitPlan(m, 'npc', []).ok);
});

test('勇者向けの罠はNPCのキャラに効かない。止まらず、休まず、罠は残る。リコが通ると見える', () => {
  const m = started();
  for (const [name, type] of [['B3', 'hole'], ['B4', 'curse'], ['D4', 'hole']]) m.state.traps[R.key(at(name))] = type;
  R.charById(m.state, 'lulu').pos = at('H5');
  submitPlan(m, 'npc', [{ type: 'move', id: 'mina', path: [at('B3')] }, { type: 'move', id: 'rico', path: [at('D4'), at('D5')] }]);
  submitPlan(m, 'demon', [], () => 0);
  assert.strictEqual(R.label(R.charById(m.state, 'rico').pos), L('D5'));
  assert.ok(!R.charById(m.state, 'mina').rest);
  assert.ok(!R.charById(m.state, 'rico').rest);
  assert.strictEqual(m.state.traps[R.key(at('B3'))], 'hole');
  assert.strictEqual(m.state.traps[R.key(at('D4'))], 'hole');
  assert.deepStrictEqual(m.state.revealed, [R.key(at('D4'))]);
  assert.ok(!m.frames.some((f) => f.text.includes('踏んだ')));
});

test('ヴェルグの号令は、2マス以内の味方の能力の回数を1戻す', () => {
  const m = started();
  const dogma = R.charById(m.state, 'dogma');
  dogma.uses = 0;
  R.charById(m.state, 'velg').pos = { x: dogma.pos.x + 2, y: dogma.pos.y };
  assert.ok(R.targetCells(m.state, 'velg', 'interfere').some((p) => R.same(p, dogma.pos)));
  submitPlan(m, 'npc', []);
  assert.ok(submitPlan(m, 'demon', [{ type: 'ability', action: { actor: 'velg', kind: 'interfere', target: 'dogma' } }], () => 0).ok);
  assert.strictEqual(dogma.uses, 1);
});

test('弁当や光は、勇者がいなければ通ったマスにも置ける。勇者は最短で取りに行く。罠も置ける', () => {
  for (const [actor, hp] of [['mina', 30], ['lulu', 0]]) {
    const m = started();
    m.state.traps = {};
    for (let i = 0; i < 2; i++) {
      submitPlan(m, 'npc', []);
      submitPlan(m, 'demon', [], () => 0);
    }
    assert.strictEqual(R.label(m.state.hero.pos), L('E3'));
    m.state.hp = 40;
    R.charById(m.state, actor).pos = at('D2');
    const cells = R.targetCells(m.state, actor, 'support').map(R.label);
    assert.ok(cells.includes(L('E2')));
    assert.ok(!R.targetCells(m.state, actor, 'support', at('D3')).map(R.label).includes(L('E3')), '勇者がいるマス');
    assert.ok(submitPlan(m, 'npc', [{ type: 'ability', action: { actor, kind: 'support', cell: at('E2') } }]).ok);
    submitPlan(m, 'demon', [], () => 0);
    assert.strictEqual(R.label(m.state.hero.pos), L('E2'));
    assert.strictEqual(m.state.hp, 40 + hp);
  }
  const t = started();
  R.charById(t.state, 'dogma').pos = at('B7');
  t.state.hero.visited.push(R.key(at('B8')));
  assert.ok(R.targetCells(t.state, 'dogma', 'support').map(R.label).includes(L('B8')), '罠も置ける');
});

test('能力を使った出来事には、使ったキャラが付く。移動には付かない', () => {
  const m = started();
  R.charById(m.state, 'mina').pos = at('B3');
  submitPlan(m, 'npc', [{ type: 'ability', action: { actor: 'mina', kind: 'support', cell: at('B4') } }, { type: 'move', id: 'mina', path: [at('C3')] }]);
  submitPlan(m, 'demon', [], () => 0);
  assert.deepStrictEqual(m.frames.filter((f) => f.cutin).map((f) => f.cutin), ['mina']);
  assert.ok(m.frames.find((f) => f.cutin).text.includes('回復弁当を置いた'));
});

test('画面に出る出来事の文に、マスの記号は入らない', () => {
  let seed = 11;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  for (let n = 0; n < 150; n++) {
    const m = started();
    R.randomTraps(m.state, random);
    while (m.state.phase === 'play') {
      for (const role of ['npc', 'demon']) {
        const view = getView(m, role);
        const team = view.chars.filter((c) => R.CHARS[c.id].side === role);
        const ops = [];
        const actor = pick(team);
        const kind = pick(['support', 'snare', 'wall', 'warp']);
        const cells = R.targetCells(view, actor.id, kind);
        if (cells.length) ops.push({ type: 'ability', action: { actor: actor.id, kind, cell: pick(cells), target: pick(team).id } });
        for (const c of team) {
          const board = R.preview(view, role, ops);
          const path = [];
          let options;
          while (random() < 0.6 && (options = R.stepOptions(board, c.id, path)).length) path.push(pick(options));
          if (path.length) ops.push({ type: 'move', id: c.id, path });
        }
        submitPlan(m, role, R.validateOps(view, role, ops).ops, random);
      }
    }
    for (const e of m.state.log) assert.ok(!/[A-J](10|[1-9])(?![0-9])/.test(e.text), e.text);
    for (const c of m.state.chars) assert.ok(!/[A-J](10|[1-9])/.test(c.restReason), c.restReason);
  }
});

test('でたらめな作戦で300試合しても、必ず決着し、隠し情報が漏れない', () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  for (let n = 0; n < 300; n++) {
    const m = started();
    while (m.state.phase === 'play') {
      for (const role of ['npc', 'demon']) {
        // 画面と同じく、その陣営の見える情報だけから作戦を作る
        const view = getView(m, role);
        const ops = [];
        const team = view.chars.filter((c) => R.CHARS[c.id].side === role);
        for (const c of team) {
          const board = R.preview(view, role, ops);
          const path = [];
          let options;
          while (random() < 0.6 && (options = R.stepOptions(board, c.id, path)).length) path.push(pick(options));
          if (path.length) ops.push({ type: 'move', id: c.id, path });
        }
        const actor = pick(team);
        const kind = pick(['support', 'snare', 'wall']);
        const cells = R.targetCells(R.preview(view, role, ops), actor.id, kind);
        if (cells.length) ops.push({ type: 'ability', action: { actor: actor.id, kind, cell: pick(cells) } });
        const own = R.validateOps(view, role, ops).ops;
        const result = submitPlan(m, role, own, random);
        assert.ok(result.ok, '画面で指定できた作戦が、受け付けられない：' + result.error + ' ' + JSON.stringify(own));
      }
      assert.ok(m.state.turn <= R.DRAW_TURN);
      if (m.state.phase === 'play') {
        assert.ok(m.frames.every((f) => !f.view.snares.length && Object.keys(f.view.traps).every((k) => f.view.revealed.includes(k))));
      }
    }
  }
});

test('2マス歩くと、通ったマスが順に渡る。勇者の移動も歩きになり、その時点の盤は移動後', () => {
  const m = started();
  m.state.traps = {};
  submitPlan(m, 'npc', [{ type: 'move', id: 'rico', path: [at('D4'), at('C4')] }]);
  submitPlan(m, 'demon', [], () => 0);
  assert.deepStrictEqual(m.frames.find((f) => f.walks?.[0].id === 'rico').walks[0].path, [at('D3'), at('D4'), at('C4')]);
  for (const f of m.frames.slice(0, -1)) {
    for (const { id, path } of f.walks || []) {
      const piece = id === 'hero' ? f.view.hero : f.view.chars.find((c) => c.id === id);
      assert.deepStrictEqual(piece.pos, path.at(-1));
      for (let i = 1; i < path.length; i++) assert.strictEqual(R.dist(path[i - 1], path[i]), 1);
    }
  }
  assert.ok(m.frames.some((f) => f.walks?.[0].id === 'hero'));
});

// キャラを端に寄せて、勇者だけを歩かせる。通ったマスを順に返す
function heroRoute(setup) {
  const s = R.newGame();
  s.chars.forEach((c, i) => { c.pos = { x: i < 3 ? 0 : 9, y: 2 + i }; });
  s.phase = 'play';
  setup(s);
  const route = [];
  while (!s.winner) {
    R.resolve(s, {}, () => 0);
    route.push(R.label(s.hero.pos));
  }
  return route;
}
const buildWalls = (s, names) => names.forEach((n) => s.walls.push({ k: R.key(at(n)), owner: 'demon' }));

test('勇者は袋小路に入らず、壁をよけた最短の道を進む', () => {
  const route = heroRoute((s) => buildWalls(s, ['D4', 'D5', 'D6', 'E6', 'F6', 'F5', 'F4']));
  // 8×8：まっすぐなら 7 歩、壁の迂回で 4 歩増える（10×10 では 9 + 4 = 13）
  assert.strictEqual(route.length, 11, route.join(' '));
  assert.ok(!route.includes(L('E4')), route.join(' '));
});

test('目標は歩く道のりで選ぶ。壁の向こうの宝箱は、直線で近くても、遠いうちは目指さない', () => {
  const s = R.newGame();
  s.phase = 'play';
  buildWalls(s, ['C4', 'D4', 'E4', 'F4', 'G4']);
  s.items[R.key(at('E5'))] = 'chest';
  s.hero.pos = at('E3');
  assert.strictEqual(R.heroIntent(s).target.name, '扉');
  s.hero.pos = at('H5');
  assert.strictEqual(R.heroIntent(s).target.name, '宝箱');
});

test('経路は動く直前の盤で決める。同じターンに作られた壁もよける', () => {
  const m = started();
  m.state.traps = {};
  m.state.hero.pos = at('E3');
  m.state.hero.path = [at('E1'), at('E2'), at('E3')];
  m.state.hero.visited = m.state.hero.path.map(R.key);
  R.charById(m.state, 'dogma').pos = at('D4');
  assert.strictEqual(R.label(R.heroIntent(m.state).to), L('E4'));
  assert.ok(submitPlan(m, 'npc', []).ok);
  assert.ok(submitPlan(m, 'demon', [{ type: 'ability', action: { actor: 'dogma', kind: 'wall', cell: at('E4') } }]).ok);
  assert.strictEqual(R.label(m.state.hero.pos), L('F3'));
});

test('キャラが1体ふさぐだけなら横へよける。大回りでも待たず、場所も入れ替えない', () => {
  const near = R.newGame();
  near.phase = 'play';
  R.charById(near, 'mina').pos = at('E2');
  assert.strictEqual(R.heroIntent(near).type, 'step');
  const far = R.newGame();
  far.phase = 'play';
  far.chars.forEach((c, i) => { c.pos = { x: i < 3 ? 0 : 9, y: 2 + i }; });
  buildWalls(far, ['B3', 'C3', 'D3', 'F3', 'G3', 'H3', 'I3', 'D2', 'F2']);
  R.charById(far, 'mina').pos = at('E3');
  for (let i = 0; i < 6; i++) {
    const before = R.label(far.hero.pos);
    R.resolve(far, {}, () => 0);
    assert.notStrictEqual(R.label(far.hero.pos), before, '待たずに必ず動く');
    assert.notStrictEqual(R.label(far.hero.pos), L('E3'), 'キャラのマスには入らない');
    assert.strictEqual(R.label(R.charById(far, 'mina').pos), L('E3'), '場所を入れ替えない');
  }
});

test('結果の再生は、夜の行動 → 夜明け → 昼の勇者 → 日暮れの順になる。決着したターンは日暮れがない', () => {
  const m = started();
  m.state.traps = {};
  submitPlan(m, 'npc', [{ type: 'move', id: 'mina', path: [at('B3')] }]);
  submitPlan(m, 'demon', [], () => 0);
  const times = m.frames.map((f) => f.time).join(',');
  assert.match(times, /^night(,night)*,dawn(,day)+,dusk$/, times);
  const dawn = m.frames.findIndex((f) => f.time === 'dawn');
  assert.deepStrictEqual(m.frames[dawn].view, m.frames[dawn - 1].view, '夜明けの場面では盤が変わらない');
  assert.ok(m.frames.slice(0, dawn).every((f) => f.walks?.[0].id !== 'hero'), '夜に勇者が動いた');
  m.state.hero.pos = at('E9');
  m.state.hero.path = [at('E9')];
  submitPlan(m, 'npc', []);
  submitPlan(m, 'demon', [], () => 0);
  assert.strictEqual(m.state.winner, 'npc');
  assert.strictEqual(m.frames.at(-1).time, 'day');
});

const seeded = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

test('CPUの準備は、どちらの陣営でもそのまま受け付けられる', () => {
  const random = seeded(3);
  for (let n = 0; n < 100; n++) {
    const m = createMatch();
    for (const role of ['demon', 'npc']) {
      const setup = createCpu(role, random).setup();
      const result = submitSetup(m, role, setup);
      assert.ok(result.ok, result.error);
      if (role === 'demon') assert.strictEqual(R.trapCost({ traps: m.setups.demon?.traps ?? m.state.traps }), R.TRAP_POINTS);
    }
    assert.strictEqual(m.state.phase, 'play');
  }
});

test('CPU同士で対戦すると、作戦はすべて受け付けられて決着する', () => {
  const random = seeded(5);
  for (let n = 0; n < 2; n++) {
    const m = createMatch();
    const cpus = { npc: createCpu('npc', random), demon: createCpu('demon', random) };
    for (const role of ['demon', 'npc']) assert.ok(submitSetup(m, role, cpus[role].setup()).ok);
    while (m.state.phase === 'play') {
      for (const role of ['npc', 'demon']) {
        const view = getView(m, role);
        const before = JSON.stringify(view);
        const ops = cpus[role].plan(view);
        assert.strictEqual(JSON.stringify(view), before, 'CPUが受け取った盤を書き換えた');
        const result = submitPlan(m, role, ops, random);
        assert.ok(result.ok, result.error + ' ' + JSON.stringify(ops));
      }
    }
    assert.ok(m.state.winner);
    const text = exportRecord(m);
    const rec = JSON.parse(text);
    assert.strictEqual(rec.turns.length, m.record.length);
    assert.strictEqual(rec.winner, m.state.winner);
    assert.ok(!text.includes('"x"'), '座標は "x,y" の文字列にする');
    assert.ok(text.length < 45000, '記録は短くする: ' + text.length);
  }
});

test('勇者が通ったマスにも壁を置ける', () => {
  const m = started();
  const s = m.state;
  s.hero.visited.push('3,3');
  assert.ok(R.CHARS.mina.wall);
  const mina = R.charById(s, 'mina');
  mina.pos = { x: 3, y: 2 };
  assert.ok(R.targetCells(s, 'mina', 'wall').some((p) => p.x === 3 && p.y === 3));
});

test('解析用の記録を出せる。決着前は伏せた罠を含まない', () => {
  const m = started();
  assert.ok(submitPlan(m, 'npc', []).ok);
  assert.ok(submitPlan(m, 'demon', []).resolved);
  const rec = JSON.parse(exportRecord(m));
  assert.strictEqual(rec.turns.length, 1);
  assert.ok(rec.turns[0].log.length > 0);
  assert.ok(!exportRecord(m).includes('hole'));
});

test('勇者は足止め縄を認識しない。罠があっても経路は変わらず、素通りする', () => {
  const base = R.newGame();
  const baseRoute = R.forecast(base, 8).route;
  assert.ok(baseRoute.length > 0);
  for (const cell of baseRoute) {
    const s = R.newGame();
    s.snares.push(R.key(cell));
    assert.deepStrictEqual(R.forecast(s, 8).route, baseRoute);
  }
  const walk = (withSnare) => {
    const m = createMatch();
    submitSetup(m, 'demon', { positions: DEMON_POS, traps: [] });
    submitSetup(m, 'npc', { positions: { ...NPC_POS, mina: at('D3'), rico: at('C3') } });
    const heroAt = [];
    for (let i = 0; i < 4; i++) {
      const ops = withSnare && i === 0 ? [{ type: 'ability', action: { actor: 'mina', kind: 'snare', cell: at('E3') } }] : [];
      assert.ok(submitPlan(m, 'npc', ops).ok);
      submitPlan(m, 'demon', []);
      heroAt.push(R.key(m.state.hero.pos));
    }
    return heroAt;
  };
  assert.deepStrictEqual(walk(true), walk(false));
});

test('足止め縄の答え合わせ：仕掛けた縄とかかった縄を、決着後だけ渡す', () => {
  const m = started();
  assert.ok(submitPlan(m, 'npc', [{ type: 'ability', action: { actor: 'mina', kind: 'snare', cell: at('C4') } }]).ok);
  submitPlan(m, 'demon', []);
  assert.strictEqual(getView(m, 'public').snareHistory, undefined);
  assert.deepStrictEqual(m.snareHistory.map((x) => [x.k, x.hit]), [[R.key(at('C4')), false]]);
  m.state.phase = 'end';
  assert.strictEqual(getView(m, 'npc').snareHistory.length, 1);
});

// CPU 同士で決着まで遊ぶ
function playOut() {
  const m = createMatch();
  const cpus = { npc: createCpu('npc'), demon: createCpu('demon') };
  for (const r of ['demon', 'npc']) assert.ok(submitSetup(m, r, cpus[r].setup()).ok);
  while (m.state.phase === 'play') {
    for (const r of ['npc', 'demon']) {
      if (!submitPlan(m, r, cpus[r].plan(getView(m, r))).ok) submitPlan(m, r, []);
    }
  }
  return m;
}

test('試合の要約：決着までは作らない。決着後は顔ぶれ・勝敗・ターン・能力の回数だけを持つ', () => {
  const m = started();
  assert.strictEqual(summarizeMatch(m, 'duo'), null);
  const done = playOut();
  const s = summarizeMatch(done, 'solo-npc');
  assert.deepStrictEqual(s.npc, ['mina', 'rico', 'lulu']);
  assert.deepStrictEqual(s.demon, ['dogma', 'mimic', 'velg']);
  assert.ok(['npc', 'demon', 'draw'].includes(s.winner));
  assert.strictEqual(s.mode, 'solo-npc');
  assert.ok(s.turns >= 1 && s.turns <= R.DRAW_TURN);
  assert.strictEqual(s.format, 2);
  // 能力はキャラごと・種類ごとの回数。種類はそのキャラが持っている能力か足止め縄
  const kinds = { support: 'support', interfere: 'interfere', wall: 'wall', warp: 'warp' };
  let used = 0;
  for (const [id, counts] of Object.entries(s.abilities)) {
    for (const [kind, n] of Object.entries(counts)) {
      assert.ok(kind === 'snare' ? R.CHARS[id].side === 'npc' : Boolean(kinds[kind] && R.CHARS[id][kind]), id + ' ' + kind);
      used += n;
    }
  }
  assert.ok(used > 0 && used <= s.turns * 2);
  // 伏せた罠の場所は入れない
  assert.ok(!/"\d+,\d+"/.test(JSON.stringify(s)));
  assert.deepStrictEqual(Object.keys(s).sort(), ['abilities', 'demon', 'format', 'hp', 'mode', 'npc', 'revive', 'turns', 'winner']);
});

test('キャラごとの集計：陣営の勝ち負けを、出たキャラ全員に数える', () => {
  const base = { format: 1, npc: ['mina', 'rico', 'lulu'], demon: ['dogma', 'mimic', 'velg'], turns: 20, hp: 0, revive: false, abilities: { mina: 2, dogma: 1 } };
  const list = [{ ...base, mode: 'duo', winner: 'npc' }, { ...base, mode: 'duo', winner: 'demon' }, { ...base, mode: 'solo-npc', winner: 'draw' }];
  const all = tally(list);
  assert.deepStrictEqual([all.chars.mina.games, all.chars.mina.win, all.chars.mina.lose, all.chars.mina.draw], [3, 1, 1, 1]);
  assert.strictEqual(all.chars.mina.abilities, 6);
  assert.strictEqual(all.chars.dogma.side, 'demon');
  assert.strictEqual(all.sides.demon.win, 1);
  const duo = tally(list, (x) => x.mode === 'duo');
  assert.strictEqual(duo.chars.velg.winRate, 0.5);
  assert.strictEqual(tally([]).sides.npc.winRate, null);
});

test('キャラごとの集計：能力の種類ごとの回数も数える（種類のない古い要約は合計だけ）', () => {
  const base = { npc: ['mina', 'rico', 'lulu'], demon: ['dogma', 'mimic', 'velg'], turns: 20, hp: 0, revive: false, mode: 'duo', winner: 'npc' };
  const list = [
    { ...base, format: 2, abilities: { mina: { support: 2, wall: 1 }, velg: { warp: 1 } } },
    { ...base, format: 2, abilities: { mina: { support: 1, snare: 3 } } },
    { ...base, format: 1, abilities: { mina: 5 } }
  ];
  const all = tally(list);
  assert.strictEqual(all.chars.mina.abilities, 12);
  assert.deepStrictEqual(all.chars.mina.skills, { support: 3, wall: 1, snare: 3 });
  assert.strictEqual(all.chars.mina.skillGames, 2);
  assert.deepStrictEqual(all.chars.velg.skills, { warp: 1 });
});

test('顔ぶれ：選んだ3人だけが盤に出る。正しくない顔ぶれは今の版の3人に戻す', () => {
  assert.ok(R.validPicks('npc', ['lulu', 'mina', 'rico']));
  assert.ok(!R.validPicks('npc', ['mina', 'mina', 'rico']), '同じキャラを2回');
  assert.ok(!R.validPicks('npc', ['mina', 'rico']), '人数が足りない');
  assert.ok(!R.validPicks('npc', ['mina', 'rico', 'dogma']), '相手の陣営のキャラ');
  const m = createMatch({ npc: ['lulu', 'mina', 'rico'], demon: ['velg', 'dogma', 'mimic'] });
  assert.deepStrictEqual(m.lineup, { npc: ['lulu', 'mina', 'rico'], demon: ['velg', 'dogma', 'mimic'] });
  assert.strictEqual(m.state.chars.length, 6);
  assert.ok(submitSetup(m, 'demon', { positions: DEMON_POS, traps: SETUP_TRAPS }).ok);
  assert.ok(submitSetup(m, 'npc', { positions: NPC_POS }).started);
  const fallback = createMatch({ npc: ['mina'], demon: ['dogma', 'mimic', 'velg'] });
  assert.deepStrictEqual(fallback.lineup.npc, R.DEFAULT_LINEUP.npc);
});

if (failed.length) {
  console.log(count + ' 件成功、' + failed.length + ' 件失敗');
  process.exit(1);
}
console.log(count + ' 件すべて成功');
