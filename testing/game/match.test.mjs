// 本体の対戦管理の試験。実行：node testing/game/match.test.mjs
import assert from 'node:assert';
import * as R from '../../game/js/core/rules.js';
import { createMatch, submitSetup, submitPlan, getView } from '../../game/js/core/match.js';

const at = (name) => ({ x: R.COLS.indexOf(name[0]), y: Number(name.slice(1)) - 1 });
const NPC_POS = { mina: at('C3'), rico: at('D3'), lulu: at('G3') };
const DEMON_POS = { dogma: at('C8'), mimic: at('F8'), velg: at('G8') };
const TRAPS = [{ pos: at('E4'), type: 'hole' }, { pos: at('B6'), type: 'dummy' }];

function started() {
  const m = createMatch();
  assert.ok(submitSetup(m, 'demon', { positions: DEMON_POS, traps: TRAPS }).ok);
  assert.ok(submitSetup(m, 'npc', { positions: NPC_POS }).started);
  return m;
}

let count = 0;
function test(name, fn) {
  fn();
  count++;
  console.log('OK  ' + name);
}

test('2人の準備がそろうと始まる。準備中は相手の置き方が見えない', () => {
  const m = createMatch();
  assert.ok(submitSetup(m, 'demon', { positions: DEMON_POS, traps: TRAPS }).ok);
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

test('魔王軍の画面には罠が見え、キャラ罠と「！」は含まれない', () => {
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
  m.state.reviveUsed = true;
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
  for (const [name, type] of [['B3', 'hole'], ['B4', 'curse'], ['D4', 'encounter']]) m.state.traps[R.key(at(name))] = type;
  R.charById(m.state, 'lulu').pos = at('H5');
  submitPlan(m, 'npc', [{ type: 'move', id: 'mina', path: [at('B3')] }, { type: 'move', id: 'rico', path: [at('D4'), at('D5')] }]);
  submitPlan(m, 'demon', [], () => 0);
  assert.strictEqual(R.label(R.charById(m.state, 'rico').pos), 'D5');
  assert.ok(!R.charById(m.state, 'mina').rest);
  assert.ok(!R.charById(m.state, 'rico').rest);
  assert.strictEqual(m.state.traps[R.key(at('B3'))], 'hole');
  assert.strictEqual(m.state.traps[R.key(at('D4'))], 'encounter');
  assert.deepStrictEqual(m.state.revealed, [R.key(at('D4'))]);
  assert.ok(!m.frames.some((f) => f.text.includes('踏んだ')));
});

test('ヴェルグに干渉はない', () => {
  const m = started();
  R.charById(m.state, 'mina').pos = at('G7');
  assert.deepStrictEqual(R.targetCells(m.state, 'velg', 'interfere'), []);
  assert.ok(!submitPlan(m, 'demon', [{ type: 'ability', action: { actor: 'velg', kind: 'interfere', target: 'mina' } }]).ok);
});

test('弁当や光は、勇者がいなければ通ったマスにも置ける。勇者は引き返して取る。罠は置けない', () => {
  for (const [actor, hp] of [['mina', 30], ['lulu', 20]]) {
    const m = started();
    m.state.traps = {};
    for (let i = 0; i < 2; i++) {
      submitPlan(m, 'npc', []);
      submitPlan(m, 'demon', [], () => 0);
    }
    assert.strictEqual(R.label(m.state.hero.pos), 'E3');
    m.state.hp = 40;
    R.charById(m.state, actor).pos = at('D2');
    const cells = R.targetCells(m.state, actor, 'support').map(R.label);
    assert.ok(cells.includes('E2'));
    assert.ok(!R.targetCells(m.state, actor, 'support', at('D3')).map(R.label).includes('E3'), '勇者がいるマス');
    assert.ok(submitPlan(m, 'npc', [{ type: 'ability', action: { actor, kind: 'support', cell: at('E2') } }]).ok);
    submitPlan(m, 'demon', [], () => 0);
    assert.strictEqual(R.label(m.state.hero.pos), 'E2');
    assert.strictEqual(m.state.hp, 40 + hp);
  }
  const t = started();
  R.charById(t.state, 'dogma').pos = at('B7');
  t.state.hero.visited.push(R.key(at('B8')));
  assert.ok(!R.targetCells(t.state, 'dogma', 'support').map(R.label).includes('B8'), '罠は置けない');
});

test('能力を使った出来事には、使ったキャラが付く。移動には付かない', () => {
  const m = started();
  R.charById(m.state, 'mina').pos = at('B3');
  submitPlan(m, 'npc', [{ type: 'ability', action: { actor: 'mina', kind: 'support', cell: at('B4') } }, { type: 'move', id: 'mina', path: [at('A3')] }]);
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

console.log(count + ' 件すべて成功');
