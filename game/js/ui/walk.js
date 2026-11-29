// コマを 1 マスずつ歩かせる。盤は移動後の状態で描いておき、
// マスの外にはみ出せる写しを盤の上で動かしてから、本物のコマに戻す。
import { CONFIG } from '../config.js';

// walks: [{ id, path: [マス] }]。path の先頭は歩き始めのマス
export function walkPieces(boardEl, walks) {
  if (!boardEl || !walks || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cellAt = (p) => boardEl.querySelector('.cell[data-x="' + p.x + '"][data-y="' + p.y + '"]');

  for (const { path } of walks) {
    const steps = path.length - 1;
    const goal = steps > 0 ? cellAt(path[steps]) : null;
    const token = goal && goal.querySelector('.token');
    if (!token || !token.animate) continue;

    const walker = document.createElement('div');
    walker.className = 'walker';
    walker.style.width = goal.offsetWidth + 'px';
    walker.style.height = goal.offsetHeight + 'px';
    const copy = token.cloneNode(true);
    copy.classList.remove('selected', 'todo');
    walker.append(copy);
    boardEl.append(walker);
    token.style.visibility = 'hidden';

    const places = path.map((p) => {
      const cell = cellAt(p);
      return { transform: 'translate(' + cell.offsetLeft + 'px, ' + cell.offsetTop + 'px)' };
    });
    // 1 マスで 2 歩。跳ねながら、体を左右に揺らす
    const stride = (tilt) => [
      { transform: 'translateY(0) rotate(0deg)' },
      { transform: 'translateY(-14%) rotate(' + tilt + 'deg)', offset: 0.5 },
      { transform: 'translateY(0) rotate(0deg)' }
    ];
    const half = CONFIG.WALK_STEP_MS / 2;
    // 隠れているコマは、重ねた 2 枚の絵をまとめて動かす
    const img = copy.querySelector('.peek, img');
    if (img) {
      for (let i = 0; i < steps * 2; i++) img.animate(stride(i % 2 ? -9 : 9), { duration: half, delay: i * half });
    }
    const done = () => {
      walker.remove();
      token.style.visibility = '';
    };
    walker.animate(places, { duration: steps * CONFIG.WALK_STEP_MS, easing: 'linear', fill: 'forwards' }).finished.then(done, done);
  }
}
