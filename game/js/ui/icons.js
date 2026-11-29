// 物と罠のアイコン。小さいマスでも形と色で見分けられるように、太い縁の絵にする。
import * as R from '../core/rules.js';

const INK = '#2a1a12';
// 縁取りのある図形をまとめる
const g = (body, width = 1.4) => '<g stroke="' + INK + '" stroke-width="' + width + '" stroke-linejoin="round" stroke-linecap="round">' + body + '</g>';
const path = (d, fill, more = '') => '<path d="' + d + '" fill="' + fill + '"' + more + '/>';
const circle = (cx, cy, r, fill, more = '') => '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill + '"' + more + '/>';
const rect = (x, y, w, h, fill, rx = 0, more = '') =>
  '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + rx + '" fill="' + fill + '"' + more + '/>';
const NO_EDGE = ' stroke="none"';
const line = (d, color, width) => '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + width + '" stroke-linecap="round" stroke-linejoin="round"/>';

const SHAPES = {
  // 回復弁当：ご飯と梅干し、卵焼き、野菜
  lunch: g(rect(2, 5, 20, 15, '#c8372d', 3) + rect(4.2, 7.2, 8.6, 10.6, '#fffdf4', 1) +
    circle(8.5, 12.5, 2, '#e0305a') + rect(14.2, 7.2, 5.6, 5, '#ffd23f', 1) + rect(14.2, 13.4, 5.6, 4.4, '#58b947', 1)),
  // 偽の宝箱：口を開けて牙を見せる、紫の箱
  fake: g(path('M3 10V8.5C3 5.5 6 3.5 12 3.5s9 2 9 5V10z', '#8e3fb8') + path('M3.5 13h17v7.5h-17z', '#8e3fb8') +
    rect(3.8, 10, 16.4, 3, '#2a0c33') +
    path('M5 10l1.5 2.4L8 10l1.5 2.4L11 10zM13 10l1.5 2.4L16 10l1.5 2.4L19 10zM8 13l1.5-2 1.5 2zM13 13l1.5-2 1.5 2z', '#fff', NO_EDGE) +
    circle(8.5, 7, 1.7, '#ffe23d') + circle(15.5, 7, 1.7, '#ffe23d') +
    circle(8.5, 7, 0.7, INK, NO_EDGE) + circle(15.5, 7, 0.7, INK, NO_EDGE)),
  // 本物の宝箱：金の帯と鍵穴
  chest: g(path('M3 11V9c0-3.2 3-5 9-5s9 1.8 9 5v2z', '#b5701f') + rect(3, 11, 18, 9.5, '#97581a', 1) +
    rect(3, 10.2, 18, 2.4, '#ffcb3d') + rect(9.8, 9.6, 4.4, 5.6, '#ffe27a', 1) + circle(12, 12, 0.9, INK, NO_EDGE)),
  // セーブの光：光る結晶
  save: circle(12, 12, 11, '#8ff4ff', ' opacity=".45"') +
    g(path('M12 2.5l5.5 8L12 21.5l-5.500-11z', '#38d6f5') + path('M12 2.5l2 8-2 11-2-11z', '#d9fbff', NO_EDGE)) +
    line('M3.500 5v4M1.500 7h4M20 15v4M18 17h4', '#fff', 1.4),
  // バグ穴：床の穴と、はみ出す壊れた四角
  hole: g('<ellipse cx="12" cy="15" rx="10" ry="6.5" fill="#120c1c"/>' + rect(5, 5, 4.5, 4.5, '#ff3df0') +
    rect(13, 2.5, 4, 4, '#2ff3ff') + rect(15.500, 9, 3.500, 3.500, '#7dff4a') + rect(10, 10.500, 4, 4, '#ff3df0')),
  // エンカウント：交差した剣
  encounter: line('M4 4l13 13M20 4L7 17', INK, 5) + line('M4 4l13 13M20 4L7 17', '#e8eef7', 2.6) +
    line('M13.500 19.500l6-6M10.500 19.500l-6-6M17.500 17.500l3.500 3.500M6.500 17.500L3 21', INK, 4.2) +
    line('M13.500 19.500l6-6M10.500 19.500l-6-6M17.500 17.500l3.500 3.500M6.500 17.500L3 21', '#e0a526', 2),
  // 強制会話：吹き出し
  talk: g(path('M12 3c5.500 0 10 3.4 10 7.8s-4.500 7.8-10 7.8c-1 0-2-.1-2.900-.4L4 21.500l1.200-5C3.200 15.100 2 13 2 10.800 2 6.400 6.500 3 12 3z', '#fff') +
    circle(7.500, 11, 1.5, '#2c6fd1', NO_EDGE) + circle(12, 11, 1.5, '#2c6fd1', NO_EDGE) + circle(16.500, 11, 1.5, '#2c6fd1', NO_EDGE)),
  // ダミー：それらしいだけの床の模様
  dummy: g(circle(12, 12, 9.5, '#d9d2c3')) + line('M12 5.500L18 16H6zM12 18.500L6 8h12z', '#7a705f', 1.5),
  // 呪い：どくろ
  curse: g(path('M12 2.500c-5.200 0-8.800 3.6-8.800 8.4 0 3 1.4 5 3.600 6.200V21h10.400v-3.900c2.200-1.200 3.600-3.2 3.600-6.200 0-4.800-3.600-8.400-8.800-8.400z', '#c79bf2') +
    circle(8.500, 11.500, 2.500, INK, NO_EDGE) + circle(15.500, 11.500, 2.500, INK, NO_EDGE) + path('M12 14l-1.500 2.800h3z', INK, NO_EDGE)) +
    line('M10 19v2M14 19v2', INK, 1.2),
  // キャラ罠：投げ縄の輪
  snare: line('M10.500 4C5.500 4 2.500 6.500 2.500 10s3 6 8 6 8-2.500 8-6-3-6-8-6zM15 15c0 3 2.500 3 3 6', INK, 4.600) +
    line('M10.500 4C5.500 4 2.500 6.500 2.500 10s3 6 8 6 8-2.500 8-6-3-6-8-6zM15 15c0 3 2.500 3 3 6', '#e8b45a', 2.4)
};

const NAMES = { ...Object.fromEntries(Object.entries({ ...R.ITEMS, ...R.TRAPS }).map(([k, v]) => [k, v.name])), snare: 'キャラ罠' };

export const icon = (id) => '<svg class="icon" viewBox="0 0 24 24" role="img" aria-label="' + NAMES[id] + '">' + SHAPES[id] + '</svg>';
