/**
 * ============================================================================
 * ملف إعداد قاعدة البيانات والبيانات المبدئية (Database Setup & Seeding)
 * ----------------------------------------------------------------------------
 * مسؤول عن:
 * 1) فتح ملف قاعدة البيانات SQLite في مجلد data/paper-co.sqlite
 * 2) تفعيل وضع WAL (لأداء أعلى) وتفعيل قيود المفاتيح الأجنبية (foreign_keys)
 * 3) إنشاء الجداول التسعة الأساسية (books, users, orders, order_items,
 *    reviews, wishlist, coupons, subscribers, contact_messages)
 * 4) إجراء Migrations آمنة إذا كان هناك ملف قاعدة بيانات قديم
 * 5) إضافة بيانات تجريبية أولية (Seed Data) للكتب والمستخدمين والكوبونات والمراجعات
 * ============================================================================
 */

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const Database = require('better-sqlite3');
const { hashPassword } = require('../middleware/security');

// على منصة Vercel مجلد المشروع للقراءة فقط، لذا نحفظ SQLite في /tmp تلقائياً، ومحلياً في data/
const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'paper-and-co-data')
  : path.join(__dirname, '..', '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

// فتح الاتصال بقاعدة بيانات SQLite
const db = new Database(path.join(DATA_DIR, 'paper-co.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ----------------------------------------------------------------------------
// 1) إنشاء جداول قاعدة البيانات (Schema Definition)
// ----------------------------------------------------------------------------
db.exec(`
  -- جدول الكتب والمنتجات
  CREATE TABLE IF NOT EXISTS books (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    author TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL CHECK(price > 0),
    original_price INTEGER,
    category TEXT NOT NULL,
    cover_color TEXT NOT NULL DEFAULT '#38554c',
    accent_color TEXT NOT NULL DEFAULT '#d5b283',
    image TEXT NOT NULL DEFAULT '',
    stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
    pages INTEGER NOT NULL DEFAULT 280,
    published_year INTEGER NOT NULL DEFAULT 2022,
    language TEXT NOT NULL DEFAULT 'English',
    isbn TEXT NOT NULL DEFAULT '',
    publisher TEXT NOT NULL DEFAULT 'Paper & Co. Editions',
    badge TEXT NOT NULL DEFAULT '',
    featured INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- جدول المستخدمين (العملاء)
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL DEFAULT '',
    governorate TEXT NOT NULL DEFAULT 'Cairo',
    address TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- جدول الطلبات (Orders)
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT UNIQUE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    customer_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    governorate TEXT NOT NULL DEFAULT 'Cairo',
    address TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT 'Cash on Delivery',
    promo_code TEXT NOT NULL DEFAULT '',
    subtotal INTEGER NOT NULL DEFAULT 0,
    shipping_fee INTEGER NOT NULL DEFAULT 0,
    discount_amount INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- جدول تفاصيل عناصر كل طلب (Order Line Items)
  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    book_id INTEGER REFERENCES books(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity > 0)
  );

  -- جدول تقييمات ومراجعات القراء (Reviews)
  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    reviewer_name TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- جدول المفضلة (Wishlist) بعلاقة Many-to-Many بين users و books
  CREATE TABLE IF NOT EXISTS wishlist (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, book_id)
  );

  -- جدول أكواد الخصم (Promo Coupons)
  CREATE TABLE IF NOT EXISTS coupons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL CHECK(type IN ('percent', 'fixed', 'shipping')),
    value INTEGER NOT NULL DEFAULT 0,
    min_order INTEGER NOT NULL DEFAULT 0,
    max_uses INTEGER NOT NULL DEFAULT 0,
    used_count INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- جدول مشتركي النشرة البريدية (Newsletter Subscribers)
  CREATE TABLE IF NOT EXISTS subscribers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- جدول رسائل التواصل من صفحة Contact Us
  CREATE TABLE IF NOT EXISTS contact_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Unread',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

// ----------------------------------------------------------------------------
// 2) دالة مساعدة لإضافة الأعمدة الجديدة بأمان لقواعد البيانات القديمة
// ----------------------------------------------------------------------------
function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some(col => col.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('books', 'original_price', 'INTEGER');
ensureColumn('books', 'cover_color', "TEXT NOT NULL DEFAULT '#38554c'");
ensureColumn('books', 'accent_color', "TEXT NOT NULL DEFAULT '#d5b283'");
ensureColumn('books', 'pages', 'INTEGER NOT NULL DEFAULT 280');
ensureColumn('books', 'published_year', 'INTEGER NOT NULL DEFAULT 2022');
ensureColumn('books', 'language', "TEXT NOT NULL DEFAULT 'English'");
ensureColumn('books', 'isbn', "TEXT NOT NULL DEFAULT ''");
ensureColumn('books', 'publisher', "TEXT NOT NULL DEFAULT 'Paper & Co. Editions'");
ensureColumn('books', 'badge', "TEXT NOT NULL DEFAULT ''");
ensureColumn('books', 'featured', 'INTEGER NOT NULL DEFAULT 0');

ensureColumn('orders', 'order_number', 'TEXT');
ensureColumn('orders', 'user_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');
ensureColumn('orders', 'governorate', "TEXT NOT NULL DEFAULT 'Cairo'");
ensureColumn('orders', 'notes', "TEXT NOT NULL DEFAULT ''");
ensureColumn('orders', 'payment_method', "TEXT NOT NULL DEFAULT 'Cash on Delivery'");
ensureColumn('orders', 'promo_code', "TEXT NOT NULL DEFAULT ''");
ensureColumn('orders', 'subtotal', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('orders', 'shipping_fee', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('orders', 'discount_amount', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('orders', 'updated_at', 'TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP');

ensureColumn('order_items', 'author', "TEXT NOT NULL DEFAULT ''");

// إصلاح البيانات القديمة التي كانت تخزن لون الغلاف (#hex) داخل عمود image
const legacyColorRows = db.prepare("SELECT id, image FROM books WHERE image LIKE '#%'").all();
if (legacyColorRows.length) {
  const fixLegacy = db.prepare("UPDATE books SET cover_color = ?, image = '' WHERE id = ?");
  db.transaction(() => {
    legacyColorRows.forEach(row => fixLegacy.run(row.image, row.id));
  })();
}

// توليد order_number لأي طلبات قديمة لا تملك رقماً مرجعياً
const legacyOrders = db.prepare("SELECT id, total, subtotal, order_number FROM orders WHERE order_number IS NULL OR order_number = '' OR subtotal = 0").all();
if (legacyOrders.length) {
  const fixOrder = db.prepare('UPDATE orders SET order_number = ?, subtotal = ? WHERE id = ?');
  db.transaction(() => {
    legacyOrders.forEach(o => {
      fixOrder.run(o.order_number || `PC-${1000 + o.id}`, o.subtotal || o.total, o.id);
    });
  })();
}

// ----------------------------------------------------------------------------
// 3) البيانات المبدئية (Seed Data) تُضاف مرة واحدة فقط عند أول تشغيل
// ----------------------------------------------------------------------------
const CURATED_BOOKS = [
  {
    title: 'The Midnight Library',
    author: 'Matt Haig',
    description: 'Between life and death there is a library, and within that library the shelves go on forever. Every book offers a chance to try another life you could have lived—and ask what truly makes a life worth living.',
    price: 390,
    original_price: 450,
    category: 'Fiction',
    cover_color: '#2c4c43',
    accent_color: '#dec08e',
    image: '',
    stock: 14,
    pages: 304,
    published_year: 2020,
    language: 'English',
    isbn: '978-0-525-55947-4',
    publisher: 'Canongate Books',
    badge: 'Bestseller',
    featured: 1,
  },
  {
    title: 'Atomic Habits',
    author: 'James Clear',
    description: 'An easy and proven framework for building good habits, breaking bad ones, and mastering the tiny behaviors that compound into remarkable personal and professional results.',
    price: 450,
    original_price: null,
    category: 'Personal Growth',
    cover_color: '#b85c3e',
    accent_color: '#f2d5a7',
    image: '',
    stock: 18,
    pages: 320,
    published_year: 2018,
    language: 'English',
    isbn: '978-0-735-21129-2',
    publisher: 'Avery Publishing',
    badge: 'Bestseller',
    featured: 1,
  },
  {
    title: 'The Stranger',
    author: 'Albert Camus',
    description: 'A landmark novel of existential literature set in sun-drenched Algiers, exploring detachment, honesty, and the quiet absurdity of human existence through the unforgettable voice of Meursault.',
    price: 320,
    original_price: null,
    category: 'Philosophy',
    cover_color: '#c2884f',
    accent_color: '#f5dec0',
    image: '',
    stock: 9,
    pages: 159,
    published_year: 1942,
    language: 'English',
    isbn: '978-0-679-72020-1',
    publisher: 'Vintage International',
    badge: 'Classic',
    featured: 1,
  },
  {
    title: 'A Thousand Splendid Suns',
    author: 'Khaled Hosseini',
    description: 'Spanning three decades in Afghanistan, this luminous story traces the unlikely, enduring bond between Mariam and Laila—a testament to sacrifice, courage, and quiet grace.',
    price: 480,
    original_price: 540,
    category: 'Literary Fiction',
    cover_color: '#5a6b5d',
    accent_color: '#dfd0ac',
    image: '',
    stock: 8,
    pages: 384,
    published_year: 2007,
    language: 'English',
    isbn: '978-1-594-48950-1',
    publisher: 'Riverhead Books',
    badge: 'Staff Pick',
    featured: 1,
  },
  {
    title: 'The Art of Stillness',
    author: 'Pico Iyer',
    description: 'A thoughtful, poetic invitation to rediscover the power of going nowhere in a hurried world—drawing on wisdom from thinkers, artists, and travelers who found clarity in pause.',
    price: 295,
    original_price: null,
    category: 'Philosophy',
    cover_color: '#596654',
    accent_color: '#e0d3b2',
    image: '',
    stock: 10,
    pages: 96,
    published_year: 2014,
    language: 'English',
    isbn: '978-1-476-78472-4',
    publisher: 'TED Books',
    badge: '',
    featured: 0,
  },
  {
    title: 'Maybe You Should Talk to Someone',
    author: 'Lori Gottlieb',
    description: 'When a therapist finds herself unexpectedly in crisis, she steps onto the other side of the couch—revealing with warmth and humor how universal our questions about love, grief, and change truly are.',
    price: 520,
    original_price: 580,
    category: 'Personal Growth',
    cover_color: '#c97856',
    accent_color: '#f5d9b0',
    image: '',
    stock: 6,
    pages: 432,
    published_year: 2019,
    language: 'English',
    isbn: '978-1-328-66205-7',
    publisher: 'Houghton Mifflin',
    badge: 'Staff Pick',
    featured: 0,
  },
  {
    title: 'The Alchemist',
    author: 'Paulo Coelho',
    description: 'Following a young Andalusian shepherd across the Sahara in search of a recurring dream, this beloved modern fable reminds readers to listen to their hearts and recognize the omens along the way.',
    price: 350,
    original_price: null,
    category: 'Fiction',
    cover_color: '#46685b',
    accent_color: '#e5cb94',
    image: '',
    stock: 15,
    pages: 208,
    published_year: 1988,
    language: 'English',
    isbn: '978-0-062-31500-7',
    publisher: 'HarperOne',
    badge: 'Classic',
    featured: 0,
  },
  {
    title: 'Before the Coffee Gets Cold',
    author: 'Toshikazu Kawaguchi',
    description: 'In a quiet back-alley Tokyo café, visitors may travel back in time for one brief conversation—so long as they never leave their seat and return before their coffee grows cold.',
    price: 410,
    original_price: null,
    category: 'Literary Fiction',
    cover_color: '#634d49',
    accent_color: '#e4be9d',
    image: '',
    stock: 11,
    pages: 272,
    published_year: 2019,
    language: 'English',
    isbn: '978-1-529-02958-1',
    publisher: 'Picador',
    badge: 'New Arrival',
    featured: 1,
  },
  {
    title: 'Palace Walk (Cairo Trilogy I)',
    author: 'Naguib Mahfouz',
    description: 'Nobel laureate Naguib Mahfouz brings early twentieth-century Cairo vividly to life through the bustling household of Al-Sayyid Ahmad Abd al-Jawad amid the historic 1919 revolution.',
    price: 440,
    original_price: 495,
    category: 'Arabic Literature',
    cover_color: '#7a4b3a',
    accent_color: '#ebd0a2',
    image: '',
    stock: 12,
    pages: 498,
    published_year: 1956,
    language: 'English',
    isbn: '978-0-385-26466-2',
    publisher: 'AUC Press',
    badge: 'Staff Pick',
    featured: 1,
  },
  {
    title: 'The Yacoubian Building',
    author: 'Alaa Al Aswany',
    description: 'Set inside a grand faded downtown Cairo apartment building, this sharp, compassionate portrait weaves together the intertwined hopes and dilemmas of modern Egyptian society.',
    price: 380,
    original_price: null,
    category: 'Arabic Literature',
    cover_color: '#3c4f57',
    accent_color: '#dfc397',
    image: '',
    stock: 9,
    pages: 272,
    published_year: 2002,
    language: 'English',
    isbn: '978-0-060-87813-9',
    publisher: 'Harper Perennial',
    badge: 'Bestseller',
    featured: 0,
  },
  {
    title: 'Granada Trilogy',
    author: 'Radwa Ashour',
    description: 'A sweeping, deeply moving historical saga following generations of a bookbinder’s family in Granada after 1492, preserving memory, language, and belonging against the tides of history.',
    price: 460,
    original_price: null,
    category: 'Arabic Literature',
    cover_color: '#6b3e46',
    accent_color: '#ebd2b1',
    image: '',
    stock: 5,
    pages: 416,
    published_year: 1994,
    language: 'English',
    isbn: '978-0-815-60765-6',
    publisher: 'Syracuse University Press',
    badge: 'Classic',
    featured: 0,
  },
  {
    title: 'Sapiens: A Brief History of Humankind',
    author: 'Yuval Noah Harari',
    description: 'An exhilarating journey across seventy thousand years of human culture, tracing how shared myths, agriculture, science, and trade shaped the modern world we inhabit today.',
    price: 540,
    original_price: 620,
    category: 'History & Biography',
    cover_color: '#46584b',
    accent_color: '#e5ca98',
    image: '',
    stock: 13,
    pages: 464,
    published_year: 2014,
    language: 'English',
    isbn: '978-0-062-31609-7',
    publisher: 'Harper',
    badge: 'Bestseller',
    featured: 1,
  },
  {
    title: 'Educated',
    author: 'Tara Westover',
    description: 'Born to survivalists in the mountains of Idaho, Tara Westover steps into a classroom for the first time at seventeen—chronicling an extraordinary quest for self-invention and truth.',
    price: 470,
    original_price: null,
    category: 'History & Biography',
    cover_color: '#2f4552',
    accent_color: '#e3c496',
    image: '',
    stock: 7,
    pages: 352,
    published_year: 2018,
    language: 'English',
    isbn: '978-0-399-59050-4',
    publisher: 'Random House',
    badge: 'Staff Pick',
    featured: 0,
  },
  {
    title: 'Meditations',
    author: 'Marcus Aurelius',
    description: 'Private philosophical reflections written by a Roman emperor in the quiet hours of military campaigns—timeless guidance on resilience, humility, clarity, and living with purpose.',
    price: 310,
    original_price: null,
    category: 'Philosophy',
    cover_color: '#4d483f',
    accent_color: '#dcc394',
    image: '',
    stock: 16,
    pages: 254,
    published_year: 180,
    language: 'English',
    isbn: '978-0-812-96825-5',
    publisher: 'Modern Library',
    badge: 'Classic',
    featured: 0,
  },
  {
    title: 'Deep Work',
    author: 'Cal Newport',
    description: 'Rules for focused success in a distracted world. Newport blends cognitive research and practical rituals to help thinkers, students, and creators produce meaningful work.',
    price: 420,
    original_price: 470,
    category: 'Personal Growth',
    cover_color: '#2c3d4f',
    accent_color: '#e2bd89',
    image: '',
    stock: 4,
    pages: 304,
    published_year: 2016,
    language: 'English',
    isbn: '978-1-455-58669-1',
    publisher: 'Grand Central Publishing',
    badge: 'New Arrival',
    featured: 0,
  },
  {
    title: 'The Shadow of the Wind',
    author: 'Carlos Ruiz Zafón',
    description: 'In post-war Barcelona, a boy discovers a forgotten novel in the Cemetery of Forgotten Books—igniting a gothic mystery of love, intrigue, and the enduring magic of literature.',
    price: 495,
    original_price: null,
    category: 'Fiction',
    cover_color: '#3f3640',
    accent_color: '#e6c695',
    image: '',
    stock: 3,
    pages: 487,
    published_year: 2001,
    language: 'English',
    isbn: '978-0-143-03490-2',
    publisher: 'Penguin Books',
    badge: 'Staff Pick',
    featured: 1,
  },
];

// إدخال الكتب المبدئية إذا كان الجدول فارغاً
if (db.prepare('SELECT COUNT(*) AS count FROM books').get().count === 0) {
  const insertBook = db.prepare(`
    INSERT INTO books (
      title, author, description, price, original_price, category,
      cover_color, accent_color, image, stock, pages, published_year,
      language, isbn, publisher, badge, featured
    ) VALUES (
      @title, @author, @description, @price, @original_price, @category,
      @cover_color, @accent_color, @image, @stock, @pages, @published_year,
      @language, @isbn, @publisher, @badge, @featured
    )
  `);
  db.transaction(() => CURATED_BOOKS.forEach(book => insertBook.run(book)))();
}

// إدخال الكوبونات الافتراضية
if (db.prepare('SELECT COUNT(*) AS count FROM coupons').get().count === 0) {
  const insertCoupon = db.prepare(`
    INSERT INTO coupons (code, description, type, value, min_order, max_uses, active)
    VALUES (@code, @description, @type, @value, @min_order, @max_uses, 1)
  `);
  const defaultCoupons = [
    { code: 'WELCOME10', description: '10% off your first bookshop order', type: 'percent', value: 10, min_order: 0, max_uses: 0 },
    { code: 'PAPER15', description: '15% off orders of EGP 600 or more', type: 'percent', value: 15, min_order: 600, max_uses: 0 },
    { code: 'BOOKLOVER', description: 'EGP 75 off orders of EGP 500 or more', type: 'fixed', value: 75, min_order: 500, max_uses: 0 },
    { code: 'FREESHIP', description: 'Complimentary standard shipping across Egypt', type: 'shipping', value: 0, min_order: 0, max_uses: 0 },
  ];
  db.transaction(() => defaultCoupons.forEach(c => insertCoupon.run(c)))();
}

// إدخال حساب قارئ تجريبي + طلبين سابقين لعرض لوحة الأدمن وتاريخ الطلبات
if (db.prepare('SELECT COUNT(*) AS count FROM users').get().count === 0) {
  const demoUser = db.prepare(`
    INSERT INTO users (name, email, phone, governorate, address, password_hash, role)
    VALUES (?, ?, ?, ?, ?, ?, 'customer')
  `).run(
    'Salma Mansour',
    'reader@paperco.eg',
    '+20 100 555 0192',
    'Cairo',
    '14 Road 9, Maadi, Cairo',
    hashPassword('reader123')
  );

  const firstBooks = db.prepare('SELECT id FROM books ORDER BY id ASC LIMIT 3').all();
  const addWish = db.prepare('INSERT OR IGNORE INTO wishlist (user_id, book_id) VALUES (?, ?)');
  firstBooks.forEach(b => addWish.run(demoUser.lastInsertRowid, b.id));

  if (db.prepare('SELECT COUNT(*) AS count FROM orders').get().count === 0) {
    const sampleBooks = db.prepare('SELECT id, title, author, price FROM books ORDER BY id ASC LIMIT 5').all();
    if (sampleBooks.length >= 4) {
      const insertOrder = db.prepare(`
        INSERT INTO orders (
          order_number, user_id, customer_name, email, phone, governorate, address,
          notes, payment_method, promo_code, subtotal, shipping_fee, discount_amount, total, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertItem = db.prepare(`
        INSERT INTO order_items (order_id, book_id, title, author, price, quantity)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const sub1 = sampleBooks[0].price + sampleBooks[1].price;
      const disc1 = Math.round(sub1 * 0.1);
      const o1 = insertOrder.run(
        'PC-1001', demoUser.lastInsertRowid, 'Salma Mansour', 'reader@paperco.eg', '+20 100 555 0192',
        'Cairo', '14 Road 9, Maadi, Cairo', 'Please wrap as a gift if possible.',
        'Credit / Debit Card', 'WELCOME10', sub1, 0, disc1, sub1 - disc1, 'Delivered', '2026-11-18 14:20:00'
      );
      insertItem.run(o1.lastInsertRowid, sampleBooks[0].id, sampleBooks[0].title, sampleBooks[0].author, sampleBooks[0].price, 1);
      insertItem.run(o1.lastInsertRowid, sampleBooks[1].id, sampleBooks[1].title, sampleBooks[1].author, sampleBooks[1].price, 1);

      const sub2 = sampleBooks[2].price + sampleBooks[3].price;
      const o2 = insertOrder.run(
        'PC-1002', demoUser.lastInsertRowid, 'Salma Mansour', 'reader@paperco.eg', '+20 100 555 0192',
        'Cairo', '14 Road 9, Maadi, Cairo', 'Call upon arrival at the main gate.',
        'Cash on Delivery', '', sub2, 0, 0, sub2, 'Shipped', '2026-11-25 11:05:00'
      );
      insertItem.run(o2.lastInsertRowid, sampleBooks[2].id, sampleBooks[2].title, sampleBooks[2].author, sampleBooks[2].price, 1);
      insertItem.run(o2.lastInsertRowid, sampleBooks[3].id, sampleBooks[3].title, sampleBooks[3].author, sampleBooks[3].price, 1);
    }
  }
}

// إدخال تقييمات أولية للقراء
if (db.prepare('SELECT COUNT(*) AS count FROM reviews').get().count === 0) {
  const booksByTitle = new Map(db.prepare('SELECT id, title FROM books').all().map(b => [b.title, b.id]));
  const insertReview = db.prepare(`
    INSERT INTO reviews (book_id, reviewer_name, rating, comment, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const seedReviews = [
    ['The Midnight Library', 'Nour El-Din', 5, 'Couldn’t put it down. Warm, comforting, and the packaging from Paper & Co. arrived with a lovely bookmark!', '2026-11-10 16:30:00'],
    ['The Midnight Library', 'Yasmine H.', 5, 'A gentle reminder that every small choice matters. Fast delivery to Alexandria.', '2026-11-14 09:45:00'],
    ['Atomic Habits', 'Omar Khaled', 5, 'Probably the most actionable book on building routines I have read. Clean print edition.', '2026-11-12 19:10:00'],
    ['Atomic Habits', 'Mariam Tarek', 4, 'Clear and practical from chapter one. Already using the two-minute rule for studying.', '2026-11-19 13:20:00'],
    ['The Stranger', 'Karim Adel', 5, 'Short, haunting, and razor-sharp. Every literature student should read this at least once.', '2026-11-15 21:00:00'],
    ['A Thousand Splendid Suns', 'Farida S.', 5, 'Heartbreaking and luminous at the same time. Easily one of the finest novels on my shelf.', '2026-11-17 18:15:00'],
    ['Before the Coffee Gets Cold', 'Laila M.', 5, 'Cozy, poignant, and bittersweet. Perfect weekend read with a cup of Turkish coffee.', '2026-11-20 12:40:00'],
    ['Palace Walk (Cairo Trilogy I)', 'Hossam E.', 5, 'Mahfouz captures the soul of old Cairo like nobody else. Proud to own this edition.', '2026-11-21 15:00:00'],
    ['Sapiens: A Brief History of Humankind', 'Ziad N.', 5, 'Changed how I think about history, money, and society. Highly recommended.', '2026-11-22 10:30:00'],
    ['The Shadow of the Wind', 'Dina R.', 5, 'A love letter to bookshops and forgotten stories. Pure magic from first page to last.', '2026-11-23 20:05:00'],
  ];
  db.transaction(() => {
    seedReviews.forEach(([title, name, rating, comment, createdAt]) => {
      const id = booksByTitle.get(title);
      if (id) insertReview.run(id, name, rating, comment, createdAt);
    });
  })();
}

// إدخال مشتركين مبدئيين في النشرة البريدية
if (db.prepare('SELECT COUNT(*) AS count FROM subscribers').get().count === 0) {
  const insSub = db.prepare('INSERT OR IGNORE INTO subscribers (email) VALUES (?)');
  ['reader@paperco.eg', 'nour.reads@example.com', 'karim.cairo@example.com'].forEach(e => insSub.run(e));
}

module.exports = db;
