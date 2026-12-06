/**
 * ============================================================================
 * خدمة الكوبونات وحساب الخصم والشحن (Coupon & Pricing Service)
 * ----------------------------------------------------------------------------
 * نضع منطق حساب الخصم وتكلفة الشحن في ملف Service منفصل حتى نستخدمه في:
 * 1) نقطة التحقق من الكوبون أثناء التسوق (POST /api/coupons/validate)
 * 2) نقطة إنشاء الطلب الفعلية على السيرفر (POST /api/orders)
 * وبذلك نضمن تطابق الحسابات بنسبة 100% ومنع أي تلاعب بالأسعار من الفرونت-إند.
 * ============================================================================
 */

const db = require('../config/database');
const { FREE_SHIPPING_THRESHOLD, FLAT_SHIPPING_FEE } = require('../config/constants');

/**
 * تقييم كود الخصم وحساب:
 * - قيمة الخصم (discount)
 * - تكلفة الشحن (shipping)
 * - الإجمالي النهائي (total)
 *
 * @param {string} code - كود الخصم المدخل من العميل (قد يكون فارغاً)
 * @param {number} subtotal - مجموع أسعار الكتب قبل الخصم والشحن
 */
function evaluateCoupon(code, subtotal) {
  const normalized = String(code || '').trim().toUpperCase();

  // في حالة عدم وجود كوبون: نحسب الشحن بناءً على حد الشحن المجاني فقط
  if (!normalized) {
    const shipping = subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0 ? 0 : FLAT_SHIPPING_FEE;
    return { coupon: null, discount: 0, shipping, total: Math.max(0, subtotal + shipping) };
  }

  // البحث عن الكوبون في قاعدة البيانات والتأكد أنه مفعل (active = 1)
  const coupon = db.prepare('SELECT * FROM coupons WHERE UPPER(code) = ?').get(normalized);
  if (!coupon || !coupon.active) {
    throw new Error('This promo code is invalid or no longer active.');
  }

  // التحقق من الحد الأقصى للاستخدام إذا كان محدداً (max_uses > 0)
  if (coupon.max_uses > 0 && coupon.used_count >= coupon.max_uses) {
    throw new Error('This promo code has reached its usage limit.');
  }

  // التحقق من الحد الأدنى لقيمة الطلب
  if (subtotal < coupon.min_order) {
    const missing = (coupon.min_order - subtotal).toLocaleString('en-US');
    throw new Error(`Add EGP ${missing} more to use ${coupon.code}.`);
  }

  let discount = 0;
  let shipping = subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0 ? 0 : FLAT_SHIPPING_FEE;

  // تطبيق نوع الخصم: نسبة مئوية، مبلغ ثابت، أو شحن مجاني
  if (coupon.type === 'percent') {
    discount = Math.round((subtotal * coupon.value) / 100);
  } else if (coupon.type === 'fixed') {
    discount = Math.min(subtotal, coupon.value);
  } else if (coupon.type === 'shipping') {
    shipping = 0;
  }

  const total = Math.max(0, subtotal - discount + shipping);
  return { coupon, discount, shipping, total };
}

module.exports = {
  evaluateCoupon,
};
