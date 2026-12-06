/**
 * ============================================================================
 * مسارات الطلبات والكوبونات والتتبع (Orders & Coupons Routes)
 * ----------------------------------------------------------------------------
 * مسؤولة عن:
 * - فحص أكواد الخصم قبل الدفع
 * - إنشاء طلب جديد (Checkout)
 * - تتبع حالة الطلب برقم الطلب والبريد الإلكتروني
 * ============================================================================
 */

const express = require('express');
const ordersController = require('../controllers/ordersController');

const router = express.Router();

// التحقق من صلاحية كود الخصم وحساب الخصم والشحن
router.post('/coupons/validate', ordersController.validateCoupon);

// إرسال وإنشاء طلب شراء جديد
router.post('/orders', ordersController.createOrder);

// تتبع طلب موجود برقم الطلب والإيميل
router.post('/orders/track', ordersController.trackOrder);

module.exports = router;
