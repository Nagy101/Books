/**
 * ============================================================================
 * مسارات حساب العميل والمفضلة (Customer Auth & Account Routes)
 * ----------------------------------------------------------------------------
 * مسؤولة عن التسجيل، تسجيل الدخول، إدارة الملف الشخصي، سجل الطلبات،
 * وقائمة المفضلة (Wishlist). المسارات الخاصة بالحساب محمية بـ requireUser.
 * ============================================================================
 */

const express = require('express');
const authController = require('../controllers/authController');
const { requireUser } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/security');

const router = express.Router();

// حماية مسارات الدخول والتسجيل بـ 15 محاولة في الدقيقة كحد أقصى
const authLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 15,
  message: 'Too many sign-in attempts. Please wait a minute.',
});

// مسارات المصادقة العامة
router.get('/auth/me', authController.getCurrentUser);
router.post('/auth/register', authLimiter, authController.register);
router.post('/auth/login', authLimiter, authController.login);
router.post('/auth/logout', authController.logout);

// مسارات تعديل الحساب (تتطلب تسجيل دخول)
router.put('/auth/profile', requireUser, authController.updateProfile);
router.put('/auth/password', requireUser, authController.updatePassword);

// مسارات الطلبات والمفضلة الخاصة بالعميل المسجل
router.get('/account/orders', requireUser, authController.getUserOrders);
router.get('/account/wishlist', requireUser, authController.getWishlist);
router.post('/account/wishlist/sync', requireUser, authController.syncWishlist);
router.post('/account/wishlist/:bookId', requireUser, authController.addToWishlist);
router.delete('/account/wishlist/:bookId', requireUser, authController.removeFromWishlist);

module.exports = router;
