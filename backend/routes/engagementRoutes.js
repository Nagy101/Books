/**
 * ============================================================================
 * مسارات التفاعل والمجتمع (Engagement Routes)
 * ----------------------------------------------------------------------------
 * تربط نقاط النهاية الخاصة بـ:
 * - أحدث التقييمات المعروضة في الصفحة الرئيسية
 * - الاشتراك في النشرة البريدية (Newsletter)
 * - إرسال رسائل التواصل (Contact Form)
 * ============================================================================
 */

const express = require('express');
const engagementController = require('../controllers/engagementController');
const { createRateLimiter } = require('../middleware/security');

const router = express.Router();

// حماية نموذج التواصل بحد أقصى 6 رسائل في الدقيقة لمنع السبام
const contactLimiter = createRateLimiter({ windowMs: 60_000, max: 6 });

// أحدث تقييمات القراء للصفحة الرئيسية
router.get('/reviews/recent', engagementController.getRecentReviews);

// الاشتراك في النشرة البريدية الأسبوعية
router.post('/newsletter', engagementController.subscribeNewsletter);

// إرسال رسالة تواصل لإدارة المكتبة
router.post('/contact', contactLimiter, engagementController.submitContactForm);

module.exports = router;
