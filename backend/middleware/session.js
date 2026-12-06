/**
 * ============================================================================
 * نظام جلسات بكوكي موقّعة رقمياً (Stateless HMAC-SHA256 Cookie Session)
 * ----------------------------------------------------------------------------
 * بدلاً من تخزين الجلسات في الذاكرة المؤقتة (RAM) التي تضيع عند إعادة التشغيل
 * أو على منصات Serverless مثل Vercel، يقوم هذا الملف بـ:
 * 1) تشفير وتوقيع بيانات الجلسة (isAdmin, userId) باستخدام HMAC-SHA256
 * 2) حفظها في كوكي محمية بـ HttpOnly و SameSite=Lax (و Secure في الإنتاج)
 * 3) التحقق من التوقيع بزمن ثابت (timingSafeEqual) مع كل طلب لمنع أي تلاعب
 * 4) توفير نفس واجهة express-session (req.session.regenerate / destroy)
 * ============================================================================
 */

const crypto = require('node:crypto');

const COOKIE_NAME = 'paper.sid';
const MAX_AGE_SECONDS = 60 * 60 * 12; // صلاحية الجلسة 12 ساعة

/** قراءة الكوكيز من ترويسة Cookie وتحويلها لكائن Key/Value */
function parseCookies(header) {
  const result = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

/** توقيع بيانات الجلسة وتحويلها لنص base64url + توقيع HMAC-SHA256 */
function signPayload(data, secret) {
  const payload = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

/** التحقق من صحة التوقيع وفك بيانات الجلسة (يرجع {} إذا كانت منتهية أو تم التلاعب بها) */
function verifyPayload(token, secret) {
  if (!token || !token.includes('.')) return {};
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return {};

  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return {};
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return {};
    return parsed;
  } catch {
    return {};
  }
}

/**
 * إنشاء الـ Middleware الخاص بالجلسات
 */
function createSessionMiddleware(secret) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

  return function sessionMiddleware(req, res, next) {
    const cookies = parseCookies(req.headers.cookie);
    const decoded = verifyPayload(cookies[COOKIE_NAME], secret);

    const state = {
      isAdmin: Boolean(decoded.isAdmin),
      userId: decoded.userId ? Number(decoded.userId) : null,
    };
    const initialSnapshot = JSON.stringify(state);
    let destroyed = false;

    // كائن req.session المتوافق مع بقية الكود
    req.session = {
      get isAdmin() { return state.isAdmin; },
      set isAdmin(v) { state.isAdmin = Boolean(v); },
      get userId() { return state.userId; },
      set userId(v) { state.userId = v ? Number(v) : null; },

      regenerate(cb) {
        state.isAdmin = false;
        state.userId = null;
        destroyed = false;
        if (typeof cb === 'function') cb(null);
      },

      destroy(cb) {
        state.isAdmin = false;
        state.userId = null;
        destroyed = true;
        if (typeof cb === 'function') cb(null);
      },
    };

    // كتابة الكوكي تلقائياً قبل إرسال الرد إذا تغيرت الجلسة
    const writeSessionCookie = () => {
      if (res.headersSent) return;
      const changed = JSON.stringify(state) !== initialSnapshot;
      if (!changed && !destroyed) return;

      const cookieOpts = {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProd,
        path: '/',
      };

      if (destroyed || (!state.isAdmin && !state.userId)) {
        res.clearCookie(COOKIE_NAME, cookieOpts);
      } else {
        const token = signPayload(
          { ...state, exp: Date.now() + MAX_AGE_SECONDS * 1000 },
          secret
        );
        res.cookie(COOKIE_NAME, token, { ...cookieOpts, maxAge: MAX_AGE_SECONDS * 1000 });
      }
    };

    const origEnd = res.end.bind(res);
    res.end = function patchedEnd(...args) {
      writeSessionCookie();
      return origEnd(...args);
    };

    next();
  };
}

module.exports = {
  createSessionMiddleware,
  COOKIE_NAME,
};
