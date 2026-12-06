const STEPS = [
  { key: 'Pending', label: 'Order Placed', sub: 'Received by shop' },
  { key: 'Confirmed', label: 'Confirmed', sub: 'Packed with care' },
  { key: 'Shipped', label: 'On the Way', sub: 'Out with courier' },
  { key: 'Delivered', label: 'Delivered', sub: 'Enjoy your read!' },
];

function renderOrderTimeline(order) {
  const container = document.querySelector('#trackResult');
  container.hidden = false;

  const isCancelled = order.status === 'Cancelled';
  const activeIdx = STEPS.findIndex(s => s.key === order.status);

  const stepperHtml = isCancelled
    ? `<div style="padding:16px 18px;background:var(--danger-soft);color:var(--danger);border-radius:var(--radius-sm);margin:20px 0;font-weight:600">
         This order was cancelled. If you have questions, please contact our bookshop team.
       </div>`
    : `<div class="stepper">
        ${STEPS.map((step, idx) => {
          const cls = idx < activeIdx ? 'done' : (idx === activeIdx ? 'current' : '');
          return `
            <div class="step-node ${cls}">
              <div class="step-dot">${idx <= activeIdx ? '✓' : idx + 1}</div>
              <b>${step.label}</b>
              <small>${step.sub}</small>
            </div>
          `;
        }).join('')}
      </div>`;

  container.innerHTML = `
    <div class="receipt-card">
      <div class="receipt-head">
        <div>
          <div class="eyebrow"><span></span> Parcel Status</div>
          <h2 style="font:500 30px var(--serif);margin:6px 0 4px">Order ${safe(order.order_number)}</h2>
          <p style="margin:0;color:var(--muted)">Placed on ${formatDate(order.created_at)} · ${safe(order.payment_method)}</p>
        </div>
        <span class="status-badge status-${safe(order.status)}">${safe(order.status)}</span>
      </div>

      ${stepperHtml}

      <div class="form-row" style="font-size:13.5px;margin-top:8px">
        <div>
          <strong style="display:block;margin-bottom:4px">Recipient</strong>
          <div>${safe(order.customer_name)}</div>
          <div>${safe(order.address)}, ${safe(order.governorate)}</div>
          <div style="color:var(--muted)">${safe(order.phone)}</div>
        </div>
        <div>
          <strong style="display:block;margin-bottom:4px">Summary</strong>
          <div>Items: ${order.items.reduce((s, i) => s + i.quantity, 0)}</div>
          ${order.promo_code ? `<div>Promo: <strong>${safe(order.promo_code)}</strong></div>` : ''}
          <div>Total paid: <strong>${money(order.total)}</strong></div>
        </div>
      </div>

      <table class="receipt-items-table">
        <thead>
          <tr><th>Book</th><th>Qty</th><th>Unit</th><th>Subtotal</th></tr>
        </thead>
        <tbody>
          ${order.items.map(item => `
            <tr>
              <td><strong>${safe(item.title)}</strong>${item.author ? `<br><small style="color:var(--muted)">${safe(item.author)}</small>` : ''}</td>
              <td>${item.quantity}</td>
              <td>${money(item.price)}</td>
              <td>${money(item.price * item.quantity)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div class="no-print" style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px">
        <button class="button button-outline button-sm" type="button" onclick="window.print()">Print receipt</button>
        <a class="button button-dark button-sm" href="/books.html">Shop more books</a>
      </div>
    </div>
  `;
}

async function lookupOrder(orderNumber, email) {
  const msg = document.querySelector('#trackMessage');
  msg.textContent = '';
  try {
    const order = await api('/api/orders/track', {
      method: 'POST',
      body: JSON.stringify({ orderNumber, email }),
    });
    renderOrderTimeline(order);
  } catch (err) {
    document.querySelector('#trackResult').hidden = true;
    msg.textContent = err.message;
  }
}

document.querySelector('#trackForm').addEventListener('submit', event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  lookupOrder(data.orderNumber, data.email);
});

const qs = new URLSearchParams(location.search);
if (qs.get('order') && qs.get('email')) {
  const form = document.querySelector('#trackForm');
  form.elements.orderNumber.value = qs.get('order');
  form.elements.email.value = qs.get('email');
  lookupOrder(qs.get('order'), qs.get('email'));
}
