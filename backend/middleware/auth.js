/**
 * ============================================================================
 * ملف حراسة المسارات والصلاحيات (Authentication & Authorization Middleware)
 * ----------------------------------------------------------------------------
 * يتحقق هذا الملف من الجلسة (Session) قبل السماح بالوصول للمسارات المحمية:
 * - requireAdmin: يمنع أي شخص غير الأدمن من الوصول لـ APIs لوحة التحكم
 * - requireAdminPage: يعيد توجيه أي شخص غير مسجل كأدمن لصفحة تسجيل الدخول
 * - requireUser: يتأكد أن العميل مسجّل دخول ويضع بياناته داخل req.currentUser
 * ============================================================================
 */

const db = require('../config/database');

/**
 * حراسة مسارات الـ API الخاصة بالأدمن (تُرجع 401 JSON إذا لم يكن مسجلاً)
 */
function requireAdmin(req, res, next) {
  if (req.session?.isAdmin) return next();
  return res.status(401).json({ error: 'Please sign in as an admin.' });
}

/**
 * حراسة صفحات الـ HTML الخاصة بلوحة الأدمن (/admin/*)
 * نسمح فقط بصفحة /admin/login.html بدون تسجيل دخول
 */
function requireAdminPage(req, res, next) {
  if (req.path === '/login.html' || req.session?.isAdmin) return next();
  return res.redirect('/admin/login.html');
}

/**
 * حراسة مسارات حساب العميل (/api/auth/profile, /api/account/*)
 * تتحقق من وجود userId في الجلسة وتجلب بيانات المستخدم من قاعدة البيانات
 */
function requireUser(req, res, next) {
  if (!req.session?.userId) {
    return res.status(401).json({ error: 'Please sign in to access your account.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  if (!user) {
    req.session.userId = null;
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
  req.currentUser = user;
  return next();
}

module.exports = {
  requireAdmin,
  requireAdminPage,
  requireUser,
};
