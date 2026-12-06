const orderRowsEl = document.querySelector('#orderRows');
const orderModal = document.querySelector('#orderModal');
const statuses = ['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];

let selectedStatus = '';
let ordersCache = [];

function openOrderDetail(order) {
  document.querySelector('#orderModalTitle').textContent = `Order ${order.order_number || `#${order.id}`}`;
  document.querySelector('#orderModalBody').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
      <div>
        <strong>Paper &amp; Co. Bookshop</strong>
        <div style="font-size:12px;color:var(--muted)">Placed ${formatDate(order.created_at)}</div>
      </div>
      <span class="status-badge status-${safe(order.status)}">${safe(order.status)}</span>
    </div>

    <div class="form-row" style="font-size:13.5px;margin-bottom:16px;padding:14px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-sm)">
      <div>
        <strong style="display:block;margin-bottom:4px">Customer</strong>
        <div>${safe(order.customer_name)}</div>
        <div>${safe(order.email)}</div>
        <div>${safe(order.phone)}</div>
      </div>
      <div>
        <strong style="display:block;margin-bottom:4px">Shipping &amp; Payment</strong>
        <div>${safe(order.address)}, ${safe(order.governorate)}</div>
        <div style="margin-top:4px">Payment: <strong>${safe(order.payment_method)}</strong></div>
        ${order.notes ? `<div style="color:var(--terracotta);margin-top:4px">Note: ${safe(order.notes)}</div>` : ''}
      </div>
    </div>

    <table class="receipt-items-table">
      <thead><tr><th>Book</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead>
      <tbody>
        ${order.items.map(i => `
          <tr>
            <td><strong>${safe(i.title)}</strong>${i.author ? `<br><small style="color:var(--muted)">${safe(i.author)}</small>` : ''}</td>
            <td>${i.quantity}</td>
            <td>${money(i.price)}</td>
            <td>${money(i.price * i.quantity)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>

    <div class="order-breakdown" style="max-width:300px;margin-left:auto">
      <div class="order-breakdown-row"><span>Subtotal</span><span>${money(order.subtotal || order.total)}</span></div>
      ${order.discount_amount > 0 ? `<div class="order-breakdown-row discount"><span>Promo (${safe(order.promo_code)})</span><span>-${money(order.discount_amount)}</span></div>` : ''}
      <div class="order-breakdown-row"><span>Shipping</span><span>${order.shipping_fee === 0 ? 'Free' : money(order.shipping_fee)}</span></div>
      <div class="order-breakdown-row grand-total"><span>Total</span><span>${money(order.total)}</span></div>
    </div>

    <div class="form-actions no-print" style="margin-top:22px">
      <button type="button" class="button button-outline button-sm" onclick="window.print()">Print Invoice</button>
      <button type="button" class="button button-dark button-sm" id="closeOrderModalFooter">Done</button>
    </div>
  `;
  document.querySelector('#closeOrderModalFooter').addEventListener('click', () => orderModal.classList.remove('open'));
  orderModal.classList.add('open');
}

async function loadOrders() {
  const search = document.querySelector('#orderSearchInput').value.trim();
  const params = new URLSearchParams();
  if (selectedStatus) params.set('status', selectedStatus);
  if (search) params.set('search', search);

  try {
    const orders = await api(`/api/admin/orders?${params}`);
    ordersCache = orders;

    const nonCancelledRevenue = orders.filter(o => o.status !== 'Cancelled').reduce((s, o) => s + o.total, 0);
    document.querySelector('#orderStats').innerHTML = `
      <div class="stat-card"><span>Matching Orders</span><b>${orders.length}</b></div>
      <div class="stat-card"><span>Pending Review</span><b>${orders.filter(o => o.status === 'Pending').length}</b></div>
      <div class="stat-card"><span>Delivered</span><b>${orders.filter(o => o.status === 'Delivered').length}</b></div>
      <div class="stat-card"><span>Order Value</span><b>${money(nonCancelledRevenue)}</b></div>
    `;

    orderRowsEl.innerHTML = orders.length
      ? orders.map(order => `
          <tr>
            <td><b>${safe(order.order_number || `#${order.id}`)}</b></td>
            <td>
              <b>${safe(order.customer_name)}</b>
              <small>${safe(order.governorate)} · ${safe(order.phone)}</small>
              <small>${safe(order.email)}</small>
            </td>
            <td>${order.items.map(item => `${safe(item.title)} × ${item.quantity}`).join('<br>')}</td>
            <td>
              <b>${money(order.total)}</b>
              <small>${safe(order.payment_method)}${order.promo_code ? ` · ${safe(order.promo_code)}` : ''}</small>
            </td>
            <td>
              <select class="status-select" data-status="${order.id}">
                ${statuses.map(status => `<option ${order.status === status ? 'selected' : ''}>${status}</option>`).join('')}
              </select>
            </td>
            <td>${formatDate(order.created_at)}</td>
            <td><button class="inline-btn" type="button" data-inspect="${order.id}">View / Print</button></td>
          </tr>
        `).join('')
      : '<tr><td colspan="7">No orders match the selected filter.</td></tr>';
  } catch (error) {
    orderRowsEl.innerHTML = `<tr><td colspan="7">${safe(error.message)}</td></tr>`;
  }
}

orderRowsEl.addEventListener('change', async event => {
  const select = event.target.closest('[data-status]');
  if (!select) return;
  try {
    await api(`/api/admin/orders/${select.dataset.status}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: select.value }),
    });
    toast(select.value === 'Cancelled' ? 'Order cancelled & stock restored' : `Status updated to ${select.value}`);
    loadOrders();
  } catch (error) {
    toast(error.message, 'error');
    loadOrders();
  }
});

orderRowsEl.addEventListener('click', event => {
  const btn = event.target.closest('[data-inspect]');
  if (!btn) return;
  const order = ordersCache.find(o => o.id === Number(btn.dataset.inspect));
  if (order) openOrderDetail(order);
});

document.querySelector('#statusFilterPills').addEventListener('click', event => {
  const pill = event.target.closest('[data-status-filter]');
  if (!pill) return;
  selectedStatus = pill.dataset.statusFilter;
  document.querySelectorAll('#statusFilterPills .pill').forEach(p => p.classList.toggle('selected', p === pill));
  loadOrders();
});

let searchTimer;
document.querySelector('#orderSearchInput').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadOrders, 200);
});

document.querySelector('#closeOrderModal').addEventListener('click', () => orderModal.classList.remove('open'));
orderModal.addEventListener('click', event => {
  if (event.target === orderModal) orderModal.classList.remove('open');
});

document.querySelector('#refreshOrders').addEventListener('click', loadOrders);
document.querySelector('#logoutButton').addEventListener('click', async () => {
  await api('/api/admin/logout', { method: 'POST' });
  location.href = '/admin/login.html';
});

api('/api/admin/session')
  .then(state => (state.authenticated ? loadOrders() : (location.href = '/admin/login.html')))
  .catch(() => { location.href = '/admin/login.html'; });
