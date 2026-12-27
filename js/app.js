(() => {
'use strict';

const MODELS = window.JUGGLER_MODELS;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const SETS = [0,1,2,3,4,5];
const SET_COLORS = ['#5b6275','#6f7891','#5e86c9','#43a7a0','#d99a2b','#e8b021'];

// ---------- 保存 ----------
const KEY = 'juggler-hantei-v1';
const NUMS = ['g','g0','big','reg','chreg','grape','cherry'];
let st = {model:MODELS[0].id, g:0, g0:0, big:0, reg:0, chreg:0, grape:0, cherry:0, vib:true, split:false, custom:{}};
try {
  const s = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (s && typeof s === 'object') {
    for (const k of NUMS) if (Number.isFinite(s[k]) && s[k] >= 0) st[k] = Math.floor(s[k]);
    if (MODELS.some(m => m.id === s.model)) st.model = s.model;
    if (typeof s.vib === 'boolean') st.vib = s.vib;
    if (typeof s.split === 'boolean') st.split = s.split;
    if (s.custom && typeof s.custom === 'object') st.custom = s.custom;
  }
} catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
const history = []; // 「1つ戻す」用 [キー, 変化量]

const model = () => MODELS.find(m => m.id === st.model);
const myG = () => Math.max(0, st.g - st.g0);
const canSplit = m => !!(m.soloReg && m.chReg);
const useSplit = m => canSplit(m) && st.split;

// ブドウ・チェリー表：入力した表（6つ全部そろっているとき）＞機種データ＞なし
function smallTable(m, kind) {
  const c = st.custom[m.id] && st.custom[m.id][kind];
  if (Array.isArray(c)) {
    const v = c.map(Number);
    if (v.length === 6 && v.every(x => Number.isFinite(x) && x > 1)) return {v, from:'入力した表'};
  }
  if (m[kind]) return {v:m[kind], from:'機種データ'};
  return null;
}

// ---------- 推定 ----------
// 各要素を独立な二項分布とみなし、設定ごとの対数尤度を足して事後確率を出す（事前分布は一様）
function estimate() {
  const m = model(), G = st.g, g2 = myG();
  const ev = [];
  if (G > 0) {
    ev.push({name:'BIG', k:st.big, n:G, d:m.big});
    if (useSplit(m)) {
      const ch = Math.min(st.chreg, st.reg);
      ev.push({name:'単独REG', k:st.reg - ch, n:G, d:m.soloReg});
      ev.push({name:'チェリー重複REG', k:ch, n:G, d:m.chReg});
    } else {
      ev.push({name:'REG', k:st.reg, n:G, d:m.reg});
    }
  }
  if (g2 > 0) {
    const gt = smallTable(m, 'grape'), ct = smallTable(m, 'cherry');
    if (gt) ev.push({name:'ブドウ', k:st.grape, n:g2, d:gt.v});
    if (ct) ev.push({name:'チェリー', k:st.cherry, n:g2, d:ct.v});
  }
  if (!ev.length) return null;
  const ll = SETS.map(s => ev.reduce((a, e) => {
    const p = 1 / e.d[s], k = Math.min(e.k, e.n);
    return a + k * Math.log(p) + (e.n - k) * Math.log1p(-p);
  }, 0));
  const mx = Math.max(...ll);
  const w = ll.map(x => Math.exp(x - mx));
  const sum = w.reduce((a, b) => a + b, 0);
  return {post:w.map(x => x / sum), ev};
}

// ---------- 表示 ----------
const fmtDen = (n, k) => k > 0 && n > 0 ? '1/' + (n / k).toFixed(n / k >= 100 ? 1 : 2) : '—';
const fmtTab = d => '1/' + (d >= 100 ? d.toFixed(1) : d.toFixed(2));

// 7セグLED（SVG）
const hseg = y => `2.2,${y-1.2} 9.8,${y-1.2} 11,${y} 9.8,${y+1.2} 2.2,${y+1.2} 1,${y}`;
const vseg = (x, a, b) => `${x},${a} ${x+1.2},${a+1.2} ${x+1.2},${b-1.2} ${x},${b} ${x-1.2},${b-1.2} ${x-1.2},${a+1.2}`;
const SEG = {a:hseg(1.2), g:hseg(11), d:hseg(20.8), f:vseg(1,1.6,10.6), b:vseg(11,1.6,10.6), e:vseg(1,11.4,20.4), c:vseg(11,11.4,20.4)};
const DIG = ['abcdef','bc','abged','abgcd','fgbc','afgcd','afgedc','abc','abcdefg','abcdfg'];
function led(value, width) {
  const str = String(value);
  const n = Math.max(width, str.length), pad = n - str.length;
  let g = '';
  for (let i = 0; i < n; i++) {
    const on = i < pad ? '' : DIG[+str[i - pad]];
    g += `<g transform="translate(${i * 15} 0)">` + Object.keys(SEG).map(k => `<polygon class="${on.includes(k) ? 'seg-on' : 'seg-off'}" points="${SEG[k]}"/>`).join('') + '</g>';
  }
  return `<svg viewBox="-1 -0.5 ${n * 15 + 2} 23" aria-hidden="true"><g transform="translate(2.5 0) skewX(-6)">${g}</g></svg>`;
}
const LEDW = {g:5, big:3, reg:3};

function render() {
  const m = model();
  for (const k of ['g','big','reg']) {
    document.querySelector(`.led[data-edit="${k}"]`).innerHTML = led(st[k], LEDW[k]);
    if (document.activeElement !== $(k)) $(k).value = st[k] || '';
  }
  for (const k of ['g0','chreg']) if (document.activeElement !== $(k)) $(k).value = st[k] || '';
  $('splitRow').hidden = !canSplit(m);
  $('chregRow').hidden = !useSplit(m);
  $('split').checked = st.split;
  $('rates').innerHTML = `BIG <b>${fmtDen(st.g, st.big)}</b>　REG <b>${fmtDen(st.g, st.reg)}</b>　合算 <b>${fmtDen(st.g, st.big + st.reg)}</b>`;
  $('myg').textContent = myG().toLocaleString();
  $('l-grape').innerHTML = led(st.grape, 4);
  $('l-cherry').innerHTML = led(st.cherry, 3);
  $('r-grape').textContent = fmtDen(myG(), st.grape);
  $('r-cherry').textContent = fmtDen(myG(), st.cherry);
  $('undo').disabled = !history.length;
  $('vib').checked = st.vib;
  renderResult();
}

function renderResult() {
  const m = model(), r = estimate();
  if (!r) {
    $('line').textContent = '総回転を入れると判別を始めます。';
    $('meter').innerHTML = '<p class="empty">ここに設定1〜6の可能性が柱で出ます。</p>';
    $('meter').removeAttribute('aria-label');
  } else {
    const best = r.post.indexOf(Math.max(...r.post));
    const hi = r.post[3] + r.post[4] + r.post[5];
    const rate = SETS.reduce((a, s) => a + r.post[s] * m.rate[s], 0);
    const pc = x => (x * 100).toFixed(x >= 0.995 ? 0 : 1);
    const top = r.post[best];
    $('line').innerHTML = `いちばん近いのは<b>設定${best + 1}</b>（${pc(r.post[best])}%）。設定4以上の確率は${pc(hi)}%、推定機械割は${rate.toFixed(1)}%です。` +
      (st.g < 3000 ? '<br><small>まだゲーム数が少ないので、結果は大きく動きます。</small>' : '');
    $('meter').innerHTML = SETS.map(s => `<div class="col ${s === best ? 'best' : ''}"><span class="p">${pc(r.post[s])}%</span><div class="f" style="height:${(r.post[s] / top * 84).toFixed(2)}%"></div></div>`).join('');
    $('meter').setAttribute('aria-label', SETS.map(s => `設定${s + 1} ${pc(r.post[s])}%`).join('、'));
  }
  let ticks = document.querySelector('.ticks');
  if (!ticks) { ticks = document.createElement('div'); ticks.className = 'ticks'; $('meter').after(ticks); }
  ticks.innerHTML = SETS.map(s => `<span>設定${s + 1}<small>${m.rate[s].toFixed(1)}%</small></span>`).join('');

  // 実測値と設定値の比較表
  const rows = [];
  const add = (name, n, k, d) => rows.push({name, n, k, d});
  add('BIG', st.g, st.big, m.big);
  add('REG', st.g, st.reg, m.reg);
  add('合算', st.g, st.big + st.reg, SETS.map(s => 1 / (1 / m.big[s] + 1 / m.reg[s])));
  if (useSplit(m)) {
    const ch = Math.min(st.chreg, st.reg);
    add('単独REG', st.g, st.reg - ch, m.soloReg);
    add('重複REG', st.g, ch, m.chReg);
  }
  const gt = smallTable(m, 'grape'), ct = smallTable(m, 'cherry');
  add('ブドウ', myG(), st.grape, gt && gt.v);
  add('チェリー', myG(), st.cherry, ct && ct.v);
  $('tbl').innerHTML = `<thead><tr><th>設定→</th><th>実測</th>${SETS.map(s => `<th>${s + 1}</th>`).join('')}</tr></thead><tbody>` +
    rows.map(x => {
      const obs = x.k > 0 && x.n > 0 ? x.n / x.k : null;
      let near = -1;
      if (obs && x.d) { let bd = Infinity; SETS.forEach(s => { const dd = Math.abs(Math.log(x.d[s] / obs)); if (dd < bd) { bd = dd; near = s; } }); }
      return `<tr><td>${x.name}</td><td class="obs">${fmtDen(x.n, x.k)}</td>${SETS.map(s => `<td class="${s === near ? 'near' : ''}">${x.d ? fmtTab(x.d[s]) : '—'}</td>`).join('')}</tr>`;
    }).join('') + '</tbody>';

  renderEffect(r);
  const used = r ? r.ev.map(e => e.name).join('・') : '';
  const lack = [];
  if (!gt) lack.push('ブドウ');
  if (!ct) lack.push('チェリー');
  $('used').innerHTML = '赤い下線は、実測にいちばん近い設定の値です。' + (used ? `計算に使ったもの：${esc(used)}。` : '') +
    (lack.length ? `この機種は設定別の${lack.join('・')}確率が分かっていないので、回数は数えますが計算には使いません。下の表に値を入れると使います。` : '') +
    (m.note ? `<br>${esc(m.note)}` : '') +
    `<br>数値の出典：${esc(m.src)}` +
    (m.links ? '<br>' + m.links.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join('／') : '');
}

// 要素ごとの効き：その要素だけで見たとき、いちばん近い設定がいちばん遠い設定の何倍ありそうか
function renderEffect(r) {
  if (!r) { $('eff').innerHTML = '<p class="note">回数を入れると、要素ごとにどの設定寄りか・どれだけ効いているかが出ます。</p>'; return; }
  const items = r.ev.map(e => {
    const k = Math.min(e.k, e.n);
    const ll = SETS.map(s => { const p = 1 / e.d[s]; return k * Math.log(p) + (e.n - k) * Math.log1p(-p); });
    const mx = Math.max(...ll), mn = Math.min(...ll);
    return {name:e.name, n:e.n, k, best:ll.indexOf(mx), worst:ll.indexOf(mn), lr:Math.exp(mx - mn)};
  });
  const fmtX = x => x >= 1000 ? '1000倍以上' : x >= 10 ? x.toFixed(0) + '倍' : x.toFixed(2) + '倍';
  $('eff').innerHTML = items.map(x => {
    const w = Math.min(100, Math.log10(x.lr) / 2 * 100); // 100倍で端まで
    const weak = x.lr < 1.5;
    return `<div class="er${weak ? ' weak' : ''}"><span class="en">${esc(x.name)}<small>${x.n.toLocaleString()}G中 ${x.k}回</small></span>` +
      `<span class="eb"><i style="width:${Math.max(2, w).toFixed(1)}%"></i></span>` +
      `<span class="ev">${x.lr < 1.05 ? '設定差なし<small>まだ効いていない</small>' : `設定${x.best + 1}寄り<small>設定${x.worst + 1}の${fmtX(x.lr)}${weak ? '・まだ弱い' : ''}</small>`}</span></div>`;
  }).join('') + '<p class="note">その要素だけで見たとき、いちばん近い設定が、いちばん遠い設定の何倍ありそうかです。棒が長いほど判別を動かしています（100倍で端まで）。ゲーム数が少ない要素は、どの設定でもあり得るので短くなります。</p>';
}

function renderTable() {
  const m = model(), c = st.custom[m.id] || {};
  const row = (kind, label) => `<tr><td>${label}</td>${SETS.map(s => {
    const v = c[kind] ? c[kind][s] : '';
    const ph = m[kind] ? String(m[kind][s]) : '';
    return `<td><input type="number" inputmode="decimal" step="0.01" min="1" data-kind="${kind}" data-s="${s}" value="${esc(v || '')}" placeholder="${ph}" aria-label="${label} 設定${s + 1} の分母"></td>`;
  }).join('')}</tr>`;
  $('etbl').innerHTML = `<thead><tr><th>分母（1/x の x）</th>${SETS.map(s => `<th>設定${s + 1}</th>`).join('')}</tr></thead><tbody>${row('grape', 'ブドウ')}${row('cherry', 'チェリー')}</tbody>`;
  $('tableNote').textContent = m.grape
    ? 'この機種は実戦値の表が入っています（薄い数字）。別の値を使いたいときだけ、6つすべて入れてください。'
    : 'この機種は設定別のブドウ・チェリー確率が分かっていません。信頼できる値を知っていれば、6つすべて入力すると計算に使います。';
}

// ---------- 操作 ----------
function bump(k, d, record = true) {
  const v = Math.max(0, st[k] + d);
  if (v === st[k]) return;
  st[k] = v;
  if (record) history.push([k, d]);
  if (history.length > 500) history.shift();
  save(); render();
}
function tapPad(k) {
  bump(k, 1);
  const el = $('p-' + k);
  el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit');
  if (st.vib && navigator.vibrate) navigator.vibrate(15);
}

$('model').innerHTML = MODELS.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
$('model').value = st.model;
$('model').addEventListener('change', e => { st.model = e.target.value; save(); renderTable(); render(); });

for (const k of ['g','g0','big','reg','chreg']) {
  $(k).addEventListener('input', e => {
    const v = parseInt(e.target.value, 10);
    st[k] = Number.isFinite(v) && v >= 0 ? v : 0;
    save(); render();
  });
}
document.querySelectorAll('.led[data-edit]').forEach(b => b.addEventListener('click', () => {
  const inp = $(b.dataset.edit);
  b.hidden = true; inp.hidden = false; inp.value = st[b.dataset.edit] || ''; inp.focus(); inp.select();
}));
for (const k of ['g','big','reg']) {
  const inp = $(k), done = () => { inp.hidden = true; document.querySelector(`.led[data-edit="${k}"]`).hidden = false; render(); };
  inp.addEventListener('blur', done);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') inp.blur(); });
}
document.querySelectorAll('.mi,.pl').forEach(b => b.addEventListener('click', () => bump(b.dataset.k, b.classList.contains('pl') ? 1 : -1)));
$('p-grape').addEventListener('click', () => tapPad('grape'));
$('p-cherry').addEventListener('click', () => tapPad('cherry'));
$('undo').addEventListener('click', () => {
  const h = history.pop(); if (!h) return;
  st[h[0]] = Math.max(0, st[h[0]] - h[1]);
  save(); render();
});
$('vib').addEventListener('change', e => { st.vib = e.target.checked; save(); });
$('split').addEventListener('change', e => { st.split = e.target.checked; save(); render(); });

$('etbl').addEventListener('input', e => {
  const t = e.target; if (!t.dataset.kind) return;
  const m = model();
  const c = st.custom[m.id] = st.custom[m.id] || {};
  const arr = c[t.dataset.kind] = c[t.dataset.kind] || ['','','','','',''];
  arr[+t.dataset.s] = t.value;
  save(); renderResult();
});
$('tclear').addEventListener('click', () => { delete st.custom[model().id]; save(); renderTable(); renderResult(); });

let armed = null;
$('reset').addEventListener('click', e => {
  const b = e.currentTarget, label = '回数をすべて 0 に戻す';
  if (armed) {
    clearTimeout(armed); armed = null;
    for (const k of NUMS) st[k] = 0;
    history.length = 0;
    b.classList.remove('armed'); b.textContent = label;
    save(); render();
  } else {
    b.classList.add('armed'); b.textContent = 'もう一度押すと 0 に戻します';
    armed = setTimeout(() => { armed = null; b.classList.remove('armed'); b.textContent = label; }, 4000);
  }
});

// キーボード（PCで数えるとき）：G=ブドウ C=チェリー B=BIG R=REG Z=戻す
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'g') tapPad('grape');
  else if (k === 'c') tapPad('cherry');
  else if (k === 'b') bump('big', 1);
  else if (k === 'r') bump('reg', 1);
  else if (k === 'z') $('undo').click();
});

renderTable();
render();
})();
