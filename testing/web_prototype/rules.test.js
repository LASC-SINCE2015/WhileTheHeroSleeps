// 簡易試作のルールの試験。実行：node testing/web_prototype/rules.test.js
const assert = require('assert');
const R = require('./rules.js');

const at = (name) => ({ x: R.COLS.indexOf(name[0]), y: Number(name.slice(1)) - 1 });
const game = () => { const s = R.newGame(); R.start(s); return s; };
const put = (s, id, name) => { R.charById(s, id).pos = at(name); };
// { paths, action } は「移動してから能力」の順の短い書き方。順番を指定するときは ops を直接書く
const toOps = ({ paths = {}, action = null, ops = null } = {}) => ({
  ops: ops || Object.entries(paths).filter(([, path]) => path.length).map(([id, path]) => ({ type: 'move', id, path }))
    .concat(action ? [{ type: 'ability', action }] : [])
});
const plans = (npc, demon) => ({ npc: toOps(npc), demon: toOps(demon) });
const move = (id, ...cells) => ({ type: 'move', id, path: cells.map(at) });
const ability = (actor, kind, cell, target) => ({ type: 'ability', action: { actor, kind, cell: cell && at(cell), target } });

let count = 0;
function test(name, fn) {
  fn();
  count++;
  console.log('OK  ' + name);
}

test('何も起きなければ、勇者は9ターンで扉に着く', () => {
  const s = game();
  while (!s.winner && s.turn < 30) R.resolve(s, plans());
  assert.strictEqual(s.winner, 'npc');
  assert.strictEqual(s.turn, 9);
});

test('開始前の罠は12ポイントまで。入口から2マス以内と扉には置けない', () => {
  const s = R.newGame();
  assert.ok(!R.toggleSetupTrap(s, at('E3'), 'hole'));
  assert.ok(!R.toggleSetupTrap(s, at('E10'), 'hole'));
  assert.ok(R.toggleSetupTrap(s, at('E5'), 'hole'));
  assert.ok(R.toggleSetupTrap(s, at('E6'), 'hole'));
  assert.ok(R.toggleSetupTrap(s, at('E7'), 'hole'));
  assert.ok(!R.toggleSetupTrap(s, at('E8'), 'dummy'));
  assert.strictEqual(R.trapCost(s), 12);
});

test('勇者はバグ穴で40ダメージ。HP0はルルが1回だけ復活させる', () => {
  const s = game();
  s.traps[R.key(at('E2'))] = 'hole';
  s.hp = 30;
  R.resolve(s, plans());
  assert.strictEqual(s.hp, 50);
  assert.ok(s.reviveUsed);
  s.traps[R.key(at('E3'))] = 'hole';
  s.hp = 10;
  R.resolve(s, plans());
  assert.strictEqual(s.winner, 'demon');
});

test('強制会話で1ターン止まり、呪いで逆へ進む', () => {
  const s = game();
  s.traps[R.key(at('E2'))] = 'talk';
  R.resolve(s, plans());
  R.resolve(s, plans());
  assert.strictEqual(R.label(s.hero.pos), 'E2');
  s.traps[R.key(at('E3'))] = 'curse';
  R.resolve(s, plans());
  assert.strictEqual(s.hp, 90);
  R.resolve(s, plans());
  assert.strictEqual(R.label(s.hero.pos), 'E2');
});

test('同じ距離なら、HPで回復と宝箱の優先が変わる', () => {
  const s = game();
  s.items[R.key(at('D2'))] = 'fake';
  s.items[R.key(at('F2'))] = 'lunch';
  assert.strictEqual(R.heroIntent(s).target.name, '偽の宝箱');
  s.hp = 50;
  assert.strictEqual(R.heroIntent(s).target.name, '回復弁当');
});

test('NPCが罠を踏むと次は休み。ダミーは消えるだけ', () => {
  const s = game();
  put(s, 'mina', 'C4');
  put(s, 'lulu', 'H4');
  s.traps[R.key(at('C5'))] = 'encounter';
  s.traps[R.key(at('H5'))] = 'dummy';
  R.resolve(s, plans({ paths: { mina: [at('C5')], lulu: [at('H5')] } }));
  assert.ok(R.charById(s, 'mina').rest);
  assert.ok(!R.charById(s, 'lulu').rest);
  assert.strictEqual(Object.keys(s.traps).length, 0);
  assert.strictEqual(s.hp, 100);
});

test('先に動く NPC がマスを取り、あとの魔王軍はそこへ進めない', () => {
  const s = game();
  put(s, 'mina', 'C5');
  put(s, 'dogma', 'C7');
  R.resolve(s, plans({ paths: { mina: [at('C6')] } }, { paths: { dogma: [at('C6')] } }), () => 0);
  assert.strictEqual(R.label(R.charById(s, 'mina').pos), 'C6');
  assert.strictEqual(R.label(R.charById(s, 'dogma').pos), 'C7');
});

test('同じ陣営は操作した順に動く。先に空けば、あとの味方が入れる', () => {
  const a = game();
  put(a, 'mina', 'C5');
  put(a, 'lulu', 'C4');
  R.resolve(a, plans({ ops: [move('mina', 'C6'), move('lulu', 'C5')] }));
  assert.strictEqual(R.label(R.charById(a, 'lulu').pos), 'C5');
  const b = game();
  put(b, 'mina', 'C5');
  put(b, 'lulu', 'C4');
  R.resolve(b, plans({ ops: [move('lulu', 'C5'), move('mina', 'C6')] }));
  assert.strictEqual(R.label(R.charById(b, 'lulu').pos), 'C4');
});

test('能力を移動より先に操作すると、移動前の位置から使う', () => {
  const s = game();
  put(s, 'mina', 'C5');
  R.resolve(s, plans({ ops: [ability('mina', 'support', 'C6'), move('mina', 'B5')] }));
  assert.strictEqual(s.items[R.key(at('C6'))], 'lunch');
  assert.strictEqual(R.label(R.charById(s, 'mina').pos), 'B5');
});

test('干渉：勝てる属性は成功、負ける属性は跳ね返される', () => {
  const s = game();
  put(s, 'mina', 'C5');
  put(s, 'mimic', 'C6');
  put(s, 'dogma', 'A8');
  R.resolve(s, plans({ action: { actor: 'mina', kind: 'interfere', target: 'mimic' } }));
  assert.strictEqual(R.label(R.charById(s, 'mimic').pos), 'C8');
  put(s, 'velg', 'C6');
  put(s, 'rico', 'H5');
  put(s, 'dogma', 'H6');
  R.resolve(s, plans({ action: { actor: 'rico', kind: 'interfere', cell: at('H4') } },
    { action: { actor: 'dogma', kind: 'interfere', target: 'rico' } }), () => 0);
  assert.strictEqual(R.label(R.charById(s, 'rico').pos), 'H2');
  put(s, 'mina', 'C5');
  R.resolve(s, plans({}, { action: { actor: 'velg', kind: 'interfere', target: 'mina' } }));
  assert.ok(R.charById(s, 'mina').rest);
  const t = game();
  put(t, 'mina', 'C5');
  put(t, 'velg', 'C6');
  R.resolve(t, plans({ action: { actor: 'mina', kind: 'interfere', target: 'velg' } }));
  assert.ok(R.charById(t, 'mina').rest);
});

test('リコは通ったマスの罠を見つける。発動せず、止まらず、罠は残る', () => {
  const s = game();
  put(s, 'rico', 'C4');
  s.traps[R.key(at('C5'))] = 'hole';
  s.traps[R.key(at('C6'))] = 'dummy';
  s.traps[R.key(at('D6'))] = 'talk';
  R.resolve(s, plans({ paths: { rico: [at('C5'), at('C6')] } }));
  assert.strictEqual(R.label(R.charById(s, 'rico').pos), 'C6');
  assert.ok(!R.charById(s, 'rico').rest);
  assert.deepStrictEqual(s.revealed, [R.key(at('C5')), R.key(at('C6'))]);
  assert.strictEqual(Object.keys(s.traps).length, 3);
});

test('リコは初めに立っているマスの罠も見つける。応援の能力はない', () => {
  const s = R.newGame();
  s.traps[R.key(R.charById(s, 'rico').pos)] = 'hole';
  R.start(s);
  assert.strictEqual(s.revealed.length, 1);
  assert.ok(!R.canSupport(R.charById(s, 'rico')));
  assert.deepStrictEqual(R.targetCells(s, 'rico', 'support', at('C4')), []);
  R.resolve(s, plans({ action: { actor: 'rico', kind: 'support', cell: at('C4') } }));
  assert.strictEqual(R.charById(s, 'rico').uses, 0);
});

test('足止め縄は何回でも置けて、魔王軍だけがかかる。場所は記録に出ない', () => {
  const s = game();
  put(s, 'mina', 'C5');
  const first = R.resolve(s, plans({ action: { actor: 'mina', kind: 'snare', cell: at('C6') } }));
  assert.ok(!first.some((e) => e.text.includes('C6')));
  R.resolve(s, plans({ action: { actor: 'mina', kind: 'snare', cell: at('B5') } }));
  assert.deepStrictEqual(s.snares, [R.key(at('C6')), R.key(at('B5'))]);
  put(s, 'rico', 'A5');
  R.resolve(s, plans({ paths: { rico: [at('B5')] } }));
  assert.ok(!R.charById(s, 'rico').rest);
  put(s, 'dogma', 'C7');
  R.resolve(s, plans({}, { paths: { dogma: [at('C6')] } }));
  assert.ok(R.charById(s, 'dogma').rest);
  assert.ok(R.charById(s, 'dogma').restReason.includes('足止め縄'));
});

test('魔王軍は足止め縄を使えない', () => {
  const s = game();
  put(s, 'dogma', 'C6');
  assert.deepStrictEqual(R.targetCells(s, 'dogma', 'snare', at('C6')), []);
  R.resolve(s, plans({}, { action: { actor: 'dogma', kind: 'snare', cell: at('C7') } }));
  assert.deepStrictEqual(s.snares, []);
});

test('ワープは味方を勇者の2マス以内へ運ぶ。遠いマスは不発で回数が減らない', () => {
  const s = game();
  R.resolve(s, plans({ action: { actor: 'lulu', kind: 'warp', target: 'mina', cell: at('E8') } }));
  assert.strictEqual(R.charById(s, 'lulu').warp, 1);
  const to = at('E4');
  R.resolve(s, plans({}, { action: { actor: 'velg', kind: 'warp', target: 'dogma', cell: to } }));
  assert.strictEqual(R.label(R.charById(s, 'dogma').pos), 'E4');
  assert.strictEqual(R.charById(s, 'velg').warp, 0);
});

test('3ターンごとに、減った回数が1回分戻る（上限まで）', () => {
  const s = game();
  const mina = R.charById(s, 'mina');
  mina.uses = 0;
  R.charById(s, 'velg').warp = 0;
  R.charById(s, 'dogma').wall = 0;
  R.resolve(s, plans());
  R.resolve(s, plans());
  assert.strictEqual(mina.uses, 0);
  R.resolve(s, plans());
  assert.strictEqual(mina.uses, 1);
  assert.strictEqual(R.charById(s, 'velg').warp, 1);
  assert.strictEqual(R.charById(s, 'dogma').wall, 1);
  assert.strictEqual(R.charById(s, 'mina').wall, 3);
  assert.strictEqual(R.charById(s, 'lulu').uses, 2);
});

test('不発には理由が出る。伏せる罠は、狙ったマスを出さない', () => {
  const s = game();
  put(s, 'mina', 'C5');
  const events = R.resolve(s, plans({ action: { actor: 'mina', kind: 'support', cell: at('D6') } }));
  assert.ok(events.some((e) => e.text.includes('隣ではない')));
});

test('能力で指定できるのは、移動後の位置から届くマスだけ', () => {
  const s = game();
  const cells = R.targetCells(s, 'mina', 'support', at('B3')).map(R.label);
  assert.ok(cells.includes('B4'));
  assert.ok(!cells.includes('D3'));
});

test('予報は盤を変えず、伏せた罠を知らないまま進路を出す', () => {
  const s = game();
  s.traps[R.key(at('E2'))] = 'talk';
  const before = JSON.stringify(s);
  const f = R.forecast(s, 3);
  assert.deepStrictEqual(f.route.map(R.label), ['E2', 'E3', 'E4']);
  assert.strictEqual(JSON.stringify(s), before);
  const lure = R.forecast(s, 1, [{ cell: at('D2'), item: 'chest' }]);
  assert.strictEqual(lure.target.name, '宝箱');
});

test('同じマスに置こうとすると、先に行動する NPC の物が置かれる', () => {
  const s = game();
  put(s, 'mina', 'C5');
  put(s, 'mimic', 'C7');
  R.resolve(s, plans({ action: { actor: 'mina', kind: 'support', cell: at('C6') } },
    { action: { actor: 'mimic', kind: 'support', cell: at('C6') } }));
  assert.strictEqual(s.items[R.key(at('C6'))], 'lunch');
});

test('伏せた罠の場所は、記録に出ない', () => {
  const s = game();
  put(s, 'dogma', 'C7');
  const events = R.resolve(s, plans({}, { action: { actor: 'dogma', kind: 'support', cell: at('C6') } }));
  assert.ok(events.some((e) => e.text.includes('何かを伏せた')));
  assert.ok(!events.some((e) => e.text.includes('C6')));
});

test('囲まれて2ターン動けないと、勇者はキャラと入れ替わって進む', () => {
  const s = game();
  s.hero = { pos: at('E5'), path: [at('E4'), at('E5')], visited: [R.key(at('E4')), R.key(at('E5'))], talk: false, cursed: false, blocked: 0 };
  put(s, 'dogma', 'E6');
  put(s, 'mimic', 'F5');
  put(s, 'velg', 'D5');
  put(s, 'rico', 'E4');
  R.resolve(s, plans());
  assert.strictEqual(R.label(s.hero.pos), 'E5');
  R.resolve(s, plans());
  assert.strictEqual(R.label(s.hero.pos), 'E6');
  assert.strictEqual(R.label(R.charById(s, 'dogma').pos), 'E5');
});

test('斜線のマスで入れ替わったキャラは、そこに移るが、外へ出られる', () => {
  const s = game();
  s.hero = { pos: at('E2'), path: [at('E2')], visited: [R.key(R.ENTRANCE), R.key(at('E2'))], talk: false, cursed: false, blocked: 1 };
  put(s, 'dogma', 'E3');
  put(s, 'mimic', 'C2');
  put(s, 'velg', 'G2');
  put(s, 'rico', 'D2');
  put(s, 'mina', 'F2');
  R.resolve(s, plans());
  assert.strictEqual(R.label(R.charById(s, 'dogma').pos), 'E2');
  assert.ok(R.stepOptions(s, 'dogma', []).every((p) => !R.noEntry(p)));
});

test('強制会話はキャラに効かない。止まらず、休まず、罠は残る', () => {
  const s = game();
  put(s, 'mimic', 'H5');
  put(s, 'rico', 'A5');
  put(s, 'mina', 'C4');
  s.traps[R.key(at('C5'))] = 'talk';
  R.resolve(s, plans({ paths: { mina: [at('C5')] } }));
  assert.ok(!R.charById(s, 'mina').rest);
  assert.strictEqual(s.traps[R.key(at('C5'))], 'talk');
});

test('勇者の隣の魔王軍は、1体だけ次のターン休み。続けて同じキャラは選ばれない', () => {
  const s = game();
  s.hero.talk = true;
  put(s, 'dogma', 'D2');
  put(s, 'mimic', 'F2');
  put(s, 'rico', 'A5');
  R.charById(s, 'dogma').pos = at('D1');
  s.hero.pos = at('E1');
  put(s, 'mimic', 'F1');
  R.resolve(s, plans(), () => 0);
  assert.ok(R.charById(s, 'dogma').rest);
  assert.ok(!R.charById(s, 'mimic').rest);
  s.hero.talk = true;
  R.resolve(s, plans(), () => 0);
  assert.ok(!R.charById(s, 'dogma').rest);
  assert.ok(R.charById(s, 'mimic').rest);
});

test('魔王軍の隣のNPCは、複数いてもランダムで1体だけ休み。休み中の魔王軍は効果がない', () => {
  const s = game();
  put(s, 'dogma', 'C6');
  put(s, 'mina', 'B6');
  put(s, 'rico', 'D6');
  R.resolve(s, plans(), () => 0.99);
  assert.ok(!R.charById(s, 'mina').rest);
  assert.ok(R.charById(s, 'rico').rest);
  const t = game();
  put(t, 'dogma', 'C6');
  put(t, 'mina', 'B6');
  R.charById(t, 'dogma').rest = true;
  R.resolve(t, plans(), () => 0);
  assert.ok(!R.charById(t, 'mina').rest);
});

test('両陣営が壁を作れる。壁はキャラも勇者も通れない', () => {
  const s = game();
  put(s, 'mina', 'E4');
  put(s, 'dogma', 'A7');
  R.resolve(s, plans({ action: { actor: 'mina', kind: 'wall', cell: at('E3') } }));
  assert.strictEqual(R.wallAt(s, at('E3')).owner, 'npc');
  assert.strictEqual(R.charById(s, 'mina').wall, 2);
  R.resolve(s, plans({}, { action: { actor: 'dogma', kind: 'wall', cell: at('A6') } }));
  assert.strictEqual(R.wallAt(s, at('A6')).owner, 'demon');
  assert.ok(!R.stepOptions(s, 'dogma', []).some((p) => R.label(p) === 'A6'));
  assert.notStrictEqual(R.label(s.hero.pos), 'E3');
});

test('扉への道を完全にふさぐ壁は作れない', () => {
  const s = game();
  const row = 'ABCDEFGHIJ';
  for (const c of row.slice(0, 9)) s.walls.push({ k: R.key(at(c + '6')), owner: 'npc' });
  assert.ok(!R.targetCells(s, 'dogma', 'wall', at('J7')).some((p) => R.label(p) === 'J6'));
  put(s, 'dogma', 'J7');
  R.resolve(s, plans({}, { action: { actor: 'dogma', kind: 'wall', cell: at('J6') } }));
  assert.ok(!R.wallAt(s, at('J6')));
  assert.ok(R.canReachDoor(s));
});

test('壁は陣営ごとに5枚まで。6枚目で古いものが崩れる', () => {
  const s = game();
  put(s, 'mina', 'B5');
  for (const c of ['A5', 'C5', 'B6', 'B4', 'H5']) s.walls.push({ k: R.key(at(c)), owner: 'npc' });
  s.walls = s.walls.filter((w) => w.k !== R.key(at('B4')));
  s.walls.push({ k: R.key(at('I5')), owner: 'npc' });
  R.resolve(s, plans({ action: { actor: 'mina', kind: 'wall', cell: at('B4') } }));
  assert.strictEqual(s.walls.length, 5);
  assert.ok(!R.wallAt(s, at('A5')));
  assert.ok(R.wallAt(s, at('B4')));
});

test('リコは隣の敵の壁を消せるが、味方の壁は消せない', () => {
  const s = game();
  put(s, 'rico', 'C5');
  s.walls.push({ k: R.key(at('C6')), owner: 'demon' }, { k: R.key(at('B5')), owner: 'npc' });
  assert.deepStrictEqual(R.targetCells(s, 'rico', 'interfere', at('C5')).map(R.label), ['C6']);
  R.resolve(s, plans({ action: { actor: 'rico', kind: 'interfere', cell: at('C6') } }));
  assert.ok(!R.wallAt(s, at('C6')));
});

test('偽の宝箱は通ったマスにも置けて、勇者は引き返して開ける。ほかの物は置けない', () => {
  const s = game();
  R.resolve(s, plans());
  R.resolve(s, plans());
  assert.strictEqual(R.label(s.hero.pos), 'E3');
  put(s, 'mina', 'D2');
  assert.ok(!R.targetCells(s, 'mina', 'support', at('D2')).some((p) => R.label(p) === 'E2'));
  put(s, 'mina', 'A5');
  put(s, 'mimic', 'D2');
  R.resolve(s, plans({}, { action: { actor: 'mimic', kind: 'support', cell: at('E2') } }), () => 0);
  assert.strictEqual(R.label(s.hero.pos), 'E2');
  assert.strictEqual(s.hp, 70);
  assert.deepStrictEqual(s.lures, []);
});

test('勇者がいるマスには、偽の宝箱を置けない', () => {
  const s = game();
  put(s, 'mimic', 'D2');
  s.hero.pos = at('E2');
  assert.ok(!R.targetCells(s, 'mimic', 'support', at('D2')).some((p) => R.label(p) === 'E2'));
});

test('弁当とセーブの光は、キャラが通れて上にいても何も起きない。宝箱は通れない', () => {
  const s = game();
  put(s, 'rico', 'C4');
  s.items[R.key(at('C5'))] = 'lunch';
  s.items[R.key(at('C6'))] = 'save';
  s.items[R.key(at('B4'))] = 'chest';
  s.items[R.key(at('D4'))] = 'fake';
  const options = R.stepOptions(s, 'rico', []).map(R.label);
  assert.ok(!options.includes('B4') && !options.includes('D4'));
  s.hp = 40;
  R.resolve(s, plans({ paths: { rico: [at('C5'), at('C6')] } }));
  assert.strictEqual(R.label(R.charById(s, 'rico').pos), 'C6');
  assert.strictEqual(s.items[R.key(at('C5'))], 'lunch');
  assert.strictEqual(s.items[R.key(at('C6'))], 'save');
  assert.strictEqual(s.hp, 40);
});

test('弁当の上へは、押し出しでもワープでも入れる。上にキャラがいる間、勇者は取れない', () => {
  const s = game();
  put(s, 'mina', 'C5');
  put(s, 'mimic', 'C6');
  s.items[R.key(at('C7'))] = 'lunch';
  put(s, 'dogma', 'A8');
  R.resolve(s, plans({ action: { actor: 'mina', kind: 'interfere', target: 'mimic' } }));
  assert.strictEqual(R.label(R.charById(s, 'mimic').pos), 'C8');
  assert.ok(!s.items[R.key(at('C7'))]);
  const t = game();
  t.items[R.key(at('E3'))] = 'lunch';
  t.items[R.key(at('E4'))] = 'lunch';
  assert.ok(R.targetCells(t, 'lulu', 'warp', at('G3')).some((p) => R.label(p) === 'E3'));
  t.hero = { ...t.hero, pos: at('E3'), path: [at('E2'), at('E3')], visited: [R.key(at('E1')), R.key(at('E2')), R.key(at('E3'))] };
  delete t.items[R.key(at('E3'))];
  put(t, 'dogma', 'E4');
  R.resolve(t, plans(), () => 0);
  assert.notStrictEqual(R.label(t.hero.pos), 'E4');
  assert.strictEqual(t.items[R.key(at('E4'))], 'lunch');
});

test('ミミックは弁当のマスを通るだけで食べる。止まらない。光は食べない', () => {
  const s = game();
  put(s, 'mimic', 'H4');
  s.items[R.key(at('H5'))] = 'lunch';
  s.items[R.key(at('H6'))] = 'save';
  const events = R.resolve(s, plans({}, { paths: { mimic: [at('H5'), at('H6')] } }));
  assert.strictEqual(R.label(R.charById(s, 'mimic').pos), 'H6');
  assert.ok(!s.items[R.key(at('H5'))]);
  assert.strictEqual(s.items[R.key(at('H6'))], 'save');
  assert.ok(events.some((e) => e.text.includes('回復弁当を食べた')));
});

test('ミミックの干渉は、隣の本物の宝箱とセーブの光が対象。弁当は対象外', () => {
  const s = game();
  put(s, 'mimic', 'C5');
  s.items[R.key(at('C6'))] = 'chest';
  s.items[R.key(at('B5'))] = 'save';
  s.items[R.key(at('D5'))] = 'lunch';
  assert.deepStrictEqual(R.targetCells(s, 'mimic', 'interfere', at('C5')).map(R.label).sort(), ['B5', 'C6']);
});

test('40ターン目が終わっても決着しなければ引き分け。眠気でHPは減らない', () => {
  const s = game();
  const stop = () => { s.hero.talk = true; R.resolve(s, plans()); };
  while (s.turn < 40) stop();
  assert.strictEqual(s.winner, null);
  assert.strictEqual(s.hp, 100);
  stop();
  assert.strictEqual(s.winner, 'draw');
  assert.strictEqual(s.phase, 'end');
  assert.strictEqual(s.turn, 40);
  assert.strictEqual(s.hp, 100);
});

test('40ターン目に勇者が扉に着けば、引き分けでなくNPC側の勝ち', () => {
  const s = game();
  s.turn = 40;
  s.hero = { ...s.hero, pos: at('E9'), path: [at('E8'), at('E9')], visited: [R.key(at('E8')), R.key(at('E9'))] };
  R.resolve(s, plans());
  assert.strictEqual(s.winner, 'npc');
});

test('弁当と光は、置いたあと3回の作戦に出て、3回目のターンの終わりに消える', () => {
  const s = game();
  put(s, 'mina', 'A5');
  const k = R.key(at('A6'));
  const stay = (npc) => { s.hero.talk = true; return R.resolve(s, plans(npc)); };
  stay({ action: { actor: 'mina', kind: 'support', cell: at('A6') } });
  assert.strictEqual(s.expires[k], 4);
  stay();
  stay();
  assert.strictEqual(s.turn, 4);
  assert.strictEqual(s.items[k], 'lunch');
  const events = stay();
  assert.ok(!s.items[k]);
  assert.deepStrictEqual(s.expires, {});
  assert.ok(events.some((e) => e.text.includes('回復弁当が消えた')));
});

test('取られた弁当の期限は残らず、同じマスに置いた偽の宝箱は消えない', () => {
  const s = game();
  put(s, 'mina', 'A5');
  put(s, 'mimic', 'H5');
  const k = R.key(at('A6'));
  R.resolve(s, plans({ action: { actor: 'mina', kind: 'support', cell: at('A6') } }));
  put(s, 'mimic', 'A7');
  R.resolve(s, plans({}, { paths: { mimic: [at('A6'), at('B6')] } }), () => 0);
  assert.ok(!s.items[k]);
  assert.ok(!(k in s.expires));
  R.resolve(s, plans({}, { action: { actor: 'mimic', kind: 'support', cell: at('A6') } }), () => 0);
  for (let i = 0; i < 4; i++) R.resolve(s, plans(), () => 0);
  assert.strictEqual(s.items[k], 'fake');
});

test('予報は、消えたあとの弁当を目指さない', () => {
  const s = game();
  s.items[R.key(at('A2'))] = 'lunch';
  assert.deepStrictEqual(R.forecast(s, 3).route.map(R.label), ['E2', 'D2', 'C2']);
  s.expires[R.key(at('A2'))] = 1;
  const f = R.forecast(s, 3);
  assert.deepStrictEqual(f.route.map(R.label), ['E2', 'E3', 'E4']);
  assert.strictEqual(f.target.name, '回復弁当');
});

test('魔王軍がいるマスには、足止め縄を指定できない', () => {
  const s = game();
  put(s, 'mina', 'C5');
  put(s, 'dogma', 'C6');
  assert.ok(!R.targetCells(s, 'mina', 'snare').some((p) => R.label(p) === 'C6'));
  assert.ok(R.targetCells(s, 'mina', 'snare').some((p) => R.label(p) === 'B5'));
});

test('足止め縄を置いたマスへ、あとから魔王軍が移動すると発動する。残りの行動はできない', () => {
  const s = game();
  put(s, 'mina', 'C5');
  put(s, 'dogma', 'C7');
  const events = R.resolve(s, plans({ ops: [ability('mina', 'snare', 'C6')] },
    { ops: [move('dogma', 'C6'), ability('dogma', 'support', 'B6')] }), () => 0);
  assert.ok(events.some((e) => e.text.includes('足止め縄にかかった')));
  assert.strictEqual(Object.keys(s.traps).length, 0);
  assert.strictEqual(R.charById(s, 'dogma').uses, 2);
  assert.ok(R.charById(s, 'dogma').rest);
});

test('足止め縄にかかる前に操作した能力は、実行される', () => {
  const s = game();
  put(s, 'mina', 'C5');
  put(s, 'dogma', 'C7');
  R.resolve(s, plans({ ops: [ability('mina', 'snare', 'C6')] },
    { ops: [ability('dogma', 'support', 'B7'), move('dogma', 'C6')] }), () => 0);
  assert.strictEqual(s.traps[R.key(at('B7'))], 'hole');
  assert.ok(R.charById(s, 'dogma').rest);
});

test('ワープした先の足止め縄も発動する', () => {
  const s = game();
  s.snares.push(R.key(at('E3')));
  R.resolve(s, plans({}, { ops: [ability('velg', 'warp', 'E3', 'dogma'), move('dogma', 'E4')] }), () => 0);
  assert.strictEqual(R.label(R.charById(s, 'dogma').pos), 'E3');
  assert.ok(R.charById(s, 'dogma').rest);
});

test('足止め縄にかかった魔王軍の隣の NPC は、そのターンも次のターンも攻撃されない', () => {
  const s = game();
  put(s, 'mina', 'B6');
  put(s, 'dogma', 'C7');
  s.snares.push(R.key(at('C6')));
  R.resolve(s, plans({}, { paths: { dogma: [at('C6')] } }), () => 0);
  assert.ok(!R.charById(s, 'mina').rest);
  R.resolve(s, plans(), () => 0);
  assert.ok(!R.charById(s, 'mina').rest);
});

test('勇者が先に攻撃する。攻撃された魔王軍は、そのターン NPC を攻撃できない', () => {
  const s = game();
  put(s, 'dogma', 'D2');
  put(s, 'mina', 'C2');
  const events = R.resolve(s, plans(), () => 0);
  assert.ok(R.charById(s, 'dogma').rest);
  assert.ok(!R.charById(s, 'mina').rest);
  assert.ok(events.some((e) => e.text.includes('勇者の攻撃')));
});

test('作戦中の仮の盤は、本物を変えず、相手に伏せた情報を使わない', () => {
  const s = game();
  put(s, 'mina', 'C5');
  put(s, 'dogma', 'C8');
  s.traps[R.key(at('C6'))] = 'hole';
  s.snares.push(R.key(at('C7')));
  const before = JSON.stringify(s);
  const npc = R.preview(s, 'npc', [move('mina', 'C6')]);
  assert.strictEqual(R.label(R.charById(npc, 'mina').pos), 'C6');
  assert.ok(!R.charById(npc, 'mina').nextRest);
  const demon = R.preview(s, 'demon', [move('dogma', 'C7')]);
  assert.strictEqual(R.label(R.charById(demon, 'dogma').pos), 'C7');
  assert.ok(!R.charById(demon, 'dogma').stunned);
  assert.strictEqual(JSON.stringify(s), before);
});

test('不正な作戦は取り除かれる（相手のキャラ、離れたマス、能力 2 回、移動 2 回）', () => {
  const s = game();
  put(s, 'mina', 'C5');
  const ops = [move('dogma', 'C7'), move('mina', 'H5'), move('mina', 'C6'), move('mina', 'C7'),
    ability('mina', 'support', 'B6'), ability('lulu', 'snare', 'H3')];
  const result = R.validateOps(s, 'npc', ops);
  assert.deepStrictEqual(result.ops, [ops[2], ops[4]]);
  assert.strictEqual(result.dropped.length, 4);
});

test('でたらめな操作を2000試合しても、必ず決着して状態が壊れない', () => {
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const wins = { npc: 0, demon: 0, draw: 0 };
  for (let n = 0; n < 2000; n++) {
    const s = R.newGame();
    R.randomTraps(s, random);
    R.start(s);
    while (!s.winner) {
      assert.ok(s.turn <= R.DRAW_TURN, '40ターンを超えた：' + n);
      const p = { npc: { ops: [] }, demon: { ops: [] } };
      for (const side of ['npc', 'demon']) {
        const wanted = [];
        const team = s.chars.filter((c) => R.CHARS[c.id].side === side);
        for (const c of team) {
          const path = [];
          const view = R.preview(s, side, wanted);
          let options;
          while (random() < 0.7 && (options = R.stepOptions(view, c.id, path)).length) path.push(pick(options));
          if (path.length) wanted.push({ type: 'move', id: c.id, path });
        }
        const actor = pick(team);
        const kind = pick(['support', 'interfere', 'snare', 'wall'].concat(R.CHARS[actor.id].warp ? ['warp'] : []));
        const index = Math.floor(random() * (wanted.length + 1));
        const view = R.preview(s, side, wanted.slice(0, index));
        const cells = R.targetCells(view, actor.id, kind);
        if (cells.length) {
          const cell = pick(cells);
          const action = { actor: actor.id, kind, cell };
          if (kind === 'interfere' && R.CHARS[actor.id].interfere.type === 'attr') action.target = R.charAt(view, cell).id;
          if (kind === 'warp') action.target = pick(team).id;
          wanted.splice(index, 0, { type: 'ability', action });
        }
        p[side].ops = R.validateOps(s, side, wanted).ops;
      }
      if (random() < 0.1) R.forecast(s);
      R.resolve(s, p, random);
      const cells = s.chars.map((c) => R.key(c.pos));
      assert.strictEqual(new Set(cells).size, 6, 'キャラが重なった：' + n);
      assert.ok(!cells.includes(R.key(s.hero.pos)), '勇者とキャラが重なった：' + n);
      assert.ok(s.chars.every((c) => R.inBoard(c.pos) && c.uses >= 0 && c.warp >= 0 && c.wall >= 0));
      assert.ok(s.chars.every((c) => !s.items[R.key(c.pos)] || R.ITEMS[s.items[R.key(c.pos)]].passable), 'キャラと宝箱が重なった：' + n);
      assert.ok(s.hp >= 0 && s.hp <= 100);
      assert.ok(s.chars.every((c) => !R.wallAt(s, c.pos)) && !R.wallAt(s, s.hero.pos), '壁と重なった：' + n);
      assert.ok(Object.keys(s.items).every((k) => !R.wallAt(s, R.parseKey(k))), '物と壁が重なった：' + n);
      assert.ok(['npc', 'demon'].every((o) => s.walls.filter((w) => w.owner === o).length <= R.WALL_MAX));
      assert.ok(Object.keys(s.expires).every((k) => s.items[k] && R.ITEMS[s.items[k]].life), '期限だけが残った：' + n);
      assert.ok(s.revealed.every((k) => s.traps[k]), '消えた罠が見えたまま：' + n);
    }
    wins[s.winner]++;
  }
  console.log('    でたらめ対戦の勝敗：', wins);
});

console.log(count + ' 件すべて成功');
