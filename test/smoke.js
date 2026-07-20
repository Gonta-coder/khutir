// Легкий смоук-тест для чистих функцій khutir-source_3.html — без npm, без збірки.
// Запуск: node test/smoke.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC_PATH = path.join(__dirname, '..', 'khutir-source_3.html');
const html = fs.readFileSync(SRC_PATH, 'utf8');
const m = html.match(/<script>([\s\S]*)<\/script>/);
if (!m) { console.error('Не знайшов <script> у файлі.'); process.exit(1); }
const src = m[1];

// ---- мінімальний DOM/canvas-шим: жодного реального рендеру, лише щоб top-level код
// (resize(); newGame(); requestAnimationFrame(loop);) відпрацював без винятків ----
function fakeCtx() {
  const noop = () => fakeCtx.self;
  const c = {};
  ['fillRect', 'strokeRect', 'clearRect', 'beginPath', 'closePath', 'moveTo', 'lineTo',
   'arc', 'ellipse', 'quadraticCurveTo', 'bezierCurveTo', 'fill', 'stroke', 'save', 'restore',
   'translate', 'scale', 'rotate', 'rect', 'clip', 'drawImage', 'setLineDash']
    .forEach(k => c[k] = noop);
  let _fs = '#000', _ss = '#000', _lw = 1;
  Object.defineProperty(c, 'fillStyle', { get: () => _fs, set: v => _fs = v });
  Object.defineProperty(c, 'strokeStyle', { get: () => _ss, set: v => _ss = v });
  Object.defineProperty(c, 'lineWidth', { get: () => _lw, set: v => _lw = v });
  c.imageSmoothingEnabled = true;
  return c;
}
function fakeEl(tag) {
  const kids = [];
  const el = {
    tagName: (tag || 'div').toUpperCase(),
    style: {}, dataset: {}, classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} },
    children: kids,
    _text: '', _html: '',
    get textContent() { return this._text; }, set textContent(v) { this._text = String(v); },
    get innerHTML() { return this._html; }, set innerHTML(v) { this._html = String(v); },
    value: '', width: 0, height: 0, checked: false, disabled: false,
    getContext() { return fakeCtx(); },
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
    appendChild(c) { kids.push(c); return c; },
    append(...cs) { kids.push(...cs); },
    remove() {},
    addEventListener() {}, removeEventListener() {},
    setAttribute() {}, getAttribute() { return null; },
    click() {}, focus() {}, select() {},
    querySelector() { return fakeEl('div'); },
    querySelectorAll() { return []; },
  };
  return el;
}
const elCache = new Map();
const document = {
  body: fakeEl('body'),
  createElement: tag => fakeEl(tag),
  getElementById(id) {
    if (!elCache.has(id)) elCache.set(id, fakeEl('div'));
    return elCache.get(id);
  },
  querySelectorAll() { return []; },
  querySelector() { return fakeEl('div'); },
  execCommand() { return true; },
  addEventListener() {},
};
const localStorageStub = (() => {
  const store = new Map();
  return {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  };
})();

const sandbox = {
  document,
  localStorage: localStorageStub,
  innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
  addEventListener() {},
  removeEventListener() {},
  requestAnimationFrame() { /* деліберативно no-op: не женемо гру-цикл під час тестів */ },
  cancelAnimationFrame() {},
  setTimeout, clearTimeout, setInterval, clearInterval,
  Blob: class { constructor() {} },
  URL: { createObjectURL: () => 'blob:stub', revokeObjectURL() {} },
  FileReader: class { readAsText() {} },
  console,
  Math, JSON, Date,
  atob: str => Buffer.from(str, 'base64').toString('binary'),
  btoa: str => Buffer.from(str, 'binary').toString('base64'),
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
const ctx = vm.createContext(sandbox);

try {
  vm.runInContext(src, ctx, { filename: 'khutir-source_3.html:inline-script' });
} catch (e) {
  console.error('Не вдалось завантажити гру в тестове середовище:', e.stack || e);
  process.exit(1);
}

// ---- assertion helpers ----
let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; }
  else { fail++; console.error(`✗ ${label}\n  очікував: ${JSON.stringify(expected)}\n  отримав:  ${JSON.stringify(actual)}`); }
}
function ok(cond, label) {
  if (cond) { pass++; }
  else { fail++; console.error(`✗ ${label}`); }
}
const run = ctx.__proto__ === undefined ? null : null; // noop, keep lints quiet
const call = (expr) => vm.runInContext(expr, ctx);

// ---- fixtures: скидаємо стан гри перед кожним блоком тестів ----
function freshState() {
  call('newGame()');
}

// === canPay / pay / costStr ===
freshState();
call('S.w=10; S.c=5; S.g=0;');
eq(call('canPay({w:10,c:5})'), true, 'canPay: точна відповідність ресурсів');
eq(call('canPay({w:11})'), false, 'canPay: бракує ресурсу');
eq(call('canPay({})'), true, 'canPay: порожня вартість завжди по кишені');

// === OUTCAP / saltCap: підіймаються Мурованою коморою (skl рівня 2) ===
freshState();
call("S.b=[{t:'skl',x:1,y:1,l:1,cd:0}];");
eq(call('OUTCAP()'), 15, 'OUTCAP: 15 без Мурованої комори');
eq(call('saltCap()'), 30, 'saltCap: 30 без Мурованої комори');
call("S.b=[{t:'skl',x:1,y:1,l:2,cd:0}];");
eq(call('OUTCAP()'), 22, 'OUTCAP: 22 з Мурованою коморою (skl рівень 2)');
eq(call('saltCap()'), 45, 'saltCap: 45 з Мурованою коморою (skl рівень 2)');
// будівля в процесі знесення/ще недобудована (cd>0) не рахується
call("S.b=[{t:'skl',x:1,y:1,l:2,cd:1}];");
eq(call('OUTCAP()'), 15, 'OUTCAP: недобудована skl рівня 2 (cd>0) не рахується');

// === defTot: kuznya/vezha/garm подвоюються на рівні 2, стрільці й козаки додаються прямо ===
freshState();
call("S.koz=3; S.away=0; S.serd=1; S.strl=2;");
call("S.b=[{t:'kuznya',x:1,y:1,l:1,cd:0},{t:'vezha',x:2,y:1,l:1,cd:0},{t:'garm',x:3,y:1,l:1,cd:0}];");
eq(call('defTot()'), 2 + 3 + 3 + 3 + 1 + 2, 'defTot: рівень 1 (kuznya2+vezha3+garm3) + koz3+serd1+strl2');
call("S.b=[{t:'kuznya',x:1,y:1,l:2,cd:0},{t:'vezha',x:2,y:1,l:2,cd:0},{t:'garm',x:3,y:1,l:2,cd:0}];");
eq(call('defTot()'), 4 + 5 + 5 + 3 + 1 + 2, 'defTot: рівень 2 (kuznya4+vezha5+garm5) + koz3+serd1+strl2');

// === popMax: hata дає +4, рівень 2 — +6 ===
freshState();
call("S.b=[{t:'hata',x:1,y:1,l:1,cd:0},{t:'hata',x:2,y:1,l:2,cd:0}];");
eq(call('popMax()'), 2 + 4 + 6, 'popMax: база 2 + звичайна хата 4 + біла хата з садком 6');

// === prodRate: рівень 2 подвоює виробіток для симетричних будівель ===
freshState();
call("S.mor=50;"); // mk=.8+.4*.5=1.0 — без цього Math.round(amt*mk) ламає точне подвоєння
const khlivL1 = call("prodRate({t:'khliv',wk:1,l:1,wd:0})");
const khlivL2 = call("prodRate({t:'khliv',wk:1,l:2,wd:0})");
ok(khlivL2.amt === khlivL1.amt * 2, `khliv: рівень 2 подвоює виробіток (l1=${khlivL1.amt}, l2=${khlivL2.amt})`);
const pasikaL1 = call("prodRate({t:'pasika',wk:1,l:1,wd:0})");
const pasikaL2 = call("prodRate({t:'pasika',wk:1,l:2,wd:0})");
ok(pasikaL2.amt === pasikaL1.amt * 2 || pasikaL1.amt === 0, `pasika: рівень 2 подвоює виробіток (l1=${pasikaL1.amt}, l2=${pasikaL2.amt})`);
// pek/sol залежать від передумов (vitryak/ryba) і запасу зерна — без них 0 незалежно від рівня
const pekNoMill = call("prodRate({t:'pek',wk:1,l:2,wd:0})");
eq(pekNoMill.amt, 0, 'pek: 0 без вітряка навіть на рівні 2');
call("S.b=[{t:'vitryak',x:1,y:1,l:1,cd:0}]; S.f=50;");
const pekL1 = call("prodRate({t:'pek',wk:1,l:1,wd:0})");
const pekL2 = call("prodRate({t:'pek',wk:1,l:2,wd:0})");
eq(pekL1.amt, 7, 'pek: 7₴/день з вітряком, рівень 1');
eq(pekL2.amt, 14, 'pek: 14₴/день з вітряком, рівень 2 (подвоєння)');

// === prices/bizVal: рівень 2 бізнес-будівлі рахується вдвічі у податковій базі ===
freshState();
call("S.b=[{t:'korchma',x:1,y:1,l:1,cd:0}];");
eq(call('bizVal()'), 1, 'bizVal: одна корчма рівня 1 = 1');
call("S.b=[{t:'korchma',x:1,y:1,l:2,cd:0}];");
eq(call('bizVal()'), 2, 'bizVal: корчма рівня 2 рахується як 2');

console.log(`\n${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
