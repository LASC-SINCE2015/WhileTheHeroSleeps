// 1 試合の進行。相手の作戦や伏せた情報はここだけが持つ。
// いまは同じ端末の中で使う。オンライン対戦では、このまま対戦部屋（サーバー）に置く。
import * as R from './rules.js';
import { viewFor } from './view.js';

export const ROLES = ['npc', 'demon'];

// lineup は両陣営の顔ぶれ（{ npc: [id×3], demon: [id×3] }）。省くと今の版の 3 人ずつ
export function createMatch(lineup = R.DEFAULT_LINEUP) {
  const state = R.newGame(lineup);
  return {
    state,
    lineup: {
      npc: state.chars.map((c) => c.id).filter((id) => R.CHARS[id].side === 'npc'),
      demon: state.chars.map((c) => c.id).filter((id) => R.CHARS[id].side === 'demon')
    },
    setups: { npc: null, demon: null },
    plans: { npc: null, demon: null },
    // 試合後の答え合わせに使う、伏せられた罠の一覧
    trapHistory: [],
    // 足止め縄の答え合わせ用。{ k, turn, hit }
    snareHistory: [],
    frames: [],
    // キャラごと・能力の種類ごとの使った回数（集計用）。{ キャラ id: { support: 2, wall: 1 } }
    abilities: {},
    // 解析用の記録。ターンごとの作戦・出来事・盤の要約
    record: []
  };
}

const fail = (error) => ({ ok: false, error });
const isCell = (p) => Boolean(p) && Number.isInteger(p.x) && Number.isInteger(p.y) && R.inBoard(p);

// 準備。positions は { キャラ id: マス }。traps は魔王軍だけ [{ pos, type }]
export function submitSetup(match, role, { positions = {}, traps = [] } = {}) {
  const { state } = match;
  if (state.phase !== 'setup' || !ROLES.includes(role)) return fail('いまは準備できません');
  if (match.setups[role]) return fail('準備は送信済みです');

  const test = R.newGame(match.lineup);
  test.chars.forEach((c) => { c.pos = { x: -1, y: -1 }; });
  const mine = test.chars.filter((c) => R.CHARS[c.id].side === role);
  for (const c of mine) {
    const p = positions[c.id];
    if (!isCell(p) || !R.canSetChar(test, c.id, p)) return fail(R.CHARS[c.id].name + ' の位置が正しくありません');
    c.pos = { x: p.x, y: p.y };
  }
  if (role === 'demon') {
    for (const { pos, type } of traps) {
      const legal = isCell(pos) && Boolean(R.TRAPS[type]) && R.TRAPS[type].cost !== null && !test.traps[R.key(pos)] &&
        R.toggleSetupTrap(test, pos, type);
      if (!legal) return fail('罠の置き方が正しくありません');
    }
  } else if (traps.length) return fail('罠を置けるのは魔王軍だけです');

  match.setups[role] = { chars: mine.map((c) => ({ id: c.id, pos: c.pos })), traps: test.traps };

  if (ROLES.every((r) => match.setups[r])) {
    for (const r of ROLES) {
      for (const { id, pos } of match.setups[r].chars) R.charById(state, id).pos = { ...pos };
    }
    state.traps = { ...match.setups.demon.traps };
    match.trapHistory = Object.entries(state.traps).map(([k, type]) => ({ k, type, turn: 0 }));
    R.start(state);
  }
  return { ok: true, started: state.phase === 'play' };
}

// 作戦を受け取る。2 人分そろったら解決する。指定できない行動が混じっていたら受け付けない。
export function submitPlan(match, role, ops, random = Math.random) {
  const { state } = match;
  if (state.phase !== 'play' || !ROLES.includes(role)) return fail('いまは作戦を送れません');
  if (match.plans[role]) return fail('作戦は送信済みです');
  if (!Array.isArray(ops) || ops.length > 4) return fail('作戦の形が正しくありません');

  let checked;
  try {
    checked = R.validateOps(state, role, JSON.parse(JSON.stringify(ops)));
  } catch (e) {
    return fail('作戦の形が正しくありません');
  }
  if (checked.dropped.length) return fail('指定できない行動があります');
  match.plans[role] = { ops: checked.ops };
  if (!ROLES.every((r) => match.plans[r])) return { ok: true, resolved: false };

  const before = Object.keys(state.traps);
  const planned = { npc: match.plans.npc.ops, demon: match.plans.demon.ops };
  const startedAt = { hp: state.hp, hero: R.key(state.hero.pos) };
  // time は画面の時間帯。両陣営が動くのは夜、勇者が動くのは昼
  const turn = state.turn;
  const frames = [{ turn, time: 'night', text: turn + 'ターン目の夜。勇者はテントで眠っている', cells: [], view: viewFor(state, 'public') }];
  // 盤を変えずに、時間帯だけが移る場面
  const sky = (time, text, view) => frames.push({ turn, time, text, cells: [], view });
  let dawned = false;
  const seenSnares = new Set(state.snares);
  const snareLog = match.snareHistory;
  const events = R.resolve(state, match.plans, random, (event, now) => {
    if (event.day && !dawned) {
      dawned = true;
      sky('dawn', '白々と夜が明ける。NPCたちは岩の張りぼてに隠れ、勇者が目を覚ました', frames[frames.length - 1].view);
    }
    for (const k of now.snares) if (!seenSnares.has(k)) { seenSnares.add(k); snareLog.push({ k, turn, hit: false }); }
    if (event.text.includes('足止め縄にかかった')) {
      // 発動した縄は盤から消えるので、記録に残っていて盤にない縄がそれ
      const gone = snareLog.find((x) => !x.hit && !now.snares.includes(x.k));
      if (gone) gone.hit = true;
    }
    frames.push({
      turn: event.turn, time: event.day ? 'day' : 'night', text: event.text, cells: event.cells, cutin: event.cutin,
      walks: event.walks, view: viewFor(now, 'public')
    });
  });
  // 解決のあとの盤（物が消えた状態など）も見せる
  const final = viewFor(state, 'public');
  frames[frames.length - 1].view = final;
  if (!state.winner) sky('dusk', '日が暮れた。勇者はテントを張って、眠りについた', final);
  for (const [k, type] of Object.entries(state.traps)) {
    if (!before.includes(k)) match.trapHistory.push({ k, type, turn: frames[0].turn });
  }
  for (const e of events) {
    if (!e.cutin) continue;
    const used = match.abilities[e.cutin] || (match.abilities[e.cutin] = {});
    const skill = e.skill || 'other';
    used[skill] = (used[skill] || 0) + 1;
  }
  match.frames = frames;
  match.record.push({
    turn, plans: JSON.parse(JSON.stringify(planned)), from: startedAt,
    log: frames.filter((f, i) => i > 0 && f.cells !== undefined && f.text).map((f) => f.text),
    after: {
      hp: state.hp, hero: R.key(state.hero.pos), winner: state.winner,
      chars: state.chars.map((c) => ({ id: c.id, pos: R.key(c.pos), rest: Boolean(c.rest) })),
      walls: state.walls.map((w) => w.k + ':' + w.owner), items: Object.keys(state.items).map((k) => k + ':' + state.items[k])
    }
  });
  match.plans = { npc: null, demon: null };
  return { ok: true, resolved: true, events };
}

// その陣営の画面に渡す情報。相手の作戦は、送ったかどうかだけを渡す。
export function getView(match, role) {
  const view = viewFor(match.state, role);
  view.submitted = {
    npc: Boolean(match.state.phase === 'setup' ? match.setups.npc : match.plans.npc),
    demon: Boolean(match.state.phase === 'setup' ? match.setups.demon : match.plans.demon)
  };
  // 答え合わせは、決着してから
  if (match.state.phase === 'end') {
    view.trapHistory = match.trapHistory.slice();
    view.snareHistory = match.snareHistory.slice();
  }
  return view;
}

// 解析用の記録を、貼り付けられる短い文字列にする。座標は "x,y"、1 ターンを 1 行にする。
// 伏せた罠は、決着するまで含めない。
export function exportRecord(match) {
  const ended = match.state.phase === 'end';
  const cell = (v) => {
    if (Array.isArray(v)) return v.map(cell);
    if (v && typeof v === 'object') {
      if (Number.isInteger(v.x) && Number.isInteger(v.y) && Object.keys(v).length === 2) return v.x + ',' + v.y;
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cell(x)]));
    }
    return v;
  };
  const head = {
    game: 'while-the-hero-sleeps', turn: match.state.turn, phase: match.state.phase, winner: match.state.winner,
    setups: ['npc', 'demon'].map((r) => match.setups[r] && {
      role: r, chars: match.setups[r].chars.map((c) => c.id + '@' + R.key(c.pos)),
      traps: r === 'demon' && !ended ? '(決着まで非公開)' : r === 'demon' ? Object.entries(match.setups[r].traps).map(([k, t]) => k + ':' + t) : undefined
    }).filter(Boolean)
  };
  if (ended) head.trapHistory = match.trapHistory.map((t) => t.k + ':' + t.type + '@' + t.turn);
  const lines = match.record.map((t) => '  ' + JSON.stringify(cell(t)));
  return JSON.stringify(head).slice(0, -1) + ',"turns":[\n' + lines.join(',\n') + '\n]}';
}

// 1 試合の結果の要約。キャラの強さを集計するのに使う。決着するまでは null。
// 名前や端末の情報は含めない。伏せた罠の場所も含めない。
// mode は 'solo-npc'（人が NPC 側、相手は CPU）、'solo-demon'、'duo'（1 台を 2 人で）
// abilities は { キャラ id: { 能力の種類: 回数 } }。種類は support（応援・妨害）/ interfere（干渉）/ wall（壁）/ warp / snare（足止め縄）
// format 2 から能力の種類ごと（format 1 はキャラごとの合計回数だけだった）
export function summarizeMatch(match, mode) {
  const { state } = match;
  if (state.phase !== 'end') return null;
  const lineup = (side) => state.chars.map((c) => c.id).filter((id) => R.CHARS[id].side === side);
  return {
    format: 2, mode, npc: lineup('npc'), demon: lineup('demon'), winner: state.winner,
    turns: state.turn, hp: Math.max(0, state.hp), revive: state.reviveUsed,
    abilities: Object.fromEntries(state.chars.map((c) => [c.id, { ...(match.abilities[c.id] || {}) }]))
  };
}
