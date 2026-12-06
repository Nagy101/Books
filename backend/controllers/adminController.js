/**
 * ============================================================================
 * متحكم لوحة تحكم الأدمن (Admin Workspace Controller)
 * ----------------------------------------------------------------------------
 * يضم جميع عمليات إدارة المتجر المحمية بصلاحية الأدمن:
 * 1) تسجيل الدخول والخروج وفحص الجلسة (adminLogin / adminLogout / adminSession)
 * 2) الإحصائيات والرسوم البيانية (getAnalytics)
 * 3) إدارة الكتب والمخزون (createBook / updateBook / adjustBookStock / deleteBook)
 * 4) إدارة الطلبات واسترجاع المخزون عند الإلغاء (listAdminOrders / updateOrderStatus)
 * 5) إدارة الكوبونات (listCoupons / createCoupon / toggleCoupon / deleteCoupon)
 * 6) إدارة المراجعات والمشتركين ورسائل العملاء
 * ============================================================================
 */

const db = require('../config/database');
const { CATEGORIES, ORDER_STATUSES } = require('../config/constants');
const { safeEqual } = require('../middleware/security');

const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'change-this-password';

const getBookStmt = db.prepare('SELECT * FROM books WHERE id = ?');
const getOrderStmt = db.prepare('SELECT * FROM orders WHERE id = ?');
const getOrderItemsStmt = db.prepare('SELECT book_id, title, author, price, quantity FROM order_items WHERE order_id = ?');

/**
 * دالة مساعدة لتنظيف والتحقق من صحة بيانات الكتاب قبل الإضافة أو التعديل
 */
function cleanBookPayload(body) {
  const title = String(body.title || '').trim();
  const author = String(body.author || '').trim();
  const description = String(body.description || '').trim();
  const category = String(body.category || '').trim();
  const image = String(body.image || '').trim();
  const cover_color = /^#[0-9a-f]{6}$/i.test(String(body.cover_color || '')) ? String(body.cover_color) : '#38554c';
  const accent_color = /^#[0-9a-f]{6}$/i.test(String(body.accent_color || '')) ? String(body.accent_color) : '#d5b283';
  const price = Number(body.price);
  const originalRaw = body.original_price === '' || body.original_price === null || body.original_price === undefined
    ? null
    : Number(body.original_price);
  const stock = Number(body.stock);
  const pages = Number(body.pages || 280);
  const published_year = Number(body.published_year || new Date().getFullYear());
  const language = String(body.language || 'English').trim().slice(0, 40) || 'English';
  const isbn = String(body.isbn || '').trim().slice(0, 40);
  const publisher = String(body.publisher || 'Paper & Co. Editions').trim().slice(0, 120) || 'Paper & Co. Editions';
  const badge = String(body.badge || '').trim().slice(0, 30);
  const featured = body.featured ? 1 : 0;

  if (!title || title.length > 160) throw new Error('Title is required and must be under 160 characters.');
  if (!author || author.length > 120) throw new Error('Author is required and must be under 120 characters.');
  if (!CATEGORIES.includes(category)) throw new Error('Choose a valid category.');
  if (!Number.isInteger(price) || price < 1 || price > 1_000_000) throw new Error('Enter a valid whole-number price.');
  if (originalRaw !== null && (!Number.isInteger(originalRaw) || originalRaw <= price || originalRaw > 1_000_000)) {
    throw new Error('Original compare-at price must be higher than the sale price.');
  }
  if (!Number.isInteger(stock) || stock < 0 || stock > 100_000) throw new Error('Enter a valid stock quantity.');
  if (!Number.isInteger(pages) || pages < 1 || pages > 10_000) throw new Error('Enter a valid page count.');
  if (!Number.isInteger(published_year) || published_year < 1 || published_year > 2100) throw new Error('Enter a valid publication year.');
  if (image && !/^https?:\/\//i.test(image)) throw new Error('Cover image must be an http:// or https:// URL.');

  return {
    title, author, description, price, original_price: originalRaw,
    category, cover_color, accent_color, image, stock, pages,
    published_year, language, isbn, publisher, badge, featured,
  };
}

// ============================================================================
// أولاً: مصادقة الأدمن (Admin Authentication)
// ============================================================================

/** POST /api/admin/login — التحقق من بيانات الأدمن وتجديد Session ID لمنع Session Fixation */
function adminLogin(req, res) {
  const username = String(req.body?.username || '');
  const password = String(req.body?.password || '');

  if (!safeEqual(username, ADMIN_USER) || !safeEqual(password, ADMIN_PASSWORD)) {
    return res.status(401).json({ error: 'The username or password is incorrect.' });
  }

  return req.session.regenerate(error => {
    if (error) return res.status(500).json({ error: 'Could not start an admin session.' });
    req.session.isAdmin = true;
    return res.json({ ok: true });
  });
}

/** POST /api/admin/logout — تدمير جلسة الأدمن وحذف الكوكي */
function adminLogout(req, res) {
  req.session.destroy(() => res.clearCookie('paper.sid').json({ ok: true }));
}

/** GET /api/admin/session — التحقق السريع مما إذا كان الأدمن مسجل دخول حالياً */
function adminSession(req, res) {
  res.json({ authenticated: Boolean(req.session?.isAdmin) });
}

// ============================================================================
// ثانياً: التحليلات ومؤشرات الأداء (Dashboard Analytics)
// ============================================================================

/** GET /api/admin/analytics — يجمع الإيرادات والطلبات وتنبيهات المخزون وأكثر الكتب مبيعاً */
function getAnalytics(_req, res) {
  const revenueRow = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN total ELSE 0 END), 0) AS totalRevenue,
      COUNT(*) AS totalOrders,
      SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pendingOrders,
      SUM(CASE WHEN status = 'Delivered' THEN 1 ELSE 0 END) AS deliveredOrders
    FROM orders
  `).get();

  const catalogRow = db.prepare(`
    SELECT
      COUNT(*) AS totalBooks,
      COALESCE(SUM(stock), 0) AS totalCopies,
      SUM(CASE WHEN stock = 0 THEN 1 ELSE 0 END) AS outOfStock,
      SUM(CASE WHEN stock > 0 AND stock <= 5 THEN 1 ELSE 0 END) AS lowStockCount
    FROM books
  `).get();

  const customersCount = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'customer'").get().count;
  const subscribersCount = db.prepare('SELECT COUNT(*) AS count FROM subscribers').get().count;
  const unreadMessages = db.prepare("SELECT COUNT(*) AS count FROM contact_messages WHERE status = 'Unread'").get().count;
  const reviewsCount = db.prepare('SELECT COUNT(*) AS count FROM reviews').get().count;

  const revenueByCategory = db.prepare(`
    SELECT
      COALESCE(b.category, 'Other') AS category,
      COALESCE(SUM(oi.price * oi.quantity), 0) AS revenue,
      COALESCE(SUM(oi.quantity), 0) AS units
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id AND o.status != 'Cancelled'
    LEFT JOIN books b ON b.id = oi.book_id
    GROUP BY COALESCE(b.category, 'Other')
    ORDER BY revenue DESC
  `).all();

  const ordersByStatus = ORDER_STATUSES.map(status => ({
    status,
    count: db.prepare('SELECT COUNT(*) AS count FROM orders WHERE status = ?').get(status).count,
  }));

  const topBooks = db.prepare(`
    SELECT
      oi.title,
      oi.author,
      SUM(oi.quantity) AS units_sold,
      SUM(oi.price * oi.quantity) AS revenue
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id AND o.status != 'Cancelled'
    GROUP BY oi.title, oi.author
    ORDER BY units_sold DESC, revenue DESC
    LIMIT 5
  `).all();

  const lowStockBooks = db.prepare(`
    SELECT id, title, author, category, stock, price
    FROM books
    WHERE stock <= 5
    ORDER BY stock ASC, id DESC
    LIMIT 8
  `).all();

  const recentOrders = db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 6').all().map(o => ({
    ...o,
    items: getOrderItemsStmt.all(o.id),
  }));

  res.json({
    kpis: { ...revenueRow, ...catalogRow, customersCount, subscribersCount, unreadMessages, reviewsCount },
    revenueByCategory,
    ordersByStatus,
    topBooks,
    lowStockBooks,
    recentOrders,
  });
}

// ============================================================================
// ثالثاً: إدارة الكتب والمخزون (Books Inventory CRUD)
// ============================================================================

/** POST /api/books — إضافة كتاب جديد للكتالوج */
function createBook(req, res) {
  try {
    const book = cleanBookPayload(req.body);
    const result = db.prepare(`
      INSERT INTO books (
        title, author, description, price, original_price, category,
        cover_color, accent_color, image, stock, pages, published_year,
        language, isbn, publisher, badge, featured
      ) VALUES (
        @title, @author, @description, @price, @original_price, @category,
        @cover_color, @accent_color, @image, @stock, @pages, @published_year,
        @language, @isbn, @publisher, @badge, @featured
      )
    `).run(book);
    return res.status(201).json(getBookStmt.get(result.lastInsertRowid));
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
}

/** PUT /api/books/:id — تعديل بيانات كتاب موجود */
function updateBook(req, res) {
  try {
    const id = Number(req.params.id);
    if (!getBookStmt.get(id)) return res.status(404).json({ error: 'Book not found.' });
    const book = cleanBookPayload(req.body);
    db.prepare(`
      UPDATE books SET
        title=@title, author=@author, description=@description, price=@price,
        original_price=@original_price, category=@category, cover_color=@cover_color,
        accent_color=@accent_color, image=@image, stock=@stock, pages=@pages,
        published_year=@published_year, language=@language, isbn=@isbn,
        publisher=@publisher, badge=@badge, featured=@featured
      WHERE id=@id
    `).run({ ...book, id });
    return res.json(getBookStmt.get(id));
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
}

/** PATCH /api/books/:id/stock — تعديل سريع للمخزون (+10، +5، -1 أو قيمة مباشرة) */
function adjustBookStock(req, res) {
  const id = Number(req.params.id);
  const existing = getBookStmt.get(id);
  if (!existing) return res.status(404).json({ error: 'Book not found.' });

  const delta = req.body?.delta !== undefined ? Number(req.body.delta) : null;
  const absolute = req.body?.stock !== undefined ? Number(req.body.stock) : null;
  const nextStock = delta !== null ? Math.max(0, existing.stock + delta) : absolute;

  if (!Number.isInteger(nextStock) || nextStock < 0 || nextStock > 100_000) {
    return res.status(400).json({ error: 'Invalid stock value.' });
  }

  db.prepare('UPDATE books SET stock = ? WHERE id = ?').run(nextStock, id);
  return res.json(getBookStmt.get(id));
}

/** DELETE /api/books/:id — حذف كتاب من قاعدة البيانات */
function deleteBook(req, res) {
  const result = db.prepare('DELETE FROM books WHERE id = ?').run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: 'Book not found.' });
  return res.json({ ok: true });
}

// ============================================================================
// رابعاً: إدارة الطلبات (Orders Management)
// ============================================================================

/** GET /api/admin/orders — عرض كل الطلبات مع الفلترة بالحالة أو البحث */
function listAdminOrders(req, res) {
  const status = String(req.query.status || '').trim();
  const search = String(req.query.search || '').trim().toLowerCase();

  let orders = status && ORDER_STATUSES.includes(status)
    ? db.prepare('SELECT * FROM orders WHERE status = ? ORDER BY id DESC').all(status)
    : db.prepare('SELECT * FROM orders ORDER BY id DESC').all();

  if (search) {
    orders = orders.filter(o =>
      `${o.order_number} ${o.id} ${o.customer_name} ${o.email} ${o.phone} ${o.governorate}`
        .toLowerCase()
        .includes(search)
    );
  }

  res.json(orders.map(order => ({ ...order, items: getOrderItemsStmt.all(order.id) })));
}

/**
 * PATCH /api/admin/orders/:id
 * تحديث حالة الطلب مع استرجاع المخزون تلقائياً عند التحويل إلى Cancelled
 * وإعادة خصم المخزون في حال إعادة تفعيل طلب كان ملغياً
 */
function updateOrderStatus(req, res) {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '').trim();
  if (!ORDER_STATUSES.includes(status)) {
    return res.status(400).json({ error: 'Choose a valid order status.' });
  }

  const order = getOrderStmt.get(id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  try {
    const updateTx = db.transaction(() => {
      const items = getOrderItemsStmt.all(id);

      // إذا تم إلغاء الطلب نعيد الكتب للمخزون
      if (order.status !== 'Cancelled' && status === 'Cancelled') {
        const restoreStock = db.prepare('UPDATE books SET stock = stock + ? WHERE id = ?');
        items.forEach(item => {
          if (item.book_id) restoreStock.run(item.quantity, item.book_id);
        });
      }
      // إذا أُعيد تفعيل طلب ملغي نتحقق من المخزون ثم نخصم مرة أخرى
      else if (order.status === 'Cancelled' && status !== 'Cancelled') {
        const deductStock = db.prepare('UPDATE books SET stock = stock - ? WHERE id = ?');
        items.forEach(item => {
          if (item.book_id) {
            const book = getBookStmt.get(item.book_id);
            if (!book || book.stock < item.quantity) {
              throw new Error(`Not enough stock to reactivate order for “${item.title}”.`);
            }
            deductStock.run(item.quantity, item.book_id);
          }
        });
      }

      db.prepare('UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(status, id);
      const updated = getOrderStmt.get(id);
      return { ...updated, items: getOrderItemsStmt.all(id) };
    });

    return res.json(updateTx());
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
}

// ============================================================================
// خامساً: إدارة الكوبونات والمجتمع (Coupons, Reviews, Subscribers & Messages)
// ============================================================================

/** GET /api/admin/coupons */
function listCoupons(_req, res) {
  res.json(db.prepare('SELECT * FROM coupons ORDER BY id DESC').all());
}

/** POST /api/admin/coupons — إنشاء كود خصم جديد */
function createCoupon(req, res) {
  const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const description = String(req.body?.description || '').trim().slice(0, 160);
  const type = String(req.body?.type || 'percent');
  const value = Number(req.body?.value || 0);
  const min_order = Number(req.body?.min_order || 0);
  const max_uses = Number(req.body?.max_uses || 0);

  if (code.length < 3 || code.length > 24) return res.status(400).json({ error: 'Promo code must be 3–24 letters or numbers.' });
  if (!['percent', 'fixed', 'shipping'].includes(type)) return res.status(400).json({ error: 'Invalid discount type.' });
  if (type === 'percent' && (!Number.isInteger(value) || value < 1 || value > 90)) {
    return res.status(400).json({ error: 'Percentage discount must be between 1% and 90%.' });
  }
  if (type === 'fixed' && (!Number.isInteger(value) || value < 1 || value > 50_000)) {
    return res.status(400).json({ error: 'Fixed discount must be at least EGP 1.' });
  }
  if (!Number.isInteger(min_order) || min_order < 0) return res.status(400).json({ error: 'Minimum order must be 0 or higher.' });
  if (!Number.isInteger(max_uses) || max_uses < 0) return res.status(400).json({ error: 'Max uses must be 0 (unlimited) or higher.' });

  try {
    const inserted = db.prepare(`
      INSERT INTO coupons (code, description, type, value, min_order, max_uses, active)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(code, description, type, type === 'shipping' ? 0 : value, min_order, max_uses);
    return res.status(201).json(db.prepare('SELECT * FROM coupons WHERE id = ?').get(inserted.lastInsertRowid));
  } catch (error) {
    if (String(error.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'A promo code with that name already exists.' });
    }
    return res.status(400).json({ error: error.message });
  }
}

/** PATCH /api/admin/coupons/:id — تفعيل أو إيقاف كوبون مؤقتاً */
function toggleCoupon(req, res) {
  const id = Number(req.params.id);
  const active = req.body?.active ? 1 : 0;
  const result = db.prepare('UPDATE coupons SET active = ? WHERE id = ?').run(active, id);
  if (!result.changes) return res.status(404).json({ error: 'Promo code not found.' });
  return res.json(db.prepare('SELECT * FROM coupons WHERE id = ?').get(id));
}

/** DELETE /api/admin/coupons/:id */
function deleteCoupon(req, res) {
  const result = db.prepare('DELETE FROM coupons WHERE id = ?').run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: 'Promo code not found.' });
  return res.json({ ok: true });
}

/** GET /api/admin/reviews — عرض كل التقييمات مع اسم الكتاب */
function listReviews(_req, res) {
  const rows = db.prepare(`
    SELECT r.*, b.title AS book_title
    FROM reviews r
    JOIN books b ON b.id = r.book_id
    ORDER BY r.id DESC
  `).all();
  res.json(rows);
}

/** DELETE /api/admin/reviews/:id — حذف تقييم غير لائق */
function deleteReview(req, res) {
  const result = db.prepare('DELETE FROM reviews WHERE id = ?').run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: 'Review not found.' });
  return res.json({ ok: true });
}

/** GET /api/admin/subscribers — عرض مشتركي النشرة البريدية */
function listSubscribers(_req, res) {
  res.json(db.prepare('SELECT * FROM subscribers ORDER BY id DESC').all());
}

/** GET /api/admin/messages — عرض رسائل التواصل الواردة من العملاء */
function listMessages(_req, res) {
  res.json(db.prepare('SELECT * FROM contact_messages ORDER BY id DESC').all());
}

/** PATCH /api/admin/messages/:id — تعليم الرسالة كمقروءة/محلولة (Resolved) */
function updateMessageStatus(req, res) {
  const id = Number(req.params.id);
  const status = req.body?.status === 'Resolved' ? 'Resolved' : 'Unread';
  const result = db.prepare('UPDATE contact_messages SET status = ? WHERE id = ?').run(status, id);
  if (!result.changes) return res.status(404).json({ error: 'Message not found.' });
  return res.json(db.prepare('SELECT * FROM contact_messages WHERE id = ?').get(id));
}

module.exports = {
  adminLogin,
  adminLogout,
  adminSession,
  getAnalytics,
  createBook,
  updateBook,
  adjustBookStock,
  deleteBook,
  listAdminOrders,
  updateOrderStatus,
  listCoupons,
  createCoupon,
  toggleCoupon,
  deleteCoupon,
  listReviews,
  deleteReview,
  listSubscribers,
  listMessages,
  updateMessageStatus,
};
