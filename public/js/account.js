const guestView = document.querySelector('#guestAuthView');
const memberView = document.querySelector('#memberDashboard');

// Toggle login / register tabs cleanly
function switchAuthTab(tab) {
  document.querySelectorAll('.auth-tabs [data-auth-tab]').forEach(b => {
    const active = b.dataset.authTab === tab;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  document.querySelector('#customerLoginForm').hidden = tab !== 'login';
  document.querySelector('#customerRegisterForm').hidden = tab !== 'register';
  document.querySelector('#customerLoginMsg').textContent = '';
  document.querySelector('#customerRegisterMsg').textContent = '';

  const heading = document.querySelector('#authHeading');
  const subtitle = document.querySelector('#authSubtitle');
  if (tab === 'register') {
    heading.innerHTML = 'Join <em>Paper &amp; Co.</em>';
    subtitle.textContent = 'Create your free reader account to save books and manage orders in one place.';
  } else {
    heading.innerHTML = 'Welcome <em>back.</em>';
    subtitle.textContent = 'Sign in to track your orders, save favorite books, and check out faster.';
  }
}

document.querySelectorAll('[data-auth-tab]').forEach(btn => {
  btn.addEventListener('click', () => switchAuthTab(btn.dataset.authTab));
});

// Show / hide password buttons
document.querySelectorAll('[data-toggle-pw]').forEach(btn => {
  btn.addEventListener('click', () => {
    const input = btn.previousElementSibling;
    if (!input) return;
    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    btn.textContent = isPassword ? 'Hide' : 'Show';
  });
});

// One-click demo reader fill
document.querySelector('#fillDemoReader')?.addEventListener('click', () => {
  const form = document.querySelector('#customerLoginForm');
  form.elements.email.value = 'reader@paperco.eg';
  form.elements.password.value = 'reader123';
  toast('Demo credentials filled — click Sign in!');
});

// Toggle member dashboard tabs
function setMemberTab(tabName) {
  document.querySelectorAll('[data-member-tab]').forEach(b => {
    b.classList.toggle('active', b.dataset.memberTab === tabName);
  });
  document.querySelector('#tabOrders').hidden = tabName !== 'orders';
  document.querySelector('#tabWishlist').hidden = tabName !== 'wishlist';
  document.querySelector('#tabProfile').hidden = tabName !== 'profile';
}

document.querySelectorAll('[data-member-tab]').forEach(btn => {
  btn.addEventListener('click', () => {
    setMemberTab(btn.dataset.memberTab);
    if (btn.dataset.memberTab === 'wishlist') loadMemberWishlist();
    if (btn.dataset.memberTab === 'orders') loadMemberOrders();
  });
});

async function loadGuestWishlist() {
  const ids = [...appState.wishlistIds];
  const section = document.querySelector('#guestWishlistSection');
  const grid = document.querySelector('#guestWishlistGrid');
  if (!ids.length) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  grid.innerHTML = '<p class="loading">Loading saved books…</p>';
  const books = [];
  for (const id of ids) {
    try {
      books.push(await fetchBookCached(id));
    } catch {}
  }
  grid.innerHTML = books.length ? books.map(bookCard).join('') : '<p class="no-results">No saved books yet.</p>';
}

async function loadMemberOrders() {
  const container = document.querySelector('#memberOrdersList');
  container.innerHTML = '<p class="loading">Loading your order history…</p>';
  try {
    const orders = await api('/api/account/orders');
    if (!orders.length) {
      container.innerHTML = `
        <div class="empty-bag">
          <span>✳</span>
          <h2>No orders yet.</h2>
          <p>When you place an order, it will appear right here for easy tracking and reordering.</p>
          <a class="button button-dark" href="/books.html">Start browsing →</a>
        </div>
      `;
      return;
    }

    container.innerHTML = orders.map(order => `
      <article class="account-order-card">
        <div class="account-order-top">
          <div>
            <strong style="font-size:16px">${safe(order.order_number)}</strong>
            <span style="color:var(--muted);font-size:13px;margin-left:10px">${formatDate(order.created_at)} · ${safe(order.payment_method)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:12px">
            <span class="status-badge status-${safe(order.status)}">${safe(order.status)}</span>
            <strong>${money(order.total)}</strong>
          </div>
        </div>
        <div style="margin:12px 0;font-size:13.5px;color:#474d46">
          ${order.items.map(i => `<div>${safe(i.title)} × ${i.quantity} <span style="color:var(--muted)">(${money(i.price * i.quantity)})</span></div>`).join('')}
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <a class="button button-outline button-sm" href="/track.html?order=${encodeURIComponent(order.order_number)}&email=${encodeURIComponent(order.email)}">Track parcel</a>
          <button class="button button-dark button-sm" type="button" data-reorder='${safe(JSON.stringify(order.items.filter(i => i.book_id).map(i => ({ id: i.book_id, quantity: i.quantity }))))}'>Reorder items</button>
        </div>
      </article>
    `).join('');
  } catch (err) {
    container.innerHTML = `<p class="load-error">${safe(err.message)}</p>`;
  }
}

document.querySelector('#memberOrdersList').addEventListener('click', async event => {
  const btn = event.target.closest('[data-reorder]');
  if (!btn) return;
  try {
    const items = JSON.parse(btn.dataset.reorder);
    for (const item of items) {
      await addToCart(item.id, item.quantity, false);
    }
    openCartDrawer();
  } catch {
    toast('Could not add items to bag.', 'error');
  }
});

async function loadMemberWishlist() {
  const grid = document.querySelector('#memberWishlistGrid');
  grid.innerHTML = '<p class="loading">Loading your saved books…</p>';
  try {
    const books = await api('/api/account/wishlist');
    cacheBooks(books);
    grid.innerHTML = books.length
      ? books.map(bookCard).join('')
      : `<div class="no-results">Your wishlist is empty. Tap the heart on any book to save it for later!</div>`;
  } catch (err) {
    grid.innerHTML = `<p class="load-error">${safe(err.message)}</p>`;
  }
}

function populateMemberView(user) {
  guestView.hidden = true;
  memberView.hidden = false;
  document.querySelector('#memberName').textContent = user.name;
  document.querySelector('#memberEmail').textContent = `${user.email}${user.phone ? ` · ${user.phone}` : ''}`;

  const pForm = document.querySelector('#profileForm');
  pForm.elements.name.value = user.name || '';
  pForm.elements.phone.value = user.phone || '';
  if (user.governorate) pForm.elements.governorate.value = user.governorate;
  pForm.elements.address.value = user.address || '';

  if (location.hash === '#wishlist') {
    setMemberTab('wishlist');
    loadMemberWishlist();
  } else {
    setMemberTab('orders');
    loadMemberOrders();
  }
}

// Customer Sign In
document.querySelector('#customerLoginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const msg = document.querySelector('#customerLoginMsg');
  const btn = form.querySelector('[type="submit"]');
  btn.disabled = true;
  msg.textContent = '';

  try {
    const res = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    appState.user = res.user;
    appState.wishlistIds = new Set(res.wishlistIds || []);
    await initAuthState();
    toast(`Welcome back, ${res.user.name.split(' ')[0]}!`);
    populateMemberView(res.user);
  } catch (err) {
    msg.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

// Customer Register
document.querySelector('#customerRegisterForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const msg = document.querySelector('#customerRegisterMsg');
  const btn = form.querySelector('[type="submit"]');
  btn.disabled = true;
  msg.textContent = '';

  try {
    const res = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    appState.user = res.user;
    await initAuthState();
    toast('Account created! Welcome to Paper & Co.');
    populateMemberView(res.user);
  } catch (err) {
    msg.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

// Profile Update
document.querySelector('#profileForm').addEventListener('submit', async event => {
  event.preventDefault();
  const msg = document.querySelector('#profileMsg');
  msg.className = 'form-message';
  msg.textContent = '';
  try {
    const res = await api('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))),
    });
    appState.user = res.user;
    document.querySelector('#memberName').textContent = res.user.name;
    msg.className = 'form-message success';
    msg.textContent = 'Profile saved.';
    toast('Profile updated');
  } catch (err) {
    msg.textContent = err.message;
  }
});

// Password Update
document.querySelector('#passwordForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const msg = document.querySelector('#passwordMsg');
  msg.className = 'form-message';
  msg.textContent = '';
  try {
    const res = await api('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    form.reset();
    msg.className = 'form-message success';
    msg.textContent = res.message;
    toast('Password updated');
  } catch (err) {
    msg.textContent = err.message;
  }
});

// Logout
document.querySelector('#customerLogoutBtn').addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' });
  appState.user = null;
  location.reload();
});

window.addEventListener('auth:ready', event => {
  if (event.detail) {
    populateMemberView(event.detail);
  } else {
    guestView.hidden = false;
    memberView.hidden = true;
    loadGuestWishlist();
  }
});
