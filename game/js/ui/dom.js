// 画面づくりの小さな道具
export const $ = (selector, root = document) => root.querySelector(selector);

export const button = (act, text, { data = {}, cls = '', disabled = false } = {}) => {
  const attrs = Object.entries(data).map(([k, v]) => ' data-' + k + '="' + v + '"').join('');
  return '<button type="button" data-act="' + act + '"' + attrs + ' class="' + cls + '"' + (disabled ? ' disabled' : '') + '>' + text + '</button>';
};

export const has = (list, p) => list.some((q) => q.x === p.x && q.y === p.y);
