// 対戦結果の受け口（server/stats/worker.js）の試験。D1 の代わりに Node.js の SQLite を使う。
// 実行：node testing/stats/worker.test.mjs（Node.js 22 以上）
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../../server/stats/worker.js';
import { createMatch, submitSetup, submitPlan, getView, summarizeMatch } from '../../game/js/core/match.js';
import { createCpu } from '../../game/js/core/cpu.js';
import { CONFIG } from '../../game/js/config.js';

// D1 の prepare().bind().run()/all() だけをまねる
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../server/stats/schema.sql', import.meta.url), 'utf8'));
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    run: async () => {
      const r = db.prepare(sql).run(...args);
      return { meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } };
    },
    all: async () => ({ results: db.prepare(sql).all(...args) })
  });
  return { prepare: (sql) => prepare(sql), raw: db };
}

function playOut() {
  const m = createMatch();
  const cpus = { npc: createCpu('npc'), demon: createCpu('demon') };
  for (const r of ['demon', 'npc']) submitSetup(m, r, cpus[r].setup());
  while (m.state.phase === 'play') {
    for (const r of ['npc', 'demon']) if (!submitPlan(m, r, cpus[r].plan(getView(m, r))).ok) submitPlan(m, r, []);
  }
  return m;
}

const env = { DB: fakeD1() };
const SITE = 'https://lasc-since2015.github.io';
// 画面（app.js の sendSummary）と同じ形で送る
const post = (body, origin = SITE) => worker.fetch(new Request('https://example.workers.dev/match', {
  method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: origin }, body: typeof body === 'string' ? body : JSON.stringify(body)
}), env);
const get = (path) => worker.fetch(new Request('https://example.workers.dev' + path), env);

let count = 0;
async function test(name, fn) {
  await fn();
  count++;
  console.log('OK  ' + name);
}

const sample = () => ({ ...summarizeMatch(playOut(), 'solo-npc'), version: CONFIG.VERSION });

await test('ゲームが作る要約は、受け口の検査を通って保存される。公開版からのものは site になる', async () => {
  const res = await post(sample());
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.headers.get('Access-Control-Allow-Origin'), SITE);
  const rows = env.DB.raw.prepare('SELECT * FROM matches').all();
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].source, 'site');
  assert.strictEqual(rows[0].npc, 'mina,rico,lulu');
  // 保存する列は決めたものだけ（名前や IP アドレスの列はない）
  assert.deepStrictEqual(Object.keys(rows[0]).sort(),
    ['abilities', 'created_at', 'demon', 'hp', 'id', 'mode', 'npc', 'revive', 'source', 'turns', 'version', 'winner']);
});

await test('おかしな要約は保存しない', async () => {
  const good = sample();
  const bad = [
    'not json', '{}', { ...good, mode: 'x' }, { ...good, winner: 'hero' }, { ...good, npc: ['mina', 'mina'] },
    { ...good, npc: ['dogma'] }, { ...good, turns: 0 }, { ...good, hp: -5 }, { ...good, revive: 'yes' },
    { ...good, version: '<b>' }, { ...good, abilities: { someone: 1 } }, { ...good, npc: ['<script>'] }, 'x'.repeat(3000)
  ];
  for (const b of bad) assert.notStrictEqual((await post(b)).status, 200, JSON.stringify(b).slice(0, 60));
  assert.strictEqual(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM matches').get().n, 1);
});

await test('手元から送ったものは other になり、ふだんの集計に混ざらない', async () => {
  assert.strictEqual((await post(sample(), 'http://localhost:8000')).status, 200);
  const site = await (await get('/stats')).json();
  assert.strictEqual(site.games, 1);
  const other = await (await get('/stats?source=other')).json();
  assert.strictEqual(other.games, 1);
});

await test('集計：陣営の勝ち負けを出たキャラに数え、2人対戦とCPU戦を分けられる', async () => {
  const base = { format: 1, npc: ['mina', 'rico', 'lulu'], demon: ['dogma', 'mimic', 'velg'], turns: 20, hp: 0, revive: false, abilities: {}, version: CONFIG.VERSION };
  for (const winner of ['npc', 'demon', 'demon']) assert.strictEqual((await post({ ...base, mode: 'duo', winner })).status, 200);
  const duo = await (await get('/stats?mode=duo')).json();
  assert.strictEqual(duo.games, 3);
  assert.deepStrictEqual([duo.chars.velg.win, duo.chars.velg.lose, duo.chars.velg.winRate], [2, 1, 66.7]);
  assert.strictEqual(duo.sides.npc.win, 1);
  const all = await (await get('/stats')).json();
  assert.strictEqual(all.games, 4);
  assert.deepStrictEqual(all.versions, [{ version: CONFIG.VERSION, n: 4 }]);
});

await test('能力の種類ごとの回数を保存して数える。種類のない古い形（format 1）も受け取る', async () => {
  const e = { DB: fakeD1() };
  const send = (body) => worker.fetch(new Request('https://example.workers.dev/match', {
    method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: SITE }, body: JSON.stringify(body)
  }), e);
  const base = { npc: ['mina', 'rico', 'lulu'], demon: ['dogma', 'mimic', 'velg'], turns: 20, hp: 0, revive: false, version: CONFIG.VERSION, mode: 'duo', winner: 'demon' };
  assert.strictEqual((await send({ ...base, format: 2, abilities: { mina: { support: 2, interfere: 1 }, dogma: { wall: 1 } } })).status, 200);
  assert.strictEqual((await send({ ...base, format: 2, abilities: { mina: { support: 1 } } })).status, 200);
  assert.strictEqual((await send({ ...base, format: 1, abilities: { mina: 4 } })).status, 200);
  // おかしな種類や回数は捨てる
  for (const bad of [{ mina: { fly: 1 } }, { mina: { support: -1 } }, { mina: 3 }, { mina: [1] }]) {
    assert.strictEqual((await send({ ...base, format: 2, abilities: bad })).status, 400, JSON.stringify(bad));
  }
  assert.strictEqual((await send({ ...base, format: 1, abilities: { mina: { support: 1 } } })).status, 400);
  const saved = JSON.parse(e.DB.raw.prepare('SELECT abilities FROM matches ORDER BY id LIMIT 1').get().abilities);
  // D1 には短い文字列で入れる
  assert.strictEqual(saved.mina, 's2i1');
  assert.strictEqual(saved.rico, '');
  const st = await (await worker.fetch(new Request('https://example.workers.dev/stats'), e)).json();
  assert.strictEqual(st.chars.mina.abilities, 8);
  assert.deepStrictEqual(st.chars.mina.skills, { support: 3, interfere: 1 });
  assert.strictEqual(st.chars.mina.skillGames, 2);
  const html = await (await worker.fetch(new Request('https://example.workers.dev/'), e)).text();
  assert.ok(html.includes('能力の種類ごと') && html.includes('回復弁当を置く') && html.includes('2マス押し出す') && html.includes('壁を作る'));
  assert.ok(html.includes('1.5'));
});

await test('表のページが出る', async () => {
  const res = await get('/?mode=duo');
  const html = await res.text();
  assert.ok(res.headers.get('Content-Type').startsWith('text/html'));
  assert.ok(html.includes('ヴェルグ') && html.includes('66.7%'));
});

await test('残す件数を超えたら、古い試合から消す', async () => {
  const small = { DB: fakeD1(), MAX_ROWS: '5', CLEAN_EVERY: '2' };
  const base = { format: 1, npc: ['mina'], demon: ['dogma'], winner: 'npc', hp: 50, revive: false, abilities: {}, version: CONFIG.VERSION, mode: 'duo' };
  for (let i = 1; i <= 12; i++) {
    const res = await worker.fetch(new Request('https://example.workers.dev/match', {
      method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: SITE }, body: JSON.stringify({ ...base, turns: i })
    }), small);
    assert.strictEqual(res.status, 200);
  }
  const turns = small.DB.raw.prepare('SELECT turns FROM matches ORDER BY id').all().map((r) => r.turns);
  // 12 件目のあとに 7 件目以前を消すので、8〜12 件目が残る
  assert.deepStrictEqual(turns, [8, 9, 10, 11, 12]);
});

console.log(count + ' 件すべて成功');
