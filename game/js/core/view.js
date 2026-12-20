// 陣営ごとに「見てよい情報」だけを取り出す。画面には、必ずこの結果だけを渡す。
//   role: 'npc' / 'demon' / 'public'（結果の画面など、2 人で一緒に見る場面）
import { CHARS, sense, parseKey } from './rules.js';

const clone = (value) => JSON.parse(JSON.stringify(value));

export function viewFor(state, role) {
  const view = clone(state);
  view.role = role;
  view.sense = {};
  if (state.phase === 'end') return view;

  // 勇者向けの罠：魔王軍は全部、ほかは見つかったものだけ
  if (role !== 'demon') {
    for (const k of Object.keys(view.traps)) if (!view.revealed.includes(k)) delete view.traps[k];
  }
  // 足止め縄と予言：NPC 側だけ
  if (role !== 'npc') {
    view.snares = [];
    view.hero.prophecy = null;
  }
  // 「！」の数：NPC 側だけ。場所は分からないので、数だけを渡す
  if (role === 'npc') {
    for (const c of state.chars) if (CHARS[c.id].side === 'npc') view.sense[c.id] = sense(state, c.id);
  }
  // 準備の段階では、相手の置き方を見せない
  if (state.phase === 'setup') {
    view.chars = view.chars.filter((c) => CHARS[c.id].side === role);
    if (role !== 'demon') view.traps = {};
  }
  return view;
}

export const trapList = (traps) => Object.entries(traps).map(([k, type]) => ({ pos: parseKey(k), type }));
