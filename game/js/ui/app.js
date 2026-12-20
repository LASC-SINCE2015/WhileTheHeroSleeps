// 画面の切り替え。1 人で CPU と遊ぶか、1 台の端末を 2 人で交互に使う。
// 試合の中身は match.js が持ち、画面には getView / viewFor の結果だけを渡す。
import * as R from '../core/rules.js';
import { createMatch, submitSetup, submitPlan, getView, exportRecord, summarizeMatch } from '../core/match.js';
import { viewFor } from '../core/view.js';
import { createCpu } from '../core/cpu.js';
import { CONFIG } from '../config.js';
import { $, button, has } from './dom.js';
import { boardHtml, legendHtml } from './board.js';
import { createPlanner } from './planner.js';
import { walkPieces } from './walk.js';
import { icon } from './icons.js';
import { pieceImg, cutinSrc, preload } from './art.js';

const root = $('#app');
let match = null;
// 1 人で遊ぶときの相手。2 人で遊ぶときは null
let cpu = null;
const other = (role) => (role === 'npc' ? 'demon' : 'npc');
// いまの画面。{ render(), time?(), onCell?(p), afterCell?(), onAct?(act, data), start?(), dispose?() }
let screen = null;

function show(next) {
  if (screen && screen.dispose) screen.dispose();
  screen = next;
  render();
  window.scrollTo(0, 0);
  if (screen.start) screen.start();
}

// 背景の空は、画面の時間帯に合わせる。指定がなければ夜
const render = () => {
  document.body.dataset.time = screen.time ? screen.time() : 'night';
  root.innerHTML = screen.render();
};

function header(view) {
  const level = view.hp <= 30 ? 'low' : view.hp <= 50 ? 'mid' : '';
  return '<header class="status"><div class="hpbar"><div class="hpfill ' + level + '" style="width:' + view.hp + '%"></div>' +
    '<span>勇者のHP ' + view.hp + '</span></div><div class="turn">' + view.turn + ' / ' + R.DRAW_TURN + 'ターン' +
    '<small>回数回復まで' + (R.RECHARGE_EVERY - ((view.turn - 1) % R.RECHARGE_EVERY)) +
    (view.chars.some((c) => c.id === 'lulu') ? '・セーブ' + (view.hero.save ? 'あり' : 'なし') : '') + '</small></div>' +
    button('record', '記録', { cls: 'record' }) + '</header>';
}

// ---- タイトル ----
function titleScreen() {
  const solo = (role, text) => button('solo', R.SIDE_NAME[role] + 'で遊ぶ<small>' + text + '</small>', { data: { role }, cls: 'big side-pick ' + role });
  return {
    render: () => '<section class="center title"><h1>勇者が<br>寝たあとで</h1>' +
      '<p>電源を切ったあとのRPGで、NPCと魔王軍が勇者を奪い合う。</p>' +
      '<div class="lineup">' + ['mina', 'rico', 'lulu', 'hero', 'dogma', 'mimic', 'velg']
        .map((id) => pieceImg(id, id === 'hero' ? '勇者' : R.CHARS[id].name)).join('') + '</div>' +
      '<details class="legend howto"' + (seen() ? '' : ' open') + '><summary>遊び方（30秒）</summary><ul>' +
      '<li>勇者は自分では動けない。毎ターン1マス、<b>視界5マス以内で一番近い「光るもの」</b>（回復弁当・宝箱・セーブの光・扉）へ勝手に歩く。何もなければ扉へ向かう</li>' +
      '<li>NPC側の勝ち：勇者が扉に着く。魔王軍の勝ち：勇者のHPが0になる。40ターンで引き分け</li>' +
      '<li>毎ターン、両陣営が同時に作戦を立てる。NPC側が先に動き、魔王軍はそのあとに動く</li>' +
      '<li>NPC側は回復や宝箱で釣って扉へ導く。魔王軍は伏せた罠や偽の宝箱で削る</li>' +
      '<li>試合の前に、各陣営6人から3人を選ぶ</li></ul></details>' +
      '<h2>1人で遊ぶ（相手はCPU）</h2>' + solo('npc', '勇者を扉まで届ける') +
      solo('demon', '勇者のHPを0にする') +
      '<h2>2人で遊ぶ</h2>' + button('new', '2人で対戦する<small>1台の端末を交互に使います</small>', { cls: 'big main' }) +
      '<p class="version">ver ' + CONFIG.VERSION + '</p></section>',
    onAct: (act, data) => {
      markSeen();
      if (act === 'solo') {
        const role = data.role;
        cpu = createCpu(other(role));
        show(pickScreen(role, (mine) => {
          const lineup = { [role]: mine, [cpu.role]: cpu.pick() };
          match = createMatch(lineup);
          submitSetup(match, cpu.role, cpu.setup(match.lineup));
          show(revealScreen(() => show(setupScreen(role))));
        }));
      } else {
        cpu = null;
        handoff('demon', '試合に出る3人を選びます。', () => show(pickScreen('demon', (demon) => {
          handoff('npc', '試合に出る3人を選びます。', () => show(pickScreen('npc', (npc) => {
            match = createMatch({ npc, demon });
            show(revealScreen(() => handoff('demon', '開始前の準備をします。', () => show(setupScreen('demon')))));
          })));
        })));
      }
      return false;
    }
  };
}

// 遊び方の説明は、はじめて遊ぶときだけ開いておく
const seen = () => { try { return localStorage.getItem('wths-seen') === '1'; } catch (e) { return false; } };
const markSeen = () => { try { localStorage.setItem('wths-seen', '1'); } catch (e) { /* 保存できなくてもよい */ } };

// 決着した試合の要約を 1 回だけ送る。失敗しても遊ぶのには関係ない
function sendSummary() {
  if (!CONFIG.STATS_URL || !match || match.sent) return;
  const summary = summarizeMatch(match, cpu ? 'solo-' + other(cpu.role) : 'duo');
  if (!summary) return;
  match.sent = true;
  // text/plain にすると、送る前の確認（preflight）がいらない
  fetch(CONFIG.STATS_URL, { method: 'POST', body: JSON.stringify({ ...summary, version: CONFIG.VERSION }), headers: { 'Content-Type': 'text/plain' }, keepalive: true })
    .catch(() => { /* 送れなくてもよい */ });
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

// ---- 3 人選び ----
// キャラの説明のカード
function charCard(id, on) {
  const info = R.CHARS[id];
  const common = info.wall ? '壁を作る' : info.warp ? '味方をワープ' : '2マス移動';
  const line = (label, text) => (text ? '<li><b>' + label + '</b> ' + text + '</li>' : '');
  return button('pick', '<span class="face">' + pieceImg(id, info.name) + '</span><span class="name">' + info.name + '<small>' + info.title + '・' + info.attr + '</small></span>' +
    '<ul>' + line('共通', common + (info.move > 1 ? '' : '・移動1')) +
    line(info.support.label + '（' + info.support.uses + '回）', info.support.note || '') +
    line(info.interfere ? info.interfere.label : '', info.interfere ? info.interfere.note || '' : '') +
    line('自動', info.passive || '') + '</ul>', { data: { id }, cls: 'card ' + info.side + (on ? ' on' : '') });
}

function pickScreen(role, done) {
  const ids = Object.keys(R.CHARS).filter((id) => R.CHARS[id].side === role);
  let chosen = [];
  let notice = '';
  return {
    render: () => '<h2 class="side ' + role + '">' + R.SIDE_NAME[role] + 'の3人を選ぶ</h2>' +
      '<p class="hint">試合に出る3人をタップしてください（' + chosen.length + ' / ' + R.PICKS + '）。相手の顔ぶれは、2人とも決めてから見られます。</p>' +
      (notice ? '<p class="hint warn">' + notice + '</p>' : '') +
      '<div class="cards">' + ids.map((id) => charCard(id, chosen.includes(id))).join('') + '</div>' +
      '<div class="actions two">' + button('auto', 'おまかせ') + button('decide', 'この3人で決定', { cls: chosen.length === R.PICKS ? 'main' : 'pending', disabled: chosen.length !== R.PICKS }) + '</div>' +
      legendHtml(),
    onAct(act, data) {
      notice = '';
      if (act === 'pick') {
        if (chosen.includes(data.id)) chosen = chosen.filter((x) => x !== data.id);
        else if (chosen.length < R.PICKS) chosen.push(data.id);
        else notice = '選べるのは3人までです。外したいキャラをもう一度タップしてください。';
      } else if (act === 'auto') {
        const rest = ids.filter((x) => !chosen.includes(x));
        while (chosen.length < R.PICKS) chosen.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
      } else if (act === 'decide' && chosen.length === R.PICKS) {
        done(chosen.slice());
        return false;
      }
      return true;
    }
  };
}

// 両陣営の顔ぶれを、同時に見せる
function revealScreen(next) {
  const row = (role) => '<h3 class="side ' + role + '">' + R.SIDE_NAME[role] + '</h3><div class="lineup">' +
    match.lineup[role].map((id) => '<span>' + pieceImg(id, R.CHARS[id].name) + '<small>' + R.CHARS[id].name + '</small></span>').join('') + '</div>';
  return {
    render: () => '<section class="center reveal"><h2>顔ぶれ</h2>' + row('npc') + row('demon') +
      '<p class="note">' + (cpu ? '' : '2人で一緒に見てください。') + 'このあと、開始前の準備をします。</p>' +
      button('go', '準備へ進む', { cls: 'big main' }) + '</section>',
    onAct: () => { next(); return false; }
  };
}

// ---- 準備 ----
function setupScreen(role) {
  const base = R.newGame(match.lineup);
  const draft = R.newGame(match.lineup);
  const mine = draft.chars.filter((c) => R.CHARS[c.id].side === role);
  draft.chars = mine;
  if (role === 'npc') draft.traps = {};
  // 開始前に伏せる罠がないときは、キャラの位置だけを決める
  const traps = role === 'demon' && R.TRAP_POINTS > 0;
  let tool = traps ? 'hole' : 'char';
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
      html += '<div class="board time-night">' + boardHtml(board, { marks, selected, time: 'night' }) + '</div>';
      html += '<p class="hint">' + (traps ? '落とし穴を伏せるマスをタップ（もう一度で取り消し）。キャラは6〜8段目で動かせます。'
        : role === 'demon' ? 'キャラを選んで、6〜8段目の緑のマスをタップすると移動できます。このままでも始められます。'
        : 'キャラを選んで、1〜3段目の緑のマスをタップすると移動できます。このままでも始められます。') + '</p>';
      if (notice) html += '<p class="hint warn">' + notice + '</p>';
      if (traps) {
        html += '<p><b>' + R.TRAPS.hole.name + ' ' + R.trapCost(draft) + ' / ' + R.TRAP_POINTS + '</b></p><div class="actions">';
        html += button('tool', icon('hole') + R.TRAPS.hole.name + '<small>-' + R.TRAPS.hole.damage + '</small>', { data: { tool: 'hole' }, cls: tool === 'hole' ? 'on' : '' });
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
      } else if (!R.toggleSetupTrap(draft, p, tool)) notice = 'そこには置けないか、もう' + R.TRAP_POINTS + 'つ伏せています';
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
        else if (result.started) { nextTurn(); return false; }
        else if (role === 'demon') { handoff('npc', 'キャラの位置を決めます。', () => show(setupScreen('npc'))); return false; }
      }
      return true;
    }
  };
}

// ---- 作戦 ----
// 次のターンを始める。1 人のときは自分の作戦へ、2 人のときは NPC 側から
const nextTurn = () => planTurn(cpu ? other(cpu.role) : 'npc');

// CPU の作戦を先に送っておく。考える材料は CPU 側の view だけで、自分の作戦はまだ存在しない
function submitCpuPlan() {
  if (match.plans[cpu.role]) return;
  const result = submitPlan(match, cpu.role, cpu.plan(getView(match, cpu.role)));
  if (!result.ok) submitPlan(match, cpu.role, []);
}

function planTurn(role) {
  const open = () => {
    const view = getView(match, role);
    const planner = createPlanner(view, role);
    let confirming = false;
    show({
      render: () => header(view) + '<h2 class="side ' + role + '">' + R.SIDE_NAME[role] + 'の作戦</h2>' + planner.html(),
      onCell: (p) => { confirming = false; planner.onCell(p); },
      afterCell: () => walkPieces($('.board'), planner.takeWalks()),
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
  };
  if (cpu) {
    submitCpuPlan();
    open();
  } else handoff(role, match.state.turn + 'ターン目の作戦を立てます。', open);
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
    // 夜明けと日暮れは長めに見せる
    const wait = frames[index].time === 'dawn' ? CONFIG.PLAYBACK_SKY_MS
      : index === 0 ? CONFIG.PLAYBACK_FIRST_MS : cutinOf(frames[index]) ? CONFIG.PLAYBACK_CUTIN_MS : CONFIG.PLAYBACK_STEP_MS;
    timer = setTimeout(() => {
      index++;
      render();
      walkPieces($('.board'), frames[index].walks);
      scrollLog();
      schedule();
    }, wait);
  };
  // 記録は、いちばん新しい行が見えるようにする
  const scrollLog = () => {
    const log = $('.log');
    if (log) log.scrollTop = log.scrollHeight;
  };

  return {
    time: () => frames[index].time,
    render() {
      const frame = frames[index];
      let html = header(frame.view);
      html += '<div class="stage"><div class="board time-' + frame.time + '">' + boardHtml(frame.view, { flash: frame.cells, time: frame.time }) + '</div>';
      // 能力の絵は盤に重ねて出し、少したつと消える
      if (cutinOf(frame)) {
        html += '<figure class="cutin ' + R.CHARS[frame.cutin].side + '"><img src="' + cutinOf(frame) + '" alt="">' +
          '<figcaption>' + R.CHARS[frame.cutin].name + '</figcaption></figure>';
      }
      html += '</div>';
      html += '<p class="event" aria-live="polite">' + (index > 0 ? frame.text : cpu ? 'CPUの作戦とそろいました。夜の行動を始めます。' : '2人の作戦がそろいました。一緒に画面を見てください。') + '</p>';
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
      else { nextTurn(); return false; }
      render();
      scrollLog();
      return false;
    }
  };
}

// ---- 決着と答え合わせ ----
function endScreen() {
  sendSummary();
  const view = getView(match, 'public');
  const outcome = !cpu || view.winner === 'draw' ? '' : view.winner === cpu.role ? '（あなたの負け）' : '（あなたの勝ち）';
  const title = view.winner === 'draw' ? '引き分け' : R.SIDE_NAME[view.winner] + 'の勝ち';
  const line = { npc: '朝、勇者はアイテムを見つけて「お、ラッキー」。', demon: '勇者はまた全滅した。でも、すぐコンティニューしてくる。', draw: '決着は、また今度。' }[view.winner];
  // 伏せられた罠を、置かれたマスごとにまとめる。数字は伏せたターン（0 は開始前）
  const history = new Map();
  for (const t of view.trapHistory) history.set(t.k, [...(history.get(t.k) || []), t]);
  return {
    // 決着は、朝を迎えた画面で見せる
    time: () => 'day',
    render: () => '<section class="end"><h2>' + title + (outcome ? '<small>' + outcome + '</small>' : '') + '</h2><p>' + line + '</p><h3>答え合わせ</h3>' +
      '<p class="note">伏せられた罠の全部です。絵の右の数字は伏せたターン（0は開始前）。</p>' +
      '<div class="board">' + boardHtml({ ...view, traps: {}, snares: [] }, { history }) + '</div>' + snareHtml(view.snareHistory) +
      '<details><summary>できごとの記録</summary><ol class="log">' + view.log.map((e) => '<li>[' + e.turn + '] ' + e.text + '</li>').join('') + '</ol></details>' +
      '<div class="actions two">' + button('record', '記録をコピー') + button('savelog', '記録を保存') + '</div>' + button('title', 'タイトルへ', { cls: 'big main' }) + '</section>',
    onAct: () => { match = null; cpu = null; show(titleScreen()); return false; }
  };
}

// 足止め縄の答え合わせ（魔王軍には見えなかったもの）
function snareHtml(list = []) {
  if (!list.length) return '<p class="note">足止め縄は、仕掛けられませんでした。</p>';
  const hit = list.filter((x) => x.hit).length;
  return '<h3>足止め縄</h3><p class="note">魔王軍には見えなかった縄です。仕掛けた数 ' + list.length + '、かかった数 ' + hit + '。</p>' +
    '<ul class="log">' + list.map((x) => '<li>' + R.label(R.parseKey(x.k)) + '（' + x.turn + 'ターン目に仕掛け）' + (x.hit ? '：魔王軍がかかった' : '：かからず') + '</li>').join('') + '</ul>';
}

// 解析用の記録をコピーする。コピーできない端末では、選択できる欄に出す
async function copyRecord() {
  const text = exportRecord(match);
  try {
    await navigator.clipboard.writeText(text);
    window.alert('記録をコピーしました。イシューなどに貼り付けてください。');
  } catch (err) {
    window.prompt('この記録をコピーしてください', text);
  }
}

// 長い記録は貼り付けで切れることがあるので、ファイルにも保存できる
function saveRecord() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([exportRecord(match)], { type: 'application/json' }));
  a.download = 'while-the-hero-sleeps-log.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

root.addEventListener('click', (e) => {
  const target = e.target.closest('button');
  if (!target || target.disabled) return;
  if (target.dataset.act === 'record') { if (match) copyRecord(); return; }
  if (target.dataset.act === 'savelog') { if (match) saveRecord(); return; }
  const current = screen;
  if (target.classList.contains('cell')) {
    if (!current.onCell) return;
    const p = { x: Number(target.dataset.x), y: Number(target.dataset.y) };
    current.onCell(p);
    render();
    if (current.afterCell) current.afterCell();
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
