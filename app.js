import {
  ADMIN_EMAIL,
  subscribeAuth,
  signInWithGoogle,
  logOut,
  checkIsAdmin,
  loadStorefrontFromFirestore,
  saveCategory,
  removeCategory,
  saveProduct,
  removeProduct,
  saveStoreSettings,
  createOrderRecord,
  fetchOrders,
  updateOrderStatus,
  removeOrder,
  seedInitialCatalogFromJson
} from './firebase-client.js';

const DEFAULT_SETTINGS = {
  sub: 'Handmade with love, crafted for your favourite memories',
  heroTitle: 'Little things crafted to hold your biggest memories.',
  whatsapp: '917896160761',
  freeShipAt: 499,
  shipFee: 49,
  instagramUrl: 'https://www.instagram.com/zeemba01'
};

const LOCAL_IMAGES = [
  'mini-photo-frame.jpg',
  'personalised-name-frame.jpg',
  'couple-miniature-frame.jpg',
  'mini-gift-hamper.jpg',
  'birthday-gift-hamper.jpg',
  'custom-resin-frame.jpg',
  'flower-keychain.jpg',
  'resin-coaster-set.jpg',
  'kushal.jpg',
  'miniature-frames-cat.jpg',
  'gift-hampers-cat.jpg',
  'resin-art-cat.jpg',
  'limited-editions-cat.jpg'
];

const $ = (i) => document.getElementById(i);
const esc = (t) =>
  String(t == null ? '' : t).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])
  );

let D = {
  sub: DEFAULT_SETTINGS.sub,
  logo: 'logo.png',
  cats: [],
  products: [],
  settings: { ...DEFAULT_SETTINGS }
};
let fallbackJson = null;
let route = '/';
let cart = {};
let sortv = 'new';
let fl = { r: '', sale: false };

let authReady = false;
let currentUser = null;
let isAdminUser = false;
let adminTab = 'products';
let adminOrders = [];
let adminOrdersLoaded = false;
let cloudHasProducts = false;
let pendingDeleteKey = null;

const TL = {
  sale: 'Sale',
  new: 'New',
  custom: 'Customisable',
  limited: 'Limited Edition',
  exclusive: 'Exclusive',
  funny: 'Fun Pick'
};

function getWA() {
  return (D.settings && D.settings.whatsapp) || DEFAULT_SETTINGS.whatsapp;
}

function getFreeShipAt() {
  return Number(D.settings?.freeShipAt ?? DEFAULT_SETTINGS.freeShipAt);
}

function getShipFee() {
  return Number(D.settings?.shipFee ?? DEFAULT_SETTINGS.shipFee);
}

function syncDynamicLinks() {
  const waNum = getWA();
  const navContact = document.querySelector('.desktop-nav a[href*="wa.me"]');
  if (navContact) navContact.href = `https://wa.me/${waNum}`;
  const fab = document.querySelector('.fab');
  if (fab) fab.href = `https://wa.me/${waNum}`;
  const ftWa = $('ftWa');
  if (ftWa) ftWa.textContent = `+${waNum}`;
}

function getActiveTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function syncThemeIcon() {
  const btn = $('themeBtn');
  if (!btn) return;
  const isDark = getActiveTheme() === 'dark';
  btn.setAttribute('aria-label', isDark ? 'Switch to Light mode' : 'Switch to Dark mode');
  btn.setAttribute('title', isDark ? 'Switch to Light mode' : 'Switch to Dark mode');
  btn.innerHTML = isDark
    ? '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
    : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
}

function toggleTheme() {
  const next = getActiveTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try {
    localStorage.setItem('zeemba_theme', next);
  } catch (e) {}
  syncThemeIcon();
  showToast(next === 'dark' ? 'Dark mode enabled' : 'Light mode enabled');
}

function go(r) {
  route = r;
  try {
    location.hash = r;
  } catch (e) {}
  render(true);
  if (r.includes('#categories')) {
    setTimeout(() => {
      const cg = document.getElementById('categories-sec');
      if (cg) cg.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  }
}

window.addEventListener('hashchange', () => {
  const h = location.hash.slice(1) || '/';
  if (h !== route) {
    route = h;
    render(true);
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeAll();
});

function logo() {
  const el = $('logo');
  if (!el) return;
  el.innerHTML = D.logo
    ? `<img src="${esc(D.logo)}" alt="ZEEMBA" onerror="this.outerHTML='<span class=wm>ZEEMBA</span>'">`
    : '<span class="wm">ZEEMBA</span>';
  el.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      go('/');
    }
  };
}

function srch() {
  const q = $('q').value;
  if (q && !/^\/(c|all)/.test(route)) {
    route = '/all';
    try {
      location.hash = route;
    } catch (e) {}
  }
  render(false);
}

const PHI =
  '<svg viewBox="0 0 24 24" width="38%" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.45"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.7"/><path d="M4 18l5-5 4 4 3-3 4 4"/></svg>';

function ph(x, label) {
  const alt = esc(label || x.n || 'ZEEMBA product');
  if (!x.img) return `<div class="img-fallback">${PHI}<span>${alt}</span></div>`;
  return `<img src="${esc(x.img)}" alt="${alt}" referrerpolicy="no-referrer" onerror="this.parentNode.innerHTML='<div class=img-fallback>${PHI.replace(/'/g, '')}<span>${alt}</span></div>'">`;
}

function primaryTag(tags, inStock) {
  if (inStock === false) return '<span class="t soldout">Sold Out</span>';
  if (!Array.isArray(tags) || !tags.length) return '';
  const priority = ['sale', 'new', 'custom', 'limited', 'exclusive', 'funny'];
  const pick = priority.find((k) => tags.includes(k)) || tags.find((k) => TL[k]);
  if (!pick || !TL[pick]) return '';
  return `<span class="t ${esc(pick)}">${esc(TL[pick])}</span>`;
}

function card(x) {
  const out = x.inStock === false;
  const tagHtml = primaryTag(x.t, x.inStock);
  const ratingText = x.r ? ` · ${x.r} ★` : '';
  return `<div class="pc"><div onclick="go('/p/${x.id}')"><div class="pi"><div class="tg">${tagHtml}</div><div class="im">${ph(x)}</div></div><div class="pc-meta"><span>${esc(x.c)}${ratingText}</span></div><h3>${esc(x.n)}</h3><div class="pr"><b>₹${x.p}</b>${x.m > x.p ? `<s>₹${x.m}</s>` : ''}</div></div><button class="card-add-btn" ${out ? 'disabled' : `onclick="add(${x.id},event)"`}>${out ? 'Sold Out' : '+ Add to Cart'}</button></div>`;
}

function about() {
  const igUrl = D.settings?.instagramUrl || DEFAULT_SETTINGS.instagramUrl;
  $('view').innerHTML = `<div class="page-back-row"><button class="back-btn" type="button" onclick="go('/')">← Back to Store</button></div><div class="about-wrap"><h1 class="ttl">About ZEEMBA</h1><p class="about-tagline">Little Things, Big Memories</p><div class="about-card"><h3>Our Story</h3><p><b>Welcome to ZEEMBA!</b></p><p>We are a new and growing brand, starting this journey with big dreams, lots of creativity, and a willingness to learn.</p><p>As this is our first step into the world of handmade creations, we know that we may not be perfect. Handmade products are made with creativity, time, patience, and love, and every creation has its own unique character. We are still learning, improving, and discovering new ways to make our products better.</p><p>Our goal is to give you the best products we can create, with care and genuine effort. We may make mistakes along the way, but we promise to keep learning from them and doing our best to improve.</p><p>If something doesn't meet your expectations, we sincerely apologize. Your support, patience, and feedback mean a lot to us because you are becoming a part of our journey.</p><p>We may be a small brand today, but we dream of growing with your love and support. Every order you place encourages us to learn, create, and become better.</p><p>Thank you for giving a new small business like ours a chance.</p><p class="about-sign">ZEEMBA — Little Things, Big Memories</p></div><div class="about-social"><h3>Follow Our Journey</h3><p>Discover our latest creations, explore our handmade collections, and be a part of the ZEEMBA journey.</p><a href="${esc(igUrl)}" target="_blank" rel="noopener" class="ig-btn"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg> Follow Us on Instagram</a></div></div>`;
}

function updateNavActive() {
  ['nl-home', 'nl-shop', 'nl-cats', 'nl-about'].forEach((i) => {
    const e = $(i);
    if (e) e.classList.remove('active');
  });
  const r = route.split('/')[1] || '';
  if (r === '') {
    if (route.includes('#categories')) {
      $('nl-cats') && $('nl-cats').classList.add('active');
    } else {
      $('nl-home') && $('nl-home').classList.add('active');
    }
  } else if (r === 'all') {
    $('nl-shop') && $('nl-shop').classList.add('active');
  } else if (r === 'c') {
    $('nl-cats') && $('nl-cats').classList.add('active');
  } else if (r === 'about') {
    $('nl-about') && $('nl-about').classList.add('active');
  }
}

function render(top) {
  const r = route.split('/');
  closeAll();
  if (r[1] === 'c') list(decodeURIComponent(r[2] || ''));
  else if (r[1] === 'all') list('');
  else if (r[1] === 'p') detail(+r[2]);
  else if (r[1] === 'about') about();
  else if (r[1] === 'admin') renderAdmin();
  else home();
  if (top) window.scrollTo(0, 0);
  updateNavActive();
}

function home() {
  const q = $('q').value;
  if (q) {
    list('');
    return;
  }

  const featured = D.products.slice(0, 4);

  let h = `<section id="categories-sec">
    <h1 class="ttl">All Categories</h1>
    <p class="sub">${esc(D.sub)}</p>
    <div class="cg">` +
    D.cats
      .map(
        (c) =>
          `<div class="cc" onclick="go('/c/${encodeURIComponent(c.n)}')"><div class="ci">${c.img ? `<img src="${esc(c.img)}" alt="${esc(c.n)}" referrerpolicy="no-referrer">` : PHI}</div><span>${esc(c.n)}</span><small>${esc(c.d)}</small></div>`
      )
      .join('') +
    `</div>
  </section>`;

  if (featured.length) {
    h += `<section>
      <div class="sec-head">
        <h2>Featured Creations</h2>
        <button class="sec-link" onclick="go('/all')">Explore full catalog →</button>
      </div>
      <div class="pg">${featured.map(card).join('')}</div>
    </section>`;
  }

  h += `<section>
    <div class="sec-head">
      <h2>How Custom Orders Work</h2>
    </div>
    <div class="steps-grid">
      <div class="step-card">
        <div class="step-num">01. Choose Your Keepsake</div>
        <h3>Pick a frame, resin piece or hamper</h3>
        <p>Select any ready or customisable item from our handmade collection.</p>
      </div>
      <div class="step-card">
        <div class="step-num">02. Add Personalisation</div>
        <h3>Include a name, date or message</h3>
        <p>Enter your custom text on the product page and share photos directly on WhatsApp.</p>
      </div>
      <div class="step-card">
        <div class="step-num">03. Crafted & Delivered</div>
        <h3>Handmade in 3–5 days</h3>
        <p>Carefully packed in gift-ready boxes and dispatched across India.</p>
      </div>
    </div>
  </section>`;

  $('view').innerHTML = h;
}

function list(c) {
  const q = $('q').value.toLowerCase();
  const cat = D.cats.find((x) => x.n === c);
  let L = D.products.filter(
    (x) => (!c || x.c === c) && (x.n.toLowerCase().includes(q) || x.c.toLowerCase().includes(q))
  );
  if (fl.sale) L = L.filter((x) => x.m > x.p || (x.t || []).includes('sale'));
  if (fl.r === '1') L = L.filter((x) => x.p < 300);
  if (fl.r === '2') L = L.filter((x) => x.p >= 300 && x.p <= 600);
  if (fl.r === '3') L = L.filter((x) => x.p > 600);
  L.sort((a, b) => (sortv === 'lo' ? a.p - b.p : sortv === 'hi' ? b.p - a.p : b.id - a.id));

  let activeCount = 0;
  if (fl.r) activeCount++;
  if (fl.sale) activeCount++;

  $('view').innerHTML = `<div class="page-back-row"><button class="back-btn" type="button" onclick="go('/')">← Back to Store</button></div><h1 class="ttl">${esc(c || 'All Products')}</h1><p class="sub">${esc(cat ? cat.d : 'Handmade miniature frames, resin art, and curated gift hampers')}</p><div class="tb"><button class="fb ${activeCount > 0 ? 'active' : ''}" onclick="flt()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7h9M16 7h5M3 17h5M12 17h9"/><circle cx="14" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg> Filter ${activeCount > 0 ? `<span class="filter-badge">${activeCount}</span>` : ''}</button><div class="sel-wrap"><span class="sel-label">Sort:</span><select class="sel" onchange="setSort(this.value,'${esc(c).replace(/'/g, "\\'")}')"><option value="new" ${sortv === 'new' ? 'selected' : ''}>Newest First</option><option value="lo" ${sortv === 'lo' ? 'selected' : ''}>Price: Low to High</option><option value="hi" ${sortv === 'hi' ? 'selected' : ''}>Price: High to Low</option></select></div></div><div class="pg">${L.map(card).join('') || '<div style="grid-column:1/-1;text-align:center;color:var(--mute);padding:40px 0"><p style="margin:0 0 14px">No products match your search or filters.</p><button class="back-btn" type="button" onclick="go(\'/\')">← Back to Store</button></div>'}</div>`;
}

function setSort(val, c) {
  sortv = val;
  list(c);
}

function flt() {
  $('modal').innerHTML = `<h2 class="hd">Filter Products</h2><b>Price Range</b>${[
    ['', 'All Prices'],
    ['1', 'Under ₹300'],
    ['2', '₹300 – ₹600'],
    ['3', 'Above ₹600']
  ]
    .map(
      ([v, t]) =>
        `<label class="chk"><input type="radio" name="pr" value="${v}" ${fl.r === v ? 'checked' : ''}> ${t}</label>`
    )
    .join('')}<b style="margin-top:16px">Offers</b><label class="chk"><input type="checkbox" id="fsale" ${fl.sale ? 'checked' : ''}> On Sale items only</label><div style="display:flex;gap:10px;margin-top:20px;"><button class="bn" style="margin:0" onclick="applyFilter()">Apply Filter</button><button class="bn o" style="margin:0" onclick="clearFilter()">Clear</button></div>`;
  $('ov').classList.add('show');
  $('modal').classList.add('show');
  document.body.style.overflow = 'hidden';
}

function applyFilter() {
  const checked = document.querySelector('input[name=pr]:checked');
  fl.r = checked ? checked.value : '';
  fl.sale = Boolean($('fsale')?.checked);
  render(false);
}

function clearFilter() {
  fl = { r: '', sale: false };
  render(false);
}

function detail(i) {
  const x = D.products.find((y) => y.id === i);
  if (!x) {
    home();
    return;
  }
  const out = x.inStock === false;
  const isCustom = (x.t || []).includes('custom');
  const existingNote = (cart[x.id] && cart[x.id].note) || '';
  const revLabel = x.rc === 1 ? '1 review' : `${x.rc || 0} reviews`;
  const related = D.products.filter((y) => y.id !== x.id && y.c === x.c).slice(0, 4);
  const fallbackRelated = related.length ? related : D.products.filter((y) => y.id !== x.id).slice(0, 4);

  $('view').innerHTML = `<div class="page-back-row"><button class="back-btn" type="button" onclick="history.length>1?history.back():go('/all')">← Back</button><button class="back-btn" type="button" onclick="go('/')">← Back to Store</button></div>
  <div class="dt">
    <div class="pi"><div class="tg">${primaryTag(x.t, x.inStock)}</div><div class="im">${ph(x)}</div></div>
    <div>
      <h1 class="hd">${esc(x.n)}</h1>
      <div class="br" style="margin-top:4px">ZEEMBA · ${esc(x.c)}</div>
      ${x.r ? `<p style="margin:8px 0 0;font-size:14px">${x.r} <span style="color:#f59e0b">★</span> (${revLabel})</p>` : ''}
      <div class="pr" style="margin:14px 0"><b>₹${x.p}</b>${x.m > x.p ? `<s>₹${x.m}</s>` : ''}</div>
      <p style="color:var(--mute);line-height:1.65;white-space:pre-line;margin:0 0 14px">${esc(x.d)}</p>

      <div class="dt-specs">
        <div class="dt-spec-row"><span>Availability</span><span>${out ? 'Currently Sold Out' : 'In Stock · Made to Order'}</span></div>
        <div class="dt-spec-row"><span>Dispatch Time</span><span>Handmade in 3–5 business days</span></div>
        <div class="dt-spec-row"><span>Packaging</span><span>Gift-ready protective box</span></div>
        <div class="dt-spec-row"><span>Delivery</span><span>Free above ₹${getFreeShipAt()} (₹${getShipFee()} below)</span></div>
      </div>

      ${
        out
          ? `<button class="bn" disabled>Currently Sold Out</button>`
          : `<div class="custom-box">
        <label for="custNote">${isCustom ? 'Personalisation Details (Name / Date / Message)' : 'Gift Note / Special Request (Optional)'}</label>
        <input id="custNote" type="text" maxlength="140" value="${esc(existingNote)}" placeholder="${isCustom ? 'e.g. Name: Riya & Aman · 14 Feb' : 'e.g. Please add a birthday wish card'}" oninput="syncDetailWa(${x.id})">
        <span class="custom-hint">You can also send reference photos directly after tapping WhatsApp order.</span>
      </div>
      <button class="bn" onclick="addFromDetail(${x.id})">Add to Cart</button>
      <a class="bn g" id="waBuyBtn" target="_blank" rel="noopener" href="${buildBuyNowHref(x, existingNote)}">Buy Now on WhatsApp</a>`
      }
    </div>
  </div>
  ${fallbackRelated.length ? `<section style="margin-top:44px"><div class="sec-head"><h2>You May Also Like</h2><button class="sec-link" onclick="go('/all')">View all →</button></div><div class="pg">${fallbackRelated.map(card).join('')}</div></section>` : ''}`;
}

function openM() {
  closeAll();
  const curr = route;
  let h = `<div class="m-header"><span class="m-title">ZEEMBA</span><button class="m-close" onclick="closeAll()" aria-label="Close menu">✕</button></div>`;
  h += `<div id="menuL">`;
  h += `<a class="m-link ${curr === '/' || curr === '' ? 'active' : ''}" onclick="go('/')">Home</a>`;
  h += `<a class="m-link ${curr === '/all' ? 'active' : ''}" onclick="go('/all')">Shop All</a>`;
  h += `<div class="m-cat-title">Categories</div>`;
  h += D.cats
    .map((c) => {
      const cRoute = '/c/' + encodeURIComponent(c.n);
      const isAct = curr === cRoute;
      return `<a class="m-link m-cat-link ${isAct ? 'active' : ''}" onclick="go('${cRoute}')">${esc(c.n)}</a>`;
    })
    .join('');
  h += `<a class="m-link ${curr === '/about' ? 'active' : ''}" onclick="go('/about')">About Us</a>`;
  h += `<a class="m-link" href="https://wa.me/${getWA()}" target="_blank" rel="noopener">Contact on WhatsApp</a>`;
  h += `<a class="m-link ${curr === '/admin' ? 'active' : ''}" onclick="go('/admin')">Store Admin</a>`;
  h += `<a class="m-link" onclick="toggleTheme();openM()">Theme: ${getActiveTheme() === 'dark' ? 'Dark (Switch to Light)' : 'Light (Switch to Dark)'}</a>`;
  h += `</div>`;
  $('menu').innerHTML = h;
  $('ov').classList.add('show');
  $('menu').classList.add('show');
  document.body.style.overflow = 'hidden';
}

function loadCart() {
  try {
    const raw = JSON.parse(localStorage.getItem('zeemba_cart') || '{}');
    const normalized = {};
    Object.keys(raw).forEach((k) => {
      if (typeof raw[k] === 'number' && raw[k] > 0) {
        normalized[k] = { qty: raw[k], note: '' };
      } else if (raw[k] && typeof raw[k].qty === 'number' && raw[k].qty > 0) {
        normalized[k] = { qty: raw[k].qty, note: String(raw[k].note || '') };
      }
    });
    return normalized;
  } catch (e) {
    return {};
  }
}

cart = loadCart();
function saveCart() {
  try {
    localStorage.setItem('zeemba_cart', JSON.stringify(cart));
  } catch (e) {}
}

let toastTimer;
function showToast(msg) {
  const t = $('toast');
  if (t) {
    t.innerHTML = `<span>${msg || '✓ Added to cart'}</span>`;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }
}

function add(i, e, note) {
  if (e && e.stopPropagation) e.stopPropagation();
  const item = D.products && D.products.find((x) => x.id === i);
  if (item && item.inStock === false) {
    showToast('This item is currently sold out');
    return;
  }
  const prev = cart[i];
  const nextQty = (prev ? prev.qty : 0) + 1;
  const nextNote = note !== undefined ? note : prev ? prev.note : '';
  cart[i] = { qty: nextQty, note: nextNote };
  saveCart();
  draw();
  showToast(item ? `✓ "${esc(item.n)}" added to cart` : '✓ Added to cart');
}

function addFromDetail(i) {
  const noteEl = $('custNote');
  const note = noteEl ? noteEl.value.trim() : '';
  add(i, null, note);
}

function buildBuyNowHref(x, note) {
  const clean = (note || '').trim();
  const msg = `Hi ZEEMBA, I want to order:\n- ${x.n} (₹${x.p})${clean ? `\nCustomisation / Note: ${clean}` : ''}`;
  return `https://wa.me/${getWA()}?text=${encodeURIComponent(msg)}`;
}

function syncDetailWa(i) {
  const x = D.products.find((y) => y.id === i);
  const btn = $('waBuyBtn');
  const noteEl = $('custNote');
  if (x && btn) btn.href = buildBuyNowHref(x, noteEl ? noteEl.value : '');
}

function chg(i, d) {
  if (!cart[i]) return;
  cart[i].qty += d;
  if (cart[i].qty < 1) delete cart[i];
  saveCart();
  draw();
}

function clearCart() {
  cart = {};
  saveCart();
  draw();
}

function openCart() {
  closeAll();
  $('cartErr').textContent = '';
  $('ov').classList.add('show');
  $('drawer').classList.add('show');
  document.body.style.overflow = 'hidden';
}

function closeAll() {
  ['ov', 'modal', 'drawer', 'menu'].forEach((i) => {
    const e = $(i);
    if (e) e.classList.remove('show');
  });
  document.body.style.overflow = '';
}

function draw() {
  let subtotal = 0;
  let q = 0;
  const h = Object.keys(cart)
    .map((i) => {
      const x = D.products.find((y) => y.id == i);
      if (!x) {
        delete cart[i];
        return '';
      }
      const entry = cart[i];
      const k = entry.qty;
      subtotal += x.p * k;
      q += k;
      return `<div class="row">
      <div class="cart-item-info">
        <div>${esc(x.n)}</div>
        <small style="color:var(--mute)" class="num">₹${x.p} × ${k} = ₹${x.p * k}</small>
        ${entry.note ? `<div class="cart-note-pill">Note: ${esc(entry.note)}</div>` : ''}
      </div>
      <span class="qty">
        <button type="button" aria-label="Decrease quantity" onclick="chg(${x.id},-1)">−</button>
        <span class="num">${k}</span>
        <button type="button" aria-label="Increase quantity" onclick="chg(${x.id},1)">+</button>
      </span>
    </div>`;
    })
    .join('');

  const freeAt = getFreeShipAt();
  const fee = getShipFee();
  const shipping = q === 0 ? 0 : subtotal >= freeAt ? 0 : fee;
  const total = subtotal + shipping;

  $('items').innerHTML =
    h ||
    `<div style="text-align:center;padding:36px 12px;color:var(--mute)">
    <p style="margin:0 0 14px">Your cart is empty.</p>
    <button class="ab" type="button" onclick="closeAll();go('/all')">Browse Products</button>
  </div>`;

  $('n').textContent = q;
  $('n').style.display = q ? 'block' : 'none';
  $('clearCartBtn').style.display = q ? 'inline-block' : 'none';
  $('cartCheckout').style.display = q ? 'block' : 'none';

  const shipBar = $('shipBar');
  if (q === 0) {
    shipBar.style.display = 'none';
  } else if (subtotal >= freeAt) {
    shipBar.style.display = 'block';
    shipBar.textContent = 'Unlocked FREE delivery on this order.';
  } else {
    shipBar.style.display = 'block';
    shipBar.textContent = `Add ₹${freeAt - subtotal} more to unlock FREE delivery (₹${fee} shipping applied).`;
  }

  $('subTot').textContent = '₹' + subtotal;
  $('shipCost').textContent = shipping === 0 ? 'FREE' : '₹' + shipping;
  $('tot').textContent = '₹' + total;
  syncCartWa();
}

function getCartOrderSummary() {
  const nm = $('nm').value.trim();
  const phn = $('phn').value.trim();
  const ad = $('ad').value.trim();
  let subtotal = 0;
  const items = [];
  let text = 'Hi ZEEMBA, I want to place an order:\n\n';
  Object.keys(cart).forEach((i) => {
    const x = D.products.find((y) => y.id == i);
    if (!x) return;
    const entry = cart[i];
    const lineTotal = x.p * entry.qty;
    subtotal += lineTotal;
    const line = `${x.n} x${entry.qty} = ₹${lineTotal}${entry.note ? ` [Note: ${entry.note}]` : ''}`;
    items.push(line);
    text += `- ${line}\n`;
  });
  const shipping = subtotal >= getFreeShipAt() ? 0 : getShipFee();
  const total = subtotal + shipping;
  text += `\nSubtotal: ₹${subtotal}\nDelivery: ${shipping === 0 ? 'FREE' : '₹' + shipping}\nTotal: ₹${total}\n\nName: ${nm}\nPhone: ${phn}\nAddress: ${ad}`;
  return { nm, phn, ad, items, subtotal, shipping, total, text };
}

function syncCartWa() {
  const wa = $('wa');
  if (!wa) return;
  const summary = getCartOrderSummary();
  wa.href = `https://wa.me/${getWA()}?text=${encodeURIComponent(summary.text)}`;
}

function checkCartOrder(e) {
  const nm = $('nm').value.trim();
  const phn = $('phn').value.trim();
  const ad = $('ad').value.trim();
  const errEl = $('cartErr');

  if (!nm) {
    e.preventDefault();
    errEl.textContent = 'Please enter your full name.';
    $('nm').focus();
    return false;
  }
  if (!phn || phn.replace(/\D/g, '').length < 10) {
    e.preventDefault();
    errEl.textContent = 'Please enter a valid 10-digit WhatsApp/phone number.';
    $('phn').focus();
    return false;
  }
  if (!ad) {
    e.preventDefault();
    errEl.textContent = 'Please enter your delivery address and pincode.';
    $('ad').focus();
    return false;
  }
  errEl.textContent = '';
  const summary = getCartOrderSummary();
  $('wa').href = `https://wa.me/${getWA()}?text=${encodeURIComponent(summary.text)}`;

  // Record order to Firestore in background without blocking WhatsApp redirect
  createOrderRecord({
    customerName: summary.nm,
    customerPhone: summary.phn,
    customerAddress: summary.ad,
    items: summary.items,
    subtotal: summary.subtotal,
    shipping: summary.shipping,
    total: summary.total
  })
    .then((code) => {
      showToast(`✓ Order ${code} saved · Opening WhatsApp`);
    })
    .catch((err) => {
      console.error('Order log skipped:', err);
    });

  return true;
}

['nm', 'phn', 'ad'].forEach((id) => {
  const el = $(id);
  if (el)
    el.oninput = () => {
      $('cartErr').textContent = '';
      syncCartWa();
    };
});

/* ================= ADMIN PANEL ================= */

async function handleAdminSignIn() {
  const btn = $('admLoginBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Signing in...';
  }
  try {
    await signInWithGoogle();
  } catch (err) {
    const errBox = $('admAuthErr');
    if (errBox) errBox.textContent = err.message || 'Google sign-in failed or cancelled.';
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Sign in with Google';
    }
  }
}

async function handleAdminSignOut() {
  await logOut();
  adminOrders = [];
  adminOrdersLoaded = false;
  renderAdmin();
}

async function handleSeedCatalog() {
  const btn = $('seedBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Importing...';
  }
  try {
    const base = fallbackJson || (await fetch('products.json?v=' + Date.now()).then((r) => r.json()));
    await seedInitialCatalogFromJson(base, DEFAULT_SETTINGS);
    await refreshFromFirestore();
    showToast('✓ Catalog imported to Firestore');
    renderAdmin();
  } catch (err) {
    showToast('Import failed — check console');
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Import Catalog to Cloud';
    }
  }
}

async function setAdminTab(tab) {
  adminTab = tab;
  pendingDeleteKey = null;
  if (tab === 'orders' && isAdminUser && !adminOrdersLoaded) {
    renderAdmin();
    await reloadOrders();
    return;
  }
  renderAdmin();
}

async function reloadOrders() {
  if (!isAdminUser) return;
  try {
    adminOrders = await fetchOrders();
    adminOrdersLoaded = true;
    if (route === '/admin') renderAdmin();
  } catch (err) {
    showToast('Could not load orders');
  }
}

async function changeOrderStatus(orderId, nextStatus) {
  try {
    await updateOrderStatus(orderId, nextStatus);
    const target = adminOrders.find((o) => o.id === orderId);
    if (target) target.status = nextStatus;
    showToast(`✓ Order updated to ${nextStatus}`);
  } catch (err) {
    showToast('Failed to update order status');
  }
}

async function toggleStock(docId) {
  const prod = D.products.find((p) => p.docId === docId);
  if (!prod) return;
  try {
    await saveProduct(docId, { ...prod, inStock: prod.inStock === false });
    await refreshFromFirestore();
    showToast(prod.inStock === false ? '✓ Marked In Stock' : 'Marked Sold Out');
    renderAdmin();
  } catch (err) {
    showToast('Could not update stock status');
  }
}

function askDelete(key) {
  if (pendingDeleteKey === key) {
    confirmDelete(key);
    return;
  }
  pendingDeleteKey = key;
  renderAdmin();
}

async function confirmDelete(key) {
  pendingDeleteKey = null;
  const [kind, id] = key.split(':');
  try {
    if (kind === 'prod') {
      await removeProduct(id);
      await refreshFromFirestore();
      showToast('✓ Product deleted');
    } else if (kind === 'cat') {
      await removeCategory(id);
      await refreshFromFirestore();
      showToast('✓ Category deleted');
    } else if (kind === 'ord') {
      await removeOrder(id);
      adminOrders = adminOrders.filter((o) => o.id !== id);
      showToast('✓ Order deleted');
    }
    renderAdmin();
  } catch (err) {
    showToast('Delete failed');
  }
}

function openProductModal(docId) {
  const existing = docId ? D.products.find((p) => p.docId === docId) : null;
  const nextPid = existing ? existing.pid : D.products.reduce((mx, p) => Math.max(mx, Number(p.id) || 0), 0) + 1;
  const catOptions = D.cats.length
    ? D.cats.map((c) => c.n)
    : ['Miniature Frames', 'Gift Hampers', 'Resin Art', 'Limited Editions'];
  const selectedCat = existing ? existing.c : catOptions[0];
  const tags = existing?.t || [];

  $('modal').innerHTML = `<h2 class="hd">${existing ? 'Edit Product' : 'Add New Product'}</h2>
    <form id="prodForm" onsubmit="return submitProductForm(event,'${esc(docId || '')}',${nextPid})">
      <div class="adm-grid">
        <div class="adm-field" style="grid-column:1/-1">
          <label for="pfName">Product Name *</label>
          <input id="pfName" required maxlength="100" value="${esc(existing?.n || '')}" placeholder="e.g. Floral Mini Frame">
        </div>
        <div class="adm-field">
          <label for="pfCat">Category *</label>
          <select id="pfCat">${catOptions.map((c) => `<option value="${esc(c)}" ${c === selectedCat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        </div>
        <div class="adm-field">
          <label for="pfImg">Image Path or URL</label>
          <input id="pfImg" maxlength="500" value="${esc(existing?.img || '')}" placeholder="e.g. mini-photo-frame.jpg">
        </div>
        <div class="adm-field" style="grid-column:1/-1">
          <label>Quick-pick existing photo</label>
          <div class="adm-img-chips">${LOCAL_IMAGES.slice(0, 9)
            .map((im) => `<button type="button" class="adm-img-chip" onclick="document.getElementById('pfImg').value='${im}'">${im}</button>`)
            .join('')}</div>
        </div>
        <div class="adm-field">
          <label for="pfPrice">Selling Price (₹) *</label>
          <input id="pfPrice" type="number" min="0" required value="${existing ? existing.p : 299}">
        </div>
        <div class="adm-field">
          <label for="pfMrp">MRP (₹)</label>
          <input id="pfMrp" type="number" min="0" value="${existing ? existing.m : 399}">
        </div>
        <div class="adm-field">
          <label for="pfRating">Rating (0–5)</label>
          <input id="pfRating" type="number" min="0" max="5" step="0.1" value="${existing ? existing.r : 5}">
        </div>
        <div class="adm-field">
          <label for="pfRc">Review Count</label>
          <input id="pfRc" type="number" min="0" value="${existing ? existing.rc : 1}">
        </div>
        <div class="adm-field" style="grid-column:1/-1">
          <label for="pfDesc">Description</label>
          <textarea id="pfDesc" rows="3" maxlength="1000" placeholder="Describe materials, size & personalisation...">${esc(existing?.d || '')}</textarea>
        </div>
        <div class="adm-field" style="grid-column:1/-1">
          <label>Badges</label>
          <div class="adm-tags-row">
            ${['sale', 'new', 'custom', 'limited', 'exclusive']
              .map(
                (t) =>
                  `<label class="adm-tag-opt"><input type="checkbox" name="pfTag" value="${t}" ${tags.includes(t) ? 'checked' : ''}> ${TL[t]}</label>`
              )
              .join('')}
          </div>
        </div>
        <div class="adm-field" style="grid-column:1/-1">
          <label class="adm-tag-opt"><input type="checkbox" id="pfStock" ${existing?.inStock === false ? '' : 'checked'}> In Stock (available for customers)</label>
        </div>
      </div>
      <p class="form-err" id="pfErr"></p>
      <div style="display:flex;gap:10px;margin-top:14px">
        <button class="bn" style="margin:0" type="submit" id="pfSaveBtn">${existing ? 'Save Changes' : 'Create Product'}</button>
        <button class="bn o" style="margin:0" type="button" onclick="closeAll()">Cancel</button>
      </div>
    </form>`;

  $('ov').classList.add('show');
  $('modal').classList.add('show');
  document.body.style.overflow = 'hidden';
}

async function submitProductForm(e, docId, pid) {
  e.preventDefault();
  const btn = $('pfSaveBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving...';
  }
  const tags = Array.from(document.querySelectorAll('input[name=pfTag]:checked')).map((el) => el.value);
  const targetId = docId || `prod_${pid}_${Date.now().toString(36)}`;
  try {
    await saveProduct(targetId, {
      pid,
      n: $('pfName').value,
      c: $('pfCat').value,
      p: Number($('pfPrice').value),
      m: Number($('pfMrp').value || $('pfPrice').value),
      d: $('pfDesc').value,
      t: tags,
      r: Number($('pfRating').value || 5),
      rc: Number($('pfRc').value || 0),
      img: $('pfImg').value,
      inStock: Boolean($('pfStock').checked)
    });
    await refreshFromFirestore();
    closeAll();
    showToast(docId ? '✓ Product updated' : '✓ Product added');
    renderAdmin();
  } catch (err) {
    if ($('pfErr')) $('pfErr').textContent = 'Save failed. Make sure you are signed in as admin.';
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Save Changes';
    }
  }
  return false;
}

function openCategoryModal(docId) {
  const existing = docId ? D.cats.find((c) => c.id === docId) : null;
  const nextOrder = existing ? existing.order : D.cats.length + 1;

  $('modal').innerHTML = `<h2 class="hd">${existing ? 'Edit Category' : 'Add Category'}</h2>
    <form onsubmit="return submitCategoryForm(event,'${esc(docId || '')}')">
      <div class="adm-grid">
        <div class="adm-field" style="grid-column:1/-1">
          <label for="cfName">Category Name *</label>
          <input id="cfName" required maxlength="60" value="${esc(existing?.n || '')}" placeholder="e.g. Resin Art">
        </div>
        <div class="adm-field" style="grid-column:1/-1">
          <label for="cfDesc">Description</label>
          <textarea id="cfDesc" rows="2" maxlength="240">${esc(existing?.d || '')}</textarea>
        </div>
        <div class="adm-field">
          <label for="cfImg">Image Path or URL</label>
          <input id="cfImg" maxlength="500" value="${esc(existing?.img || '')}" placeholder="e.g. resin-art-cat.jpg">
        </div>
        <div class="adm-field">
          <label for="cfOrder">Display Order</label>
          <input id="cfOrder" type="number" min="0" value="${nextOrder}">
        </div>
      </div>
      <p class="form-err" id="cfErr"></p>
      <div style="display:flex;gap:10px;margin-top:14px">
        <button class="bn" style="margin:0" type="submit" id="cfSaveBtn">${existing ? 'Save Category' : 'Create Category'}</button>
        <button class="bn o" style="margin:0" type="button" onclick="closeAll()">Cancel</button>
      </div>
    </form>`;

  $('ov').classList.add('show');
  $('modal').classList.add('show');
  document.body.style.overflow = 'hidden';
}

async function submitCategoryForm(e, docId) {
  e.preventDefault();
  const btn = $('cfSaveBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving...';
  }
  const name = $('cfName').value.trim();
  const targetId =
    docId ||
    `cat_${Date.now().toString(36)}_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30)}`;
  try {
    await saveCategory(targetId, {
      n: name,
      d: $('cfDesc').value,
      img: $('cfImg').value,
      order: Number($('cfOrder').value || 1)
    });
    await refreshFromFirestore();
    closeAll();
    showToast(docId ? '✓ Category updated' : '✓ Category added');
    renderAdmin();
  } catch (err) {
    if ($('cfErr')) $('cfErr').textContent = 'Failed to save category.';
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Save Category';
    }
  }
  return false;
}

async function submitSettingsForm(e) {
  e.preventDefault();
  const btn = $('sfSaveBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving...';
  }
  try {
    await saveStoreSettings({
      heroTitle: $('sfHero').value,
      sub: $('sfSub').value,
      whatsapp: $('sfWa').value,
      freeShipAt: Number($('sfFree').value || 0),
      shipFee: Number($('sfFee').value || 0),
      instagramUrl: $('sfIg').value
    });
    await refreshFromFirestore();
    showToast('✓ Store settings saved');
    renderAdmin();
  } catch (err) {
    showToast('Failed to save settings');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Save Store Settings';
    }
  }
  return false;
}

function renderAdmin() {
  const v = $('view');
  if (!authReady) {
    v.innerHTML = `<div class="adm-auth-card"><h1>ZEEMBA Admin</h1><p>Checking your session...</p><button class="lk" type="button" onclick="go('/')">← Back to Store</button></div>`;
    return;
  }

  if (!currentUser) {
    v.innerHTML = `<div class="adm-auth-card">
      <h1>ZEEMBA Store Admin</h1>
      <p>Sign in with your authorized Google account (<b>${esc(ADMIN_EMAIL)}</b>) to manage products, categories, customer orders, and store settings.</p>
      <button id="admLoginBtn" class="adm-google-btn" type="button" onclick="handleAdminSignIn()">Sign in with Google</button>
      <p class="form-err" id="admAuthErr"></p>
      <button class="lk" type="button" onclick="go('/')">← Back to Store</button>
    </div>`;
    return;
  }

  if (!isAdminUser) {
    v.innerHTML = `<div class="adm-auth-card">
      <h1>Access Denied</h1>
      <p>Signed in as <b>${esc(currentUser.email || 'Unknown user')}</b>.<br>Admin access is restricted to <b>${esc(ADMIN_EMAIL)}</b>.</p>
      <button class="bn" type="button" onclick="handleAdminSignOut()">Sign Out</button>
      <button class="lk" type="button" onclick="go('/')">← Back to Store</button>
    </div>`;
    return;
  }

  const totalProducts = D.products.length;
  const inStockCount = D.products.filter((p) => p.inStock !== false).length;
  const outStockCount = totalProducts - inStockCount;
  const saleCount = D.products.filter((p) => p.m > p.p || (p.t || []).includes('sale')).length;

  let bodyHtml = '';

  if (adminTab === 'products') {
    bodyHtml = `
      <div class="adm-stats">
        <div class="adm-stat"><div class="adm-stat-label">Total Products</div><div class="adm-stat-val">${totalProducts}</div></div>
        <div class="adm-stat"><div class="adm-stat-label">In Stock</div><div class="adm-stat-val">${inStockCount}</div></div>
        <div class="adm-stat"><div class="adm-stat-label">Sold Out</div><div class="adm-stat-val">${outStockCount}</div></div>
        <div class="adm-stat"><div class="adm-stat-label">On Sale</div><div class="adm-stat-val">${saleCount}</div></div>
      </div>
      <div class="adm-section-head">
        <h2>Products Catalog</h2>
        ${cloudHasProducts ? `<button class="ab" type="button" onclick="openProductModal('')">+ Add Product</button>` : ''}
      </div>
      <div class="adm-list">
        ${
          D.products
            .map((p) => {
              const delKey = `prod:${p.docId || p.id}`;
              const isConfirm = pendingDeleteKey === delKey;
              const isOut = p.inStock === false;
              const canEditCloud = Boolean(p.docId);
              return `<div class="adm-item">
                <div class="adm-item-left">
                  <img class="adm-thumb" src="${esc(p.img || '')}" alt="${esc(p.n)}" onerror="this.style.opacity='0.3'">
                  <div class="adm-item-info">
                    <div class="adm-item-title">${esc(p.n)}</div>
                    <div class="adm-item-sub">${esc(p.c)} · ₹${p.p}${p.m > p.p ? ` (MRP ₹${p.m})` : ''} · ${isOut ? 'Sold Out' : 'In Stock'}</div>
                  </div>
                </div>
                <div class="adm-item-actions">
                  ${
                    canEditCloud
                      ? `<button class="adm-btn-sm ${isOut ? 'warn' : ''}" type="button" onclick="toggleStock('${esc(p.docId)}')">${isOut ? 'Mark In Stock' : 'Mark Sold Out'}</button>
                         <button class="adm-btn-sm" type="button" onclick="openProductModal('${esc(p.docId)}')">Edit</button>
                         <button class="adm-btn-sm danger" type="button" onclick="askDelete('${esc(delKey)}')">${isConfirm ? 'Confirm Delete?' : 'Delete'}</button>`
                      : `<span style="font-size:12px;color:var(--mute)">Import catalog first to edit</span>`
                  }
                </div>
              </div>`;
            })
            .join('') || '<p style="color:var(--mute)">No products yet.</p>'
        }
      </div>`;
  } else if (adminTab === 'categories') {
    bodyHtml = `
      <div class="adm-section-head">
        <h2>Categories</h2>
        ${cloudHasProducts ? `<button class="ab" type="button" onclick="openCategoryModal('')">+ Add Category</button>` : ''}
      </div>
      <div class="adm-list">
        ${
          D.cats
            .map((c) => {
              const delKey = `cat:${c.id || c.n}`;
              const isConfirm = pendingDeleteKey === delKey;
              const canEditCloud = Boolean(c.id);
              return `<div class="adm-item">
                <div class="adm-item-left">
                  <img class="adm-thumb" src="${esc(c.img || '')}" alt="${esc(c.n)}" onerror="this.style.opacity='0.3'">
                  <div class="adm-item-info">
                    <div class="adm-item-title">${esc(c.n)}</div>
                    <div class="adm-item-sub">${esc(c.d)}</div>
                  </div>
                </div>
                <div class="adm-item-actions">
                  ${
                    canEditCloud
                      ? `<button class="adm-btn-sm" type="button" onclick="openCategoryModal('${esc(c.id)}')">Edit</button>
                         <button class="adm-btn-sm danger" type="button" onclick="askDelete('${esc(delKey)}')">${isConfirm ? 'Confirm Delete?' : 'Delete'}</button>`
                      : `<span style="font-size:12px;color:var(--mute)">Import catalog first to edit</span>`
                  }
                </div>
              </div>`;
            })
            .join('') || '<p style="color:var(--mute)">No categories yet.</p>'
        }
      </div>`;
  } else if (adminTab === 'orders') {
    bodyHtml = `
      <div class="adm-section-head">
        <h2>Customer Orders (${adminOrders.length})</h2>
        <button class="adm-btn-sm" type="button" onclick="reloadOrders()">Refresh Orders</button>
      </div>
      <div class="adm-list">
        ${
          !adminOrdersLoaded
            ? '<p style="color:var(--mute)">Loading orders...</p>'
            : adminOrders.length
              ? adminOrders
                  .map((o) => {
                    const delKey = `ord:${o.id}`;
                    const isConfirm = pendingDeleteKey === delKey;
                    const createdLabel = o.createdAt?.toDate
                      ? o.createdAt.toDate().toLocaleString('en-IN')
                      : 'Just now';
                    return `<div class="adm-order-card">
                      <div class="adm-order-top">
                        <div>
                          <b>${esc(o.orderCode)}</b> · <span style="font-size:13px;color:var(--mute)">${esc(createdLabel)}</span>
                        </div>
                        <div class="adm-item-actions">
                          <select class="adm-select" onchange="changeOrderStatus('${esc(o.id)}',this.value)">
                            ${['Pending', 'Crafting', 'Packed', 'Shipped', 'Delivered', 'Cancelled']
                              .map((st) => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`)
                              .join('')}
                          </select>
                          <button class="adm-btn-sm danger" type="button" onclick="askDelete('${esc(delKey)}')">${isConfirm ? 'Confirm Delete?' : 'Delete'}</button>
                        </div>
                      </div>
                      <div class="adm-order-meta">
                        <b>${esc(o.customerName)}</b> · ${esc(o.customerPhone)}<br>
                        ${esc(o.customerAddress)}
                      </div>
                      <ul class="adm-order-items">
                        ${(o.items || []).map((it) => `<li>${esc(it)}</li>`).join('')}
                      </ul>
                      <div class="num" style="font-size:14px;font-weight:600">
                        Total: ₹${o.total} <span style="font-weight:400;color:var(--mute)">(Subtotal ₹${o.subtotal} + Delivery ${o.shipping === 0 ? 'FREE' : '₹' + o.shipping})</span>
                      </div>
                    </div>`;
                  })
                  .join('')
              : '<p style="color:var(--mute);padding:20px 0">No customer orders recorded yet. Orders placed via WhatsApp checkout will appear here automatically.</p>'
        }
      </div>`;
  } else if (adminTab === 'settings') {
    const s = D.settings || DEFAULT_SETTINGS;
    bodyHtml = `
      <div class="adm-section-head">
        <h2>Store Settings</h2>
      </div>
      <form class="adm-form-card" onsubmit="return submitSettingsForm(event)">
        <div class="adm-grid">
          <div class="adm-field" style="grid-column:1/-1">
            <label for="sfHero">Hero Headline</label>
            <input id="sfHero" required maxlength="140" value="${esc(s.heroTitle || DEFAULT_SETTINGS.heroTitle)}">
          </div>
          <div class="adm-field" style="grid-column:1/-1">
            <label for="sfSub">Store Tagline</label>
            <input id="sfSub" maxlength="200" value="${esc(D.sub || DEFAULT_SETTINGS.sub)}">
          </div>
          <div class="adm-field">
            <label for="sfWa">WhatsApp Number (with country code, digits only)</label>
            <input id="sfWa" required pattern="[0-9]{10,20}" value="${esc(s.whatsapp || DEFAULT_SETTINGS.whatsapp)}">
          </div>
          <div class="adm-field">
            <label for="sfIg">Instagram URL</label>
            <input id="sfIg" maxlength="300" value="${esc(s.instagramUrl || DEFAULT_SETTINGS.instagramUrl)}">
          </div>
          <div class="adm-field">
            <label for="sfFree">Free Delivery Threshold (₹)</label>
            <input id="sfFree" type="number" min="0" value="${Number(s.freeShipAt ?? DEFAULT_SETTINGS.freeShipAt)}">
          </div>
          <div class="adm-field">
            <label for="sfFee">Delivery Fee Below Threshold (₹)</label>
            <input id="sfFee" type="number" min="0" value="${Number(s.shipFee ?? DEFAULT_SETTINGS.shipFee)}">
          </div>
        </div>
        <button id="sfSaveBtn" class="bn" style="max-width:240px;margin-top:16px" type="submit">Save Store Settings</button>
      </form>`;
  }

  v.innerHTML = `<div class="adm-shell">
    <div class="adm-topbar">
      <div>
        <h1>ZEEMBA Admin Panel</h1>
        <div class="adm-user-meta">Signed in as ${esc(currentUser.email)}</div>
      </div>
      <div class="adm-topbar-actions">
        <button class="adm-btn-sm" type="button" onclick="go('/')">← Back to Store</button>
        <button class="adm-btn-sm" type="button" onclick="handleAdminSignOut()">Sign Out</button>
      </div>
    </div>
    ${
      !cloudHasProducts
        ? `<div class="adm-seed-banner">
            <p><b>One-time setup:</b> Your Firestore cloud catalog is empty. Import your 9 products, 4 categories, and store settings into Firebase so you can edit them anytime.</p>
            <button id="seedBtn" class="ab" type="button" onclick="handleSeedCatalog()">Import Catalog to Cloud</button>
          </div>`
        : ''
    }
    <div class="adm-tabs">
      <button class="adm-tab ${adminTab === 'products' ? 'active' : ''}" type="button" onclick="setAdminTab('products')">Products (${totalProducts})</button>
      <button class="adm-tab ${adminTab === 'categories' ? 'active' : ''}" type="button" onclick="setAdminTab('categories')">Categories (${D.cats.length})</button>
      <button class="adm-tab ${adminTab === 'orders' ? 'active' : ''}" type="button" onclick="setAdminTab('orders')">Orders</button>
      <button class="adm-tab ${adminTab === 'settings' ? 'active' : ''}" type="button" onclick="setAdminTab('settings')">Store Settings</button>
    </div>
    ${bodyHtml}
  </div>`;
}

async function refreshFromFirestore() {
  try {
    const cloud = await loadStorefrontFromFirestore();
    if (cloud.products.length > 0) {
      cloudHasProducts = true;
      D.products = cloud.products;
    } else {
      cloudHasProducts = false;
    }
    if (cloud.categories.length > 0) {
      D.cats = cloud.categories;
    }
    if (cloud.settings) {
      D.settings = { ...DEFAULT_SETTINGS, ...cloud.settings };
      if (cloud.settings.sub) D.sub = cloud.settings.sub;
    }
    syncDynamicLinks();
    draw();
  } catch (err) {
    console.warn('Firestore read fallback to products.json:', err);
  }
}

async function boot() {
  try {
    fallbackJson = await fetch('products.json?v=' + Date.now()).then((r) => r.json());
    D = {
      ...D,
      ...fallbackJson,
      settings: { ...DEFAULT_SETTINGS }
    };
  } catch (e) {
    console.warn('Could not load products.json fallback');
  }

  logo();
  syncThemeIcon();
  syncDynamicLinks();
  route = location.hash.slice(1) || '/';
  render(false);
  draw();

  await refreshFromFirestore();
  if (route !== '/admin') {
    render(false);
  }

  subscribeAuth(async (user) => {
    currentUser = user;
    isAdminUser = user ? await checkIsAdmin(user) : false;
    authReady = true;
    if (isAdminUser && adminTab === 'orders' && !adminOrdersLoaded) {
      await reloadOrders();
    }
    if (route === '/admin') {
      renderAdmin();
    }
  });
}

Object.assign(window, {
  go,
  openCart,
  openM,
  srch,
  closeAll,
  clearCart,
  checkCartOrder,
  add,
  addFromDetail,
  syncDetailWa,
  chg,
  flt,
  applyFilter,
  clearFilter,
  list,
  setSort,
  handleAdminSignIn,
  handleAdminSignOut,
  handleSeedCatalog,
  setAdminTab,
  reloadOrders,
  changeOrderStatus,
  toggleStock,
  askDelete,
  openProductModal,
  submitProductForm,
  openCategoryModal,
  submitCategoryForm,
  submitSettingsForm,
  toggleTheme
});

boot();
