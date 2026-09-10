/* =========================================================================
   Трекер смачних пропозицій — логіка застосунку
   Дані зберігаються локально (localStorage). Без бекенду.
   ========================================================================= */

// ===== КОНСТАНТИ =====
const STORE_KEY = 'tasty_offers_v1';
const THEME_KEY = 'tasty_theme';

// Каталог категорій: ключ → {іконка, назва}. «Смачна» = будь-яка вигідна, не лише їжа.
const CATEGORIES = {
  food:        { icon: '🍽️', name: 'Їжа та напої' },
  grocery:     { icon: '🛒', name: 'Продукти' },
  electronics: { icon: '📱', name: 'Техніка' },
  clothing:    { icon: '👕', name: 'Одяг та взуття' },
  home:        { icon: '🏠', name: 'Дім і побут' },
  beauty:      { icon: '💄', name: 'Краса та здоров\'я' },
  travel:      { icon: '✈️', name: 'Подорожі' },
  entertainment:{ icon: '🎭', name: 'Розваги' },
  services:    { icon: '🛠️', name: 'Послуги' },
  kids:        { icon: '🧸', name: 'Дитячі товари' },
  auto:        { icon: '🚗', name: 'Авто' },
  sport:       { icon: '⚽', name: 'Спорт і хобі' },
  other:       { icon: '🏷️', name: 'Інше' },
};

// Міста України для підказок у формі та швидких фільтрів.
const CITIES = [
  'Онлайн / вся Україна',
  'Київ', 'Харків', 'Одеса', 'Дніпро', 'Львів', 'Запоріжжя', 'Кривий Ріг',
  'Миколаїв', 'Вінниця', 'Полтава', 'Чернігів', 'Черкаси', 'Житомир', 'Суми',
  'Хмельницький', 'Чернівці', 'Рівне', 'Івано-Франківськ', 'Тернопіль', 'Луцьк',
  'Ужгород', 'Кропивницький', 'Кременчук', 'Біла Церква', 'Маріуполь', 'Мелітополь',
];

// ===== СТАН =====
let offers = load();          // масив пропозицій
let filters = {
  cat: 'all',
  city: 'all',
  status: 'all',
  favOnly: false,
  search: '',
  sort: 'added-desc',
};
let formRating = 0;           // тимчасовий рейтинг у формі

// ===== ЗБЕРЕЖЕННЯ / ЗАВАНТАЖЕННЯ =====
function load(){
  try{
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? JSON.parse(raw) : [];
  }catch(e){ console.warn('Не вдалося прочитати збереження', e); return []; }
}
function save(){
  try{ localStorage.setItem(STORE_KEY, JSON.stringify(offers)); }
  catch(e){ toast('⚠ Не вдалося зберегти дані'); }
}

// ===== ДОПОМІЖНІ =====
const $ = (sel) => document.querySelector(sel);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function discount(o){
  if(!o.oldPrice || o.oldPrice <= 0 || o.newPrice >= o.oldPrice) return 0;
  return Math.round((1 - o.newPrice / o.oldPrice) * 100);
}
function money(n){
  const v = Number(n) || 0;
  return v.toLocaleString('uk-UA', { maximumFractionDigits: 2 }) + ' ₴';
}
function daysLeft(dateStr){
  if(!dateStr) return null;
  const today = new Date(); today.setHours(0,0,0,0);
  const exp = new Date(dateStr); exp.setHours(0,0,0,0);
  return Math.round((exp - today) / 86400000);
}
function esc(s){
  return String(s || '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function isExpired(o){
  const d = daysLeft(o.expiry);
  return o.status !== 'bought' && d !== null && d < 0;
}
// Ефективний статус з урахуванням дати
function effStatus(o){
  if(o.status === 'bought') return 'bought';
  if(isExpired(o)) return 'expired';
  return 'active';
}

// ===== СТАТИСТИКА =====
function renderStats(){
  const total = offers.length;
  const active = offers.filter(o => effStatus(o) === 'active').length;
  const bought = offers.filter(o => o.status === 'bought');
  const saved = bought.reduce((s,o) => s + Math.max(0, (Number(o.oldPrice)||0) - (Number(o.newPrice)||0)), 0);
  const withDisc = offers.filter(o => discount(o) > 0);
  const avg = withDisc.length ? Math.round(withDisc.reduce((s,o)=>s+discount(o),0) / withDisc.length) : 0;
  const best = offers.reduce((b,o) => discount(o) > discount(b||{}) ? o : b, null);

  $('#statTotal').textContent = total;
  $('#statActive').textContent = active;
  $('#statSaved').textContent = money(saved);
  $('#statAvg').textContent = avg + '%';
  $('#statBest').textContent = best && discount(best) > 0
    ? `${discount(best)}% · ${best.name.slice(0,18)}` : '—';
}

// ===== ФІЛЬТРИ (чіпи категорій) =====
function renderCatChips(){
  const box = $('#catFilter');
  const counts = {};
  offers.forEach(o => { counts[o.category] = (counts[o.category]||0)+1; });
  let html = `<button class="chip ${filters.cat==='all'?'active':''}" data-cat="all">Усі (${offers.length})</button>`;
  for(const [key, c] of Object.entries(CATEGORIES)){
    if(!counts[key]) continue; // показуємо лише непорожні категорії
    html += `<button class="chip ${filters.cat===key?'active':''}" data-cat="${key}">${c.icon} ${c.name} (${counts[key]})</button>`;
  }
  box.innerHTML = html;
  box.querySelectorAll('.chip').forEach(ch =>
    ch.onclick = () => { filters.cat = ch.dataset.cat; render(); });
}

// Випадайка міст: лише ті, що реально трапляються у пропозиціях (з лічильником).
function renderCityFilter(){
  const sel = $('#cityFilter');
  const counts = {};
  offers.forEach(o => { const c = o.city || ''; if(c) counts[c] = (counts[c]||0)+1; });
  const cities = Object.keys(counts).sort((a,b) => a.localeCompare(b, 'uk'));
  const cur = filters.city;
  let html = `<option value="all">🇺🇦 Усі міста (${offers.length})</option>`;
  for(const c of cities){
    html += `<option value="${esc(c)}">📍 ${esc(c)} (${counts[c]})</option>`;
  }
  sel.innerHTML = html;
  // якщо обране місто зникло (напр. видалили останню пропозицію) — скидаємо на «усі»
  sel.value = cities.includes(cur) || cur === 'all' ? cur : 'all';
  filters.city = sel.value;
}

// ===== ПОРЯДОК СОРТУВАННЯ =====
function sortOffers(list){
  const s = filters.sort;
  const by = {
    'added-desc':  (a,b) => b.added - a.added,
    'added-asc':   (a,b) => a.added - b.added,
    'discount-desc':(a,b) => discount(b) - discount(a),
    'price-asc':   (a,b) => (a.newPrice||0) - (b.newPrice||0),
    'price-desc':  (a,b) => (b.newPrice||0) - (a.newPrice||0),
    'rating-desc': (a,b) => (b.rating||0) - (a.rating||0),
    'expiry-asc':  (a,b) => {
      const da = daysLeft(a.expiry), db = daysLeft(b.expiry);
      if(da === null) return 1; if(db === null) return -1; return da - db;
    },
  };
  return list.sort(by[s] || by['added-desc']);
}

// ===== ГОЛОВНИЙ РЕНДЕР =====
function render(){
  renderCatChips();
  renderCityFilter();
  renderStats();

  const q = filters.search.trim().toLowerCase();
  let list = offers.filter(o => {
    if(filters.cat !== 'all' && o.category !== filters.cat) return false;
    if(filters.city !== 'all' && (o.city||'') !== filters.city) return false;
    if(filters.status !== 'all' && effStatus(o) !== filters.status) return false;
    if(filters.favOnly && !o.fav) return false;
    if(q){
      const hay = (o.name + ' ' + (o.place||'') + ' ' + (o.city||'') + ' ' + (o.notes||'')).toLowerCase();
      if(!hay.includes(q)) return false;
    }
    return true;
  });
  list = sortOffers(list);

  const grid = $('#grid');
  const empty = $('#empty');
  if(list.length === 0){
    grid.innerHTML = '';
    empty.hidden = false;
    // Якщо взагалі немає пропозицій — стандартний текст; інакше «нічого не знайдено»
    if(offers.length > 0){
      empty.querySelector('h2').textContent = 'Нічого не знайдено';
      empty.querySelector('p').textContent = 'Спробуй змінити фільтри або пошуковий запит.';
    }
    return;
  }
  empty.hidden = true;
  grid.innerHTML = list.map(cardHTML).join('');
  bindCards();
}

// ===== КАРТКА ПРОПОЗИЦІЇ =====
function cardHTML(o){
  const cat = CATEGORIES[o.category] || CATEGORIES.other;
  const disc = discount(o);
  const st = effStatus(o);
  const d = daysLeft(o.expiry);

  let expiryHtml = '';
  if(o.expiry){
    let cls = 'expiry', txt;
    if(d < 0){ cls += ' gone'; txt = '⌛ Прострочено'; }
    else if(d === 0){ cls += ' soon'; txt = '⏰ Сьогодні останній день'; }
    else if(d <= 3){ cls += ' soon'; txt = `⏰ ще ${d} дн.`; }
    else { txt = `📅 до ${new Date(o.expiry).toLocaleDateString('uk-UA')}`; }
    expiryHtml = `<span class="${cls}">${txt}</span>`;
  }

  const stars = o.rating ? `<span class="stars" title="Рейтинг ${o.rating}/5">${'★'.repeat(o.rating)}${'☆'.repeat(5-o.rating)}</span>` : '';
  const statusTag = st === 'bought' ? `<span class="status-tag bought">Куплено</span>`
                  : st === 'expired' ? `<span class="status-tag expired">Прострочено</span>` : '';
  const discBadge = disc > 0 ? `<span class="disc-badge ${disc<15?'small':''}">−${disc}%</span>` : '';
  const oldP = (o.oldPrice && o.oldPrice > o.newPrice) ? `<span class="price-old">${money(o.oldPrice)}</span>` : '';
  const nameHtml = o.url
    ? `<a class="card-link" href="${esc(o.url)}" target="_blank" rel="noopener"><span class="card-name">${esc(o.name)} ↗</span></a>`
    : `<span class="card-name">${esc(o.name)}</span>`;

  return `
  <article class="card ${st}" data-id="${o.id}">
    ${statusTag}
    <div class="card-top">
      <span class="card-cat">${cat.icon} ${cat.name}</span>
      <button class="card-fav ${o.fav?'on':''}" data-act="fav" title="В улюблені">${o.fav?'⭐':'☆'}</button>
    </div>
    <div class="card-body">
      ${nameHtml}
      ${placeLine(o)}
      <div class="price-row">
        <span class="price-new">${money(o.newPrice)}</span>
        ${oldP}
        ${discBadge}
      </div>
      <div class="card-meta">
        ${stars || '<span></span>'}
        ${expiryHtml || '<span></span>'}
      </div>
      ${o.notes ? `<p class="card-notes">${esc(o.notes)}</p>` : ''}
    </div>
    <div class="card-actions">
      <button class="mini-btn buy" data-act="buy">${o.status==='bought'?'↩ Повернути':'✅ Куплено'}</button>
      <button class="mini-btn" data-act="edit">✏ Змінити</button>
      <button class="mini-btn del" data-act="del">🗑</button>
    </div>
  </article>`;
}

// Рядок «заклад · місто» під назвою картки.
function placeLine(o){
  const parts = [];
  if(o.place) parts.push('🏬 ' + esc(o.place));
  if(o.city)  parts.push('📍 ' + esc(o.city));
  return parts.length ? `<p class="card-place">${parts.join(' · ')}</p>` : '<p class="card-place">&nbsp;</p>';
}

function bindCards(){
  document.querySelectorAll('.card').forEach(card => {
    const id = card.dataset.id;
    card.querySelectorAll('[data-act]').forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        const act = btn.dataset.act;
        if(act === 'fav') toggleFav(id);
        else if(act === 'buy') toggleBuy(id);
        else if(act === 'edit') openForm(id);
        else if(act === 'del') removeOffer(id);
      };
    });
  });
}

// ===== ДІЇ НАД ПРОПОЗИЦІЯМИ =====
function toggleFav(id){
  const o = offers.find(x => x.id === id); if(!o) return;
  o.fav = !o.fav; save(); render();
}
function toggleBuy(id){
  const o = offers.find(x => x.id === id); if(!o) return;
  o.status = o.status === 'bought' ? 'active' : 'bought';
  save(); render();
  toast(o.status === 'bought' ? '✅ Позначено як куплене' : '↩ Повернуто в активні');
}
function removeOffer(id){
  const o = offers.find(x => x.id === id); if(!o) return;
  if(!confirm(`Видалити «${o.name}»?`)) return;
  offers = offers.filter(x => x.id !== id);
  save(); render(); toast('🗑 Пропозицію видалено');
}

// ===== ФОРМА (додати / редагувати) =====
function initCategorySelect(){
  $('#fCategory').innerHTML = Object.entries(CATEGORIES)
    .map(([k,c]) => `<option value="${k}">${c.icon} ${c.name}</option>`).join('');
}
function initCitiesDatalist(){
  $('#citiesList').innerHTML = CITIES.map(c => `<option value="${esc(c)}">`).join('');
}
function renderStarInput(){
  $('#starInput').innerHTML = [1,2,3,4,5]
    .map(n => `<span data-n="${n}" class="${n<=formRating?'on':''}">★</span>`).join('');
  $('#starInput').querySelectorAll('span').forEach(s => {
    s.onclick = () => {
      const n = +s.dataset.n;
      formRating = (formRating === n) ? 0 : n; // повторний клік знімає
      renderStarInput();
    };
  });
}

function openForm(id){
  const modal = $('#modal');
  const form = $('#offerForm');
  form.reset();
  if(id){
    const o = offers.find(x => x.id === id);
    $('#modalTitle').textContent = 'Редагувати пропозицію';
    $('#offerId').value = o.id;
    $('#fName').value = o.name;
    $('#fCategory').value = o.category;
    $('#fCity').value = o.city || '';
    $('#fPlace').value = o.place || '';
    $('#fOld').value = o.oldPrice || '';
    $('#fNew').value = o.newPrice;
    $('#fExpiry').value = o.expiry || '';
    $('#fUrl').value = o.url || '';
    $('#fNotes').value = o.notes || '';
    $('#fFav').checked = !!o.fav;
    formRating = o.rating || 0;
  }else{
    $('#modalTitle').textContent = 'Нова пропозиція';
    $('#offerId').value = '';
    $('#fCategory').value = 'food';
    formRating = 0;
  }
  renderStarInput();
  updateDiscPreview();
  modal.hidden = false;
  setTimeout(() => $('#fName').focus(), 50);
}
function closeForm(){ $('#modal').hidden = true; }

function updateDiscPreview(){
  const old = parseFloat($('#fOld').value);
  const neu = parseFloat($('#fNew').value);
  const el = $('#discPreview');
  if(old > 0 && neu >= 0 && neu < old){
    el.textContent = '−' + Math.round((1 - neu/old) * 100) + '%';
  }else{ el.textContent = '—'; }
}

function submitForm(e){
  e.preventDefault();
  const id = $('#offerId').value;
  const data = {
    name: $('#fName').value.trim(),
    category: $('#fCategory').value,
    city: $('#fCity').value.trim(),
    place: $('#fPlace').value.trim(),
    oldPrice: parseFloat($('#fOld').value) || 0,
    newPrice: parseFloat($('#fNew').value) || 0,
    expiry: $('#fExpiry').value || '',
    url: $('#fUrl').value.trim(),
    notes: $('#fNotes').value.trim(),
    fav: $('#fFav').checked,
    rating: formRating,
  };
  if(!data.name){ toast('⚠ Вкажи назву'); return; }

  if(id){
    const o = offers.find(x => x.id === id);
    Object.assign(o, data);
    toast('💾 Збережено зміни');
  }else{
    offers.push({ id: uid(), added: Date.now(), status: 'active', ...data });
    toast('🎉 Пропозицію додано');
  }
  save(); render(); closeForm();
}

// ===== ЕКСПОРТ / ІМПОРТ =====
function exportData(){
  const blob = new Blob([JSON.stringify(offers, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `smachni-propozicii-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('⬇ Дані експортовано');
}
function importData(file){
  const reader = new FileReader();
  reader.onload = () => {
    try{
      const data = JSON.parse(reader.result);
      if(!Array.isArray(data)) throw new Error('bad');
      // легка валідація/нормалізація
      const clean = data.filter(o => o && o.name).map(o => ({
        id: o.id || uid(),
        added: o.added || Date.now(),
        name: String(o.name),
        category: CATEGORIES[o.category] ? o.category : 'other',
        city: o.city || '',
        place: o.place || '',
        oldPrice: Number(o.oldPrice) || 0,
        newPrice: Number(o.newPrice) || 0,
        expiry: o.expiry || '',
        url: o.url || '',
        notes: o.notes || '',
        fav: !!o.fav,
        rating: Math.min(5, Math.max(0, parseInt(o.rating)||0)),
        status: ['active','bought'].includes(o.status) ? o.status : 'active',
      }));
      if(offers.length && !confirm(`Імпортувати ${clean.length} пропозицій? Наявні (${offers.length}) буде замінено.`)) return;
      offers = clean;
      save(); render();
      toast(`⬆ Імпортовано ${clean.length} пропозицій`);
    }catch(err){ toast('⚠ Помилка: некоректний файл'); }
  };
  reader.readAsText(file);
}

// ===== ТЕМА =====
function initTheme(){
  const saved = localStorage.getItem(THEME_KEY);
  const dark = saved ? saved === 'dark'
    : window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(dark);
}
function applyTheme(dark){
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  $('#themeBtn').textContent = dark ? '☀️' : '🌙';
  localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
}

// ===== ТОСТ =====
let toastTimer;
function toast(msg){
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.hidden = true, 2400);
}

// ===== ДЕМО-ДАНІ (за першого запуску) =====
function seedDemo(){
  if(offers.length) return;
  const today = new Date();
  const plus = (d) => { const x = new Date(today); x.setDate(x.getDate()+d); return x.toISOString().slice(0,10); };
  offers = [
    { id: uid(), added: Date.now()-6e6, name:'Піца «Пепероні» 30 см', category:'food', city:'Львів', place:'Pizza Bro', oldPrice:249, newPrice:179, expiry:plus(2), url:'', notes:'Тільки самовивіз у будні до 16:00', fav:true, rating:5, status:'active' },
    { id: uid(), added: Date.now()-5e6, name:'Смартфон Xiaomi Redmi Note 13', category:'electronics', city:'Онлайн / вся Україна', place:'Rozetka', oldPrice:9999, newPrice:7499, expiry:plus(4), url:'', notes:'−25% за промокодом, доставка Новою поштою', fav:true, rating:5, status:'active' },
    { id: uid(), added: Date.now()-4e6, name:'Зимова куртка The North Face', category:'clothing', city:'Київ', place:'Intertop', oldPrice:5200, newPrice:3120, expiry:plus(6), url:'', notes:'Розпродаж колекції минулого сезону', fav:false, rating:4, status:'active' },
    { id: uid(), added: Date.now()-3e6, name:'Тур у Карпати на 3 дні', category:'travel', city:'Івано-Франківськ', place:'Coral Travel', oldPrice:6500, newPrice:4900, expiry:plus(9), url:'', notes:'Проживання + сніданки, група до 12 осіб', fav:true, rating:5, status:'active' },
    { id: uid(), added: Date.now()-2e6, name:'Квитки на концерт', category:'entertainment', city:'Харків', place:'Concert.ua', oldPrice:800, newPrice:560, expiry:plus(0), url:'', notes:'Акція «−30% останній день»', fav:false, rating:4, status:'active' },
    { id: uid(), added: Date.now()-15e5, name:'Набір каструль Rondell', category:'home', city:'Дніпро', place:'Comfy', oldPrice:2400, newPrice:1680, expiry:plus(-1), url:'', notes:'', fav:false, rating:3, status:'active' },
    { id: uid(), added: Date.now()-5e5, name:'Абонемент у спортзал (3 міс)', category:'sport', city:'Одеса', place:'Sport Life', oldPrice:3000, newPrice:1950, expiry:plus(1), url:'', notes:'Чорна п’ятниця', fav:false, rating:4, status:'bought' },
  ];
  save();
}

// ===== ІНІЦІАЛІЗАЦІЯ =====
function init(){
  initTheme();
  initCategorySelect();
  initCitiesDatalist();
  seedDemo();
  render();

  // події верхньої панелі
  $('#addBtn').onclick = () => openForm();
  $('#themeBtn').onclick = () =>
    applyTheme(document.documentElement.getAttribute('data-theme') !== 'dark');
  $('#exportBtn').onclick = exportData;
  $('#importBtn').onclick = () => $('#importFile').click();
  $('#importFile').onchange = (e) => { if(e.target.files[0]) importData(e.target.files[0]); e.target.value=''; };

  // модалка
  $('#closeModal').onclick = closeForm;
  $('#cancelBtn').onclick = closeForm;
  $('#offerForm').onsubmit = submitForm;
  $('#modal').onclick = (e) => { if(e.target.id === 'modal') closeForm(); };
  $('#fOld').oninput = updateDiscPreview;
  $('#fNew').oninput = updateDiscPreview;
  document.addEventListener('keydown', (e) => { if(e.key === 'Escape' && !$('#modal').hidden) closeForm(); });

  // фільтри
  $('#search').oninput = (e) => { filters.search = e.target.value; render(); };
  $('#cityFilter').onchange = (e) => { filters.city = e.target.value; render(); };
  $('#statusFilter').onchange = (e) => { filters.status = e.target.value; render(); };
  $('#sortBy').onchange = (e) => { filters.sort = e.target.value; render(); };
  $('#favOnly').onchange = (e) => { filters.favOnly = e.target.checked; render(); };
}

document.addEventListener('DOMContentLoaded', init);
