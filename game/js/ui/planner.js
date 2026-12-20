// 1 つの陣営の作戦を組み立てる。受け取るのは、その陣営の view だけ。
import * as R from '../core/rules.js';
import { button, has } from './dom.js';
import { boardHtml, ROUTE_MARKS, legendHtml } from './board.js';
import { pieceImg } from './art.js';

export function createPlanner(view, role) {
  let ops = [];
  const stay = {};
  let noAbility = false;
  let selected = null;
  let mode = null;
  let warpWho = null;
  // 荷運びで選んだ、運ぶ物のマス
  let haulFrom = null;
  let notice = '';
  // 直前のタップで歩いたコマ。画面を描き直したあとに 1 回だけ歩かせる
  let walks = null;

  const team = view.chars.filter((c) => R.CHARS[c.id].side === role);
  const boardAfter = (list) => R.preview(view, role, list);
  const moveIndex = (id) => ops.findIndex((op) => op.type === 'move' && op.id === id);
  const abilityIndex = () => ops.findIndex((op) => op.type === 'ability');
  const ability = () => (abilityIndex() >= 0 ? ops[abilityIndex()].action : null);
  const movePath = (id) => (moveIndex(id) >= 0 ? ops[moveIndex(id)].path : []);
  const beforeMove = (id) => boardAfter(moveIndex(id) < 0 ? ops : ops.slice(0, moveIndex(id)));
  const beforeAbility = () => boardAfter(ops.filter((op) => op.type !== 'ability'));
  const cannotMove = (c) => c.rest || c.rooted || c.confused;
  const isHaul = (id) => mode === 'support' && R.CHARS[id].support?.act === 'haul';
  // ワープで飛ばされるキャラは、移動を決めていなくてもよい
  const warped = (id) => Boolean(ability()) && ability().kind === 'warp' && ability().target === id;
  const moveDecided = (c) => cannotMove(c) || Boolean(stay[c.id]) || moveIndex(c.id) >= 0 || warped(c.id);
  const abilityDecided = () => Boolean(ability()) || noAbility;
  const undecided = () => team.filter((c) => !moveDecided(c)).length + (abilityDecided() ? 0 : 1);

  function pickMode(id, next) {
    selected = id;
    mode = next;
    warpWho = null;
    haulFrom = null;
  }

  const select = (id) => pickMode(id, cannotMove(R.charById(view, id)) || moveIndex(id) >= 0 ? null : 'move');

  const remove = (test) => { ops = ops.filter((op, i) => !test(op, i)); };

  // 順番や移動を変えて指定できなくなった行動は取り消す
  function revalidate() {
    const result = R.validateOps(view, role, ops);
    if (!result.dropped.length) return;
    notice = result.dropped.map(opText).join('、') + ' は、この順番や位置では指定できないので取り消しました。';
    ops = result.ops;
  }

  function actionText(a) {
    const info = R.CHARS[a.actor];
    if (a.kind === 'warp') return info.name + '：' + R.CHARS[a.target].name + ' をワープ';
    if (a.kind === 'snare') return info.name + '：足止め縄を仕掛ける';
    if (a.kind === 'wall') return info.name + '：壁を作る';
    if (a.kind === 'support' && info.support.act === 'haul') return info.name + '：' + info.support.label;
    const what = a.kind === 'support' ? info.support.label : info.interfere.label;
    return info.name + '：' + what + (a.target ? ' → ' + R.CHARS[a.target].name : '');
  }

  const opText = (op) => (op.type === 'move' ? R.CHARS[op.id].name + '：移動（' + op.path.length + '歩）' : actionText(op.action));

  function clickable() {
    if (!selected || !mode) return {};
    if (mode === 'move') return { option: R.stepOptions(beforeMove(selected), selected, movePath(selected)) };
    const board = beforeAbility();
    if (mode === 'warp' && !warpWho) return { target: team.map((c) => R.charById(board, c.id).pos) };
    if (isHaul(selected) && haulFrom) return { target: R.haulDestinations(board, R.charById(board, selected).pos, haulFrom) };
    return { target: R.targetCells(board, selected, mode) };
  }

  function setAbility(action) {
    ops = ops.filter((op) => op.type !== 'ability').concat({ type: 'ability', action });
    noAbility = false;
    pickMode(selected, null);
    revalidate();
  }

  function onCell(p) {
    notice = '';
    const marks = clickable();
    const here = R.charAt(boardAfter(ops), p);
    if (mode === 'move' && has(marks.option, p)) {
      walks = [{ id: selected, path: [{ ...R.charById(boardAfter(ops), selected).pos }, p] }];
      if (moveIndex(selected) < 0) ops.push({ type: 'move', id: selected, path: [p] });
      else movePath(selected).push(p);
      delete stay[selected];
      revalidate();
    } else if (mode === 'warp' && has(marks.target || [], p)) {
      if (!warpWho) warpWho = R.charAt(beforeAbility(), p).id;
      else setAbility({ actor: selected, kind: 'warp', target: warpWho, cell: p });
    } else if (isHaul(selected) && has(marks.target || [], p)) {
      if (!haulFrom) haulFrom = p;
      else setAbility({ actor: selected, kind: 'support', cell: haulFrom, to: p });
    } else if (mode && mode !== 'move' && has(marks.target || [], p)) {
      const action = { actor: selected, kind: mode };
      if (mode === 'interfere') action.target = R.charAt(beforeAbility(), p).id;
      else action.cell = p;
      setAbility(action);
    } else if (here && R.CHARS[here.id].side === role) select(here.id);
  }

  function onAct(act, data) {
    notice = '';
    if (act === 'char') select(data.id);
    else if (act === 'move') {
      remove((op) => op.type === 'move' && op.id === selected);
      delete stay[selected];
      revalidate();
      pickMode(selected, 'move');
    } else if (act === 'stay') {
      remove((op) => op.type === 'move' && op.id === selected);
      stay[selected] = true;
      revalidate();
      pickMode(selected, null);
    } else if (['support', 'interfere', 'snare', 'wall', 'warp'].includes(act)) {
      remove((op) => op.type === 'ability');
      revalidate();
      pickMode(selected, act);
    } else if (act === 'noability') {
      remove((op) => op.type === 'ability');
      noAbility = true;
      revalidate();
    } else if (act === 'opdel') {
      remove((op, i) => i === Number(data.index));
      mode = null;
      revalidate();
    } else if (act === 'opup') {
      const i = Number(data.index);
      [ops[i - 1], ops[i]] = [ops[i], ops[i - 1]];
      mode = null;
      revalidate();
    }
  }

  function hint() {
    if (!selected) return 'キャラを選んでください。行動は操作した順に実行されます。';
    const name = R.CHARS[selected].name;
    if (mode === 'move') return name + '：緑のマスを1歩ずつタップ（最大' + R.moveLimit(R.charById(view, selected)) + '歩）';
    if (mode === 'warp') return warpWho ? R.CHARS[warpWho].name + ' の行き先をタップ' : 'ワープさせる味方をタップ';
    if (isHaul(selected)) return haulFrom ? 'ずらす先をタップ' : '運ぶ物のマスをタップ';
    const spec = R.CHARS[selected].interfere;
    if (mode === 'interfere' && spec?.ally) return '味方をタップ';
    if (mode === 'interfere' && role === 'demon') {
      return '相手をタップ。NPCは先に動くので、そのとき' + (R.reach(selected) > 1 ? R.reach(selected) + 'マス以内' : '隣') + 'にいないと不発です';
    }
    if (mode === 'interfere') return '相手をタップ';
    if (mode) return name + '：橙のマスをタップ';
    return name + '：することを選んでください';
  }

  // 魔王軍の能力は、NPC が動いたあとに実行される。相手の動き次第で不発になりそうなときに知らせる
  function riskText() {
    const a = role === 'demon' ? ability() : null;
    if (!a) return '';
    const npcs = view.chars.filter((c) => R.CHARS[c.id].side === 'npc');
    if (a.kind === 'interfere' && a.target) return '相手が動くと、隣にいなくなって不発になることがあります。';
    const reach = a.cell && npcs.some((c) => !c.rest && !c.rooted && R.dist(c.pos, a.cell) <= R.CHARS[c.id].move);
    return reach ? '指定したマスは、NPCが先に動いて入ってくると、置けずに不発になります。' : '';
  }

  function actionsHtml() {
    if (!selected) return '';
    const c = R.charById(view, selected);
    const info = R.CHARS[c.id];
    const on = (m) => (mode === m ? 'on' : '');
    let html = '';
    if (c.rest) return '<p class="note">このターンは休み（' + c.restReason + '）</p>';
    if (c.rooted) html += '<p class="note">このターンは移動できない（' + c.restReason + '）</p>';
    if (c.frog) html += '<p class="note">カエルになっている。能力も足止め縄も使えず、移動は1マスまで</p>';
    if (c.confused) html += '<p class="note">混乱している。このターンはランダムに歩く</p>';
    if (info.passive) html += '<p class="note"><span class="tag auto">自動</span> ' + info.passive + '</p>';
    // 能力の説明
    const about = [info.support && info.support.note && '<b>' + info.support.label + '</b>（勇者へ）：' + info.support.note,
      info.interfere && info.interfere.note && '<b>' + info.interfere.label + '</b>（' + (info.interfere.ally ? '味方へ' : '相手へ') + '）：' + info.interfere.note].filter(Boolean);
    if (about.length) html += '<p class="note">' + about.join('<br>') + '</p>';
    html += '<div class="actions">';
    html += button('move', moveIndex(c.id) >= 0 ? '移動し直す' : '移動', { cls: on('move'), disabled: c.rooted || c.confused });
    html += button('stay', 'その場に残る', { cls: stay[c.id] ? 'on' : '', disabled: c.rooted || c.confused });
    if (info.support) html += button('support', info.support.label + '<small>残り' + c.uses + '</small>', { cls: on('support'), disabled: c.frog || !R.canSupport(c) || !R.targetCells(beforeAbility(), c.id, 'support').length });
    if (info.interfere) {
      const noTarget = !R.targetCells(beforeAbility(), c.id, 'interfere').length;
      html += button('interfere', info.interfere.label + '<small>' + (noTarget ? '対象なし' : info.interfere.ally ? '味方へ' : '相手へ') + '</small>', { cls: on('interfere'), disabled: c.frog || noTarget });
    }
    if (role === 'npc') html += button('snare', '足止め縄<small>回数無限</small>', { cls: on('snare'), disabled: c.frog });
    if (info.wall) html += button('wall', info.wall.label + '<small>残り' + c.wall + '</small>', { cls: on('wall'), disabled: c.frog || c.wall <= 0 });
    if (info.warp) html += button('warp', info.warp.label + '<small>残り' + c.warp + '</small>', { cls: on('warp'), disabled: c.frog || c.warp <= 0 });
    return html + '</div>';
  }

  function html() {
    const shown = boardAfter(ops);
    // 魔王軍の番は、この作戦で伏せる罠も表示する。NPC側には見つけた罠だけを表示する
    if (role === 'npc') shown.traps = view.traps;
    const forecast = R.forecast(boardAfter(ops), ROUTE_MARKS.length);
    const orders = {};
    ops.forEach((op, i) => { if (op.type === 'move') orders[op.id] = i + 1; });
    const action = ability();

    let text = forecast.note || (forecast.type === 'wait' ? '道がふさがれて動けない' : '目標は' + forecast.target.name);
    if (forecast.route.length) text += '（進路は盤の ' + ROUTE_MARKS.slice(0, forecast.route.length).join('') + '）';

    let out = '<p class="forecast"><b>勇者の予報</b> ' + text + '</p>';
    out += '<div class="board time-night">' + boardHtml(shown, {
      time: 'night',
      base: view,
      marks: clickable(),
      path: mode === 'move' ? movePath(selected) : [],
      orders,
      // 相手を指定する干渉は、相手のいるマスに番号を出す
      pick: action ? { cell: action.cell || R.charById(shown, action.target).pos, order: abilityIndex() + 1 } : null,
      forecast,
      selected: warpWho || selected,
      haulFrom,
      todo: team.filter((c) => !moveDecided(c)).map((c) => c.id)
    }) + '</div>';
    out += '<p class="hint">' + hint() + '</p>';
    if (notice) out += '<p class="hint warn">' + notice + '</p>';
    if (riskText()) out += '<p class="hint warn">⚠ ' + riskText() + '</p>';

    out += '<div class="tabs">' + team.map((c) => {
      const state = c.rest ? '休み' : warped(c.id) && moveIndex(c.id) < 0 ? 'ワープ' : moveDecided(c) ? '決定' : '未指定';
      return button('char', pieceImg(c.id, '') + R.CHARS[c.id].name + '<small>' + state + (role === 'npc' ? '・!' + view.sense[c.id] : '') + '</small>', {
        data: { id: c.id }, cls: role + (selected === c.id ? ' on' : '') + (moveDecided(c) ? '' : ' todo')
      });
    }).join('') + '</div>';
    out += actionsHtml();

    out += '<div class="orderbox' + (abilityDecided() ? '' : ' todo') + '"><b>行動の順番</b>';
    if (ops.length) {
      out += '<ol>' + ops.map((op, i) => '<li><span class="order inline' + (op.type === 'ability' ? ' ability' : '') + '">' + (i + 1) +
        '</span><span class="optext">' + opText(op) + '</span>' + button('opup', '▲', { data: { index: i }, cls: 'small', disabled: i === 0 }) +
        button('opdel', '✕', { data: { index: i }, cls: 'small' }) + '</li>').join('') + '</ol>';
    } else out += '<p class="note">操作した順に並びます</p>';
    out += '<p class="note">能力は陣営で1つ：' + (action ? '指定済み' : noAbility ? '使わない' : '<span class="tag todo">未指定</span>') + ' ' +
      button('noability', '使わない', { cls: 'small' + (noAbility ? ' on' : '') }) + '</p></div>';

    const rest = undecided();
    out += button('submit', 'この作戦で決定' + (rest ? '（未指定' + rest + '件）' : ''), { cls: 'big ' + (rest ? 'pending' : 'main') });
    return out + legendHtml();
  }

  return {
    html,
    onCell,
    onAct,
    ops: () => ops,
    takeWalks: () => {
      const result = walks;
      walks = null;
      return result;
    },
    undecided,
    setNotice: (text) => { notice = text; }
  };
}
