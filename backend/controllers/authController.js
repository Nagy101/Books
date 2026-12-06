/**
 * ============================================================================
 * متحكم حسابات العملاء والمفضلة (Customer Auth, Profile & Wishlist Controller)
 * ----------------------------------------------------------------------------
 * يدير كل ما يخص حساب القارئ:
 * - getCurrentUser  -> التحقق من الجلسة وإرجاع بيانات المستخدم وقائمة المفضلة
 * - register        -> إنشاء حساب جديد مع تشفير كلمة المرور (scrypt)
 * - login / logout  -> تسجيل الدخول والخروج وإدارة الـ Session
 * - updateProfile   -> تحديث الاسم ورقم الهاتف والمحافظة والعنوان
 * - updatePassword  -> تغيير كلمة المرور بعد التحقق من الكلمة الحالية
 * - getUserOrders   -> جلب سجل طلبات المستخدم
 * - Wishlist APIs   -> عرض/إضافة/حذف/مزامنة الكتب المحفوظة في المفضلة
 * ============================================================================
 */

const db = require('../config/database');
const { hashPassword, verifyPassword } = require('../middleware/security');

/**
 * إزالة الحقول الحساسة (مثل password_hash) قبل إرسال بيانات المستخدم للفرونت-إند
 */
function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    governorate: user.governorate,
    address: user.address,
    created_at: user.created_at,
  };
}

/**
 * GET /api/auth/me
 * يفحص هل المستخدم مسجل دخول أم زائر ويرجع بياناته ومُعرّفات كتب المفضلة
 */
function getCurrentUser(req, res) {
  if (!req.session?.userId) {
    return res.json({ authenticated: false, user: null, wishlistIds: [] });
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  if (!user) {
    return res.json({ authenticated: false, user: null, wishlistIds: [] });
  }
  const wishlistIds = db.prepare('SELECT book_id FROM wishlist WHERE user_id = ?').all(user.id).map(r => r.book_id);
  return res.json({ authenticated: true, user: sanitizeUser(user), wishlistIds });
}

/**
 * POST /api/auth/register
 * إنشاء حساب عميل جديد وتسجيل دخوله تلقائياً
 */
function register(req, res) {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const phone = String(req.body?.phone || '').trim();
  const password = String(req.body?.password || '');

  if (name.length < 2 || name.length > 100) return res.status(400).json({ error: 'Enter your full name (2–100 characters).' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 180) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (password.length < 6 || password.length > 128) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) return res.status(409).json({ error: 'An account with this email already exists. Try signing in.' });

  const inserted = db.prepare(`
    INSERT INTO users (name, email, phone, password_hash, role)
    VALUES (?, ?, ?, ?, 'customer')
  `).run(name, email, phone, hashPassword(password));

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(inserted.lastInsertRowid);
  req.session.userId = user.id;
  return res.status(201).json({ ok: true, user: sanitizeUser(user), wishlistIds: [] });
}

/**
 * POST /api/auth/login
 * التحقق من البريد الإلكتروني وكلمة المرور المشفرة وفتح جلسة للعميل
 */
function login(req, res) {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }

  req.session.userId = user.id;
  const wishlistIds = db.prepare('SELECT book_id FROM wishlist WHERE user_id = ?').all(user.id).map(r => r.book_id);
  return res.json({ ok: true, user: sanitizeUser(user), wishlistIds });
}

/**
 * POST /api/auth/logout
 * إنهاء جلسة العميل فقط (دون التأثير على جلسة الأدمن إن كانت مفتوحة)
 */
function logout(req, res) {
  if (req.session) req.session.userId = null;
  res.json({ ok: true });
}

/**
 * PUT /api/auth/profile
 * تحديث بيانات التوصيل الأساسية للمستخدم المسجل
 */
function updateProfile(req, res) {
  const name = String(req.body?.name || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const governorate = String(req.body?.governorate || 'Cairo').trim();
  const address = String(req.body?.address || '').trim();

  if (name.length < 2 || name.length > 100) return res.status(400).json({ error: 'Enter a valid name.' });
  if (phone.length > 40) return res.status(400).json({ error: 'Phone number is too long.' });
  if (address.length > 400) return res.status(400).json({ error: 'Address is too long.' });

  db.prepare('UPDATE users SET name = ?, phone = ?, governorate = ?, address = ? WHERE id = ?')
    .run(name, phone, governorate, address, req.currentUser.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.currentUser.id);
  return res.json({ ok: true, user: sanitizeUser(updated) });
}

/**
 * PUT /api/auth/password
 * تغيير كلمة المرور بعد مطابقة كلمة المرور الحالية
 */
function updatePassword(req, res) {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');

  if (!verifyPassword(currentPassword, req.currentUser.password_hash)) {
    return res.status(400).json({ error: 'Your current password is incorrect.' });
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.currentUser.id);
  return res.json({ ok: true, message: 'Password updated successfully.' });
}

/**
 * GET /api/account/orders
 * جلب جميع طلبات العميل (المرتبطة بـ user_id أو بنفس إيميله)
 */
function getUserOrders(req, res) {
  const orders = db.prepare(`
    SELECT * FROM orders
    WHERE user_id = ? OR LOWER(email) = LOWER(?)
    ORDER BY id DESC
  `).all(req.currentUser.id, req.currentUser.email);

  const getItems = db.prepare('SELECT book_id, title, author, price, quantity FROM order_items WHERE order_id = ?');
  res.json(orders.map(order => ({ ...order, items: getItems.all(order.id) })));
}

/**
 * GET /api/account/wishlist
 * جلب تفاصيل الكتب المحفوظة في قائمة المفضلة للمستخدم
 */
function getWishlist(req, res) {
  const books = db.prepare(`
    SELECT
      b.*,
      COALESCE(ROUND(AVG(r.rating), 1), 0) AS avg_rating,
      COUNT(r.id) AS review_count
    FROM wishlist w
    JOIN books b ON b.id = w.book_id
    LEFT JOIN reviews r ON r.book_id = b.id
    WHERE w.user_id = ?
    GROUP BY b.id
    ORDER BY w.created_at DESC
  `).all(req.currentUser.id);

  res.json(books);
}

/**
 * POST /api/account/wishlist/sync
 * دمج المفضلة المؤقتة من localStorage للزائر داخل حسابه فور تسجيل الدخول
 */
function syncWishlist(req, res) {
  const ids = Array.isArray(req.body?.bookIds)
    ? req.body.bookIds.map(Number).filter(n => Number.isInteger(n) && n > 0)
    : [];

  const exists = db.prepare('SELECT id FROM books WHERE id = ?');
  const add = db.prepare('INSERT OR IGNORE INTO wishlist (user_id, book_id) VALUES (?, ?)');

  db.transaction(() => {
    ids.forEach(id => {
      if (exists.get(id)) add.run(req.currentUser.id, id);
    });
  })();

  const allIds = db.prepare('SELECT book_id FROM wishlist WHERE user_id = ?').all(req.currentUser.id).map(r => r.book_id);
  res.json({ wishlistIds: allIds });
}

/**
 * POST /api/account/wishlist/:bookId
 * إضافة كتاب إلى قائمة المفضلة
 */
function addToWishlist(req, res) {
  const bookId = Number(req.params.bookId);
  const book = db.prepare('SELECT id FROM books WHERE id = ?').get(bookId);
  if (!book) return res.status(404).json({ error: 'Book not found.' });

  db.prepare('INSERT OR IGNORE INTO wishlist (user_id, book_id) VALUES (?, ?)').run(req.currentUser.id, bookId);
  const wishlistIds = db.prepare('SELECT book_id FROM wishlist WHERE user_id = ?').all(req.currentUser.id).map(r => r.book_id);
  return res.json({ ok: true, wishlistIds });
}

/**
 * DELETE /api/account/wishlist/:bookId
 * إزالة كتاب من قائمة المفضلة
 */
function removeFromWishlist(req, res) {
  const bookId = Number(req.params.bookId);
  db.prepare('DELETE FROM wishlist WHERE user_id = ? AND book_id = ?').run(req.currentUser.id, bookId);
  const wishlistIds = db.prepare('SELECT book_id FROM wishlist WHERE user_id = ?').all(req.currentUser.id).map(r => r.book_id);
  return res.json({ ok: true, wishlistIds });
}

module.exports = {
  getCurrentUser,
  register,
  login,
  logout,
  updateProfile,
  updatePassword,
  getUserOrders,
  getWishlist,
  syncWishlist,
  addToWishlist,
  removeFromWishlist,
};
