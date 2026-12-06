'use strict';

const $ = id => document.getElementById(id);
const DRAW_KEY = 'lotto539_draws_v1';
const REC_KEY = 'lotto539_recs_v1';

let draws = JSON.parse(localStorage.getItem(DRAW_KEY) || '[]');
let recs = JSON.parse(localStorage.getItem(REC_KEY) || '[]');

const pad = n => String(n).padStart(2, '0');
const clean = a => [...new Set(a.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 39))].sort((a, b) => a - b);

function norm(d) {
  let n = clean(d.n || d.numbers || d.開獎號碼 || []);
  return n.length === 5
    ? {
        period: String(d.period || d.drawTerm || d.期別 || ''),
        date: String(d.date || d.lotteryDate || d.日期 || '').slice(0, 10),
        n
      }
    : null;
}

function parseText(s) {
  let out = [];
  for (let line of s.split(/\r?\n/)) {
    let v = line.match(/\d{1,9}/g) || [];
    let n = clean(v.slice(-5));
    if (n.length === 5) {
      out.push({
        period: v.length >= 7 ? v[0] : '',
        date: v.length >= 7 ? v[1] : '',
        n
      });
    }
  }
  return out;
}

function key(d) {
  return d.period ? 'p:' + d.period : 'n:' + d.n.join('-');
}

function save() {
  localStorage.setItem(DRAW_KEY, JSON.stringify(draws));
  localStorage.setItem(REC_KEY, JSON.stringify(recs));
  render();
}

function merge(a) {
  let m = new Map();
  [...draws, ...a].forEach(v => {
    let d = norm(v);
    if (d) m.set(key(d), d);
  });
  draws = [...m.values()].sort((a, b) =>
    a.period && b.period
      ? b.period.localeCompare(a.period, 'en', { numeric: true })
      : String(b.date).localeCompare(String(a.date))
  );
}

function freq(pool) {
  let f = Array(40).fill(0);
  [30, 100, 300].forEach((w, i) =>
    pool.slice(0, w).forEach(d => d.n.forEach(x => f[x] += [1, 0.6, 0.3][i]))
  );
  return f;
}

function pick(pool) {
  let f = freq(pool);
  let rank = Array.from({ length: 39 }, (_, i) => i + 1)
    .sort((a, b) => f[b] - f[a] || Math.random() - 0.5);
  let out = [];

  while (out.length < 5) {
    let top = rank.slice(0, Math.min(18, rank.length));
    let x = top[Math.floor(Math.random() * top.length)];
    if (!out.includes(x)) out.push(x);
    rank = rank.filter(v => v !== x);
  }

  return out.sort((a, b) => a - b);
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function render() {
  $('dataCount').textContent = `目前資料：${draws.length} 期`;
  let f = freq(draws);

  $('stats').innerHTML = draws.length
    ? `<div class="statgrid">${[30, 100, 300].map(w => {
        let top = Array.from({ length: 39 }, (_, i) => i + 1)
          .sort((a, b) => f[b] - f[a])
          .slice(0, 10);
        return `<div class="stat">
          <b>近 ${w} 期</b>
          <p>${draws.length < w ? '資料不足，以現有資料計算' : '出現頻率前10名'}</p>
          ${top.map(pad).join('、')}
        </div>`;
      }).join('')}</div>`
    : '<p class="muted">尚未匯入開獎資料。</p>';

  $('history').innerHTML = recs.length
    ? recs.slice(0, 12).map(r =>
        `<div class="record">${esc(r.date)}：${r.n.map(pad).join('、')}</div>`
      ).join('')
    : '尚無紀錄';
}

$('recommend').onclick = () => {
  if (!draws.length) {
    alert('請先更新或匯入歷史開獎資料。');
    return;
  }

  let n = pick(draws);
  recs.unshift({ date: new Date().toLocaleString('zh-TW'), n });
  save();

  $('numbers').innerHTML = n.map(x => `<span class="ball">${pad(x)}</span>`).join('');
  $('reason').textContent = '依近30／100／300期頻率加權抽樣；不是中獎保證。';
};

$('importText').onclick = () => {
  let a = parseText($('paste').value);
  if (!a.length) {
    alert('找不到有效資料。每期須有5個不同的01～39號碼。');
    return;
  }

  merge(a);
  save();
  $('paste').value = '';
  alert(`匯入完成：${a.length} 期。`);
};

$('file').onchange = async e => {
  let file = e.target.files[0];
  if (!file) return;

  try {
    let t = await file.text();
    let a = file.name.toLowerCase().endsWith('.json')
      ? (Array.isArray(JSON.parse(t)) ? JSON.parse(t) : (JSON.parse(t).draws || []))
      : parseText(t);

    a = a.map(norm).filter(Boolean);
    if (!a.length) throw Error();

    merge(a);
    save();
    alert(`匯入完成：${a.length} 期`);
  } catch (_) {
    alert('檔案格式無法辨識，請使用每期含5個號碼的CSV或JSON。');
  }

  e.target.value = '';
};

$('export').onclick = () => {
  let b = new Blob([JSON.stringify({ draws, recs }, null, 2)], { type: 'application/json' });
  let a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = 'Lotto539_backup.json';
  a.click();
  URL.revokeObjectURL(a.href);
};

$('backtest').onclick = () => {
  if (draws.length < 31) {
    $('backtestResult').textContent = '至少需要31期資料才能回測。';
    return;
  }

  let hist = draws.slice().reverse();
  let total = 0, hits = 0, dist = Array(6).fill(0);

  for (let i = 30; i < hist.length; i++) {
    let n = pick(hist.slice(0, i).reverse());
    let k = n.filter(x => hist[i].n.includes(x)).length;
    dist[k]++;
    hits += k;
    total++;
  }

  $('backtestResult').innerHTML =
    `<p>回測 ${total} 期，平均每組命中：${(hits / total).toFixed(2)} 個</p>
     <p>命中0～5個分布：${dist.join('、')}</p>`;
};

// 官方資料介面可能變更；若失敗，不會偽造開獎資料。
async function fetchMonth(month, size) {
  let u = `https://api.taiwanlottery.com/TLCAPIWeB/Lottery/Daily539Result?month=${month}&pageSize=${size}`;
  let r = await fetch(u, { cache: 'no-store' });

  if (!r.ok) throw Error(`官方服務回應 ${r.status}`);

  let j = await r.json();

  return (j?.content?.daily539Res || [])
    .map(x => ({
      period: String(x.period || ''),
      date: String(x.lotteryDate || '').slice(0, 10),
      n: clean(x.drawNumberAppear || [])
    }))
    .filter(x => x.n.length === 5);
}

async function update() {
  let s = $('updateStatus');
  let b = $('updateLatest');

  b.disabled = true;
  s.textContent = '正在查詢台灣彩券資料…';

  try {
    let a = [];
    let d = new Date();
    d.setDate(1);

    for (let i = 0; i < 14 && a.length < 300; i++) {
      let month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
      let rows = await fetchMonth(month, 300 - a.length);
      a.push(...rows);
      d.setMonth(d.getMonth() - 1);

      if (!rows.length && a.length) break;
    }

    if (!a.length) throw Error('官方沒有回傳可用資料');

    let old = draws.length;
    merge(a);
    save();

    s.textContent = `更新完成！最新期別 ${draws[0].period || '未提供'}；目前共 ${draws.length} 期。${
      draws.length === old
        ? '資料已是最新，沒有重複匯入。'
        : `新增或補齊 ${draws.length - old} 期。`
    }`;
  } catch (e) {
    s.textContent = `自動更新暫時失敗：${e.message}。可改用官方歷史資料手動匯入。`;
  } finally {
    b.disabled = false;
  }
}

$('updateLatest').onclick = update;
render();
update();
