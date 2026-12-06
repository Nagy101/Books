/**
 * ============================================================================
 * متحكم الطلبات والكوبونات وتتبع الشحنات (Orders & Checkout Controller)
 * ----------------------------------------------------------------------------
 * يحتوي على:
 * 1) validateCoupon -> فحص كود الخصم قبل إتمام الطلب وحساب المعاينة
 * 2) createOrder    -> إنشاء طلب جديد داخل SQLite Transaction لضمان:
 *                      - التحقق من توفر المخزون
 *                      - إعادة حساب الأسعار والشحن والخصم على السيرفر
 *                      - خصم الكمية من المخزون ذرياً (Atomically)
 *                      - تحديث عداد استخدام الكوبون
 * 3) trackOrder     -> الاستعلام عن حالة الطلب برقم الطلب والإيميل
 * ============================================================================
 */

const db = require('../config/database');
const { PAYMENT_METHODS } = require('../config/constants');
const { evaluateCoupon } = require('../services/couponService');

const getOrderItemsStmt = db.prepare('SELECT book_id, title, author, price, quantity FROM order_items WHERE order_id = ?');

/**
 * POST /api/coupons/validate
 * يتحقق من صلاحية كود الخصم ويرجع قيمة الخصم وتكلفة الشحن والإجمالي الجديد
 */
function validateCoupon(req, res) {
  const code = String(req.body?.code || '').trim();
  const subtotal = Number(req.body?.subtotal || 0);

  if (!code) return res.status(400).json({ error: 'Enter a promo code.' });
  if (!Number.isFinite(subtotal) || subtotal <= 0) {
    return res.status(400).json({ error: 'Add items to your bag before applying a promo code.' });
  }

  try {
    const result = evaluateCoupon(code, subtotal);
    return res.json({
      valid: true,
      code: result.coupon.code,
      description: result.coupon.description,
      type: result.coupon.type,
      value: result.coupon.value,
      discount: result.discount,
      shipping: result.shipping,
      total: result.total,
    });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
}

/**
 * POST /api/orders
 * ينشئ طلباً جديداً مع تحقق كامل من بيانات العميل والكميات والمخزون والأسعار
 */
function createOrder(req, res) {
  const { customer, items, paymentMethod, promoCode } = req.body || {};
  const name = String(customer?.name || '').trim();
  const email = String(customer?.email || '').trim().toLowerCase();
  const phone = String(customer?.phone || '').trim();
  const governorate = String(customer?.governorate || 'Cairo').trim();
  const address = String(customer?.address || '').trim();
  const notes = String(customer?.notes || '').trim().slice(0, 400);
  const method = PAYMENT_METHODS.includes(paymentMethod) ? paymentMethod : 'Cash on Delivery';

  // 1) التحقق من صحة مدخلات العميل
  if (name.length < 2 || name.length > 120) return res.status(400).json({ error: 'Enter your full name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 180) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (phone.length < 6 || phone.length > 40) return res.status(400).json({ error: 'Enter a valid phone number.' });
  if (address.length < 8 || address.length > 400) return res.status(400).json({ error: 'Enter your complete delivery address.' });
  if (!Array.isArray(items) || items.length < 1 || items.length > 30) {
    return res.status(400).json({ error: 'Your bag is empty or contains too many items.' });
  }

  // 2) دمج أي عناصر مكررة لنفس الكتاب حتى نتحقق من إجمالي الكمية المطلوبة بدقة
  const mergedMap = new Map();
  for (const item of items) {
    const id = Number(item?.id);
    const quantity = Number(item?.quantity);
    if (!Number.isInteger(id) || id < 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > 30) {
      return res.status(400).json({ error: 'One of the item quantities is invalid.' });
    }
    const nextQty = (mergedMap.get(id) || 0) + quantity;
    if (nextQty > 30) return res.status(400).json({ error: 'Maximum 30 copies per title in a single order.' });
    mergedMap.set(id, nextQty);
  }

  // 3) تنفيذ عملية إنشاء الطلب داخل Transaction (إما تنجح بالكامل أو تُلغى بالكامل)
  try {
    const getBook = db.prepare('SELECT * FROM books WHERE id = ?');

    const runOrderTransaction = db.transaction(() => {
      let subtotal = 0;
      const lines = [];

      for (const [id, quantity] of mergedMap.entries()) {
        const book = getBook.get(id);
        if (!book) throw new Error('One of the books in your bag is no longer available.');
        if (book.stock < quantity) {
          throw new Error(`Only ${book.stock} ${book.stock === 1 ? 'copy' : 'copies'} of “${book.title}” left in stock.`);
        }
        subtotal += book.price * quantity;
        lines.push({ book, quantity });
      }

      // حساب الخصم والشحن على السيرفر
      const { coupon, discount, shipping, total } = evaluateCoupon(promoCode, subtotal);
      const userId = req.session?.userId || null;

      // حفظ رأس الطلب (Order Header)
      const orderInsert = db.prepare(`
        INSERT INTO orders (
          user_id, customer_name, email, phone, governorate, address, notes,
          payment_method, promo_code, subtotal, shipping_fee, discount_amount, total, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
      `).run(
        userId, name, email, phone, governorate, address, notes,
        method, coupon ? coupon.code : '', subtotal, shipping, discount, total
      );

      // توليد رقم طلب مميز بصيغة PC-1001
      const orderId = Number(orderInsert.lastInsertRowid);
      const orderNumber = `PC-${1000 + orderId}`;
      db.prepare('UPDATE orders SET order_number = ? WHERE id = ?').run(orderNumber, orderId);

      // حفظ تفاصيل الكتب المشتراة وخصم المخزون
      const addLine = db.prepare('INSERT INTO order_items (order_id, book_id, title, author, price, quantity) VALUES (?, ?, ?, ?, ?, ?)');
      const reduceStock = db.prepare('UPDATE books SET stock = stock - ? WHERE id = ?');
      lines.forEach(({ book, quantity }) => {
        addLine.run(orderId, book.id, book.title, book.author, book.price, quantity);
        reduceStock.run(quantity, book.id);
      });

      // زيادة عداد استخدام الكوبون إن وُجد
      if (coupon) {
        db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?').run(coupon.id);
      }

      // حفظ عنوان العميل المسجل تلقائياً إذا كانت خاناته فارغة في ملفه الشخصي
      if (userId) {
        db.prepare(`
          UPDATE users
          SET phone = CASE WHEN phone = '' THEN ? ELSE phone END,
              governorate = CASE WHEN governorate = '' THEN ? ELSE governorate END,
              address = CASE WHEN address = '' THEN ? ELSE address END
          WHERE id = ?
        `).run(phone, governorate, address, userId);
      }

      const savedOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      return { ...savedOrder, items: getOrderItemsStmt.all(orderId) };
    });

    const receipt = runOrderTransaction();
    return res.status(201).json({ ...receipt, message: 'Your order has been placed.' });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
}

/**
 * POST /api/orders/track
 * يتيح لأي عميل تتبع طلبه باستخدام رقم الطلب (مثل PC-1002 أو 2) + البريد الإلكتروني
 */
function trackOrder(req, res) {
  const rawRef = String(req.body?.orderNumber || '').trim().replace(/^#/, '');
  const email = String(req.body?.email || '').trim().toLowerCase();

  if (!rawRef || !email) {
    return res.status(400).json({ error: 'Enter both your order number and email address.' });
  }

  let order = db.prepare('SELECT * FROM orders WHERE UPPER(order_number) = UPPER(?) AND LOWER(email) = ?').get(rawRef, email);
  if (!order && /^\d+$/.test(rawRef)) {
    order = db.prepare('SELECT * FROM orders WHERE id = ? AND LOWER(email) = ?').get(Number(rawRef), email);
  }
  if (!order) {
    return res.status(404).json({ error: 'We could not find an order matching that number and email.' });
  }

  return res.json({ ...order, items: getOrderItemsStmt.all(order.id) });
}

module.exports = {
  validateCoupon,
  createOrder,
  trackOrder,
};
