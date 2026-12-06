async function requireAdmin() {
  const state = await api('/api/admin/session');
  if (!state.authenticated) location.href = '/admin/login.html';
}

async function loadDashboard() {
  try {
    const data = await api('/api/admin/analytics');
    const k = data.kpis;

    document.querySelector('#kpiGrid').innerHTML = `
      <div class="stat-card">
        <span>Total Revenue (excl. cancelled)</span>
        <b>${money(k.totalRevenue)}</b>
        <small>${k.deliveredOrders || 0} delivered · ${k.pendingOrders || 0} pending</small>
      </div>
      <div class="stat-card">
        <span>Total Orders</span>
        <b>${k.totalOrders || 0}</b>
        <small>${k.reviewsCount || 0} verified reader reviews</small>
      </div>
      <div class="stat-card">
        <span>Bookshelf Inventory</span>
        <b>${k.totalBooks || 0} titles</b>
        <small>${k.totalCopies || 0} copies · ${k.lowStockCount || 0} low · ${k.outOfStock || 0} out</small>
      </div>
      <div class="stat-card">
        <span>Community &amp; Inbox</span>
        <b>${k.customersCount || 0} readers</b>
        <small>${k.subscribersCount || 0} subscribers · ${k.unreadMessages || 0} unread msgs</small>
      </div>
    `;

    // Revenue by category horizontal bar chart
    const catBox = document.querySelector('#categoryChart');
    const maxRev = Math.max(1, ...data.revenueByCategory.map(r => r.revenue));
    catBox.innerHTML = data.revenueByCategory.length
      ? data.revenueByCategory.map(row => {
          const pct = Math.max(4, Math.round((row.revenue / maxRev) * 100));
          return `
            <div class="bar-row">
              <div class="bar-row-head">
                <strong>${safe(row.category)}</strong>
                <span>${money(row.revenue)} (${row.units} sold)</span>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
            </div>
          `;
        }).join('')
      : '<p style="color:var(--muted)">No sales recorded yet.</p>';

    // Orders by status
    const statusBox = document.querySelector('#statusBreakdown');
    const totalOrders = Math.max(1, k.totalOrders);
    statusBox.innerHTML = data.ordersByStatus.map(row => {
      const pct = Math.round((row.count / totalOrders) * 100);
      return `
        <div class="bar-row">
          <div class="bar-row-head">
            <span class="status-badge status-${safe(row.status)}">${safe(row.status)}</span>
            <strong>${row.count} (${pct}%)</strong>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    }).join('');

    // Low Stock alerts with instant +10 restock
    const lowBox = document.querySelector('#lowStockList');
    lowBox.innerHTML = data.lowStockBooks.length
      ? data.lowStockBooks.map(book => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid #eceae2">
            <div>
              <strong>${safe(book.title)}</strong>
              <div style="font-size:12px;color:var(--muted)">${safe(book.author)} · ${safe(book.category)}</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              <span class="stock-pill ${book.stock === 0 ? 'stock-empty' : 'stock-low'}">${book.stock} left</span>
              <button class="inline-btn" type="button" data-restock="${book.id}">+10 stock</button>
            </div>
          </div>
        `).join('')
      : '<p style="color:var(--green);font-weight:500">All books are well stocked (6+ copies).</p>';

    // Top Selling Books
    const topBox = document.querySelector('#topBooksList');
    topBox.innerHTML = data.topBooks.length
      ? data.topBooks.map((b, idx) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid #eceae2">
            <div>
              <strong>#${idx + 1} ${safe(b.title)}</strong>
              <div style="font-size:12px;color:var(--muted)">${safe(b.author || '')} · ${b.units_sold} sold</div>
            </div>
            <strong>${money(b.revenue)}</strong>
          </div>
        `).join('')
      : '<p style="color:var(--muted)">Top-selling titles will appear once orders come in.</p>';

    // Recent Orders
    const recentRows = document.querySelector('#recentOrdersRows');
    recentRows.innerHTML = data.recentOrders.length
      ? data.recentOrders.map(o => `
          <tr>
            <td><b>${safe(o.order_number || `#${o.id}`)}</b></td>
            <td><b>${safe(o.customer_name)}</b><small>${safe(o.governorate)} · ${safe(o.email)}</small></td>
            <td>${o.items.map(i => `${safe(i.title)} × ${i.quantity}`).join('<br>')}</td>
            <td><b>${money(o.total)}</b><small>${safe(o.payment_method)}</small></td>
            <td><span class="status-badge status-${safe(o.status)}">${safe(o.status)}</span></td>
            <td>${formatDate(o.created_at)}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="6">No orders yet.</td></tr>';
  } catch (error) {
    toast(error.message, 'error');
  }
}

document.querySelector('#lowStockList').addEventListener('click', async event => {
  const btn = event.target.closest('[data-restock]');
  if (!btn) return;
  btn.disabled = true;
  try {
    await api(`/api/books/${btn.dataset.restock}/stock`, {
      method: 'PATCH',
      body: JSON.stringify({ delta: 10 }),
    });
    toast('Added +10 copies to stock');
    loadDashboard();
  } catch (err) {
    toast(err.message, 'error');
    btn.disabled = false;
  }
});

document.querySelector('#logoutButton').addEventListener('click', async () => {
  await api('/api/admin/logout', { method: 'POST' });
  location.href = '/admin/login.html';
});

requireAdmin().then(loadDashboard).catch(() => {
  location.href = '/admin/login.html';
});
