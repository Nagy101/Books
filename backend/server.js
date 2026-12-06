/**
 * ============================================================================
 * نقطة التشغيل الرئيسية للسيرفر (Main Express Application Entry Point)
 * ----------------------------------------------------------------------------
 * هذا الملف هو القلب الذي يجمع كل أجزاء المشروع معاً:
 * 1) تحميل متغيرات البيئة من ملف .env في جذر المشروع
 * 2) تفعيل إعدادات الأمان (Security Headers) وقراءة JSON
 * 3) إعداد نظام الجلسات (express-session) لحفظ تسجيل دخول العملاء والأدمن
 * 4) حماية صفحات الأدمن وتقديم ملفات الواجهة الأمامية (public/)
 * 5) ربط جميع ملفات الـ Routes المنفصلة تحت المسار /api
 * 6) معالجة المسارات غير الموجودة (404) والأخطاء العامة (500)
 * ============================================================================
 */

const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const express = require('express');
const session = require('express-session');

// استيراد Middlewares الأمان والصلاحيات
const { securityHeaders } = require('./middleware/security');
const { requireAdminPage } = require('./middleware/auth');

// استيراد جميع ملفات المسارات (Routes) المنظمة حسب الوظيفة
const booksRoutes = require('./routes/booksRoutes');
const ordersRoutes = require('./routes/ordersRoutes');
const authRoutes = require('./routes/authRoutes');
const engagementRoutes = require('./routes/engagementRoutes');
const adminRoutes = require('./routes/adminRoutes');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET || 'replace-this-session-secret-before-deploying';

// 1) إخفاء ترويسة Express الافتراضية وتفعيل trust proxy (للاستضافة على Render/Railway) وترويسات الأمان
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeaders);

// 2) السماح بقراءة أجسام الطلبات بصيغة JSON بحد أقصى 250KB
app.use(express.json({ limit: '250kb' }));

// 3) إعداد الجلسات (Sessions) مع كوكي محمية بـ httpOnly و sameSite
app.use(session({
  name: 'paper.sid',
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 12, // صلاحية الجلسة 12 ساعة
  },
}));

// 4) حماية صفحات لوحة الأدمن قبل تقديم الملفات الثابتة
app.use('/admin', requireAdminPage);

// 5) تقديم ملفات الفرونت-إند الثابتة (HTML / CSS / JS) من مجلد public
app.use(express.static(path.join(__dirname, '..', 'public')));

// 6) ربط جميع مسارات الـ REST API تحت البادئة /api
app.use('/api', booksRoutes);
app.use('/api', ordersRoutes);
app.use('/api', authRoutes);
app.use('/api', engagementRoutes);
app.use('/api', adminRoutes);

// إعادة توجيه /admin مباشرة إلى لوحة الإحصائيات
app.get('/admin', (_req, res) => res.redirect('/admin/index.html'));

// 7) معالجة أي طلب API لمسار غير موجود (404 Not Found)
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// 8) معالج الأخطاء العام في السيرفر (500 Internal Server Error)
app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

// 9) تشغيل السيرفر والاستماع على المنفذ المحدد (مع التعامل الصحيح مع أخطاء Express 5)
app.listen(PORT, error => {
  if (error) {
    console.error(`Failed to start Paper & Co. on port ${PORT}:`, error.message);
    process.exit(1);
  }
  console.log(`Paper & Co. Bookshop is running at http://localhost:${PORT}`);
});
