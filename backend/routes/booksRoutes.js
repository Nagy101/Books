/**
 * ============================================================================
 * مسارات الكتب والتقييمات (Books Routes)
 * ----------------------------------------------------------------------------
 * هذا الملف يربط عناوين الـ URL الخاصة بالكتب مع الدوال المسؤولة عنها في
 * booksController، مع حماية إضافة التقييمات بـ Rate Limiter لمنع السبام.
 * ============================================================================
 */

const express = require('express');
const booksController = require('../controllers/booksController');
const { createRateLimiter } = require('../middleware/security');

const router = express.Router();

// تحديد 10 تقييمات كحد أقصى في الدقيقة لنفس المستخدم
const reviewLimiter = createRateLimiter({ windowMs: 60_000, max: 10 });

// إحصائيات الكتالوج (يجب أن يكون قبل /books/:id حتى لا تُعتبر كلمة meta كـ id!)
router.get('/books/meta', booksController.getBooksMeta);

// جلب قائمة الكتب مع البحث والفلترة والترتيب
router.get('/books', booksController.listBooks);

// جلب تفاصيل كتاب واحد + مراجعاته + الكتب المشابهة
router.get('/books/:id', booksController.getBookById);

// إضافة مراجعة وتقييم جديد لكتاب
router.post('/books/:id/reviews', reviewLimiter, booksController.addBookReview);

module.exports = router;
