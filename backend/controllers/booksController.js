/**
 * ============================================================================
 * متحكم الكتب والتقييمات (Books & Reviews Controller)
 * ----------------------------------------------------------------------------
 * يحتوي على كل العمليات العامة الخاصة بالكتب:
 * 1) getBooksMeta  -> إحصائيات التصنيفات ونطاق الأسعار وحد الشحن المجاني
 * 2) listBooks     -> جلب الكتب مع البحث والفلترة والترتيب ومتوسط التقييم
 * 3) getBookById   -> جلب تفاصيل كتاب واحد + مراجعاته + 4 كتب مشابهة
 * 4) addBookReview -> إضافة مراجعة وتقييم جديد بالنجوم لكتاب معين
 * ============================================================================
 */

const db = require('../config/database');
const {
  CATEGORIES,
  FREE_SHIPPING_THRESHOLD,
  FLAT_SHIPPING_FEE,
} = require('../config/constants');

// استعلام أساسي يجلب كل بيانات الكتاب + متوسط التقييم (avg_rating) + عدد التقييمات (review_count)
const BOOK_WITH_STATS_SQL = `
  SELECT
    b.*,
    COALESCE(ROUND(AVG(r.rating), 1), 0) AS avg_rating,
    COUNT(r.id) AS review_count
  FROM books b
  LEFT JOIN reviews r ON r.book_id = b.id
`;

const getBookWithStatsStmt = db.prepare(`
  ${BOOK_WITH_STATS_SQL}
  WHERE b.id = ?
  GROUP BY b.id
`);

/**
 * GET /api/books/meta
 * يُرجع عدد الكتب في كل تصنيف وأقل/أعلى سعر وإعدادات الشحن لعرضها في واجهة الكتالوج
 */
function getBooksMeta(_req, res) {
  const counts = db.prepare('SELECT category, COUNT(*) AS count FROM books GROUP BY category').all();
  const countMap = new Map(counts.map(c => [c.category, c.count]));
  const bounds = db.prepare(`
    SELECT
      COALESCE(MIN(price), 0) AS minPrice,
      COALESCE(MAX(price), 1000) AS maxPrice,
      COUNT(*) AS totalBooks
    FROM books
  `).get();

  res.json({
    categories: CATEGORIES.map(name => ({ name, count: countMap.get(name) || 0 })),
    minPrice: bounds.minPrice,
    maxPrice: bounds.maxPrice,
    totalBooks: bounds.totalBooks,
    freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
    flatShippingFee: FLAT_SHIPPING_FEE,
  });
}

/**
 * GET /api/books
 * يدعم:
 * - category: فلترة حسب التصنيف
 * - search: بحث في العنوان، المؤلف، التصنيف، الوصف، أو ISBN
 * - sort: الترتيب (featured | newest | price_asc | price_desc | rating | title)
 * - inStock=1: إظهار المتوفر فقط
 * - onSale=1: إظهار الكتب التي عليها خصم فقط
 * - featured=1: إظهار الكتب المميزة للصفحة الرئيسية
 */
function listBooks(req, res) {
  const category = String(req.query.category || '').trim();
  const search = String(req.query.search || '').trim();
  const sort = String(req.query.sort || 'featured').trim();
  const inStock = req.query.inStock === '1' || req.query.inStock === 'true';
  const onSale = req.query.onSale === '1' || req.query.onSale === 'true';
  const featured = req.query.featured === '1' || req.query.featured === 'true';
  const minPrice = Number(req.query.minPrice);
  const maxPrice = Number(req.query.maxPrice);

  // بناء جملة WHERE ديناميكياً باستخدام Prepared Parameters لمنع SQL Injection
  const conditions = [];
  const params = [];

  if (category && CATEGORIES.includes(category)) {
    conditions.push('b.category = ?');
    params.push(category);
  }
  if (inStock) conditions.push('b.stock > 0');
  if (onSale) conditions.push('b.original_price IS NOT NULL AND b.original_price > b.price');
  if (featured) conditions.push('b.featured = 1');
  if (Number.isFinite(minPrice) && minPrice > 0) {
    conditions.push('b.price >= ?');
    params.push(minPrice);
  }
  if (Number.isFinite(maxPrice) && maxPrice > 0) {
    conditions.push('b.price <= ?');
    params.push(maxPrice);
  }

  // اختيار الترتيب المسموح به فقط (Whitelist) لمنع أي حقن في ORDER BY
  let orderBy = 'b.featured DESC, avg_rating DESC, b.id DESC';
  switch (sort) {
    case 'newest': orderBy = 'b.id DESC'; break;
    case 'price_asc': orderBy = 'b.price ASC, b.id DESC'; break;
    case 'price_desc': orderBy = 'b.price DESC, b.id DESC'; break;
    case 'rating': orderBy = 'avg_rating DESC, review_count DESC, b.id DESC'; break;
    case 'title': orderBy = 'b.title ASC'; break;
    default: orderBy = 'b.featured DESC, avg_rating DESC, b.id DESC';
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  let rows = db.prepare(`
    ${BOOK_WITH_STATS_SQL}
    ${whereClause}
    GROUP BY b.id
    ORDER BY ${orderBy}
  `).all(...params);

  // تطبيق البحث النصي بدون حساسية لحالة الأحرف
  if (search) {
    const needle = search.toLocaleLowerCase();
    rows = rows.filter(book =>
      `${book.title} ${book.author} ${book.category} ${book.description} ${book.isbn}`
        .toLocaleLowerCase()
        .includes(needle)
    );
  }

  res.json(rows);
}

/**
 * GET /api/books/:id
 * يجلب تفاصيل الكتاب الواحد + قائمة التقييمات + 4 كتب مقترحة من نفس التصنيف أولاً
 */
function getBookById(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Invalid book ID.' });
  }

  const book = getBookWithStatsStmt.get(id);
  if (!book) return res.status(404).json({ error: 'Book not found.' });

  const reviews = db.prepare(`
    SELECT id, reviewer_name, rating, comment, created_at
    FROM reviews
    WHERE book_id = ?
    ORDER BY id DESC
  `).all(id);

  // نرتب الكتب المقترحة بحيث تظهر كتب نفس التصنيف أولاً ثم الكتب المميزة
  const related = db.prepare(`
    ${BOOK_WITH_STATS_SQL}
    WHERE b.id != ?
    GROUP BY b.id
    ORDER BY (CASE WHEN b.category = ? THEN 0 ELSE 1 END), b.featured DESC, b.id DESC
    LIMIT 4
  `).all(id, book.category);

  res.json({ ...book, reviews, related });
}

/**
 * POST /api/books/:id/reviews
 * يسمح للزائر أو العميل المسجل بإضافة تقييم (1–5 نجوم) وتعليق على الكتاب
 */
function addBookReview(req, res) {
  const bookId = Number(req.params.id);
  const book = db.prepare('SELECT id FROM books WHERE id = ?').get(bookId);
  if (!book) return res.status(404).json({ error: 'Book not found.' });

  // إذا كان المستخدم مسجل دخول، نربط المراجعة بحسابه تلقائياً
  const sessionUser = req.session?.userId
    ? db.prepare('SELECT id, name FROM users WHERE id = ?').get(req.session.userId)
    : null;

  const reviewerName = String(req.body?.reviewer_name || sessionUser?.name || '').trim();
  const rating = Number(req.body?.rating);
  const comment = String(req.body?.comment || '').trim();

  if (reviewerName.length < 2 || reviewerName.length > 80) {
    return res.status(400).json({ error: 'Please enter your name (2–80 characters).' });
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Please select a star rating from 1 to 5.' });
  }
  if (comment.length < 6 || comment.length > 1000) {
    return res.status(400).json({ error: 'Please write a short review (at least 6 characters).' });
  }

  const inserted = db.prepare(`
    INSERT INTO reviews (book_id, user_id, reviewer_name, rating, comment)
    VALUES (?, ?, ?, ?, ?)
  `).run(bookId, sessionUser?.id || null, reviewerName, rating, comment);

  const review = db.prepare('SELECT id, reviewer_name, rating, comment, created_at FROM reviews WHERE id = ?').get(inserted.lastInsertRowid);
  const updatedStats = getBookWithStatsStmt.get(bookId);

  res.status(201).json({
    review,
    avg_rating: updatedStats.avg_rating,
    review_count: updatedStats.review_count,
  });
}

module.exports = {
  getBooksMeta,
  listBooks,
  getBookById,
  addBookReview,
};
