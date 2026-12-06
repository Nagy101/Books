const cartItemsEl = document.querySelector('#checkoutItems');
const emptyBagEl = document.querySelector('#emptyBag');
const promoBoxEl = document.querySelector('#promoBox');
const shipProgressEl = document.querySelector('#checkoutShippingProgress');

let currentSubtotal = 0;
let appliedPromo = null; // { code, description, discount, shipping, total }

function renderTotals() {
  const freeShipping = currentSubtotal >= FREE_SHIPPING_THRESHOLD || currentSubtotal === 0;
  let shipping = freeShipping ? 0 : FLAT_SHIPPING_FEE;
  let discount = 0;

  if (appliedPromo) {
    discount = appliedPromo.discount;
    shipping = appliedPromo.shipping;
  }

  const grandTotal = Math.max(0, currentSubtotal - discount + shipping);

  document.querySelector('#summarySubtotal').textContent = money(currentSubtotal);
  const discRow = document.querySelector('#summaryDiscountRow');
  if (discount > 0) {
    discRow.hidden = false;
    document.querySelector('#summaryDiscount').textContent = `-${money(discount)}`;
  } else {
    discRow.hidden = true;
  }
  document.querySelector('#summaryShipping').textContent = shipping === 0 ? 'Free' : money(shipping);
  document.querySelector('#orderTotal').textContent = money(grandTotal);

  if (currentSubtotal > 0) {
    const remaining = Math.max(0, FREE_SHIPPING_THRESHOLD - currentSubtotal);
    const pct = Math.min(100, Math.round((currentSubtotal / FREE_SHIPPING_THRESHOLD) * 100));
    shipProgressEl.hidden = false;
    shipProgressEl.className = `shipping-progress${remaining === 0 ? ' unlocked' : ''}`;
    shipProgressEl.innerHTML = remaining === 0
      ? `<p><strong>Free delivery unlocked!</strong> Your order qualifies for complimentary nationwide delivery.</p><div class="progress-track"><div class="progress-fill" style="width:100%"></div></div>`
      : `<p>Add <strong>${money(remaining)}</strong> more to unlock <strong>free delivery across Egypt</strong>.</p><div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>`;
  } else {
    shipProgressEl.hidden = true;
  }
}

async function revalidateAppliedPromo() {
  if (!appliedPromo) {
    renderTotals();
    return;
  }
  if (currentSubtotal <= 0) {
    appliedPromo = null;
    renderPromoChip();
    renderTotals();
    return;
  }
  try {
    const res = await api('/api/coupons/validate', {
      method: 'POST',
      body: JSON.stringify({ code: appliedPromo.code, subtotal: currentSubtotal }),
    });
    appliedPromo = res;
  } catch (err) {
    appliedPromo = null;
    document.querySelector('#promoMessage').textContent = err.message;
  }
  renderPromoChip();
  renderTotals();
}

function renderPromoChip() {
  const area = document.querySelector('#appliedPromoArea');
  if (!appliedPromo) {
    area.innerHTML = '';
    return;
  }
  area.innerHTML = `
    <span class="promo-chip">
      ✓ ${safe(appliedPromo.code)} applied (${safe(appliedPromo.description || 'Discount active')})
      <button type="button" id="removePromoBtn" aria-label="Remove promo">×</button>
    </span>
  `;
  document.querySelector('#removePromoBtn').addEventListener('click', () => {
    appliedPromo = null;
    document.querySelector('#promoInput').value = '';
    document.querySelector('#promoMessage').textContent = '';
    renderPromoChip();
    renderTotals();
  });
}

async function displayCart() {
  const cart = readCart();
  emptyBagEl.hidden = cart.length > 0;
  promoBoxEl.hidden = cart.length === 0;

  if (!cart.length) {
    cartItemsEl.innerHTML = '';
    currentSubtotal = 0;
    appliedPromo = null;
    renderPromoChip();
    renderTotals();
    return;
  }

  cartItemsEl.innerHTML = cart.map(item => `
    <article class="checkout-row" data-row="${item.id}">
      <div class="checkout-cover"></div>
      <div class="checkout-book">
        <h3 data-title>Loading book…</h3>
        <p data-author></p>
        <div class="checkout-stock-note" data-stock></div>
        <button class="remove-line" type="button" data-remove="${item.id}">Remove</button>
      </div>
      <div class="qty-control">
        <button type="button" data-qty="${item.id}" data-step="-1" aria-label="Remove one">−</button>
        <span>${item.quantity}</span>
        <button type="button" data-qty="${item.id}" data-step="1" aria-label="Add one">+</button>
      </div>
      <b class="line-total">—</b>
    </article>
  `).join('');

  let subtotal = 0;
  for (const item of cart) {
    const row = cartItemsEl.querySelector(`[data-row="${item.id}"]`);
    if (!row) continue;
    try {
      const book = await fetchBookCached(item.id);
      row.querySelector('[data-title]').innerHTML = `<a href="/book.html?id=${book.id}" style="color:inherit;text-decoration:none">${safe(book.title)}</a>`;
      row.querySelector('[data-author]').textContent = `${book.author} · ${money(book.price)} each`;
      row.querySelector('[data-stock]').textContent = book.stock >= item.quantity
        ? `${book.stock} in stock`
        : `Only ${book.stock} left in stock — please reduce quantity`;
      row.querySelector('.checkout-cover').innerHTML = coverMarkup(book);
      const lineTotal = book.price * item.quantity;
      subtotal += lineTotal;
      row.querySelector('.line-total').textContent = money(lineTotal);
    } catch {
      row.querySelector('[data-title]').textContent = 'This book is no longer available';
      row.querySelector('.line-total').textContent = 'Unavailable';
    }
  }

  currentSubtotal = subtotal;
  await revalidateAppliedPromo();
}

cartItemsEl.addEventListener('click', async event => {
  const remove = event.target.closest('[data-remove]');
  const qty = event.target.closest('[data-qty]');
  if (!remove && !qty) return;

  let cart = readCart();
  if (remove) {
    cart = cart.filter(item => item.id !== Number(remove.dataset.remove));
    writeCart(cart);
    displayCart();
    return;
  }

  if (qty) {
    const id = Number(qty.dataset.qty);
    const step = Number(qty.dataset.step);
    const item = cart.find(line => line.id === id);
    if (!item) return;
    if (step > 0) {
      const book = await fetchBookCached(id).catch(() => null);
      if (book && item.quantity + step > book.stock) {
        toast(`Only ${book.stock} copies available in stock.`, 'error');
        return;
      }
    }
    item.quantity += step;
    if (item.quantity < 1) cart = cart.filter(line => line !== item);
    writeCart(cart);
    displayCart();
  }
});

// Promo code button
document.querySelector('#applyPromoBtn').addEventListener('click', async () => {
  const input = document.querySelector('#promoInput');
  const msg = document.querySelector('#promoMessage');
  msg.className = 'form-message';
  msg.textContent = '';

  const code = input.value.trim();
  if (!code) {
    msg.textContent = 'Please enter a promo code.';
    return;
  }
  try {
    const res = await api('/api/coupons/validate', {
      method: 'POST',
      body: JSON.stringify({ code, subtotal: currentSubtotal }),
    });
    appliedPromo = res;
    renderPromoChip();
    renderTotals();
    toast(`Promo code ${res.code} applied!`);
  } catch (err) {
    msg.textContent = err.message;
  }
});

// Payment method switcher
const paymentPanels = {
  'Cash on Delivery': 'Pay in cash when our courier delivers your books to your door.',
  'Credit / Debit Card': `
    <div class="form-stack" style="gap:10px">
      <div style="font-weight:600;color:var(--ink)">Simulated Card Payment (University Demo)</div>
      <input placeholder="Card number · 4532 •••• •••• 8841" maxlength="19" autocomplete="off">
      <div class="form-row">
        <input placeholder="MM / YY" maxlength="7" autocomplete="off">
        <input placeholder="CVC" maxlength="4" autocomplete="off">
      </div>
      <small>No real card is charged — card details are never sent or stored.</small>
    </div>
  `,
  'InstaPay / Wallet': 'After placing your order, our team will send a verified InstaPay / Vodafone Cash reference to confirm your order.',
};

document.querySelector('#paymentTabs').addEventListener('click', event => {
  const tab = event.target.closest('[data-pay]');
  if (!tab) return;
  const method = tab.dataset.pay;
  document.querySelector('#orderForm input[name="paymentMethod"]').value = method;
  document.querySelectorAll('.payment-tab').forEach(b => b.classList.toggle('active', b === tab));
  document.querySelector('#paymentPanel').innerHTML = paymentPanels[method];
});

// Auto-fill delivery details if reader is signed in
window.addEventListener('auth:ready', event => {
  const user = event.detail;
  const form = document.querySelector('#orderForm');
  if (!user || !form) return;
  if (!form.elements.name.value) form.elements.name.value = user.name || '';
  if (!form.elements.email.value) form.elements.email.value = user.email || '';
  if (!form.elements.phone.value) form.elements.phone.value = user.phone || '';
  if (user.governorate) form.elements.governorate.value = user.governorate;
  if (!form.elements.address.value) form.elements.address.value = user.address || '';
});

function renderReceipt(order) {
  document.querySelector('#checkoutShell').hidden = true;
  const receipt = document.querySelector('#receiptView');
  receipt.hidden = false;
  receipt.innerHTML = `
    <div class="receipt-card" style="max-width:780px;margin:0 auto">
      <div class="receipt-head">
        <div>
          <div class="receipt-check">✓</div>
          <div class="eyebrow"><span></span> Order Confirmed</div>
          <h2 style="font:500 32px var(--serif);margin:8px 0 4px">Thank you, ${safe(order.customer_name)}.</h2>
          <p style="margin:0;color:var(--muted)">We’ve received your order and started preparing your books.</p>
        </div>
        <div style="text-align:right">
          <strong style="font-size:20px;color:var(--green)">${safe(order.order_number)}</strong>
          <div style="font-size:12.5px;color:var(--muted);margin-top:4px">${formatDate(order.created_at)}</div>
          <div style="margin-top:8px"><span class="status-badge status-${safe(order.status)}">${safe(order.status)}</span></div>
        </div>
      </div>

      <div class="form-row" style="margin-top:20px;font-size:13.5px">
        <div>
          <strong style="display:block;margin-bottom:4px">Delivery Destination</strong>
          <div>${safe(order.customer_name)}</div>
          <div>${safe(order.address)}, ${safe(order.governorate)}</div>
          <div style="color:var(--muted)">${safe(order.phone)} · ${safe(order.email)}</div>
        </div>
        <div>
          <strong style="display:block;margin-bottom:4px">Payment &amp; Notes</strong>
          <div>Method: ${safe(order.payment_method)}</div>
          ${order.promo_code ? `<div>Promo applied: <strong>${safe(order.promo_code)}</strong></div>` : ''}
          ${order.notes ? `<div style="color:var(--muted);margin-top:4px">Note: ${safe(order.notes)}</div>` : ''}
        </div>
      </div>

      <table class="receipt-items-table">
        <thead>
          <tr><th>Book</th><th>Qty</th><th>Price</th><th>Total</th></tr>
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

      <div class="order-breakdown" style="max-width:340px;margin-left:auto">
        <div class="order-breakdown-row"><span>Subtotal</span><span>${money(order.subtotal)}</span></div>
        ${order.discount_amount > 0 ? `<div class="order-breakdown-row discount"><span>Discount (${safe(order.promo_code)})</span><span>-${money(order.discount_amount)}</span></div>` : ''}
        <div class="order-breakdown-row"><span>Delivery</span><span>${order.shipping_fee === 0 ? 'Free' : money(order.shipping_fee)}</span></div>
        <div class="order-breakdown-row grand-total"><span>Total</span><span>${money(order.total)}</span></div>
      </div>

      <div class="no-print" style="display:flex;gap:12px;flex-wrap:wrap;margin-top:28px;padding-top:20px;border-top:1px solid var(--line)">
        <button class="button button-outline" type="button" onclick="window.print()">Print receipt</button>
        <a class="button button-dark" href="/track.html?order=${encodeURIComponent(order.order_number)}&email=${encodeURIComponent(order.email)}">Track this order →</a>
        <a class="button button-outline" href="/books.html">Continue shopping</a>
      </div>
    </div>
  `;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.querySelector('#orderForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector('#orderMessage');
  const button = form.querySelector('[type="submit"]');
  const cart = readCart();

  if (!cart.length) {
    message.textContent = 'Add at least one book before placing your order.';
    return;
  }

  const formData = Object.fromEntries(new FormData(form));
  button.disabled = true;
  button.textContent = 'Placing your order…';
  message.textContent = '';

  try {
    const order = await api('/api/orders', {
      method: 'POST',
      body: JSON.stringify({
        customer: {
          name: formData.name,
          email: formData.email,
          phone: formData.phone,
          governorate: formData.governorate,
          address: formData.address,
          notes: formData.notes,
        },
        paymentMethod: formData.paymentMethod,
        promoCode: appliedPromo ? appliedPromo.code : '',
        items: cart,
      }),
    });
    localStorage.removeItem('paperco-cart');
    updateCartCount();
    toast(`Order ${order.order_number} confirmed!`);
    renderReceipt(order);
  } catch (error) {
    message.textContent = error.message;
    button.disabled = false;
    button.innerHTML = 'Place your order <span>→</span>';
  }
});

displayCart();
