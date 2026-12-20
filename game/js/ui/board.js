// 盤の描画。受け取った盤に入っている情報だけを描く（隠し情報の絞り込みは view.js で済ませる）。
import * as R from '../core/rules.js';
import { has } from './dom.js';
import { pieceImg, stageSrc } from './art.js';
import { icon } from './icons.js';

export const ROUTE_MARKS = ['①', '②', '③'];

// 時間帯で姿が変わるコマ。夜明けと日暮れは、前の姿が消えて次の姿が現れる。
//   night: 夜 / dawn: 夜明け / day: 昼 / dusk: 日暮れ
function byTime(time, atNight, atDay) {
  if (time === 'dawn') return atNight('leaving') + atDay('arriving');
  if (time === 'dusk') return atDay('leaving') + atNight('arriving');
  return time === 'night' ? atNight('') : atDay('');
}

const heroToken = (hp, time, gear) => {
  // 宝箱から出たアイテムを持っているときは、左上に名前の頭文字を出す
  const badge = gear ? '<span class="gear" title="' + R.GEAR[gear.type].name + '">' + R.GEAR[gear.type].name[0] + '</span>' : '';
  const wrap = (cls, body) => '<span class="token hero ' + cls + '">' + body + '<span class="hp">' + hp + '</span>' + badge + '</span>';
  return byTime(time,
    (change) => wrap('asleep ' + change, pieceImg('tent', 'テントで眠る勇者') + '<span class="zzz" aria-hidden="true"><i>z</i><i>z</i><i>Z</i></span>'),
    (change) => wrap(change, pieceImg('hero', '勇者')));
};

// NPC は昼のあいだ、岩の張りぼてに隠れる。目はきょろきょろ動かす
const disguise = (name, order) => '<span class="peek" style="--order:' + order + '">' +
  pieceImg('hide_left', name + '（岩の張りぼて）') + pieceImg('hide_right', '') + '</span>';

// board: 表示する盤（作戦中は「ここまで実行した盤」）
// extra.time: 時間帯。省くと、全員がいつもの姿
// extra.base: 動かす前の盤。extra.orders: { キャラ id: 順番 }。extra.pick: 指定した能力 { cell, order }
export function boardHtml(board, extra = {}) {
  const { base = board, marks = {}, path = [], orders = {}, pick = null, forecast = null, selected = null, todo = [], history = null, flash = [], time = 'plain', haulFrom = null } = extra;
  let html = '';
  for (let y = R.SIZE - 1; y >= 0; y--) {
    for (let x = 0; x < R.SIZE; x++) {
      const p = { x, y };
      const k = R.key(p);
      const cls = ['cell'];
      if (R.noEntry(p)) cls.push('noentry');
      if (board.hero.visited.includes(k)) cls.push('visited');
      if (R.same(p, R.DOOR)) cls.push('gate');
      if (has(marks.option || [], p)) cls.push('option');
      if (has(marks.target || [], p)) cls.push('target');
      if (has(path, p)) cls.push('path');
      if (has(flash, p)) cls.push('flash');
      if (haulFrom && R.same(haulFrom, p)) cls.push('chosen');
      if (forecast && forecast.type !== 'wait' && R.same(forecast.target.pos, p)) cls.push('goal');
      const wall = R.wallAt(board, p);
      if (wall) cls.push('wall', wall.owner);

      let inner = '';
      const c = R.charAt(board, p);
      const item = board.items[k];
      const fading = board.phase === 'play' && board.expires[k] === board.turn ? ' fading' : '';
      const itemHtml = (under) => '<span class="item ' + item + fading + (under ? ' under' : '') + '">' + icon(item) + '</span>';

      if (board.hero.save === k) cls.push('savepoint');
      // 予言のマスは NPC 側の画面だけに入っている
      if (board.hero.prophecy && R.same(board.hero.prophecy.cell, p)) cls.push('prophecy');
      if (R.same(p, board.hero.pos)) inner = heroToken(board.hp, time === 'plain' ? 'day' : time, board.hero.gear);
      else if (c) {
        const info = R.CHARS[c.id];
        const real = R.charById(base, c.id) || c;
        const tokenCls = ['token', info.side];
        if (real.rest || real.rooted) tokenCls.push('off');
        if (selected === c.id) tokenCls.push('selected');
        if (todo.includes(c.id)) tokenCls.push('todo');
        const wrap = (change, body) => '<span class="' + tokenCls.join(' ') + ' ' + change + '">' + body + '</span>';
        // カエル化している間は、カエルの絵になる
        const frog = real.frog || c.frog;
        const shown = (change) => wrap(change + (frog ? ' frog' : ''), pieceImg(frog ? 'frog' : c.id, info.name + (frog ? '（カエル）' : '')));
        const state = real.rest ? '休' : frog ? 'カ' : real.confused ? '混' : info.attr;
        inner = (info.side === 'npc' && time !== 'plain' && !frog
          ? byTime(time, shown, (change) => wrap('hiding ' + change, disguise(info.name, board.chars.indexOf(c))))
          : shown('')) +
          '<span class="attr ' + info.side + '">' + state + '</span>';
        if (orders[c.id]) inner += '<span class="order">' + orders[c.id] + '</span>';
        if (item) inner += itemHtml(true);
      } else if (item) inner = itemHtml(false);
      else if (R.same(p, R.DOOR)) inner = '<img class="door" src="' + stageSrc('boss_door') + '" alt="扉">';

      // 動かす前の位置。「！」は今いる位置で分かる情報なので、こちらに出す
      const origin = base.chars.find((o) => R.same(o.pos, p));
      if (origin && !c) inner += '<span class="ghost">' + pieceImg(origin.id, R.CHARS[origin.id].name) + '</span>';
      if (origin && base.sense && base.sense[origin.id] !== undefined) inner += '<span class="sense">!' + base.sense[origin.id] + '</span>';

      // 壁は洞窟の岩。足元の色で、どちらの陣営が作ったかを示す
      if (wall) inner += '<img class="rock" src="' + stageSrc('cave_rock') + '" alt="壁">';
      if (board.traps[k]) {
        const found = board.revealed.includes(k);
        // ほかに何もないマスでは、真ん中に大きく出す
        const alone = !c && !item && !wall && !R.same(p, board.hero.pos);
        inner += '<span class="trap' + (found ? ' found' : '') + (alone ? ' alone' : '') + '">' + icon(board.traps[k]) + '</span>';
      }
      if (board.snares.includes(k)) inner += '<span class="snare">' + icon('snare') + '</span>';
      if (history && history.has(k)) {
        inner += '<span class="past">' + history.get(k).map((t) => '<span>' + icon(t.type) + t.turn + '</span>').join('') + '</span>';
      }
      if (pick && pick.cell && R.same(pick.cell, p)) {
        cls.push('chosen');
        inner += '<span class="order ability">' + pick.order + '</span>';
      }
      const route = forecast ? forecast.route.findIndex((q) => R.same(p, q)) : -1;
      if (route >= 0) inner += '<span class="route">' + ROUTE_MARKS[route] + '</span>';

      html += '<button type="button" class="' + cls.join(' ') + '" data-x="' + x + '" data-y="' + y + '" aria-label="' + R.label(p) + '">' + inner + '</button>';
    }
  }
  return html;
}

const mark = (id, found = false) => '<b class="key' + (found ? ' found' : '') + '">' + icon(id) + '</b>';

export const legendHtml = () => '<details class="legend"><summary>凡例とルール</summary><ul>' +
  '<li>' + mark('hole') + ' 落とし穴 -' + R.TRAPS.hole.damage + ' ／ ' + mark('curse') + ' 呪い -' + R.TRAPS.curse.damage + '＋次は逆へ ／ <b class="key found"></b> 黄色の地：リコが見つけた罠</li>' +
  '<li>' + mark('lunch') + ' 回復弁当+' + R.ITEMS.lunch.hp + '（3ターンで消える。薄いものはこのターンで消える）</li>' +
  '<li>' + mark('save') + ' セーブの光：勇者が踏むと、そこがセーブポイント（緑の枠）。HPが0になるとそこへ戻り、HP' + R.REVIVE_HP + 'で復活</li>' +
  '<li>' + mark('chest') + ' 宝箱：回復薬+' + R.GEAR.potion.hp + '・ブーツ・剣・鎧のどれかが出る ／ ' + mark('fake') + ' 偽の宝箱' + R.ITEMS.fake.hp + ' ／ ' + mark('snare') + ' 足止め縄</li>' +
  '<li>岩は壁（誰も通れない。下の色は作った陣営）</li>' +
  '<li>共通スキル：力は壁を作る、技は2マス動ける、魔は味方をワープ。能力は陣営で1ターンに1つ</li>' +
  '<li>コマの右上：休＝休み、カ＝カエル（能力なし・移動1）、混＝混乱（移動がランダム）</li>' +
  '<li>両陣営は勇者が寝ている夜に動き、勇者は昼に動く。昼のあいだ、NPCは目の付いた岩の張りぼてに隠れる（動きや強さは変わらない）</li>' +
  '<li>!数字：そのNPCから2マス以内の罠の数 ／ ①②③：勇者の予報 ／ 丸の数字：行動の順番</li>' +
  '<li>勇者向けの罠は、キャラには効かない（踏んでも残る）。リコが通ると見えるようになる</li>' +
  '<li>流れ：NPC側の行動 → 魔王軍の行動 → 勇者の移動 → 勇者の攻撃 → 魔王軍の攻撃</li>' +
  '<li>勇者の隣の魔王軍は1体が次のターン休み。そのあと魔王軍の隣のNPCは1体が次のターン休み（勇者に攻撃されたか、足止め縄にかかったか、買収された魔王軍は攻撃できない）</li>' +
  '</ul></details>';
