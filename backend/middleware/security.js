/**
 * ============================================================================
 * ملف الأمان وتشفير كلمات المرور والحماية من الهجمات (Security Utilities)
 * ----------------------------------------------------------------------------
 * يحتوي على:
 * 1) تشفير كلمات المرور باستخدام خوارزمية scrypt + Salt عشوائي (من مكتبة Node المدمجة)
 * 2) التحقق من كلمات المرور ومقارنة النصوص بطريقة آمنة ضد Timing Attacks
 * 3) إضافة HTTP Security Headers لحماية المتصفح من بعض الثغرات الشائعة
 * 4) Rate Limiter بسيط لمنع هجمات التخمين المتكرر (Brute-Force) على تسجيل الدخول
 * ============================================================================
 */

const crypto = require('node:crypto');

// طول المفتاح الناتج من التشفير (64 بايت = 128 حرف Hex)
const SCRYPT_KEYLEN = 64;

/**
 * تشفير كلمة المرور قبل حفظها في قاعدة البيانات
 * - نولّد Salt عشوائي لكل مستخدم حتى لو اشترك مستخدمان في نفس كلمة المرور
 * - النتيجة تُحفظ بصيغة: "salt:hashedPassword"
 */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * التحقق من صحة كلمة المرور عند تسجيل الدخول
 * - نفصل الـ Salt المحفوظ ونعيد تشفير الكلمة المدخلة بنفس الـ Salt
 * - نستخدم timingSafeEqual للمقارنة بزمن ثابت لمنع Timing Attacks
 */
function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;

  const derived = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;

  return crypto.timingSafeEqual(derived, expected);
}

/**
 * مقارنة نصّين بزمن ثابت (تُستخدم للتحقق من اسم المستخدم وكلمة مرور الأدمن)
 */
function safeEqual(a, b) {
  const bufA = Buffer.from(String(a ?? ''), 'utf8');
  const bufB = Buffer.from(String(b ?? ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Middleware يضيف ترويسات أمان أساسية لكل استجابة (Response) تخرج من السيرفر
 * - X-Content-Type-Options: nosniff -> يمنع المتصفح من تخمين نوع الملف
 * - X-Frame-Options: SAMEORIGIN -> يمنع تضمين الموقع داخل iframe خارجي (Clickjacking)
 * - Referrer-Policy -> يقلل البيانات المرسلة عند الانتقال لروابط خارجية
 */
function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
}

/**
 * Middleware لتحديد عدد المحاولات المسموح بها من نفس الـ IP خلال فترة زمنية
 * مثال: منع محاولات تسجيل الدخول المتكررة أكثر من 12 مرة في الدقيقة
 */
function createRateLimiter({
  windowMs = 60_000,
  max = 20,
  message = 'Too many attempts. Please wait a moment and try again.',
} = {}) {
  const hits = new Map();

  return function rateLimiter(req, res, next) {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const record = hits.get(key);

    if (!record || record.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    record.count += 1;
    if (record.count > max) {
      const retryAfter = Math.ceil((record.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({ error: message });
    }

    return next();
  };
}

module.exports = {
  hashPassword,
  verifyPassword,
  safeEqual,
  securityHeaders,
  createRateLimiter,
};
