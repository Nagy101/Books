const bookId = new URLSearchParams(location.search).get('id');
let currentBook = null;
let selectedQty = 1;

function renderReviews(avgRating, reviewCount, reviews) {
  const section = document.querySelector('#reviewsSection');
  const summary = document.querySelector('#reviewsSummary');
  const list = document.querySelector('#reviewList');
  section.hidden = false;

  summary.innerHTML = `
    <div class="reviews-big-score">${reviewCount > 0 ? Number(avgRating).toFixed(1) : '—'}</div>
    <div>
      <div class="stars" style="font-size:16px">${reviewCount > 0 ? starsMarkup(avgRating) : '☆☆☆☆☆'}</div>
      <div style="font-size:13px;color:var(--muted);margin-top:4px">
        ${reviewCount > 0
          ? `Based on ${reviewCount} verified reader ${reviewCount === 1 ? 'review' : 'reviews'}`
          : 'No reviews yet — be the first reader to share your thoughts!'}
      </div>
    </div>
  `;

  list.innerHTML = reviews.length
    ? reviews.map(r => `
        <article class="review-card">
          <div class="review-card-head">
            <b>${safe(r.reviewer_name)}</b>
            <small>${formatDate(r.created_at)}</small>
          </div>
          <div class="stars">${starsMarkup(r.rating)}</div>
          <p>${safe(r.comment)}</p>
        </article>
      `).join('')
    : '<p style="color:var(--muted);font-size:14px">No reader reviews yet for this edition.</p>';
}

async function loadBook() {
  const target = document.querySelector('#bookDetails');
  if (!bookId) {
    target.innerHTML = '<p class="load-error">No book was selected. <a href="/books.html">Browse the collection</a>.</p>';
    return;
  }

  try {
    const book = await api(`/api/books/${encodeURIComponent(bookId)}`);
    currentBook = book;
    bookCache.set(Number(book.id), book);

    document.title = `${book.title} — Paper & Co.`;
    document.querySelector('#crumbTitle').textContent = book.title;

    const onSale = book.original_price && book.original_price > book.price;
    const isWished = appState.wishlistIds.has(Number(book.id));
    const ratingSummary = book.review_count > 0
      ? `${starsMarkup(book.avg_rating)} <span>${book.avg_rating} out of 5 · ${book.review_count} ${book.review_count === 1 ? 'review' : 'reviews'}</span>`
      : `★★★★★ <span>Paper &amp; Co. Curated Edition</span>`;

    target.innerHTML = `
      <div class="detail-art">
        ${coverMarkup(book, true)}
      </div>
      <div class="detail-copy">
        <div class="eyebrow"><span></span> ${safe(book.category)}${book.badge ? ` · ${safe(book.badge)}` : ''}</div>
        <h1>${safe(book.title)}</h1>
        <p class="detail-author">by ${safe(book.author)}</p>
        <div class="detail-rating">${ratingSummary}</div>
        <p class="detail-description">${safe(book.description || 'A thoughtfully chosen read from the Paper & Co. collection.')}</p>

        <div class="detail-specs">
          <div><small>Pages</small><b>${book.pages || 280} pp.</b></div>
          <div><small>Published</small><b>${book.published_year || '—'}</b></div>
          <div><small>Language</small><b>${safe(book.language || 'English')}</b></div>
          <div><small>Publisher</small><b>${safe(book.publisher || 'Paper & Co.')}</b></div>
          <div><small>Category</small><b>${safe(book.category)}</b></div>
          <div><small>ISBN</small><b>${safe(book.isbn || 'N/A')}</b></div>
        </div>

        <div class="detail-stock ${book.stock === 0 ? 'out' : ''}">
          ${book.stock > 0
            ? `● In stock · ${book.stock} ${book.stock === 1 ? 'copy' : 'copies'} ready to ship`
            : '● Currently out of stock'}
        </div>

        <div class="detail-buy">
          <div class="detail-price-wrap">
            <strong>${money(book.price)}</strong>
            ${onSale ? `<span class="old-price">${money(book.original_price)}</span>` : ''}
          </div>
          ${book.stock > 0 ? `
            <div class="qty-control" aria-label="Quantity">
              <button type="button" id="qtyMinus">−</button>
              <span id="qtyVal">1</span>
              <button type="button" id="qtyPlus">+</button>
            </div>
            <button class="button button-dark" type="button" id="detailAddBtn">Add to bag <span>＋</span></button>
          ` : '<button class="button button-dark" disabled>Out of stock</button>'}
          <button class="button button-outline" type="button" data-wish="${book.id}" aria-pressed="${isWished}">
            ${isWished ? '♥ Saved' : '♡ Save'}
          </button>
        </div>

        <div class="detail-perks">
          <span>✳ Authentic publisher edition</span>
          <span>↗ Free Egypt delivery over EGP 750</span>
          <span>♡ Packed with handmade bookmark</span>
        </div>
      </div>
    `;

    // Wire quantity & add-to-bag controls
    if (book.stock > 0) {
      document.querySelector('#qtyMinus').addEventListener('click', () => {
        selectedQty = Math.max(1, selectedQty - 1);
        document.querySelector('#qtyVal').textContent = selectedQty;
      });
      document.querySelector('#qtyPlus').addEventListener('click', () => {
        selectedQty = Math.min(book.stock, selectedQty + 1);
        document.querySelector('#qtyVal').textContent = selectedQty;
      });
      document.querySelector('#detailAddBtn').addEventListener('click', () => {
        addToCart(book.id, selectedQty, true);
      });
    }

    renderReviews(book.avg_rating, book.review_count, book.reviews || []);

    // Render contextual Collections Bar right inside the Book Detail page
    const colBar = document.querySelector('#bookCollectionBar');
    if (colBar) {
      const collections = [
        'Fiction',
        'Personal Growth',
        'Philosophy',
        'Literary Fiction',
        'History & Biography',
        'Arabic Literature',
      ];
      colBar.hidden = false;
      colBar.innerHTML = `
        <div>
          <div class="eyebrow"><span></span> Shelved Under</div>
          <div style="font:500 20px var(--serif);margin-top:4px">
            Part of our <a href="/books.html?category=${encodeURIComponent(book.category)}" style="color:var(--green);text-decoration:underline;text-underline-offset:4px">${safe(book.category)}</a> collection
          </div>
        </div>
        <div class="book-collection-pills">
          ${collections.map(c => `
            <a class="pill ${c === book.category ? 'selected' : ''}" href="/books.html?category=${encodeURIComponent(c)}" style="text-decoration:none">${safe(c)}</a>
          `).join('')}
        </div>
      `;
    }

    const related = book.related || [];
    cacheBooks(related);
    document.querySelector('#relatedBooks').innerHTML = related.map(bookCard).join('');
  } catch (error) {
    target.innerHTML = `<p class="load-error">${safe(error.message)} <a href="/books.html">Return to the collection</a>.</p>`;
  }
}

// Star Picker interaction
const starPicker = document.querySelector('#starPicker');
const ratingInput = document.querySelector('#reviewForm input[name="rating"]');
starPicker?.addEventListener('click', event => {
  const btn = event.target.closest('[data-star]');
  if (!btn) return;
  const val = Number(btn.dataset.star);
  ratingInput.value = val;
  starPicker.querySelectorAll('[data-star]').forEach(s => {
    s.classList.toggle('active', Number(s.dataset.star) <= val);
  });
});

// Pre-fill reviewer name when logged in
window.addEventListener('auth:ready', event => {
  const user = event.detail;
  const nameField = document.querySelector('#reviewForm input[name="reviewer_name"]');
  if (user && nameField && !nameField.value) {
    nameField.value = user.name;
  }
});

// Submit review
document.querySelector('#reviewForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!currentBook) return;
  const form = event.currentTarget;
  const msg = document.querySelector('#reviewMessage');
  const btn = form.querySelector('[type="submit"]');
  btn.disabled = true;
  msg.className = 'form-message';
  msg.textContent = '';

  try {
    const payload = Object.fromEntries(new FormData(form));
    payload.rating = Number(payload.rating);
    const res = await api(`/api/books/${currentBook.id}/reviews`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    currentBook.reviews = [res.review, ...(currentBook.reviews || [])];
    currentBook.avg_rating = res.avg_rating;
    currentBook.review_count = res.review_count;
    renderReviews(res.avg_rating, res.review_count, currentBook.reviews);
    form.elements.comment.value = '';
    msg.className = 'form-message success';
    msg.textContent = 'Thank you! Your review has been published.';
    toast('Review published!');
  } catch (err) {
    msg.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

loadBook();
