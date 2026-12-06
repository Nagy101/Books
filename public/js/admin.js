const form = document.querySelector('#bookForm');
const modal = document.querySelector('#bookModal');
const rowsEl = document.querySelector('#bookRows');

const SWATCHES = [
  ['#2c4c43', '#dec08e'],
  ['#b85c3e', '#f2d5a7'],
  ['#c2884f', '#f5dec0'],
  ['#5a6b5d', '#dfd0ac'],
  ['#7a4b3a', '#ebd0a2'],
  ['#3c4f57', '#dfc397'],
  ['#6b3e46', '#ebd2b1'],
  ['#2c3d4f', '#e2bd89'],
  ['#3f3640', '#e6c695'],
  ['#4d483f', '#dcc394'],
];

let allBooksCache = [];

async function requireAdmin() {
  const state = await api('/api/admin/session');
  if (!state.authenticated) location.href = '/admin/login.html';
}

function renderSwatches(activeCover = '#2c4c43') {
  const container = document.querySelector('#coverSwatches');
  container.innerHTML = SWATCHES.map(([bg, accent]) => `
    <button
      type="button"
      class="swatch-btn ${bg.toLowerCase() === activeCover.toLowerCase() ? 'active' : ''}"
      style="background:${bg}"
      data-swatch-bg="${bg}"
      data-swatch-accent="${accent}"
      title="${bg}"
    ></button>
  `).join('');
}

document.querySelector('#coverSwatches').addEventListener('click', event => {
  const btn = event.target.closest('[data-swatch-bg]');
  if (!btn) return;
  form.elements.cover_color.value = btn.dataset.swatchBg;
  form.elements.accent_color.value = btn.dataset.swatchAccent;
  renderSwatches(btn.dataset.swatchBg);
});

function renderFilteredBooks() {
  const q = document.querySelector('#adminBookSearch').value.trim().toLowerCase();
  const cat = document.querySelector('#adminCatFilter').value;
  const stockFilter = document.querySelector('#adminStockFilter').value;

  let list = [...allBooksCache];
  if (cat) list = list.filter(b => b.category === cat);
  if (stockFilter === 'low') list = list.filter(b => b.stock > 0 && b.stock <= 5);
  if (stockFilter === 'out') list = list.filter(b => b.stock === 0);
  if (q) list = list.filter(b => `${b.title} ${b.author} ${b.isbn} ${b.category}`.toLowerCase().includes(q));

  rowsEl.innerHTML = list.length
    ? list.map(book => {
        const stockClass = book.stock === 0 ? 'stock-empty' : (book.stock <= 5 ? 'stock-low' : '');
        const onSale = book.original_price && book.original_price > book.price;
        return `
          <tr>
            <td>
              <b>${safe(book.title)} ${book.featured ? '<span title="Featured on homepage" style="color:var(--gold)">★</span>' : ''}</b>
              <small>${safe(book.author)} · ${book.pages || 280} pp.</small>
            </td>
            <td>
              ${safe(book.category)}
              ${book.badge ? `<small style="color:var(--terracotta);font-weight:600">${safe(book.badge)}</small>` : ''}
            </td>
            <td>
              <b>${money(book.price)}</b>
              ${onSale ? `<small style="text-decoration:line-through">${money(book.original_price)}</small>` : ''}
            </td>
            <td>
              <div style="display:flex;align-items:center;gap:6px">
                <button class="inline-btn" type="button" data-stock-delta="${book.id}" data-delta="-1" title="Remove 1">−</button>
                <span class="stock-pill ${stockClass}">${book.stock}</span>
                <button class="inline-btn" type="button" data-stock-delta="${book.id}" data-delta="5" title="Add 5">+5</button>
              </div>
            </td>
            <td>
              ${book.review_count > 0 ? `<span style="color:var(--gold)">★</span> ${book.avg_rating} <small>(${book.review_count})</small>` : '<small>No reviews</small>'}
            </td>
            <td class="table-actions">
              <button type="button" data-edit="${book.id}">Edit</button>
              <button type="button" class="danger" data-delete="${book.id}">Delete</button>
            </td>
          </tr>
        `;
      }).join('')
    : '<tr><td colspan="6">No books match your filters.</td></tr>';
}

async function loadAdminBooks() {
  try {
    const books = await api('/api/books?sort=newest');
    allBooksCache = books;
    document.querySelector('#bookStats').innerHTML = `
      <div class="stat-card"><span>Total Titles</span><b>${books.length}</b></div>
      <div class="stat-card"><span>Copies in Stock</span><b>${books.reduce((sum, b) => sum + b.stock, 0)}</b></div>
      <div class="stat-card"><span>Low Stock (1–5)</span><b>${books.filter(b => b.stock > 0 && b.stock <= 5).length}</b></div>
      <div class="stat-card"><span>Out of Stock</span><b>${books.filter(b => b.stock === 0).length}</b></div>
    `;
    renderFilteredBooks();
  } catch (error) {
    rowsEl.innerHTML = `<tr><td colspan="6">${safe(error.message)}</td></tr>`;
  }
}

function closeModal() {
  modal.classList.remove('open');
  form.reset();
  form.elements.id.value = '';
  form.elements.cover_color.value = '#2c4c43';
  form.elements.accent_color.value = '#dec08e';
  form.elements.featured.checked = false;
  renderSwatches('#2c4c43');
  document.querySelector('#formTitle').textContent = 'Add a book';
  document.querySelector('#bookFormMessage').textContent = '';
}

document.querySelector('#newBookButton').addEventListener('click', () => {
  closeModal();
  modal.classList.add('open');
});
document.querySelector('#closeBookModal').addEventListener('click', closeModal);
document.querySelector('#cancelBook').addEventListener('click', closeModal);
modal.addEventListener('click', event => {
  if (event.target === modal) closeModal();
});

document.querySelector('#adminBookSearch').addEventListener('input', renderFilteredBooks);
document.querySelector('#adminCatFilter').addEventListener('change', renderFilteredBooks);
document.querySelector('#adminStockFilter').addEventListener('change', renderFilteredBooks);

rowsEl.addEventListener('click', async event => {
  const deltaBtn = event.target.closest('[data-stock-delta]');
  if (deltaBtn) {
    try {
      await api(`/api/books/${deltaBtn.dataset.stockDelta}/stock`, {
        method: 'PATCH',
        body: JSON.stringify({ delta: Number(deltaBtn.dataset.delta) }),
      });
      toast('Stock updated');
      loadAdminBooks();
    } catch (err) {
      toast(err.message, 'error');
    }
    return;
  }

  const edit = event.target.closest('[data-edit]');
  if (edit) {
    try {
      const book = await api(`/api/books/${edit.dataset.edit}`);
      const fields = ['id', 'title', 'author', 'description', 'price', 'original_price', 'category', 'cover_color', 'accent_color', 'image', 'stock', 'pages', 'published_year', 'publisher', 'isbn', 'badge'];
      fields.forEach(key => {
        if (form.elements[key]) form.elements[key].value = book[key] ?? '';
      });
      form.elements.featured.checked = Boolean(book.featured);
      renderSwatches(book.cover_color || '#2c4c43');
      document.querySelector('#formTitle').textContent = 'Edit book';
      modal.classList.add('open');
    } catch (error) {
      toast(error.message, 'error');
    }
    return;
  }

  const remove = event.target.closest('[data-delete]');
  if (remove && confirm('Delete this book permanently from the catalog?')) {
    try {
      await api(`/api/books/${remove.dataset.delete}`, { method: 'DELETE' });
      toast('Book deleted');
      loadAdminBooks();
    } catch (error) {
      toast(error.message, 'error');
    }
  }
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  const id = data.id;
  delete data.id;

  const payload = {
    ...data,
    price: Number(data.price),
    original_price: data.original_price ? Number(data.original_price) : null,
    stock: Number(data.stock),
    pages: Number(data.pages || 280),
    published_year: Number(data.published_year || new Date().getFullYear()),
    featured: form.elements.featured.checked,
  };

  const message = document.querySelector('#bookFormMessage');
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  message.textContent = '';

  try {
    await api(id ? `/api/books/${id}` : '/api/books', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    });
    closeModal();
    toast(id ? 'Book updated successfully' : 'New book added to catalog');
    loadAdminBooks();
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#logoutButton').addEventListener('click', async () => {
  await api('/api/admin/logout', { method: 'POST' });
  location.href = '/admin/login.html';
});

renderSwatches();
requireAdmin().then(loadAdminBooks).catch(() => {
  location.href = '/admin/login.html';
});
