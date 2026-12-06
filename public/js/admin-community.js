let subscribersCache = [];

async function requireAdmin() {
  const state = await api('/api/admin/session');
  if (!state.authenticated) location.href = '/admin/login.html';
}

async function loadCoupons() {
  const tbody = document.querySelector('#couponRows');
  try {
    const coupons = await api('/api/admin/coupons');
    tbody.innerHTML = coupons.length
      ? coupons.map(c => {
          const offer = c.type === 'percent'
            ? `${c.value}% off`
            : c.type === 'fixed'
              ? `${money(c.value)} off`
              : 'Free shipping';
          return `
            <tr>
              <td><b>${safe(c.code)}</b><small>${safe(c.description || '')}</small></td>
              <td>${offer}${c.min_order > 0 ? `<small>Min ${money(c.min_order)}</small>` : ''}</td>
              <td>${c.used_count}${c.max_uses > 0 ? ` / ${c.max_uses}` : ''}</td>
              <td>
                <span class="status-badge ${c.active ? 'status-Delivered' : 'status-Cancelled'}">
                  ${c.active ? 'Active' : 'Paused'}
                </span>
              </td>
              <td class="table-actions">
                <button type="button" data-toggle-coupon="${c.id}" data-active="${c.active ? 0 : 1}">
                  ${c.active ? 'Pause' : 'Activate'}
                </button>
                <button type="button" class="danger" data-del-coupon="${c.id}">Delete</button>
              </td>
            </tr>
          `;
        }).join('')
      : '<tr><td colspan="5">No promo codes yet.</td></tr>';
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5">${safe(err.message)}</td></tr>`;
  }
}

async function loadMessages() {
  const box = document.querySelector('#messagesList');
  try {
    const messages = await api('/api/admin/messages');
    box.innerHTML = messages.length
      ? messages.map(m => `
          <div style="padding:13px 0;border-bottom:1px solid #eceae2">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
              <strong>${safe(m.subject)}</strong>
              <span class="status-badge ${m.status === 'Resolved' ? 'status-Delivered' : 'status-Pending'}">${safe(m.status)}</span>
            </div>
            <div style="font-size:12px;color:var(--muted);margin:3px 0 8px">${safe(m.name)} (${safe(m.email)}) · ${formatDate(m.created_at)}</div>
            <p style="margin:0 0 10px;font-size:13.5px">${safe(m.message)}</p>
            <button class="inline-btn" type="button" data-toggle-msg="${m.id}" data-next="${m.status === 'Resolved' ? 'Unread' : 'Resolved'}">
              Mark as ${m.status === 'Resolved' ? 'Unread' : 'Resolved'}
            </button>
          </div>
        `).join('')
      : '<p style="color:var(--muted)">No messages from customers yet.</p>';
  } catch (err) {
    box.innerHTML = `<p class="load-error">${safe(err.message)}</p>`;
  }
}

async function loadSubscribers() {
  const box = document.querySelector('#subscribersList');
  try {
    const subs = await api('/api/admin/subscribers');
    subscribersCache = subs;
    box.innerHTML = subs.length
      ? subs.map(s => `
          <div style="display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid #eceae2;font-size:13.5px">
            <strong>${safe(s.email)}</strong>
            <span style="color:var(--muted);font-size:12px">${formatDate(s.created_at)}</span>
          </div>
        `).join('')
      : '<p style="color:var(--muted)">No newsletter subscribers yet.</p>';
  } catch (err) {
    box.innerHTML = `<p class="load-error">${safe(err.message)}</p>`;
  }
}

async function loadReviews() {
  const tbody = document.querySelector('#reviewRows');
  try {
    const reviews = await api('/api/admin/reviews');
    tbody.innerHTML = reviews.length
      ? reviews.map(r => `
          <tr>
            <td><b>${safe(r.book_title)}</b></td>
            <td>${safe(r.reviewer_name)}</td>
            <td style="color:var(--gold);white-space:nowrap">${starsMarkup(r.rating)}</td>
            <td style="max-width:340px">${safe(r.comment)}</td>
            <td>${formatDate(r.created_at)}</td>
            <td class="table-actions"><button class="danger" type="button" data-del-review="${r.id}">Delete</button></td>
          </tr>
        `).join('')
      : '<tr><td colspan="6">No reviews yet.</td></tr>';
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6">${safe(err.message)}</td></tr>`;
  }
}

document.querySelector('#couponForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const msg = document.querySelector('#couponMsg');
  msg.textContent = '';
  const data = Object.fromEntries(new FormData(form));
  data.value = Number(data.value || 0);
  data.min_order = Number(data.min_order || 0);
  try {
    await api('/api/admin/coupons', { method: 'POST', body: JSON.stringify(data) });
    form.reset();
    toast('Promo code created');
    loadCoupons();
  } catch (err) {
    msg.textContent = err.message;
  }
});

document.querySelector('#couponRows').addEventListener('click', async event => {
  const toggle = event.target.closest('[data-toggle-coupon]');
  if (toggle) {
    try {
      await api(`/api/admin/coupons/${toggle.dataset.toggleCoupon}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: Number(toggle.dataset.active) === 1 }),
      });
      toast('Promo status updated');
      loadCoupons();
    } catch (err) {
      toast(err.message, 'error');
    }
    return;
  }
  const del = event.target.closest('[data-del-coupon]');
  if (del && confirm('Delete this promo code?')) {
    try {
      await api(`/api/admin/coupons/${del.dataset.delCoupon}`, { method: 'DELETE' });
      toast('Promo code deleted');
      loadCoupons();
    } catch (err) {
      toast(err.message, 'error');
    }
  }
});

document.querySelector('#messagesList').addEventListener('click', async event => {
  const btn = event.target.closest('[data-toggle-msg]');
  if (!btn) return;
  try {
    await api(`/api/admin/messages/${btn.dataset.toggleMsg}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: btn.dataset.next }),
    });
    toast('Message updated');
    loadMessages();
  } catch (err) {
    toast(err.message, 'error');
  }
});

document.querySelector('#reviewRows').addEventListener('click', async event => {
  const del = event.target.closest('[data-del-review]');
  if (!del || !confirm('Remove this review?')) return;
  try {
    await api(`/api/admin/reviews/${del.dataset.delReview}`, { method: 'DELETE' });
    toast('Review removed');
    loadReviews();
  } catch (err) {
    toast(err.message, 'error');
  }
});

document.querySelector('#exportSubscribersBtn').addEventListener('click', () => {
  if (!subscribersCache.length) return toast('No subscribers to export.', 'error');
  const csv = ['email,subscribed_at', ...subscribersCache.map(s => `"${s.email}","${s.created_at}"`)].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'paper-co-subscribers.csv';
  link.click();
});

document.querySelector('#logoutButton').addEventListener('click', async () => {
  await api('/api/admin/logout', { method: 'POST' });
  location.href = '/admin/login.html';
});

requireAdmin()
  .then(() => Promise.all([loadCoupons(), loadMessages(), loadSubscribers(), loadReviews()]))
  .catch(() => { location.href = '/admin/login.html'; });
