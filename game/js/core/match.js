// 1 試合の進行。相手の作戦や伏せた情報はここだけが持つ。
// いまは同じ端末の中で使う。オンライン対戦では、このまま対戦部屋（サーバー）に置く。
import * as R from './rules.js';
import { viewFor } from './view.js';

export const ROLES = ['npc', 'demon'];

export function createMatch() {
  return {
    state: R.newGame(),
    setups: { npc: null, demon: null },
    plans: { npc: null, demon: null },
    // 試合後の答え合わせに使う、伏せられた罠の一覧
    trapHistory: [],
    frames: [],
    // 試合の記録（書き出し用）。ターンごとの作戦・出来事・結果
    turns: []
  };
}

const fail = (error) => ({ ok: false, error });
const isCell = (p) => Boolean(p) && Number.isInteger(p.x) && Number.isInteger(p.y) && R.inBoard(p);

// 準備。positions は { キャラ id: マス }。traps は魔王軍だけ [{ pos, type }]
export function submitSetup(match, role, { positions = {}, traps = [] } = {}) {
  const { state } = match;
  if (state.phase !== 'setup' || !ROLES.includes(role)) return fail('いまは準備できません');
  if (match.setups[role]) return fail('準備は送信済みです');

  const test = R.newGame();
  test.chars.forEach((c) => { c.pos = { x: -1, y: -1 }; });
  const mine = test.chars.filter((c) => R.CHARS[c.id].side === role);
  for (const c of mine) {
    const p = positions[c.id];
    if (!isCell(p) || !R.canSetChar(test, c.id, p)) return fail(R.CHARS[c.id].name + ' の位置が正しくありません');
    c.pos = { x: p.x, y: p.y };
  }
  if (role === 'demon') {
    for (const { pos, type } of traps) {
      const legal = isCell(pos) && ['hole', 'encounter', 'talk', 'dummy'].includes(type) && !test.traps[R.key(pos)] &&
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
  // time は画面の時間帯。両陣営が動くのは夜、勇者が動くのは昼
  const turn = state.turn;
  const frames = [{ turn, time: 'night', text: turn + 'ターン目の夜。勇者はテントで眠っている', cells: [], view: viewFor(state, 'public') }];
  // 盤を変えずに、時間帯だけが移る場面
  const sky = (time, text, view) => frames.push({ turn, time, text, cells: [], view });
  let dawned = false;
  const events = R.resolve(state, match.plans, random, (event, now) => {
    if (event.day && !dawned) {
      dawned = true;
      sky('dawn', '白々と夜が明ける。NPCたちは岩の張りぼてに隠れ、勇者が目を覚ました', frames[frames.length - 1].view);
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
  match.frames = frames;
  match.turns.push({
    turn, plans: { npc: match.plans.npc.ops, demon: match.plans.demon.ops },
    log: frames.slice(1).map((f) => f.text), after: { ...snapshot(state), winner: state.winner || null }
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
  if (match.state.phase === 'end') view.trapHistory = match.trapHistory.slice();
  return view;
}

// 記録用の盤の写し。座標は "x,y" にそろえる
const at = (p) => p.x + ',' + p.y;
function snapshot(state) {
  return {
    hp: state.hp,
    hero: at(state.hero.pos),
    // 休みのキャラは末尾に * を付ける
    chars: state.chars.map((c) => c.id + '@' + at(c.pos) + (c.rest ? '*' : '')),
    walls: Object.entries(state.walls || {}).map(([k, v]) => k + ':' + (v.side || v)),
    items: Object.entries(state.items || {}).map(([k, v]) => k + ':' + (v.type || v))
  };
}

// 記録を短い JSON にして返す。座標は "x,y"、1 ターンを 1 行にする。伏せた罠も入るので、決着してから使う。
export function exportRecord(match) {
  const cell = (v) => {
    if (Array.isArray(v)) return v.map(cell);
    if (v && typeof v === 'object') {
      if (Number.isInteger(v.x) && Number.isInteger(v.y) && Object.keys(v).length === 2) return at(v);
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cell(x)]));
    }
    return v;
  };
  const { state } = match;
  const head = {
    game: 'while-the-hero-sleeps', turn: state.turn, phase: state.phase, winner: state.winner || null,
    setups: ROLES.map((role) => {
      const s = match.setups[role];
      const out = { role, chars: s.chars.map((c) => c.id + '@' + at(c.pos)) };
      if (role === 'demon') out.traps = Object.entries(s.traps).map(([k, t]) => k + ':' + t);
      return out;
    })
  };
  const lines = match.turns.map((t) => '  ' + JSON.stringify(cell(t)));
  const top = JSON.stringify(head).slice(0, -1);
  return top + ',\n "turns": [\n' + lines.join(',\n') + '\n ]}';
}
