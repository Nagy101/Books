/**
 * ============================================================================
 * مسارات لوحة تحكم الأدمن (Admin Workspace Routes)
 * ----------------------------------------------------------------------------
 * تضم جميع المسارات الخاصة بالإدارة:
 * - تسجيل دخول وخروج الأدمن
 * - الإحصائيات والرسوم البيانية
 * - إضافة/تعديل/حذف الكتب وتعديل المخزون السريع
 * - عرض الطلبات وتحديث حالتها
 * - إدارة الكوبونات والمراجعات والمشتركين والرسائل
 * كل المسارات الإدارية (عدا login و session) محمية بالـ Middleware: requireAdmin
 * ============================================================================
 */

const express = require('express');
const adminController = require('../controllers/adminController');
const { requireAdmin } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/security');

const router = express.Router();

// حماية تسجيل دخول الأدمن بحد أقصى 12 محاولة في الدقيقة
const adminLoginLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 12,
  message: 'Too many admin login attempts. Wait a minute.',
});

// --- مصادقة الأدمن ---
router.post('/admin/login', adminLoginLimiter, adminController.adminLogin);
router.post('/admin/logout', requireAdmin, adminController.adminLogout);
router.get('/admin/session', adminController.adminSession);

// --- لوحة الإحصائيات ---
router.get('/admin/analytics', requireAdmin, adminController.getAnalytics);

// --- إدارة الكتب والمخزون (CRUD) ---
router.post('/books', requireAdmin, adminController.createBook);
router.put('/books/:id', requireAdmin, adminController.updateBook);
router.patch('/books/:id/stock', requireAdmin, adminController.adjustBookStock);
router.delete('/books/:id', requireAdmin, adminController.deleteBook);

// --- إدارة الطلبات ---
router.get('/admin/orders', requireAdmin, adminController.listAdminOrders);
router.patch('/admin/orders/:id', requireAdmin, adminController.updateOrderStatus);

// --- إدارة الكوبونات ---
router.get('/admin/coupons', requireAdmin, adminController.listCoupons);
router.post('/admin/coupons', requireAdmin, adminController.createCoupon);
router.patch('/admin/coupons/:id', requireAdmin, adminController.toggleCoupon);
router.delete('/admin/coupons/:id', requireAdmin, adminController.deleteCoupon);

// --- المراجعات والمشتركين ورسائل التواصل ---
router.get('/admin/reviews', requireAdmin, adminController.listReviews);
router.delete('/admin/reviews/:id', requireAdmin, adminController.deleteReview);
router.get('/admin/subscribers', requireAdmin, adminController.listSubscribers);
router.get('/admin/messages', requireAdmin, adminController.listMessages);
router.patch('/admin/messages/:id', requireAdmin, adminController.updateMessageStatus);

module.exports = router;
