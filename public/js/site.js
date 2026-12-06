const FREE_SHIPPING_THRESHOLD = 750;
const FLAT_SHIPPING_FEE = 60;
const PALETTE = [
  ['#2c4c43', '#dec08e'],
  ['#b85c3e', '#f2d5a7'],
  ['#c2884f', '#f5dec0'],
  ['#5a6b5d', '#dfd0ac'],
  ['#596654', '#e0d3b2'],
  ['#c97856', '#f5d9b0'],
  ['#46685b', '#e5cb94'],
  ['#634d49', '#e4be9d'],
];

const bookCache = new Map();
const appState = {
  user: null,
  wishlistIds: new Set(),
};

function readCart() {
  try {
    const parsed = JSON.parse(localStorage.getItem('paperco-cart') || '[]');
    return Array.isArray(parsed) ? parsed.filter(i => i && i.id && i.quantity > 0) : [];
  } catch {
    return [];
  }
}

function writeCart(cart) {
  localStorage.setItem('paperco-cart', JSON.stringify(cart));
  updateCartCount();
  window.dispatchEvent(new CustomEvent('cart:updated', { detail: cart }));
}

function readGuestWishlist() {
  try {
    const parsed = JSON.parse(localStorage.getItem('paperco-wishlist') || '[]');
    return Array.isArray(parsed) ? parsed.map(Number).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function writeGuestWishlist(ids) {
  localStorage.setItem('paperco-wishlist', JSON.stringify([...new Set(ids)]));
}

const money = n => `EGP ${Number(n || 0).toLocaleString('en-US')}`;
const safe = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[c]));

function starsMarkup(rating) {
  const rounded = Math.round(Number(rating) || 0);
  return '★'.repeat(rounded) + '☆'.repeat(Math.max(0, 5 - rounded));
}

function formatDate(iso) {
  if (!iso) return '—';
  const normalized = iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Something went wrong. Please try again.');
  }
  return data;
}

async function fetchBookCached(id) {
  const numId = Number(id);
  if (bookCache.has(numId)) return bookCache.get(numId);
  const book = await api(`/api/books/${numId}`);
  bookCache.set(numId, book);
  return book;
}

function cacheBooks(books) {
  if (Array.isArray(books)) {
    books.forEach(b => bookCache.set(Number(b.id), b));
  }
}

function toast(message, variant = 'success') {
  let node = document.querySelector('#toast');
  if (!node) {
    node = document.createElement('div');
    node.id = 'toast';
    node.className = 'toast';
    document.body.appendChild(node);
  }
  node.textContent = message;
  node.className = `toast show${variant === 'error' ? ' error' : ''}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove('show'), 2600);
}

function updateCartCount() {
  const count = readCart().reduce((sum, item) => sum + item.quantity, 0);
  document.querySelectorAll('.cart-count').forEach(el => {
    el.textContent = count;
  });
}

function updateWishlistUI() {
  const count = appState.wishlistIds.size;
  document.querySelectorAll('.wishlist-count').forEach(el => {
    el.textContent = count > 0 ? String(count) : '';
    el.dataset.count = String(count);
  });
  document.querySelectorAll('[data-wish]').forEach(btn => {
    const active = appState.wishlistIds.has(Number(btn.dataset.wish));
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.innerHTML = active ? '♥' : '♡';
  });
}

async function initAuthState() {
  try {
    const me = await api('/api/auth/me');
    if (me.authenticated && me.user) {
      appState.user = me.user;
      appState.wishlistIds = new Set(me.wishlistIds || []);
      // Merge any guest wishlist items into the user account silently
      const guestIds = readGuestWishlist();
      if (guestIds.length) {
        const synced = await api('/api/account/wishlist/sync', {
          method: 'POST',
          body: JSON.stringify({ bookIds: guestIds }),
        });
        appState.wishlistIds = new Set(synced.wishlistIds || []);
        localStorage.removeItem('paperco-wishlist');
      }
      document.querySelectorAll('.acc-label').forEach(el => {
        el.textContent = me.user.name.split(' ')[0];
      });
    } else {
      appState.user = null;
      appState.wishlistIds = new Set(readGuestWishlist());
    }
  } catch {
    appState.wishlistIds = new Set(readGuestWishlist());
  }
  updateWishlistUI();
  window.dispatchEvent(new CustomEvent('auth:ready', { detail: appState.user }));
}

async function toggleWishlist(bookId) {
  const id = Number(bookId);
  const wasActive = appState.wishlistIds.has(id);
  if (appState.user) {
    try {
      const res = await api(`/api/account/wishlist/${id}`, {
        method: wasActive ? 'DELETE' : 'POST',
      });
      appState.wishlistIds = new Set(res.wishlistIds || []);
      updateWishlistUI();
      toast(wasActive ? 'Removed from your wishlist' : 'Saved to your wishlist');
    } catch (err) {
      toast(err.message, 'error');
    }
  } else {
    if (wasActive) appState.wishlistIds.delete(id);
    else appState.wishlistIds.add(id);
    writeGuestWishlist([...appState.wishlistIds]);
    updateWishlistUI();
    toast(wasActive ? 'Removed from saved books' : 'Saved to your wishlist');
  }
}

function coverMarkup(book, large = false) {
  const fallback = PALETTE[(Number(book.id) || 1) % PALETTE.length];
  const coverColor = book.cover_color && /^#[0-9a-f]{6}$/i.test(book.cover_color) ? book.cover_color : fallback[0];
  const accentColor = book.accent_color && /^#[0-9a-f]{6}$/i.test(book.accent_color) ? book.accent_color : fallback[1];
  const hasRealImg = book.image && /^https?:\/\//i.test(book.image);
  const image = hasRealImg
    ? `<img src="${safe(book.image)}" alt="${safe(book.title)} cover" loading="lazy" onerror="this.remove()">`
    : '';
  return `
    <div class="${large ? 'detail-cover' : 'product-cover'}" style="--cover:${coverColor};--accent:${accentColor}">
      ${image}
      <span class="cover-ornament">✳</span>
      <span class="cover-title">${safe(book.title)}</span>
      <span class="cover-author">${safe((book.author || '').toUpperCase())}</span>
    </div>
  `;
}

function bookCard(book) {
  bookCache.set(Number(book.id), book);
  const isWished = appState.wishlistIds.has(Number(book.id));
  const onSale = book.original_price && book.original_price > book.price;
  const discountPct = onSale ? Math.round(((book.original_price - book.price) / book.original_price) * 100) : 0;

  const badges = [];
  if (book.stock === 0) {
    badges.push('<span class="product-badge sold-badge">Sold out</span>');
  } else {
    if (onSale) badges.push(`<span class="product-badge sale-badge">-${discountPct}%</span>`);
    if (book.badge) badges.push(`<span class="product-badge">${safe(book.badge)}</span>`);
    else if (book.stock <= 4) badges.push(`<span class="product-badge low-badge">Only ${book.stock} left</span>`);
  }

  const ratingText = Number(book.review_count) > 0
    ? `${starsMarkup(book.avg_rating)} <span>${book.avg_rating} (${book.review_count})</span>`
    : `★★★★★ <span>Paper & Co. pick</span>`;

  return `
    <article class="product-card">
      <div class="product-image">
        <div class="card-badges">${badges.join('')}</div>
        <button class="wish-btn ${isWished ? 'active' : ''}" type="button" data-wish="${book.id}" aria-label="Save to wishlist" aria-pressed="${isWished}">
          ${isWished ? '♥' : '♡'}
        </button>
        <a class="cover-link" href="/book.html?id=${book.id}">
          ${coverMarkup(book)}
        </a>
        <div class="card-hover-actions">
          ${book.stock > 0
            ? `<button class="quick-add" type="button" data-add="${book.id}">Add to bag +</button>`
            : `<button class="quick-add" type="button" disabled style="opacity:.6">Out of stock</button>`}
          <button class="quick-view-btn" type="button" data-quickview="${book.id}">Quick view</button>
        </div>
      </div>
      <div class="product-info">
        <a href="/book.html?id=${book.id}">
          <h3>${safe(book.title)}</h3>
          <p>${safe(book.author)}</p>
        </a>
        <div class="price-col">
          <span class="product-price">${money(book.price)}</span>
          ${onSale ? `<span class="product-price-old">${money(book.original_price)}</span>` : ''}
        </div>
      </div>
      <div class="product-rating">${ratingText}</div>
    </article>
  `;
}

async function addToCart(bookId, qty = 1, openBag = false) {
  const id = Number(bookId);
  let book = bookCache.get(id);
  if (!book) {
    try {
      book = await fetchBookCached(id);
    } catch {
      toast('Could not add this book.', 'error');
      return;
    }
  }
  if (book.stock <= 0) {
    toast('Sorry, this title is currently out of stock.', 'error');
    return;
  }

  const cart = readCart();
  const found = cart.find(item => item.id === id);
  const currentQty = found ? found.quantity : 0;
  if (currentQty + qty > book.stock) {
    toast(`Only ${book.stock} ${book.stock === 1 ? 'copy' : 'copies'} of “${book.title}” available.`, 'error');
    return;
  }
  if (found) found.quantity += qty;
  else cart.push({ id, quantity: qty });

  writeCart(cart);
  toast(`Added “${book.title}” to your bag`);
  if (openBag) openCartDrawer();
}

/* ==========================================================================
   Slide-Over Shopping Bag Drawer (injected on all storefront pages)
   ========================================================================== */
function ensureShellOverlays() {
  if (document.body.classList.contains('admin-body')) return;

  if (!document.querySelector('#cartDrawer')) {
    document.body.insertAdjacentHTML('beforeend', `
      <div class="drawer-overlay" id="drawerOverlay"></div>
      <aside class="cart-drawer" id="cartDrawer" aria-label="Shopping bag">
        <div class="drawer-head">
          <h3>Your Bag <span id="drawerCountLabel">(0 items)</span></h3>
          <button class="close-button" id="closeCartDrawer" aria-label="Close bag">×</button>
        </div>
        <div class="shipping-progress" id="drawerShippingProgress"></div>
        <div class="cart-items" id="drawerCartItems"></div>
        <div class="cart-summary" id="drawerCartSummary" hidden>
          <div class="cart-summary-row"><span>Subtotal</span><strong id="drawerSubtotal">EGP 0</strong></div>
          <div class="cart-summary-row"><span>Estimated delivery</span><span id="drawerShipping">EGP 60</span></div>
          <div class="cart-summary-row total-row"><span>Estimated total</span><span id="drawerTotal">EGP 0</span></div>
          <a class="button button-dark" href="/checkout.html">Proceed to checkout <span>→</span></a>
        </div>
      </aside>
      <div class="qv-backdrop" id="quickViewModal">
        <div class="qv-dialog" role="dialog" aria-modal="true" aria-label="Quick view">
          <button class="close-button qv-close" id="closeQuickView" aria-label="Close">×</button>
          <div class="qv-art" id="qvArt"></div>
          <div class="qv-body" id="qvBody"></div>
        </div>
      </div>
    `);

    document.querySelector('#closeCartDrawer').addEventListener('click', closeCartDrawer);
    document.querySelector('#drawerOverlay').addEventListener('click', closeCartDrawer);
    document.querySelector('#closeQuickView').addEventListener('click', closeQuickView);
    document.querySelector('#quickViewModal').addEventListener('click', e => {
      if (e.target.id === 'quickViewModal') closeQuickView();
    });

    document.querySelector('#drawerCartItems').addEventListener('click', async e => {
      const rem = e.target.closest('[data-drawer-remove]');
      const qtyBtn = e.target.closest('[data-drawer-qty]');
      if (!rem && !qtyBtn) return;

      let cart = readCart();
      if (rem) {
        cart = cart.filter(i => i.id !== Number(rem.dataset.drawerRemove));
        writeCart(cart);
        renderCartDrawer();
        return;
      }
      if (qtyBtn) {
        const id = Number(qtyBtn.dataset.drawerQty);
        const step = Number(qtyBtn.dataset.step);
        const item = cart.find(i => i.id === id);
        if (!item) return;
        if (step > 0) {
          const book = await fetchBookCached(id).catch(() => null);
          if (book && item.quantity + step > book.stock) {
            toast(`Only ${book.stock} in stock.`, 'error');
            return;
          }
        }
        item.quantity += step;
        if (item.quantity <= 0) cart = cart.filter(i => i.id !== id);
        writeCart(cart);
        renderCartDrawer();
      }
    });
  }
}

async function renderCartDrawer() {
  const list = document.querySelector('#drawerCartItems');
  const summary = document.querySelector('#drawerCartSummary');
  const shipBox = document.querySelector('#drawerShippingProgress');
  const countLabel = document.querySelector('#drawerCountLabel');
  if (!list) return;

  const cart = readCart();
  const totalQty = cart.reduce((s, i) => s + i.quantity, 0);
  countLabel.textContent = `(${totalQty} ${totalQty === 1 ? 'item' : 'items'})`;

  if (!cart.length) {
    shipBox.hidden = true;
    summary.hidden = true;
    list.innerHTML = `
      <div class="cart-empty">
        <div>✳</div>
        <b>Your bag is empty</b>
        <small>Explore our shelves to find your next unforgettable story.</small>
        <a class="button button-dark" href="/books.html">Browse books →</a>
      </div>
    `;
    return;
  }

  shipBox.hidden = false;
  list.innerHTML = '<p class="loading">Refreshing your bag…</p>';

  let subtotal = 0;
  const rowsHtml = [];
  for (const item of cart) {
    try {
      const book = await fetchBookCached(item.id);
      const lineTotal = book.price * item.quantity;
      subtotal += lineTotal;
      rowsHtml.push(`
        <div class="cart-row">
          <a class="cart-thumb-wrap" href="/book.html?id=${book.id}">${coverMarkup(book)}</a>
          <div class="cart-row-info">
            <a href="/book.html?id=${book.id}">${safe(book.title)}</a>
            <small>${safe(book.author)} · ${money(book.price)}</small>
            <div class="cart-row-bottom">
              <div>
                <span class="qty-control">
                  <button type="button" data-drawer-qty="${book.id}" data-step="-1" aria-label="Decrease">−</button>
                  <span>${item.quantity}</span>
                  <button type="button" data-drawer-qty="${book.id}" data-step="1" aria-label="Increase">+</button>
                </span>
                <button type="button" class="remove-item" data-drawer-remove="${book.id}">Remove</button>
              </div>
              <strong>${money(lineTotal)}</strong>
            </div>
          </div>
        </div>
      `);
    } catch {
      rowsHtml.push(`
        <div class="cart-row">
          <div class="cart-row-info">
            <span>Unavailable book</span>
            <button type="button" class="remove-item" data-drawer-remove="${item.id}">Remove</button>
          </div>
        </div>
      `);
    }
  }

  list.innerHTML = rowsHtml.join('');

  const remaining = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
  const pct = Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100));
  shipBox.className = `shipping-progress${remaining === 0 ? ' unlocked' : ''}`;
  shipBox.innerHTML = remaining === 0
    ? `<p><strong>Free delivery unlocked!</strong> Your order ships free across Egypt.</p><div class="progress-track"><div class="progress-fill" style="width:100%"></div></div>`
    : `<p>Add <strong>${money(remaining)}</strong> more for <strong>free delivery</strong> across Egypt.</p><div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>`;

  const shipping = remaining === 0 ? 0 : FLAT_SHIPPING_FEE;
  document.querySelector('#drawerSubtotal').textContent = money(subtotal);
  document.querySelector('#drawerShipping').textContent = shipping === 0 ? 'Free' : money(shipping);
  document.querySelector('#drawerTotal').textContent = money(subtotal + shipping);
  summary.hidden = false;
}

function openCartDrawer() {
  ensureShellOverlays();
  document.querySelector('#drawerOverlay')?.classList.add('open');
  document.querySelector('#cartDrawer')?.classList.add('open');
  renderCartDrawer();
}

function closeCartDrawer() {
  document.querySelector('#drawerOverlay')?.classList.remove('open');
  document.querySelector('#cartDrawer')?.classList.remove('open');
}

async function openQuickView(bookId) {
  ensureShellOverlays();
  const modal = document.querySelector('#quickViewModal');
  const art = document.querySelector('#qvArt');
  const body = document.querySelector('#qvBody');
  art.innerHTML = '';
  body.innerHTML = '<p class="loading">Opening book…</p>';
  modal.classList.add('open');

  try {
    const book = await fetchBookCached(bookId);
    const onSale = book.original_price && book.original_price > book.price;
    art.innerHTML = coverMarkup(book);
    body.innerHTML = `
      <div class="eyebrow"><span></span> ${safe(book.category)}</div>
      <h2>${safe(book.title)}</h2>
      <p class="qv-author">by ${safe(book.author)}</p>
      <div class="product-rating">${Number(book.review_count) > 0 ? `${starsMarkup(book.avg_rating)} <span>${book.avg_rating} (${book.review_count} reviews)</span>` : '★★★★★ <span>Paper & Co. edition</span>'}</div>
      <p class="qv-desc">${safe(book.description || 'Thoughtfully chosen for the Paper & Co. bookshelf.')}</p>
      <div class="qv-meta">
        <span>${book.pages || 280} pages</span>
        <span>${safe(book.language || 'English')}</span>
        <span>${book.stock > 0 ? `${book.stock} in stock` : 'Sold out'}</span>
      </div>
      <div style="display:flex;align-items:baseline;gap:10px;margin-top:4px">
        <strong style="font-size:22px">${money(book.price)}</strong>
        ${onSale ? `<span class="product-price-old" style="font-size:14px">${money(book.original_price)}</span>` : ''}
      </div>
      <div class="qv-actions">
        ${book.stock > 0
          ? `<button class="button button-dark" type="button" data-qv-add="${book.id}">Add to bag +</button>`
          : `<button class="button button-dark" type="button" disabled>Out of stock</button>`}
        <a class="button button-outline" href="/book.html?id=${book.id}">Full details →</a>
      </div>
    `;
  } catch (error) {
    body.innerHTML = `<p class="load-error">${safe(error.message)}</p>`;
  }
}

function closeQuickView() {
  document.querySelector('#quickViewModal')?.classList.remove('open');
}

/* ==========================================================================
   Homepage Helpers
   ========================================================================== */
async function loadFeaturedBooks() {
  const target = document.querySelector('#featuredBooks');
  if (!target) return;
  try {
    const books = await api('/api/books?featured=1');
    cacheBooks(books);
    target.innerHTML = books.slice(0, 8).map(bookCard).join('');
  } catch (error) {
    target.innerHTML = `<p class="load-error">${safe(error.message)}</p>`;
  }
}

async function loadHomeTestimonials() {
  const target = document.querySelector('#homeTestimonials');
  if (!target) return;
  try {
    const reviews = await api('/api/reviews/recent');
    if (!reviews.length) {
      target.closest('section').hidden = true;
      return;
    }
    target.innerHTML = reviews.slice(0, 3).map(r => `
      <article class="testimonial-card">
        <div>
          <div class="stars">${starsMarkup(r.rating)}</div>
          <p style="margin-top:12px">“${safe(r.comment)}”</p>
        </div>
        <div class="testimonial-meta">
          <strong>${safe(r.reviewer_name)}</strong>
          <a href="/book.html?id=${r.book_id}">${safe(r.book_title)} →</a>
        </div>
      </article>
    `).join('');
  } catch {
    target.closest('section').hidden = true;
  }
}

/* ==========================================================================
   Global Event Delegation
   ========================================================================== */
document.addEventListener('click', event => {
  const addBtn = event.target.closest('[data-add]');
  if (addBtn) {
    event.preventDefault();
    event.stopPropagation();
    const qty = Number(addBtn.dataset.qty || 1);
    addToCart(addBtn.dataset.add, qty, false);
    return;
  }

  const qvAdd = event.target.closest('[data-qv-add]');
  if (qvAdd) {
    event.preventDefault();
    closeQuickView();
    addToCart(qvAdd.dataset.qvAdd, 1, true);
    return;
  }

  const qvBtn = event.target.closest('[data-quickview]');
  if (qvBtn) {
    event.preventDefault();
    event.stopPropagation();
    openQuickView(qvBtn.dataset.quickview);
    return;
  }

  const wishBtn = event.target.closest('[data-wish]');
  if (wishBtn) {
    event.preventDefault();
    event.stopPropagation();
    toggleWishlist(wishBtn.dataset.wish);
    return;
  }

  const openBagTrigger = event.target.closest('[data-open-bag]');
  if (openBagTrigger && !location.pathname.endsWith('/checkout.html')) {
    event.preventDefault();
    openCartDrawer();
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    closeCartDrawer();
    closeQuickView();
  }
});

document.querySelector('.menu-toggle')?.addEventListener('click', () => {
  document.querySelector('.main-nav')?.classList.toggle('show');
});

document.querySelectorAll('.main-nav a').forEach(link => {
  link.addEventListener('click', () => {
    document.querySelector('.main-nav')?.classList.remove('show');
  });
});

document.querySelector('#newsletterForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const emailInput = form.querySelector('input[type="email"]');
  const btn = form.querySelector('button');
  btn.disabled = true;
  try {
    const res = await api('/api/newsletter', {
      method: 'POST',
      body: JSON.stringify({ email: emailInput.value }),
    });
    form.reset();
    toast(res.message || 'Welcome to our weekly reading letter!');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    btn.disabled = false;
  }
});

ensureShellOverlays();
updateCartCount();
initAuthState();
