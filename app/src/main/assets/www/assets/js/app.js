/* MatiX TV — live TV, remote-first. No build step, no framework. */
(() => {
'use strict';

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const body = document.body;
const fa = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
  }
  kids.forEach(k => k && n.append(k));
  return n;
}
function icon(name, cls = '') {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('class', 'ico ' + cls); s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#' + name);
  s.appendChild(u); return s;
}
const store = {
  get(k, d) { try { const v = localStorage.getItem('matix.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('matix.' + k, JSON.stringify(v)); } catch {} },
  clear() { try { Object.keys(localStorage).filter(k => k.startsWith('matix.')).forEach(k => localStorage.removeItem(k)); } catch {} }
};
const sess = {
  get(k, d) { try { const v = sessionStorage.getItem('matix.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { sessionStorage.setItem('matix.' + k, JSON.stringify(v)); } catch {} }
};

/* ---------- state ---------- */
let cfg = { brand: 'MatiX TV', defaultQuality: 'best', proxyBase: '', bannerMs: 4500, tvMode: 'auto' };
let cats = [], channels = [], byId = new Map();
let cur = -1;                       // index in channels
let started = false;
let favs = new Set(store.get('favs', []));
let recents = store.get('recents', []);
let dead = new Set(sess.get('dead', []));
let good = new Set(sess.get('good', []));
let qualityPref = store.get('quality', null);       // 'best' | 'auto'
let uiScale = store.get('ui', 1);
let tvPref = store.get('tv', null);
let glassPref = store.get('glass', 'light');      // 'light' | 'blur'                 // 'auto' | 'on' | 'off'
let volume = store.get('volume', 1), muted = false;
let guideCat = 'all', guideQuery = '';

/* ---------- data ---------- */
const okUrl = (u, allowHttp = true) => { try { const p = new URL(u, location.href); return p.protocol === 'https:' || (allowHttp && p.protocol === 'http:') ? p.href : ''; } catch { return ''; } };
function sanitize(data) {
  const cs = Array.isArray(data.categories) ? data.categories.filter(c => c && typeof c.id === 'string' && typeof c.title === 'string') : [];
  const ids = new Set(cs.map(c => c.id));
  const out = [];
  for (const c of (Array.isArray(data.channels) ? data.channels : [])) {
    if (!c || typeof c.title !== 'string') continue;
    const url = okUrl(c.streamUrl); if (!url) continue;
    out.push({
      id: String(c.id), number: Number(c.number) || out.length + 1, title: c.title.slice(0, 80),
      originalTitle: typeof c.originalTitle === 'string' ? c.originalTitle.slice(0, 80) : '',
      logo: okUrl(c.logo || '', false), category: ids.has(c.category) ? c.category : 'other',
      description: typeof c.description === 'string' ? c.description : '', streamUrl: url,
      streamType: c.streamType === 'mp4' ? 'mp4' : 'hls', q: Array.isArray(c.availableQualities) ? c.availableQualities.map(String) : [],
      sourceName: String(c.sourceName || ''), status: String(c.status || '')
    });
  }
  return { cs, out };
}
async function load() {
  try { const r = await fetch('data/settings.json', { cache: 'no-cache' }); if (r.ok) cfg = { ...cfg, ...(await r.json()) }; } catch {}
  const r = await fetch('data/channels.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('channels');
  const { cs, out } = sanitize(await r.json());
  cats = cs; channels = out; byId = new Map(out.map((c, i) => [c.id, i]));
  if (qualityPref !== 'best' && qualityPref !== 'auto') qualityPref = (cfg.defaultQuality === 'auto' || body.classList.contains('lite')) ? 'auto' : 'best';
}

/* ---------- ui bits ---------- */
const hue = s => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
function logoEl(ch, size) {
  const d = el('div', { class: 'logo ' + size });
  d.style.setProperty('--h', hue(ch.title));
  const init = () => { d.textContent = (ch.title.trim()[0] || '?').toUpperCase(); };
  if (ch.logo) {
    const img = el('img', { alt: ch.title, loading: 'lazy', referrerpolicy: 'no-referrer', decoding: 'async' });
    img.addEventListener('error', () => { img.remove(); init(); }, { once: true });
    img.src = ch.logo; d.append(img);
  } else init();
  return d;
}
let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false; t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms);
}
const catTitle = id => (cats.find(c => c.id === id) || {}).title || '';
let bannerT;
function showBanner(ch, ms = cfg.bannerMs) {
  $('#banner-title').textContent = ch.title;
  $('#banner-num').textContent = fa(ch.number);
  setBannerSub(ch);
  const lg = $('#banner-logo'); lg.replaceWith(Object.assign(logoEl(ch, 'lg'), { id: 'banner-logo' }));
  body.classList.add('show-banner');
  clearTimeout(bannerT); bannerT = setTimeout(() => body.classList.remove('show-banner'), ms);
}
let liveQ = '';
function setBannerSub(ch) {
  $('#banner-sub').textContent = catTitle(ch.category) + (favs.has(ch.id) ? ' · علاقه‌مندی' : '');
  const chip = $('#banner-q'); const q = liveQ || (ch.q[0] || '');
  chip.hidden = !q; chip.textContent = q;
}
let osdT;
function osd(iconId, frac, text) {
  const o = $('#osd'); o.hidden = false;
  $('#osd-icon use').setAttribute('href', iconId); $('#osd-fill').style.width = Math.round(frac * 100) + '%'; $('#osd-text').textContent = text;
  clearTimeout(osdT); osdT = setTimeout(() => o.hidden = true, 1400);
}

/* ---------- TV detection ---------- */
const isTvUA = /SMART-?TV|Tizen|Web0S|WebOS|HbbTV|NetCast|VIDAA|BRAVIA|AFTM|AFTT|AFTS|CrKey|Roku|Viera|Opera TV|SonyDTV|PHILIPSTV/i.test(navigator.userAgent);
function applyTv() {
  const pref = tvPref || cfg.tvMode || 'auto';
  const auto = isTvUA || (matchMedia('(pointer:none)').matches && screen.width >= 1280);
  const on = pref === 'on' || (pref === 'auto' && auto);
  body.classList.toggle('tv', on);
  body.classList.toggle('lite', on || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 2);
  body.classList.toggle('blur', glassPref === 'blur');
  document.documentElement.style.setProperty('--ui', uiScale * (on ? 1.15 : 1));
}

/* ---------- player ---------- */
const video = $('#video');
let hls = null, loadT = null, token = 0, tried = { proxy: false, net: 0, media: 0 }, levels = [], stalls = [], levelSel = null, state = 'idle';

function setState(s) {
  state = s;
  $('#tuning').hidden = s !== 'loading';
  $('#fail').hidden = s !== 'error';
  $('#blocked').hidden = s !== 'blocked';
  body.classList.toggle('playing', s === 'playing' || s === 'buffering');
  syncPlayBtn();
}
function teardown() {
  clearTimeout(loadT);
  if (hls) { try { hls.destroy(); } catch {} hls = null; }
  video.removeAttribute('src'); try { video.load(); } catch {}
  levels = []; liveQ = ''; stalls = [];
}
const REASONS = {
  network: ['اتصال برقرار نشد', 'منبع پخش پاسخ نداد. ممکن است این شبکه الان خاموش باشد، یا منبع اجازه‌ی پخش در این سایت را ندهد (CORS / محدودیت دامنه).'],
  timeout: ['پاسخ دیر رسید', 'شبکه بعد از چند ثانیه شروع به پخش نکرد. می‌توانید دوباره تلاش کنید یا شبکه‌ی دیگری را انتخاب کنید.'],
  media: ['خطا در تصویر', 'مرورگر نتوانست این جریان تصویر را رمزگشایی کند.'],
  mixed: ['منبع ناامن', 'این شبکه فقط روی http پخش می‌شود و مرورگر اجازه‌ی پخش آن را در یک سایت https نمی‌دهد.'],
  unsupported: ['مرورگر پشتیبانی نمی‌کند', 'این مرورگر پخش HLS را پشتیبانی نمی‌کند.'],
  offline: ['اینترنت قطع است', 'اتصال اینترنت شما قطع شده؛ با وصل شدن دوباره، پخش خودکار ادامه پیدا می‌کند.']
};
function fail(reason, my) {
  if (my !== token) return;
  const ch = channels[cur];
  if (!tried.proxy && cfg.proxyBase && ['network', 'timeout', 'mixed'].includes(reason)) { tried.proxy = true; toast('تلاش از مسیر پروکسی'); return start(ch, true); }
  teardown();
  if (ch) { dead.add(ch.id); good.delete(ch.id); sess.set('dead', [...dead]); sess.set('good', [...good]); refreshDots(); }
  const [t, m] = REASONS[navigator.onLine ? reason : 'offline'] || REASONS.network;
  $('#fail-title').textContent = t; $('#fail-msg').textContent = m;
  setState('error');
  setTimeout(() => { if (state === 'error' && !body.classList.contains('guide-open') && !body.classList.contains('menu-open')) $('#fail-retry').focus({ preventScroll: true }); }, 60);
}
function proxied(u) { return cfg.proxyBase + (cfg.proxyBase.includes('?') ? '&' : '?') + 'u=' + encodeURIComponent(u); }

function start(ch, keepTried) {
  if (!ch) return;
  const my = ++token; teardown();
  if (!keepTried) tried = { proxy: false, net: 0, media: 0 };
  setState('loading');
  $('#tuning-name').textContent = ch.title;
  $('#tuning-logo').replaceWith(Object.assign(logoEl(ch, 'xl'), { id: 'tuning-logo' }));
  $('#tuning-sub').textContent = 'در حال برقراری ارتباط…';
  let url = ch.streamUrl;
  const needProxy = tried.proxy && cfg.proxyBase;
  if (location.protocol === 'https:' && !window.MatixNative && url.startsWith('http:') && !needProxy) { if (cfg.proxyBase) { tried.proxy = true; } else return fail('mixed', my); }
  if (tried.proxy && cfg.proxyBase) url = proxied(ch.streamUrl);
  video.volume = volume; video.muted = muted;
  loadT = setTimeout(() => fail('timeout', my), 25000);

  if (ch.streamType === 'mp4') { video.src = url; }
  else if (window.Hls && Hls.isSupported()) {
    hls = new Hls({
      enableWorker: true, lowLatencyMode: false, capLevelToPlayerSize: false, startLevel: -1,
      abrEwmaDefaultEstimate: 8e6, abrBandWidthFactor: .9, abrBandWidthUpFactor: .8,
      maxBufferLength: body.classList.contains('lite') ? 20 : 30, maxMaxBufferLength: 40, backBufferLength: 10,
      manifestLoadingMaxRetry: 1, manifestLoadingRetryDelay: 600, levelLoadingMaxRetry: 3, fragLoadingMaxRetry: 4
    });
    hls.on(Hls.Events.MANIFEST_PARSED, (_, d) => {
      levels = d.levels.map((l, i) => ({ i, h: l.height || 0, b: l.bitrate || 0 })).sort((a, b) => (b.h - a.h) || (b.b - a.b));
      applyQuality();
    });
    hls.on(Hls.Events.LEVEL_SWITCHED, (_, d) => {
      const l = hls && hls.levels[d.level]; if (!l) return;
      liveQ = l.height ? l.height + 'p' : ''; setBannerSub(channels[cur]);
    });
    hls.on(Hls.Events.ERROR, (_, d) => {
      if (my !== token) return;
      if (!d.fatal) {
        if (d.details === 'bufferStalledError') {
          const n = Date.now(); stalls = stalls.filter(t => n - t < 25000); stalls.push(n);
          if (stalls.length >= 3 && hls && hls.currentLevel !== -1 && levelSel === null && qualityPref === 'best') {
            hls.currentLevel = -1; toast('برای روان‌تر شدن، کیفیت روی خودکار رفت'); stalls = [];
          }
        } return;
      }
      if (d.type === Hls.ErrorTypes.NETWORK_ERROR) {
        const code = d.response && d.response.code;
        if (code === 404 || code === 403 || code === 410 || (d.details === 'manifestLoadError' && tried.net >= 1)) fail('network', my);
        else if (tried.net++ < 2) setTimeout(() => hls && my === token && hls.startLoad(), 800); else fail('network', my);
      } else if (d.type === Hls.ErrorTypes.MEDIA_ERROR) {
        if (tried.media++ < 2) hls.recoverMediaError(); else fail('media', my);
      } else fail('network', my);
    });
    hls.loadSource(url); hls.attachMedia(video);
  } else if (video.canPlayType('application/vnd.apple.mpegurl')) { video.src = url; }
  else return fail('unsupported', my);

  const p = video.play();
  if (p && p.catch) p.catch(e => { if (my === token && e && e.name === 'NotAllowedError') { clearTimeout(loadT); setState('blocked'); } });
}
function applyQuality() {
  if (!hls || !levels.length) return;
  if (levelSel !== null) { const l = levels.find(x => x.h === levelSel); hls.currentLevel = l ? l.i : -1; return; }
  hls.currentLevel = qualityPref === 'best' ? levels[0].i : -1;
  if (qualityPref === 'auto' && body.classList.contains('lite')) { const c = levels.find(l => l.h && l.h <= 1080); hls.autoLevelCapping = c ? c.i : -1; } else hls.autoLevelCapping = -1;
  if (qualityPref === 'best') { liveQ = levels[0].h ? levels[0].h + 'p' : ''; setBannerSub(channels[cur]); }
}
video.addEventListener('playing', () => {
  clearTimeout(loadT); setState('playing');
  const ch = channels[cur]; if (!ch) return;
  dead.delete(ch.id); good.add(ch.id); sess.set('dead', [...dead]); sess.set('good', [...good]); refreshDots();
  requestWake();
});
video.addEventListener('waiting', () => { if (state === 'playing') { clearTimeout(video._w); video._w = setTimeout(() => { if (state === 'playing' && video.readyState < 3) $('#tuning').hidden = false, $('#tuning-sub').textContent = 'در حال بارگذاری…'; }, 900); } });
video.addEventListener('playing', () => { clearTimeout(video._w); $('#tuning').hidden = true; });
video.addEventListener('pause', syncPlayBtn); video.addEventListener('play', syncPlayBtn);
video.addEventListener('error', () => { if (video.getAttribute('src')) fail('media', token); });
video.addEventListener('timeupdate', () => { if (state === 'playing' && channels[cur] && Math.floor(video.currentTime) % 5 === 0) saveLast(); });
function syncPlayBtn() {
  const b = $('#c-play use'); if (b) b.setAttribute('href', video.paused && state === 'playing' ? '#i-play' : '#i-pause');
}
let wake = null;
async function requestWake() { try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => wake = null); } } catch {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state === 'playing') requestWake(); });
window.addEventListener('online', () => { if (state === 'error') retry(); });
function saveLast() { const ch = channels[cur]; if (ch) store.set('last', ch.id); }
function retry() { start(channels[cur]); }

/* ---------- tuning ---------- */
let zapT;
function tuneTo(i, { instant = false, fromGuide = false } = {}) {
  if (!channels.length) return;
  cur = (i + channels.length) % channels.length;
  const ch = channels[cur];
  saveLast(); recents = [ch.id, ...recents.filter(x => x !== ch.id)].slice(0, 20); store.set('recents', recents);
  showBanner(ch); syncFav(); markNow();
  clearTimeout(zapT);
  setState('loading'); teardown(); $('#tuning-name').textContent = ch.title;
  $('#tuning-logo').replaceWith(Object.assign(logoEl(ch, 'xl'), { id: 'tuning-logo' }));
  body.classList.remove('playing');
  zapT = setTimeout(() => start(ch), instant ? 0 : 380);
  if ('mediaSession' in navigator) { try { navigator.mediaSession.metadata = new MediaMetadata({ title: ch.title, artist: 'MatiX TV', artwork: ch.logo ? [{ src: ch.logo }] : [] }); } catch {} }
}
function zap(dir) {
  let i = cur, n = channels.length;
  for (let k = 0; k < n; k++) { i = (i + dir + n) % n; if (!dead.has(channels[i].id) || k === n - 1) break; }
  tuneTo(i);
}

/* ---------- guide ---------- */
const CAT_ICON = { all: 'i-list', fav: 'i-star', recent: 'i-clock' };
function catsList() {
  const base = [{ id: 'all', title: 'همه', n: channels.length }, { id: 'fav', title: 'علاقه‌مندی', n: favs.size }, { id: 'recent', title: 'اخیر', n: recents.length }];
  cats.forEach(c => { const n = channels.filter(x => x.category === c.id).length; if (n) base.push({ id: c.id, title: c.title, n }); });
  return base;
}
function renderCats() {
  const box = $('#cats'); box.textContent = '';
  for (const c of catsList()) {
    const b = el('button', { class: 'cbtn lg cat' + (c.id === guideCat ? ' sel' : ''), role: 'tab', 'aria-selected': String(c.id === guideCat), 'aria-label': c.title, 'data-cat': c.id },
      icon(CAT_ICON[c.id] || ('c-' + c.id), c.id === 'fav' && c.id === guideCat ? 'fill' : ''), el('span', { class: 'cbtn-cap', text: c.title }));
    b.addEventListener('click', () => { guideCat = c.id; renderCats(); renderList(); b.focus ? $('#cats [data-cat="' + c.id + '"]').focus() : 0; });
    b.addEventListener('focus', () => { if (guideCat !== c.id && body.classList.contains('guide-open') && !body.classList.contains('pointer')) { guideCat = c.id; renderCats(); renderList(); const nb = $('#cats [data-cat="' + c.id + '"]'); nb && nb.focus({ preventScroll: true }); nb && nb.scrollIntoView({ inline: 'center', block: 'nearest' }); } });
    box.append(b);
  }
}
function filtered() {
  let l = channels;
  if (guideCat === 'fav') l = l.filter(c => favs.has(c.id));
  else if (guideCat === 'recent') l = recents.map(id => channels[byId.get(id)]).filter(Boolean);
  else if (guideCat !== 'all') l = l.filter(c => c.category === guideCat);
  const q = guideQuery.trim().toLowerCase().replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک');
  if (q) l = channels.filter(c => (c.title + ' ' + c.originalTitle + ' ' + catTitle(c.category) + ' ' + c.number).toLowerCase().replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').includes(q));
  return l;
}
let renderTok = 0;
function rowEl(ch) {
  const isNow = channels[cur] && channels[cur].id === ch.id;
  const st = good.has(ch.id) ? 'ok' : dead.has(ch.id) ? 'bad' : '';
  const main = el('button', { class: 'row-main', 'data-id': ch.id },
    el('span', { class: 'row-num', text: fa(ch.number) }), logoEl(ch, 'md'),
    el('span', { class: 'row-text' }, el('b', { text: ch.title }), el('small', { text: catTitle(ch.category) + (ch.originalTitle ? ' · ' + ch.originalTitle : '') })),
    ch.q[0] ? el('span', { class: 'chip', text: ch.q[0] }) : null, el('i', { class: 'dot ' + st, 'data-dot': ch.id }));
  main.addEventListener('click', () => { closeGuide(); tuneTo(byId.get(ch.id), { instant: true }); });
  const star = el('button', { class: 'star' + (favs.has(ch.id) ? ' on' : ''), 'aria-label': 'علاقه‌مندی', 'aria-pressed': String(favs.has(ch.id)) }, icon('i-star'));
  star.addEventListener('click', () => { toggleFav(ch.id); star.classList.toggle('on', favs.has(ch.id)); star.setAttribute('aria-pressed', String(favs.has(ch.id))); });
  return el('div', { class: 'row' + (isNow ? ' now' : '') + (dead.has(ch.id) ? ' dead' : ''), role: 'listitem', 'data-row': ch.id }, main, star);
}
function renderList() {
  const box = $('#list'); box.textContent = '';
  const l = filtered(), tok = ++renderTok;
  if (!l.length) { box.append(el('p', { class: 'empty', text: guideQuery ? 'شبکه‌ای با این نام پیدا نشد.' : guideCat === 'fav' ? 'هنوز شبکه‌ی مورد علاقه‌ای نداری. روی ستاره‌ی هر شبکه بزن.' : 'اینجا چیزی نیست.' })); return; }
  // build in small chunks so the TV never freezes while opening the guide
  const nowIdx = channels[cur] ? l.findIndex(c => c.id === channels[cur].id) : -1;
  let i = 0, size = Math.max(24, nowIdx + 8);
  (function pump() {
    if (tok !== renderTok) return;
    const frag = document.createDocumentFragment();
    for (const end = Math.min(l.length, i + size); i < end; i++) frag.append(rowEl(l[i]));
    box.append(frag); size = 40;
    if (i < l.length) setTimeout(pump, 24);
  })();
}
function refreshDots() {
  document.querySelectorAll('[data-dot]').forEach(d => { const id = d.dataset.dot; d.className = 'dot ' + (good.has(id) ? 'ok' : dead.has(id) ? 'bad' : ''); d.closest('.row').classList.toggle('dead', dead.has(id)); });
}
function markNow() { document.querySelectorAll('.row.now').forEach(r => r.classList.remove('now')); const ch = channels[cur]; if (!ch) return; const r = $('[data-row="' + ch.id + '"]'); r && r.classList.add('now'); }
function openGuide() {
  closeMenu(); guideCat = 'all'; guideQuery = ''; $('#q').value = '';
  renderCats(); renderList();
  body.classList.add('guide-open'); $('#guide').setAttribute('aria-hidden', 'false'); body.classList.add('show-controls');
  setTimeout(() => { const ch = channels[cur]; const t = (ch && $('[data-id="' + ch.id + '"]')) || $('.row-main') || $('#guide-close'); if (t) { t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'center' }); } }, 80);
}
function closeGuide() { body.classList.remove('guide-open'); $('#guide').setAttribute('aria-hidden', 'true'); if (document.activeElement && $('#guide').contains(document.activeElement)) document.activeElement.blur(); }
function toggleFav(id) {
  id = id || (channels[cur] && channels[cur].id); if (!id) return;
  const on = !favs.has(id); on ? favs.add(id) : favs.delete(id); store.set('favs', [...favs]);
  toast(on ? 'به علاقه‌مندی‌ها اضافه شد' : 'از علاقه‌مندی‌ها حذف شد'); syncFav();
  if (channels[cur]) setBannerSub(channels[cur]);
  if (body.classList.contains('guide-open')) { const c = $('#cats [data-cat="fav"] .cbtn-cap'); }
}
function syncFav() { const b = $('#c-fav'); const on = channels[cur] && favs.has(channels[cur].id); b.classList.toggle('on', !!on); }

/* ---------- settings ---------- */
let menuIdx = 0;
const Q_LABEL = () => levelSel !== null ? levelSel + 'p' : qualityPref === 'best' ? 'بالاترین' : 'خودکار';
function menuRows() {
  return [
    { ic: 'i-signal', lab: 'کیفیت تصویر', val: Q_LABEL(), act(d) {
        const opts = ['best', 'auto', ...levels.map(l => l.h).filter(Boolean)];
        let i = levelSel !== null ? opts.indexOf(levelSel) : opts.indexOf(qualityPref); if (i < 0) i = 0;
        const v = opts[(i + (d || 1) + opts.length) % opts.length];
        if (typeof v === 'number') levelSel = v; else { levelSel = null; qualityPref = v; store.set('quality', v); }
        applyQuality(); } },
    { ic: 'i-size', lab: 'اندازه‌ی رابط', val: fa(Math.round(uiScale * 100)) + '٪', act(d) { const o = [.85, 1, 1.15, 1.3, 1.5]; let i = o.indexOf(uiScale); if (i < 0) i = 1; uiScale = o[clamp(i + (d || 1), 0, o.length - 1)]; store.set('ui', uiScale); applyTv(); } },
    { ic: 'i-remote', lab: 'حالت تلویزیون', val: { auto: 'خودکار', on: 'روشن', off: 'خاموش' }[tvPref || cfg.tvMode || 'auto'], act(d) { const o = ['auto', 'on', 'off']; const i = o.indexOf(tvPref || cfg.tvMode || 'auto'); tvPref = o[(i + (d || 1) + 3) % 3]; store.set('tv', tvPref); applyTv(); } },
    { ic: 'i-sliders', lab: 'جلوه‌ی شیشه', val: glassPref === 'blur' ? 'تار (سنگین‌تر)' : 'سبک', act() { glassPref = glassPref === 'blur' ? 'light' : 'blur'; store.set('glass', glassPref); applyTv(); } },
    { ic: 'i-link', lab: 'پروکسی پخش', val: cfg.proxyBase ? 'روشن (settings.json)' : 'خاموش', act() { toast(cfg.proxyBase ? 'پروکسی در data/settings.json تنظیم شده' : 'برای فعال‌سازی، آدرس پروکسی را در data/settings.json بگذارید'); } },
    { ic: 'i-expand', lab: 'تمام‌صفحه', val: (document.fullscreenElement || window.MatixNative) ? 'روشن' : 'خاموش', act() { toggleFs(); } },
    { ic: 'i-trash', lab: 'پاک کردن اطلاعات این دستگاه', val: 'علاقه‌مندی‌ها و تنظیمات', act() {
        if (!menuRows._c) { menuRows._c = true; toast('برای تأیید دوباره OK بزنید'); setTimeout(() => menuRows._c = false, 4000); return; }
        menuRows._c = false; store.clear(); favs = new Set(); recents = []; qualityPref = 'best'; uiScale = 1; tvPref = null; glassPref = 'light'; levelSel = null; applyTv(); applyQuality(); toast('اطلاعات محلی پاک شد'); } },
    { ic: 'i-info', lab: 'درباره', val: 'ذخیره‌ی محلی فقط روی همین مرورگر', act() { toast('علاقه‌مندی‌ها فقط در همین مرورگر و دستگاه ذخیره می‌شوند؛ همگام‌سازی به حساب کاربری و سرور نیاز دارد.', 5200); } }
  ];
}
function renderMenu() {
  const box = $('#menu-rows'); box.textContent = '';
  menuRows().forEach((r, i) => {
    const b = el('button', { class: 'menu-row', 'data-i': i }, el('span', { class: 'rico' }, icon(r.ic)), el('span', { class: 'lab', text: r.lab }), el('span', { class: 'val', text: r.val }));
    b.addEventListener('click', () => { r.act(1); renderMenu(); focusRow(i); });
    box.append(b);
  });
}
function focusRow(i) { const b = $('#menu-rows [data-i="' + i + '"]'); b && b.focus(); menuIdx = i; }
function openMenu() { closeGuide(); body.classList.add('menu-open'); $('#menu-wrap').hidden = false; renderMenu(); focusRow(0); }
function closeMenu() { body.classList.remove('menu-open'); $('#menu-wrap').hidden = true; }

/* ---------- fullscreen ---------- */
function toggleFs() {
  if (window.MatixNative) { toast('برنامه از قبل تمام‌صفحه است'); return; }
  const d = document, r = d.documentElement;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else { const f = r.requestFullscreen || r.webkitRequestFullscreen; if (f) { const p = f.call(r); p && p.catch && p.catch(() => toast('این مرورگر اجازه‌ی تمام‌صفحه نداد')); } else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen(); }
}
function syncFs() {
  const on = !!(document.fullscreenElement || document.webkitFullscreenElement);
  $('#c-fs use').setAttribute('href', on ? '#i-shrink' : '#i-expand');
}
document.addEventListener('fullscreenchange', syncFs); document.addEventListener('webkitfullscreenchange', syncFs);

/* ---------- volume / mute ---------- */
function setVol(v) { volume = clamp(Math.round(v * 20) / 20, 0, 1); muted = false; video.volume = volume; video.muted = false; store.set('volume', volume); osd('#i-vol', volume, fa(Math.round(volume * 100))); syncMute(); }
function toggleMute() { muted = !muted; video.muted = muted; osd(muted ? '#i-mute' : '#i-vol', muted ? 0 : volume, muted ? 'بی‌صدا' : fa(Math.round(volume * 100))); syncMute(); }
function syncMute() { $('#c-mute use').setAttribute('href', muted || volume === 0 ? '#i-mute' : '#i-vol'); }

/* ---------- number entry ---------- */
let numBuf = '', numT;
function numKey(d) {
  numBuf = (numBuf + d).slice(0, 4);
  const p = $('#numpad'); p.hidden = false; p.textContent = numBuf;
  clearTimeout(numT); numT = setTimeout(commitNum, 1500);
}
function commitNum() {
  clearTimeout(numT); const p = $('#numpad'); p.hidden = true;
  const n = Number(numBuf); numBuf = ''; if (!n) return;
  const i = channels.findIndex(c => c.number === n);
  if (i < 0) toast('شبکه‌ای با شماره‌ی ' + fa(n) + ' وجود ندارد'); else tuneTo(i, { instant: true });
}

/* ---------- start / exit ---------- */
function begin() {
  if (started) return; started = true;
  body.classList.add('started');
  if (!window.MatixNative && !(document.fullscreenElement)) { const r = document.documentElement; const f = r.requestFullscreen || r.webkitRequestFullscreen; try { const p = f && f.call(r); p && p.catch && p.catch(() => {}); } catch {} }
  const last = store.get('last', null);
  let i = last != null && byId.has(last) ? byId.get(last) : channels.findIndex(c => c.category === 'general' && c.status === 'verified');
  tuneTo(i < 0 ? 0 : i, { instant: true });
}
let backT = 0;
function onBack() {
  if (body.classList.contains('menu-open')) return closeMenu();
  if (body.classList.contains('guide-open')) { if (document.activeElement === $('#q') && $('#q').value) { $('#q').value = ''; guideQuery = ''; renderList(); return; } return closeGuide(); }
  if (state === 'error') { openGuide(); return; }
  const n = Date.now();
  if (n - backT < 2200) { if (window.MatixNative) { MatixNative.exit(); return; } try { if (window.tizen) tizen.application.getCurrentApplication().exit(); else if (window.webOS && webOS.platformBack) webOS.platformBack(); else history.go(-2); } catch {} return; }
  backT = n; toast('برای خروج دوباره Back را بزنید');
}
history.pushState({ g: 1 }, ''); window.addEventListener('popstate', () => { history.pushState({ g: 1 }, ''); onBack(); });

/* ---------- spatial navigation ---------- */
function layerRoot() { return body.classList.contains('menu-open') ? $('#menu') : body.classList.contains('guide-open') ? $('#guide') : state === 'error' ? $('#fail') : null; }
function spatial(dir, root) {
  const cur = document.activeElement;
  const items = [...root.querySelectorAll('button,input')].filter(n => !n.disabled && n.tabIndex >= 0 && n.offsetParent !== null);
  if (!items.includes(cur)) { items[0] && items[0].focus(); return; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bs = Infinity;
  for (const it of items) {
    if (it === cur) continue;
    const r = it.getBoundingClientRect(), dx = r.left + r.width / 2 - ax, dy = r.top + r.height / 2 - ay;
    const ok = dir === 'left' ? dx < -4 && Math.abs(dx) > Math.abs(dy) * .4 : dir === 'right' ? dx > 4 && Math.abs(dx) > Math.abs(dy) * .4 : dir === 'up' ? dy < -4 && Math.abs(dy) > Math.abs(dx) * .4 : dy > 4 && Math.abs(dy) > Math.abs(dx) * .4;
    if (!ok) continue;
    const h = dir === 'left' || dir === 'right';
    const s = (h ? Math.abs(dx) : Math.abs(dy)) + (h ? Math.abs(dy) : Math.abs(dx)) * 3;
    if (s < bs) { bs = s; best = it; }
  }
  if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', inline: 'center' }); }
}

/* ---------- keys ---------- */
const BACK = new Set(['Escape', 'GoBack', 'BrowserBack', 10009, 461, 27]);
document.addEventListener('keydown', e => {
  body.classList.remove('pointer');
  const k = e.key, c = e.keyCode;
  if (!started) { if (k === 'Enter' || k === ' ' || c === 13 || c === 415) { e.preventDefault(); begin(); } return; }
  const typing = document.activeElement === $('#q');
  if (typing) {
    if (k === 'Enter' || k === 'ArrowDown') { e.preventDefault(); $('#q').blur(); const f = $('.row-main'); f && f.focus(); return; }
    if (BACK.has(k) || BACK.has(c)) { e.preventDefault(); $('#q').blur(); if (!$('#q').value) closeGuide(); return; }
    if (k === 'ArrowUp') { e.preventDefault(); spatial('up', $('#guide')); return; }
    return;
  }
  if (BACK.has(k) || BACK.has(c) || (k === 'Backspace' && !typing)) { e.preventDefault(); onBack(); return; }
  const root = layerRoot();
  if (root) {
    const m = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[k];
    if (m) { e.preventDefault(); spatial(m, root); return; }
    if (k === 'Enter' || c === 13) { return; /* native button click */ }
    if (k === 'm' || k === 'M') { toggleMute(); return; }
    if (c === 406 || k === 'ContextMenu') { e.preventDefault(); body.classList.contains('menu-open') ? closeMenu() : openMenu(); }
    return;
  }
  if (/^[0-9]$/.test(k)) { e.preventDefault(); numKey(k); return; }
  switch (true) {
    case k === 'ArrowUp' || k === 'PageUp' || c === 427 || k === 'ChannelUp' || k === 'p': e.preventDefault(); zap(1); break;
    case k === 'ArrowDown' || k === 'PageDown' || c === 428 || k === 'ChannelDown' || k === 'o': e.preventDefault(); zap(-1); break;
    case k === 'ArrowRight': e.preventDefault(); setVol(volume + .05); break;
    case k === 'ArrowLeft': e.preventDefault(); setVol(volume - .05); break;
    case k === 'Enter' || c === 13: e.preventDefault(); if (numBuf) commitNum(); else if (state === 'blocked') start(channels[cur], true); else if (state === 'error') retry(); else openGuide(); break;
    case k === ' ' || c === 415 || c === 19 || c === 10252 || k === 'MediaPlayPause': e.preventDefault(); video.paused ? video.play() : video.pause(); break;
    case k === 'g' || k === 'l' || c === 404: e.preventDefault(); openGuide(); break;
    case k === 'm' || k === 'M' || c === 403: toggleMute(); break;
    case k === 'f' || k === 'F': toggleFs(); break;
    case k === 'h' || k === 'H' || c === 405: toggleFav(); break;
    case k === 's' || k === 'S' || c === 406 || c === 457 || k === 'ContextMenu': e.preventDefault(); openMenu(); break;
    case k === 'i' || k === 'I' || c === 457: showBanner(channels[cur], 6000); break;
    case k === 'r' || k === 'R': retry(); break;
  }
});

/* ---------- pointer / touch ---------- */
let ctrlT, idleT;
function wakeChrome() {
  body.classList.add('show-controls'); body.classList.remove('idle', 'chrome-hidden');
  clearTimeout(ctrlT); ctrlT = setTimeout(() => { if (!body.classList.contains('guide-open') && !body.classList.contains('menu-open')) body.classList.remove('show-controls'); }, 3600);
  clearTimeout(idleT); idleT = setTimeout(() => { if (!body.classList.contains('guide-open')) body.classList.add('idle'); }, 4200);
}
['pointerdown', 'pointermove'].forEach(ev => document.addEventListener(ev, e => { if (e.pointerType !== 'touch' || ev === 'pointerdown') body.classList.add('pointer'); if (started && !body.classList.contains('tv')) wakeChrome(); else if (started && ev === 'pointerdown') { body.classList.remove('idle'); } }, { passive: true }));
$('#stage').addEventListener('click', e => { if (e.target === video || e.target === $('#stage')) { if (body.classList.contains('guide-open')) closeGuide(); else if (body.classList.contains('tv')) openGuide(); else { showBanner(channels[cur], 3200); } } });
$('#stage').addEventListener('dblclick', e => { if (e.target === video) toggleFs(); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  ({ prev: () => zap(-1), next: () => zap(1), guide: openGuide, menu: openMenu, fav: () => toggleFav(), mute: toggleMute, fullscreen: toggleFs, playpause: () => video.paused ? video.play() : video.pause() })[a]();
});
$('#start-btn').addEventListener('click', begin);
$('#start').addEventListener('click', e => { if (e.target.closest('.cbtn')) return; begin(); });
$('#blocked').addEventListener('click', () => start(channels[cur], true));
$('#fail-retry').addEventListener('click', retry);
$('#fail-next').addEventListener('click', () => zap(1));
$('#fail-guide').addEventListener('click', openGuide);
$('#guide-close').addEventListener('click', closeGuide);
$('#menu-close').addEventListener('click', closeMenu);
$('#menu-wrap').addEventListener('click', e => { if (e.target === $('#menu-wrap')) closeMenu(); });
let qT; $('#q').addEventListener('input', e => { clearTimeout(qT); qT = setTimeout(() => { guideQuery = e.target.value; renderList(); }, 120); });
// left/right inside the settings rows change the value
$('#menu-rows').addEventListener('keydown', e => {
  const b = e.target.closest('.menu-row'); if (!b || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  e.preventDefault(); e.stopPropagation(); const i = Number(b.dataset.i); menuRows()[i].act(e.key === 'ArrowRight' ? 1 : -1); renderMenu(); focusRow(i);
}, true);

/* ---------- boot ---------- */
function registerTvKeys() {
  try { if (window.tizen && tizen.tvinputdevice) ['ChannelUp', 'ChannelDown', 'MediaPlay', 'MediaPause', 'MediaPlayPause', 'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue'].forEach(k => { try { tizen.tvinputdevice.registerKey(k); } catch {} }); } catch {}
}
window.__matixBack = () => onBack();
window.__matixZap = d => { if (started && !layerRoot()) zap(d); };
const T0 = performance.now();
function hideSplash() {
  const s = $('#splash'); if (!s) return;
  setTimeout(() => { s.classList.add('out'); setTimeout(() => s.remove(), 700); if (window.MatixNative && channels.length) begin(); else { const b = $('#start-btn'); b && b.focus({ preventScroll: true }); } }, Math.max(0, 2400 - (performance.now() - T0)));
}
(async function boot() {
  applyTv(); registerTvKeys(); syncMute();
  try { await load(); } catch (e) {
    $('#start-hint').textContent = 'بارگذاری فهرست شبکه‌ها ناموفق بود. صفحه را با یک وب‌سرور باز کنید (نه file://).'; $('#start-btn').disabled = true; hideSplash(); return;
  }
  $('#start-hint').textContent = fa(channels.length) + ' شبکه آماده است. برای شروع OK را بزنید';
  const last = store.get('last', null);
  if (last != null && byId.has(last)) { const p = $('#start-last'); p.hidden = false; p.textContent = 'آخرین شبکه: ' + channels[byId.get(last)].title; }
  $('#start-btn').focus({ preventScroll: true });
  hideSplash();
  window.__matix = { channels, tuneTo, zap, get state() { return state; }, openGuide, openMenu };
})();
})();
