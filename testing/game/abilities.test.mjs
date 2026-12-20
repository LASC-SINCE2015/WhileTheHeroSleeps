// 12 人の能力と、宝箱のアイテム・セーブの光の試験。実行：node testing/game/abilities.test.mjs
import assert from 'node:assert';
import * as R from '../../game/js/core/rules.js';
import { createMatch, submitSetup, submitPlan, getView } from '../../game/js/core/match.js';
import { createCpu } from '../../game/js/core/cpu.js';

let count = 0;
const failed = [];
function test(name, fn) {
  try {
    fn();
    count++;
    console.log('OK  ' + name);
  } catch (e) {
    failed.push(name);
    console.log('NG  ' + name + '\n      ' + String(e.stack).split('\n').slice(0, 3).join(' ').slice(0, 220));
  }
}
const seeded = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const c = (name) => ({ x: R.COLS.indexOf(name[0]), y: Number(name.slice(1)) - 1 });
const zero = () => 0;

// 顔ぶれと位置を決めて、罠なしで始めた盤
function board(npc, demon, place = {}) {
  const s = R.newGame({ npc, demon });
  for (const [id, name] of Object.entries(place)) R.charById(s, id).pos = c(name);
  // 指定しなかったキャラは盤の隅へ
  let i = 0;
  for (const ch of s.chars) if (!place[ch.id]) ch.pos = { x: i++ % 2 ? 7 : 0, y: 2 + i };
  R.start(s);
  return s;
}
const ability = (actor, kind, more) => ({ type: 'ability', action: { actor, kind, ...more } });
const play = (s, npc = [], demon = [], random = zero) => R.resolve(s, { npc: { ops: npc }, demon: { ops: demon } }, random);
const texts = (events) => events.map((e) => e.text).join(' / ');

const NPC_ALL = ['mina', 'pru', 'rico', 'paka', 'lulu', 'yomi'];
const DEMON_ALL = ['dogma', 'ishi', 'mimic', 'gob', 'velg', 'nene'];

test('12人いて、属性ごとの共通スキル（力は壁、技は2マス移動、魔はワープ）を持つ', () => {
  assert.deepStrictEqual(Object.keys(R.CHARS).sort(), [...NPC_ALL, ...DEMON_ALL].sort());
  for (const [id, ch] of Object.entries(R.CHARS)) {
    assert.strictEqual(Boolean(ch.wall), ch.attr === '力', id);
    assert.strictEqual(ch.move, ch.attr === '技' ? 2 : 1, id);
    assert.strictEqual(Boolean(ch.warp), ch.attr === '魔', id);
  }
  assert.strictEqual(R.TRAPS.hole.name, '落とし穴');
  assert.ok(!R.TRAPS.encounter && !R.TRAPS.dummy);
});

test('ぷるぷるガード：隣の勇者がこのターンに踏んだ罠は消え、ダメージもない', () => {
  const s = board(['pru', 'rico', 'lulu'], ['dogma', 'mimic', 'velg'], { pru: 'C2' });
  s.hero.pos = c('D2');
  s.traps[R.key(c('D3'))] = 'hole';
  assert.deepStrictEqual(R.targetCells(s, 'pru', 'support'), [c('D2')]);
  const events = play(s, [ability('pru', 'support', { cell: c('D2') })]);
  assert.ok(R.same(s.hero.pos, c('D3')));
  assert.strictEqual(s.hp, 100, texts(events));
  assert.ok(!s.traps[R.key(c('D3'))]);
});

test('のしかかり：隣の敵と一緒に次のターン休む。どっしりしたイシには効かない', () => {
  const s = board(['pru', 'rico', 'lulu'], ['dogma', 'ishi', 'velg'], { pru: 'B4', dogma: 'B5', ishi: 'A4' });
  play(s, [ability('pru', 'interfere', { target: 'dogma' })]);
  assert.ok(R.charById(s, 'dogma').rest && R.charById(s, 'pru').rest);
  const t = board(['pru', 'rico', 'lulu'], ['dogma', 'ishi', 'velg'], { pru: 'B4', ishi: 'A4' });
  assert.ok(!R.targetCells(t, 'pru', 'interfere').some((p) => R.same(p, c('A4'))));
});

test('リコ：見つけた罠・偽の宝箱・敵の壁を消せる。見つけていない罠は消せない', () => {
  const s = board(['rico', 'mina', 'lulu'], ['dogma', 'mimic', 'velg'], { rico: 'B4' });
  s.traps[R.key(c('B5'))] = 'hole';
  s.traps[R.key(c('C4'))] = 'hole';
  s.revealed.push(R.key(c('B5')));
  s.items[R.key(c('A4'))] = 'fake';
  const cells = R.targetCells(s, 'rico', 'support').map(R.label).sort();
  assert.deepStrictEqual(cells, ['A4', 'B5']);
  play(s, [ability('rico', 'support', { cell: c('B5') })]);
  assert.ok(!s.traps[R.key(c('B5'))]);
  assert.strictEqual(R.charById(s, 'rico').uses, 2);
});

test('すり替え：隣の敵と位置を入れ替え、敵が足止め縄のマスに入るとかかる', () => {
  const s = board(['rico', 'mina', 'lulu'], ['dogma', 'mimic', 'velg'], { rico: 'B4', dogma: 'B5' });
  s.snares.push(R.key(c('B4')));
  play(s, [ability('rico', 'interfere', { target: 'dogma' })]);
  assert.ok(R.same(R.charById(s, 'rico').pos, c('B5')));
  assert.ok(R.same(R.charById(s, 'dogma').pos, c('B4')));
  assert.ok(R.charById(s, 'dogma').rest);
});

test('パカの宝箱：開けるとアイテムが出て、HPは変わらない（回復薬だけ+40）', () => {
  const seen = new Set();
  for (const r of [0, 0.3, 0.6, 0.9]) {
    const s = board(['paka', 'mina', 'lulu'], ['dogma', 'mimic', 'velg'], { paka: 'C3' });
    s.hero.pos = c('D2');
    s.hp = 50;
    play(s, [ability('paka', 'support', { cell: c('D3') })], [], () => r);
    assert.ok(R.same(s.hero.pos, c('D3')));
    if (s.hero.gear) {
      seen.add(s.hero.gear.type);
      assert.strictEqual(s.hp, 50);
      assert.strictEqual(s.hero.gear.turn, 2);
    } else {
      seen.add('potion');
      assert.strictEqual(s.hp, 90);
    }
  }
  assert.deepStrictEqual([...seen].sort(), ['armor', 'boots', 'potion', 'sword']);
});

test('宝箱のアイテム：ブーツは2マス、鎧はダメージなし、剣は隣の魔王軍を2体休ませる。次のターンだけ', () => {
  const s = board(['mina', 'rico', 'lulu'], ['dogma', 'mimic', 'velg'], {});
  s.hero.pos = c('D2');
  s.hero.gear = { type: 'boots', turn: s.turn };
  play(s);
  assert.ok(R.same(s.hero.pos, c('D4')));
  assert.strictEqual(s.hero.gear, null);

  const a = board(['mina', 'rico', 'lulu'], ['dogma', 'ishi', 'velg'], { ishi: 'C3' });
  a.hero.pos = c('D2');
  a.hero.gear = { type: 'armor', turn: a.turn };
  a.traps[R.key(c('D3'))] = 'hole';
  play(a);
  assert.strictEqual(a.hp, 100);

  const b = board(['mina', 'rico', 'lulu'], ['dogma', 'mimic', 'velg'], { dogma: 'C3', mimic: 'E3' });
  b.hero.pos = c('D2');
  b.hero.gear = { type: 'sword', turn: b.turn };
  play(b);
  assert.ok(R.charById(b, 'dogma').rest && R.charById(b, 'mimic').rest);
});

test('買収：隣の魔王軍は、このターンと次のターン、NPCを攻撃しない', () => {
  const s = board(['paka', 'mina', 'lulu'], ['dogma', 'mimic', 'velg'], { paka: 'B4', dogma: 'B5' });
  play(s, [ability('paka', 'interfere', { target: 'dogma' })]);
  assert.ok(!R.charById(s, 'paka').rest);
  play(s);
  assert.ok(!R.charById(s, 'paka').rest);
  play(s);
  assert.ok(R.charById(s, 'paka').rest);
});

test('セーブの光：回復はせず、踏んだ場所がセーブポイントになる。HP0でそこへ戻り、HP50で復活。踏み直せば何度でも', () => {
  const s = board(['lulu', 'mina', 'rico'], ['dogma', 'mimic', 'velg'], { lulu: 'C3' });
  s.hero.pos = c('D2');
  s.hp = 40;
  play(s, [ability('lulu', 'support', { cell: c('D3') })]);
  assert.strictEqual(s.hp, 40);
  assert.strictEqual(s.hero.save, R.key(c('D3')));
  s.traps[R.key(c('D4'))] = 'hole';
  const events = play(s);
  assert.ok(R.same(s.hero.pos, c('D3')), texts(events));
  assert.strictEqual(s.hp, 50);
  assert.strictEqual(s.hero.save, null);
  assert.strictEqual(s.revives, 1);
  // セーブしていなければ復活しない
  s.hp = 10;
  s.traps[R.key(c('D4'))] = 'hole';
  play(s);
  assert.strictEqual(s.winner, 'demon');
});

test('セーブの光は3ターンごとの回数の回復で戻らない', () => {
  const s = board(['lulu', 'mina', 'rico'], ['dogma', 'mimic', 'velg'], {});
  R.charById(s, 'lulu').uses = 0;
  R.charById(s, 'mina').uses = 0;
  for (let i = 0; i < 3; i++) play(s);
  assert.strictEqual(R.charById(s, 'lulu').uses, 0);
  assert.strictEqual(R.charById(s, 'mina').uses, 1);
});

test('予言：どこからでも勇者の隣のマスを選べ、勇者はそこへ進む。魔王軍の画面には出ない', () => {
  const s = board(['yomi', 'mina', 'rico'], ['dogma', 'mimic', 'velg'], { yomi: 'A5' });
  s.hero.pos = c('D3');
  assert.ok(R.targetCells(s, 'yomi', 'support').some((p) => R.same(p, c('C3'))));
  const m = createMatch({ npc: ['yomi', 'mina', 'rico'], demon: ['dogma', 'mimic', 'velg'] });
  m.state = s;
  s.hero.prophecy = { cell: c('C3'), turn: s.turn };
  assert.strictEqual(getView(m, 'demon').hero.prophecy, null);
  assert.ok(getView(m, 'npc').hero.prophecy);
  s.hero.prophecy = null;
  const events = play(s, [ability('yomi', 'support', { cell: c('C3') })]);
  assert.ok(R.same(s.hero.pos, c('C3')), texts(events));
  assert.ok(!events.some((e) => e.text.startsWith('ヨミ') && e.cells.length), '予言のマスが光る');
});

test('混乱：次のターン、決めた移動ではなくランダムに歩く', () => {
  const s = board(['yomi', 'mina', 'rico'], ['dogma', 'mimic', 'velg'], { yomi: 'B4', dogma: 'B5' });
  play(s, [ability('yomi', 'interfere', { target: 'dogma' })]);
  const dogma = R.charById(s, 'dogma');
  assert.ok(dogma.confused);
  assert.deepStrictEqual(R.stepOptions(s, 'dogma', []), []);
  const before = { ...dogma.pos };
  play(s, [], [], () => 0.99);
  assert.ok(!R.same(before, dogma.pos));
});

test('イシ：岩投げで隣の勇者に-15。どっしりで足止め縄にかからない', () => {
  const s = board(['mina', 'rico', 'lulu'], ['ishi', 'mimic', 'velg'], { ishi: 'B3' });
  s.hero.pos = c('D3');
  s.snares.push(R.key(c('C3')));
  play(s, [], [{ type: 'move', id: 'ishi', path: [c('C3')] }, ability('ishi', 'support', { cell: c('D3') })]);
  assert.strictEqual(s.hp, 85);
  assert.ok(!R.charById(s, 'ishi').rest);
});

test('ミミック：通ったマスの回復弁当・宝箱・セーブの光を食べる。宝箱のマスにも入れる', () => {
  const s = board(['mina', 'rico', 'lulu'], ['mimic', 'dogma', 'velg'], { mimic: 'B5' });
  s.items[R.key(c('B4'))] = 'chest';
  s.items[R.key(c('B3'))] = 'save';
  assert.ok(R.stepOptions(s, 'mimic', []).some((p) => R.same(p, c('B4'))));
  play(s, [], [{ type: 'move', id: 'mimic', path: [c('B4'), c('B3')] }]);
  assert.deepStrictEqual(s.items, {});
});

test('荷運び：隣の物・壁・罠を、ゴブの向き以外の3方向へずらせる。ちょろまかしで回数を減らす', () => {
  const s = board(['mina', 'rico', 'lulu'], ['gob', 'dogma', 'velg'], { gob: 'C5', mina: 'B6' });
  s.items[R.key(c('C4'))] = 'lunch';
  const dests = R.haulDestinations(s, c('C5'), c('C4')).map(R.label).sort();
  assert.deepStrictEqual(dests, ['B4', 'C3', 'D4']);
  play(s, [], [ability('gob', 'support', { cell: c('C4'), to: c('B4') })]);
  assert.strictEqual(s.items[R.key(c('B4'))], 'lunch');
  const t = board(['mina', 'rico', 'lulu'], ['gob', 'dogma', 'velg'], { gob: 'C5', mina: 'C6' });
  play(t, [], [ability('gob', 'interfere', { target: 'mina' })]);
  assert.strictEqual(R.charById(t, 'mina').uses, 2);
});

test('ネネ：あやしい薬は2マス以内の勇者に効く。カエル化は2マス以内のNPCを、能力なし・移動1にする', () => {
  const s = board(['mina', 'rico', 'lulu'], ['nene', 'dogma', 'velg'], { nene: 'B3' });
  s.hero.pos = c('D3');
  play(s, [], [ability('nene', 'support', { cell: c('D3') })], () => 0);
  assert.strictEqual(s.hp, 75);
  const t = board(['mina', 'rico', 'lulu'], ['nene', 'dogma', 'velg'], { nene: 'B5', rico: 'B3' });
  play(t, [], [ability('nene', 'interfere', { target: 'rico' })]);
  const rico = R.charById(t, 'rico');
  assert.ok(rico.frog);
  assert.ok(!R.canDo(t, 'npc', ability('rico', 'snare', { cell: c('A3') })));
  assert.ok(!R.canDo(t, 'npc', { type: 'move', id: 'rico', path: [c('A3'), c('A4')] }));
  assert.ok(R.canDo(t, 'npc', { type: 'move', id: 'rico', path: [c('A3')] }));
});

test('どの顔ぶれでも、でたらめな作戦で200試合して必ず決着し、隠し情報が漏れない', () => {
  const random = seeded(11);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const three = (all) => { const ids = [...all]; const out = []; while (out.length < 3) out.push(ids.splice(Math.floor(random() * ids.length), 1)[0]); return out; };
  for (let n = 0; n < 200; n++) {
    const lineup = { npc: three(NPC_ALL), demon: three(DEMON_ALL) };
    const m = createMatch(lineup);
    const cpus = { npc: createCpu('npc', random), demon: createCpu('demon', random) };
    for (const role of ['demon', 'npc']) assert.ok(submitSetup(m, role, cpus[role].setup(lineup)).ok, JSON.stringify(lineup));
    while (m.state.phase === 'play') {
      for (const role of ['npc', 'demon']) {
        const view = getView(m, role);
        const ops = [];
        const team = view.chars.filter((ch) => R.CHARS[ch.id].side === role);
        for (const ch of team) {
          const b = R.preview(view, role, ops);
          const path = [];
          let options;
          while (random() < 0.6 && (options = R.stepOptions(b, ch.id, path)).length) path.push(pick(options));
          if (path.length) ops.push({ type: 'move', id: ch.id, path });
        }
        const actor = pick(team);
        const kind = pick(['support', 'support', 'interfere', 'snare', 'wall', 'warp']);
        const b = R.preview(view, role, ops);
        const cells = R.targetCells(b, actor.id, kind);
        if (cells.length) {
          const cell = pick(cells);
          const action = { actor: actor.id, kind, cell };
          if (kind === 'interfere') action.target = R.charAt(b, cell).id;
          if (kind === 'warp') action.target = pick(team).id;
          if (kind === 'support' && R.CHARS[actor.id].support.act === 'haul') action.to = pick(R.haulDestinations(b, R.charById(b, actor.id).pos, cell));
          ops.push({ type: 'ability', action });
        }
        const own = R.validateOps(view, role, ops).ops;
        const result = submitPlan(m, role, own, random);
        assert.ok(result.ok, '画面で指定できた作戦が、受け付けられない：' + result.error + ' ' + JSON.stringify(own));
      }
      assert.ok(m.state.turn <= R.DRAW_TURN);
      if (m.state.phase === 'play') {
        assert.ok(m.frames.every((f) => !f.view.snares.length && !f.view.hero.prophecy && Object.keys(f.view.traps).every((k) => f.view.revealed.includes(k))));
      }
    }
  }
});

test('どの顔ぶれでも、CPU同士の作戦はすべて受け付けられて決着する', () => {
  const random = seeded(23);
  for (let n = 0; n < 4; n++) {
    const cpus = { npc: createCpu('npc', random), demon: createCpu('demon', random) };
    const lineup = { npc: cpus.npc.pick(), demon: cpus.demon.pick() };
    const m = createMatch(lineup);
    for (const role of ['demon', 'npc']) assert.ok(submitSetup(m, role, cpus[role].setup(lineup)).ok);
    while (m.state.phase === 'play') {
      for (const role of ['npc', 'demon']) {
        const ops = cpus[role].plan(getView(m, role));
        const result = submitPlan(m, role, ops, random);
        assert.ok(result.ok, result.error + ' ' + JSON.stringify(ops));
      }
    }
    assert.ok(m.state.winner);
  }
});

if (failed.length) {
  console.log(count + ' 件成功、' + failed.length + ' 件失敗');
  process.exit(1);
}
console.log(count + ' 件すべて成功');
