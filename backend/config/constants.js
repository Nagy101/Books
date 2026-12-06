/**
 * ============================================================================
 * ملف الثوابت العامة للمتجر (Constants Configuration)
 * ----------------------------------------------------------------------------
 * هذا الملف يحتوي على القيم الثابتة المستخدمة في أكثر من مكان بالباك-إند
 * (مثل التصنيفات، حالات الطلب، طرق الدفع، وإعدادات الشحن) لتجنب تكرارها
 * وتسهيل تعديلها من مكان واحد فقط.
 * ============================================================================
 */

// التصنيفات الرسمية المتاحة للكتب في المتجر
const CATEGORIES = [
  'Fiction',
  'Personal Growth',
  'Philosophy',
  'Literary Fiction',
  'History & Biography',
  'Arabic Literature',
];

// حالات الطلب المسموح بها (تُستخدم للتحقق في لوحة الأدمن وتتبع الطلب)
const ORDER_STATUSES = [
  'Pending',
  'Confirmed',
  'Shipped',
  'Delivered',
  'Cancelled',
];

// طرق الدفع المتاحة عند إتمام الطلب (Checkout)
const PAYMENT_METHODS = [
  'Cash on Delivery',
  'Credit / Debit Card',
  'InstaPay / Wallet',
];

// الحد الأدنى لقيمة الطلب للحصول على شحن مجاني (بالجنيه المصري)
const FREE_SHIPPING_THRESHOLD = 750;

// تكلفة الشحن الثابتة في حالة كان الطلب أقل من حد الشحن المجاني
const FLAT_SHIPPING_FEE = 60;

module.exports = {
  CATEGORIES,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  FREE_SHIPPING_THRESHOLD,
  FLAT_SHIPPING_FEE,
};
