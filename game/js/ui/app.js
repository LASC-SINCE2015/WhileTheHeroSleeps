// 画面の切り替え。いまは 1 台の端末を 2 人で交互に使う。
// 試合の中身は match.js が持ち、画面には getView / viewFor の結果だけを渡す。
import * as R from '../core/rules.js';
import { createMatch, submitSetup, submitPlan, getView } from '../core/match.js';
import { viewFor } from '../core/view.js';
import { CONFIG } from '../config.js';
import { $, button, has } from './dom.js';
import { boardHtml, legendHtml } from './board.js';
import { createPlanner } from './planner.js';
import { pieceImg, cutinSrc, preload } from './art.js';

const root = $('#app');
let match = null;
// いまの画面。{ render(), onCell?(p), onAct?(act, data), start?(), dispose?() }
let screen = null;

function show(next) {
  if (screen && screen.dispose) screen.dispose();
  screen = next;
  render();
  window.scrollTo(0, 0);
  if (screen.start) screen.start();
}

const render = () => { root.innerHTML = screen.render(); };

function header(view) {
  const level = view.hp <= 30 ? 'low' : view.hp <= 50 ? 'mid' : '';
  return '<header class="status"><div class="hpbar"><div class="hpfill ' + level + '" style="width:' + view.hp + '%"></div>' +
    '<span>勇者のHP ' + view.hp + '</span></div><div class="turn">' + view.turn + ' / ' + R.DRAW_TURN + 'ターン' +
    '<small>回数回復まで' + (R.RECHARGE_EVERY - ((view.turn - 1) % R.RECHARGE_EVERY)) + '・ルル復活' + (view.reviveUsed ? '済' : '可') + '</small></div></header>';
}

// ---- タイトル ----
function titleScreen() {
  return {
    render: () => '<section class="center title"><h1>勇者が<br>寝たあとで</h1>' +
      '<p>電源を切ったあとのRPGで、NPCと魔王軍が勇者を奪い合う。</p>' +
      '<div class="lineup">' + ['mina', 'rico', 'lulu', 'hero', 'dogma', 'mimic', 'velg']
        .map((id) => pieceImg(id, id === 'hero' ? '勇者' : R.CHARS[id].name)).join('') + '</div>' +
      button('new', '2人で対戦する', { cls: 'big main' }) +
      '<p class="note">いまは1台の端末を交互に使います。キャラは固定です。<br>NPC側：ミナ・リコ・ルル／魔王軍：ドグマ・ミミック・ヴェルグ</p>' +
      '<p class="version">ver ' + CONFIG.VERSION + '</p></section>',
    onAct: () => {
      match = createMatch();
      handoff('demon', '開始前の準備をします。', () => show(setupScreen('demon')));
    }
  };
}

// 端末を渡す画面。相手の情報が見えないように、間に必ずはさむ
function handoff(role, message, next) {
  show({
    render: () => '<section class="center handoff ' + role + '"><p>端末を渡してください</p><h2>' + R.SIDE_NAME[role] + 'の番</h2>' +
      '<p>' + message + '</p>' + button('ready', R.SIDE_NAME[role] + 'です。はじめる', { cls: 'big main' }) +
      '<p class="note">相手は画面を見ないでください</p></section>',
    onAct: next
  });
}

// ---- 準備 ----
function setupScreen(role) {
  const base = R.newGame();
  const draft = R.newGame();
  const mine = draft.chars.filter((c) => R.CHARS[c.id].side === role);
  draft.chars = mine;
  if (role === 'npc') draft.traps = {};
  let tool = role === 'demon' ? 'hole' : 'char';
  let selected = null;
  let notice = '';

  return {
    render() {
      const marks = { option: [] };
      if (tool === 'char' && selected) {
        for (let y = 0; y < R.SIZE; y++) {
          for (let x = 0; x < R.SIZE; x++) if (R.canSetChar(draft, selected, { x, y })) marks.option.push({ x, y });
        }
      }
      const board = viewFor({ ...base, chars: mine, traps: draft.traps, phase: 'play', turn: 1 }, role);
      board.sense = {};
      let html = '<h2 class="side ' + role + '">' + R.SIDE_NAME[role] + 'の準備</h2>';
      html += '<div class="board">' + boardHtml(board, { marks, selected }) + '</div>';
      html += '<p class="hint">' + (role === 'demon' ? '罠を選んでマスをタップ（もう一度で取り消し）。キャラは8〜10段目で動かせます。'
        : 'キャラを選んで、1〜3段目の緑のマスをタップすると移動できます。このままでも始められます。') + '</p>';
      if (notice) html += '<p class="hint warn">' + notice + '</p>';
      if (role === 'demon') {
        html += '<p><b>罠ポイント ' + R.trapCost(draft) + ' / ' + R.TRAP_POINTS + '</b></p><div class="actions">';
        for (const t of ['hole', 'encounter', 'talk', 'dummy']) {
          html += button('tool', R.TRAPS[t].name + '<small>' + R.TRAPS[t].cost + 'ポイント</small>', { data: { tool: t }, cls: tool === t ? 'on' : '' });
        }
        html += button('random', 'おまかせ') + button('clear', '全部消す') + '</div>';
      }
      html += '<div class="tabs">' + mine.map((c) => button('place', pieceImg(c.id, '') + R.CHARS[c.id].name, {
        data: { id: c.id }, cls: role + (tool === 'char' && selected === c.id ? ' on' : '')
      })).join('') + '</div>';
      return html + button('done', '準備できた', { cls: 'big main' }) + legendHtml();
    },
    onCell(p) {
      notice = '';
      const here = R.charAt(draft, p);
      if (here) { tool = 'char'; selected = here.id; }
      else if (tool === 'char') {
        if (selected && R.canSetChar(draft, selected, p)) { R.charById(draft, selected).pos = p; selected = null; }
      } else if (!R.toggleSetupTrap(draft, p, tool)) notice = 'そこには置けないか、罠ポイントが足りません';
    },
    onAct(act, data) {
      notice = '';
      if (act === 'tool') { tool = data.tool; selected = null; }
      else if (act === 'random') R.randomTraps(draft);
      else if (act === 'clear') draft.traps = {};
      else if (act === 'place') { tool = 'char'; selected = data.id; }
      else if (act === 'done') {
        const positions = Object.fromEntries(mine.map((c) => [c.id, c.pos]));
        const traps = Object.entries(draft.traps).map(([k, type]) => ({ pos: R.parseKey(k), type }));
        const result = submitSetup(match, role, { positions, traps });
        if (!result.ok) notice = result.error;
        else if (role === 'demon') { handoff('npc', 'キャラの位置を決めます。', () => show(setupScreen('npc'))); return false; }
        else { planTurn('npc'); return false; }
      }
      return true;
    }
  };
}

// ---- 作戦 ----
function planTurn(role) {
  handoff(role, match.state.turn + 'ターン目の作戦を立てます。', () => {
    const view = getView(match, role);
    const planner = createPlanner(view, role);
    let confirming = false;
    show({
      render: () => header(view) + '<h2 class="side ' + role + '">' + R.SIDE_NAME[role] + 'の作戦</h2>' + planner.html(),
      onCell: (p) => { confirming = false; planner.onCell(p); },
      onAct(act, data) {
        if (act !== 'submit') { confirming = false; planner.onAct(act, data); return true; }
        // 決めていないものがあるときは、もう一度押すと決定する
        if (planner.undecided() && !confirming) {
          confirming = true;
          planner.setNotice('未指定があります。このまま決定するなら、もう一度「決定」を押してください。');
          return true;
        }
        const result = submitPlan(match, role, planner.ops());
        if (!result.ok) { planner.setNotice(result.error); return true; }
        if (!result.resolved) planTurn('demon');
        else show(playbackScreen(match.frames));
        return false;
      }
    });
  });
}

// 少し間を置いて、出来事を 1 つずつ自動で進める。最後で止まり、次へ進むのはボタンを押してから。
function playbackScreen(frames) {
  let index = 0;
  let paused = false;
  let timer = null;
  const last = () => index === frames.length - 1;
  const cutinOf = (frame) => (frame.cutin ? cutinSrc(frame.cutin) : null);

  const stop = () => {
    clearTimeout(timer);
    timer = null;
  };
  // 最初の画面は、2 人が画面を見る準備ができるように長めに待つ
  const schedule = () => {
    stop();
    if (paused || last()) return;
    timer = setTimeout(() => {
      index++;
      render();
      scrollLog();
      schedule();
    }, index === 0 ? CONFIG.PLAYBACK_FIRST_MS : cutinOf(frames[index]) ? CONFIG.PLAYBACK_CUTIN_MS : CONFIG.PLAYBACK_STEP_MS);
  };
  // 記録は、いちばん新しい行が見えるようにする
  const scrollLog = () => {
    const log = $('.log');
    if (log) log.scrollTop = log.scrollHeight;
  };

  return {
    render() {
      const frame = frames[index];
      let html = header(frame.view);
      html += '<div class="stage"><div class="board">' + boardHtml(frame.view, { flash: frame.cells }) + '</div>';
      // 能力の絵は盤に重ねて出し、少したつと消える
      if (cutinOf(frame)) {
        html += '<figure class="cutin ' + R.CHARS[frame.cutin].side + '"><img src="' + cutinOf(frame) + '" alt="">' +
          '<figcaption>' + R.CHARS[frame.cutin].name + '</figcaption></figure>';
      }
      html += '</div>';
      html += '<p class="event" aria-live="polite">' + (index === 0 ? '2人の作戦がそろいました。一緒に画面を見てください。' : frame.text) + '</p>';
      if (last()) {
        html += button('after', match.state.phase === 'end' ? '決着！' : '次のターンへ', { cls: 'big main' });
      } else {
        html += '<div class="actions two">' + button('pause', paused ? '再開する' : '一時停止', { cls: paused ? 'main' : '' }) +
          button('skip', '最後まで飛ばす') + '</div>';
      }
      return html + '<ol class="log">' + frames.slice(1, index + 1).map((f) => '<li>' + f.text + '</li>').join('') + '</ol>';
    },
    start: schedule,
    dispose: stop,
    onAct(act) {
      if (act === 'pause') {
        paused = !paused;
        schedule();
      } else if (act === 'skip') {
        index = frames.length - 1;
        stop();
      } else if (match.state.phase === 'end') { show(endScreen()); return false; }
      else { planTurn('npc'); return false; }
      render();
      scrollLog();
      return false;
    }
  };
}

// ---- 決着と答え合わせ ----
function endScreen() {
  const view = getView(match, 'public');
  const title = view.winner === 'draw' ? '引き分け' : R.SIDE_NAME[view.winner] + 'の勝ち';
  const line = { npc: '朝、勇者はアイテムを見つけて「お、ラッキー」。', demon: '勇者はまた全滅した。でも、すぐコンティニューしてくる。', draw: '夜が明けた。決着は、また今度。' }[view.winner];
  // 伏せられた罠を、置かれたマスごとにまとめる。数字は伏せたターン（0 は開始前）
  const history = new Map();
  for (const t of view.trapHistory) history.set(t.k, (history.get(t.k) || '') + R.TRAPS[t.type].mark + t.turn);
  return {
    render: () => '<section class="end"><h2>' + title + '</h2><p>' + line + '</p><h3>答え合わせ</h3>' +
      '<p class="note">伏せられた罠の全部です。文字の右の数字は伏せたターン（0は開始前）。</p>' +
      '<div class="board">' + boardHtml({ ...view, traps: {}, snares: [] }, { history }) + '</div>' +
      '<details><summary>できごとの記録</summary><ol class="log">' + view.log.map((e) => '<li>[' + e.turn + '] ' + e.text + '</li>').join('') + '</ol></details>' +
      button('title', 'タイトルへ', { cls: 'big main' }) + '</section>',
    onAct: () => { match = null; show(titleScreen()); return false; }
  };
}

root.addEventListener('click', (e) => {
  const target = e.target.closest('button');
  if (!target || target.disabled) return;
  const current = screen;
  if (target.classList.contains('cell')) {
    if (!current.onCell) return;
    const p = { x: Number(target.dataset.x), y: Number(target.dataset.y) };
    current.onCell(p);
    render();
  } else if (target.dataset.act) {
    // 画面を切り替えたときは、描き直さない
    if (current.onAct(target.dataset.act, target.dataset) !== false && screen === current) render();
  }
});

// 対戦中に閉じると試合が消えるので、確認する
window.addEventListener('beforeunload', (e) => {
  if (match && match.state.phase === 'play') e.preventDefault();
});

preload();
show(titleScreen());
