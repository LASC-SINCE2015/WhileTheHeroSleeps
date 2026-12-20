// 対戦結果の受け口（Cloudflare Workers + D1）。
// POST /match  … 決着した試合の要約を 1 件受け取って保存する（game/js/core/match.js の summarizeMatch の形）
// GET  /stats  … キャラごと・陣営ごとの集計（JSON）。?mode=all|duo|cpu、?version=0.1.9、?source=site|other
// GET  /       … 同じ集計を表で見るページ
// 名前・端末の情報・IP アドレスは保存しない。
// D1 は無料プランだと 1 つのデータベースが 500MB まで。1 試合は約 210 バイトなので、
// 新しい方から MAX_ROWS 試合だけを残し、それより古い試合は消す（170 万試合で約 360MB）。

// 公開版の場所。ここから届いたものを source='site' として、手元の試験と分ける
const SITE_ORIGIN = 'https://lasc-since2015.github.io';
const MODES = ['solo-npc', 'solo-demon', 'duo'];
const WINNERS = ['npc', 'demon', 'draw'];
// 残す試合の数
const MAX_ROWS = 1700000;
// 古い試合を消すのは、この件数ごと（毎回だと書き込みの回数が増える）
const CLEAN_EVERY = 1000;
// キャラの名前（表示用）。知らない id は id のまま出す
const NAMES = { mina: 'ミナ', rico: 'リコ', lulu: 'ルル', dogma: 'ドグマ', mimic: 'ミミック', velg: 'ヴェルグ' };
// 能力の種類（game/js/core/rules.js の行動の kind）
const SKILLS = ['support', 'interfere', 'wall', 'warp', 'snare', 'other'];
// 能力の名前（表示用。rules.js の CHARS の label と同じ）。キャラにない種類は種類の名前で出す
const SKILL_NAMES = {
  support: '応援・妨害', interfere: '干渉', wall: '壁を作る', warp: '味方をワープ', snare: '足止め縄', other: 'その他'
};
const CHAR_SKILLS = {
  mina: { support: '回復弁当を置く', interfere: '2マス押し出す' },
  rico: { interfere: '偽の宝箱か敵の壁を消す' },
  lulu: { support: 'セーブの光を置く', interfere: '結界で足止め' },
  dogma: { support: 'バグ穴を伏せる', interfere: '3マス吹っ飛ばす' },
  mimic: { support: '偽の宝箱を置く', interfere: '宝箱か光を食べる' },
  velg: { support: '呪いを伏せる' }
};
// D1 には短く入れる（1 キャラ分を "s8n3" のような文字列に）。そのまま JSON で入れると 1 試合約 320 バイトになるため
const CODES = { support: 's', interfere: 'i', wall: 'w', warp: 'p', snare: 'n', other: 'o' };
const KINDS = Object.fromEntries(Object.entries(CODES).map(([kind, c]) => [c, kind]));
export const pack = (v) => SKILLS.filter((kind) => v[kind]).map((kind) => CODES[kind] + v[kind]).join('');
export function unpack(text) {
  const v = {};
  for (const [, c, n] of String(text).matchAll(/([a-z])(\d+)/g)) if (KINDS[c]) v[KINDS[c]] = (v[KINDS[c]] || 0) + Number(n);
  return v;
}
const skillName = (id, kind) => (CHAR_SKILLS[id] && CHAR_SKILLS[id][kind]) || SKILL_NAMES[kind] || kind;

const cors = (origin) => ({
  'Access-Control-Allow-Origin': origin || '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin'
});
const json = (data, status, origin) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(origin) }
});

const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const isLineup = (v) => Array.isArray(v) && v.length >= 1 && v.length <= 3 &&
  v.every((id) => typeof id === 'string' && /^[a-z]{2,16}$/.test(id)) && new Set(v).size === v.length;

const isSkills = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v) &&
  Object.entries(v).every(([kind, n]) => SKILLS.includes(kind) && isInt(n, 0, 200));
// 1 キャラ分の能力の回数の合計（format 1 は数、format 2 は { 種類: 回数 }）
const total = (v) => (typeof v === 'number' ? v : v && typeof v === 'object' ? Object.values(v).reduce((a, b) => a + b, 0) : 0);

// 受け取った要約を調べる。おかしなものは null
// format 1 は abilities がキャラごとの合計回数、format 2 はキャラごと・能力の種類ごとの回数
export function check(s) {
  if (!s || typeof s !== 'object' || (s.format !== 1 && s.format !== 2)) return null;
  if (!MODES.includes(s.mode) || !WINNERS.includes(s.winner)) return null;
  if (!isLineup(s.npc) || !isLineup(s.demon) || s.npc.some((id) => s.demon.includes(id))) return null;
  if (!isInt(s.turns, 1, 200) || !isInt(s.hp, 0, 200) || typeof s.revive !== 'boolean') return null;
  if (typeof s.version !== 'string' || !/^\d{1,3}(\.\d{1,3}){1,3}$/.test(s.version)) return null;
  const all = [...s.npc, ...s.demon];
  const abilities = s.abilities || {};
  if (typeof abilities !== 'object' || Array.isArray(abilities)) return null;
  for (const [id, v] of Object.entries(abilities)) {
    if (!all.includes(id)) return null;
    if (s.format === 1 ? !isInt(v, 0, 200) : !isSkills(v)) return null;
  }
  const value = (id) => (s.format === 1 ? abilities[id] || 0 : pack(abilities[id] || {}));
  return {
    version: s.version, mode: s.mode, npc: s.npc.join(','), demon: s.demon.join(','), winner: s.winner,
    turns: s.turns, hp: s.hp, revive: s.revive ? 1 : 0,
    abilities: JSON.stringify(Object.fromEntries(all.map((id) => [id, value(id)])))
  };
}

// 行の一覧を、キャラごと・陣営ごとに数える（game/js/core/stats.js の tally と同じ数え方）
export function tally(rows) {
  const blank = () => ({ games: 0, win: 0, lose: 0, draw: 0, abilities: 0 });
  const chars = {};
  const sides = { npc: blank(), demon: blank() };
  for (const r of rows) {
    const abilities = JSON.parse(r.abilities || '{}');
    for (const side of ['npc', 'demon']) {
      const result = r.winner === 'draw' ? 'draw' : r.winner === side ? 'win' : 'lose';
      sides[side].games++;
      sides[side][result]++;
      for (const id of r[side].split(',')) {
        const row = chars[id] || (chars[id] = { side, ...blank(), skills: {}, skillGames: 0 });
        row.games++;
        row[result]++;
        // 数なら format 1（合計だけ）、文字列なら format 2（種類ごと）
        const used = typeof abilities[id] === 'string' ? unpack(abilities[id]) : abilities[id];
        row.abilities += total(used);
        // 種類ごとの回数は、それがわかる試合（format 2）だけで数える
        if (used && typeof used === 'object') {
          row.skillGames++;
          for (const [kind, n] of Object.entries(used)) row.skills[kind] = (row.skills[kind] || 0) + n;
        }
      }
    }
  }
  const rate = (row) => ({ ...row, winRate: row.games ? Math.round((row.win / row.games) * 1000) / 10 : null });
  return {
    games: rows.length,
    sides: { npc: rate(sides.npc), demon: rate(sides.demon) },
    chars: Object.fromEntries(Object.entries(chars).map(([id, row]) => [id, rate(row)]))
  };
}

// いちばん新しい id から数えて、残す件数より古い試合を消す。id は 1 ずつ増えるので、数えずに済む
export async function trim(env, lastId) {
  const max = Number(env.MAX_ROWS) || MAX_ROWS;
  const every = Number(env.CLEAN_EVERY) || CLEAN_EVERY;
  if (!Number.isInteger(lastId) || lastId <= max || lastId % every !== 0) return 0;
  const res = await env.DB.prepare('DELETE FROM matches WHERE id <= ?').bind(lastId - max).run();
  return res.meta.changes || 0;
}

async function stats(env, params) {
  const where = ['source = ?'];
  const args = [params.get('source') === 'other' ? 'other' : 'site'];
  const mode = params.get('mode') || 'all';
  if (mode === 'duo') where.push("mode = 'duo'");
  else if (mode === 'cpu') where.push("mode != 'duo'");
  else if (MODES.includes(mode)) { where.push('mode = ?'); args.push(mode); }
  const version = params.get('version');
  if (version) { where.push('version = ?'); args.push(version); }
  const { results } = await env.DB.prepare('SELECT npc, demon, winner, abilities FROM matches WHERE ' + where.join(' AND ') +
    ' ORDER BY id DESC LIMIT 50000').bind(...args).all();
  const versions = (await env.DB.prepare('SELECT version, COUNT(*) AS n FROM matches WHERE source = ? GROUP BY version ORDER BY version DESC')
    .bind(args[0]).all()).results;
  return { filter: { source: args[0], mode, version: version || 'all' }, versions, ...tally(results) };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// キャラごと・能力の種類ごとの行。回数/試合は、種類がわかる試合の数で割る
function skills(data) {
  const order = (side) => Object.entries(data.chars).filter(([, r]) => r.side === side).sort((a, b) => a[0].localeCompare(b[0]));
  const rows = [];
  for (const [id, r] of [...order('npc'), ...order('demon')]) {
    const kinds = Object.entries(r.skills || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    if (!kinds.length) {
      rows.push('<tr><td>' + esc(NAMES[id] || id) + '</td><td>' + (r.skillGames ? '使っていない' : '－') + '</td><td></td><td></td></tr>');
      continue;
    }
    kinds.forEach(([kind, n], i) => rows.push('<tr><td>' + (i ? '' : esc(NAMES[id] || id)) + '</td><td>' + esc(skillName(id, kind)) + '</td><td>' + n +
      '</td><td>' + (n / r.skillGames).toFixed(1) + '</td></tr>'));
  }
  return rows.join('');
}

function page(data) {
  const pct = (v) => (v === null ? '－' : v + '%');
  const row = (name, r) => '<tr><td>' + esc(name) + '</td><td>' + r.games + '</td><td>' + r.win + '</td><td>' + r.lose + '</td><td>' + r.draw +
    '</td><td><b>' + pct(r.winRate) + '</b></td>' + (r.abilities !== undefined && 'side' in r ? '<td>' + (r.games ? (r.abilities / r.games).toFixed(1) : '－') + '</td>' : '<td></td>') + '</tr>';
  const head = '<tr><th></th><th>試合</th><th>勝</th><th>負</th><th>分</th><th>勝率</th><th>能力/試合</th></tr>';
  const chars = (side) => Object.entries(data.chars).filter(([, r]) => r.side === side)
    .sort((a, b) => (b[1].winRate ?? -1) - (a[1].winRate ?? -1)).map(([id, r]) => row(NAMES[id] || id, r)).join('');
  const link = (mode, text) => (data.filter.mode === mode ? '<b>' + text + '</b>' : '<a href="?mode=' + mode + (data.filter.version !== 'all' ? '&version=' + esc(data.filter.version) : '') + '">' + text + '</a>');
  return '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>勇者が寝たあとで：キャラ別の成績</title><style>body{font-family:sans-serif;margin:16px;max-width:640px}table{border-collapse:collapse;width:100%;margin:8px 0 16px}' +
    'td,th{border-bottom:1px solid #ccc;padding:6px 4px;text-align:right}td:first-child,th:first-child{text-align:left}small{color:#666}</style>' +
    '<h1>キャラ別の成績</h1><p>' + link('all', 'すべて') + '・' + link('duo', '2人対戦') + '・' + link('cpu', 'CPU戦') +
    '<br><small>バージョン：' + (data.filter.version === 'all' ? 'すべて' : esc(data.filter.version)) + '（' +
    data.versions.map((v) => '<a href="?mode=' + esc(data.filter.mode) + '&version=' + esc(v.version) + '">' + esc(v.version) + '</a> ' + v.n + '試合').join('、') +
    '）</small></p><p>' + data.games + '試合</p>' +
    '<h2>陣営</h2><table>' + head + row('NPC側', data.sides.npc) + row('魔王軍', data.sides.demon) + '</table>' +
    '<h2>NPC側のキャラ</h2><table>' + head + chars('npc') + '</table>' +
    '<h2>魔王軍のキャラ</h2><table>' + head + chars('demon') + '</table>' +
    '<h2>能力の種類ごと</h2><table><tr><th></th><th>能力</th><th>回数</th><th>回数/試合</th></tr>' + skills(data) + '</table>' +
    '<p><small>能力の回数は、不発だったものも含みます。回数/試合は、能力の種類がわかる試合（0.1.12 から）だけで割っています。</small></p>' +
    '<p><small>キャラの勝ち負けは、そのキャラが出た試合の陣営の勝ち負けです。CPU戦は人の陣営とCPUの陣営の両方を数えています。</small></p></html>';
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });

    if (url.pathname === '/match' && request.method === 'POST') {
      const text = await request.text();
      if (text.length > 2000) return json({ ok: false }, 413, origin);
      let row = null;
      try { row = check(JSON.parse(text)); } catch (e) { row = null; }
      if (!row) return json({ ok: false }, 400, origin);
      const inserted = await env.DB.prepare('INSERT INTO matches (created_at, source, version, mode, npc, demon, winner, turns, hp, revive, abilities) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(new Date().toISOString(), origin === SITE_ORIGIN ? 'site' : 'other', row.version, row.mode, row.npc, row.demon,
          row.winner, row.turns, row.hp, row.revive, row.abilities).run();
      await trim(env, inserted.meta.last_row_id);
      return json({ ok: true }, 200, origin);
    }
    if (url.pathname === '/stats' && request.method === 'GET') return json(await stats(env, url.searchParams), 200, origin);
    if (url.pathname === '/' && request.method === 'GET') {
      return new Response(page(await stats(env, url.searchParams)), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    return json({ ok: false }, 404, origin);
  }
};
