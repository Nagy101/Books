/**
 * ============================================================================
 * متحكم تفاعل الزوار (Engagement Controller: Reviews, Newsletter & Contact)
 * ----------------------------------------------------------------------------
 * مسؤول عن الميزات التفاعلية في المتجر:
 * 1) getRecentReviews    -> جلب أحدث التقييمات العالية لعرضها في الصفحة الرئيسية
 * 2) subscribeNewsletter -> حفظ البريد الإلكتروني في جدول المشتركين (subscribers)
 * 3) submitContactForm   -> حفظ رسالة العميل في جدول contact_messages ليراها الأدمن
 * ============================================================================
 */

const db = require('../config/database');

/**
 * GET /api/reviews/recent
 * يجلب آخر 6 تقييمات بتقييم 4 نجوم فأكثر مع اسم الكتاب لعرضها في قسم "آراء القراء"
 */
function getRecentReviews(_req, res) {
  const rows = db.prepare(`
    SELECT r.id, r.reviewer_name, r.rating, r.comment, r.created_at, b.id AS book_id, b.title AS book_title
    FROM reviews r
    JOIN books b ON b.id = r.book_id
    WHERE r.rating >= 4
    ORDER BY r.id DESC
    LIMIT 6
  `).all();
  res.json(rows);
}

/**
 * POST /api/newsletter
 * يسجل إيميل الزائر في النشرة البريدية ويتعامل بلطف إذا كان مشتركاً بالفعل
 */
function subscribeNewsletter(req, res) {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 180) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const existing = db.prepare('SELECT id FROM subscribers WHERE email = ?').get(email);
  if (existing) {
    return res.json({ ok: true, alreadySubscribed: true, message: 'You are already on our reading list!' });
  }

  db.prepare('INSERT INTO subscribers (email) VALUES (?)').run(email);
  return res.status(201).json({ ok: true, message: 'Welcome to the Paper & Co. weekly reading letter!' });
}

/**
 * POST /api/contact
 * يستقبل رسالة من صفحة Contact Us ويحفظها بحالة "Unread" ليتابعها الأدمن
 */
function submitContactForm(req, res) {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const subject = String(req.body?.subject || '').trim();
  const message = String(req.body?.message || '').trim();

  if (name.length < 2 || name.length > 120) return res.status(400).json({ error: 'Please enter your name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (subject.length < 3 || subject.length > 160) return res.status(400).json({ error: 'Please enter a subject.' });
  if (message.length < 10 || message.length > 2000) return res.status(400).json({ error: 'Message must be at least 10 characters.' });

  db.prepare('INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)').run(name, email, subject, message);
  return res.status(201).json({ ok: true, message: 'Thank you for reaching out! Our bookshop team will reply shortly.' });
}

module.exports = {
  getRecentReviews,
  subscribeNewsletter,
  submitContactForm,
};
