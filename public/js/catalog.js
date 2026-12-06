const state = {
  category: '',
  search: '',
  sort: 'featured',
  inStock: false,
  onSale: false,
};

let searchTimer;

function readInitialQuery() {
  const params = new URLSearchParams(location.search);
  state.category = params.get('category') || '';
  state.search = params.get('search') || '';
  state.sort = params.get('sort') || 'featured';
  state.inStock = params.get('inStock') === '1';
  state.onSale = params.get('onSale') === '1';

  document.querySelector('#searchInput').value = state.search;
  document.querySelector('#sortSelect').value = state.sort;
  document.querySelector('#inStockOnly').checked = state.inStock;
  document.querySelector('#onSaleOnly').checked = state.onSale;
}

function updateUrl() {
  const params = new URLSearchParams();
  if (state.category) params.set('category', state.category);
  if (state.search) params.set('search', state.search);
  if (state.sort && state.sort !== 'featured') params.set('sort', state.sort);
  if (state.inStock) params.set('inStock', '1');
  if (state.onSale) params.set('onSale', '1');
  const qs = params.toString();
  history.replaceState(null, '', qs ? `/books.html?${qs}` : '/books.html');
}

function hasActiveFilters() {
  return Boolean(state.category || state.search || state.inStock || state.onSale || state.sort !== 'featured');
}

function syncCategoryPills() {
  document.querySelectorAll('#categoryPills .pill').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.category === state.category);
  });
  document.querySelectorAll('[data-pick]').forEach(card => {
    card.classList.toggle('selected', card.dataset.pick === state.category);
  });
  const booksLink = document.querySelector('#navBooksLink');
  const offersLink = document.querySelector('#navOffersLink');
  if (booksLink && offersLink) {
    booksLink.classList.toggle('active', !state.onSale);
    offersLink.classList.toggle('active', state.onSale);
  }
}

async function loadMeta() {
  try {
    const meta = await api('/api/books/meta');
    const pills = document.querySelector('#categoryPills');
    pills.innerHTML = [
      `<button class="pill ${state.category === '' ? 'selected' : ''}" data-category="">All books <small>${meta.totalBooks}</small></button>`,
      ...meta.categories.map(c =>
        `<button class="pill ${state.category === c.name ? 'selected' : ''}" data-category="${safe(c.name)}">${safe(c.name)} <small>${c.count}</small></button>`
      ),
    ].join('');
  } catch {
    // Fallback silently
  }
}

async function renderCatalog() {
  updateUrl();
  syncCategoryPills();
  document.querySelector('#clearFiltersBtn').hidden = !hasActiveFilters();

  const params = new URLSearchParams();
  if (state.category) params.set('category', state.category);
  if (state.search) params.set('search', state.search);
  if (state.sort) params.set('sort', state.sort);
  if (state.inStock) params.set('inStock', '1');
  if (state.onSale) params.set('onSale', '1');

  const grid = document.querySelector('#bookGrid');
  const count = document.querySelector('#catalogCount');
  grid.innerHTML = '<p class="loading">Finding your next read…</p>';

  try {
    const books = await api(`/api/books?${params}`);
    cacheBooks(books);
    count.textContent = `Showing ${books.length} ${books.length === 1 ? 'book' : 'books'}${state.category ? ` in ${state.category}` : ''}`;
    grid.innerHTML = books.length
      ? books.map(bookCard).join('')
      : `<div class="no-results">No books match your current filters. <button class="clear-filters-btn" type="button" onclick="resetFilters()">Reset filters</button></div>`;
  } catch (error) {
    grid.innerHTML = `<p class="load-error">${safe(error.message)}</p>`;
  }
}

function resetFilters() {
  state.category = '';
  state.search = '';
  state.sort = 'featured';
  state.inStock = false;
  state.onSale = false;
  document.querySelector('#searchInput').value = '';
  document.querySelector('#sortSelect').value = 'featured';
  document.querySelector('#inStockOnly').checked = false;
  document.querySelector('#onSaleOnly').checked = false;
  renderCatalog();
}

document.querySelector('#categoryPills').addEventListener('click', event => {
  const pill = event.target.closest('[data-category]');
  if (!pill) return;
  state.category = pill.dataset.category;
  renderCatalog();
});

document.querySelector('#searchInput').addEventListener('input', event => {
  clearTimeout(searchTimer);
  const value = event.target.value.trim();
  searchTimer = setTimeout(() => {
    state.search = value;
    renderCatalog();
  }, 180);
});

document.querySelector('#sortSelect').addEventListener('change', event => {
  state.sort = event.target.value;
  renderCatalog();
});

document.querySelector('#inStockOnly').addEventListener('change', event => {
  state.inStock = event.target.checked;
  renderCatalog();
});

document.querySelector('#onSaleOnly').addEventListener('change', event => {
  state.onSale = event.target.checked;
  renderCatalog();
});

document.querySelector('#clearFiltersBtn').addEventListener('click', resetFilters);

document.querySelectorAll('[data-pick]').forEach(card => {
  card.addEventListener('click', () => {
    state.category = state.category === card.dataset.pick ? '' : card.dataset.pick;
    renderCatalog();
  });
});

document.addEventListener('keydown', event => {
  if (event.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
    event.preventDefault();
    document.querySelector('#searchInput')?.focus();
  }
});

readInitialQuery();
loadMeta().then(renderCatalog);
