'use strict';
// 絵の元ファイル（assets_src/）の単色の背景を透明にして、ゲームで使う大きさの WebP にする。
// 使い方（リポジトリの一番上で）:
//   1. node tools/convert_art.js
//   2. 表示された URL をブラウザで開く（変換はブラウザの Canvas が行う。追加のインストールは不要）
//   3. 変換が終わると、サーバーは自動で止まる
//
//   assets_src/chibi/<id>.jpg → game/assets/chibi/<id>.webp  … 盤のコマ（全身）
//   assets_src/chars/<id>.jpg → game/assets/cutin/<id>.webp  … 能力を使ったときに出す絵
//   assets_src/stage/<名前>.jpg → game/assets/stage/<名前>.webp … ステージの絵（OPAQUE の絵は切り抜かない）

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8770;
const ROOT = path.join(__dirname, '..');
const SETS = [
  { from: 'assets_src/chibi', to: 'game/assets/chibi', size: 192, quality: 0.9 },
  { from: 'assets_src/chars', to: 'game/assets/cutin', size: 720, quality: 0.86 },
  { from: 'assets_src/stage', to: 'game/assets/stage', size: 192, quality: 0.88 }
];
// 背景を透明にしないで、そのまま使う絵と、その大きさ
const OPAQUE = { cave_floor: { size: 720, quality: 0.8 }, cave_day: { size: 1280, quality: 0.78 }, cave_night: { size: 1280, quality: 0.78 } };
// ゲームでは使わず、描き直しの参考として残している絵
const SKIP = ['cave_bg'];

const jobs = SETS.flatMap((set) => {
  const dir = path.join(ROOT, set.from);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /\.(jpg|png)$/i.test(f) && !SKIP.includes(f.replace(/\.\w+$/, '')))
    .map((file) => {
      const name = file.replace(/\.\w+$/, '');
      return { ...set, ...OPAQUE[name], opaque: Boolean(OPAQUE[name]), file, name };
    });
});

const page = `<!doctype html><meta charset="utf-8"><title>絵の変換</title>
<style>body{font-family:sans-serif;background:#232742;color:#fff}figure{display:inline-block;margin:4px;vertical-align:top;
background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/16px 16px;color:#000;text-align:center}img{display:block;height:150px}</style>
<pre id="log">変換しています…</pre><div id="out"></div>
<script>
const jobs = ${JSON.stringify(jobs.map((j, i) => ({ i, name: j.name, to: j.to, size: j.size, quality: j.quality, opaque: j.opaque })))};

// 背景の色（緑か青）を、左上と右上の色から決める
function keyChannel(data, width) {
  let g = 0, b = 0;
  for (const x of [3, width - 4]) { const o = (3 * width + x) * 4; g += data[o + 1]; b += data[o + 2]; }
  return g >= b ? 1 : 2;
}

function removeBackground(ctx, width, height) {
  const img = ctx.getImageData(0, 0, width, height);
  const d = img.data;
  const key = keyChannel(d, width);
  let left = width, top = height, right = 0, bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const others = key === 1 ? Math.max(d[o], d[o + 2]) : Math.max(d[o], d[o + 1]);
      const excess = d[o + key] - others;
      // 背景の色がはっきり強い所は透明、境目は半透明にする
      const alpha = excess >= 70 ? 0 : excess <= 25 ? 255 : Math.round(255 * (70 - excess) / 45);
      d[o + 3] = alpha;
      // 縁に映り込んだ背景の色を取る
      if (excess > 8) d[o + key] = others + 8;
      if (alpha > 40) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
    }
  }
  ctx.putImageData(img, 0, 0);
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

(async () => {
  const log = (s) => { document.getElementById('log').textContent += '\\n' + s; };
  for (const job of jobs) {
    const img = new Image();
    img.src = '/src/' + job.i;
    await img.decode();
    const full = document.createElement('canvas');
    full.width = img.naturalWidth; full.height = img.naturalHeight;
    const ctx = full.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const box = job.opaque ? { left: 0, top: 0, width: full.width, height: full.height } : removeBackground(ctx, full.width, full.height);
    // 透明な余白を切り落として、長い辺を size に合わせる
    const scale = Math.min(1, job.size / Math.max(box.width, box.height));
    const small = document.createElement('canvas');
    small.width = Math.round(box.width * scale); small.height = Math.round(box.height * scale);
    const sctx = small.getContext('2d');
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(full, box.left, box.top, box.width, box.height, 0, 0, small.width, small.height);
    const blob = await new Promise((r) => small.toBlob(r, 'image/webp', job.quality));
    if (!blob || blob.type !== 'image/webp') { log('NG（WebP に書き出せないブラウザ）: ' + job.name); continue; }
    const res = await fetch('/save/' + job.i, { method: 'POST', body: blob });
    log((res.ok ? 'OK ' : 'NG ') + job.to + '/' + job.name + '.webp ' + small.width + 'x' + small.height + ' ' + Math.round(blob.size / 1024) + 'KB');
    const fig = document.createElement('figure');
    fig.innerHTML = '<img src="' + URL.createObjectURL(blob) + '">' + job.name;
    document.getElementById('out').appendChild(fig);
  }
  await fetch('/done', { method: 'POST' });
  log('終わりました。');
})();
</script>`;

const server = http.createServer((req, res) => {
  const [, route, index] = req.url.split('?')[0].split('/');
  const job = jobs[Number(index)];
  if (req.method === 'GET' && !route) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(page);
  } else if (req.method === 'GET' && route === 'src' && job) {
    res.writeHead(200, { 'Content-Type': /png$/i.test(job.file) ? 'image/png' : 'image/jpeg' });
    fs.createReadStream(path.join(ROOT, job.from, job.file)).pipe(res);
  } else if (req.method === 'POST' && route === 'save' && job) {
    const chunks = [];
    req.on('data', (d) => chunks.push(d));
    req.on('end', () => {
      fs.mkdirSync(path.join(ROOT, job.to), { recursive: true });
      fs.writeFileSync(path.join(ROOT, job.to, job.name + '.webp'), Buffer.concat(chunks));
      res.writeHead(200); res.end();
    });
  } else if (req.method === 'POST' && route === 'done') {
    res.writeHead(200); res.end();
    console.log('変換が終わりました。');
    server.close();
    server.closeAllConnections();
  } else {
    res.writeHead(404); res.end();
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(jobs.length + ' 枚を変換します。ブラウザで http://127.0.0.1:' + PORT + '/ を開いてください。');
});
