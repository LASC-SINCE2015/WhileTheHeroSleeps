// 簡易試作の画面。準備 → NPC側の作戦 → 魔王軍の作戦 → 解決 を繰り返す。
(function () {
  'use strict';
  const R = window.Rules;
  const $ = (id) => document.getElementById(id);
  const ROUTE_MARKS = ['①', '②', '③'];
  const ORDER_MARKS = ['1', '2', '3', '4'];

  let state, plans, side, selected, mode, warpWho, notice, history, setupTool, showAll;

  function reset() {
    state = R.newGame();
    history = [];
    showAll = false;
    setupTool = 'hole';
    beginTurn();
    render();
  }

  // ops は操作した順の行動。stay は「その場に残る」と決めたキャラ。noAction は「能力を使わない」と決めたか。
  const emptyPlan = () => ({ ops: [], stay: {}, noAction: false });

  function beginTurn() {
    plans = { npc: emptyPlan(), demon: emptyPlan() };
    side = 'npc';
    select(null, null);
    notice = '';
  }

  function select(id, nextMode) {
    selected = id;
    mode = nextMode;
    warpWho = null;
  }

  // 準備中は魔王軍の情報を見せる。NPC側の作戦中は、見つけていない罠を隠す。
  const trapVisible = (k) => showAll || state.phase !== 'play' || side === 'demon' || state.revealed.includes(k);
  const snareVisible = () => showAll || state.phase === 'end' || (state.phase === 'play' && side === 'npc');

  const sideChars = () => state.chars.filter((c) => R.CHARS[c.id].side === side);
  const cannotMove = (c) => c.rest || c.rooted;
  const ops = () => plans[side].ops;
  const moveIndex = (id) => ops().findIndex((op) => op.type === 'move' && op.id === id);
  const abilityIndex = () => ops().findIndex((op) => op.type === 'ability');
  const movePath = (id) => (moveIndex(id) >= 0 ? ops()[moveIndex(id)].path : []);
  const plannedAction = () => (abilityIndex() >= 0 ? ops()[abilityIndex()].action : null);
  const moveDecided = (c) => cannotMove(c) || Boolean(plans[side].stay[c.id]) || moveIndex(c.id) >= 0;
  const actionDecided = () => Boolean(plannedAction()) || plans[side].noAction;

  // いまの作戦をここまで実行した盤。作戦中でなければ本物の盤。
  const view = (list) => (state.phase === 'play' ? R.preview(state, side, list || ops()) : state);

  // 移動を選んでいるキャラの、移動を始める前の盤
  function viewBeforeMove(id) {
    const i = moveIndex(id);
    return view(i < 0 ? ops() : ops().slice(0, i));
  }

  // 能力は、順番の最後に足すものとして指定する
  const viewForAbility = () => view(ops().filter((op) => op.type !== 'ability'));

  const has = (list, p) => list.some((q) => R.same(p, q));

  // このターンの終わりに消える物は薄く表示する
  const fading = (k) => (state.phase === 'play' && state.expires[k] === state.turn ? ' fading' : '');

  // いま選んでいる操作で、クリックできるマス
  function clickable() {
    const result = { option: [], target: [] };
    if (state.phase === 'setup') {
      if (setupTool === 'char' && selected) forEachCell((p) => { if (R.canSetChar(state, selected, p)) result.option.push(p); });
      return result;
    }
    if (state.phase !== 'play' || !selected) return result;
    if (mode === 'move') result.option = R.stepOptions(viewBeforeMove(selected), selected, movePath(selected));
    else if (mode === 'warp' && !warpWho) result.target = sideChars().map((c) => R.charById(viewForAbility(), c.id).pos);
    else if (mode) result.target = R.targetCells(viewForAbility(), selected, mode);
    return result;
  }

  // 順番や移動を変えたら、指定できなくなった行動を取り消す
  function revalidate() {
    const result = R.validateOps(state, side, ops());
    if (!result.dropped.length) return;
    plans[side].ops = result.ops;
    notice = result.dropped.map(opText).join('、') + ' は、この順番や位置では指定できないので取り消しました。';
  }

  // いまの作戦のとおりになった場合の予報
  const heroForecast = () => (state.phase === 'play' ? R.forecast(view(), ROUTE_MARKS.length) : null);

  function forEachCell(fn) {
    for (let y = R.SIZE - 1; y >= 0; y--) for (let x = 0; x < R.SIZE; x++) fn({ x, y });
  }

  function cellHtml(p, ctx) {
    const k = R.key(p);
    const shown = ctx.shown;
    const cls = [];
    if (R.noEntry(p)) cls.push('noentry');
    if (state.hero.visited.includes(k)) cls.push('visited');
    if (R.same(p, R.ENTRANCE) || R.same(p, R.DOOR)) cls.push('gate');
    if (has(ctx.path, p)) cls.push('path');
    if (ctx.forecast && ctx.forecast.type !== 'wait' && R.same(ctx.forecast.target.pos, p)) cls.push('goal');
    if (has(ctx.marks.option, p)) cls.push('option');
    if (has(ctx.marks.target, p)) cls.push('target');
    if (ctx.action && ctx.action.cell && R.same(ctx.action.cell, p)) cls.push('chosen');

    const wall = R.wallAt(shown, p);
    if (wall) cls.push('wall', wall.owner);

    let inner = '';
    const c = R.charAt(shown, p);
    const item = shown.items[k];
    if (R.same(p, state.hero.pos)) inner = '<div class="token hero">勇者<br>' + state.hp + '</div>';
    else if (c) {
      const real = R.charById(state, c.id);
      const info = R.CHARS[c.id];
      const planning = state.phase === 'play' && info.side === side;
      const tokenCls = ['token', info.side];
      if (cannotMove(real)) tokenCls.push('off');
      if (selected === c.id || warpWho === c.id) tokenCls.push('selected');
      if (planning && !moveDecided(real)) tokenCls.push('todo');
      inner = '<div class="' + tokenCls.join(' ') + '">' + info.name + '<br>' + (real.rest ? '休み' : info.attr) + '</div>';
      if (planning && !moveDecided(real)) inner += '<span class="todo-badge">未</span>';
      if (planning && moveIndex(c.id) >= 0) inner += '<span class="order">' + ORDER_MARKS[moveIndex(c.id)] + '</span>';
      // 「！」は今いる位置で分かる情報なので、動かしたキャラは元のマスに出す
      if (info.side === 'npc' && state.phase === 'play' && R.same(real.pos, p)) inner += '<span class="sense">!' + R.sense(state, c.id) + '</span>';
      if (item) inner += '<span class="item under ' + item + fading(k) + '">' + R.ITEMS[item].mark + '</span>';
    } else if (item) {
      inner = '<span class="item ' + item + fading(k) + '">' + R.ITEMS[item].mark + '</span>';
    } else if (R.same(p, R.DOOR)) inner = '<span class="gatename">扉</span>';
    else if (R.same(p, R.ENTRANCE)) inner = '<span class="gatename">入口</span>';

    // 動かす前の位置
    const left = state.chars.find((x) => R.same(x.pos, p));
    if (left && (!c || c.id !== left.id) && state.phase === 'play') {
      if (!c) inner += '<span class="ghost ' + R.CHARS[left.id].side + '">' + R.CHARS[left.id].name + '</span>';
      if (R.CHARS[left.id].side === 'npc') inner += '<span class="sense">!' + R.sense(state, left.id) + '</span>';
    }

    // 罠は、魔王軍の番にはこの作戦で伏せるものも表示する
    const traps = state.phase === 'play' && side === 'demon' ? shown.traps : state.traps;
    if (traps[k] && trapVisible(k)) {
      const found = state.revealed.includes(k);
      inner += '<span class="trap' + (found ? ' found' : '') + '">' + R.TRAPS[traps[k]].mark + '</span>';
    }
    if (wall) inner += '<span class="wallname">壁</span>';
    const snares = state.phase === 'play' && side === 'npc' ? shown.snares : state.snares;
    if (snares.includes(k) && snareVisible()) inner += '<span class="snare npc">縄</span>';
    if (ctx.action && ctx.action.cell && R.same(ctx.action.cell, p)) inner += '<span class="order ability">' + ORDER_MARKS[abilityIndex()] + '</span>';
    const order = ctx.path.findIndex((q) => R.same(p, q));
    if (order >= 0) inner += '<span class="step">' + (order + 1) + '歩</span>';
    const route = ctx.forecast ? ctx.forecast.route.findIndex((q) => R.same(p, q)) : -1;
    if (route >= 0) inner += '<span class="route">' + ROUTE_MARKS[route] + '</span>';
    return '<td data-x="' + p.x + '" data-y="' + p.y + '" title="' + R.label(p) + '" class="' + cls.join(' ') + '">' + inner + '</td>';
  }

  function renderBoard(forecast) {
    const ctx = {
      forecast,
      shown: view(),
      marks: clickable(),
      path: state.phase === 'play' && selected && mode === 'move' ? movePath(selected) : [],
      action: state.phase === 'play' ? plannedAction() : null
    };
    let html = '';
    for (let y = R.SIZE - 1; y >= 0; y--) {
      html += '<tr><th>' + (y + 1) + '</th>';
      for (let x = 0; x < R.SIZE; x++) html += cellHtml({ x, y }, ctx);
      html += '</tr>';
    }
    html += '<tr><th></th>' + [...R.COLS].map((c) => '<th>' + c + '</th>').join('') + '</tr>';
    $('board').innerHTML = html;
  }

  function renderHeader(forecast) {
    $('hpfill').style.width = state.hp + '%';
    $('hpfill').className = state.hp <= 30 ? 'low' : state.hp <= 50 ? 'mid' : '';
    $('hptext').textContent = '勇者のHP ' + state.hp + ' / 100';

    let status = '準備中';
    if (state.phase !== 'setup') {
      status = state.turn + 'ターン目';
      status += ' / ' + R.DRAW_TURN + '（決着しなければ引き分け）';
      if (state.phase === 'play') {
        status += '　｜　能力の回数が戻るまで、あと' + (R.RECHARGE_EVERY - ((state.turn - 1) % R.RECHARGE_EVERY)) + 'ターン';
      }
    }
    status += '　｜　ルルの復活：' + (state.reviveUsed ? '使用済み' : '残り1回');
    $('status').textContent = status;

    let text = '';
    if (forecast) {
      if (forecast.note) text = forecast.note;
      else if (forecast.type === 'wait') text = '道がふさがれていて、次は動けない';
      else {
        text = forecast.type === 'back' ? '行き止まりなので、来た道を戻る' : '目標は' + forecast.target.name + '（' + R.label(forecast.target.pos) + '）';
      }
      if (forecast.route.length) text += '　進路：' + forecast.route.map((p, i) => ROUTE_MARKS[i] + R.label(p)).join(' → ');
      text = '勇者の予報：' + text + (ops().length ? '　※この作戦のとおりになった場合' : '');
    }
    $('forecast').textContent = text;
    $('forecast').hidden = !text;
  }

  const button = (act, text, extra = {}) => {
    const attrs = Object.entries(extra.data || {}).map(([k, v]) => ' data-' + k + '="' + v + '"').join('');
    return '<button type="button" data-act="' + act + '"' + attrs + ' class="' + (extra.cls || '') + '"' + (extra.disabled ? ' disabled' : '') + '>' + text + '</button>';
  };

  function setupPanel() {
    const used = R.trapCost(state);
    let html = '<h2>準備</h2><div class="hint">① 罠を選んで盤をクリックして伏せる（もう一度クリックで取り消し）。② 必要ならキャラの位置を変える。③「試合開始」。</div>';
    html += '<div class="card demon"><b>罠ポイント ' + used + ' / ' + R.TRAP_POINTS + '</b><div class="row">';
    for (const t of ['hole', 'encounter', 'talk', 'dummy']) {
      html += button('tool', R.TRAPS[t].name + '（' + R.TRAPS[t].cost + '）', { data: { tool: t }, cls: setupTool === t ? 'on' : '' });
    }
    html += '</div><div class="row">' + button('random', 'おまかせで伏せる') + button('clear', '全部消す') + '</div></div>';
    html += '<div class="card"><b>キャラの位置</b>（NPCは1〜3段目、魔王軍は8〜10段目）<div class="row">';
    for (const c of state.chars) {
      html += button('place', R.CHARS[c.id].name, { data: { id: c.id }, cls: setupTool === 'char' && selected === c.id ? 'on' : '' });
    }
    html += '</div></div><div class="row">' + button('start', '試合開始', { cls: 'main' }) + '</div>';
    return html;
  }

  function actionText(a) {
    const info = R.CHARS[a.actor];
    const name = info.name;
    if (a.kind === 'warp') return name + '「味方をワープ」→ ' + R.CHARS[a.target].name + ' を ' + R.label(a.cell) + ' へ';
    if (a.kind === 'snare') return name + '「キャラ罠」→ ' + R.label(a.cell);
    if (a.kind === 'wall') return name + '「壁を作る」→ ' + R.label(a.cell);
    const what = a.kind === 'support' ? info.support.label : info.interfere.label;
    return name + '「' + what + '」→ ' + (a.target ? R.CHARS[a.target].name : R.label(a.cell));
  }

  const opText = (op) => (op.type === 'move' ? R.CHARS[op.id].name + ' の移動 → ' + op.path.map(R.label).join(' → ') : actionText(op.action));

  function orderList() {
    let html = '<div class="card"><b>行動の順番</b> <span class="meta">上から順に実行します（NPC側がすべて終わってから魔王軍）</span>';
    if (!ops().length) return html + '<div class="meta">まだありません。操作した順に並びます。</div></div>';
    html += '<ol class="ops">';
    ops().forEach((op, i) => {
      html += '<li><span class="order inline' + (op.type === 'ability' ? ' ability' : '') + '">' + ORDER_MARKS[i] + '</span> ' + opText(op) + ' ' +
        button('opup', '▲', { data: { index: i }, cls: 'small', disabled: i === 0 }) +
        button('opdel', '✕', { data: { index: i }, cls: 'small' }) + '</li>';
    });
    return html + '</ol></div>';
  }

  function hintText() {
    if (!selected) return 'オレンジの「未」が付いたキャラと、能力を決めてください。操作した順に実行されます。';
    const name = R.CHARS[selected].name;
    if (mode === 'move') return name + '：緑の枠をクリックして1歩ずつ移動（最大' + R.CHARS[selected].move + '歩）。';
    if (mode === 'warp') {
      return warpWho ? name + '：' + R.CHARS[warpWho].name + ' の行き先（橙の枠。勇者から' + R.WARP_RANGE + 'マス以内）をクリック。'
        : name + '：ワープさせる味方（自分も可）をクリック。';
    }
    if (mode === 'snare') return name + '：キャラ罠を仕掛ける隣のマスをクリック。魔王軍だけがかかり、魔王軍には見えません。';
    if (mode === 'wall') return name + '：壁を作る隣のマス（橙の枠）をクリック。扉への道を完全にはふさげません。';
    if (mode === 'interfere' && R.CHARS[selected].interfere.type === 'attr') {
      return side === 'npc' ? name + '：隣の相手（橙の枠）をクリック。'
        : name + '：干渉する相手をクリック。NPC側は先に動くので、実行のときに隣にいないと不発です。';
    }
    if (mode) return name + '：橙の枠のマスをクリック。';
    return name + ' は、このターンは動けません。';
  }

  function charCard(c) {
    const info = R.CHARS[c.id];
    const path = movePath(c.id);
    const decided = moveDecided(c);
    const notes = [info.attr, '移動' + info.move];
    if (side === 'npc') notes.push('！' + R.sense(state, c.id));
    const cls = ['card', side];
    if (selected === c.id) cls.push('selected');
    if (!decided) cls.push('todo');

    let html = '<div class="' + cls.join(' ') + '"><b>' + info.name + '</b> <span class="meta">' + notes.join('／') + '</span>';
    if (c.rest) html += ' <span class="tag rest">休み：' + c.restReason + '</span>';
    else if (c.rooted) html += ' <span class="tag rest">移動不可：' + c.restReason + '</span>';
    else if (!decided) html += ' <span class="tag todo">移動が未指定</span>';
    else html += ' <span class="tag done">移動：' + (path.length ? ORDER_MARKS[moveIndex(c.id)] + '番目 ' + path.map(R.label).join(' → ') : 'その場に残る') + '</span>';

    const on = (m) => (selected === c.id && mode === m ? 'on' : '');
    const data = { id: c.id };
    html += '<div class="row">';
    html += button('move', path.length ? '移動し直す' : '移動', { data, cls: on('move'), disabled: cannotMove(c) });
    html += button('stay', 'その場に残る', { data, cls: plans[side].stay[c.id] ? 'on' : '', disabled: cannotMove(c) });
    html += '</div>';
    if (info.passive) html += '<div class="passive"><span class="tag auto">自動</span> ' + info.passive + '</div>';
    html += '<div class="row">';
    if (info.support) html += button('support', info.support.label + '（残り' + c.uses + '）', { data, cls: on('support'), disabled: c.rest || !R.canSupport(c) });
    const noTarget = !R.targetCells(viewForAbility(), c.id, 'interfere').length;
    html += button('interfere', '干渉：' + info.interfere.label + (noTarget ? '（隣に対象なし）' : ''), { data, cls: on('interfere'), disabled: c.rest || noTarget });
    if (side === 'npc') html += button('snare', 'キャラ罠（回数無限）', { data, cls: on('snare'), disabled: c.rest });
    if (info.wall) html += button('wall', info.wall.label + '（残り' + c.wall + '）', { data, cls: on('wall'), disabled: c.rest || c.wall <= 0 });
    if (info.warp) html += button('warp', info.warp.label + '（残り' + c.warp + '）', { data, cls: on('warp'), disabled: c.rest || c.warp <= 0 });
    return html + '</div></div>';
  }

  function playPanel() {
    let html = '<h2>' + R.SIDE_NAME[side] + 'の作戦</h2><div class="hint">' + hintText() + '</div>';
    if (notice) html += '<div class="hint warn">' + notice + '</div>';
    html += orderList();
    html += sideChars().map(charCard).join('');

    html += '<div class="card ' + (actionDecided() ? '' : 'todo') + '"><b>このターンの能力（陣営で1つだけ）</b> ';
    if (plannedAction()) html += '<span class="tag done">' + ORDER_MARKS[abilityIndex()] + '番目 ' + actionText(plannedAction()) + '</span>';
    else if (plans[side].noAction) html += '<span class="tag done">使わない</span>';
    else html += '<span class="tag todo">未指定</span>';
    html += '<div class="row">' + button('noaction', '能力は使わない', { cls: plans[side].noAction ? 'on' : '' }) + '</div></div>';

    const rest = sideChars().filter((c) => !moveDecided(c)).length + (actionDecided() ? 0 : 1);
    const warn = rest ? '（未指定' + rest + '件）' : '';
    html += '<div class="row">';
    if (side === 'npc') html += button('next', '決定 → 魔王軍の作戦へ' + warn, { cls: rest ? 'pending' : 'main' });
    else html += button('back', 'NPC側に戻る') + button('resolve', '解決する' + warn, { cls: rest ? 'pending' : 'main' });
    return html + '</div>';
  }

  function endPanel() {
    const title = state.winner === 'draw' ? '引き分け' : R.SIDE_NAME[state.winner] + 'の勝ち';
    return '<h2>' + title + '</h2><div class="hint">' + state.turn + 'ターン目に決着。勇者のHPは ' + state.hp +
      '。盤には、残った罠をすべて表示しています。</div>';
  }

  function render() {
    const forecast = heroForecast();
    renderBoard(forecast);
    renderHeader(forecast);
    let html;
    if (state.phase === 'setup') html = setupPanel();
    else html = state.phase === 'play' ? playPanel() : endPanel();
    html += '<div class="row">' + button('rewind', '1ターン戻す', { disabled: !history.length }) + button('reset', '最初から') +
      button('showall', showAll ? '罠の常時表示：ON' : '罠の常時表示：OFF', { cls: showAll ? 'on' : '' }) + '</div>';
    $('panel').innerHTML = html;

    // 起きた順に並べ、いちばん新しい行が見えるようにする
    $('log').innerHTML = state.log
      .map((e) => '<li>' + (e.turn ? '[' + e.turn + '] ' : '') + e.text + '</li>').join('');
    $('log').scrollTop = $('log').scrollHeight;
  }

  // 能力は、操作した時点で順番の最後に足す
  function setAction(action) {
    plans[side].ops = ops().filter((op) => op.type !== 'ability').concat({ type: 'ability', action });
    plans[side].noAction = false;
    select(null, null);
    revalidate();
  }

  const removeOps = (test) => { plans[side].ops = ops().filter((op, i) => !test(op, i)); };

  function onButton(act, data) {
    const id = data.id;
    notice = '';
    if (act === 'tool') { setupTool = data.tool; selected = null; }
    else if (act === 'random') { state.revealed = []; R.randomTraps(state); }
    else if (act === 'clear') state.traps = {};
    else if (act === 'place') { setupTool = 'char'; selected = id; }
    else if (act === 'start') { R.start(state); beginTurn(); }
    else if (act === 'move') {
      removeOps((op) => op.type === 'move' && op.id === id);
      delete plans[side].stay[id];
      revalidate();
      select(id, 'move');
    } else if (act === 'stay') {
      removeOps((op) => op.type === 'move' && op.id === id);
      plans[side].stay[id] = true;
      select(null, null);
      revalidate();
    } else if (['support', 'interfere', 'snare', 'wall', 'warp'].includes(act)) {
      // 能力を選び直すときは、いまの能力を外してから指定する
      removeOps((op) => op.type === 'ability');
      revalidate();
      select(id, act);
    } else if (act === 'noaction') {
      removeOps((op) => op.type === 'ability');
      plans[side].noAction = true;
      select(null, null);
      revalidate();
    } else if (act === 'opdel') {
      removeOps((op, i) => i === Number(data.index));
      select(null, null);
      revalidate();
    } else if (act === 'opup') {
      const i = Number(data.index);
      [ops()[i - 1], ops()[i]] = [ops()[i], ops()[i - 1]];
      select(null, null);
      revalidate();
    }
    else if (act === 'next') { side = 'demon'; select(null, null); }
    else if (act === 'back') { side = 'npc'; select(null, null); }
    else if (act === 'resolve') {
      history.push(JSON.stringify(state));
      R.resolve(state, plans);
      beginTurn();
    } else if (act === 'rewind') {
      state = JSON.parse(history.pop());
      beginTurn();
    } else if (act === 'reset') {
      if (state.phase === 'setup' || window.confirm('最初からやり直しますか？')) { reset(); return; }
    } else if (act === 'showall') showAll = !showAll;
    render();
  }

  function onCell(p) {
    const here = R.charAt(state, p);
    if (state.phase === 'setup') {
      if (setupTool === 'char') {
        if (selected && R.canSetChar(state, selected, p)) { R.charById(state, selected).pos = p; selected = null; }
        else if (here) selected = here.id;
      } else R.toggleSetupTrap(state, p, setupTool);
      render();
      return;
    }
    if (state.phase !== 'play') return;
    notice = '';
    const marks = clickable();
    const shownHere = R.charAt(view(), p);
    if (mode === 'move' && has(marks.option, p)) {
      if (moveIndex(selected) < 0) ops().push({ type: 'move', id: selected, path: [p] });
      else movePath(selected).push(p);
      delete plans[side].stay[selected];
      revalidate();
    } else if (mode === 'warp' && has(marks.target, p)) {
      if (!warpWho) warpWho = R.charAt(viewForAbility(), p).id;
      else setAction({ actor: selected, kind: 'warp', target: warpWho, cell: p });
    } else if (['support', 'interfere', 'snare', 'wall'].includes(mode) && has(marks.target, p)) {
      const action = { actor: selected, kind: mode };
      if (mode === 'interfere' && R.CHARS[selected].interfere.type === 'attr') action.target = R.charAt(viewForAbility(), p).id;
      else action.cell = p;
      setAction(action);
    } else if (shownHere && R.CHARS[shownHere.id].side === side) {
      const c = R.charById(state, shownHere.id);
      select(c.id, cannotMove(c) || moveIndex(c.id) >= 0 ? null : 'move');
    }
    render();
  }

  $('board').addEventListener('click', (e) => {
    const td = e.target.closest('td');
    if (td) onCell({ x: Number(td.dataset.x), y: Number(td.dataset.y) });
  });
  $('panel').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && !b.disabled) onButton(b.dataset.act, b.dataset);
  });
  $('copy').addEventListener('click', () => {
    const text = state.log.map((e) => (e.turn ? '[' + e.turn + '] ' : '') + e.text).join('\n');
    const done = (label) => { $('copy').textContent = label; setTimeout(() => { $('copy').textContent = '記録をコピー'; }, 1500); };
    if (!navigator.clipboard) { done('コピーできません'); return; }
    navigator.clipboard.writeText(text).then(() => done('コピーしました'), () => done('コピーできません'));
  });

  reset();
})();
